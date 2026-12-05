"""Unit tests for docengine.preflight (spec 3.4 / 5.2 hostile-package checks)."""

import os
import struct
import sys
import unittest
import zipfile

sys.path.insert(0, "/opt/docengine")
from docengine import preflight  # noqa: E402
from docengine.errors import EngineError  # noqa: E402

TMP = "/work/preflight-tmp"
LIMIT = 100 * 1024 * 1024


def _zip(path, entries, compress=zipfile.ZIP_DEFLATED):
    with zipfile.ZipFile(path, "w", compress) as z:
        for name, data in entries:
            z.writestr(name, data)


def _expect(path, limit=None):
    if limit is None:
        limit = LIMIT
    try:
        preflight.check_zip_package(path, limit)
    except EngineError as exc:
        return exc.code
    return None


class TestZipPreflight(unittest.TestCase):
    def setUp(self):
        os.makedirs(TMP, exist_ok=True)

    def _path(self, name):
        return os.path.join(TMP, name)

    def test_clean_package_passes(self):
        p = self._path("clean.docx")
        _zip(p, [("[Content_Types].xml", b"<Types/>"), ("word/document.xml", b"<w:document/>")])
        preflight.check_zip_package(p, LIMIT)

    def test_path_traversal(self):
        p = self._path("trav.docx")
        _zip(p, [("../evil.xml", b"x")])
        self.assertEqual(_expect(p, None), "corrupt_input")

    def test_absolute_and_backslash_names(self):
        for name in ("/abs.xml", "a\\b.xml", "C:/x.xml"):
            p = self._path("abs.docx")
            _zip(p, [(name, b"x")])
            self.assertEqual(_expect(p, None), "corrupt_input", name)

    def test_symlink_entry(self):
        p = self._path("link.docx")
        _zip(p, [("word/document.xml", b"<w:document/>")])
        # Rewrite the central directory external_attr to S_IFLNK.
        with open(p, "r+b") as fh:
            data = fh.read()
            idx = data.rfind(b"PK\x01\x02")
            self.assertGreater(idx, 0)
            fh.seek(idx + 38)
            fh.write(struct.pack("<I", (0o120777 << 16)))
        self.assertEqual(_expect(p, None), "corrupt_input")

    def test_duplicate_entries(self):
        p = self._path("dup.docx")
        with zipfile.ZipFile(p, "w") as z:
            z.writestr("a.xml", b"1")
            z.writestr("a.xml", b"2")
        self.assertEqual(_expect(p, None), "corrupt_input")

    def test_zip_bomb_ratio(self):
        p = self._path("bomb.docx")
        _zip(p, [("big.xml", b"\0" * 100000)])
        self.assertEqual(_expect(p, None), "limit_exceeded")

    def test_zip_bomb_total(self):
        p = self._path("total.docx")
        _zip(p, [("a.xml", b"\0" * 1000), ("b.xml", b"\0" * 1000)])
        self.assertEqual(_expect(p, 1500), "limit_exceeded")

    def test_doctype_refused(self):
        p = self._path("doctype.docx")
        _zip(p, [("word/document.xml", b'<?xml version="1.0"?><!DOCTYPE w:document [<!ENTITY a "b">]><w:document/>')])
        self.assertEqual(_expect(p, None), "corrupt_input")

    def test_not_a_zip(self):
        p = self._path("plain.docx")
        with open(p, "wb") as fh:
            fh.write(b"not a zip at all")
        self.assertEqual(_expect(p, None), "corrupt_input")


class TestOleClassify(unittest.TestCase):
    def setUp(self):
        os.makedirs(TMP, exist_ok=True)

    def _ole(self, name, stream_names):
        """Build a minimal CFB file whose directory lists the given streams."""
        p = os.path.join(TMP, name)
        ssize = 512
        entries = []
        for sname in stream_names:
            enc = sname.encode("utf-16-le") + b"\0\0"
            entry = enc.ljust(64, b"\0")
            entry += struct.pack("<H", len(enc))
            entry += b"\0" * 58
            entries.append(entry)
        entries.append(b"\0" * 128)  # end of directory
        dir_sector = b"".join(entries)[:ssize].ljust(ssize, b"\0")
        header = bytearray(512)
        header[:8] = preflight.OLE_SIGNATURE
        struct.pack_into("<H", header, 30, 9)          # sector shift 512
        struct.pack_into("<I", header, 44, 1)          # num FAT sectors
        struct.pack_into("<I", header, 48, 0)          # first dir sector = 0
        struct.pack_into("<I", header, 76, 1)          # DIFAT[0] = sector 1 (FAT)
        fat = struct.pack("<128I", 0xFFFFFFFE, 0xFFFFFFFD, *([0xFFFFFFFF] * 126))
        with open(p, "wb") as fh:
            fh.write(bytes(header))
            fh.write(dir_sector)
            fh.write(fat)
        return p

    def test_doc_xls_ppt(self):
        self.assertEqual(preflight.classify_ole(self._ole("a.doc", ["WordDocument"])), "doc")
        self.assertEqual(preflight.classify_ole(self._ole("a.xls", ["Workbook"])), "xls")
        self.assertEqual(preflight.classify_ole(self._ole("a2.xls", ["Book"])), "xls")
        self.assertEqual(preflight.classify_ole(self._ole("a.ppt", ["PowerPoint Document"])), "ppt")

    def test_encrypted(self):
        self.assertEqual(preflight.classify_ole(self._ole("e.docx", ["EncryptionInfo", "EncryptedPackage"])), "encrypted")

    def test_unknown_ole(self):
        self.assertIsNone(preflight.classify_ole(self._ole("u.bin", ["RandomStream"])))


if __name__ == "__main__":
    unittest.main()
