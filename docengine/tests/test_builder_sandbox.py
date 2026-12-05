import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from docengine import builder, sandbox


class TestPathSafety(unittest.TestCase):
    def test_rejects_absolute_and_dotdot(self):
        with self.assertRaises(ValueError):
            builder._resolve("/etc/passwd", "/tmp/job/input")
        with self.assertRaises(ValueError):
            builder._resolve("../evil.docx", "/tmp/job/input")

    def test_accepts_bare_name(self):
        p = builder._resolve("in.docx", "/tmp/job/input")
        self.assertEqual(p, "/tmp/job/input/in.docx")


class TestSandbox(unittest.TestCase):
    def test_limits_callable(self):
        fn = sandbox.apply_limits({"RLIMIT_CPU": 5})
        self.assertTrue(callable(fn))

    def test_env_minimal(self):
        env = sandbox.clean_env({"LAST_MODIFIED_BY": "x"})
        self.assertEqual(env["HOME"], "/tmp")
        self.assertEqual(env["LAST_MODIFIED_BY"], "x")


class TestReviewSummary(unittest.TestCase):
    def test_counts(self):
        import io, zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("word/document.xml",
                       '<w:ins w:author="A"/><w:ins w:author="A"/><w:del w:author="B"/>')
            z.writestr("word/comments.xml", '<w:comment w:author="A"/>')
        path = "/tmp/_t.docx"
        with open(path, "wb") as f:
            f.write(buf.getvalue())
        s = builder._review_summary(path)
        self.assertEqual(s["insertions"], {"A": 2})
        self.assertEqual(s["deletions"], {"B": 1})
        self.assertEqual(s["comments"], {"A": 1})
        os.unlink(path)


if __name__ == "__main__":
    unittest.main()
