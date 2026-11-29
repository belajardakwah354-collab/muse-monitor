#!/usr/bin/env python3
"""Realtime pusher Muse-NODE -> kvdb.io (stdlib + curl).

Mengumpulkan stats VM Muse lalu POST ke bucket kvdb tiap 5 detik:
  https://kvdb.io/<BUCKET>/muse
Dashboard (Vercel/GitHub) membaca URL yang sama tiap 2 detik, jadi angka
CPU/RAM bergerak terus mengikuti pemakaian asli.

Bucket ID dibaca dari collector/kvdb_bucket.txt (dibuat sekali dengan
email Semut, sudah diverifikasi pemiliknya). Jalan sebagai systemd
user service: muse-monitor-push.service.
"""
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import collect_muse  # noqa: E402

INTERVAL = 5

def bucket_id():
    with open(os.path.join(HERE, "kvdb_bucket.txt")) as f:
        return f.read().strip()

def post(url, payload):
    r = subprocess.run(
        ["curl", "-s", "--max-time", "10", "-X", "POST", url,
         "-H", "Content-Type: application/json",
         "-d", json.dumps(payload)],
        capture_output=True, text=True)
    return r.stdout.strip()

def main():
    bucket = bucket_id()
    url = f"https://kvdb.io/{bucket}/muse"
    print(f"Realtime pusher -> {url} (tiap {INTERVAL} dtk)", flush=True)
    prev = None
    fails = 0
    while True:
        try:
            data, prev = collect_muse.collect(prev)
            out = post(url, data)
            if out == "OK":
                if fails:
                    print(f"[{time.strftime('%H:%M:%S')}] pulih setelah {fails}x gagal", flush=True)
                fails = 0
            else:
                fails += 1
                if fails <= 3 or fails % 12 == 0:
                    print(f"[{time.strftime('%H:%M:%S')}] POST belum diterima: {out[:120]}", flush=True)
        except Exception as e:
            fails += 1
            if fails <= 3 or fails % 12 == 0:
                print(f"[{time.strftime('%H:%M:%S')}] error: {e}", flush=True)
        time.sleep(INTERVAL)

if __name__ == "__main__":
    main()
