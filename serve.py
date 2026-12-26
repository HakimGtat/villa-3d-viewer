"""Static server for the viewer. Disables caching so edits always show on reload.

It also saves the answers of questions.html in plans/answers.json, and nothing else."""
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ANSWERS = Path(__file__).with_name("plans") / "answers.json"
MAX_BYTES = 100_000
PORT = int(os.environ.get("PORT", 8000))


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_PUT(self):
        # Another website open in the browser must not be able to write here. Browsers ask
        # first before a PUT to a different site, and this server never says yes to that.
        size = int(self.headers.get("Content-Length") or 0)
        local = self.headers.get("Host") in (f"localhost:{PORT}", f"127.0.0.1:{PORT}")
        if self.path != "/plans/answers.json" or not local or not 0 < size <= MAX_BYTES:
            return self.send_error(403)
        try:
            answers = json.loads(self.rfile.read(size))
        except ValueError:
            return self.send_error(400)
        if not isinstance(answers, dict):
            return self.send_error(400)
        ANSWERS.write_text(json.dumps(answers, indent=2, ensure_ascii=False), encoding="utf-8")
        self.send_response(204)
        self.end_headers()


class Server(ThreadingHTTPServer):
    # The page asks for many small files at once. The default queue of 5 makes Windows refuse some of them.
    request_queue_size = 128
    # Otherwise Windows lets two copies share one port, and an old one keeps answering.
    allow_reuse_address = os.name != "nt"


if __name__ == "__main__":
    try:
        server = Server(("127.0.0.1", PORT), NoCacheHandler)
    except OSError:
        sys.exit(f"Port {PORT} is already in use. The villa may be running in another window: close that one first.")
    server.serve_forever()
