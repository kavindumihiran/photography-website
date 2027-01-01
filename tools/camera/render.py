"""Serves the camera renderer and keeps what it draws (raw light, as numpy files).

  python tools/camera/render.py     then open http://localhost:4400/
"""
import http.server
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import numpy as np

HERE = Path(__file__).resolve().parent
RAW = HERE.parent.parent / ".scratch" / "camera"


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        q = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}
        w, h, name = int(q["w"]), int(q["h"]), q["name"]
        data = np.frombuffer(self.rfile.read(int(self.headers["Content-Length"])), np.float32)
        RAW.mkdir(parents=True, exist_ok=True)
        if name.replace("-", "").isalnum():
            np.save(RAW / f"{name}.npy",
                    (data.reshape(4, h, w, 4)[:, ::-1] / int(q["spp"])).astype(np.float16))
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


http.server.ThreadingHTTPServer(
    ("127.0.0.1", 4400), lambda *a: Handler(*a, directory=str(HERE))).serve_forever()
