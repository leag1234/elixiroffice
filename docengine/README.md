# docengine

Headless ElixirOffice document engine: a Docker image that wraps the native
x2t converter (plus docbuilder) behind a small Python CLI and HTTP API.
Python 3 standard library only.

## Build

    docker build -t eo-docengine:dev docengine/

The build is multi-stage: the engine binaries, sdkjs and fonts are copied
from the published ElixirOffice server image of the same release, pinned by
digest; the final stage is pinned `ubuntu:24.04` with only python3 and the
runtime shared libraries.

## Published image

Each ElixirOffice release publishes a public image. Pull it by digest; there is no `latest` tag.

| Release | Image | Core revision |
|---|---|---|
| 0.9.7-1 | `ghcr.io/leag1234/elixiroffice-docengine@sha256:412fdf10aed7cca1d827b4f12e38bf4d2abfb4949933a5d9fc182a8d78130372` (tags `0.9.7-1`, `0.9.7-1-f77735e26e75`) | `f77735e26e75` |
| 0.9.7 (do not use: every font family was set in Liberation Sans) | `ghcr.io/leag1234/elixiroffice-docengine@sha256:01998ce2328bbf97005dc05eb95494b820a5253293f292b0415717dc7ee9670e` | `f77735e26e75` |

The build record, SBOM, acceptance report and checksums are attached to the
[GitHub release](https://github.com/leag1234/elixiroffice/releases/tag/v0.9.7) as `docengine-0.9.7-1-*` files.

## Run

    docker run --rm -p 8080:8080 eo-docengine:dev            # HTTP API on :8080
    docker run --rm -v $PWD/in:/work/in:ro -v $PWD/out:/work/out \
        eo-docengine:dev convert --input /work/in/sample.docx --output-dir /work/out/job1 --targets pdf

Hardened runtime flags used for tests:
`--network none --read-only --tmpfs /tmp --user 10001:10001 --cap-drop ALL
--security-opt no-new-privileges --memory 2g`.

## CLI

- `docengine convert --input <path> --output-dir <dir> [--targets pdf,png,docx,xlsx,pptx] [--pages 1-3] [--dpi 96] [--timeout-s 60] [--options '<json>']`
  (`docengine convert -h` lists every option)
- `docengine build <request.json> [--job-dir <dir>]` (module 2)
- `docengine serve` (HTTP API, default command)

Exit codes: 0 ok, 2 bad request, 3 unsupported format, 4 input refused
(`corrupt_input`, `encrypted_input`, `limit_exceeded`, `file_too_large`),
5 timeout, 6 script error, 10 internal error. The JSON result carries the
error `code`.

## HTTP API

- `GET /healthz`
- `GET /v1/info`
- `POST /v1/convert` — path mode: JSON `{"input": "/work/in/a.docx", "output_dir": "/work/out/job1", "targets": ["pdf"]}`
  (other keys are the convert options); upload mode: the raw file as `application/octet-stream`.
  Convert options may also be passed as query parameters, for example
  `POST /v1/convert?targets=pdf,png&dpi=96`; in path mode, JSON body keys override query parameters.
- Upload-mode responses do not require a shared output volume. With exactly one output, the response
  body is that file (for example `application/pdf`) and `X-Docengine-Manifest` contains the compact
  JSON manifest encoded as base64. With several outputs, the response is `application/zip` containing
  `manifest.json` and every output. Errors remain JSON.
- For PDF output, `document.pages` is the total page count. `document.page_sizes_pt`
  is a prefix of dimensions in page order (up to the first 9,999 pages); it can be
  shorter than the page count.
- The manifest reports `fonts.requested` from a cheap OOXML/ODF XML scan, with OOXML theme slots
  resolved to the document theme typefaces. `fonts.substituted` comes from `pdffonts` on the
  generated PDF when available; otherwise it falls back to the static substitution map or
  `fontconfig`, and `fonts.source` records `pdffonts` or `fontconfig`. `fonts.missing_glyph_runs`
  is `0` because the engine does not expose glyph-level substitution data. `peak_rss_mb` is the
  current job's conversion child peak resident memory in MiB.

- `POST /v1/build` — JSON path-mode request, or `multipart/form-data` upload mode
  (fields `script`, `options`, input files; response `application/zip` with
  `manifest.json` + outputs)
- Optional bearer auth via `DOCENGINE_TOKEN`.

Upload a document and receive a PDF directly:

    curl --data-binary @in/sample.docx \
      -H 'Content-Type: application/octet-stream' \
      'http://localhost:8080/v1/convert?targets=pdf' -o sample.pdf

Upload a document and receive a ZIP with PDF and PNG pages:

    curl --data-binary @in/sample.docx \
      -H 'Content-Type: application/octet-stream' \
      'http://localhost:8080/v1/convert?targets=pdf,png&dpi=96' -o sample.zip

## Configuration (env)

`DOCENGINE_WORK_ROOT` (default /work), `DOCENGINE_TIMEOUT_S` (60),
`DOCENGINE_MAX_INPUT_MB` (100), `DOCENGINE_JOB_MEMORY_MB` (1024),
`DOCENGINE_MAX_PAGES` (500), `DOCENGINE_MAX_CONCURRENT_JOBS` (2),
`DOCENGINE_TOKEN`, `DOCENGINE_TMP`.

Paths must resolve under the work root after symlink resolution. A non-empty
output directory is refused: use one new output directory per job (for example
`/work/out/<job id>`).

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
