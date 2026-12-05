"""Tests for render and recalc. Run: python3 -m unittest discover -s docengine/tests
(or python3 -m unittest docengine.tests.test_render_recalc from docengine/)."""

import os
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from docengine import render, recalc
from docengine.errors import EngineError

X2T = os.environ.get("DOCENGINE_X2T", "/opt/docengine/server/FileConverter/bin/x2t")
FONTS = os.path.join(os.path.dirname(X2T), "AllFonts.js")


def make_pdf(path, pages=3):
    """Build a N-page PDF with x2t from a minimal DOCX built by hand."""
    import zipfile
    docx = path + ".docx"
    paras = "".join(
        "<w:p><w:r><w:t>Page %d hello world</w:t></w:r></w:p>" % (i + 1)
        + ("<w:p><w:r><w:br w:type=\"page\"/></w:r></w:p>" if i < pages - 1 else "")
        for i in range(pages)
    )
    content = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>" + paras + "</w:body></w:document>"
    )
    ct = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        "</Relationships>"
    )
    with zipfile.ZipFile(docx, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("word/document.xml", content)
    tmp = tempfile.mkdtemp()
    xml = os.path.join(tmp, "task.xml")
    with open(xml, "w") as fh:
        fh.write(
            '<?xml version="1.0" encoding="UTF-8"?>'
            "<TaskQueueDataConvert>"
            "<m_sFileFrom>%s</m_sFileFrom><m_sFileTo>%s</m_sFileTo>"
            "<m_nFormatTo>513</m_nFormatTo>"
            "<m_sFontDir>/opt/docengine/fonts</m_sFontDir>"
            "<m_sAllFontsPath>%s</m_sAllFontsPath>"
            "<m_sTempDir>%s</m_sTempDir>"
            "</TaskQueueDataConvert>" % (docx, path, FONTS, tmp)
        )
    r = subprocess.run([X2T, xml], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0 and os.path.isfile(path), r.stdout + r.stderr


def make_xlsx(path, cached=None):
    """Minimal XLSX with formulas; cached: dict cell->value or None."""
    import zipfile
    cached = cached or {}
    cells = []
    for ref, formula in [("B1", "A1+A2"), ("B2", "A1*A2"), ("B3", "NOSUCHFUNC(1)"), ("B4", "1/0")]:
        v = "<v>%s</v>" % cached[ref] if ref in cached else "<v></v>"
        cells.append('<c r="%s"><f>%s</f>%s</c>' % (ref, formula, v))
    cells.append('<c r="A1"><v>10</v></c><c r="A2"><v>32</v></c>')
    sheet = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        "<sheetData>" + "".join(cells) + "</sheetData></worksheet>"
    )
    wb = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    ct = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )
    wbrels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("xl/workbook.xml", wb)
        z.writestr("xl/_rels/workbook.xml.rels", wbrels)
        z.writestr("xl/worksheets/sheet1.xml", sheet)


@unittest.skipUnless(shutil.which("pdftoppm"), "needs poppler")
class TestRender(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.pdf = os.environ.get("DOCENGINE_TEST_PDF") or os.path.join(cls.tmp, "t.pdf")
        if not os.path.isfile(cls.pdf):
            make_pdf(cls.pdf, 3)

    def test_page_info(self):
        info = render.pdf_page_info(self.pdf)
        self.assertEqual(info["pages"], 3)
        self.assertEqual(len(info["page_sizes_pt"]), 3)

    def test_render_96dpi(self):
        out = os.path.join(self.tmp, "o96")
        res = render.render_png(self.pdf, out, [1, 2, 3], dpi=96)
        self.assertEqual([r["page"] for r in res], [1, 2, 3])
        for r in res:
            self.assertTrue(os.path.isfile(r["path"]))
            self.assertGreater(r["width_px"], 700)
            self.assertGreater(r["height_px"], 900)
            self.assertEqual(len(r["sha256"]), 64)

    def test_render_150dpi(self):
        out = os.path.join(self.tmp, "o150")
        res = render.render_png(self.pdf, out, [1], dpi=150)
        self.assertGreater(res[0]["width_px"], 1200)
        self.assertGreater(res[0]["height_px"], 1500)

    def test_render_width_px(self):
        out = os.path.join(self.tmp, "ow")
        res = render.render_png(self.pdf, out, [1], width_px=1000)
        self.assertEqual(res[0]["width_px"], 1000)

    def test_determinism(self):
        a = render.render_png(self.pdf, os.path.join(self.tmp, "d1"), [1], dpi=96)[0]
        b = render.render_png(self.pdf, os.path.join(self.tmp, "d2"), [1], dpi=96)[0]
        self.assertEqual(a["sha256"], b["sha256"])

    def test_bad_page(self):
        with self.assertRaises(EngineError):
            render.render_png(self.pdf, os.path.join(self.tmp, "x"), [99], dpi=96)


@unittest.skipUnless(os.path.isfile(X2T), "needs server image")
class TestRecalc(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()

    def test_convert_args(self):
        a = recalc.convert_args("xlsx", "full", None)
        self.assertIn("fullCalcOnLoad", a["m_sJsonParams"])
        recalc.convert_args("ods", "auto", None, sheet_scope="active")
        with self.assertRaises(EngineError):
            recalc.convert_args("xlsx", "none", None)
        with self.assertRaises(EngineError):
            recalc.convert_args("docx", "full", None)
        with self.assertRaises(EngineError):
            recalc.convert_args("xlsx", "bogus", None)

    def test_scan_errors_nocache(self):
        p = os.path.join(self.tmp, "n.xlsx")
        make_xlsx(p)
        r = recalc.scan_errors(p)
        self.assertEqual(r["formulas"], 4)
        self.assertIn("NOSUCHFUNC", r["unsupported_functions"])
        self.assertNotIn("A1", r["unsupported_functions"])

    def test_scan_errors_wrongcache(self):
        p = os.path.join(self.tmp, "w.xlsx")
        make_xlsx(p, cached={"B1": "999999", "B4": "#DIV/0!"})
        r = recalc.scan_errors(p)
        self.assertEqual(r["formulas"], 4)
        self.assertTrue(any(e["cell"] == "B4" and e["error"] == "#DIV/0!" for e in r["error_cells"]))


if __name__ == "__main__":
    unittest.main()
