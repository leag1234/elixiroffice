"""Tests for docengine core: run inside the built image with python3 -m unittest."""

import json
import os
import sys
import unittest
import urllib.request
import urllib.error

sys.path.insert(0, "/opt/docengine")
from docengine import convert  # noqa: E402
from docengine.errors import EngineError  # noqa: E402

IN = "/work/in"
OUT = "/work/out"
os.environ.setdefault("DOCENGINE_WORK_ROOT", "/work")


def _clean_out():
    import shutil
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        p = os.path.join(OUT, f)
        shutil.rmtree(p) if os.path.isdir(p) else os.unlink(p)


class TestConvert(unittest.TestCase):
    def setUp(self):
        _clean_out()

    def test_docx_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.docx"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertTrue(os.path.isfile(os.path.join(OUT, "sample.pdf")))
        self.assertGreater(man["outputs"][0]["bytes"], 0)
        self.assertEqual(man["input"]["format"], "docx")
        self.assertEqual(man["outputs"][0]["kind"], "pdf")
        self.assertTrue(os.path.isfile(os.path.join(OUT, "manifest.json")))

    def test_xlsx_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.xlsx"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertGreater(man["outputs"][0]["bytes"], 0)
        self.assertEqual(man["recalc"]["mode"], "full")

    def test_pptx_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.pptx"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertGreater(man["outputs"][0]["bytes"], 0)

    def test_png_target(self):
        man = convert.convert(os.path.join(IN, "sample.docx"), OUT,
                              {"targets": ["pdf", "png"], "dpi": 96, "timeout_s": 60})
        kinds = [o["kind"] for o in man["outputs"]]
        self.assertIn("png", kinds)
        self.assertIsNotNone(man["document"]["pages"])
        self.assertEqual(man["document"]["pages"], len([o for o in man["outputs"] if o["kind"] == "png"]))

    def test_path_outside_work(self):
        with self.assertRaises(EngineError) as cm:
            convert.convert("/etc/hostname", OUT, {"targets": ["pdf"]})
        self.assertEqual(cm.exception.code, "bad_request")
        self.assertEqual(cm.exception.http, 400)

    @unittest.skipUnless(os.path.isfile(os.path.join(IN, "sample.doc")), "legacy sample not staged")
    def test_legacy_doc_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.doc"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertGreater(man["outputs"][0]["bytes"], 0)
        self.assertEqual(man["input"]["format"], "doc")

    @unittest.skipUnless(os.path.isfile(os.path.join(IN, "sample.xls")), "legacy sample not staged")
    def test_legacy_xls_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.xls"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertGreater(man["outputs"][0]["bytes"], 0)
        self.assertEqual(man["input"]["format"], "xls")

    @unittest.skipUnless(os.path.isfile(os.path.join(IN, "sample.ppt")), "legacy sample not staged")
    def test_legacy_ppt_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.ppt"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertGreater(man["outputs"][0]["bytes"], 0)
        self.assertEqual(man["input"]["format"], "ppt")

    def test_unknown_format(self):
        bad = os.path.join(OUT, "fake.docx")
        with open(bad, "w") as fh:
            fh.write("not a document")
        out2 = os.path.join(OUT, "sub")
        os.makedirs(out2, exist_ok=True)
        with self.assertRaises(EngineError) as cm:
            convert.convert(bad, out2, {"targets": ["pdf"]})
        self.assertEqual(cm.exception.code, "unsupported_format")

    def test_output_dir_not_empty(self):
        out3 = os.path.join(OUT, "full")
        os.makedirs(out3, exist_ok=True)
        with open(os.path.join(out3, "x"), "w") as fh:
            fh.write("x")
        with self.assertRaises(EngineError) as cm:
            convert.convert(os.path.join(IN, "sample.docx"), out3, {"targets": ["pdf"]})
        self.assertEqual(cm.exception.code, "bad_request")

    def test_recalc_none_rejected(self):
        with self.assertRaises(EngineError) as cm:
            convert.convert(os.path.join(IN, "sample.xlsx"), OUT,
                            {"targets": ["pdf"], "recalc": "none"})
        self.assertEqual(cm.exception.code, "bad_request")

    def test_dpi_and_width_exclusive(self):
        with self.assertRaises(EngineError) as cm:
            convert.convert(os.path.join(IN, "sample.docx"), OUT,
                            {"targets": ["png"], "dpi": 96, "width_px": 800})
        self.assertEqual(cm.exception.code, "bad_request")


class TestServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from docengine import server
        import threading, time
        threading.Thread(target=server.serve, kwargs={"host": "127.0.0.1", "port": 18099}, daemon=True).start()
        time.sleep(1)

    def test_healthz(self):
        r = json.load(urllib.request.urlopen("http://127.0.0.1:18099/healthz"))
        self.assertEqual(r["status"], "ok")

    def test_info(self):
        r = json.load(urllib.request.urlopen("http://127.0.0.1:18099/v1/info"))
        self.assertEqual(r["name"], "docengine")

    def test_convert_path_mode(self):
        _clean_out()
        req = urllib.request.Request(
            "http://127.0.0.1:18099/v1/convert",
            data=json.dumps({"input": os.path.join(IN, "sample.docx"),
                             "output_dir": OUT, "targets": ["pdf"]}).encode(),
            headers={"Content-Type": "application/json"})
        r = json.load(urllib.request.urlopen(req))
        self.assertGreater(r["outputs"][0]["bytes"], 0)

    def test_convert_upload_mode(self):
        import tempfile, shutil
        tmp = tempfile.mkdtemp()
        try:
            with open(os.path.join(IN, "sample.xlsx"), "rb") as fh:
                data = fh.read()
            req = urllib.request.Request("http://127.0.0.1:18099/v1/convert", data=data,
                                         headers={"Content-Type": "application/octet-stream"})
            r = json.load(urllib.request.urlopen(req))
            self.assertEqual(r["input"]["format"], "xlsx")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_build_missing_script(self):
        req = urllib.request.Request("http://127.0.0.1:18099/v1/build", data=b"{}",
                                     headers={"Content-Type": "application/json"})
        try:
            urllib.request.urlopen(req)
            self.fail("expected 400")
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 400)
            body = json.loads(e.read())
            self.assertEqual(body["error"]["code"], "bad_request")


if __name__ == "__main__":
    unittest.main()
