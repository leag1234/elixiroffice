#!/bin/bash
# Build, test and (optionally) publish ghcr.io/leag1234/elixiroffice-docengine for one
# ElixirOffice release (spec section 2). Runs on the build host after the release's
# server image exists.
#
# Usage: release.sh VERSION BUILD_INFO.json SERVER_IMAGE OUT_DIR
#   VERSION       ElixirOffice release version, for example 0.9.7 (also the image version)
#   BUILD_INFO    the desktop release BUILD-INFO.json (product, documentserver and submodule revisions)
#   SERVER_IMAGE  the release's plain server image (tag or digest); its digest is pinned
#   OUT_DIR       receives build-record.json, sbom.spdx.json, acceptance report, SHA256SUMS
# Env: PUSH=1 pushes the two tags (default: build and test only).
#      ALLOW_ACCEPTANCE_GAPS=1 records hostile-set failures instead of stopping.
set -euo pipefail

VERSION="${1:?usage: release.sh VERSION BUILD_INFO SERVER_IMAGE OUT_DIR}"
BUILD_INFO="${2:?build info}"
SERVER_IMAGE="${3:?server image}"
OUT="${4:?out dir}"
REPO_NAME=ghcr.io/leag1234/elixiroffice-docengine
SOURCE_URL=https://github.com/leag1234/elixiroffice
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(git -C "$HERE" rev-parse --show-toplevel)"
TRIVY_IMAGE="${TRIVY_IMAGE:-aquasec/trivy:latest}"

case "$VERSION" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "VERSION must be MAJOR.MINOR.PATCH" >&2; exit 2 ;; esac
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "OUT_DIR must be empty: $OUT" >&2; exit 2; }

# Revisions from the release build record.
read -r PRODUCT_REV DS_REV CORE_REV SDKJS_REV FONTS_REV < <(python3 - "$BUILD_INFO" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
i = d["inputs"]; s = i["submodules"]
print(i["product_revision"], i["documentserver_revision"], s["core"], s["sdkjs"], s["core-fonts"])
PY
)
CORE12="${CORE_REV:0:12}"
REVISIONS=$(python3 -c 'import json,sys; print(json.dumps(dict(zip(["product","documentserver","core","sdkjs","core-fonts"], sys.argv[1:])), separators=(",",":")))' \
  "$PRODUCT_REV" "$DS_REV" "$CORE_REV" "$SDKJS_REV" "$FONTS_REV")

# Pin the server image by digest.
SERVER_DIGEST=$(docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$SERVER_IMAGE" \
  | grep '^ghcr.io/leag1234/elixiroffice-server@' | head -1)
[ -n "$SERVER_DIGEST" ] || { echo "no ghcr digest for $SERVER_IMAGE (push it first)" >&2; exit 2; }

TAG="$REPO_NAME:$VERSION"
TAG_CORE="$REPO_NAME:$VERSION-$CORE12"
echo "== build $TAG from $SERVER_DIGEST"
DOCKER_BUILDKIT=1 docker build --platform linux/amd64 \
  --build-arg SERVER_IMAGE="$SERVER_DIGEST" --build-arg VERSION="$VERSION" \
  --build-arg REVISION="$PRODUCT_REV" --build-arg REVISIONS="$REVISIONS" \
  --build-arg SOURCE_URL="$SOURCE_URL" \
  -t "$TAG" -t "$TAG_CORE" "$HERE" | tail -n 3

echo "== unit tests in the hardened image"
bash "$HERE/tests/run-in-image.sh" "$TAG" 2>&1 | tee "$OUT/unit-tests.log" | tail -n 3
grep -q '^OK' "$OUT/unit-tests.log"

echo "== hostile acceptance set (spec 7.2 A10, A11)"
CASES="$(mktemp -d /tmp/docengine-acceptance.XXXXXX)"
python3 "$HERE/acceptance/make_hostile.py" "$CASES/cases" >/dev/null 2>&1
# Non-zero when a case fails: the verdict is read from the report below.
python3 "$HERE/acceptance/run_acceptance.py" "$TAG" --cases "$CASES/cases" | tail -n 1 || true
cp "$CASES/cases/acceptance-report.json" "$CASES/cases/acceptance-summary.md" "$OUT/"
# Outputs are owned by the image user (uid 10001).
docker run --rm --user 0 -v "$CASES:/c" --entrypoint rm "$TAG" -rf /c/cases 2>/dev/null || true
rm -rf "$CASES" 2>/dev/null || true
read -r PASSED TOTAL < <(python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); print(r["passed"], r["total"])' "$OUT/acceptance-report.json")
if [ "$PASSED" != "$TOTAL" ] && [ "${ALLOW_ACCEPTANCE_GAPS:-0}" != 1 ]; then
  echo "acceptance: $PASSED/$TOTAL (set ALLOW_ACCEPTANCE_GAPS=1 to record and continue)" >&2; exit 1
fi

echo "== SPDX SBOM"
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock "$TRIVY_IMAGE" \
  image --quiet --format spdx-json "$TAG" > "$OUT/sbom.spdx.json"
TRIVY_VERSION=$(docker run --rm "$TRIVY_IMAGE" --version 2>/dev/null | head -1)

FONTS_DIGEST=$(docker run --rm --entrypoint sh "$TAG" -c \
  'cd / && find opt/docengine/fonts usr/share/fonts -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d" " -f1')
PATCHES=$(git -C "$REPO" ls-tree -r --name-only "$PRODUCT_REV" patches 2>/dev/null | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read().split()))')
IMAGE_ID=$(docker inspect --format '{{.Id}}' "$TAG")
SIZE=$(docker inspect --format '{{.Size}}' "$TAG")

DIGEST=""
if [ "${PUSH:-0}" = 1 ]; then
  echo "== push"
  docker push -q "$TAG" && docker push -q "$TAG_CORE"
  DIGEST=$(docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$TAG" | grep "^$REPO_NAME@" | head -1)
fi

python3 - "$OUT/build-record.json" <<PY
import json, sys, datetime
rec = {
  "schema": 1,
  "image": "$REPO_NAME",
  "tags": ["$VERSION", "$VERSION-$CORE12"],
  "digest": "$DIGEST" or None,
  "image_id": "$IMAGE_ID",
  "uncompressed_bytes": int("$SIZE"),
  "platform": "linux/amd64",
  "version": "$VERSION",
  "revisions": json.loads('$REVISIONS'),
  "server_image": "$SERVER_DIGEST",
  "font_pack_sha256": "$FONTS_DIGEST",
  "patches": json.loads('$PATCHES'),
  "source_url": "$SOURCE_URL",
  "acceptance": {"hostile_passed": int("$PASSED"), "hostile_total": int("$TOTAL")},
  "sbom": {"file": "sbom.spdx.json", "tool": "$TRIVY_VERSION"},
  "build_date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
}
json.dump(rec, open(sys.argv[1], "w"), indent=2); open(sys.argv[1], "a").write("\n")
PY
(cd "$OUT" && sha256sum build-record.json sbom.spdx.json acceptance-report.json acceptance-summary.md unit-tests.log > SHA256SUMS)
echo "== done: $OUT (digest: ${DIGEST:-not pushed})"
