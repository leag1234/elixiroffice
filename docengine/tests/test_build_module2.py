"""Module 2 (spec 4.2): builder request handling — script/script_path,
input_dir/output_dir, expected_outputs, render, tracked-change stamping."""

import json
import os
import shutil
import tempfile
import unittest
import zipfile

from docengine import builder, limits
from docengine.errors import EngineError

WORK = os.environ.get("DOCENGINE_WORK_ROOT", "/work")

SCRIPT = """
builder.OpenFile("empty/new.docx");
var oDocument = Api.GetDocument();
var oParagraph = oDocument.GetElement(0);
oParagraph.AddText("hello from docengine");
Api.Save();
builder.SaveFile("docx", "new.docx");
builder.CloseFile();
"""

TRACKED_SCRIPT = """
builder.OpenFile("tracked.docx");
var oDocument = Api.GetDocument();
var oParagraph = oDocument.GetElement(0);
oParagraph.AddText("tracked addition by Atlas");
oDocument.AddComment("Atlas comment", "Atlas");
Api.Save();
builder.SaveFile("docx", "tracked.docx");
builder.CloseFile();
"""


def _make_docx_with_marks(path):
    """Minimal DOCX with a tracked insertion and a comment by Alice."""
    content_types = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>
</Types>"""
    rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""
    doc_rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>
</Relationships>"""
    document = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
<w:p><w:r><w:t>base text</w:t></w:r>
<w:ins w:id="900" w:author="Alice" w:date="2026-01-01T00:00:00Z"><w:r><w:t>alice insertion</w:t></w:r></w:ins>
</w:p>
</w:body>
</w:document>"""
    comments = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:comment w:id="1" w:author="Alice" w:date="2026-01-01T00:00:00Z"><w:p><w:r><w:t>alice comment</w:t></w:r></w:p></w:comment>
</w:comments>"""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/_rels/document.xml.rels", doc_rels)
        zf.writestr("word/document.xml", document)
        zf.writestr("word/comments.xml", comments)


def _req(**kw):
    base = {"script": SCRIPT, "output_dir": os.path.join(WORK, "out-build")}
    base.update(kw)
    return base


class TestBuildModule2(unittest.TestCase):
    def setUp(self):
        self.job = tempfile.mkdtemp(prefix="de-job-")
        self.out = os.path.join(WORK, "out-build")
        shutil.rmtree(self.out, ignore_errors=True)

    def tearDown(self):
        shutil.rmtree(self.job, ignore_errors=True)
        shutil.rmtree(self.out, ignore_errors=True)

    def test_inline_script_builds_docx(self):
        r = builder.run_build(_req(expected_outputs=["new.docx"]), self.job)
        self.assertEqual(r["status"], "ok")
        self.assertIn("new.docx", r["outputs"])
        self.assertTrue(os.path.isfile(os.path.join(self.out, "new.docx")))
        self.assertIn("script_log", r)
        self.assertIsNotNone(r["review"])

    def test_script_path_builds_docx(self):
        spath = os.path.join(WORK, "job-script.js")
        with open(spath, "w") as fh:
            fh.write(SCRIPT)
        try:
            r = builder.run_build(_req(script=None, script_path="job-script.js",
                                       expected_outputs=["new.docx"]), self.job)
            self.assertEqual(r["status"], "ok")
            self.assertIn("new.docx", r["outputs"])
        finally:
            os.unlink(spath)

    def test_script_path_outside_work_refused(self):
        with self.assertRaises(EngineError) as cm:
            builder.run_build(_req(script=None, script_path="/etc/passwd"), self.job)
        self.assertEqual(cm.exception.code, "bad_request")

    def test_output_dir_non_empty_refused(self):
        os.makedirs(self.out, exist_ok=True)
        with open(os.path.join(self.out, "stale.txt"), "w") as fh:
            fh.write("x")
        with self.assertRaises(EngineError) as cm:
            builder.run_build(_req(), self.job)
        self.assertEqual(cm.exception.code, "bad_request")

    def test_expected_output_missing_script_error(self):
        with self.assertRaises(EngineError) as cm:
            builder.run_build(_req(expected_outputs=["nope.docx"]), self.job)
        self.assertEqual(cm.exception.code, "script_error")
        self.assertIn("expected output not written", cm.exception.message)

    def test_tracked_marks_preserved_and_stamped(self):
        in_dir = os.path.join(WORK, "in-build")
        os.makedirs(in_dir, exist_ok=True)
        _make_docx_with_marks(os.path.join(in_dir, "tracked.docx"))
        try:
            r = builder.run_build(_req(script=TRACKED_SCRIPT, input_dir="in-build",
                                       output_dir=os.path.join(WORK, "out-tracked"),
                                       expected_outputs=["tracked.docx"],
                                       author={"name": "Atlas", "initials": "AT"},
                                       now="2026-12-04T10:00:00Z"), self.job)
            self.assertEqual(r["status"], "ok")
            out = os.path.join(WORK, "out-tracked", "tracked.docx")
            with zipfile.ZipFile(out) as zf:
                doc = zf.read("word/document.xml").decode("utf-8")
                comments = zf.read("word/comments.xml").decode("utf-8")
            self.assertIn('w:author="Atlas"', comments)
            self.assertIn("tracked addition by Atlas", doc)
            self.assertIsNotNone(r["review"])
        finally:
            shutil.rmtree(in_dir, ignore_errors=True)
            shutil.rmtree(os.path.join(WORK, "out-tracked"), ignore_errors=True)

    def test_render_pdf_and_png(self):
        r = builder.run_build(_req(expected_outputs=["new.docx"],
                                   render={"targets": ["pdf", "png"]}), self.job)
        self.assertEqual(r["status"], "ok")
        man = r["manifests"]["new.docx"]
        targets = {t["kind"] for t in man["outputs"]}
        self.assertIn("pdf", targets)
        self.assertIn("png", targets)


if __name__ == "__main__":
    unittest.main()
