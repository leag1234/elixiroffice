"""Spreadsheet recalculation (spec 3.2, open question 2).

Measured behaviour (server image v0.9.6, x2t):
- x2t XLSX->PDF recalculates formulas on load (fullCalcOnLoad semantics):
  formulas without cached values print computed values (42, 320),
  wrong cached values are ignored (999999 never printed).
- x2t XLSX->XLSX does NOT write recalculated cached values (cells keep <v></v>).
So recalculation for display is inherent; convert_args only needs to make
the intent explicit and reject impossible modes.
"""

import os
import re
import zipfile
import xml.etree.ElementTree as ET

from .errors import EngineError

MODES = ("full", "none", "auto")

NS_MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

# Match literals and quoted sheet names as whole tokens before looking for
# function calls. Excel escapes a quote by doubling it within either token.
_FORMULA_TOKENS = re.compile(
    r'"(?:[^"]|"")*"'
    r"|'(?:[^']|'')*'"
    r"|(?<![A-Za-z0-9_.])(?:_xlfn\.)?([A-Za-z][A-Za-z0-9.]*)\s*\(",
    re.I | re.ASCII,
)

ERROR_VALUES = {
    "#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A",
    "#GETTING_DATA", "#SPILL!", "#CALC!", "#FIELD!", "#UNKNOWN!",
}


def convert_args(input_format, mode, now, sheet_scope="all"):
    """Extra x2t task-XML settings for the given recalculation mode."""
    fmt = (input_format or "").lower().lstrip(".")
    if mode not in MODES:
        raise EngineError("bad_request", "unknown recalc mode: %r" % mode)
    if fmt not in ("xlsx", "xls", "ods", "csv"):
        raise EngineError(
            "bad_request",
            "recalc mode %r impossible for format %r (not a spreadsheet)" % (mode, input_format),
        )
    if mode == "none":
        # x2t always recalculates on load (measured); "none" is impossible
        # without changing engine behaviour, so reject it explicitly.
        raise EngineError(
            "bad_request",
            "recalc mode 'none' is not supported: x2t always recalculates formulas on load",
        )
    # full and auto behave identically for x2t (it always fully recalculates)
    ignore_print_area = "true" if sheet_scope == "all" else "false"
    return {
        "m_sJsonParams": '{"spreadsheetLayout":{"ignorePrintArea":%s},"calc":{"fullCalcOnLoad":true}}'
                         % ignore_print_area,
        "m_nDoctRendererMode": 0,
    }


def _known_functions():
    path = os.path.join(os.path.dirname(__file__), "known_functions.txt")
    try:
        with open(path, encoding="utf-8") as fh:
            return {line.strip().upper() for line in fh if line.strip()}
    except OSError:
        return set()


def scan_errors(xlsx_path):
    """Read an XLSX with zipfile + ElementTree.

    Returns {"formulas": int, "error_cells": [...], "unsupported_functions": [...]}.
    """
    if not os.path.isfile(xlsx_path):
        raise EngineError("bad_request", "xlsx not found: %s" % xlsx_path)
    known = _known_functions()
    formulas = 0
    error_cells = []
    unsupported = set()
    try:
        zf = zipfile.ZipFile(xlsx_path)
    except zipfile.BadZipFile:
        raise EngineError("corrupt_input", "not an xlsx file", x2t_code=-3)
    with zf:
        sheets = [n for n in zf.namelist()
                  if re.match(r"xl/worksheets/sheet\d+\.xml$", n)]
        for name in sheets:
            root = ET.fromstring(zf.read(name))
            for c in root.iter(NS_MAIN + "c"):
                f = c.find(NS_MAIN + "f")
                if f is None or not (f.text or "").strip():
                    continue
                formulas += 1
                ref = c.get("r", "?")
                v = c.find(NS_MAIN + "v")
                val = (v.text or "") if v is not None else ""
                if val in ERROR_VALUES:
                    error_cells.append({"cell": ref, "sheet": name, "error": val})
                for m in _FORMULA_TOKENS.finditer(f.text or ""):
                    if m.group(1) is None:
                        continue
                    fname = m.group(1).upper()
                    if fname not in known:
                        unsupported.add(fname)
    return {
        "formulas": formulas,
        "error_cells": error_cells,
        "unsupported_functions": sorted(unsupported),
    }
