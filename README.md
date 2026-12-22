# Web Demo — Penentuan Tingkat Kekuatan Password (Fuzzy Mamdani)

Versi web dari prototipe Python kelompok 3 (Komputasi Lunak, Kelas A, UMP).
Mesin fuzzy (`fuzzy-engine.js`) adalah porting langsung dari `fuzzy_engine.py`:
parameter fungsi keanggotaan, 27 aturan, operator MIN–MAX, dan defuzzifikasi centroid sama persis.
Hasilnya sudah dicocokkan dengan versi Python pada 625 password uji (selisih skor 0).

## Isi folder
- `index.html`, `style.css`, `app.js` — tampilan web
- `liquid.js` — efek liquid glass (latar cair, pembiasan panel, animasi pegas). Hanya tampilan, tidak ada hitungan fuzzy
- `fonts/` — font Figtree (lisensi SIL OFL, lihat `fonts/OFL.txt`) dan `titik.woff2` (titik password)
- `fuzzy-engine.js` — mesin fuzzy Mamdani
- `config.js` — alamat dan anon key Supabase (kosong = penilaian pengguna nonaktif)
- `supabase/setup.sql` — skrip pembuatan tabel penilaian di Supabase

## Deploy
Repo ini terhubung ke Vercel sebagai situs statis (Framework Preset: Other, tanpa build command). Setiap push ke branch `main` otomatis di-deploy ulang.

## Menjalankan secara lokal
Buka terminal di folder ini, lalu jalankan:

```bash
python3 -m http.server 8000
```

Setelah itu buka http://localhost:8000 di browser. Data penilaian dari versi lokal
tetap masuk ke Supabase yang sama dengan label `sumber = lokal`, selama laptop terhubung internet.

## Privasi
Password hanya diproses di browser. Yang dikirim ke database hanya angka fitur
(panjang, jumlah jenis karakter, kemiripan), skor, kategori sistem, dan kategori pilihan pengguna.
