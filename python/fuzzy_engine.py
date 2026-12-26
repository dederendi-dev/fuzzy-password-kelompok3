"""
Mesin Fuzzy Mamdani untuk menentukan tingkat kekuatan password.
Proyek Komputasi Lunak - Kelompok 3 Kelas A

Tahapan: (1) pembentukan himpunan fuzzy, (2) aplikasi fungsi implikasi MIN,
(3) komposisi aturan MAX, (4) penegasan dengan metode centroid.
Password hanya dihitung di memori, tidak disimpan dan tidak dikirim.
"""
from pathlib import Path
import numpy as np

# ---------------------------------------------------------------
# Parameter himpunan fuzzy
# ---------------------------------------------------------------
HIMPUNAN = {
    "panjang": {                                   # semesta [0, 16] karakter
        "Pendek":  ("turun",    (7, 10)),
        "Sedang":  ("segitiga", (7, 10, 15)),
        "Panjang": ("naik",     (10, 15)),
    },
    "variasi": {                                   # semesta [1, 4] jenis
        "Rendah":  ("turun",    (1, 2.5)),
        "Sedang":  ("segitiga", (1, 2.5, 4)),
        "Tinggi":  ("naik",     (2.5, 4)),
    },
    "kemiripan": {                                 # semesta [0, 100] persen
        "Rendah":  ("turun",    (25, 50)),
        "Sedang":  ("segitiga", (25, 50, 75)),
        "Tinggi":  ("naik",     (50, 75)),
    },
    "kekuatan": {                                  # semesta [0, 100]
        "Lemah":   ("turun",    (25, 50)),
        "Sedang":  ("segitiga", (25, 50, 75)),
        "Kuat":    ("naik",     (50, 75)),
    },
}
PANJANG_MAKS = 16               # batas atas semesta panjang password
BATAS_SEDANG = 37.5             # titik potong himpunan Lemah dan Sedang
BATAS_KUAT = 62.5               # titik potong himpunan Sedang dan Kuat
Z = np.linspace(0, 100, 1001)   # titik-titik semesta kekuatan


# ---------------------------------------------------------------
# Fungsi keanggotaan
# ---------------------------------------------------------------
def linear_turun(x, a, b):
    return np.clip((b - np.asarray(x, dtype=float)) / (b - a), 0, 1)


def linear_naik(x, a, b):
    return np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0, 1)


def segitiga(x, a, b, c):
    return np.minimum(linear_naik(x, a, b), linear_turun(x, b, c))


def derajat(jenis, parameter, x):
    fungsi = {"turun": linear_turun, "naik": linear_naik, "segitiga": segitiga}
    return fungsi[jenis](x, *parameter)


def fuzzifikasi(variabel, x):
    return {nama: float(derajat(jenis, p, x))
            for nama, (jenis, p) in HIMPUNAN[variabel].items()}


# ---------------------------------------------------------------
# Penentuan nilai input (crisp)
# ---------------------------------------------------------------
BERKAS_UMUM = Path(__file__).resolve().parent / "data" / "password_umum.txt"
PASSWORD_UMUM = set(BERKAS_UMUM.read_text(encoding="utf-8").split())
BAGIAN_MIN = 5                                  # bagian terpendek yang dicocokkan
BAGIAN_MAKS = max(len(p) for p in PASSWORD_UMUM)
HURUF_ASLI = str.maketrans("4@31!05$7", "aaeiiosst")   # contoh: p@ssw0rd -> password


def hitung_variasi(password):
    return sum([
        any(c.islower() for c in password),
        any(c.isupper() for c in password),
        any(c.isdigit() for c in password),
        any(not c.isalnum() for c in password),
    ])


def karakter_cocok(teks):
    """Jumlah terbanyak karakter yang menjadi bagian password umum (tanpa tumpang tindih)."""
    terbaik = [0] * (len(teks) + 1)
    for i in range(1, len(teks) + 1):
        terbaik[i] = terbaik[i - 1]
        for n in range(BAGIAN_MIN, min(i, BAGIAN_MAKS) + 1):
            if teks[i - n:i] in PASSWORD_UMUM:
                terbaik[i] = max(terbaik[i], terbaik[i - n] + n)
    return terbaik[-1]


def hitung_kemiripan(password):
    kecil = password.lower()
    cocok = max(karakter_cocok(kecil), karakter_cocok(kecil.translate(HURUF_ASLI)))
    return cocok / len(password) * 100


# ---------------------------------------------------------------
# Basis aturan (27 aturan IF-THEN)
# ---------------------------------------------------------------
def konsekuen(p, v, k):
    """p, v, k = indeks himpunan panjang, variasi, dan kemiripan (0, 1, 2)."""
    if p == 0 or k == 2:                # Pendek, atau sangat mirip password umum
        return "Lemah"
    if p == 2 and k == 0:               # Panjang dan tidak mirip password umum
        return "Kuat"
    nilai = p + v + (2 - k)
    return "Lemah" if nilai <= 2 else ("Sedang" if nilai <= 4 else "Kuat")


ATURAN = [
    (np_, nv, nk, konsekuen(p, v, k))
    for p, np_ in enumerate(HIMPUNAN["panjang"])
    for v, nv in enumerate(HIMPUNAN["variasi"])
    for k, nk in enumerate(HIMPUNAN["kemiripan"])
]


# ---------------------------------------------------------------
# Inferensi Mamdani
# ---------------------------------------------------------------
def tentukan_kategori(skor):
    if skor < BATAS_SEDANG:
        return "Lemah"
    return "Sedang" if skor < BATAS_KUAT else "Kuat"


def inferensi(panjang, variasi, kemiripan):
    # Tahap 1: pembentukan himpunan fuzzy (fuzzifikasi)
    mu_p = fuzzifikasi("panjang", min(panjang, PANJANG_MAKS))
    mu_v = fuzzifikasi("variasi", variasi)
    mu_k = fuzzifikasi("kemiripan", kemiripan)

    gabungan = np.zeros_like(Z)
    aktif = []
    for nomor, (p, v, k, keluaran) in enumerate(ATURAN, start=1):
        # Tahap 2: alfa-predikat dan fungsi implikasi MIN
        alfa = min(mu_p[p], mu_v[v], mu_k[k])
        if alfa <= 0:
            continue
        jenis, parameter = HIMPUNAN["kekuatan"][keluaran]
        hasil = np.minimum(alfa, derajat(jenis, parameter, Z))
        # Tahap 3: komposisi aturan MAX
        gabungan = np.maximum(gabungan, hasil)
        aktif.append({"no": nomor, "panjang": p, "variasi": v, "kemiripan": k,
                      "keluaran": keluaran, "alfa": alfa})

    # Tahap 4: penegasan (defuzzifikasi) centroid
    langkah = Z[1] - Z[0]
    def integral(y):
        return float(np.sum((y[1:] + y[:-1]) / 2) * langkah)
    skor = integral(Z * gabungan) / integral(gabungan)
    return {"skor": skor, "kategori": tentukan_kategori(skor), "mu_panjang": mu_p,
            "mu_variasi": mu_v, "mu_kemiripan": mu_k, "aturan_aktif": aktif,
            "gabungan": gabungan}


def nilai_password(password):
    if not password:
        raise ValueError("Password tidak boleh kosong.")
    panjang = len(password)
    variasi = hitung_variasi(password)
    kemiripan = hitung_kemiripan(password)
    hasil = inferensi(panjang, variasi, kemiripan)
    hasil.update({"panjang": panjang, "variasi": variasi, "kemiripan": kemiripan})
    return hasil
