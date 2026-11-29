#!/usr/bin/env python3
"""Collector Muse-NODE — jalan di mesin Muse, tanpa dependensi (stdlib saja).

Mengumpulkan CPU / RAM / disk / load / uptime / jaringan dari /proc dan
menulisnya ke data/muse.json di folder app. Dashboard membaca file itu.

Pakai:
  python3 collect_muse.py            # sekali ambil
  python3 collect_muse.py --loop 10  # tiap 10 detik (buat live lokal)
"""
import json, os, sys, time

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(APP_DIR, "data", "muse.json")

def read_cpu_times():
    with open("/proc/stat") as f:
        for line in f:
            if line.startswith("cpu "):
                vals = [int(x) for x in line.split()[1:]]
                return vals
    return [0] * 10

def cpu_percent(interval=0.5):
    a = read_cpu_times(); time.sleep(interval); b = read_cpu_times()
    idle_a, idle_b = a[3] + a[4], b[3] + b[4]
    tot_a, tot_b = sum(a), sum(b)
    dt, di = tot_b - tot_a, idle_b - idle_a
    return round(100.0 * (1 - di / dt), 1) if dt else 0.0

def per_core():
    def snap():
        cores = []
        with open("/proc/stat") as f:
            for line in f:
                if line.startswith("cpu") and line[3].isdigit():
                    cores.append([int(x) for x in line.split()[1:]])
        return cores
    a = snap(); time.sleep(0.3); b = snap()
    out = []
    for x, y in zip(a, b):
        dt = sum(y) - sum(x); di = (y[3] + y[4]) - (x[3] + x[4])
        out.append(round(100.0 * (1 - di / dt), 1) if dt else 0.0)
    return out

def meminfo():
    m = {}
    with open("/proc/meminfo") as f:
        for line in f:
            k, v = line.split(":", 1)
            m[k] = int(v.split()[0])  # kB
    total = m["MemTotal"] / 1048576
    avail = m.get("MemAvailable", m["MemFree"]) / 1048576
    return total, total - avail

def net_bytes():
    total_rx = total_tx = 0
    with open("/proc/net/dev") as f:
        for line in f:
            if ":" in line and "lo:" not in line:
                parts = line.split(":", 1)[1].split()
                total_rx += int(parts[0]); total_tx += int(parts[8])
    return total_rx, total_tx

def collect(prev_net=None):
    rx, tx = net_bytes()
    net = {"rx_total_mb": round(rx / 1e6, 1), "tx_total_mb": round(tx / 1e6, 1),
           "rx_kbs": None, "tx_kbs": None}
    if prev_net:
        dt = time.time() - prev_net[2]
        if dt > 0:
            net["rx_kbs"] = round((rx - prev_net[0]) / dt / 1024, 1)
            net["tx_kbs"] = round((tx - prev_net[1]) / dt / 1024, 1)
    ram_total, ram_used = meminfo()
    disk = os.statvfs(os.path.expanduser("~"))
    disk_total = disk.f_blocks * disk.f_frsize / 1e9
    disk_used = disk_total - disk.f_bavail * disk.f_frsize / 1e9
    with open("/proc/loadavg") as f:
        load = [float(x) for x in f.read().split()[:3]]
    with open("/proc/uptime") as f:
        uptime_s = int(float(f.read().split()[0]))
    model = "AMD EPYC 9D25"
    with open("/proc/cpuinfo") as f:
        for line in f:
            if "model name" in line:
                model = line.split(":", 1)[1].strip(); break
    data = {
        "node": "MUSE-NODE", "label": "Muse VM", "ts": int(time.time()),
        "tz": "Asia/Jakarta (WIB)",
        "cpu": {"model": model, "cores": os.cpu_count(), "percent": cpu_percent(),
                "per_core": per_core(), "load": load},
        "ram": {"total_gb": round(ram_total, 2), "used_gb": round(ram_used, 2),
                "percent": round(100 * ram_used / ram_total, 1)},
        "disk": {"total_gb": round(disk_total, 1), "used_gb": round(disk_used, 1),
                 "percent": round(100 * disk_used / disk_total, 1)},
        "gpu": None,
        "uptime_s": uptime_s, "net": net,
        "os": "Ubuntu 24.04 LTS",
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(data, f, indent=1)
    return data, (rx, tx, time.time())

if __name__ == "__main__":
    loop = "--loop" in sys.argv
    interval = 10
    if loop:
        i = sys.argv.index("--loop")
        if i + 1 < len(sys.argv):
            interval = int(sys.argv[i + 1])
    prev = None
    while True:
        data, prev = collect(prev)
        print(f"[{time.strftime('%H:%M:%S')}] CPU {data['cpu']['percent']}% "
              f"RAM {data['ram']['percent']}% -> {OUT}", flush=True)
        if not loop:
            break
        time.sleep(interval)
