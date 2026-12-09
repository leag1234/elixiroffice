"""Conversion manifest (spec section 3.3)."""

import hashlib
import os

from . import __version__


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build(input_path, input_format, outputs, document, recalc_info, timings,
          started, finished, job_id=None, engine=None, fonts=None, peak_rss_mb=None):
    """Assemble the spec 3.3 manifest dict."""
    return {
        "job_id": job_id or "",
        "engine": engine or {"version": __version__, "name": "x2t"},
        "input": {
            "format": input_format,
            "detected_format": input_format,
            "bytes": os.path.getsize(input_path),
            "sha256": sha256_file(input_path),
        },
        "document": document,
        "outputs": outputs,
        "recalc": recalc_info,
        "fonts": fonts or {"requested": [], "substituted": {}, "missing_glyph_runs": 0, "source": "unavailable"},
        "warnings": [],
        "timings_ms": timings,
        "peak_rss_mb": peak_rss_mb,
    }
