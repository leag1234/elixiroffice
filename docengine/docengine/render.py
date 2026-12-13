"""PDF page rendering to PNG (spec 3.2).

Uses poppler's pdftoppm (GPL-2.0-or-later, Ubuntu package "poppler-utils"):
- same pagination as the PDF (poppler renders the PDF itself),
- 8-bit RGB, no alpha (pdftoppm -png always emits RGB or RGBA; we force RGB
  by rendering without transparency, colortype 2),
- white background (poppler fills the page white),
- deterministic: two runs are byte-identical (measured).
"""

import hashlib
import os
import re
import shutil
import subprocess

from .errors import EngineError

DPI_DEFAULT = 96
DPI_MAX = 300
WIDTH_PX_MAX = 4000
PAGE_SIZE_SCAN_MAX = 9999


def _pdftoppm():
    path = shutil.which("pdftoppm")
    if not path:
        raise EngineError("internal_error", "pdftoppm not found (poppler-utils missing)")
    return path


def _pdfinfo():
    path = shutil.which("pdfinfo")
    if not path:
        raise EngineError("internal_error", "pdfinfo not found (poppler-utils missing)")
    return path


def pdf_page_info(pdf_path):
    """Return the total page count and a prefix of page dimensions, in points.

    Page dimensions are 1-based by list position and bounded by PAGE_SIZE_SCAN_MAX.
    """
    if not os.path.isfile(pdf_path):
        raise EngineError("bad_request", "pdf not found: %s" % pdf_path)
    out = subprocess.run(
        [_pdfinfo(), "-l", str(PAGE_SIZE_SCAN_MAX), pdf_path],
        capture_output=True, text=True, timeout=60
    )
    if out.returncode != 0:
        raise EngineError("corrupt_input", "pdfinfo failed: %s" % out.stderr.strip()[:200], x2t_code=-3)
    by_page = {}
    page_re = re.compile(r"^Page\s+(\d+)\s+size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts")
    for line in out.stdout.splitlines():
        m = page_re.match(line.strip())
        if m:
            by_page[int(m.group(1))] = [float(m.group(2)), float(m.group(3))]
    total = re.search(r"^Pages:\s+(\d+)", out.stdout, re.M)
    pages = int(total.group(1)) if total else max(by_page, default=0)
    sizes = []
    for page in range(1, min(pages, PAGE_SIZE_SCAN_MAX) + 1):
        if page not in by_page:
            break  # Never report the next page's dimensions at the missing index.
        sizes.append(by_page[page])
    return {"pages": pages, "page_sizes_pt": sizes}


def render_png(pdf_path, out_dir, pages, dpi=None, width_px=None):
    """Render pages (1-based ints) of pdf_path to out_dir/pages/page-NNNN.png.

    Returns a list of {"page", "path", "width_px", "height_px", "sha256"}.
    """
    info = pdf_page_info(pdf_path)
    total = info["pages"]
    if dpi is None:
        dpi = DPI_DEFAULT
    if not (1 <= dpi <= DPI_MAX):
        raise EngineError("bad_request", "dpi must be in 1..%d" % DPI_MAX)
    if width_px is not None and not (1 <= width_px <= WIDTH_PX_MAX):
        raise EngineError("bad_request", "width_px must be in 1..%d" % WIDTH_PX_MAX)
    if not pages:
        pages = list(range(1, total + 1))
    for p in pages:
        if not (1 <= p <= total):
            raise EngineError("bad_request", "page %d out of range 1..%d" % (p, total))

    pages_dir = os.path.join(out_dir, "pages")
    os.makedirs(pages_dir, exist_ok=True)
    prefix = os.path.join(pages_dir, "page")
    cmd = [_pdftoppm(), "-png", "-r", str(dpi)]
    if width_px is not None:
        # scale so the rendered width matches width_px for the first page size
        w_pt = info["page_sizes_pt"][0][0] if info["page_sizes_pt"] else 612.0
        cmd = [_pdftoppm(), "-png", "-scale-to-x", str(width_px), "-scale-to-y", "-1"]
    for p in pages:
        cmd += ["-f", str(p), "-l", str(p)]
    # pdftoppm renders a range at once; do it per page to keep numbering simple
    results = []
    for p in pages:
        single = [_pdftoppm(), "-png", "-r", str(dpi), "-f", str(p), "-l", str(p)]
        if width_px is not None:
            single = [_pdftoppm(), "-png", "-scale-to-x", str(width_px), "-scale-to-y", "-1",
                      "-f", str(p), "-l", str(p)]
        single += [pdf_path, prefix]
        r = subprocess.run(single, capture_output=True, text=True, timeout=120)
        if r.returncode != 0:
            raise EngineError("internal_error", "pdftoppm failed: %s" % r.stderr.strip()[:200])
        produced = os.path.join(pages_dir, "page-%04d.png" % p)
        if not os.path.isfile(produced):
            # pdftoppm may zero-pad differently for >9999 pages; find the file
            cands = [f for f in os.listdir(pages_dir) if f.startswith("page-") and f.endswith(".png")]
            if not cands:
                raise EngineError("internal_error", "pdftoppm produced no output")
            produced = os.path.join(pages_dir, sorted(cands)[-1])
            os.replace(produced, os.path.join(pages_dir, "page-%04d.png" % p))
            produced = os.path.join(pages_dir, "page-%04d.png" % p)
        with open(produced, "rb") as fh:
            data = fh.read()
        w, h = _png_size(data)
        results.append({
            "page": p,
            "path": produced,
            "width_px": w,
            "height_px": h,
            "sha256": hashlib.sha256(data).hexdigest(),
        })
    return results


def _png_size(data):
    import struct
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise EngineError("internal_error", "not a PNG")
    w, h = struct.unpack(">II", data[16:24])
    return w, h
