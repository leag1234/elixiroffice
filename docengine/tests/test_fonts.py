"""Font resolution: Office families must map to their metric-compatible faces.

The font index copied from the server image records server paths; if they do not
resolve inside the image, x2t silently sets every family in Liberation Sans."""

import os
import subprocess
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from docengine import convert as conv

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


@unittest.skipUnless(os.path.exists("/opt/docengine/fonts"), "runs inside the docengine image")
class FontResolutionTest(unittest.TestCase):
    def embedded_fonts(self, family):
        tmp = tempfile.mkdtemp(dir=os.environ.get("DOCENGINE_TMP", "/tmp"))
        src = os.path.join(tmp, "in.docx")
        out = os.path.join(tmp, "out")
        docx_with_font(src, family)
        conv.convert(src, out, {"targets": ["pdf"]}, trusted_input=True, trusted_output=True)
        pdf = [f for f in os.listdir(out) if f.endswith(".pdf")][0]
        return subprocess.run(["pdffonts", os.path.join(out, pdf)], capture_output=True,
                              text=True, check=True).stdout

    def test_calibri_uses_carlito(self):
        self.assertIn("Carlito", self.embedded_fonts("Calibri"))

    def test_cambria_uses_caladea(self):
        self.assertIn("Caladea", self.embedded_fonts("Cambria"))


if __name__ == "__main__":
    unittest.main()
