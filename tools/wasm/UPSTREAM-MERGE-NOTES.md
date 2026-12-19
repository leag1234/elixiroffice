# WebAssembly x2t after the Atlas core merge

Status: build and fidelity tests pass. Claims are updated only after real command output.

## Patch decisions

- 0001 `fb2file-static-replace-all`: applies as-is; keeps the helper translation-unit-local.
- 0002 `xls-record-on-heap`: rebased to the merged source. It replaces the 256 MiB static XLS record buffer with first-use heap allocation.
- 0004 `header-statics-inline`: applies on the merged source and gives one definition to header-level mutable/static objects in a static WebAssembly link.
- 0005 `pdf-link-utf8`: dropped. Upstream now converts 32-bit `wchar_t` explicitly and falls back to direct UTF-8 when SASL preparation is unavailable or empty, so PDF URIs no longer become empty on Emscripten.
- 0006 `unicode-utf8-fast-path`: rebased. It keeps UTF-8 and code page 65001 on ElixirOffice's UTF-8 routines instead of the byte-wise fallback.
- 0007 `rtf-supplementary-unicode`: applies with the intended behavior on the merged source and preserves supplementary characters in RTF output.
- 0008 `rtf-signed-surrogates`: rebased. It reconstructs Unicode scalars from signed RTF UTF-16 escapes on WebAssembly.
- 0009 `icu-wide-utf32`: rebased. It bridges WebAssembly's 32-bit `wchar_t` to ICU UTF-32 APIs.
- 0010 `office-integrity-rejection`: applies as-is; rejects failed Office integrity checks.
- 0011 `pdf-preserve-creator`: applies as-is; preserves an existing PDF Creator.
- 0012 `pptx-external-timing-media`: already present upstream; removed from the build set.
- 0013 `pdf-cjk-gid-remap`: applies on the merged source and preserves CJK glyph mapping and renderer state.
- 0014 `csv-hex-text`: applies as-is; keeps identifiers beginning with `0x` as text.
- 0015 `brotli-security`: dropped. Upstream pins Brotli to fixed revision `db24a98aed38a16de78cc05ca15cdd8dc2a0d92d` (version 3) and builds its decoder from that revision.

## Build adaptation

The merged core's `common.cmake` now prepares the WebAssembly third-party set with `Common/3dParty/build_3rdparty.py --target=wasm`. The build uses upstream's dependency graph and pinned revisions instead of removed vendored copies. Boost remains independently pinned at 1.83.0 with a SHA-256 check; third-party revisions are recorded for provenance.

The build image now includes `pkg-config`, which jbig2enc uses to find Leptonica. The PDF reorder guard normalizes C++ line continuations and binds the merged `CPdfEditor::EditPage` method hash; its reviewed original-page lookup remains present.

Full x2t still consumes the upstream `html`, `apple`, and `md` parser source trees from the third-party install prefix, so those three groups are included in the upstream dependency invocation. Socket.io is not referenced by the x2t CMake graph.

The merged core's WebAssembly branch builds zlib-ng and minizip under `zlib-ng-wasm`, but does not define the imported `z` and `minizip` targets used by full x2t. The overlay now defines those imports from the upstream WebAssembly install prefix.

The Docker daemon filters `EM_CACHE`, and Emscripten 5.0.4's ICU port can skip source preparation when `libicu_common.a` is cached without the other ICU libraries. The build now prewarms ICU with an explicit `--cache=/w/em-cache` and passes that cache location through CMake compiler and linker flags.

Full x2t's graphics target compiles HEIF/AVIF support even though upstream's editor-only WebAssembly branch omits it. The build now includes upstream's decoding-only `libheif` group and defines its `de265`, `aom`, and `heif` imports.

Manifest generation now accepts an explicit product commit and falls back to the tools git revision only when available. This supports the required plain `tools-wasm` copy on the build host without weakening the recorded core commit or source hashes.

## Build result

Build succeeded on the merged core at `a8567907374bd3b6fa0df530a6ddc11d08236674` with 11 retained patches. The single-threaded artifact set is:

```text
197991 x2t.js
34088 x2t.js.br
41019 x2t.js.gz
67142140 x2t.wasm
9764434 x2t.wasm.br
14716889 x2t.wasm.gz
```

The manifest records artifact version `a8567907374b-d19e118d045d-st`. The SHA-256 values are in `manifest.json`; notably `x2t.js` is `8a5a48577d29608b3242413412b81c2d0cccf13637de5f08ee44f3d018c705fc` and `x2t.wasm` is `da188ca141d5d689f353d15be420ccf36bd0bdbf9ae8e0c5d3255e04a96cb94e`.

## Fidelity tests

Both suites ran on fire against the new `work/out/st/x2t.js`:

- `tests/fidelity/odf-x2t-fixes.test.py`: 4 tests, OK.
- `tests/fidelity/odf-comments-sections.test.py`: 6 tests, OK.
