"""Module 2: run a docbuilder script headlessly, one process per job.

The native docbuilder of the ElixirOffice server image is invoked exactly the
way DocumentServer's FileConverter does (converter.js spawnProcess):

    docbuilder --check-fonts=0 --save-use-only-names=<out> \
        [--argument=<json>] --options=<json> <script>

Measured on server image v0.9.6: the process also needs
--work-directory=<FileConverter/bin> (the dir containing DoctRenderer.config
and an empty/new.docx template); without it the run exits 1 silently.
"""
import os
import re
import shutil
import subprocess
import tempfile
import time
import zipfile
from xml.sax.saxutils import quoteattr

from . import convert, limits
from .errors import EngineError

BIN_DIR = os.environ.get("DOCENGINE_BIN_DIR", os.path.dirname(os.environ.get("DOCENGINE_X2T", "/opt/docengine/server/FileConverter/bin/x2t")))
DOCBUILDER = os.path.join(BIN_DIR, "docbuilder")
SCRIPT_LOG_CAP = 64 * 1024
SCRIPT_MAX_BYTES = 256 * 1024

OPTIONS_XML = (
    "<options><allowNetworkRequest>false</allowNetworkRequest>"
    "<allowPrivateIP>false</allowPrivateIP></options>"
)


def _resolve(name, base_dir):
    if not name or os.path.isabs(name) or ".." in name.replace("\\", "/").split("/"):
        raise ValueError("unsafe file name: %r" % name)
    path = os.path.realpath(os.path.join(base_dir, name))
    if not path.startswith(os.path.realpath(base_dir) + os.sep):
        raise ValueError("path escapes job dir: %r" % name)
    return path


def _stage_run_dir(job_dir, input_dir):
    """Create the docbuilder working directory for the job.

    docbuilder resolves relative paths (including the "empty/new.docx"
    template) against its process cwd, and its JS engine only exposes the
    builder/Api globals when run from the FileConverter bin directory, so we
    stage a run dir with symlinks to sdkjs/empty and copy the input files in.
    Bare OpenFile/SaveFile names then resolve to the staged input dir and the
    run dir itself, which is afterwards copied to output_dir.
    """
    run_dir = os.path.join(job_dir, "run")
    os.makedirs(run_dir, exist_ok=True)
    for name, target in (("sdkjs", os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(BIN_DIR))), "sdkjs")),
                         ("empty", os.path.join(BIN_DIR, "empty"))):
        link = os.path.join(run_dir, name)
        if not os.path.exists(link):
            os.symlink(os.path.abspath(target), link)
    for name in sorted(os.listdir(input_dir)):
        src = os.path.join(input_dir, name)
        if os.path.isfile(src):
            shutil.copyfile(src, os.path.join(run_dir, name))
    return run_dir


REVISION_TAGS = ("ins", "del", "rPrChange", "pPrChange", "comment")


def _revision_ids(docx_path):
    """Collect the w:id values of all revision/comment marks in a DOCX."""
    ids = set()
    with zipfile.ZipFile(docx_path) as z:
        for name in ("word/document.xml", "word/comments.xml"):
            if name not in z.namelist():
                continue
            text = z.read(name).decode("utf-8", "replace")
            for m in re.finditer(r'<w:(?:%s)\b[^>]*\bw:id="([^"]*)"' % "|".join(REVISION_TAGS), text):
                ids.add(m.group(1))
    return ids


def _apply_author_date(docx_path, author, initials, user_id, now, preexisting_ids=None):
    """Stamp w:author/w:date only on revision/comment marks created by this job.

    docbuilder (server image v0.9.6) writes its own new w:ins/w:del/w:comment
    marks with NO w:author attribute at all, while marks that came from the
    input file keep their original author. It also renumbers w:id values in
    the output, so ids cannot be used to tell new marks from old ones. The
    reliable discriminator is therefore the missing w:author attribute.
    """
    if preexisting_ids is None:
        preexisting_ids = set()
    author_attr = quoteattr(author)
    initials_attr = quoteattr(initials) if initials else None
    date_attr = quoteattr(now) if now else None
    tmp = docx_path + ".tmp"
    with zipfile.ZipFile(docx_path) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename in ("word/document.xml", "word/comments.xml"):
                text = data.decode("utf-8", "replace")

                def _stamp(m):
                    tag = m.group(1)
                    attrs = m.group(2)
                    rid = re.search(r'\bw:id="([^"]*)"', attrs)
                    has_author = re.search(r'\bw:author="', attrs)
                    is_new = not has_author
                    if not is_new:
                        return m.group(0)
                    attrs = re.sub(r'\s*w:author=(?:"[^"]*"|\'[^\']*\')', "", attrs)
                    attrs = re.sub(r'\s*w:date="[^"]*"', "", attrs)
                    attrs += " w:author=" + author_attr
                    if date_attr:
                        attrs += " w:date=" + date_attr
                    if tag == "comment" and initials_attr:
                        attrs = re.sub(r'\s*w:initials=(?:"[^"]*"|\'[^\']*\')', "", attrs)
                        attrs += " w:initials=" + initials_attr
                    return "<w:%s%s>" % (tag, attrs)

                text = re.sub(r"<w:(%s)((?:\s[^<>]*)?)>" % "|".join(REVISION_TAGS), _stamp, text)
                data = text.encode("utf-8")
            zout.writestr(item, data)
    os.replace(tmp, docx_path)


def _review_summary(docx_path):
    summary = {"insertions": {}, "deletions": {}, "rPrChange": {}, "pPrChange": {}, "comments": {}}
    with zipfile.ZipFile(docx_path) as z:
        names = z.namelist()
        doc = z.read("word/document.xml").decode("utf-8", "replace") if "word/document.xml" in names else ""
        comments = z.read("word/comments.xml").decode("utf-8", "replace") if "word/comments.xml" in names else ""
    for tag, key in (("w:ins", "insertions"), ("w:del", "deletions"),
                     ("w:rPrChange", "rPrChange"), ("w:pPrChange", "pPrChange")):
        for m in re.finditer(r"<%s [^>]*w:author=\"([^\"]*)\"" % tag, doc):
            summary[key][m.group(1)] = summary[key].get(m.group(1), 0) + 1
    for m in re.finditer(r"<w:comment [^>]*w:author=\"([^\"]*)\"", comments):
        summary["comments"][m.group(1)] = summary["comments"].get(m.group(1), 0) + 1
    return summary


def _load_script(request):
    """Return the builder script text: inline "script" or "script_path" (spec 4.2)."""
    script = request.get("script")
    script_path = request.get("script_path")
    if script is not None and script_path is not None:
        raise EngineError("bad_request", "provide either script or script_path, not both", http=400)
    if script is not None:
        if not isinstance(script, str) or not script.strip():
            raise EngineError("bad_request", "script must be a non-empty string", http=400)
        data = script.encode("utf-8")
    elif script_path is not None:
        if not isinstance(script_path, str) or not script_path:
            raise EngineError("bad_request", "script_path must be a non-empty string", http=400)
        path = limits.resolve_under_work(script_path)
        if not os.path.isfile(path):
            raise EngineError("bad_request", "script_path not found: %s" % script_path, http=400)
        with open(path, "rb") as fh:
            data = fh.read()
    else:
        raise EngineError("bad_request", "one of script or script_path is required", http=400)
    if len(data) > SCRIPT_MAX_BYTES:
        raise EngineError("bad_request", "script exceeds %d bytes" % SCRIPT_MAX_BYTES, http=400)
    return data.decode("utf-8", "replace")


def _stage_input_dir(request, job_dir):
    """Copy the request's input_dir (read-only source) into the job temp dir."""
    input_dir = request.get("input_dir")
    staged = os.path.join(job_dir, "input")
    os.makedirs(staged, exist_ok=True)
    if input_dir:
        src = limits.resolve_under_work(input_dir)
        if not os.path.isdir(src):
            raise EngineError("bad_request", "input_dir not found: %s" % input_dir, http=400)
        for name in sorted(os.listdir(src)):
            s = os.path.join(src, name)
            if os.path.isfile(s):
                shutil.copyfile(s, os.path.join(staged, name))
    return staged


def _prepare_output_dir(request):
    """Resolve and validate the request's output_dir (must not exist or be empty)."""
    output_dir = request.get("output_dir")
    if not output_dir:
        raise EngineError("bad_request", "output_dir is required", http=400)
    out = limits.resolve_under_work(output_dir)
    limits.check_output_dir(out)
    os.makedirs(out, exist_ok=True)
    return out


V8_OOM_MARKERS = (b"Fatal javascript OOM", b"JavaScript heap out of memory")


def _rss_mb(pid):
    """Resident set size of a live process in MiB, or 0 if unreadable."""
    try:
        with open("/proc/%d/status" % pid) as fh:
            for line in fh:
                if line.startswith("VmRSS:"):
                    return int(line.split()[1]) // 1024
    except (OSError, ValueError, IndexError):
        pass
    return 0


def _run_watched(cmd, cwd, env, timeout, memory_mb):
    """Run docbuilder with a wall-clock timeout and a resident-memory cap.

    RLIMIT_AS cannot be used (V8 reserves large virtual ranges and aborts), so
    the job RSS is sampled and the process is killed above ``memory_mb``.
    A V8 heap-exhaustion message also maps to limit_exceeded.
    """
    proc = subprocess.Popen(cmd, cwd=cwd, env=env, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE)
    deadline = time.monotonic() + timeout
    over_memory = timed_out = False
    while True:
        try:
            out, err = proc.communicate(timeout=0.25)
            break
        except subprocess.TimeoutExpired:
            pass
        if memory_mb and _rss_mb(proc.pid) > memory_mb:
            over_memory = True
        elif time.monotonic() >= deadline:
            timed_out = True
        if over_memory or timed_out:
            proc.kill()
            out, err = proc.communicate()
            break
    proc.out_bytes, proc.err_bytes = out or b"", err or b""
    text = proc.out_bytes + proc.err_bytes
    if over_memory or any(m in text for m in V8_OOM_MARKERS):
        raise EngineError("limit_exceeded",
                          "docbuilder exceeded the %d MiB job memory limit" % memory_mb,
                          x2t_code=-4, retryable=False)
    if timed_out:
        raise EngineError("conversion_timeout", "docbuilder exceeded %ds" % timeout)
    return proc


def run_build(request, job_dir):
    """Run one docbuilder job. Returns the spec 4.2 response dict."""
    if not isinstance(request, dict):
        raise EngineError("bad_request", "request must be a JSON object", http=400)
    script = _load_script(request)
    input_dir = _stage_input_dir(request, job_dir)
    output_dir = _prepare_output_dir(request)

    author = request.get("author", {}).get("name", "docengine")
    initials = request.get("author", {}).get("initials", "")
    user_id = request.get("author", {}).get("user_id", "")
    now = request.get("now", "")

    run_dir = _stage_run_dir(job_dir, input_dir)
    script_path = os.path.abspath(os.path.join(run_dir, "job.docbuilder"))
    with open(script_path, "w") as f:
        f.write(script)

    cmd = [DOCBUILDER, "--check-fonts=0",
           "--work-directory=" + BIN_DIR,
           "--argument={}",
           "--options=" + OPTIONS_XML,
           script_path]
    env = {"PATH": "/usr/bin:/bin", "LAST_MODIFIED_BY": author}
    if now:
        env["MODIFIED"] = now

    timeout = request.get("timeout_sec", request.get("timeout_s", 60))
    memory_mb = limits.env_limits()["job_memory_mb"]
    proc = _run_watched(cmd, run_dir, env, timeout, memory_mb)

    log = (proc.out_bytes + proc.err_bytes).decode("utf-8", "replace")[:SCRIPT_LOG_CAP]
    for name in sorted(os.listdir(run_dir)):
        src = os.path.join(run_dir, name)
        if os.path.isfile(src) and name != "job.docbuilder":
            shutil.copyfile(src, os.path.join(output_dir, name))
    outputs = sorted(os.listdir(output_dir))
    expected = request.get("expected_outputs", [])
    missing = [e for e in expected if e not in outputs]
    if proc.returncode != 0 or missing:
        detail = "docbuilder failed (rc=%d)" % proc.returncode
        if missing:
            detail += "; expected output not written: %s" % ", ".join(missing)
        raise EngineError("script_error", detail, http=422)

    preexisting = set()
    for in_name in os.listdir(input_dir):
        if in_name.endswith(".docx"):
            try:
                preexisting |= _revision_ids(os.path.join(input_dir, in_name))
            except (zipfile.BadZipFile, OSError):
                pass
    review = None
    for name in outputs:
        if name.endswith(".docx"):
            out_path = os.path.join(output_dir, name)
            _apply_author_date(out_path, author, initials, user_id, now, preexisting)
            review = _review_summary(out_path)

    response = {
        "status": "ok",
        "returncode": proc.returncode,
        "outputs": outputs,
        "script_log": log,
        "review": review,
        "manifests": {},
        "_output_dir": output_dir,
    }
    render = request.get("render") or {}
    targets = render.get("targets", [])
    if isinstance(targets, str):
        targets = [t.strip() for t in targets.split(",") if t.strip()]
    if targets:
        png_opts = render.get("png") or {}
        conv_options = {"targets": targets, "timeout_s": timeout}
        if png_opts.get("dpi") is not None:
            conv_options["dpi"] = png_opts["dpi"]
        if png_opts.get("width_px") is not None:
            conv_options["width_px"] = png_opts["width_px"]
        if render.get("pages"):
            conv_options["pages"] = render["pages"]
        for name in outputs:
            if name.endswith((".docx", ".xlsx", ".pptx")):
                out_path = os.path.join(output_dir, name)
                render_dir = os.path.join(job_dir, "render-" + os.path.splitext(name)[0])
                os.makedirs(render_dir, exist_ok=True)
                man = convert.convert(out_path, render_dir, conv_options,
                                      trusted_input=True, trusted_output=True)
                response["manifests"][name] = man
    return response
