# Collector KGL-NODE — jalankan sebagai sel di notebook Kaggle (GPU T4 x2).
# Mengumpulkan GPU (nvidia-smi, DUA kartu) + CPU/RAM/disk, menulis kaggle.json,
# lalu PUT ke gudang realtime Firebase yang sama dengan node Muse & Colab
# (kunci /kaggle), jadi dashboard muse-monitor menampilkannya tiap 2 detik.
#
# Catatan kuota: sesi GPU Kaggle membakar kuota ±30 jam/minggu selama sesi
# TERBUKA, jadi collector ini hanya jalan selama sesi render/notebook aktif —
# bukan 24 jam. LOOP=False untuk sekali kirim; True untuk kirim berkala
# selama sesi hidup.
import json, subprocess, time, os, urllib.request

LOOP = False
INTERVAL = 10
RTDB_KAGGLE = "https://muse-monitor-7a7af-default-rtdb.asia-southeast1.firebasedatabase.app/kaggle.json"

def sh(cmd):
    try:
        return subprocess.check_output(cmd, shell=True, text=True, timeout=10).strip()
    except Exception:
        return ""

def gpu_list():
    out = sh("nvidia-smi --query-gpu=name,memory.total,memory.used,utilization.gpu,"
             "temperature.gpu,power.draw,clocks.sm --format=csv,noheader,nounits")
    gpus = []
    for line in out.splitlines():
        p = [x.strip() for x in line.split(",")]
        if len(p) < 7:
            continue
        gpus.append({"name": p[0], "vram_total_mb": float(p[1]), "vram_used_mb": float(p[2]),
                     "util_percent": float(p[3]), "temp_c": float(p[4]),
                     "power_w": float(p[5]), "sm_clock_mhz": float(p[6])})
    return gpus

def collect():
    mem = {}
    with open("/proc/meminfo") as f:
        for line in f:
            k, v = line.split(":", 1); mem[k] = int(v.split()[0])
    ram_total = mem["MemTotal"] / 1048576
    ram_used = ram_total - mem.get("MemAvailable", mem["MemFree"]) / 1048576
    disk_path = "/kaggle/working" if os.path.exists("/kaggle/working") else "/"
    disk = os.statvfs(disk_path)
    d_total = disk.f_blocks * disk.f_frsize / 1e9
    d_used = d_total - disk.f_bavail * disk.f_frsize / 1e9
    with open("/proc/loadavg") as f:
        load = [float(x) for x in f.read().split()[:3]]
    with open("/proc/uptime") as f:
        uptime_s = int(float(f.read().split()[0]))
    a = [int(x) for x in open("/proc/stat").readline().split()[1:]]
    time.sleep(0.5)
    b = [int(x) for x in open("/proc/stat").readline().split()[1:]]
    dt = sum(b) - sum(a); di = (b[3] + b[4]) - (a[3] + a[4])
    cpu_pct = round(100.0 * (1 - di / dt), 1) if dt else 0.0
    gpus = gpu_list()
    cuda = sh("nvcc --version | grep -o 'release [0-9.]*' | awk '{print $2}'") or ""
    return {"node": "KGL-NODE", "label": "Kaggle GPU gratis", "ts": int(time.time()),
            "tz": "Asia/Jakarta (WIB)",
            "cpu": {"model": "Kaggle (4 vCPU)", "cores": os.cpu_count(),
                    "percent": cpu_pct, "per_core": [], "load": load},
            "ram": {"total_gb": round(ram_total, 2), "used_gb": round(ram_used, 2),
                    "percent": round(100 * ram_used / ram_total, 1)},
            "disk": {"total_gb": round(d_total, 1), "used_gb": round(d_used, 1),
                     "percent": round(100 * d_used / d_total, 1)},
            "gpu": gpus[0] if gpus else None, "gpus": gpus, "cuda": cuda,
            "uptime_s": uptime_s,
            "net": {"rx_total_mb": None, "tx_total_mb": None, "rx_kbs": None, "tx_kbs": None},
            "os": "Ubuntu (Kaggle runtime)",
            "source": "Collector Kaggle — PUT Firebase /kaggle dari sesi notebook Kaggle."}

while True:
    data = collect()
    with open("/kaggle/working/kaggle.json", "w") as f:
        json.dump(data, f, indent=1)
    try:
        req = urllib.request.Request(RTDB_KAGGLE, data=json.dumps(data).encode(),
                                     headers={"Content-Type": "application/json"}, method="PUT")
        urllib.request.urlopen(req, timeout=10).read()
        print("Realtime OK -> Firebase /kaggle", flush=True)
    except Exception as e:
        print("PUT Firebase gagal:", e, flush=True)
    if not LOOP:
        break
    time.sleep(INTERVAL)
