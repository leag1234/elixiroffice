# ElixirOffice with OpenCloud (WOPI)

[OpenCloud](https://opencloud.eu) (the oCIS-based successor of ownCloud Infinite
Scale) can edit Word, Excel and PowerPoint documents with the ElixirOffice ribbon
UI through **WOPI**, using OpenCloud's own **collaboration** service. This is the
recommended integration: it needs **no custom code** and OpenCloud keeps control of
access — a user only reaches a document through their OpenCloud session.

This page documents a working setup. It was contributed by an ElixirOffice user
running OpenCloud in production; see the discussion that led to it for background.

## How it works

```
Browser ──> OpenCloud (web + proxy) ──WOPI──> ElixirOffice DocumentServer
                   │                                    │
             access control                       renders / edits
             (login, shares)                       the document
```

OpenCloud's `collaboration` service speaks the WOPI protocol to an OnlyOffice-
compatible document server. ElixirOffice *is* such a server (it is built on
Euro-Office / ONLYOFFICE Docs), so OpenCloud talks to it exactly as it would to a
stock OnlyOffice server, while the editor the user sees is the ElixirOffice ribbon.

Two consequences drive the rest of this guide:

- **The calls are server-to-server.** OpenCloud (and its WOPI discovery) must reach
  the DocumentServer directly. The DocumentServer therefore **cannot sit behind an
  interactive SSO** (forward-auth, login portal) nor behind a **scale-to-zero**
  proxy — see [Keep the DocumentServer always on](#keep-the-documentserver-always-on).
- **Access is a per-open token, not a shared secret.** For each document OpenCloud
  mints a WOPI **access token**; the DocumentServer signs its WOPI requests with
  **proof keys**; everything travels over **HTTPS**. The two services do **not** need
  to share a secret — see [DocumentServer JWT secret](#documentserver-jwt-secret).

## Use the published server image

Use the published image **`ghcr.io/leag1234/elixiroffice-server`**. It bundles the
web-apps (UI) **and** sdkjs (engine) **at the same version as the server services**.

This matters: WOPI works document-server-wide, but ONLYOFFICE-derived editors gate
the client against the server with a three-part version check. If you assemble your
own image and overlay web-apps or sdkjs built at a **different** version than the
server, you get one of two failures:

- client **newer** than server → an *"the editor has been updated, the page will
  reload"* pop-up loop, editing blocked;
- sdkjs at a different version than the server → **font metrics desynchronise** and
  glyphs **overlap** on first render (they snap back on click).

The published image avoids this by shipping a consistent set. Pin it by digest.

## Fonts for .docx fidelity

The published server image already ships the metric-compatible fonts that keep a
`.docx` laid out like Microsoft Word (Liberation for Arial/Times/Courier, Carlito
for Calibri, Caladea for Cambria), so nothing to install. Only if you **build your
own image**, add `fonts-liberation`, `fonts-crosextra-carlito`,
`fonts-crosextra-caladea` and `fontconfig`, then run `fc-cache -f` (the real
Microsoft fonts can go on top if their licence suits you).

## OpenCloud configuration

Enable the collaboration service and point it at the DocumentServer. With the
OpenCloud Compose deployment, set these on the `opencloud` service:

```yaml
environment:
  # Run the collaboration (WOPI) service alongside the others.
  OC_ADD_RUN_SERVICES: "collaboration"

  # Where OpenCloud is reachable by the DocumentServer for WOPI callbacks.
  COLLABORATION_WOPI_SRC: "https://cloud.example.com"

  # The document server.
  COLLABORATION_APP_NAME: "ElixirOffice"
  COLLABORATION_APP_PRODUCT: "OnlyOffice"          # engine family, do not change
  COLLABORATION_APP_ADDR: "https://office.example.com"
  COLLABORATION_APP_ICON: "https://office.example.com/web-apps/apps/documenteditor/main/resources/img/favicon.ico"

  # Keep WOPI proof keys ON. ElixirOffice supports them: /hosting/discovery
  # publishes a <proof-key> and signs requests, so leave this at its default
  # ("false"). Do NOT set it to "true" — that would accept unsigned requests.
  COLLABORATION_APP_PROOF_DISABLE: "false"

  # Only if TLS between the two services is self-signed / internal CA:
  # COLLABORATION_APP_INSECURE: "true"
  # COLLABORATION_CS3API_DATAGATEWAY_INSECURE: "true"
```

Register the office formats so OpenCloud opens them with ElixirOffice. Mount an
`app-registry.yaml` and set `default_app: ElixirOffice` (the name must match
`COLLABORATION_APP_NAME`) on each office MIME type:

```yaml
# /etc/opencloud/app-registry.yaml
app_registry:
  mimetypes:
    - mime_type: application/vnd.openxmlformats-officedocument.wordprocessingml.document
      extension: docx
      name: Microsoft Word
      description: Microsoft Word document
      default_app: ElixirOffice
      allow_creation: true
    # Repeat for xlsx, pptx and the OpenDocument types (odt, ods, odp).
    # Leave default_app empty for formats you do not want it to own (e.g. pdf).
```

If your reverse proxy enforces a **Content-Security-Policy**, allow the
DocumentServer origin so the editor iframe and its WebSocket can load. In
OpenCloud's `csp.yaml`, add `https://office.example.com` to `default-src`,
`connect-src`, `img-src`, `frame-src` / `child-src`, and `wss://office.example.com`
to `connect-src`.

## DocumentServer configuration

Run the published image with JWT enabled and its **own** random secret:

```yaml
services:
  elixiroffice:
    image: ghcr.io/leag1234/elixiroffice-server@sha256:<pin-a-digest>
    environment:
      JWT_ENABLED: "true"
      JWT_SECRET: "${DOCUMENTSERVER_JWT_SECRET}"   # random, specific to this server
      WOPI_ENABLED: "true"
    restart: unless-stopped
```

Expose it on the hostname you set in `COLLABORATION_APP_ADDR`. The WOPI discovery
document must be reachable at `.../hosting/discovery`.

## DocumentServer JWT secret

Give the DocumentServer its **own** `JWT_SECRET` — a random value that protects the
DocumentServer's own API. It is **independent** of OpenCloud's internal secret
(`OC_JWT_SECRET` / `COLLABORATION_JWT_SECRET`), which is private to OpenCloud and
must not be handed to another service. WOPI does **not** require the two sides to
share a secret: a document opens even when they differ.

What secures the WOPI exchange is the per-open **access token** OpenCloud mints for
each document, together with the **proof keys**, all over **HTTPS**. Keep each
secret out of version control.

## Keep the DocumentServer always on

Because WOPI is **server-to-server** and starts with a **discovery** step, the
DocumentServer must be:

- **reachable directly**, not behind an interactive SSO / forward-auth (those expect
  a browser session the server-side call cannot provide), and
- **always running**, not behind a scale-to-zero / on-demand proxy — the discovery
  and the WOPI callbacks happen without a user in the loop.

It is not left open: it is protected by its **own `JWT_SECRET`** and the WOPI
**access-token + proof-key** handshake, and access to any actual document is still
gated by the user's OpenCloud login and OpenCloud's own sharing rules.

## Startup order

OpenCloud's collaboration service reads `/hosting/discovery` **at startup**. If the
DocumentServer is not ready yet, opening a document fails with *app 'ElixirOffice'
not found* and OpenCloud has to be restarted. So either start the DocumentServer
**before** OpenCloud (e.g. `depends_on` with a healthcheck), or restart OpenCloud
once the DocumentServer is up.

## Verify

1. `curl -sS https://office.example.com/hosting/discovery` returns XML listing
   actions (several hundred).
2. In OpenCloud, open a `.docx` from the file list — the ElixirOffice editor loads
   inline.
3. Edit and save; reopen — the change persisted (OpenCloud stores the file, the
   DocumentServer only renders and edits it).

## See also

- [docs/install-server.md](install-server.md) — building and running the server image
- [docs/storage.md](storage.md) — storage connectors (Nextcloud / Murena Workspace)
- [docs/fonts.md](fonts.md) and [docs/fidelity.md](fidelity.md) — fonts and layout fidelity
