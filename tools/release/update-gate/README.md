# Packaged in-app update gate (Linux AppImage and Windows)

This gate proves, before a release, that a packaged ElixirOffice really updates itself: an old
QA build discovers a newer signed QA build, downloads and verifies it, installs it and starts
again as the new version, and a tampered update is refused. It uses QA-only packages
(`0.0.0-rc.1` and `0.0.0-rc.2`), an ephemeral signing key and a local server on 127.0.0.1.
Nothing is published and no real signing key is used.

## Run

```sh
tools/release/update-gate/run-gate.sh <40-hex-product-revision> <40-hex-DocumentServer-revision> <work-dir>
```

The product revision must be a commit (the gate packages that commit, not uncommitted files).
The work directory is recreated. A full run takes about 10 to 15 minutes, mostly packaging.

## What it does

1. `prepare-pair.cjs` builds the two QA AppImages from the given revisions, signs the update
   metadata with an ephemeral Ed25519 key (deleted after signing), verifies it against the sealed
   QA public key, and writes `serve.sh` (serves `<work>/serve-root` on `127.0.0.1:18765`, URL
   prefix `/eo-update-qa/<run-id>/`).
2. `drive-linux.cjs` runs three modes under Xvfb, each with its own copy of the old AppImage
   (`install-<mode>`), driving the app through the
   remote debugging protocol:
   - `positive`: enable updates, discover rc.2, Install, wait for "ready", Install again (the app
     quits and the installer replaces the AppImage), start the installed AppImage again. Checks:
     running version is rc.2 (read from the user agent), installed bytes equal rc.2, a backup of
     rc.1 exists.
   - `negative-tampered`: same URL layout, original signature and package, but one digit of the
     metadata sha512 changed. Checks: the update is refused (state "error") and the installed bytes
     are still rc.1.
   - `negative-control`: the genuine package through the negative path. It becomes "ready", so the
     negative checks fail; the mode passes when they do (this proves the negative checks can fail).
3. `run-gate.sh` writes `<work>/gate-result.json` with the three results and prints `gate: PASS`.

Each mode writes `gate-result-<mode>.json` with the state log. Before starting the app, the driver
checks that its own server answers for this run (a server left over from an interrupted run would
hold the port).

## Windows

`run-gate-windows.sh` does the same on a real Windows PC: the registry, the NSIS installer, the rights of
the folders and the antivirus cannot be checked on Linux.

```sh
WINDOWS_HOST=user@pc WINDOWS_KEY=... WINDOWS_KNOWN_HOSTS=... WINDOWS_NODE=/path/to/win-x64/node.exe \
  tools/release/update-gate/run-gate-windows.sh <product> <DocumentServer> <work-dir>
```

It builds the two installers in the pinned Wine image (`prepare-pair.cjs --platform win32`), copies them with
`node.exe` to `C:\eo-updgate`, and runs `drive-windows.cjs` in the interactive session through a scheduled task:
silent per-user installation of the old version, refusal of a tampered update, then the real update with the
installer window, as a user does it. Checks: same folder, the running version is the new one. The QA
application, its profile and the folder are removed at the end; results, the safety log and screenshots are
in `<work>/evidence`. `SKIP_PREPARE=1` uses the packages already in the work directory. About 15 minutes after
the packages are built. The user must be signed in on the PC and nobody may use it during the run.

## Troubleshooting

- The app's own diagnostics are in `~/.config/ElixirOffice Update QA/<run-id>/desktop-safety.log`
  (the QA build chooses this profile itself; codes such as `update-refused-candidate`).
  `console.error` from the main process only appears there as `console-error`.
- `app.pid.log`, `serve.pid.log` and `xvfb.pid.log` in the work directory hold the process output.
- If a run is interrupted, stop the leftover server, Xvfb and app by PID before the next run.
