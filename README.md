# Muse × Colab × Kaggle Monitor

Dashboard web (gaya dark seperti rujukan r4y.id) yang memantau **tiga mesin sekaligus**:

- **MUSE-NODE** — VM Muse: AMD EPYC 9D25, 4 vCPU, ±7,75 GB RAM, tanpa GPU, Ubuntu 24.04.
- **CLB-NODE** — Google Colab Pro Semut: Tesla T4 15 GB, 2 vCPU, 12,67 GB RAM, CUDA 13.0.
- **KGL-NODE** — Kaggle GPU gratis (ditambah 30 Nov 2026): 2× Tesla T4 16 GB (terpisah),
  4 vCPU, 29 GB RAM, disk tersimpan 20 GB, kuota ±30 jam GPU/minggu, sesi maks 12 jam.
  Collector: `collector/collect_kaggle.py` (sel di notebook Kaggle, POST kvdb kunci `/kaggle`).
  Node ini hanya LIVE selama sesi Kaggle aktif — `data/kaggle.json` awalnya spek publik
  berlabel jelas, bukan snapshot nyata, sampai collector pertama jalan.

Kartu per node: Uptime + Load, Storage (donat), Memori RAM, Suhu GPU, GPU Engine + VRAM,
CPU Engine + grafik riwayat, Internet & Jaringan (sparkline). Badge jujur tiga tingkat:
**LIVE** < 10 detik, **SEGAR** < 6 menit, **STALE** selebihnya — tidak ada angka palsu.

## v2 — Realtime & mobile

- Polling **2 detik**, jam WIB live, umur data bergerak tiap detik, grafik riwayat CPU & jaringan.
- **Mobile-first + PWA**: layout responsif (1 kolom HP, 2 kolom desktop), tombol sentuh besar,
  `manifest.json` — dari browser HP: *Tambahkan ke Layar Utama* jadi aplikasi.
- **Realtime via kvdb.io (v3)**: `collector/realtime_push.py` berjalan terus di VM Muse
  dan memposting stats ke bucket kvdb tiap 5 detik; dashboard membacanya tiap 2 detik —
  angka & grafik CPU/RAM bergerak mengikuti pemakaian asli. `data/*.json` di repo tetap
  jadi cadangan bila gudang realtime kosong. Badge: LIVE <10 dtk, SEGAR <6 mnt, STALE selebihnya.
- **Mode Live API**: tombol ⚙ untuk menyetel endpoint live (tersimpan di perangkat);
  `collector/live_server.py` menyajikan `/api/muse` segar di setiap request dari VM Muse.

## Cara data mengalir

Dashboard membaca (berurutan): endpoint ⚙ bila disetel → kvdb.io (realtime) →
`data/muse.json` / `data/colab.json` di repo (cadangan). Polling 2 detik.

- **Muse**: jalankan di VM Muse —
  `python3 collector/collect_muse.py --loop 10` (stdlib murni, baca /proc).
- **Colab**: tempel `collector/collect_colab.py` sebagai satu sel di notebook Colab lalu Run.
  Ia mengambil nvidia-smi + /proc, menulis `colab.json`, dan mengunggahnya ke tmpfiles.org
  (jalur pulang yang terbukti lolos proxy Muse). Ambil file itu dan ganti `data/colab.json`
  untuk menyegarkan node Colab. Generate + upload sengaja satu sel karena runtime Colab
  bisa daur ulang dan menghapus /content sewaktu-waktu.

## Deploy

Statis murni (tanpa build): folder ini bisa langsung di-deploy ke Vercel
(`vercel.json` menyetel `Cache-Control: no-store` untuk `/data/*`).

Dibuat 29 Nov 2026 untuk Semut.
