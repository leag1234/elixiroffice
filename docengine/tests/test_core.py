"""Tests for docengine core: run inside the built image with python3 -m unittest."""

import json
import os
import sys
from types import SimpleNamespace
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
        if self._testMethodName not in {
            "test_peak_rss_is_per_job", "test_run_x2t_returns_child_usage",
            "test_run_x2t_timeout_kills_process_group",
            "test_run_x2t_large_output_does_not_block",
        }:
            _clean_out()

    def test_docx_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.docx"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertTrue(os.path.isfile(os.path.join(OUT, "sample.pdf")))
        self.assertGreater(man["outputs"][0]["bytes"], 0)
        self.assertEqual(man["input"]["format"], "docx")
        self.assertEqual(man["outputs"][0]["kind"], "pdf")
        self.assertIsInstance(man["peak_rss_mb"], float)
        self.assertGreater(man["peak_rss_mb"], 0)
        self.assertTrue(os.path.isfile(os.path.join(OUT, "manifest.json")))

    def test_peak_rss_is_per_job(self):
        import tempfile
        import zipfile
        from types import SimpleNamespace
        from unittest import mock

        def fake_run(input_path, output_path, *args, **kwargs):
            with open(output_path, "wb") as fh:
                fh.write(b"%PDF-1.4\n%%EOF\n")
            return 0, SimpleNamespace(ru_maxrss=next(usage))

        usage = iter([200 * 1024, 2 * 1024])
        with tempfile.TemporaryDirectory() as work, tempfile.TemporaryDirectory() as first_out, tempfile.TemporaryDirectory() as second_out, \
                mock.patch.object(convert.limits, "resolve_under_work", side_effect=lambda path: path), \
                mock.patch.object(convert, "_run_x2t", side_effect=fake_run):
            input_path = os.path.join(work, "input.docx")
            with zipfile.ZipFile(input_path, "w") as archive:
                archive.writestr("[Content_Types].xml", "<Types/>")
                archive.writestr("word/document.xml", "<w:document/>")
            from docengine import render
            with mock.patch.object(render, "pdf_page_info", return_value={"pages": 0, "width_px": 0, "height_px": 0, "page_sizes_pt": []}):
                first = convert.convert(input_path, first_out,
                                        {"targets": ["pdf"], "timeout_s": 60})
                second = convert.convert(input_path, second_out,
                                         {"targets": ["pdf"], "timeout_s": 60})
        self.assertAlmostEqual(first["peak_rss_mb"], 200.0)
        self.assertAlmostEqual(second["peak_rss_mb"], 2.0)

    def _run_x2t_script(self, body, timeout_s=1):
        import subprocess
        import tempfile
        import textwrap
        from unittest import mock

        work_root = os.environ.get("DOCENGINE_TEST_WORK", "/tmp/docengine-tests")
        os.makedirs(work_root, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=work_root) as work:
            source = os.path.join(work, "input.docx")
            output = os.path.join(work, "output.pdf")
            script = os.path.join(work, "x2t.sh")
            with open(source, "wb") as fh:
                fh.write(b"test")
            with open(output, "wb") as fh:
                fh.write(b"test")
            with open(script, "w", encoding="utf-8") as fh:
                fh.write("#!/bin/sh\n" + textwrap.dedent(body))
            os.chmod(script, 0o755)
            real_popen = subprocess.Popen
            with mock.patch.object(convert, "X2T", "/bin/sh"), \
                    mock.patch.object(convert, "_task_xml", return_value=script), \
                    mock.patch.object(convert.subprocess, "Popen") as popen:
                popen.side_effect = lambda args, **kwargs: real_popen(
                    [args[0], script], **kwargs)
                return convert._run_x2t(source, output, 65, 513, timeout_s, 0,
                                       return_usage=True)

    def test_run_x2t_returns_child_usage(self):
        import tempfile
        from unittest import mock

        with tempfile.TemporaryDirectory() as work:
            source = os.path.join(work, "input.docx")
            output = os.path.join(work, "output.pdf")
            with open(source, "wb") as fh:
                fh.write(b"test")
            with open(output, "wb") as fh:
                fh.write(b"test")
            with mock.patch.object(convert, "X2T", "/bin/true"), \
                    mock.patch.object(convert.subprocess, "Popen") as popen:
                popen.return_value.pid = 123
                with mock.patch.object(convert.os, "wait4",
                                        return_value=(123, 0, SimpleNamespace(ru_maxrss=4096))) as wait4:
                    rc, usage = convert._run_x2t(source, output, 65, 513, 30, 0, return_usage=True)
        self.assertEqual(rc, 0)
        self.assertEqual(usage.ru_maxrss, 4096)
        wait4.assert_called_once_with(123, os.WNOHANG)

    def test_run_x2t_timeout_kills_process_group(self):
        import time
        from docengine.errors import EngineError

        started = time.monotonic()
        with self.assertRaises(EngineError) as cm:
            self._run_x2t_script("sleep 30\n", timeout_s=1)
        elapsed = time.monotonic() - started
        self.assertEqual(cm.exception.code, "conversion_timeout")
        self.assertLess(elapsed, 3)

    def test_run_x2t_large_output_does_not_block(self):
        import time

        started = time.monotonic()
        rc, usage = self._run_x2t_script(
            "i=0\nwhile [ $i -lt 2048 ]; do\n  dd if=/dev/zero bs=1024 count=1 2>/dev/null\n  i=$((i+1))\ndone\n",
            timeout_s=10,
        )
        self.assertEqual(rc, 0)
        self.assertGreater(usage.ru_maxrss, 0)
        self.assertLess(time.monotonic() - started, 10)

    def test_xlsx_to_pdf(self):
        man = convert.convert(os.path.join(IN, "sample.xlsx"), OUT, {"targets": ["pdf"], "timeout_s": 60})
        self.assertGreater(man["outputs"][0]["bytes"], 0)
        self.assertEqual(man["recalc"]["mode"], "full")

    def test_peak_rss_is_reported_for_non_pdf_target(self):
        man = convert.convert(os.path.join(IN, "sample.docx"), OUT,
                              {"targets": ["pdf", "docx"], "timeout_s": 60})
        self.assertIsInstance(man["peak_rss_mb"], float)
        self.assertGreater(man["peak_rss_mb"], 0)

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

    def test_convert_upload_single_output(self):
        import base64
        with open(os.path.join(IN, "sample.xlsx"), "rb") as fh:
            data = fh.read()
        req = urllib.request.Request(
            "http://127.0.0.1:18099/v1/convert?targets=pdf", data=data,
            headers={"Content-Type": "application/octet-stream"})
        with urllib.request.urlopen(req) as response:
            body = response.read()
            manifest = json.loads(base64.b64decode(response.headers["X-Docengine-Manifest"]))
        self.assertEqual(response.status, 200)
        self.assertEqual(response.headers["Content-Type"], "application/pdf")
        self.assertEqual(manifest["input"]["format"], "xlsx")
        self.assertEqual(manifest["outputs"][0]["kind"], "pdf")
        self.assertEqual(manifest["outputs"][0]["bytes"], len(body))
        self.assertTrue(body.startswith(b"%PDF"))

    def test_convert_upload_multiple_outputs(self):
        import io
        import zipfile
        with open(os.path.join(IN, "sample.docx"), "rb") as fh:
            data = fh.read()
        req = urllib.request.Request(
            "http://127.0.0.1:18099/v1/convert?targets=pdf,png&dpi=96", data=data,
            headers={"Content-Type": "application/octet-stream"})
        with urllib.request.urlopen(req) as response:
            self.assertEqual(response.headers["Content-Type"], "application/zip")
            with zipfile.ZipFile(io.BytesIO(response.read())) as archive:
                names = archive.namelist()
                manifest = json.loads(archive.read("manifest.json"))
        self.assertIn("manifest.json", names)
        self.assertGreaterEqual(len([name for name in names if name.endswith(".png")]), 1)
        self.assertEqual(manifest["input"]["format"], "docx")

    def test_convert_query_parameters(self):
        _clean_out()
        req = urllib.request.Request(
            "http://127.0.0.1:18099/v1/convert?targets=pdf",
            data=json.dumps({"input": os.path.join(IN, "sample.docx"),
                             "output_dir": OUT}).encode(),
            headers={"Content-Type": "application/json"})
        manifest = json.load(urllib.request.urlopen(req))
        self.assertEqual([output["kind"] for output in manifest["outputs"]], ["pdf"])

    def test_convert_json_body_wins_over_query(self):
        _clean_out()
        req = urllib.request.Request(
            "http://127.0.0.1:18099/v1/convert?targets=pdf,png&timeout_s=30",
            data=json.dumps({"options": {"targets": "png"},
                             "input": os.path.join(IN, "sample.docx"),
                             "output_dir": OUT}).encode(),
            headers={"Content-Type": "application/json"})
        manifest = json.load(urllib.request.urlopen(req))
        self.assertEqual([output["kind"] for output in manifest["outputs"]], ["png"])

    def test_convert_unknown_query_parameter(self):
        _clean_out()
        req = urllib.request.Request(
            "http://127.0.0.1:18099/v1/convert?targets=pdf&unknown=1",
            data=json.dumps({"input": os.path.join(IN, "sample.docx"),
                             "output_dir": OUT}).encode(),
            headers={"Content-Type": "application/json"})
        with self.assertRaisesRegex(urllib.error.HTTPError, "HTTP Error 400: Bad Request"):
            urllib.request.urlopen(req)

    def test_build_multipart_returns_zip(self):
        import io
        import zipfile
        output_dir = os.path.join(OUT, 'build-upload')
        os.makedirs(output_dir, exist_ok=True)
        boundary = 'de098-boundary'
        script = (
            'builder.OpenFile("empty/new.docx");\n'
            'var oDocument = Api.GetDocument();\n'
            'var oParagraph = oDocument.GetElement(0);\n'
            'oParagraph.AddText("multipart build");\n'
            'Api.Save();\n'
            'builder.SaveFile("docx", "new.docx");\n'
            'builder.CloseFile();\n'
        )
        options = json.dumps({"output_dir": output_dir})
        crlf = bytes((13, 10))
        body = b'--' + boundary.encode() + crlf
        body += b'Content-Disposition: form-data; name="script"' + crlf + crlf
        body += script.encode() + crlf + b'--' + boundary.encode() + crlf
        body += b'Content-Disposition: form-data; name="options"' + crlf + crlf
        body += options.encode() + crlf + b'--' + boundary.encode() + b'--' + crlf
        req = urllib.request.Request(
            'http://127.0.0.1:18099/v1/build', data=body,
            headers={'Content-Type': 'multipart/form-data; boundary=' + boundary})
        with urllib.request.urlopen(req) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers['Content-Type'], 'application/zip')
            with zipfile.ZipFile(io.BytesIO(response.read())) as archive:
                names = archive.namelist()
                result = json.loads(archive.read('manifest.json'))
        self.assertIn('manifest.json', names)
        self.assertIn('new.docx', names)
        self.assertEqual(result['status'], 'ok')
        self.assertIn('new.docx', result['outputs'])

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
