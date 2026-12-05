# Changelog

## 0.1.0 (v0)

- Multi-stage Dockerfile: pinned server image as source, pinned ubuntu:24.04
  final stage, user 10001, WORKDIR /work, ENTRYPOINT `python3 -m docengine`.
- Python package (stdlib only): `cli` (convert/build/serve), `server`
  (ThreadingHTTPServer: /healthz, /v1/info, /v1/convert path+upload, /v1/build),
  `convert` (one fresh x2t process per job via task XML, timeout with process-group
  kill, content-based format detection), `manifest`, `errors`, `limits`.
- DOCX/XLSX/PPTX to PDF conversion verified inside the hardened image.
