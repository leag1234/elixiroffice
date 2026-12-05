"""Package pre-flight checks (spec sections 3.4 and 5.2).

Pure standard library (zipfile + struct). Runs before x2t so that hostile
packages are refused with the spec error codes instead of reaching the
converter:

- zip-bomb            -> limit_exceeded   (uncompressed size or per-entry ratio)
- path traversal      -> corrupt_input    ("..", absolute paths, backslashes)
- symlink entries     -> corrupt_input    (unix S_IFLNK in external_attr)
- overlapping entries -> corrupt_input    (overlapping local headers, duplicates)
- DOCTYPE in any XML part -> corrupt_input (billion laughs / XXE; OOXML/ODF
  parts never need a DTD). Parts are scanned raw, entities never expanded.
- OLE compound files are classified by stream name: WordDocument -> doc,
  Workbook/Book -> xls, PowerPoint Document -> ppt, EncryptionInfo or
  EncryptedPackage -> encrypted.
"""

import os
import struct
import zipfile

from .errors import EngineError

MAX_COMPRESSION_RATIO = 100
XML_SCAN_BYTES = 65536
DOCTYPE_MARKERS = (b"<!DOCTYPE", b"<!doctype")
# Only XML parts are scanned: media (JPEG XMP, SVG) may legitimately carry a
# DOCTYPE and is never parsed as package XML by the converter.
XML_PART_SUFFIXES = (".xml", ".rels", ".vml")

OLE_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
OLE_STREAM_FORMATS = {
    "worddocument": "doc",
    "workbook": "xls",
    "book": "xls",
    "powerpoint document": "ppt",
}
OLE_ENCRYPTED_STREAMS = ("encryptioninfo", "encryptedpackage")
# Exact-case spellings as they appear in CFB directory entries, for the raw
# fallback scan (directory names are matched case-insensitively instead).
OLE_STREAM_NAMES_EXACT = (
    "WordDocument", "Workbook", "Book", "PowerPoint Document",
    "EncryptionInfo", "EncryptedPackage",
)
OLE_SCAN_BYTES = 256 * 1024


def _corrupt(message):
    return EngineError("corrupt_input", message, x2t_code=-3, retryable=False)


def _limit(message):
    return EngineError("limit_exceeded", message, x2t_code=-9, retryable=False)


def _unsafe_name(name):
    if name.startswith("/") or name.startswith("\\"):
        return True
    if "\\" in name:
        return True
    if len(name) >= 2 and name[1] == ":":
        return True
    return any(part == ".." for part in name.split("/"))


def check_zip_package(path, max_input_bytes):
    """Validate an OOXML/ODF zip package from its central directory.

    Nothing is extracted: all checks read the central directory and the
    first bytes of each part only.
    """
    try:
        zf = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError) as exc:
        raise _corrupt("not a valid zip package: %s" % exc)
    with zf:
        infos = zf.infolist()
        names = set()
        total = 0
        regions = []
        for info in infos:
            name = info.filename
            if _unsafe_name(name):
                raise _corrupt("unsafe entry name in package: %r" % name)
            if ((info.external_attr >> 16) & 0o170000) == 0o120000:
                raise _corrupt("symlink entry in package: %r" % name)
            if name in names:
                raise _corrupt("duplicate entry in package: %r" % name)
            names.add(name)
            total += info.file_size
            if info.compress_size > 0 and info.file_size // info.compress_size > MAX_COMPRESSION_RATIO:
                raise _limit("entry %r compression ratio above %d:1" % (name, MAX_COMPRESSION_RATIO))
            regions.append((info.header_offset, info.compress_size))
        if total > max_input_bytes:
            raise _limit("package uncompressed size %d exceeds the %d byte input limit"
                         % (total, max_input_bytes))
        regions.sort()
        with open(path, "rb") as fh:
            prev_end = None
            for offset, csize in regions:
                if prev_end is not None and offset < prev_end:
                    raise _corrupt("overlapping local headers in package")
                fh.seek(offset)
                header = fh.read(30)
                if len(header) < 30 or header[:4] != b"PK\x03\x04":
                    raise _corrupt("bad local header in package")
                name_len, extra_len = struct.unpack("<HH", header[26:30])
                prev_end = offset + 30 + name_len + extra_len + csize
        for info in infos:
            if info.is_dir() or not info.filename.lower().endswith(XML_PART_SUFFIXES):
                continue
            with zf.open(info) as part:
                head = part.read(XML_SCAN_BYTES)
            if any(marker in head for marker in DOCTYPE_MARKERS):
                raise _corrupt("XML part with a DOCTYPE declaration refused: %r" % info.filename)


def _cfb_directory_names(path):
    """Walk the CFB directory chain and return the stream/storage names."""
    names = []
    try:
        with open(path, "rb") as fh:
            header = fh.read(512)
            if len(header) < 512 or header[:8] != OLE_SIGNATURE:
                return names
            sector_shift = struct.unpack_from("<H", header, 30)[0]
            if sector_shift < 7 or sector_shift > 20:
                sector_shift = 9  # assume 512-byte sectors
            ssize = 1 << sector_shift
            num_fat = struct.unpack_from("<I", header, 44)[0]
            first_dir = struct.unpack_from("<I", header, 48)[0]
            difat = list(struct.unpack_from("<109I", header, 76))
            fat = []
            for sector in [s for s in difat if s < 0xFFFFFFF0][:num_fat]:
                fh.seek((sector + 1) * ssize)
                raw = fh.read(ssize)
                fat.extend(struct.unpack("<%dI" % (len(raw) // 4), raw))
            sector_id = first_dir
            seen = set()
            while sector_id < 0xFFFFFFF0 and sector_id not in seen and sector_id < len(fat):
                seen.add(sector_id)
                fh.seek((sector_id + 1) * ssize)
                sector = fh.read(ssize)
                for off in range(0, len(sector) - 127, 128):
                    entry = sector[off:off + 128]
                    name_len = struct.unpack_from("<H", entry, 64)[0]
                    if name_len < 4 or name_len > 64:
                        continue
                    try:
                        names.append(entry[:name_len - 2].decode("utf-16-le"))
                    except UnicodeDecodeError:
                        continue
                sector_id = fat[sector_id]
            if not names:
                # Directory chain unreadable: scan the file raw for UTF-16LE
                # stream names (bounded, no expansion).
                fh.seek(0)
                data = fh.read(OLE_SCAN_BYTES)
                for name in OLE_STREAM_NAMES_EXACT:
                    if name.encode("utf-16-le") in data:
                        names.append(name)
    except (OSError, struct.error):
        pass
    return names


def classify_ole(path):
    """Classify an OLE compound file: 'doc', 'xls', 'ppt', 'encrypted' or None."""
    names = [n.lower() for n in _cfb_directory_names(path)]
    found = set(names)
    if not found & set(OLE_STREAM_FORMATS) and not found & set(OLE_ENCRYPTED_STREAMS):
        # Fall back to a bounded raw scan of the whole file for UTF-16LE
        # stream names (some writers emit an inconsistent directory chain).
        try:
            size = os.path.getsize(path)
            with open(path, "rb") as fh:
                data = fh.read(min(size, OLE_SCAN_BYTES))
        except OSError:
            return None
        for name in OLE_STREAM_NAMES_EXACT:
            if name.encode("utf-16-le") in data:
                found.add(name.lower())
    if found & set(OLE_ENCRYPTED_STREAMS):
        return "encrypted"
    for name, fmt in OLE_STREAM_FORMATS.items():
        if name in found:
            return fmt
    return None
