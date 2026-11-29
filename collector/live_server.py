#!/usr/bin/env python3
"""Live server Muse-NODE — server stats REALTIME tanpa dependensi.

Menyajikan dashboard (folder app) + API stats segar di setiap request:
  GET /              -> dashboard
  GET /api/muse      -> JSON stats Muse VM, di-collect saat itu juga
  GET /api/colab     -> isi data/colab.json terakhir
  GET /data/*.json   -> file data statis (fallback)

Jalankan di VM Muse:  python3 collector/live_server.py 8931
Catatan jujur: VM Muse tidak punya egress internet langsung (semua lewat
proxy runtime), jadi server ini hanya terjangkau dari dalam lingkungan
Muse sendiri. Untuk pemantauan dari HP/PC Semut, jalur datanya adalah
GitHub: collector + push terjadwal memperbarui data/muse.json di repo,
dan dashboard di Vercel/GitHub Pages mem-polling-nya. Dashboard v2 juga
mendukung endpoint live eksternal: buka dashboard dengan ?api=<url>
atau setel sekali di menu ⚙ — begitu ada endpoint publik, polling
langsung mengarah ke sana tiap 2 detik.
"""
import json, os, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(APP_DIR, "collector"))
import collect_muse  # noqa: E402

_cache = {"t": 0, "data": None, "prev": None}
import time

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=APP_DIR, **kw)

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/muse"):
            now = time.time()
            if not _cache["data"] or now - _cache["t"] > 1.5:
                data, _cache["prev"] = collect_muse.collect(_cache["prev"])
                _cache.update(t=now, data=data)
            return self._json(_cache["data"])
        if self.path.startswith("/api/colab"):
            try:
                with open(os.path.join(APP_DIR, "data", "colab.json")) as f:
                    return self._json(json.load(f))
            except Exception as e:
                return self._json({"error": str(e)}, 404)
        return super().do_GET()

    def end_headers(self):
        if "/data/" in (self.path or ""):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8931
    print(f"Live server jalan di http://0.0.0.0:{port} (API: /api/muse)")
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
