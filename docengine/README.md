# docengine

Headless ElixirOffice document engine: a Docker image that wraps the native
x2t converter (plus docbuilder) behind a small Python CLI and HTTP API.
Python 3 standard library only.

## Build

    docker build -t eo-docengine:dev docengine/

The build is multi-stage: the engine binaries, sdkjs and fonts are copied
from the pinned published server image
`ghcr.io/leag1234/elixiroffice-server@sha256:25e9266c...`; the final stage is
pinned `ubuntu:24.04` with only python3 and the runtime shared libraries.

## Run

    docker run --rm -p 8080:8080 eo-docengine:dev            # HTTP API on :8080
    docker run --rm -v $PWD/in:/work/in:ro -v $PWD/out:/work/out \
        eo-docengine:dev convert /work/in/sample.docx --out /work/out --target pdf

Hardened runtime flags used for tests:
`--network none --read-only --tmpfs /tmp --user 10001:10001 --cap-drop ALL
--security-opt no-new-privileges --memory 2g`.

## CLI

- `docengine convert <input> --out <dir> [--target pdf|docx|xlsx|pptx|png] [--options '{"timeout_s":60}']`
- `docengine build <request.json> [--job-dir <dir>]` (module 2)
- `docengine serve` (HTTP API, default command)

Exit codes: 0 ok, 2 bad request, 3 engine failure, 4 timeout, 70 internal.

## HTTP API

- `GET /healthz`
- `GET /v1/info`
- `POST /v1/convert` — JSON `{"path": ..., "out_dir": ..., "target": ...}` (path mode)
  or raw body `application/octet-stream` (upload mode)
- `POST /v1/build` — JSON path-mode request, or `multipart/form-data` upload mode
  (fields `script`, `options`, input files; response `application/zip` with
  `manifest.json` + outputs)
- Optional bearer auth via `DOCENGINE_TOKEN`.

## Configuration (env)

`DOCENGINE_WORK_ROOT` (default /work), `DOCENGINE_TIMEOUT_S` (60),
`DOCENGINE_MAX_INPUT_MB` (100), `DOCENGINE_JOB_MEMORY_MB` (1024),
`DOCENGINE_MAX_PAGES` (500), `DOCENGINE_MAX_CONCURRENT_JOBS` (2),
`DOCENGINE_TOKEN`, `DOCENGINE_TMP`.

Paths must resolve under the work root after symlink resolution; a non-empty
output directory is refused.

## Builder sandbox

The builder module runs untrusted docbuilder scripts. The security boundary is
the container, not the script text: the image runs with a read-only rootfs,
`--network none`, all capabilities dropped and only `/work` and `/tmp`
writable, and each job runs in its own temporary directory. There is
deliberately no text filter on the script (a script can build any string at
run time, so filtering substrings such as `/etc/` or `..` is not a boundary
and only refuses legitimate text). Note that doctrenderer itself does not
prevent file reads of readable paths inside the container; isolation comes
from the container, not from the renderer.

## Release

Every ElixirOffice release publishes `ghcr.io/leag1234/elixiroffice-docengine` after the release's
plain server image is pushed:

```
PUSH=1 docengine/release.sh 0.9.7 <release dir>/BUILD-INFO.json ghcr.io/leag1234/elixiroffice-server:v0.9.7 <out dir>
```

It builds from the server image pinned by digest, tags `0.9.7` and `0.9.7-<core 12>`, runs the unit
suite and the hostile acceptance set in the hardened container, and writes `build-record.json`,
`sbom.spdx.json` (SPDX, Trivy), `acceptance-report.json`, `acceptance-summary.md` and `SHA256SUMS`.
These files are attached to the GitHub release. Atlas pins the image by digest; there is no
`latest` tag. A hostile-set failure stops the release unless `ALLOW_ACCEPTANCE_GAPS=1` is set; the
gaps are then listed in the release notes.

## Tests

    docker run --rm --network none --read-only --tmpfs /tmp --user 10001:10001 \
      --cap-drop ALL --security-opt no-new-privileges --memory 2g \
      -v corpus:/work/in:ro -v out:/work/out -v docengine/tests:/opt/docengine/tests:ro \
      --entrypoint python3 eo-docengine:dev -m unittest discover -s /opt/docengine/tests -v
