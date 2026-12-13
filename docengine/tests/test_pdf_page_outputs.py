# SPDX-License-Identifier: AGPL-3.0-only
"""Integration checks with real Poppler and synthetic PDF inputs."""

import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from docengine import render
from tests.pdf_fixture import write_pdf


@unittest.skipUnless(shutil.which("pdfinfo") and shutil.which("pdftoppm"), "needs Poppler")
class TestPdfPageOutputs(unittest.TestCase):
    def test_same_destination_is_replaced_with_the_new_render(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            red, blue = root / "red.pdf", root / "blue.pdf"
            write_pdf(red, 2, rgb="1 0 0")
            write_pdf(blue, 2, rgb="0 0 1")
            old, = render.render_png(red, root / "out", [2], dpi=72)
            new, = render.render_png(blue, root / "out", [2], dpi=72)
            independently_rendered, = render.render_png(blue, root / "fresh", [2], dpi=72)
            self.assertEqual(new["path"], old["path"])
            self.assertNotEqual(new["sha256"], old["sha256"])
            self.assertEqual(new["sha256"], independently_rendered["sha256"])
            self.assertEqual(sorted(path.name for path in (root / "out/pages").iterdir()), ["page-0002.png"])

    def test_requested_pages_are_kept_separate(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            pdf = root / "three-pages.pdf"
            write_pdf(pdf, 3)
            results = render.render_png(pdf, root / "out", [3, 1, 2], dpi=72)
            self.assertEqual([result["page"] for result in results], [3, 1, 2])
            names = ["page-0001.png", "page-0002.png", "page-0003.png"]
            self.assertEqual(sorted(path.name for path in (root / "out/pages").iterdir()), names)
