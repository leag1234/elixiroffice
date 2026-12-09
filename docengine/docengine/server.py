"""HTTP API: ThreadingHTTPServer on 0.0.0.0:8080 (spec section 3)."""

import base64
import json
import os
import shutil
import tempfile
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import __version__, limits
from .errors import EngineError

TOKEN = os.environ.get("DOCENGINE_TOKEN", "")
MAX_BODY = limits.env_limits()["max_input_bytes"]



def _revisions():
    """Source revisions baked in at build time (build arg REVISIONS, JSON file)."""
    try:
        with open(os.environ.get("DOCENGINE_REVISIONS_FILE", "/opt/docengine/revisions.json")) as fh:
            value = json.load(fh)
    except (OSError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}

def _content_type(name):
    return {
        ".pdf": "application/pdf",
        ".png": "image/png",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    }.get(os.path.splitext(name)[1].lower(), "application/octet-stream")


class Handler(BaseHTTPRequestHandler):
    server_version = "docengine/" + __version__

    def log_message(self, fmt, *args):
        pass

    def _send(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, err):
        self._send(err.http, {"error": err.to_dict()})

    def _auth_ok(self):
        if not TOKEN:
            return True
        return self.headers.get("Authorization") == "Bearer " + TOKEN

    def do_GET(self):
        if not self._auth_ok():
            return self._send(401, {"error": {"code": "unauthorized", "message": "missing or wrong bearer token", "retryable": False}})
        if self.path == "/healthz":
            return self._send(200, {"status": "ok"})
        if self.path == "/v1/info":
            return self._send(200, {
                "name": "docengine",
                "version": __version__,
                "source_url": os.environ.get("DOCENGINE_SOURCE_URL", ""),
                "revisions": _revisions(),
                "limits": limits.env_limits(),
                "modules": {"convert": True, "build": _module_available("builder"),
                            "render": _module_available("render"), "recalc": _module_available("recalc")},
            })
        return self._send(404, {"error": {"code": "bad_request", "message": "not found"}})

    def do_POST(self):
        if not self._auth_ok():
            return self._send(401, {"error": {"code": "unauthorized", "message": "missing or wrong bearer token", "retryable": False}})
        path = urllib.parse.urlsplit(self.path).path
        try:
            if path == "/v1/convert":
                return self._convert()
            if path == "/v1/build":
                return self._build()
            return self._send(404, {"error": {"code": "bad_request", "message": "not found"}})
        except EngineError as err:
            return self._error(err)
        except Exception as err:  # noqa: BLE001
            return self._send(500, {"error": {"code": "internal_error", "message": str(err)}})

    def _convert(self):
        from . import convert as conv
        length = int(self.headers.get("Content-Length") or 0)
        ctype = self.headers.get("Content-Type", "")
        query_options = {
            key: values[-1]
            for key, values in urllib.parse.parse_qs(
                urllib.parse.urlsplit(self.path).query, keep_blank_values=True
            ).items()
        }
        if "application/json" in ctype:
            body = self.rfile.read(length) if length else b"{}"
            req = json.loads(body or b"{}")
            body_options = {key: value for key, value in req.items()
                            if key not in ("input", "output_dir", "options", "data")}
            options = {**query_options, **body_options, **req.get("options", {})}
            if "targets" in req.get("options", {}):
                options["targets"] = req["options"]["targets"]
            if "input" in req:
                out_dir = limits.resolve_under_work(req.get("output_dir", "/work/out"))
                man = conv.convert(req["input"], out_dir, options)
                return self._send(200, man)
            data = req.get("data")
            if not data:
                raise EngineError("bad_request", "JSON body needs path or data", http=400)
            raw = data.encode("latin-1") if isinstance(data, str) else bytes(data)
        elif "application/octet-stream" in ctype or length:
            raw = self.rfile.read(length)
            if len(raw) > MAX_BODY:
                raise EngineError("file_too_large", "body too large")
        else:
            raise EngineError("bad_request", "unsupported content type", http=400)
        if len(raw) > MAX_BODY:
            raise EngineError("file_too_large", "upload too large")
        tmp_in = tempfile.NamedTemporaryFile(dir=os.environ.get("DOCENGINE_TMP", "/tmp"), prefix="de-in-", delete=False)
        tmp_in.write(raw)
        tmp_in.close()
        out_dir = tempfile.mkdtemp(prefix="de-out-", dir=os.environ.get("DOCENGINE_TMP", "/tmp"))
        try:
            man = conv.convert(tmp_in.name, out_dir, query_options, trusted_input=True, trusted_output=True)
            return self._send_convert_upload(man, out_dir)
        finally:
            os.unlink(tmp_in.name)
            shutil.rmtree(out_dir, ignore_errors=True)

    def _build(self):
        try:
            from . import builder
        except ImportError:
            raise EngineError("script_error", "builder module not available")
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            raise EngineError("file_too_large", "body too large")
        ctype = self.headers.get("Content-Type", "")
        body = self.rfile.read(length) if length else b""
        if "multipart/form-data" in ctype:
            req = self._build_multipart(body, ctype)
        else:
            req = json.loads(body or b"{}")
        job_dir = tempfile.mkdtemp(prefix="de-build-", dir=os.environ.get("DOCENGINE_TMP", "/tmp"))
        result = builder.run_build(req, job_dir)
        if "multipart/form-data" in ctype:
            return self._send_zip(result, result.get("_output_dir"))
        return self._send(200, result)

    def _build_multipart(self, body, ctype):
        """Upload mode: fields script, options, input files -> request dict."""
        import re as _re
        m = _re.search(r'boundary="?([^";]+)"?', ctype)
        if not m:
            raise EngineError("bad_request", "multipart boundary missing", http=400)
        boundary = ("--" + m.group(1)).encode()
        fields = {}
        files = {}
        for part in body.split(boundary):
            part = part.strip(b"\r\n")
            if not part or part == b"--":
                continue
            if b"\r\n\r\n" not in part:
                continue
            head, _, content = part.partition(b"\r\n\r\n")
            head = head.decode("utf-8", "replace")
            name_m = _re.search(r'name="([^"]+)"', head)
            if not name_m:
                continue
            name = name_m.group(1)
            file_m = _re.search(r'filename="([^"]*)"', head)
            if file_m:
                files[name] = (file_m.group(1) or name, content)
            else:
                fields[name] = content.decode("utf-8", "replace")
        if "script" not in fields:
            raise EngineError("bad_request", "multipart upload needs a script field", http=400)
        req = {"script": fields["script"]}
        if "options" in fields:
            try:
                opts = json.loads(fields["options"])
            except ValueError:
                raise EngineError("bad_request", "options field is not valid JSON", http=400)
            if isinstance(opts, dict):
                req.update(opts)
        if files:
            in_dir = tempfile.mkdtemp(prefix="de-in-", dir=os.environ.get("DOCENGINE_TMP", "/tmp"))
            for fname, content in files.values():
                safe = os.path.basename(fname)
                with open(os.path.join(in_dir, safe), "wb") as fh:
                    fh.write(content)
            req["input_dir"] = in_dir
        return req

    def _send_convert_upload(self, manifest, out_dir):
        """Upload mode response: one file, or a zip with manifest and outputs."""
        outputs = manifest.get("outputs", [])
        if len(outputs) == 1:
            output = outputs[0]
            with open(os.path.join(out_dir, output["path"]), "rb") as fh:
                data = fh.read()
            self.send_response(200)
            self.send_header("Content-Type", _content_type(output["path"]))
            self.send_header("Content-Length", str(len(data)))
            compact_manifest = json.dumps(manifest, separators=(",", ":"))
            encoded_manifest = base64.b64encode(compact_manifest.encode("utf-8")).decode("ascii")
            self.send_header("X-Docengine-Manifest", encoded_manifest)
            self.end_headers()
            self.wfile.write(data)
            return
        return self._send_zip(manifest, out_dir)

    def _send_zip(self, result, out_dir=None):
        """Upload mode response: application/zip with manifest.json and outputs."""
        import io
        import zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("manifest.json", json.dumps(result, indent=2))
            if out_dir and os.path.isdir(out_dir):
                for output in result.get("outputs", []):
                    name = (output.get("path") or output.get("name")) if isinstance(output, dict) else output
                    if not name:
                        continue
                    path = os.path.join(out_dir, name)
                    if os.path.isfile(path):
                        zf.write(path, name)
                    else:
                        path = os.path.join(out_dir, os.path.basename(name))
                        if os.path.isfile(path):
                            zf.write(path, name)
        data = buf.getvalue()
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def _module_available(name):
    try:
        __import__("docengine." + name)
        return True
    except ImportError:
        return False


def serve(host="0.0.0.0", port=8080):
    httpd = ThreadingHTTPServer((host, port), Handler)
    httpd.serve_forever()


if __name__ == "__main__":
    serve()
