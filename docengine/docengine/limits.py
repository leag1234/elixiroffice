"""Limits and path safety (spec sections 3.4, 3.6)."""

import os

from .errors import EngineError

WORK_ROOT = os.environ.get("DOCENGINE_WORK_ROOT", "/work")


def _env_int(name, default):
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def env_limits():
    """Env-configured limits with spec 3.6 defaults."""
    return {
        "max_input_bytes": _env_int("DOCENGINE_MAX_FILE_MB", 100) * 1024 * 1024,
        "timeout_s": _env_int("DOCENGINE_TIMEOUT_S", 120),
        "timeout_max_s": _env_int("DOCENGINE_TIMEOUT_MAX_S", 300),
        "job_memory_mb": _env_int("DOCENGINE_JOB_MEMORY_MB", 1024),
        "max_png_pages": _env_int("DOCENGINE_MAX_PNG_PAGES", 200),
        "workers": _env_int("DOCENGINE_WORKERS", os.cpu_count() or 1),
        "queue": _env_int("DOCENGINE_QUEUE", 2 * (os.cpu_count() or 1)),
    }


def resolve_under_work(path):
    """Resolve path and require it to stay under WORK_ROOT after symlink resolution."""
    if not path:
        raise EngineError("bad_request", "empty path")
    resolved = os.path.realpath(path)
    root = os.path.realpath(WORK_ROOT)
    if resolved != root and not resolved.startswith(root + os.sep):
        raise EngineError("bad_request", "path is outside the work root: %s" % path)
    return resolved


def check_output_dir(out_dir):
    """Refuse a non-empty output directory."""
    if os.path.isdir(out_dir) and os.listdir(out_dir):
        raise EngineError("bad_request", "output directory is not empty: %s" % out_dir)
