# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise formula diagnostics with a synthetic XLSX package."""

import os
from pathlib import Path
import sys
import tempfile
import unittest
from xml.sax.saxutils import escape
import zipfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from docengine import recalc


def write_workbook(path, formulas):
    ct_ns = "http://schemas.openxmlformats.org/package/2006/content-types"
    pkg_rel_ns = "http://schemas.openxmlformats.org/package/2006/relationships"
    doc_rel_ns = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    sheet_ns = recalc.NS_MAIN[1:-1]
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as workbook:
        workbook.writestr("[Content_Types].xml",
            f'<Types xmlns="{ct_ns}">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            + "".join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                      for i in (1, 2)) + "</Types>")
        workbook.writestr("_rels/.rels",
            f'<Relationships xmlns="{pkg_rel_ns}">'
            f'<Relationship Id="rId1" Type="{doc_rel_ns}/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>')
        workbook.writestr("xl/workbook.xml",
            f'<workbook xmlns="{sheet_ns}" xmlns:r="{doc_rel_ns}"><sheets>'
            '<sheet name="Calculation" sheetId="1" r:id="rId1"/>'
            '<sheet name="O&apos;Brien (Team)" sheetId="2" r:id="rId2"/>'
            '</sheets></workbook>')
        workbook.writestr("xl/_rels/workbook.xml.rels",
            f'<Relationships xmlns="{pkg_rel_ns}">'
            + "".join(f'<Relationship Id="rId{i}" Type="{doc_rel_ns}/worksheet" Target="worksheets/sheet{i}.xml"/>'
                      for i in (1, 2)) + "</Relationships>")
        rows = "".join(f'<row r="{i}"><c r="A{i}"><f>{escape(formula)}</f></c></row>'
                       for i, formula in enumerate(formulas, 1))
        workbook.writestr("xl/worksheets/sheet1.xml",
            f'<worksheet xmlns="{sheet_ns}"><sheetData>{rows}</sheetData></worksheet>')
        workbook.writestr("xl/worksheets/sheet2.xml",
            f'<worksheet xmlns="{sheet_ns}"><sheetData><row r="1"><c r="A1"><v>5</v></c>'
            '</row></sheetData></worksheet>')


class TestRecalcFormulaDiagnostics(unittest.TestCase):
    def test_only_real_function_calls_are_reported(self):
        with tempfile.TemporaryDirectory() as folder:
            xlsx = Path(folder) / "quoted-formulas.xlsx"
            write_workbook(xlsx, [
                'IF(FALSE,"ignore ""NOSUCHTEXT("" and ANOTHERTEXT(",SUM(1,2))',
                "'O''Brien (Team)'!A1+1",
                "_xlfn.GENUINELYMISSING(2)",
            ])
            result = recalc.scan_errors(xlsx)
            self.assertEqual(result["formulas"], 3)
            self.assertEqual(result["unsupported_functions"], ["GENUINELYMISSING"])
