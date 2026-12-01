# Collector CLB-NODE — tempel & jalankan sel ini di notebook Colab.
# Mengumpulkan GPU (nvidia-smi) + CPU/RAM/disk, menulis colab.json,
# lalu mengunggahnya ke tmpfiles.org (jalur pulang yang terbukti lolos
# proxy Muse) dan mencetak URL-nya. Generate + upload dalam SATU sel,
# karena runtime Colab bisa daur ulang sewaktu-waktu dan menghapus /content.
#
# Cara pakai: buat sel kode baru di notebook, tempel seluruh file ini, Run.
# Ulangi kapan pun mau menyegarkan data di dashboard (atau set LOOP = True).

import json, subprocess, time, os, urllib.request

LOOP = True           # True = kirim ulang terus tiap INTERVAL detik (realtime)
INTERVAL = 10
ACCOUNT_NO = 1        # <-- GANTI sesuai akun Colab sesi ini (1 = utama, 2-6 = akun cadangan)
ACCOUNT_LABEL = "Semut Nada Ceria (Pro)" if ACCOUNT_NO == 1 else f"Akun {ACCOUNT_NO}"
RTDB_COLAB = f"https://muse-monitor-7a7af-default-rtdb.asia-southeast1.firebasedatabase.app/colab{ACCOUNT_NO}.json"  # gudang realtime dashboard (Firebase)

def sh(cmd):
    try:
        return subprocess.check_output(cmd, shell=True, text=True, timeout=10).strip()
    except Exception:
        return ""

def gpu_info():
    out = sh("nvidia-smi --query-gpu=name,memory.total,memory.used,utilization.gpu,"
             "temperature.gpu,power.draw,clocks.sm --format=csv,noheader,nounits")
    if not out:
        return None
    p = [x.strip() for x in out.split(",")]
    return {"name": p[0], "vram_total_mb": float(p[1]), "vram_used_mb": float(p[2]),
            "util_percent": float(p[3]), "temp_c": float(p[4]),
            "power_w": float(p[5]), "sm_clock_mhz": float(p[6])}

def collect():
    mem = {}
    with open("/proc/meminfo") as f:
        for line in f:
            k, v = line.split(":", 1); mem[k] = int(v.split()[0])
    ram_total = mem["MemTotal"] / 1048576
    ram_used = ram_total - mem.get("MemAvailable", mem["MemFree"]) / 1048576
    disk = os.statvfs("/content")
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
    cuda = sh("nvcc --version | grep -o 'release [0-9.]*' | awk '{print $2}'") or "13.0"
    return {"node": f"CLB-{ACCOUNT_NO}", "label": f"Colab {ACCOUNT_NO} · {ACCOUNT_LABEL}", "ts": int(time.time()),
            "tz": "Asia/Jakarta (WIB)",
            "cpu": {"model": "Intel Xeon (Colab)", "cores": os.cpu_count(),
                    "percent": cpu_pct, "per_core": [], "load": load},
            "ram": {"total_gb": round(ram_total, 2), "used_gb": round(ram_used, 2),
                    "percent": round(100 * ram_used / ram_total, 1)},
            "disk": {"total_gb": round(d_total, 1), "used_gb": round(d_used, 1),
                     "percent": round(100 * d_used / d_total, 1)},
            "gpu": gpu_info(), "cuda": cuda,
            "uptime_s": uptime_s,
            "net": {"rx_total_mb": None, "tx_total_mb": None,
                    "rx_kbs": None, "tx_kbs": None},
            "os": "Ubuntu (Colab runtime)"}

while True:
    data = collect()
    with open(f"/content/colab{ACCOUNT_NO}.json", "w") as f:
        json.dump(data, f, indent=1)
    # 1) realtime: PUT ke Firebase RTDB (yang dibaca dashboard tiap 2 detik)
    try:
        req = urllib.request.Request(RTDB_COLAB, data=json.dumps(data).encode(),
                                     headers={"Content-Type": "application/json"},
                                     method="PUT")
        urllib.request.urlopen(req, timeout=10).read()
        print(f"Realtime OK -> Firebase /colab{ACCOUNT_NO}", flush=True)
    except Exception as e:
        print("PUT Firebase gagal:", e, flush=True)
    # 2) cadangan: tmpfiles (jalur pulang terbukti untuk diambil Muse)
    out = sh(f"curl -s -F 'file=@/content/colab{ACCOUNT_NO}.json' https://tmpfiles.org/api/v1/upload")
    try:
        url = json.loads(out)["data"]["url"]
        print(f"colab{ACCOUNT_NO}.json TERUNGGAH:", url.replace("tmpfiles.org/", "tmpfiles.org/dl/"))
    except Exception:
        print(f"Upload tmpfiles gagal, JSON tetap di /content/colab{ACCOUNT_NO}.json:", out[:200])
    if not LOOP:
        break
    time.sleep(INTERVAL)
