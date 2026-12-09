"""One fresh x2t process per conversion job, driven by a task XML (spec 3.2)."""

import os
import re
import shutil
import signal
import subprocess
import tempfile
import time
import uuid
import xml.sax.saxutils as sx

from . import fonts, limits, manifest, preflight
from .errors import EngineError

X2T = os.environ.get("DOCENGINE_X2T", "/opt/docengine/server/FileConverter/bin/x2t")

FORMATS = {
    "docx": 0x0041, "doc": 0x0042, "odt": 0x0043, "rtf": 0x0044,
    "xlsx": 0x0101, "xls": 0x0102, "ods": 0x0103, "csv": 0x0114,
    "pptx": 0x0081, "ppt": 0x0082, "odp": 0x0083,
    "pdf": 0x0201,
}
PDF_FORMAT = 0x0201  # AVS_OFFICESTUDIO_FILE_CROSSPLATFORM_PDF
SPREADSHEET_FORMATS = ("xlsx", "xls", "ods", "csv")
TARGETS = ("pdf", "png", "docx", "xlsx", "pptx")


def detect_format(path):
    """Content-based format detection (spec 3.1)."""
    with open(path, "rb") as fh:
        head = fh.read(8)
    if head.startswith(b"PK\x03\x04"):
        try:
            import zipfile
            with zipfile.ZipFile(path) as zf:
                names = zf.namelist()
            if "[Content_Types].xml" in names:
                if any(n.startswith("word/") for n in names):
                    return "docx"
                if any(n.startswith("xl/") for n in names):
                    return "xlsx"
                if any(n.startswith("ppt/") for n in names):
                    return "pptx"
            return "zip"
        except Exception:
            return "corrupt"
    if head.startswith(b"%PDF"):
        return "pdf"
    if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return "ole"
    return "unknown"


def parse_pages(spec, total):
    """Parse "1-3,7" into a sorted list of 1-based page numbers (spec 3.2)."""
    if spec in (None, "", "all"):
        return list(range(1, total + 1))
    pages = set()
    for part in str(spec).split(","):
        part = part.strip()
        if not part:
            continue
        m = re.fullmatch(r"(\d+)(?:-(\d+))?", part)
        if not m:
            raise EngineError("bad_request", "invalid pages spec: %r" % spec)
        lo = int(m.group(1))
        hi = int(m.group(2)) if m.group(2) else lo
        if lo < 1 or hi < lo:
            raise EngineError("bad_request", "invalid pages spec: %r" % spec)
        pages.update(range(lo, hi + 1))
    return sorted(pages)


def _task_xml(src, dst, fmt_from, fmt_to, tempdir, extra=None):
    settings = ""
    if extra:
        for key, value in extra.items():
            settings += "<%s>%s</%s>" % (key, sx.escape(str(value)), key)
    return (
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
        "<TaskQueueDataConvert>"
        "<m_sFileFrom>%s</m_sFileFrom>"
        "<m_sFileTo>%s</m_sFileTo>"
        "<m_nFormatFrom>%d</m_nFormatFrom>"
        "<m_nFormatTo>%d</m_nFormatTo>"
        "<m_bIsNoBase64>true</m_bIsNoBase64>"
        "<m_sAllFontsPath>/opt/docengine/server/FileConverter/bin/AllFonts.js</m_sAllFontsPath>"
        "<m_sFontDir>/opt/docengine/fonts</m_sFontDir>"
        "<m_sThemeDir>/opt/docengine/sdkjs/slide/themes</m_sThemeDir>"
        "<m_sImagesDirectory>/opt/docengine/sdkjs/common/Images</m_sImagesDirectory>"
        "<m_sTempDir>%s</m_sTempDir>"
        "%s"
        "</TaskQueueDataConvert>"
    ) % (sx.escape(src), sx.escape(dst), fmt_from, fmt_to, sx.escape(tempdir), settings)


def _preexec(memory_mb):
    # RLIMIT_AS is not usable: x2t embeds V8, which reserves a large virtual address range at start and
    # aborts (SIGILL, rc -4) under any practical address-space cap (measured 2026-12-04). Memory is capped
    # by the container (--memory); DOCENGINE_JOB_MEMORY_MB is kept for a future cgroup-based limit.
    def apply():
        os.setsid()
    return apply


def _run_x2t(input_path, output_path, fmt_from_code, fmt_to_code, timeout_s, memory_mb, extra=None, return_usage=False):
    job_dir = tempfile.mkdtemp(prefix="docengine-job-", dir=os.environ.get("DOCENGINE_TMP") or None)
    try:
        task = os.path.join(job_dir, "task.xml")
        with open(task, "w", encoding="utf-8") as fh:
            fh.write(_task_xml(input_path, output_path, fmt_from_code, fmt_to_code, job_dir, extra))
        output_log = os.path.join(job_dir, "x2t.log")
        with open(output_log, "wb") as output_file:
            proc = subprocess.Popen(
                [X2T, task],
                cwd=job_dir,
                stdout=output_file, stderr=subprocess.STDOUT,
                preexec_fn=_preexec(memory_mb),
            )
            deadline = time.monotonic() + timeout_s
            while True:
                waited, status, usage = os.wait4(proc.pid, os.WNOHANG)
                if waited == proc.pid:
                    break
                if time.monotonic() >= deadline:
                    try:
                        os.killpg(proc.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    _, _, usage = os.wait4(proc.pid, 0)
                    raise EngineError("conversion_timeout", "x2t exceeded %ds" % timeout_s,
                                      x2t_code=-2, retryable=False)
                time.sleep(0.02)
            with open(output_log, "rb") as output_file:
                out = output_file.read()
        rc = os.waitstatus_to_exitcode(status)
        if rc != 0 or not os.path.isfile(output_path):
            if rc == -9:
                raise EngineError("limit_exceeded", "x2t killed (memory limit)",
                                  x2t_code=rc, retryable=False)
            if rc == -5:
                raise EngineError("encrypted_input", "input is password protected",
                                  x2t_code=-5, retryable=False)
            if rc == -9 or rc == -3:
                raise EngineError("corrupt_input", "x2t could not read the input (rc=%d)" % rc,
                                  x2t_code=rc, retryable=False)
            raise EngineError("internal_error", "x2t failed (rc=%d): %s" % (rc, out.decode("utf-8", "replace")[-400:]),
                              x2t_code=rc, retryable=(rc < 0))
        if return_usage:
            return rc, usage
        return rc
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)


def run_x2t(input_path, output_path, fmt_from, fmt_to, timeout_s, memory_mb, extra=None):
    fmt_to_code = PDF_FORMAT if fmt_to == "pdf" else FORMATS.get(fmt_to)
    if fmt_from not in FORMATS or fmt_to_code is None:
        raise EngineError("unsupported_format", "unsupported format pair %s -> %s" % (fmt_from, fmt_to),
                          x2t_code=-9)
    return _run_x2t(input_path, output_path, FORMATS[fmt_from], fmt_to_code, timeout_s, memory_mb, extra)


def _validate_options(options):
    """Validate the spec 3.3/3.5 option set; returns normalized options."""
    if not isinstance(options, dict):
        raise EngineError("bad_request", "options must be a JSON object")
    known = {"input", "output_dir", "targets", "pages", "dpi", "width_px", "png",
             "recalc", "sheet_scope", "markup", "now", "locale", "timeout_s"}
    unknown = sorted(set(options) - known)
    if unknown:
        raise EngineError("bad_request", "unknown option(s): %s" % ", ".join(unknown))
    opts = dict(options)
    png = opts.get("png") or {}
    if not isinstance(png, dict):
        raise EngineError("bad_request", "png must be an object")
    dpi = opts.get("dpi", png.get("dpi"))
    width_px = opts.get("width_px", png.get("width_px"))
    if dpi is not None and width_px is not None:
        raise EngineError("bad_request", "dpi and width_px are mutually exclusive")
    targets = opts.get("targets", ["pdf"])
    if isinstance(targets, str):
        targets = [t.strip() for t in targets.split(",") if t.strip()]
    if not targets:
        raise EngineError("bad_request", "targets must not be empty")
    for t in targets:
        if t not in TARGETS:
            raise EngineError("bad_request", "unknown target: %s" % t)
    opts["targets"] = targets
    for key in ("dpi", "width_px"):
        if opts.get(key) is not None and not isinstance(opts[key], (int, float)):
            try:
                opts[key] = int(opts[key])
            except (TypeError, ValueError):
                raise EngineError("bad_request", "%s must be an integer" % key)
    dpi = opts.get("dpi")
    width_px = opts.get("width_px")
    recalc_mode = opts.get("recalc")
    if recalc_mode is not None and recalc_mode not in ("full", "auto", "none"):
        raise EngineError("bad_request", "recalc must be full, auto or none")
    sheet_scope = opts.get("sheet_scope", "all")
    if sheet_scope not in ("all", "active"):
        raise EngineError("bad_request", "sheet_scope must be all or active")
    opts["sheet_scope"] = sheet_scope
    markup = opts.get("markup", "none")
    if markup not in ("none", "all"):
        raise EngineError("bad_request", "markup must be none or all")
    opts["markup"] = markup
    timeout_s = opts.get("timeout_s")
    if timeout_s is not None:
        try:
            timeout_s = int(timeout_s)
        except (TypeError, ValueError):
            raise EngineError("bad_request", "timeout_s must be an integer")
        lim = limits.env_limits()
        if timeout_s < 1 or timeout_s > lim["timeout_max_s"]:
            raise EngineError("bad_request", "timeout_s must be in 1..%d" % lim["timeout_max_s"])
        opts["timeout_s"] = timeout_s
    return opts


def convert(input_path, output_dir, options=None, trusted_input=False, trusted_output=False):
    """Convert input_path into output_dir per the spec 3.3 options.

    Returns the manifest dict. Raises EngineError with spec 3.4 codes.
    """
    options = _validate_options(options or {})
    lim = limits.env_limits()
    if not trusted_input:
        input_path = limits.resolve_under_work(input_path)
    if not trusted_output:
        output_dir = limits.resolve_under_work(output_dir)
    limits.check_output_dir(output_dir)
    if not os.path.isfile(input_path):
        raise EngineError("bad_request", "input not found: %s" % input_path)
    size = os.path.getsize(input_path)
    if size > lim["max_input_bytes"]:
        raise EngineError("file_too_large", "input exceeds %d bytes" % lim["max_input_bytes"])
    src_fmt = detect_format(input_path)
    if src_fmt in ("zip", "corrupt"):
        # Run package pre-flight before rejecting: hostile packages must map
        # to the spec 3.4 codes (corrupt_input / limit_exceeded), not to a
        # generic unsupported_format.
        try:
            preflight.check_zip_package(input_path, lim["max_input_bytes"])
        except EngineError:
            raise
        except Exception:
            pass
    if src_fmt == "zip":
        # A zip without OOXML markers may still be an ODF package.
        try:
            with zipfile.ZipFile(input_path) as zf:
                names = zf.namelist()
                mime = zf.read("mimetype").decode("ascii", "replace").strip() if "mimetype" in names else ""
            odf = {"application/vnd.oasis.opendocument.text": "odt",
                   "application/vnd.oasis.opendocument.spreadsheet": "ods",
                   "application/vnd.oasis.opendocument.presentation": "odp"}
            if mime in odf:
                src_fmt = odf[mime]
            elif any(n.startswith("xl/") for n in names):
                src_fmt = "xlsx"
        except Exception:
            pass
    if src_fmt == "ole":
        ole_kind = preflight.classify_ole(input_path)
        if ole_kind == "encrypted":
            raise EngineError("encrypted_input", "OLE container holds an encrypted package",
                              x2t_code=-5, retryable=False)
        if ole_kind in ("doc", "xls", "ppt"):
            src_fmt = ole_kind
        else:
            raise EngineError("unsupported_format", "unrecognized OLE compound file", x2t_code=-9)
    src_fmt_code = FORMATS.get(src_fmt, 0)
    if src_fmt in ("unknown", "corrupt", "zip"):
        raise EngineError("corrupt_input" if src_fmt == "corrupt" else "unsupported_format",
                          "unrecognized or corrupt input (detected: %s)" % src_fmt, x2t_code=-9 if src_fmt != "corrupt" else -3)
    if src_fmt in ("docx", "xlsx", "pptx", "odt", "ods", "odp"):
        preflight.check_zip_package(input_path, lim["max_input_bytes"])

    targets = options["targets"]
    base = os.path.splitext(os.path.basename(input_path))[0]
    os.makedirs(output_dir, exist_ok=True)
    started = time.time()
    timings = {"queue": 0, "load": 0, "layout": 0, "pdf": 0, "png": 0, "total": 0}

    recalc_mode = options.get("recalc")
    recalc_info = {"mode": recalc_mode, "formulas": 0, "error_cells": [], "unsupported_functions": []}
    extra = None
    if src_fmt in SPREADSHEET_FORMATS:
        if recalc_mode is None:
            recalc_mode = "full"
            options["recalc"] = "full"
        from . import recalc
        extra = recalc.convert_args(src_fmt, recalc_mode, options.get("now"),
                                    sheet_scope=options["sheet_scope"])
        recalc_info["mode"] = recalc_mode

    timeout_s = options.get("timeout_s", lim["timeout_s"])
    work_out = tempfile.mkdtemp(prefix="docengine-out-", dir=os.environ.get("DOCENGINE_TMP") or None)
    outputs = []
    pdf_path = None
    font_report = fonts.report(input_path, src_fmt, None)
    peak_rss_mb = 0.0
    try:
        # PDF (or native normalization target) via x2t
        if "pdf" in targets or "png" in targets:
            t0 = time.time()
            pdf_tmp = os.path.join(work_out, base + ".pdf")
            _, usage = _run_x2t(input_path, pdf_tmp, src_fmt_code, PDF_FORMAT,
                                timeout_s, lim["job_memory_mb"], extra, return_usage=True)
            peak_rss_mb = max(peak_rss_mb, usage.ru_maxrss / 1024.0)
            timings["pdf"] = int((time.time() - t0) * 1000)
            if "pdf" in targets:
                pdf_path = os.path.join(output_dir, base + ".pdf")
                shutil.copyfile(pdf_tmp, pdf_path)
                font_report = fonts.report(input_path, src_fmt, pdf_path)
                outputs.append({"kind": "pdf", "path": os.path.basename(pdf_path),
                                "bytes": os.path.getsize(pdf_path),
                                "sha256": manifest.sha256_file(pdf_path)})
            else:
                pdf_path = pdf_tmp
        if "xlsx" in targets and src_fmt in SPREADSHEET_FORMATS:
            t0 = time.time()
            xlsx_tmp = os.path.join(work_out, base + ".xlsx")
            _, usage = _run_x2t(input_path, xlsx_tmp, src_fmt_code, FORMATS["xlsx"],
                                timeout_s, lim["job_memory_mb"], extra, return_usage=True)
            peak_rss_mb = max(peak_rss_mb, usage.ru_maxrss / 1024.0)
            timings["layout"] = int((time.time() - t0) * 1000)
            xlsx_out = os.path.join(output_dir, base + ".xlsx")
            shutil.copyfile(xlsx_tmp, xlsx_out)
            outputs.append({"kind": "xlsx", "path": os.path.basename(xlsx_out),
                            "bytes": os.path.getsize(xlsx_out),
                            "sha256": manifest.sha256_file(xlsx_out)})
            from . import recalc
            scan = recalc.scan_errors(xlsx_out)
            recalc_info.update(scan)
        for t in targets:
            if t in ("docx", "pptx") and t != src_fmt:
                t0 = time.time()
                tmp = os.path.join(work_out, base + "." + t)
                _, usage = _run_x2t(input_path, tmp, src_fmt_code, FORMATS[t],
                                    timeout_s, lim["job_memory_mb"], extra, return_usage=True)
                peak_rss_mb = max(peak_rss_mb, usage.ru_maxrss / 1024.0)
                timings["layout"] += int((time.time() - t0) * 1000)
                out = os.path.join(output_dir, base + "." + t)
                shutil.copyfile(tmp, out)
                outputs.append({"kind": t, "path": os.path.basename(out),
                                "bytes": os.path.getsize(out), "sha256": manifest.sha256_file(out)})

        document = {"pages": None, "page_sizes_pt": [], "sheets": None, "slides": None}
        if pdf_path:
            from . import render
            info = render.pdf_page_info(pdf_path)
            document["pages"] = info["pages"]
            document["page_sizes_pt"] = info["page_sizes_pt"]
        if "png" in targets:
            from . import render
            if pdf_path is None:
                pdf_tmp = os.path.join(work_out, base + ".pdf")
                _run_x2t(input_path, pdf_tmp, src_fmt_code, PDF_FORMAT, timeout_s, lim["job_memory_mb"], extra)
                pdf_path = pdf_tmp
                info = render.pdf_page_info(pdf_path)
                document["pages"] = info["pages"]
                document["page_sizes_pt"] = info["page_sizes_pt"]
            total = document["pages"] or 0
            pages = parse_pages(options.get("pages"), total)
            if len(pages) > lim["max_png_pages"]:
                raise EngineError("limit_exceeded",
                                  "png page count %d exceeds cap %d" % (len(pages), lim["max_png_pages"]))
            t0 = time.time()
            pngs = render.render_png(pdf_path, output_dir, pages,
                                     dpi=options.get("dpi"), width_px=options.get("width_px"))
            timings["png"] = int((time.time() - t0) * 1000)
            for p in pngs:
                outputs.append({"kind": "png", "page": p["page"],
                                "path": os.path.relpath(p["path"], output_dir),
                                "bytes": os.path.getsize(p["path"]),
                                "width_px": p["width_px"], "height_px": p["height_px"],
                                "sha256": p["sha256"]})
    finally:
        shutil.rmtree(work_out, ignore_errors=True)

    finished = time.time()
    timings["total"] = int((finished - started) * 1000)
    man = manifest.build(input_path, src_fmt, outputs, document, recalc_info,
                         timings, started, finished, job_id=uuid.uuid4().hex[:12],
                         fonts=font_report, peak_rss_mb=peak_rss_mb)
    man_path = os.path.join(output_dir, "manifest.json")
    with open(man_path, "w", encoding="utf-8") as fh:
        import json
        json.dump(man, fh, indent=2)
        fh.write("\n")
    return man
