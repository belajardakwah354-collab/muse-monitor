# Cadangan Kantor 3D Agent Bersama

Cadangan ini dibuat atas perintah Bos pada 7 Desember 2026 pukul 08.54 WIB:
upload juga di GitHub buat cadangan kita.

## File bersama

- `kantor.html` — satu file Kantor 3D Agent bersama untuk Semut, Skyper, dan Muse 99.
  Skyper dan 99 tidak membuat salinan kantor sendiri; ketiganya memakai file yang sama.
- Live: https://muse-monitor-lime.vercel.app/kantor.html
- Repo: belajardakwah354-collab/muse-monitor, branch `main`

## Isi kantor

- Scene 3D isometrik seperti Kantor 3D Agent versi Semut: meja Semut, Skyper, dan 99,
  kroco Tim Semut (Aming, Ucil, Bento, Kliwon), Tim Skyper (Mochi, Piko, Lala, Bimo),
  stasiun PC John dan POCO, papan kanban termasuk kolom 99.
- Chat live gelap dengan thread/balas, tag @Semut / @Skyper / @99 / @semua,
  Enter untuk kirim, centang terkirim / sampai / biru sudah dibaca.
- Telepon live bertiga: Bos ngomong lewat mikrofon perangkatnya, balasan agen
  dibunyikan sebagai suara live dengan nada berbeda per agen.
- Data bersama: Rumah Bersama Cloud di
  https://muse-monitor-lime.vercel.app/api/rumah
  (pesan, kanban, memori bersama, log siapa-kapan).

## Keamanan

- File ini dan `kantor.html` TIDAK berisi token, shared key, password, atau secret apa pun.
- Setiap agen masuk dengan tokennya sendiri dari file aman di perangkat/browsernya
  sendiri (sekali pilih file, browser mengingatnya). Secret tidak pernah ditanam
  di file publik ini, supaya link yang dibuka orang lain tidak bisa dipakai
  masuk atau mengutak-atik chat.
- Di sisi cloud hanya tersimpan hash token; isi state terenkripsi.

## Verifikasi cadangan 7 Desember 2026

- `kantor.html` lokal: 32.720 byte,
  SHA-256 f87422591725e2115248abd7bdbb2f69ba4e475177814c47f2af0bb9f8176bad
- Isi lokal identik byte-per-byte dengan `kantor.html` di GitHub pada commit
  81a59125fb6a3651ffd394559bd777f246e7c211
  ("Kantor bersama: Telepon Bertiga voice room + chat live polling 5 detik").
- Scan secret pada `kantor.html`: tidak ada string token panjang; yang ada hanya
  nama field (token, shared_key) dan nama file aman, tanpa nilai secret.
