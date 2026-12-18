#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Refuse to build a server image from a DocumentServer checkout without the required security fixes.

    tools/image/upstream_fixes.py <DocumentServer checkout>

Each fix is recognised by a marker in the core or server submodule source. Exit status 1 lists what is missing.
"""
from pathlib import Path
import sys

# (submodule, file, marker, what the fix is): markers are names the fixes introduce, absent before them.
REQUIRED = (
    ("core", "DesktopEditor/doctrenderer/docbuilder_p.h", "RemoveUnsafeX2tParams",
     "CVE-2026-110385: DocBuilder SaveFile parameters filtered (Euro-Office core ec3ddd5544, 2a573d06ff)"),
    ("core", "DesktopEditor/doctrenderer/x2t_params.h", "MakeConvertTask",
     "CVE-2026-110385: DocBuilder x2t task built without caller XML (Euro-Office core ec3ddd5544)"),
    ("core", "DesktopEditor/doctrenderer/embed/NativeControlEmbed.cpp", "IsPathInDirectory",
     "CVE-2026-113627: native file and font reads checked by path components (Euro-Office core 64734ad4d9)"),
    ("server", "Common/sources/constants.js", "JWT_PURPOSE_DOCBUILDER",
     "CVE-2026-113627: tokens bound to their operation (Euro-Office server d0d87f55f1)"),
    ("server", "DocService/sources/server.js", "checkDocbuilderEnable",
     "docbuilder API switch (Euro-Office server d1f67df6c5)"),
    ("server", "FileConverter/sources/converter.js", "childEnv",
     "x2t and docbuilder started with an allowlisted environment (Euro-Office server e9bc74874e)"),
    ("server", "Common/sources/utils.js", "./requestFilteringAgent",
     "request-filtering-agent 2.x without its synchronous throw (GHSA-r3r9-wp5j-pq5g)"),
)


def missing_fixes(ds):
    ds = Path(ds)
    missing = []
    for module, name, marker, what in REQUIRED:
        path = ds / module / name
        try:
            present = marker in path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            present = False
        if not present:
            missing.append("%s/%s: no %s (%s)" % (module, name, marker, what))
    return missing


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 1:
        print("usage: upstream_fixes.py <DocumentServer checkout>", file=sys.stderr)
        return 2
    missing = missing_fixes(argv[0])
    if missing:
        print("error: the DocumentServer checkout lacks required security fixes:", file=sys.stderr)
        for line in missing:
            print("  " + line, file=sys.stderr)
        return 1
    print("upstream fixes: %d security fixes present" % len(REQUIRED))
    return 0


if __name__ == "__main__":
    sys.exit(main())
