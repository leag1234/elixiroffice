#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Put the offline Help files in one asar archive.

Help is about 16,000 small pages and images, more than four fifths of the files of the application.
Windows Defender checks every file that the installer writes, so they made an installation take minutes.
Electron reads an asar archive like a folder (desktop/resources.cjs: assetPath)."""
import json, re, shutil, struct, sys
from pathlib import Path

ARCHIVE = "help.asar"
HELP = re.compile(r"^web-apps/apps/[^/]+/main/resources/help/")


def write_asar(root, names, target):
    tree = {"files": {}}
    offset = 0
    for name in names:
        node = tree
        *folders, last = name.split("/")
        for folder in folders:
            node = node["files"].setdefault(folder, {"files": {}})
        size = (root / name).stat().st_size
        node["files"][last] = {"size": size, "offset": str(offset)}
        offset += size
    header = json.dumps(tree, separators=(",", ":"), ensure_ascii=False).encode()
    padding = -len(header) % 4
    pickle = struct.pack("<II", 4 + len(header) + padding, len(header)) + header + b"\0" * padding
    with open(target, "xb") as out:
        out.write(struct.pack("<II", 4, len(pickle)) + pickle)
        for name in names:
            out.write((root / name).read_bytes())


def pack_help(root):
    """Move the Help files of the assets folder to help.asar; return their sizes by path."""
    root = Path(root)
    names = sorted(str(p.relative_to(root)) for p in root.rglob("*") if p.is_file() and HELP.match(str(p.relative_to(root))))
    if not names:
        raise SystemExit("No Help files to pack")
    sizes = {name: (root / name).stat().st_size for name in names}
    write_asar(root, names, root / ARCHIVE)
    for folder in sorted(root.glob("web-apps/apps/*/main/resources/help")):
        shutil.rmtree(folder)
    return {"archive": ARCHIVE, "files": sizes}


if __name__ == "__main__":
    # Used by tests and to convert an assets folder assembled before: updates its manifest too.
    import hashlib
    folder = Path(sys.argv[1])
    manifest = json.loads((folder / "desktop-manifest.json").read_text())
    packed = pack_help(folder)
    for name in packed["files"]:
        manifest["files"].pop(name)
    data = (folder / ARCHIVE).read_bytes()
    manifest["files"][ARCHIVE] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    manifest["packed"] = packed
    (folder / "desktop-manifest.json").write_text(json.dumps(manifest, sort_keys=True, indent=2) + "\n")
    print("PASS", len(packed["files"]), "Help files in", ARCHIVE)
