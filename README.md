# Penentuan Tingkat Kekuatan Password (Fuzzy Mamdani)

Proyek Komputasi Lunak Kelompok 3 Kelas A, Universitas Muhammadiyah Purwokerto.
Web: https://fuzzy-password-kelompok3.vercel.app

Program menilai password dari tiga input: panjang, variasi jenis karakter, dan kemiripan dengan password umum.
Metodenya fuzzy Mamdani dengan 27 aturan IF-THEN, implikasi MIN, komposisi MAX, dan penegasan centroid.

## Isi folder
- `python/`: program Python
  - `fuzzy_engine.py`: himpunan fuzzy, 27 aturan, dan inferensi Mamdani
  - `main.py`: menjalankan penilaian lewat terminal
  - `uji_program.py`: pengujian terhadap kriteria keberhasilan
  - `data/`: daftar password umum
- `index.html`, `style.css`, `app.js`, `liquid.js`: tampilan web
- `fuzzy-engine.js`, `password-umum.js`: mesin fuzzy dan daftar password umum versi web
- `config.js`, `supabase/setup.sql`: pengaturan database penilaian pengguna
- `fonts/`: font Figtree (SIL OFL) dan `titik.woff2` (titik password)

## Menjalankan program Python
```bash
cd python
pip install -r requirements.txt
python main.py             # memasukkan password sendiri
python main.py --contoh    # tiga contoh password
python main.py --aturan    # menampilkan 27 aturan
python uji_program.py      # pengujian K1 dan K2
```
Pengujian K3 memerlukan dataset berlabel (lihat Sumber data):
```bash
python uji_program.py --dataset lokasi/training.csv
```
Pengujian K4 memerlukan `scipy`, `zxcvbn`, dan berkas `rockyou.txt` dari SecLists:
```bash
pip install scipy zxcvbn
python uji_program.py --rockyou lokasi/rockyou.txt
```

## Menjalankan web di komputer sendiri
```bash
python -m http.server 8000
```
Buka http://localhost:8000 di browser.

## Sumber data
- Daftar password umum: `10k-most-common.txt` dari [SecLists](https://github.com/danielmiessler/SecLists) (lisensi MIT). Yang dipakai hanya entri dengan panjang minimal 5 karakter, ditambah `password123`, `admin123`, `rahasia`, dan `indonesia`.
- Dataset berlabel: [Password Strength Classifier Dataset](https://www.kaggle.com/datasets/bhavikbb/password-strength-classifier-dataset) (Bansal, 2019). Berkas yang dipakai adalah salinannya, [`training.csv`](https://github.com/gouravbarkle/Password-Strength-Classifier).
- Data pembanding zxcvbn: `rockyou.txt` dari SecLists.
- Kedua berkas data uji tidak disertakan di sini karena berisi password bocor.

## Privasi
Password hanya diproses di perangkat pengguna. Yang dikirim ke database hanya nilai input, skor, kategori sistem, dan kategori pilihan pengguna.
