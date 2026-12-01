#!/usr/bin/env python3
"""Realtime pusher Muse-NODE -> Firebase Realtime Database (stdlib + curl).

Mengumpulkan stats VM Muse lalu PUT ke RTDB tiap 5 detik:
  https://muse-monitor-7a7af-default-rtdb.asia-southeast1.firebasedatabase.app/muse.json
Dashboard (Vercel) membaca URL yang sama tiap 2 detik, jadi angka CPU/RAM
bergerak terus mengikuti pemakaian asli.

RTDB ini proyek Firebase milik Semut (Spark, gratis), rules publik untuk
data stats saja. (Menggantikan kvdb.io yang email verifikasinya tak pernah
sampai — 2026-12-01.)
"""
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import collect_muse  # noqa: E402

RTDB = "https://muse-monitor-7a7af-default-rtdb.asia-southeast1.firebasedatabase.app"
INTERVAL = 5

def put(url, payload):
    r = subprocess.run(
        ["curl", "-s", "--max-time", "10", "-X", "PUT", url,
         "-H", "Content-Type: application/json",
         "-d", json.dumps(payload)],
        capture_output=True, text=True)
    return r.stdout.strip()

def main():
    url = RTDB + "/muse.json"
    print(f"Realtime pusher -> {url} (tiap {INTERVAL} dtk)", flush=True)
    prev = None
    fails = 0
    while True:
        try:
            data, prev = collect_muse.collect(prev)
            out = put(url, data)
            if out and "error" not in out.lower():
                if fails:
                    print(f"[{time.strftime('%H:%M:%S')}] pulih setelah {fails}x gagal", flush=True)
                fails = 0
            else:
                fails += 1
                if fails <= 3 or fails % 12 == 0:
                    print(f"[{time.strftime('%H:%M:%S')}] PUT belum diterima: {out[:120]}", flush=True)
        except Exception as e:
            fails += 1
            if fails <= 3 or fails % 12 == 0:
                print(f"[{time.strftime('%H:%M:%S')}] error: {e}", flush=True)
        time.sleep(INTERVAL)

if __name__ == "__main__":
    main()
