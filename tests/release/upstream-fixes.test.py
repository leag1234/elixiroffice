#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
import contextlib
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest


MODULE = importlib.util.spec_from_file_location("upstream_fixes", Path(__file__).resolve().parents[2] / "tools/image/upstream_fixes.py")
fixes = importlib.util.module_from_spec(MODULE)
MODULE.loader.exec_module(fixes)


class UpstreamFixesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.ds = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def write_all(self, skip=None):
        for module, name, marker, _ in fixes.REQUIRED:
            path = self.ds / module / name
            path.parent.mkdir(parents=True, exist_ok=True)
            text = "// before\n" if marker == skip else "// uses %s here\n" % marker
            with path.open("a", encoding="utf-8") as stream:
                stream.write(text)

    def run_main(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
            status = fixes.main([str(self.ds)])
        return status, err.getvalue()

    def test_passes_with_every_fix(self):
        self.write_all()
        self.assertEqual(fixes.missing_fixes(self.ds), [])
        self.assertEqual(self.run_main()[0], 0)

    def test_refuses_a_checkout_without_the_docbuilder_fix(self):
        self.write_all(skip="RemoveUnsafeX2tParams")
        status, err = self.run_main()
        self.assertEqual(status, 1)
        self.assertIn("CVE-2026-110385", err)
        self.assertIn("docbuilder_p.h", err)

    def test_refuses_missing_files(self):
        status, err = self.run_main()
        self.assertEqual(status, 1)
        self.assertEqual(err.count("\n  "), len(fixes.REQUIRED))

    def test_usage(self):
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(fixes.main([]), 2)


if __name__ == "__main__":
    unittest.main()
