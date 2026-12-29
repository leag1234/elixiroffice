# Security process

Adopted on 2026-12-16, after CVE-2026-110385 and CVE-2026-113627 (document builder API) reached every server image from 0.9.4 to 0.9.8. Euro-Office had fixed them two days before our 0.9.8 gate, and the gate did not see it.

The server runs in production for a large hosted service (Murena Office on murena.io), so a server flaw affects real users at once. This process applies to every agent and every release. It is not optional and does not wait for a release.

## What went wrong, and the rule that answers each point

| What went wrong | Rule |
|---|---|
| The gates only scanned packages (OSV, Trivy). A flaw fixed by a commit in ONLYOFFICE or Euro-Office code shows up in no scanner. | 1. Daily upstream security review, with a verdict for each commit |
| The S1 gate said "check upstream security commits", but it was a box to tick, with no evidence. | 2. Evidence, not ticks |
| We picked upstream fixes one by one, mostly in the editors. The server and core fell 141 and 693 commits behind, and nobody measured it. | 3. Merge upstream, do not cherry-pick, and keep the gap near zero |
| The document builder API was on by default upstream, and we left it on although nothing uses it. | 4. Off by default for anything we do not use |
| The server followed the desktop release rhythm. A security fix had to be improvised on top of 0.9.8, and the core build failed twice (build cache, V8 download). | 5. A ready server patch path |
| request-filtering-agent stayed on 1.0.5 to avoid a crash in 2.0.1. Nobody checked again, and 1.0.5 does not filter HTTPS. | 6. Every pin has a reason and a review date |
| Work was reported as "ready", "tested" or "compiles" before anyone had checked. | 7. Only report what you ran |

## 1. Daily upstream security review

Every day, including days without a release:

- List the new commits of Euro-Office (`main` and the current stable branch) and ONLYOFFICE in `server`, `core`, `sdkjs`, `web-apps` and `document-server-integration`. Keep those that touch security: fix, CVE, GHSA, security, sanitize, validate, path, token, JWT, SSRF, injection, overflow, bounds, sandbox, eval or allowlist in the subject or body. Also look at the files under `DocService/sources`, `Common/sources`, `DesktopEditor/doctrenderer` and the format readers.
- Give each commit one verdict, checked against our code with `git grep` or `git branch --contains`, not guessed: **present**, **not affected** (one line on why), or **missing**.
- List the ONLYOFFICE, Euro-Office and Node/Electron CVEs and advisories of the last 30 days, each marked fixed, not affected or VULNERABLE.
- Read the Chrome Releases blog and give a verdict for each critical or high Chromium flaw against the Chromium version inside our Electron. Electron's own release notes are not enough: CVE-2026-155242 was missed that way on 2026-12-29. Go from the flaw to its Chromium bug and its fix, then look for the fixed lines in the Chromium tag that our Electron uses. The same check is part of S1 and S2.
- Keep the open list in `security/daily-open.md`, and report it to the owner every day in one status line.
- A missing fix in a shipped server component is an incident. Open a fix branch the same day, and if it is exploitable without credentials, ship it through the patch path (section 5).

## 2. Evidence, not ticks

The S1 record (`tools/release/security_gate.py`) must list every upstream security commit since the previous release, with its verdict and the commit or file that proves it. An empty list, or a missing verdict, fails S1. The same applies to the daily review.

## 3. Merge upstream, do not cherry-pick

- Bring Euro-Office in by merging its `main` into each repository, so upstream commits keep their hashes and the next sync is small. Our own changes stay on top. A cherry-pick is allowed only for an urgent fix on an already released version (the patch path), and the next merge then supersedes it.
- Merge every week, and before every release.
- Measure the gap at every daily review: the number of upstream commits not in our integration branch, for each repository. The target is close to zero. A gap that grows for two weeks is reported to the owner.

## 4. Off by default for anything we do not use

- Keep an inventory of the server's HTTP endpoints and services in `docs/server-attack-surface.md`, with who uses each one (editors, Nextcloud connector, admin) and whether it is on by default.
- Anything nobody uses is off by default in `Common/config/default.json`, and a test checks it (for example `docbuilderEnable: false`, `POST /docbuilder` answers 403).
- Every upstream merge checks for new endpoints and new defaults, and updates the inventory.
- The image build refuses sources that lack the known fix markers (`RemoveUnsafeX2tParams`, `IsPathInDirectory`, `JWT_PURPOSE_DOCBUILDER`, the document builder switch, the converter environment allowlist, the request-filtering-agent fix).

## 5. A ready server patch path

- A server security fix does not wait for a desktop release. The fast path is an image built on top of the last released image, with only the changed Node services, or the changed core libraries, replaced. Plain and Murena variants are both built and published, with a delivery kit (binaries, configuration, checksums, a README to rebuild) for the hosted service.
- Before a source release is published, it must build from its own archive without any build cache (no core, V8 or ICU cache): 0.9.8-security.2 had to be replaced because it built only with our cache.
- Each patch image goes through the same checks as a release:
  - health check, editors' `api.js`, closed endpoints;
  - opening and saving Word, Excel and PowerPoint documents through Nextcloud and the ONLYOFFICE connector;
  - a Trivy scan;
  - an S2 check before publication.
- Keep the core build cache, including V8 and ICU, on the build host, under an id tied to the source archive. Never prune it without a full core build that works afterwards. Check once a month that a security branch of core still compiles from that cache.
- Use the default product version in server builds (do not set `PRODUCT_VERSION` to the ElixirOffice version): the Nextcloud connector checks it.
- Name each patch image `v<release>-security.<n>`. Each one gets a dated entry in `SECURITY.md`, an update of the server guide on the website, and a notice to the hosted-service team.

## 6. Every pin has a reason and a review date

Every dependency held below its latest release, and every upstream default we keep or change for security, is listed in `security/pins.md` with the reason, the advisory it relates to, and a review date at most 30 days ahead. The daily review checks the dates that have passed.

## 7. Only report what you ran

"Tested", "compiles", "ready" and "fixed" are written only after the check was run on the exact commit or image, with the result in hand: test counts, build log line, HTTP codes, digest. Anything else is written as "not tested yet" or "not compiled yet". This applies to reports to the owner, to issue comments, and to hand-offs between agents.

## Do not

- Write exploit or attack scripts to prove a fix. Verify with fix markers, closed endpoints (HTTP codes), unit tests from upstream, and functional checks.
- Publish a server image that was not checked with the Nextcloud connector.
