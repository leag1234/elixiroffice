# Security policy

ElixirOffice opens documents that come from anywhere, so security is part of every release, not an
afterthought. This page says how to report a problem, what we commit to, how we follow the projects we
build on, and where we stand today.

## Reporting a vulnerability

**Do not open a public issue.** Use GitHub private vulnerability reporting on
[leag1234/ElixirOffice](https://github.com/leag1234/ElixirOffice/security/advisories/new). Include the
affected component and version, steps to reproduce (a sample file if needed), and the impact you observed.
Remove personal data and secrets from attachments.

| Step | Target |
|---|---|
| Acknowledgement | 5 working days |
| First assessment (severity, affected versions) | 10 working days |
| Fix released, critical (CVSS 9.0+) | 7 days after confirmation |
| Fix released, high (CVSS 7.0-8.9) | 30 days after confirmation |
| Fix released, medium and low | next regular release |

We publish a security advisory for every confirmed vulnerability once the fix is available, request a CVE
identifier when the issue is ours, and credit the reporter unless they ask otherwise.

## Supported versions

| Product | Supported |
|---|---|
| Desktop: latest release | yes |
| Desktop: previous releases | no, please update (Windows and AppImage update from inside the app) |
| Server: latest published image | yes |

## How we keep up with security fixes

ElixirOffice embeds many third-party components. Security fixes come from several sources, and we review
each one before taking it:

- **Various office projects.** We follow the security releases of various office projects and port the
  fixes that apply to our code.
- **Library maintainers and vulnerability databases.** We follow the advisories of the libraries we embed
  (CVE, GitHub and OSV databases), independently of when other office projects pick them up.
- **Our own work.** Fixes for issues found by our tests, our reviews and the reports we receive.

Every security update is checked against our layout regression set (74 Word documents plus PowerPoint and
Excel references) before it is integrated.
- **Dependencies.** An automated scan runs on our build machine: OSV-Scanner on every dependency manifest
  (npm, Python, C/C++ bundled libraries) and Trivy on the server image. A weekly report lists new findings by
  severity; findings in code we ship are handled with the targets above.
- **Desktop runtime.** The desktop app embeds Electron (Chromium and Node.js). We follow Electron security
  releases closely, because Chromium renders every opened document.
- **Converters.** Opening a crafted file is the main attack surface. In the desktop app converters run as
  WebAssembly inside the sandboxed renderer; on the server they run as separate processes. Fuzzing of the
  converters is planned.
- **Shipped vs. not shipped.** Scanners also report development tools, test fixtures and vendored lock files
  that are not part of any release. We triage those separately and say so when a finding does not affect a
  release.

## Security check before each release

Every release follows the two mandatory checks in [docs/release-security-gate.md](docs/release-security-gate.md):
a pre-build check (S1, valid 6 hours) and a pre-publication check (S2, valid 3 hours).

### 2027-01-01 (server security update 0.9.9-security.3)

- **Current server image:** `ghcr.io/leag1234/elixiroffice-server:v0.9.9-security.3` (`sha256:cfa4c372ede43dea4409962f39db9e543d60b2c1811790cef612743f3ac00295`). Source: release `v0.9.9-security.3`, archive SHA-256 `e8e59823d0654a4473a7fc4267e9bd92ff08c42ab1432f0aabf338a228c424f1`. It replaces 0.9.9-security.2.
- **Fix, custom functions stored in a spreadsheet:** a spreadsheet can carry custom functions, which are program code. That code ran as soon as the spreadsheet was opened in the editor, without the macro question, and on the server during a conversion, for example to PDF. Now the editor asks first, as it does for macros, and the converter never runs it. Severity high, no CVE. The fix comes from Euro-Office (five commits, public sdkjs branch `security/0.9.9-custom-functions`).
- **Desktop apps:** they use the same code, so they are affected. The fix comes with 1.0. Until then, open spreadsheets from unknown senders with care.
- **Document engine image:** by code reading, `elixiroffice-docengine:0.9.9-security.1` is affected too: a conversion runs the code inside its container. Its update comes with 1.0. Until then, do not give it spreadsheets from unknown senders.
- **Checks (S1 and S2 passed, records in `security/gates/`):**
  - a harmless test spreadsheet whose custom function writes a word in a cell: with 0.9.9-security.2 the word appears at opening and in the PDF; with 0.9.9-security.3 it does not appear in the PDF, and in the editor only after Yes to the macro question;
  - spreadsheet engine tests: 1,488 checks of the API page pass; other test pages that fail give the same results before and after the change;
  - health check, `POST /docbuilder` answers 403, the converter refuses requests without a token;
  - Word, Excel and PowerPoint documents, and a document with an OpenType/CFF font, convert to PDF;
  - Nextcloud 33 with the ONLYOFFICE connector: docx, xlsx and pptx open, are edited and are saved, with both images;
  - Trivy: no critical or high finding in either image, and none with an available fix.
- **Known limits:** the images still contain OpenSSL 4.0.1 in the converter libraries, and further hardening of the script engine of the converter is not included; both come with 1.0.

### 2026-12-31 (server security update 0.9.9-security.2)

- **Current server image:** `ghcr.io/leag1234/elixiroffice-server:v0.9.9-security.2` (`sha256:7922f234599a1a38ad3aa18f52ce6f9eba9f807848e05082d44a6a6201cd47f4`). Source: release `v0.9.9-security.2`, archive SHA-256 `fbf5889e10fbf575e6db2f9127ea9e4ef2a256bb1eebeeefc38d6896662e7a90`. It replaces 0.9.9-security.1.
- **Fix 1, WebSocket library:** `ws` 8.23.0 to 8.23.4 (CVE-2026-162252, CVE-2026-162253, CVE-2026-162251, CVE-2026-162250). Crafted frames could crash or block the document service; by code reading, this can happen before the client's token is checked. Severity high, denial of service, no access to documents. The last of the four did not apply here (message compression is off).
- **Fix 2, download command:** an editor's download command takes a source address only from a verified token. Before, a signed-in user could make the server fetch a public address of their choice. Severity medium, no CVE.
- **Fix 3, Node.js:** the service programs contain Node.js 24.24.0 (security release of 2026-12-09) instead of 24.22.1. The record `security/gates/0.9.9-security.1-S1.json` said 24.23.0; that was wrong.
- **Fix 4, system packages:** Ubuntu packages up to date on 2026-12-31, including SQLite, curl, glibc, expat and sudo.
- Fixes 1 to 3 are in the public server branch `security/0.9.9-ws`. The desktop apps are not concerned by fixes 1 to 4.
- **Checks (S1 and S2 passed, records in `security/gates/`):**
  - server unit tests: 1,219 passed, 1 skipped (run before the Node.js change);
  - `ws` 8.23.4 and Node.js 24.24.0 read in the finished images, standard and Murena;
  - health check, `POST /docbuilder` answers 403, the converter refuses requests without a token;
  - Word, Excel and PowerPoint documents, and a document with an OpenType/CFF font, convert to PDF;
  - Nextcloud 33 with the ONLYOFFICE connector: docx, xlsx and pptx open, are edited and are saved, with both images;
  - Trivy: no critical or high finding in either image, and none with an available fix.
  - The `ws` attack itself was not simulated.
- **Known limit:** the images still contain OpenSSL 4.0.1 in the converter libraries; the update comes with 1.0.

### 2026-12-29 (desktop 1.0.0 release candidate 5, build 137)

- Pre-build security check (S1) ran on the release commit; the pre-publication check (S2) runs before publication.
  Desktop production dependencies: 0 high or critical.
- Desktop: Electron 45.8.2 (Chromium 156.0.8078.159, Node.js 24.24.0) is unchanged.
- Correction of 2026-12-30: this entry first said that Electron 45.8.2 contains all the Chrome fixes of 2026-12-17.
  Two of high severity are missing: CVE-2026-155243 (use after free in XML/XSLT) and CVE-2026-155245 (use after free in
  Paint). Release candidates 4 and 5 are affected. Electron 45.8.3, published on 2026-12-30, contains both fixes and
  will be used for 1.0. Exposure is reduced: the main windows load only local application pages, and the application
  does not use XSLT.
- No new security fix in Euro-Office or ONLYOFFICE since the check of release candidate 4.

### 2026-12-29 (desktop 1.0.0 release candidate 4, build 136)

- Pre-build security check (S1) ran on the release commit; the pre-publication check (S2) runs before publication.
  Desktop production dependencies: 0 high or critical.
- Desktop: Electron 45.8.2 (Chromium 156.0.8078.159, Node.js 24.24.0) replaces 44.13.3. It contains the fix for
  CVE-2026-155242 (critical: use after free in Chromium FileAPI, published 2026-12-17, fixed in Chrome
  159.0.8154.112), which no Electron 44 release has. Exploiting it needs script content running in an application
  window; ElixirOffice windows do not navigate to outside web content, but 0.9.9 and release candidates 1 to 3 are
  affected and should be updated.
- The daily reviews from 2026-12-18 to 2026-12-28 missed this fix: they compared Electron 44.x releases only. They now
  also check each Chromium security fix against the Chromium version shipped in the application.
- Printing: a direct print from the print panel goes only to a printer that the operating system lists; any other
  printer name opens the system print dialog instead.
- Server (not part of the desktop app): the download command no longer takes a source address from the request; only
  a verified download token can set one (same flaw class as CVE-2026-93644). It ships with the 1.0 server images.

### 2026-12-28 (desktop 1.0.0 release candidate 3, build 128)

- Pre-build security check (S1) ran on the release commit; the pre-publication check (S2) runs before publication.
  Server images (plain and Murena) of the newest build: 0 critical, 0 high. Desktop production dependencies: 0 high or
  critical. Electron 44.13.3 is the newest 44.x release. No new upstream security fix since the last daily review.
- Converters: since 0.9.9 the converters of the desktop app stopped on a picture that no other format check
  recognised, because the HEIC/AVIF check was compiled without its library; a picture linked by web address stopped
  them the same way. Such documents could not be opened (no code execution). HEIF decoding is now off in these
  converters, and a linked picture is reported as missing: the converter never opens a network connection.

### 2026-12-25 (desktop 1.0.0 release candidate 2, build 123)

- Pre-build security check (S1) ran on the release commit; the pre-publication check (S2) ran before publication.
- Privacy: Electron's built-in spellchecker downloaded Hunspell dictionaries from Google (redirector.gvt1.com) at
  startup on Windows and Linux, up to and including 1.0 RC1. It is now disabled for every window and session, with an
  unreachable dictionary URL as a second barrier, and Chromium background services (safe browsing, translate,
  network time, DNS prefetch, field trials, domain reliability, media router, push messaging and others) are off. The
  only automatic connection left is the update check to api.github.com (on by default, no personal data, can be
  turned off in Options). A test fails if a new window or session skips this policy.
- OpenSSL: the server converter of the 1.0 RC1 sources was still built with OpenSSL 4.0.3, because the OpenSSL
  recipe version, the cache key of the third-party build, was not changed with the 4.0.4 pin. That server image was
  not published. The recipe versions are bumped; the desktop converters were already on 4.0.4 and are rebuilt from the
  same sources.

### 2026-12-24 (desktop 1.0.0 release candidate 1, build 118)

- Pre-build security check (S1) ran on the release commit; the pre-publication check (S2) ran before publication.
- Converter (desktop): OpenSSL 4.0.4, and every third-party library is built from its pinned source
  (libxml2 2.15.4, libpng 1.6.59, ...). This fixes the OpenSSL 4.0.1 problem described in the correction of
  2026-12-22 for the desktop apps; the server images follow in the next server release.
- Converter: the PDF font subsetting fix of the server security update 0.9.9-security.1 (crafted CFF/Type2
  fonts, heap out-of-bounds write) is now in the desktop apps too.
- Correction: the separate PDF export runtime of the desktop apps was still built from the 0.8.0 core (up to
  and including 0.9.9), so it missed the core fixes made since November, among them the font subsetting fix
  above. It is now built from the same core as the converter, and release builds refuse a runtime built from
  another core. This runtime does not contain OpenSSL.
- Desktop: Electron 44.13.3, the latest 44.x release, with Node.js 24.24.0.
- Not affected, reviewed: Crypto++ CVE-2026-158644 (the converter does not use binary-field elliptic curves),
  OpenJPEG JPIP advisories (JPIP is not built).
- Deferred, unchanged plan: vendored xpdf 4.03, dcraw 8.93, ICU 74.2 and HarfBuzz 8.5.0 (CVE-2026-113679 and
  CVE-2026-113680, fixed in 15.x).
- Dependency scan (OSV): 2 new findings, none high or critical in shipped components. npm audit of the desktop
  production dependencies: no high or critical finding.

### 2026-12-22 (correction: OpenSSL in the converter; fixed for the next release)

- **Correction.** The entry of 2026-11-09 (desktop 0.7.0) and later ones list OpenSSL 4.0.3 in the converter.
  That was wrong: core's third-party build downloads prebuilt libraries from a shared cache keyed by library
  name and recipe number, not by source version, and the recipe number was not changed with the OpenSSL pin.
  Builds kept OpenSSL **4.0.1** (9 June 2026): measured in the server images 0.9.9 and 0.9.9-security.1 and
  the docengine image (statically linked in `libkernel_network.so`). The desktop converter (wasm) is built by
  the same mechanism and is presumed affected; the version string is not kept in the wasm binary. The other
  libraries of the server image match their pinned versions (checked in the binaries: libpng 1.6.59,
  libjpeg-turbo 3.2.1, zlib-ng 2.3.3, ICU 74, OpenJPEG 2.5.4).
- **Assessment.** The converter uses OpenSSL as an HTTPS client (downloading documents and images) and for
  hashing; it runs no TLS server and no QUIC, DTLS or CMP. Most of the advisories fixed after 4.0.1 are in
  those areas. We found no critical issue reachable in this use, so the fix ships with the next release
  rather than as a separate security update.
- **Fix.** OpenSSL 4.0.4 (2026-12-01). The server and wasm builds now build every third-party library from
  its pinned source (`REMOTE_CACHE_TYPE=none`), and a pin change must also change the recipe number. The
  nightly CVE check of bundled C/C++ libraries now regenerates its inventory from the core sources every
  night (44 components; it had been written by hand on 2026-11-09 and missed about 15 libraries).
- **Pending for the release candidate:** OpenJPEG (a fix after 2.5.4, not yet released), HarfBuzz 8.5.0
  (CVE-2026-113679 and CVE-2026-113680, fixed in 15.x), libxml2 2.15.4 (advisories of November and December
  without an upstream fix yet).

### 2026-12-21 (server security update 0.9.9-security.1)

- **Current server image:** `ghcr.io/leag1234/elixiroffice-server:v0.9.9-security.1` (`sha256:a219de1166aa12d967a8809e29ca8f01eca775f91cb7892a03337e3ec239ff3f`). Source: release `v0.9.9-security.1`, archive SHA-256 `736ac2e98b72055314263db081f0aa0236ce269e345f74c3ffda6a6ff8190c01`. It replaces the 0.9.9 server image.
- **Fix 1, PDF font subsetting:** when a document was converted or saved to PDF, the converter checked embedded CFF/Type2 font data too little. A crafted font could make it write outside an internal array (heap out-of-bounds write) and read outside several font tables. Severity high, no CVE. The 43 upstream fixes of the 9.3 maintenance branch (2026-12-09 to 2026-12-17) with their tests, in the public core branch `security/0.9.9-pdf-cff`.
- **Fix 2, reconnect callback:** when a user reconnected to an editing session, the server could restore the callback address of another session whose record had been re-created. The session token now carries a hash of its own callback, and the version view keeps no client callback address. Severity medium, no CVE. Upstream fixes in the public server branch `security/0.9.9-reconnect-callback`.
- **Document engine image:** `ghcr.io/leag1234/elixiroffice-docengine:0.9.9-security.1` (`sha256:a3c64420c6307e5cce39dde27dc391244eb757372ef048acc7cd4a386f9c647e`) carries fix 1; unit tests 71/71 and the hostile acceptance set 17/17 pass.
- The desktop apps are not affected by fix 2. Fix 1 also concerns PDF export in the desktop apps of 0.9.9; it ships in the next desktop release.
- **Checks (S1 and S2 passed, records in `security/gates/`):**
  - PDF unit tests 49/49 (25 new), converter tests 821/821, server unit tests;
  - health check, `POST /docbuilder` answers 403, the converter refuses requests without a token;
  - Word, Excel and PowerPoint documents, and a document with an OpenType/CFF font, convert to PDF;
  - Trivy: no critical or high finding in the server image and the Murena Office image (same results as 0.9.9);
  - upstream 9.3 maintenance branch: the remaining new commits harden the document builder only, which is off by default.

### 2026-12-19 (release 0.9.9)

- Pre-build security check (S1) ran on the release commit.
- Desktop: Electron 44.13.3, with the Node.js 24.24.0 security release of 2026-12-07 (deferred in 0.9.8) and backported ANGLE, Chromium, Dawn, icu, libvpx, Skia, V8 and WebRTC fixes.
- Engine: the converter and the editors include the upstream fixes of the last two months, among them bounded reads in the SVM image reader, the PDF writer under memory pressure, escaping of frame titles in OpenDocument files, the plugin HTML paste and the macro sandbox (no access to the global eval or the async function constructors). The server includes the signed-url fix shipped in 0.9.8-security.4 and the V8 14.6 JavaScript engine.
- Node.js in the packaged server binaries stays on 24.23.0: the base binary used to package the server is still not available for 24.24.0. The server runs behind its reverse proxy, which terminates TLS, and does not use HTTP/2. Deferred until that binary is available.
- Upstream hardening of the document builder and of WOPI tokens that is only on the 9.3 maintenance branch is not merged yet; both features are off by default.
- Dependency scan (OSV): the 28 new findings are in build and test tooling only. In the production dependencies of released components, the high findings left are request-filtering-agent (reviewed as not affected) and tedious (only reachable from a hostile Microsoft SQL server; the server uses PostgreSQL). npm audit of the desktop production dependencies: no high or critical finding.
- Container images: the 0.9.8-security.4 server image, the matching Murena Office image and an image built from the 0.9.9 server sources have no critical or high finding.
- Vendored C/C++ check: V8 is now 14.6; xpdf 4.03, dcraw 8.93, ICU 74.2 and HarfBuzz stay on the plan.

### 2026-12-18 (server security update 0.9.8-security.4)

- **Current server image:** `ghcr.io/leag1234/elixiroffice-server:v0.9.8-security.4` (`sha256:b5a4fdff273accf4035f5c00bf6c3c9c0d64a1243f61b96833ccb430b98c55d9`). Source: release `v0.9.8-security.4`, archive SHA-256 `5e80b1849daaad13e6644eff7abeee266f913989f63a6891f335c2016faaf6ee`. It replaces `security.3`.
- **Fix:** the open download of an editor is an authorized request only for the url that a verified token signed. Before, a signed-in user who reconnected to a session could make the server download a url of their choice. That download skipped the private-address filter, with the default `directIfIn.jwtToken` setting (server-side request forgery into the internal network). Severity high, no CVE. Backport of the upstream fix (two commits), with its unit tests.
- **Pre-build check (S1):** upstream server and core security commits since 0.9.8-security.3 reviewed; this was the only one we did not have. npm audit of the shipped server components: no new high or critical finding (request-filtering-agent is used with our crash-safe wrapper; the SpellChecker findings are not in the image).
- **Checks:**
  - server unit tests, including the 6 new ones (4 of them fail without the fix);
  - health check, `POST /docbuilder` answers 403;
  - the fix is present in the server binary;
  - Word, Excel and PowerPoint documents open in the editors;
  - Trivy, standard and Murena images: no critical or high finding;
  - full build of the source archive without any cache.

### 2026-12-16 (server security update 0.9.8-security.3)

- **Current server image:** `ghcr.io/leag1234/elixiroffice-server:v0.9.8-security.3` (`sha256:8f83c7df45d876fe599af250a68e874fac1d303599de3624440e273be87ae06d`). Source: release `v0.9.8-security.3`, archive SHA-256 `bb0ca8fc08f8194f453eb4c431ac1b8a6cbb91b90c299869e7a9feedd6515bd1`. It replaces `security.1` and `security.2`.
- **Fixes beyond security.1:**
  - The converter fixes for CVE-2026-110385 and CVE-2026-113627: unsafe converter parameters are rejected, and native file and font reads are checked by path component.
  - 22 memory-safety fixes of the format readers.
  - The server's private-address filter now also covers HTTPS: request-filtering-agent 2.0.1 with a wrapper that turns a blocked address into a request error instead of a crash (GHSA-r3r9-wp5j-pq5g). Reported by the Murena infrastructure team.
- **Build fix:** V8 8.9.45 is checked out by commit hash, because chromium.googlesource.com no longer publishes its tag. `security.2` had the same runtime code, but could not be built without an existing V8 cache.
- **Checks:**
  - full build from scratch, without any cache;
  - health check, `POST /docbuilder` answers 403;
  - fix markers present in the converter libraries and the server;
  - Nextcloud with the ONLYOFFICE connector: connection, Word, Excel and PowerPoint open, saving back;
  - Trivy: no critical or high finding.

### 2026-12-16 (server security update 0.9.8-security.1)

- **CVE-2026-110385 and CVE-2026-113627 (document builder API).** Every server image from 0.9.4 to 0.9.8 was affected.
  - The first flaw let a script sent to `POST /docbuilder` add parameters to the converter task and run commands as the server user.
  - The second let it read files outside the job folder, including the key that signs session tokens.
  - An ordinary editor token was enough, and public proofs of concept exist.
  - The desktop app does not run this API and is not affected.
- **Fixed in the server image `ghcr.io/leag1234/elixiroffice-server:v0.9.8-security.1`** (`sha256:42cf7f9f79a606e76d19ea3cf36ea8b1f2188a114521c0f95ea2230fb82f2f97`):
  - The document builder API is off by default (`services.CoAuthoring.server.docbuilderEnable`), and `/docbuilder` answers 403. The editors and the Nextcloud connector do not use it.
  - Each token is bound to the operation it authorizes, so an editor token is refused for other operations.
  - The converter and the document builder start with a short list of environment variables, without the database or token secrets.
  - Downloads, the AI proxy, storage paths, save keys and redirects get further checks from Euro-Office's stable 9.3 branch. A download address that a verified token does not name is now refused.
  - Only the server services change: the converter, the editors and the fonts are those of 0.9.8.
- **Converter part.** The same fixes inside the converter (unsafe converter parameters rejected, native file reads checked by path components), and 22 memory-safety fixes of the converters, are in the public `security/0.9.8-docbuilder` branches of the server and core repositories. They ship in release 0.9.9.
- **Checks.**
  - Server unit tests: 399 passed.
  - Nextcloud with the ONLYOFFICE connector: connection check, opening of Word, Excel and PowerPoint files, and saving back all work.
  - Image scan (Trivy): no critical or high finding. The 298 medium findings are in Ubuntu 24.04 base packages, as in 0.9.8.
- **Why our checks did not catch it.** Euro-Office published the fixes on 2026-12-07 and 08, before our 0.9.8 checks of 2026-12-09. Those checks look for vulnerable packages, which these flaws are not. From now on, a daily review also reads the security commits of the projects we build on and compares them with our code.
- **Macros.** In the editors, a macro could reach the browser's global `eval` and the async function constructors, and so run code outside the limits of a macro. This is fixed in 0.9.9.

### 2026-12-09 (release 0.9.8)

- Pre-build security check (S1) ran on the release commit.
- Converter: 13 memory-safety fixes from Euro-Office, all bounding reads of untrusted file data: XLS marker and series colour indexes and hyperlink strings, DOC formatted disk pages, PPT embedded object buffers, RTF text runs, the OLE compound file reader, EMF+ bitmaps and DOCX renderer dash arrays, plus the PDF writer without installed fonts and argument checks in the document builder. New conversion runtime `5106a3007560-67f346050612-st`; a 300-file Office round trip gives the same documents as before.
- Editors: 39 crash and security fixes from ONLYOFFICE and 46 bug fixes from Euro-Office, each read before integration. Security-relevant: text shown in macro, PDF form, spreadsheet warning and plugin dialogs is escaped, and on servers the co-editor avatars and the version history are escaped.
- Electron stays on 44.12.1: 44.12.2 (2026-12-08) contains no security fix.
- Node.js security releases of 2026-12-09 (22.24.0, 24.24.0, 26.15.0): no Electron release ships Node.js 24.24.0 yet, and the base binary used to package the server is not yet available for it. The server runs behind its reverse proxy, which terminates TLS, and does not use HTTP/2; desktop updates are verified with their own signature, independently of TLS. Deferred to a follow-up release as soon as both are available.
- Dependency scan (OSV): no new finding. In the production dependencies of released components, the only high or critical finding left is request-filtering-agent 1.0.5 in the server, still reviewed as not affected. npm audit of the desktop production dependencies: 0 findings.
- Container images: the published 0.9.7 server image has no critical or high finding. The 0.9.7 Murena Office image has high findings in two Ubuntu 24.04 base packages (dbus CVE-2026-143951, glibc CVE-2026-136270); fixed packages are available and the 0.9.8 images install them when they are built.
- Vendored C/C++ check: unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2 and HarfBuzz stay on the plan).
- Container images built for 0.9.8 (2026-12-10): the server image ghcr.io/leag1234/elixiroffice-server:v0.9.8 (sha256:9e83cced...) has no critical or high finding (Trivy; medium 127, low 37); the Murena Office image v0.9.8_murena.20261210 has no high or critical finding in its merge request scan; the docengine 0.9.8 image passed its hostile-file acceptance set (17/17).

### 2026-12-05 (release 0.9.7)

- Release with the fixes and changes listed in the changelog since 0.9.6 (DocumentServer pins: sdkjs and web-apps;
  core and the conversion runtime `f77735e26e75-ebce3cfc1c14-st` unchanged).
- Electron 44.12.0 -> 44.12.1, the latest 44.x on 2026-12-05: backported upstream fixes in ANGLE, Chromium, Dawn,
  dxc, ICU, leveldb, libvpx, Skia and V8 (electron/electron#56149). The release notes list no CVE identifiers. The
  signed update policy and the QA baseline were re-qualified for 44.12.1 in the same change.
- Dependency scan (OSV) of 2026-12-05: no finding new since 2026-12-04. The eight findings new on 2026-12-04 are all
  outside the production dependencies of released components: cross-spawn GHSA-m6qr-m48x-3xhh (Windows argument
  injection) in server build scripts and development tooling, while FileConverter already ships cross-spawn 7.1.2 and
  the server runs on Linux only; websocket-driver GHSA-j7r2-xppq-m353 in the SpellChecker (not in our server image)
  and the AdminPanel client (built to static files). In the production set, the only high or critical finding left is
  request-filtering-agent 1.0.5 in the server, still reviewed as not affected.
- Vendored C/C++ check: unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2 and HarfBuzz stay on the plan).
- npm audit of desktop/package-lock.json: production dependencies 0 findings. The 12 remaining findings (1 high,
  11 moderate: tar, minimatch, glob and the electron-builder chain) are build tooling on the build machines only.
- New code in this release: the docengine image (headless conversion and document builder, published separately for
  automated use) refuses hostile packages before conversion: zip bombs (size and per-entry ratio), path traversal,
  symlink, duplicate and overlapping entries, DTDs in XML parts and encrypted OLE files. It runs without network, as
  a non-root user on a read-only root filesystem, and each document-builder job has a wall-clock timeout and a
  resident-memory cap. The desktop application gets no new network access.

### 2026-12-02 (release 0.9.6)

- Release with the fixes and changes listed in the changelog since 0.9.5 (DocumentServer pins: sdkjs, web-apps, core
  with the new conversion runtime `f77735e26e75-ebce3cfc1c14-st` for the Markdown import, and the server).
- Server dependencies: three advisories published on 2026-12-01 are fixed in the server: GHSA-37g9-w4hg-h9qr (ws,
  memory exhaustion through automatic pong replies) with ws 8.21.3 -> 8.23.0 through an npm override, because
  engine.io and socket.io-adapter pin ws ~8.21.0; GHSA-v775-f652-7rv6 (engine.io, denial of service through an
  unhandled upgrade error) with engine.io 6.6.11 -> 6.6.13; GHSA-ghv9-86vm-4v8m (cross-spawn, command injection
  with batch files on Windows) with cross-spawn 7.0.6 -> 7.1.2 in FileConverter (the server runs on Linux only, so
  it was not exploitable). Checked with a socket.io websocket round trip on ws 8.23.0 and the DocService unit tests
  (98 passed, 1 skipped).
- Dependency scan (OSV) re-run on 2026-12-02 after these updates: in the production dependencies of released
  components, the only high or critical finding left is request-filtering-agent 1.0.5 in the server, still reviewed
  as not affected. The 63 findings new since the previous run are all outside that production set (build and
  development tooling, vendored test trees of web-apps, the AdminPanel client, the example application).
- Vendored C/C++ check of 2026-12-02: unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2 and HarfBuzz stay on the
  plan).
- Container image scan (Trivy), 2026-12-03: no critical or high finding in either 0.9.6 server image. The plain
  image `elixiroffice/documentserver:v0.9.6` has 152 medium and 38 low findings, all in Ubuntu 24.04 base packages (no
  finding in the bundled JavaScript or the converter). The Murena Office image `v0.9.6_murena.20261203`, built from the
  same source archive by the e/infra/office CI, passed that project's image scan (no high or critical finding).
- Electron 44.11.6 -> 44.12.0 (Chromium 152.0.7977.169 unchanged, embedded Node.js 24.22.3 -> 24.23.0, V8
  15.2.124.45). The release notes list no CVE identifiers. The signed update policy and the QA baseline were
  re-qualified for 44.12.0 in the same change.
- npm audit of desktop/package-lock.json: production dependencies 0 findings. Build tooling updated without
  breaking changes: cross-spawn 7.1.2, tar 7.5.24, undici 6.29.1 and 7.30.3, fast-uri 3.1.9. Left: minimatch
  (moderate) and tar up to 8.0.1 (fixed only in tar 8, which electron-builder and node-gyp do not accept yet); both
  run on the build machines only and are not part of the packaged application.
- New code in this release: a container check refuses damaged or fake documents before conversion (it reads only
  the ZIP central directory or the OLE header, no decompression); the editors receive the system regional format;
  new documents get the system default permissions (0666 minus the user umask, as Microsoft Office does) while the
  application's own logs, diagnostics and caches stay readable by the user only. No new network access.

### 2026-11-26 (release 0.9.5)

- Release with the fixes and changes listed in the changelog since 0.9.4 (DocumentServer pins: sdkjs, web-apps and the
  server example app; core unchanged, same conversion runtime as 0.9.4).
- Dependency scan (OSV, nightly) of 2026-11-26: 1087 findings, none new since 2026-11-25 and none gone. The shipped
  high finding (request-filtering-agent 1.0.5 in the server) stays reviewed as not affected. The vendored C/C++ check of
  2026-11-26 is unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz stay on the plan).
- Container image scan (Trivy, nightly) of 2026-11-26 on the server image: 0 critical, 0 high, 192 medium, 47 low;
  unchanged in count since the previous nightly and all reviewed as not affecting the shipped configuration.
- Electron 44.11.5 -> 44.11.6 (Chromium 152.0.7977.169 unchanged, embedded Node.js 24.22.3 unchanged). 44.11.6 adds
  backported security fixes from upstream Chromium, V8, Skia, PDFium, ANGLE, Dawn, FFmpeg and WebRTC. The release
  notes list no CVE identifiers. The signed update policy and the QA baseline were re-qualified for 44.11.6 in the
  same change.
- npm audit of desktop/package-lock.json: production dependencies 0 findings; the full tree has the same 8 findings as
  for 0.9.4 (1 high, 7 moderate), all in build tools (undici, minimatch, fast-uri, electron-builder and helpers); they
  run on the build machine only and are not part of the packaged application.
- New code in this release: see the changelog; no new network access.

### 2026-11-23 (release 0.9.4)

- Release with the fixes and changes listed in the changelog since 0.9.3 (DocumentServer pins: sdkjs, web-apps and the
  server example app; core unchanged, same conversion runtime as 0.9.3).
- Dependency scan (OSV, nightly) of 2026-11-23: 932 findings, none new since 2026-11-22 and none gone. The shipped high
  finding (request-filtering-agent 1.0.5 in the server) stays reviewed as not affected. The vendored C/C++ check of
  2026-11-23 is unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz stay on the plan).
- Electron 44.11.3 -> 44.11.5 (Chromium 152.0.7977.169 unchanged). 44.11.4 updates the embedded Node.js to 24.22.3 (security
  release of 2026-11-10) and fixes two small renderer issues; 44.11.5 adds backported fixes from upstream ANGLE, Chromium,
  Dawn, FFmpeg, PDFium, Skia, V8 and WebRTC, and fixes non-network Web Worker requests bypassing protocol.handle() and
  webRequest handlers. The release notes list no CVE identifiers. The signed update policy and the QA baseline were
  re-qualified for 44.11.5 in the same change.
- npm audit of desktop/package-lock.json: production dependencies 0 findings; the full tree has the same 8 findings as for
  0.9.3 (1 high, 7 moderate), all in build tools (undici, minimatch, fast-uri, electron-builder and helpers); they run on
  the build machine only and are not part of the packaged application.
- New code in this release: see the changelog; no new network access.

### 2026-11-22 (desktop test builds 91 and 92, not published)

- Internal test build of the fixes listed in the changelog since 0.9.3 (DocumentServer pins: sdkjs, web-apps and the
  server example app; core unchanged, same conversion runtime as 0.9.3).
- Dependency scan (OSV, nightly) of 2026-11-22: the 15 findings reported as new are the libtiff entries already reviewed
  for 0.9.3 (copy under openjpeg-2.4.0/thirdparty, not compiled). The shipped high finding (request-filtering-agent 1.0.5
  in the server) stays reviewed as not affected. The vendored C/C++ check is unchanged.
- Electron stays at 44.11.3 for this test build; 44.11.4 (embedded Node.js security release) and 44.11.5 stay planned as
  a separate, qualified change before the next release.
- New code since 0.9.3, all in the sandboxed renderer unless noted: STYLEREF fields in headers and footers, Ask Elixir
  accept/discard limited to its own revisions, AutoFilter search and list limit, faster list views, the start page tab
  mark, spreadsheet print defaults, dark Styles gallery previews, thin WMF/EMF hairlines on screen. In the main process:
  renaming the open file from the title bar (stays in the same folder, same destination checks as saving) and the view layout after maximize
  and restore on Linux. Server example app: save notices queue and idempotent retried final saves (Nextcloud connector).
  No new network access.

### 2026-11-19 (desktop 0.9.3, candidate)

- Release with the fixes and changes listed in the changelog since 0.9.2; the DocumentServer pins carry the editor and
  converter changes (sdkjs, web-apps; core unchanged).
- Dependency scan (OSV, nightly) of 2026-11-19: 15 findings new since 2026-11-18 (932 findings against 923, 6 left the
  database), all libtiff entries (CVE-2023-3164, CVE-2023-40745, CVE-2023-41175, CVE-2023-52355, CVE-2023-52356,
  CVE-2024-13978, CVE-2025-8176, CVE-2025-8851, CVE-2025-9900, CVE-2025-61143 to CVE-2025-61145, CVE-2026-4775,
  CVE-2026-52491, CVE-2026-52492) in the libtiff copy under openjpeg-2.4.0/thirdparty. That folder only serves the openjpeg
  command-line tools and is not compiled (the converter builds lib/openjp2 only), so the product is not affected. The shipped
  high finding (request-filtering-agent 1.0.5 in the server) stays reviewed as not affected. The vendored C/C++ check of
  2026-11-19 is unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz stay on the plan).
- Electron stays at 44.11.3 (Chromium 152.0.7977.169). Electron 44.11.4 and 44.11.5 now exist; 44.11.4 updates the embedded
  Node.js to 24.22.3 (security release of 2026-11-10), the other changes in both are fixes unrelated to document
  rendering. Changing the Electron version also changes the runtime that the signed update policy is qualified for, so
  it is a separate change that needs its own qualification and is not taken in this release. Documents open in a
  sandboxed renderer with Node integration off.
- npm audit of desktop/package-lock.json: production dependencies 0 findings; the full tree has the same 8 findings as for
  0.9.2 (1 high, 7 moderate), all in build tools (undici, minimatch, fast-uri, electron-builder and helpers); they run on
  the build machine only and are not part of the packaged application. The advisory GHSA-fc5q-39xc-vjpf (picomatch,
  4.0.7 in the lock file, a development-only dependency pulled in by tinyglobby) is not part of the packaged application.
- New code in this release (all in the sandboxed renderer unless noted): the spreadsheet Print entry and the printer list
  of the print page; the OpenDocument reader and writer fixes; the East Asian document grid and line height tables;
  Word character styles; per-family document icons; the macOS secondary click mapping; the tab throttle for idle
  documents; AutoRecover skipping unchanged documents; the Quick Access Toolbar option. In the main process: the Linux
  start check that no longer enables speech-dispatcher without its daemon, and the AI connection, which now accepts plain
  HTTP only for private-network host names and addresses (with a warning in the settings) and also trusts the certificate
  authorities of the operating system; certificate verification is never switched off, and public hosts still need HTTPS.
  No other new network access or file access.

### 2026-11-17 (desktop 0.9.2, candidate)

- Corrective release on top of 0.9.1 with two product-only fixes; the DocumentServer pins and the engine are unchanged.
- Dependency scan (OSV, nightly) of 2026-11-17: 0 new findings since 2026-11-16 (917 findings against 919, two left
  the database). The shipped high finding (request-filtering-agent 1.0.5 in the server) stays reviewed as not
  affected. The vendored C/C++ check of 2026-11-17 is unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2,
  HarfBuzz stay on the plan).
- Electron stays at 44.11.3, still the latest release of the 44 line (Chromium 152.0.7977.169). Electron 45 is a major
  update planned after qualification. Documents open in a sandboxed renderer with Node integration off.
- npm audit of desktop/package-lock.json: the same 8 findings as for 0.9.1 (1 high, 7 moderate), all in build tools
  (undici, minimatch, fast-uri, electron-builder and helpers); they run on the build machine only and are not part of the
  packaged application.
- New code in this release: the File menu shows the Print item that the print command opens (renderer only), and the
  save path skips a refused chmod on mounted volumes such as NTFS or FAT (only EPERM on the permission step of the
  temporary file, which is created with the original mode; other errors still fail the save). No new network access.

### 2026-11-16 (desktop 0.9.1, candidate)

- Dependency scan (OSV, nightly) of 2026-11-16: 0 new findings since 2026-11-15; one finding (a zlib copy under openjpeg
  thirdparty, not compiled) left the database. The shipped high finding (request-filtering-agent 1.0.5 in the server)
  stays reviewed as not affected. The vendored C/C++ check is unchanged (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2,
  HarfBuzz stay on the plan).
- Electron stays at 44.11.3, still the latest release of the 44 line (Chromium 152.0.7977.169). Electron 45 is a major
  update planned after qualification. Node.js 24.22.3 (security release of 2026-11-10) is not yet in an Electron release;
  documents open in a sandboxed renderer with Node integration off.
- npm audit of desktop/package-lock.json: the same 8 findings as for 0.9.0 (1 high, 7 moderate), all in build tools
  (undici, minimatch, fast-uri, electron-builder and helpers); they run on the build machine only and are not part of the
  packaged application.
- New code in this release: the release-link check now matches the repository name regardless of letter case and opens links
  in canonical form only (it still accepts only github.com release URLs of the project); the Markdown spell check ignores
  stale answers; the chart ribbon change groups edits into one undo step; the workbook reader fix only changes how the end of a
  drawing item is found while reading a file already opened in the sandboxed renderer; opening several files at start uses the
  existing file-open path and adds no new access. All run in the sandboxed renderer or the
  existing main-process update check, and add no new network access or file access.

### 2026-11-16 (desktop 0.9.0, candidate)

- Dependency scan (OSV, nightly) of 2026-11-15: 1 new finding since 2026-11-13, CVE-2026-85091 (zlib gzwrite, high) in the
  zlib copy under openjpeg-2.4.0/thirdparty. That folder only serves the openjpeg command-line tools and is not compiled
  (the converter builds lib/openjp2 only), and the bug is in the gz* file API, so the product is not affected. The
  libtiff findings of the same folder (15 on 2026-11-13) are gone from the database since 2026-11-14. The shipped high
  finding (request-filtering-agent 1.0.5 in the server) stays reviewed as not affected.
- Bundled C/C++ libraries (vendored check of 2026-11-15): no new finding; the pending components
  (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz) stay on the plan.
- Electron stays at 44.11.3, the latest release of the 44 line (Chromium 152.0.7977.169, V8 15.2). Electron 45.3.2 exists
  (Chromium 156) but is a major update, planned after qualification, not taken in this release.
- Node.js: Electron 44.11.3 embeds Node 24.22.2; Node 24.22.3 (security release of 2026-11-10) is not yet in an Electron
  release. Windows opening documents run sandboxed with Node integration off; we take the fix with the next Electron release.
- npm audit of desktop/package-lock.json: 8 findings (1 high, 7 moderate), all in build tools (undici 6.29.0 under
  node-gyp and 7.30.0 under @electron/get; minimatch, fast-uri, electron-builder 26.15.3 and its helpers). They run on
  the build machine only and are not part of the packaged application; the undici and electron-builder updates are kept
  for a separate toolchain change.
- New code in this release: Read Aloud uses the speech voices of the operating system and writes nothing to the
  document; the graphics acceleration option only adds a Chromium command line switch read at start; the new Word, Excel and
  PowerPoint ribbon features (Sort, Thesaurus, Workbook Statistics, WordArt, charts, tables) run in the editor inside the
  sandboxed renderer; the PPTX reader change (no-fill table borders) runs in the same renderer.

### 2026-11-13 (desktop 0.8.0, candidate)

- Dependency scan (OSV, nightly) of 2026-11-13: 6 new findings. The high ones (GHSA-xcvg-w56q-r89m, Pillow) concern
  the Python requirements of the desktop and fidelity test tools, which are not shipped. The shipped high finding
  (request-filtering-agent 1.0.5 in the server) stays reviewed as not affected.
- Bundled C/C++ libraries (vendored check of 2026-11-13): no new finding; the pending components
  (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz) stay on the plan.
- Electron 44.11.2 -> 44.11.3 (fixes backported from Chromium, V8, Skia, ANGLE, Dawn and ICU).
- Local file links (#77): the editor page cannot open a file itself; it asks the application through a dedicated
  bridge, which accepts local links only, refuses programs, scripts, installers and disk images (also behind a
  symbolic link), and asks a native question (Cancel by default) before the system opens the file.
- New code in this release that reads document data (style ids, WordArt text paths, extended chart data and labels)
  runs in the WebAssembly converter and the editor inside the sandboxed renderer.

### 2026-11-12 (desktop 0.7.3, candidate)

- Dependency scan (OSV, nightly) of 2026-11-12: 18 new findings. Seven are in the libtiff copy under
  openjpeg-2.4.0/thirdparty (CVE-2023-52355, CVE-2023-52356, CVE-2025-61144, CVE-2025-9900, CVE-2026-4775,
  CVE-2026-52491, CVE-2026-52492): that folder only serves the openjpeg command-line tools and is not compiled
  (the converter builds lib/openjp2 only), so the product is not affected. PYSEC-2026-4363 (Pillow) concerns
  the Python requirements of the test and fidelity tools, not shipped. The remaining findings are medium or low
  in development dependencies.
- Bundled C/C++ libraries (vendored check of 2026-11-12): no new finding; the pending components
  (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz) stay on the plan.
- Electron 44.11.1 -> 44.11.2 (stops trusting revoked eMudhra RSA intermediate certificates).
- New code in this release reads data from documents: positional tabs, compatibility flags, the autoSpaceDE /
  autoSpaceDN paragraph properties and VML stroke widths. All of it runs in the WebAssembly converter and the
  editor inside the sandboxed renderer, with fixed-size values only.

### 2026-11-11 (desktop 0.7.2, published 2026-11-11)

- Dependency scan (OSV, nightly) of 2026-11-11: 15 new findings, all in JavaScript dependencies of the
  server (node-forge and fast-xml-parser, advisories published on 2026-11-10 and 2026-11-11). Two are
  rated high (GHSA-6qrw-m8cv-hcxf, RSA signature forgery; GHSA-rhr8-3pm8-cq29, ASN.1 resource
  exhaustion), the others medium or low. node-forge in the server dependencies (1.4.2, pulled by
  win-ca) and fast-xml-parser 5.11.2 (pulled by the Azure storage client) are updated to node-forge 1.4.3
  and fast-xml-parser 5.12.0. The server code itself does not use node-forge (it verifies certificates with
  the Node.js crypto module).
- Findings in the AdminPanel client lock file (node-forge 1.3.1) concern the webpack development server
  only; the client is built to static files and node-forge is not part of the shipped client. The lock
  file is updated to 1.4.3 anyway. fast-xml-parser 4.5.0 in the document server example application
  (a sample, not part of the desktop app) is not changed.
- Bundled C/C++ libraries (vendored check of 2026-11-11): no new finding; the pending components
  (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz) stay on the plan.
- Electron 44.10.2 -> 44.11.1 (44.11.0 and 44.11.1 carry backported Chromium, V8, PDFium, Skia, ANGLE and
  FFmpeg fixes).
- New code in this release reads data from documents: fonts embedded in Word files (the converter
  de-obfuscates them, checks the font signature, limits sizes and keeps only files inside the document's
  media folder) and picture bullets. Both run in the WebAssembly converter inside the sandboxed renderer.

### 2026-11-10 (desktop 0.7.1, server 0.7.1, published 2026-11-10)

- Dependency scan (OSV, nightly) and bundled C/C++ library check of 2026-11-10: no new finding since
  0.7.0; the pending components (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz) stay on the plan.
- Electron 44.10.2 is still the latest 44.x release.
- Public source packets: the filter that removes secrets matched CSS custom properties starting with
  `--sk-` as API keys and rewrote them; it now only matches a key that is not part of a longer name,
  and the packet check fails if a placeholder token remains in the public trees.

### 2026-11-09 (desktop 0.7.0, published 2026-11-10)

- Dependency scan (OSV, nightly): no new finding in shipped JavaScript code. The scan now also lists the
  third-party copies bundled inside the OpenJPEG source tree (libtiff, libpng, zlib, lcms2 under
  `thirdparty/`); they are not built (OpenJPEG links our own libtiff 4.7.2, libpng 1.6.59 and zlib 1.4),
  so these findings do not apply.
- Bundled C/C++ libraries: the inventory used by the nightly CVE check was still describing the versions
  before the 0.6.6 update; it is corrected (libtiff 4.7.2, libpng 1.6.59, zlib 1.4, libxml2 2.15.4,
  FreeType 2.15.0, OpenJPEG 2.5.4, OpenSSL 4.0.3; JasPer and the unbuilt FreeType 2.5 copies removed).
  With the real versions the check reports 33 entries, all in the components already listed as pending
  (xpdf 4.03, dcraw 8.93, V8 8.9, ICU 74.2, HarfBuzz) plus CVE-2019-0190 matched on OpenSSL 4.0.3 by
  name only (an Apache httpd mod_ssl issue, not applicable). The pending components stay on the plan
  for the next releases.
- PDF viewer engine of the desktop app (the WebAssembly `drawingfile` module, previously a prebuilt
  binary from upstream) rebuilt from our converter sources with the updated libraries.
- Electron 44.10.1 -> 44.10.2 (backported Chromium, V8, Skia, PDFium and WebRTC fixes, Node.js 24.22.2).
- New binary property for character borders (run property type 57): older builds skip unknown
  properties, so documents saved by 0.7.0 still open in older versions.

### 2026-11-07 (desktop 0.6.6, server 0.6.6)

- Dependency scan (OSV): no new finding; the only high finding in shipped code (request-filtering-agent,
  GHSA-r3r9-wp5j-pq5g) stays verified not affected.
- Bundled C/C++ libraries: libxml2 2.9.14 -> 2.15.4, libtiff 3.9.4 -> 4.7.2, FreeType 2.10.4 -> 2.15.0,
  zlib 1.2.11 -> 1.4, libpng 1.5.26 -> 1.6.59, OpenJPEG 2.4.0 -> 2.5.4, OpenSSL 4.0.1 -> 4.0.3; JasPer
  1.900.1 removed (JPEG 2000 goes through OpenJPEG). This closes the known CVEs of these copies. The
  WebAssembly converters of the desktop app are rebuilt with them.
- Checked and not affected: curl (not built into the desktop app or the server converters; the server
  image uses the system package, covered by the image scan); FreeType 2.5.x copies (present in the source
  tree, not built).
- Still to update: xpdf 4.03, dcraw, V8 8.9, ICU, HarfBuzz (planned for the next releases).
- Electron 44.10.1: the newer 44.10.2 has the same Chromium and Node.js, so no security change is pending.

## Status (2026-11-02)

| Item | Status |
|---|---|
| October 2026 upstream security fixes (Brotli 1.2.1, converter format-string fix, Node.js 24, web editor fix) | merged |
| CVE-2026-111497, Brotli decoder (critical) | server converter fixed; WebAssembly converters and desktop Electron update in progress for desktop 0.6.3 |
| Server npm dependencies (socket.io-parser, engine.io, multer, express, axios, form-data, fast-xml-parser, nodemailer, sharp and others) | updated; no high or critical finding left in shipped server services |
| request-filtering-agent (GHSA-r3r9-wp5j-pq5g) | version in use verified **not affected** (blocks private addresses asynchronously); regression test added |
| Further upstream security fixes published in mid-October 2026 | being reviewed and ported |
| Server admin panel and example application | disabled by default (opt-in with `ADMINPANEL_ENABLED` / `EXAMPLE_ENABLED`) |

## Deploying the server safely

- Keep JWT enabled and use a long random secret.
- Serve the document server over HTTPS only.
- Keep the admin panel and example application disabled unless you need them.
- Keep the host's container runtime and operating system updated; use the latest image.
