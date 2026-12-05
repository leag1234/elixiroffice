"""Resource limits applied around the docbuilder process (spec 4.2/4.3).

Enforced from Python via preexec_fn: RLIMIT_AS, RLIMIT_CPU, RLIMIT_NPROC,
RLIMIT_NOFILE, cwd = job temp dir, minimal environment. Timeout + process-group
kill is done by the caller (subprocess.run(timeout=...) / os.killpg).
Network isolation is enforced by the container (--network none), not here.
"""
import os
import resource

DEFAULTS = {
    "RLIMIT_AS": 2 * 1024 ** 3,      # 2 GiB address space
    "RLIMIT_CPU": 60,                # seconds of CPU
    "RLIMIT_NPROC": 64,
    "RLIMIT_NOFILE": 256,
}


def apply_limits(limits=None):
    """preexec_fn: set rlimits in the child before exec."""
    lim = dict(DEFAULTS)
    if limits:
        lim.update(limits)
    def _set():
        resource.setrlimit(resource.RLIMIT_AS, (lim["RLIMIT_AS"], lim["RLIMIT_AS"]))
        resource.setrlimit(resource.RLIMIT_CPU, (lim["RLIMIT_CPU"], lim["RLIMIT_CPU"] + 5))
        resource.setrlimit(resource.RLIMIT_NPROC, (lim["RLIMIT_NPROC"], lim["RLIMIT_NPROC"]))
        resource.setrlimit(resource.RLIMIT_NOFILE, (lim["RLIMIT_NOFILE"], lim["RLIMIT_NOFILE"]))
    return _set


def clean_env(extra=None):
    env = {"PATH": "/usr/bin:/bin", "HOME": "/tmp", "LANG": "C.UTF-8"}
    if extra:
        env.update(extra)
    return env
