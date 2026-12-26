"""Waits for one file from tools/render/export.js and saves it as .blender/furniture.glb."""
import re
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

TARGET = Path(__file__).resolve().parents[2] / ".blender" / "furniture.glb"


class Receiver(BaseHTTPRequestHandler):
    def do_POST(self):
        origin = self.headers.get("Origin", "")
        if not re.fullmatch(r"http://(localhost|127\.0\.0\.1):\d+", origin):
            return self.send_error(403)
        TARGET.write_bytes(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.end_headers()


HTTPServer(("127.0.0.1", 8017), Receiver).handle_request()
print(f"Saved {TARGET}, {TARGET.stat().st_size / 1e6:.1f} MB")
