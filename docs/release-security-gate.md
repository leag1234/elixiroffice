# Release security gates

Every release has two mandatory gates. A release is a final desktop build or a server image built with `RELEASE=yes`. Test and preview builds are not blocked.

## S1: before the final build

Run S1 immediately before the final build, on the exact release commit and shipped source archive. Record the results in `security/gates/<version>-S1.json` with `tools/release/security_gate.py record S1`.

- OSV scan of canonical sources, shipped set first.
- Production dependency audit for the desktop.
- Trivy scan of the newest plain and Murena server images.
- Trivy scan of the Murena release image: scan the image Murena CI published for that tag, or the same archive built locally.
- Check Electron 44.x / Chromium and Node security releases.
- List every upstream ONLYOFFICE and Euro-Office security commit since the last release, each with a verdict (present, not affected, missing) and its proof. An empty or incomplete list fails S1 (see `docs/security-process.md`).
- Check the upstream merge gap of server, core, sdkjs and web-apps, and the review dates in `security/pins.md`.
- Review vendored C/C++ libraries in core third-party code.
- Check Ubuntu USNs for the server base image.

Fix every high or critical finding in a shipped component. A documented deferral requires owner approval and a reason in the record. Then run the final build; the build path enforces a fresh S1 record for the same version and commit.
S1 is valid for 6 hours: if the final build slips past that, run S1 again.

## S2: before publication

Run S2 on the publication day, immediately before tagging or publishing. Record it in `security/gates/<version>-S2.json`.

- Electron / Chromium and Node security releases.
- CISA KEV additions.
- GitHub advisories for shipped dependencies.
- OSV delta since S1.

Anything exploited in the wild, or any critical finding in a shipped component, stops publication. Fix, rebuild, and return to S1. The publication path enforces a fresh S2 record for the same version and commit.
S2 is valid for 3 hours. S2 is cheap (about 15 minutes) and must simply be redone if signing or publication slips past 3 hours.

## Records and public entry

Each JSON record contains the UTC timestamp, release commit, archive SHA-256, build ID, scanner results and counts, findings and deferral reasons, sources checked with dates, and operator. Add a dated public entry to `SECURITY.md`: S1 states that the pre-build check ran; S2 adds a `Pre-publication check` line. Public text must remain generic and must not disclose internal hosts or paths.
