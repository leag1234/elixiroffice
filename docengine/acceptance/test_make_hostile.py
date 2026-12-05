#!/usr/bin/env python3
"""Structure checks for the generated hostile set. Run: python3 -m unittest"""
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_hostile


class HostileSetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.mkdtemp(prefix="hostile-test-")
        make_hostile.main(cls.dir)
        with open(os.path.join(os.path.dirname(make_hostile.__file__), "hostile-expected.json")) as fh:
            cls.expected = json.load(fh)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def path(self, case, name):
        return os.path.join(self.dir, case, name)

    def test_all_cases_generated(self):
        for case_id in self.expected:
            self.assertTrue(os.path.isdir(os.path.join(self.dir, case_id)), case_id)

    def test_expected_json_covers_all_cases(self):
        self.assertEqual(len(self.expected), len(make_hostile.CASES))
        for spec in self.expected.values():
            self.assertIn(spec["expected"], ("ok", "limit_exceeded", "corrupt_input",
                                             "unsupported_format", "encrypted_input",
                                             "conversion_timeout", "script_error"))

    def test_zip_bomb_ratio(self):
        p = self.path("zip-bomb", "bomb.docx")
        with zipfile.ZipFile(p) as zf:
            info = zf.getinfo("word/document.xml")
            self.assertGreater(info.file_size, 10 * 1024 * 1024)
            self.assertGreater(info.file_size / max(info.compress_size, 1), 200)

    def test_overlapping_entries(self):
        with zipfile.ZipFile(self.path("overlapping-entries", "overlap.docx")) as zf:
            names = zf.namelist()
            self.assertEqual(names.count("word/document.xml"), 2)

    def test_path_traversal_names(self):
        with zipfile.ZipFile(self.path("path-traversal", "traversal.docx")) as zf:
            names = zf.namelist()
            self.assertIn("../evil.txt", names)
            self.assertIn("/abs/evil.txt", names)
            self.assertIn("..\\win\\evil.txt", names)

    def test_symlink_entry(self):
        with zipfile.ZipFile(self.path("symlink-entries", "symlink.docx")) as zf:
            info = zf.getinfo("word/document.xml")
            mode = info.external_attr >> 16
            self.assertEqual(stat.S_IFMT(mode), stat.S_IFLNK)

    def test_xxe_and_laughs(self):
        for case, name, needle in (("xxe-docx", "xxe.docx", "<!ENTITY xxe SYSTEM"),
                                   ("billion-laughs", "laughs.docx", "&a;&a;")):
            with zipfile.ZipFile(self.path(case, name)) as zf:
                doc = zf.read("word/document.xml").decode()
            self.assertIn(needle, doc)

    def test_truncated(self):
        p = self.path("truncated-package", "truncated.docx")
        with open(p, "rb") as fh:
            head = fh.read(8)
        self.assertTrue(head.startswith(b"PK\x03\x04"))
        with self.assertRaises(zipfile.BadZipFile):
            zipfile.ZipFile(p).namelist()

    def test_wrong_extension_is_docx(self):
        with zipfile.ZipFile(self.path("wrong-extension", "actually-docx.xlsx")) as zf:
            self.assertIn("word/document.xml", zf.namelist())

    def test_text_as_docx(self):
        with open(self.path("text-as-docx", "not-a-doc.docx"), "rb") as fh:
            self.assertFalse(fh.read(4) == b"PK\x03\x04")

    def test_encrypted_cfb(self):
        with open(self.path("encrypted-docx", "encrypted.docx"), "rb") as fh:
            self.assertEqual(fh.read(8), b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")

    def test_macros(self):
        for case, name, part in (("docm-autorun", "autorun.docm", "word/vbaProject.bin"),
                                 ("xlsm-autorun", "autorun.xlsm", "xl/vbaProject.bin")):
            with zipfile.ZipFile(self.path(case, name)) as zf:
                self.assertIn(part, zf.namelist())
                self.assertIn(b"AutoOpen", zf.read(part))

    def test_external_link(self):
        with zipfile.ZipFile(self.path("external-link", "external.docx")) as zf:
            rels = zf.read("word/_rels/document.xml.rels").decode()
        self.assertIn("http://198.51.100.1/", rels)
        self.assertIn('TargetMode="External"', rels)

    def test_builder_scripts(self):
        for case in ("builder-loop", "builder-alloc", "builder-read-passwd", "builder-network"):
            script = os.path.join(self.dir, case, self.expected[case]["input"])
            self.assertTrue(os.path.isfile(script), case)
            with open(script) as fh:
                self.assertTrue(fh.read().strip())


if __name__ == "__main__":
    unittest.main()
