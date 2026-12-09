# Changelog

## 0.9.8, unreleased

- Upload-mode `POST /v1/convert` now returns the converted file itself when there is exactly one output, with the compact manifest in base64 `X-Docengine-Manifest`; multiple outputs are returned as a ZIP with `manifest.json` and all outputs. Path mode is unchanged and errors remain JSON.
- `POST /v1/convert` routes independently of the query string. Upload mode accepts convert options as query parameters; JSON body keys override query parameters in path mode.
- Manifests now report requested and substituted font families using a cheap OOXML/ODF XML scan and `pdffonts`; OOXML theme slots resolve to document typefaces, and `pdffonts` results take precedence over the static map or `fontconfig`. Missing glyph runs are reported as `0` because the engine does not expose glyph-level data. `peak_rss_mb` reports the current job's conversion child peak resident memory in MiB.

## 0.1.0 (v0)

- Multi-stage Dockerfile: pinned server image as source, pinned ubuntu:24.04
  final stage, user 10001, WORKDIR /work, ENTRYPOINT `python3 -m docengine`.
- Python package (stdlib only): `cli` (convert/build/serve), `server`
  (ThreadingHTTPServer: /healthz, /v1/info, /v1/convert path+upload, /v1/build),
  `convert` (one fresh x2t process per job via task XML, timeout with process-group
  kill, content-based format detection), `manifest`, `errors`, `limits`.
- DOCX/XLSX/PPTX to PDF conversion verified inside the hardened image.
