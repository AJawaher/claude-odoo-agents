"""Minimal Odoo JSON-RPC client (session based, same endpoints as the web UI).

Credentials come ONLY from environment variables:
    ODOO_URL, ODOO_DB, ODOO_USER, ODOO_PASSWORD
"""
import json
import os
import sys
import urllib.request
import http.cookiejar


class Odoo:
    def __init__(self):
        missing = [k for k in ("ODOO_URL", "ODOO_DB", "ODOO_USER", "ODOO_PASSWORD") if not os.environ.get(k)]
        if missing:
            sys.exit("Missing environment variables: " + ", ".join(missing))
        self.url = os.environ["ODOO_URL"].rstrip("/")
        self.db = os.environ["ODOO_DB"]
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        res = self._post("/web/session/authenticate", {
            "db": self.db, "login": os.environ["ODOO_USER"], "password": os.environ["ODOO_PASSWORD"]})
        self.uid = res["uid"]
        self.user_context = res.get("user_context", {})

    def _post(self, path, params):
        body = json.dumps({"jsonrpc": "2.0", "method": "call", "params": params}).encode()
        req = urllib.request.Request(self.url + path, data=body, headers={"Content-Type": "application/json"})
        with self.opener.open(req, timeout=600) as r:
            out = json.loads(r.read().decode())
        if out.get("error"):
            err = out["error"]
            msg = (err.get("data") or {}).get("message") or json.dumps(err)
            raise RuntimeError(msg)
        return out.get("result")  # methods returning None come back without a "result" key

    def call(self, model, method, *args, **kwargs):
        ctx = dict(self.user_context)
        ctx.update(kwargs.pop("context", {}) or {})
        kwargs["context"] = ctx
        return self._post("/web/dataset/call_kw", {
            "model": model, "method": method, "args": list(args), "kwargs": kwargs})

    def csrf_token(self):
        import re
        with self.opener.open(self.url + "/odoo", timeout=120) as r:
            page = r.read().decode("utf-8", "replace")
        m = re.search(r'csrf_token\W+([0-9a-f]{20,}o?\d*)', page)
        if not m:
            raise RuntimeError("csrf token not found in /odoo page")
        return m.group(1)

    def base_import_set_file(self, import_id, filename, data, content_type="text/csv"):
        """Same upload as the UI (multipart POST to /base_import/set_file): stores raw bytes."""
        import uuid
        b = uuid.uuid4().hex
        parts = []
        for k, v in (("csrf_token", self.csrf_token()), ("id", str(import_id))):
            parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="ufile"; filename="{filename}"\r\n'
                     f'Content-Type: {content_type}\r\n\r\n'.encode() + data + b"\r\n")
        parts.append(f"--{b}--\r\n".encode())
        req = urllib.request.Request(self.url + "/base_import/set_file", data=b"".join(parts),
                                     headers={"Content-Type": f"multipart/form-data; boundary={b}"})
        with self.opener.open(req, timeout=600) as r:
            out = json.loads(r.read().decode())
        if not out.get("result"):
            raise RuntimeError(f"set_file failed: {out}")

    def xmlid_to_res_id(self, xmlid):
        mod, name = xmlid.split(".", 1)
        r = self.call("ir.model.data", "search_read", [("module", "=", mod), ("name", "=", name)],
                      fields=["res_id", "model"])
        return r[0]["res_id"] if r else False
