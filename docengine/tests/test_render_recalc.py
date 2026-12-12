"""Tests for render and recalc. Run: python3 -m unittest discover -s docengine/tests
(or python3 -m unittest docengine.tests.test_render_recalc from docengine/)."""

import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from xml.sax.saxutils import escape

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from docengine import render, recalc
from docengine.errors import EngineError

def make_pdf(path, sizes):
    """Write blank pages with known dimensions; no document converter needed."""
    kids = " ".join(f"{i} 0 R" for i in range(3, len(sizes) + 3))
    objects = ["<< /Type /Catalog /Pages 2 0 R >>",
               f"<< /Type /Pages /Count {len(sizes)} /Kids [ {kids} ] >>"]
    objects.extend(
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Resources << >> >>"
        for w, h in sizes
    )
    content = bytearray(b"%" b"PDF-1.4\n")
    offsets = [0]
    for i, obj in enumerate(objects, 1):
        offsets.append(len(content))
        content.extend(f"{i} 0 obj\n{obj}\nendobj\n".encode())
    xref = len(content)
    content.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        content.extend(f"{offset:010d} 00000 n \n".encode())
    content.extend(
        f"trailer\n<< /Root 1 0 R /Size {len(offsets)} >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    Path(path).write_bytes(content)


def make_xlsx(path, cached=None, formulas=None):
    """Minimal XLSX with formulas; cached: dict cell->value or None."""
    import zipfile
    cached = cached or {}
    cells = []
    if formulas is None:
        formulas = [("B1", "A1+A2"), ("B2", "A1*A2"), ("B3", "NOSUCHFUNC(1)"), ("B4", "1/0")]
    for ref, formula in formulas:
        v = "<v>%s</v>" % cached[ref] if ref in cached else "<v></v>"
        cells.append('<c r="%s"><f>%s</f>%s</c>' % (ref, escape(formula), v))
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


@unittest.skipUnless(shutil.which("pdfinfo") and shutil.which("pdftoppm"), "needs poppler")
class TestRender(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.tmp = temp.name
        cls.pdf = os.environ.get("DOCENGINE_TEST_PDF") or os.path.join(cls.tmp, "t.pdf")
        if not os.path.isfile(cls.pdf):
            make_pdf(cls.pdf, [(612, 792)] * 3)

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


    def test_page_count_and_out_of_order_render_beyond_size_scan(self):
        pdf = os.path.join(self.tmp, "long.pdf")
        make_pdf(pdf, [(12, 24)] * 10000 + [(18, 24)])
        info = render.pdf_page_info(pdf)
        self.assertEqual(info["pages"], 10001)
        self.assertEqual(info["page_sizes_pt"], [[12, 24]] * 9999)
        out = os.path.join(self.tmp, "long-pages")
        pngs = render.render_png(pdf, out, [10001, 1], dpi=72)
        self.assertEqual([(p["page"], p["width_px"], p["height_px"]) for p in pngs],
                         [(10001, 18, 24), (1, 12, 24)])
        self.assertEqual(sorted(os.listdir(os.path.join(out, "pages"))),
                         ["page-0001.png", "page-10001.png"])


class TestPdfInfoParsing(unittest.TestCase):
    def test_dimensions_do_not_slide_over_missing_page(self):
        out = mock.Mock(returncode=0, stdout=(
            "Pages: 4\nPage 3 size: 300 x 400 pts\nPage 1 size: 100 x 200 pts\n"
        ))
        with tempfile.NamedTemporaryFile() as pdf, \
                mock.patch.object(render, "_pdfinfo", return_value="pdfinfo"), \
                mock.patch.object(render.subprocess, "run", return_value=out):
            self.assertEqual(render.pdf_page_info(pdf.name),
                             {"pages": 4, "page_sizes_pt": [[100, 200]]})


class TestRecalc(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.tmp = temp.name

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

    def test_scan_ignores_quoted_strings_and_sheet_names(self):
        p = os.path.join(self.tmp, "quoted.xlsx")
        make_xlsx(p, formulas=[
            ("B1", '"Appointment ("'),
            ("B2", '"Text ""LiteralFunc("" here" & _xlfn.NESTEDFUNC(1)'),
            ("B3", "SUM('Planner''s Forecast ('!A1, REALFUNC(INNERFUNC(2)))"),
        ])
        r = recalc.scan_errors(p)
        self.assertEqual(r["formulas"], 3)
        self.assertEqual(r["unsupported_functions"], ["INNERFUNC", "NESTEDFUNC", "REALFUNC"])


if __name__ == "__main__":
    unittest.main()
