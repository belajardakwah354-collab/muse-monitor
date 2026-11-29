# Muse × Colab Monitor

Dashboard web (gaya dark seperti rujukan r4y.id) yang memantau **dua mesin sekaligus**:

- **MUSE-NODE** — VM Muse: AMD EPYC 9D25, 4 vCPU, ±7,75 GB RAM, tanpa GPU, Ubuntu 24.04.
- **CLB-NODE** — Google Colab Pro Semut: Tesla T4 15 GB, 2 vCPU, 12,67 GB RAM, CUDA 13.0.

Kartu per node: Uptime + Load, Storage (donat), Memori RAM, Suhu GPU, GPU Engine + VRAM,
CPU Engine per-core, Internet & Jaringan (sparkline). Badge **LIVE** hanya bila data < 45 detik,
selain itu **STALE** lengkap dengan umur datanya — tidak ada angka palsu.

## Cara data mengalir

Dashboard statis membaca `data/muse.json` dan `data/colab.json` (polling 5 detik).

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
