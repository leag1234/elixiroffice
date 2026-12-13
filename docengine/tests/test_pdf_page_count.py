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


@unittest.skipUnless(shutil.which("pdfinfo"), "needs Poppler pdfinfo")
class TestPdfPageCount(unittest.TestCase):
    def test_total_page_count_exceeds_page_size_scan(self):
        with tempfile.TemporaryDirectory() as folder:
            pdf = Path(folder) / "many-pages.pdf"
            write_pdf(pdf, 10001)
            info = render.pdf_page_info(pdf)
            self.assertEqual(info["pages"], 10001)
            self.assertEqual(len(info["page_sizes_pt"]), 9999)
            self.assertEqual(info["page_sizes_pt"][-1], [28.0, 42.0])
