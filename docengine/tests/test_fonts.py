"""Font resolution: Office families must map to their metric-compatible faces.

The font index copied from the server image records server paths; if they do not
resolve inside the image, x2t silently sets every family in Liberation Sans."""

import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from docengine import convert as conv
from docengine import fonts

CT = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      '</Types>')
RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>')


THEME = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
         '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
         '<a:fontScheme><a:majorFont><a:latin typeface="Cambria"/>'
         '<a:ea typeface="SimSun"/><a:cs typeface="Arial"/></a:majorFont>'
         '<a:minorFont><a:latin typeface="Calibri"/>'
         '<a:ea typeface="DengXian"/><a:cs typeface="Arial"/></a:minorFont>'
         '</a:fontScheme></a:theme>')


def docx_with_theme(path):
    doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
           '<w:p><w:r><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" '
           'w:eastAsiaTheme="minorEastAsia" w:cstheme="minorBidi"/></w:rPr>'
           '<w:t>Theme fonts.</w:t></w:r></w:p></w:body></w:document>')
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", RELS)
        z.writestr("word/document.xml", doc)
        z.writestr("word/theme/theme1.xml", THEME)


def docx_with_font(path, font):
    doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
           '<w:p><w:r><w:rPr><w:rFonts w:ascii="%s" w:hAnsi="%s"/></w:rPr>'
           '<w:t>The quick brown fox jumps over the lazy dog.</w:t></w:r></w:p>'
           '</w:body></w:document>') % (font, font)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", RELS)
        z.writestr("word/document.xml", doc)


class FontReportTest(unittest.TestCase):
    def test_theme_slots_resolve_to_document_typefaces(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "theme.docx")
            docx_with_theme(path)
            requested = fonts.requested(path, "docx")
        self.assertIn("Calibri", requested)
        self.assertIn("DengXian", requested)
        self.assertIn("Arial", requested)
        for slot in ("minorHAnsi", "majorHAnsi", "minorEastAsia", "majorBidi"):
            self.assertNotIn(slot, requested)

    def test_substitution_comes_from_normalized_pdf_font(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "calibri.docx")
            docx_with_font(path, "Calibri")
            with mock.patch.object(fonts, "_pdf_families",
                                   return_value={"ABCDEF+Carlito-Bold"}),                     mock.patch.object(fonts, "FONT_SUBSTITUTIONS", {}),                     mock.patch.object(fonts, "_fc_match", return_value=None):
                report = fonts.report(path, "docx", os.path.join(tmp, "out.pdf"))
        self.assertEqual(report["substituted"].get("Calibri"), "Carlito")
        self.assertEqual(report["source"], "pdffonts")


@unittest.skipUnless(os.path.exists("/opt/docengine/fonts"), "runs inside the docengine image")
class FontResolutionTest(unittest.TestCase):
    def convert_font(self, family):
        tmp = tempfile.mkdtemp(dir=os.environ.get("DOCENGINE_TMP", "/tmp"))
        src = os.path.join(tmp, "in.docx")
        out = os.path.join(tmp, "out")
        docx_with_font(src, family)
        manifest = conv.convert(src, out, {"targets": ["pdf"]}, trusted_input=True, trusted_output=True)
        pdf = [f for f in os.listdir(out) if f.endswith(".pdf")][0]
        return manifest, os.path.join(out, pdf)

    def embedded_fonts(self, family):
        _, pdf = self.convert_font(family)
        return subprocess.run(["pdffonts", pdf], capture_output=True,
                              text=True, check=True).stdout

    def test_calibri_uses_carlito(self):
        self.assertIn("Carlito", self.embedded_fonts("Calibri"))

    def test_cambria_uses_caladea(self):
        self.assertIn("Caladea", self.embedded_fonts("Cambria"))

    def test_manifest_reports_calibri_substitution(self):
        manifest, _ = self.convert_font("Calibri")
        report = manifest["fonts"]
        self.assertIn("Calibri", report["requested"])
        self.assertEqual(report["substituted"].get("Calibri"), "Carlito")
        self.assertEqual(report["source"], "pdffonts")
        self.assertEqual(report["missing_glyph_runs"], 0)

    def test_manifest_reports_cambria_substitution(self):
        manifest, _ = self.convert_font("Cambria")
        report = manifest["fonts"]
        self.assertIn("Cambria", report["requested"])
        self.assertEqual(report["substituted"].get("Cambria"), "Caladea")
        self.assertEqual(report["source"], "pdffonts")

    def test_manifest_reports_arial_substitution(self):
        manifest, _ = self.convert_font("Arial")
        report = manifest["fonts"]
        self.assertIn("Arial", report["requested"])
        self.assertEqual(report["substituted"].get("Arial"), "Liberation Sans")
        self.assertEqual(report["source"], "pdffonts")


if __name__ == "__main__":
    unittest.main()
