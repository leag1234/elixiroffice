#!/bin/sh
set -eu

PRODUCT="${1:?product revision}"
DOCUMENTSERVER="${2:?documentserver revision}"
WORK="${3:?work directory}"
NODE="${NODE:-node}"
GATE_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

rm -rf -- "$WORK"
mkdir -m 0755 -p -- "$WORK"
set -- --product "$PRODUCT" --documentserver "$DOCUMENTSERVER" --work "$WORK"
if [ "${DEPS:-}" ]; then
  set -- "$@" --deps "$DEPS"
fi
"$NODE" "$GATE_DIR/prepare-pair.cjs" "$@"

PREPARE_RESULT="$WORK/prepare-result.json"
OLD=$("$NODE" -e 'const r=require(process.argv[1]);process.stdout.write(r.oldArtifact)' "$PREPARE_RESULT")
NEW=$("$NODE" -e 'const r=require(process.argv[1]);process.stdout.write(r.newArtifact)' "$PREPARE_RESULT")
METADATA=$("$NODE" -e 'const r=require(process.argv[1]);process.stdout.write(r.metadata)' "$PREPARE_RESULT")

if timeout 900 "$NODE" "$GATE_DIR/drive-linux.cjs" --work "$WORK" --old "$OLD" --new "$NEW" --metadata "$METADATA" --mode positive; then
  echo "positive: PASS"
else
  echo "positive: FAIL"
  exit 1
fi

if timeout 900 "$NODE" "$GATE_DIR/drive-linux.cjs" --work "$WORK" --old "$OLD" --new "$NEW" --metadata "$METADATA" --mode negative-tampered; then
  echo "negative-tampered: refused as expected"
else
  echo "negative-tampered: FAIL"
  exit 1
fi

if timeout 900 "$NODE" "$GATE_DIR/drive-linux.cjs" --work "$WORK" --old "$OLD" --new "$NEW" --metadata "$METADATA" --mode negative-control; then
  echo "negative-control: the negative checks fail on the genuine package, as expected"
else
  echo "negative-control: FAIL"
  exit 1
fi

"$NODE" -e 'const fs=require("fs"),path=require("path");const work=process.argv[1];const modes=["positive","negative-tampered","negative-control"];const result={schema:1,checks:{},summary:"Linux update gate passed"};for(const mode of modes){const r=JSON.parse(fs.readFileSync(path.join(work,"gate-result-"+mode+".json")));result.checks[mode]={pass:r.pass,checks:r.checks,durationSeconds:r.durationSeconds,versions:r.versions,hashes:r.hashes,backup:r.backup};}result.pass=Object.values(result.checks).every(v=>v.pass);fs.writeFileSync(path.join(work,"gate-result.json"),JSON.stringify(result,null,2)+"\n");if(!result.pass)process.exitCode=1;' "$WORK"
echo "gate: PASS"
