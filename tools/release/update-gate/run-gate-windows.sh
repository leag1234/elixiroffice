#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# In-app update gate on a real Windows PC. Usage: run-gate-windows.sh PRODUCT_SHA DOCUMENTSERVER_SHA WORK
# Environment: WINDOWS_HOST (user@host), WINDOWS_KEY, WINDOWS_KNOWN_HOSTS, WINDOWS_NODE (node.exe 22 for x64).
# SKIP_PREPARE=1 uses the packages already in WORK.
set -eu
PRODUCT="${1:?product revision}"; DOCUMENTSERVER="${2:?documentserver revision}"; WORK="${3:?work directory}"
NODE="${NODE:-node}"
: "${WINDOWS_HOST:?}" "${WINDOWS_KEY:?}" "${WINDOWS_KNOWN_HOSTS:?}" "${WINDOWS_NODE:?}"
GATE_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
OPTIONS="-i $WINDOWS_KEY -o UserKnownHostsFile=$WINDOWS_KNOWN_HOSTS -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30"
remote() { ssh $OPTIONS "$WINDOWS_HOST" "powershell -NoProfile -Command \"$1\""; }
FOLDER='C:\eo-updgate'
TASK=eo-updgate

if [ "${SKIP_PREPARE:-}" != 1 ]; then
  rm -rf -- "$WORK"
  mkdir -m 0755 -p -- "$WORK"
  "$NODE" "$GATE_DIR/prepare-pair.cjs" --platform win32 --product "$PRODUCT" --documentserver "$DOCUMENTSERVER" --work "$WORK"
fi

# One flat archive: the driver, node.exe, the old installer and the files of the update server.
KIT="$WORK/kit"; rm -rf -- "$KIT"; mkdir -p "$KIT/serve-root"
"$NODE" -e 'const fs=require("fs"),r=JSON.parse(fs.readFileSync(process.argv[1]));fs.writeFileSync(process.argv[2],JSON.stringify({runId:r.runId,port:r.port}));fs.linkSync(r.oldArtifact,process.argv[3]+"/"+require("path").basename(r.oldArtifact))' "$WORK/prepare-result.json" "$KIT/run.json" "$KIT"
RUN=$("$NODE" -p 'JSON.parse(require("fs").readFileSync(process.argv[1])).runId' "$KIT/run.json")
cp -l "$WORK/serve-root/eo-update-qa/$RUN/"* "$KIT/serve-root/"
cp "$GATE_DIR/drive-windows.cjs" "$WINDOWS_NODE" "$KIT/"
tar -C "$KIT" -cf "$WORK/kit.tar" .

remote "if (Test-Path $FOLDER) { Remove-Item $FOLDER -Recurse -Force }; New-Item -ItemType Directory $FOLDER | Out-Null"
scp $OPTIONS "$WORK/kit.tar" "$WINDOWS_HOST:C:/eo-updgate/kit.tar"
remote "tar -xf $FOLDER\\kit.tar -C $FOLDER; Remove-Item $FOLDER\\kit.tar"
USER_NAME=${WINDOWS_HOST%@*}
remote "Register-ScheduledTask -TaskName $TASK -Force -Action (New-ScheduledTaskAction -Execute '$FOLDER\\node.exe' -Argument '$FOLDER\\drive-windows.cjs' -WorkingDirectory '$FOLDER') -Principal (New-ScheduledTaskPrincipal -UserId '$USER_NAME' -LogonType Interactive) | Out-Null; Start-ScheduledTask -TaskName $TASK"
remote "\$end=(Get-Date).AddMinutes(60); while (-not (Test-Path $FOLDER\\done.marker) -and (Get-Date) -lt \$end) { Start-Sleep -Seconds 5 }"
mkdir -p "$WORK/evidence"
for name in gate-result.json desktop-safety.log done.marker; do scp $OPTIONS "$WINDOWS_HOST:C:/eo-updgate/$name" "$WORK/evidence/" || true; done
scp $OPTIONS "$WINDOWS_HOST:C:/eo-updgate/*.png" "$WORK/evidence/" || true
remote "Stop-ScheduledTask -TaskName $TASK -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName $TASK -Confirm:\$false; Start-Sleep 2; Remove-Item $FOLDER -Recurse -Force"
rm -rf -- "$KIT" "$WORK/kit.tar"
if [ "$(tr -d '\r\n' < "$WORK/evidence/done.marker" 2>/dev/null)" = PASS ]; then echo "windows gate: PASS"; else echo "windows gate: FAIL (see $WORK/evidence)"; exit 1; fi
