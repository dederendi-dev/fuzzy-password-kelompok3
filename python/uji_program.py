"""
Pengujian program terhadap empat kriteria keberhasilan.

  python uji_program.py                    -> K1 (hitungan manual) dan K2
  python uji_program.py --dataset BERKAS   -> ditambah K3 (dataset berlabel)
  python uji_program.py --rockyou BERKAS   -> ditambah K4 (pembanding zxcvbn)

Dataset berlabel: Password Strength Classifier Dataset (Bansal, 2019).
rockyou.txt: repositori SecLists. Keduanya berisi data bocor, jadi tidak disertakan
di sini. Sampel bisa dibuat ulang karena benih acaknya tetap.
"""

import argparse
import random
from collections import Counter
from fractions import Fraction
from functools import lru_cache
from fuzzy_engine import (
    ATURAN,
    BAGIAN_MIN,
    HIMPUNAN,
    PANJANG_MAKS,
    hitung_kemiripan,
    hitung_variasi,
    inferensi,
    nilai_password,
)

TINGKAT = ["Lemah", "Sedang", "Kuat"]
urutan = TINGKAT.index


# ---------- hitungan pembanding: luas dan momen tiap daerah (eksak) ----------
def garis_manual(alfa):
    """Titik sudut daerah hasil komposisi, alfa = nilai tertinggi tiap keluaran."""
    bentuk = {
        "Lemah": [(0, 1), (25, 1), (50, 0)],
        "Sedang": [(25, 0), (50, 1), (75, 0)],
        "Kuat": [(50, 0), (75, 1), (100, 1)],
    }

    def mu(nama, z):
        titik = bentuk[nama]
        for (x0, y0), (x1, y1) in zip(titik, titik[1:]):
            if x0 <= z <= x1:
                return min(y0 + (y1 - y0) * (z - x0) / Fraction(x1 - x0), alfa[nama])
        return Fraction(0)

    def atas(z):
        return max(mu(n, z) for n in TINGKAT)

    sudut = {Fraction(x) for x in (0, 25, 50, 75, 100)}
    for a in alfa.values():
        sudut |= {50 - 25 * a, 25 + 25 * a, 75 - 25 * a, 50 + 25 * a}
    # perpotongan sisi miring himpunan yang bersebelahan
    sudut |= {Fraction(75, 2), Fraction(125, 2)}
    return [(z, atas(z)) for z in sorted(sudut)]


def centroid_manual(panjang, variasi, kemiripan):
    p, v, k = Fraction(min(panjang, 16)), Fraction(variasi), kemiripan

    def turun(x, a, b):
        return max(Fraction(0), min(Fraction(1), (b - x) / (b - a)))

    def naik(x, a, b):
        return max(Fraction(0), min(Fraction(1), (x - a) / (b - a)))

    s = Fraction(5, 2)
    mp = {
        "Pendek": turun(p, 7, 10),
        "Sedang": min(naik(p, 7, 10), turun(p, 10, 15)),
        "Panjang": naik(p, 10, 15),
    }
    mv = {
        "Rendah": turun(v, 1, s),
        "Sedang": min(naik(v, 1, s), turun(v, s, 4)),
        "Tinggi": naik(v, s, 4),
    }
    mk = {
        "Rendah": turun(k, 25, 50),
        "Sedang": min(naik(k, 25, 50), turun(k, 50, 75)),
        "Tinggi": naik(k, 50, 75),
    }
    alfa = dict.fromkeys(TINGKAT, Fraction(0))
    for a, b, c, hasil in ATURAN:
        alfa[hasil] = max(alfa[hasil], min(mp[a], mv[b], mk[c]))
    titik = garis_manual(alfa)
    luas = momen = Fraction(0)
    for (x0, y0), (x1, y1) in zip(titik, titik[1:]):
        lebar = x1 - x0
        luas += (y0 + y1) / 2 * lebar
        momen += lebar * (x0 * (2 * y0 + y1) + x1 * (y0 + 2 * y1)) / 6
    return momen / luas


def uji_k1():
    selisih = [
        abs(
            inferensi(n, v, c / n * 100)["skor"]
            - float(centroid_manual(n, v, Fraction(100 * c, n)))
        )
        for n in range(1, 21)
        for v in range(1, 5)
        for c in range(0, n + 1)
    ]
    print(f"K1  {len(selisih)} kombinasi input, selisih terbesar {max(selisih):.5f}")


def uji_k2():
    peta = {a[:3]: urutan(a[3]) for a in ATURAN}
    print(
        f"K2  jumlah aturan {len(ATURAN)}, kombinasi berbeda {len(peta)}, "
        f"keluaran {dict(Counter(a[3] for a in ATURAN))}"
    )
    p, v, k = (list(HIMPUNAN[n]) for n in ("panjang", "variasi", "kemiripan"))
    salah = sum(
        peta[p[i + 1], b, c] < peta[p[i], b, c] for i in range(2) for b in v for c in k
    )
    salah += sum(
        peta[a, v[i + 1], c] < peta[a, v[i], c] for i in range(2) for a in p for c in k
    )
    salah += sum(
        peta[a, b, k[i + 1]] > peta[a, b, k[i]] for i in range(2) for a in p for b in v
    )
    print(
        f"    aturan yang arah keluarannya salah: {salah} "
        "dari 54 pasangan aturan bertetangga"
    )

    # Pemeriksaan pada hasil akhir: semua nilai input yang bisa terjadi untuk
    # 1-24 karakter, c = jumlah karakter yang cocok dengan password umum (0 atau >= 5)
    def pilihan(n):
        return [0] + list(range(BAGIAN_MIN, n + 1))

    hasil = {
        (n, b, c): inferensi(n, b, c / n * 100)
        for n in range(1, 25)
        for b in range(1, min(n, 4) + 1)
        for c in pilihan(n)
    }
    pasangan = {
        "ditambah 1 karakter": [
            (x, (x[0] + 1, x[1], x[2])) for x in hasil if x[0] < 24
        ],
        "variasi bertambah": [
            (x, (x[0], x[1] + 1, x[2]))
            for x in hasil
            if (x[0], x[1] + 1, x[2]) in hasil
        ],
        "karakter cocok berkurang": [
            (x, (x[0], x[1], pilihan(x[0])[pilihan(x[0]).index(x[2]) - 1]))
            for x in hasil
            if x[2] > 0
        ],
    }
    for nama, daftar in pasangan.items():
        turun = sum(
            urutan(hasil[b]["kategori"]) < urutan(hasil[a]["kategori"])
            for a, b in daftar
        )
        skor = max(hasil[a]["skor"] - hasil[b]["skor"] for a, b in daftar)
        print(
            f"    {nama:<25}: {len(daftar)} pasangan, kategori turun {turun}, "
            f"penurunan skor terbesar {skor:.2f}"
        )


def baca_dataset(berkas):
    """Membaca password dan labelnya: 0 = Lemah, 1 = Sedang, 2 = Kuat."""
    data = {}
    with open(berkas, encoding="utf-8-sig", errors="replace", newline="") as f:
        ada_indeks = next(f).startswith("index,")
        for baris in f:
            if ada_indeks:
                baris = baris.partition(",")[2]
            teks, _, label = baris.rstrip("\r\n").rpartition(",")
            if teks and label in ("0", "1", "2"):
                if len(teks) > 1 and teks[0] == teks[-1] == '"':
                    teks = teks[1:-1].replace('""', '"')
                data[teks] = int(label)
    return data


def ambil_sampel_label(data):
    """500 password acak dari setiap label."""
    sampel = []
    for label in range(3):
        isi = sorted(p for p in data if data[p] == label)
        sampel += [(p, label) for p in random.Random(2026).sample(isi, 500)]
    return sampel


@lru_cache(maxsize=None)
def kategori_cepat(panjang, variasi, kemiripan):
    return inferensi(panjang, variasi, kemiripan)["kategori"]


def uji_k3(berkas):
    data = baca_dataset(berkas)
    for nama, isi in (
        ("sampel seimbang", ambil_sampel_label(data)),
        ("seluruh data", list(data.items())),
    ):
        silang = Counter(
            (
                TINGKAT[label],
                kategori_cepat(
                    min(len(p), PANJANG_MAKS), hitung_variasi(p), hitung_kemiripan(p)
                ),
            )
            for p, label in isi
        )
        sesuai = sum(silang[t, t] for t in TINGKAT)
        persen = sesuai / len(isi) * 100
        print(f"K3  {nama}: {sesuai} dari {len(isi)} sesuai label = {persen:.1f}%")
        for a in TINGKAT:
            print(f"    label {a:<6}", [silang[a, b] for b in TINGKAT])


def ambil_sampel(berkas):
    isi = set()
    with open(berkas, "rb") as f:
        for baris in f:
            try:
                teks = baris.rstrip(b"\r\n").decode("ascii")
            except UnicodeDecodeError:
                continue
            if 4 <= len(teks) <= 64 and all(32 <= ord(c) < 127 for c in teks):
                isi.add(teks)
    semua = sorted(isi)
    perancangan = random.Random(1).sample(semua, 3000)
    dipakai = set(perancangan)
    uji = random.Random(2026).sample([p for p in semua if p not in dipakai], 1000)
    return perancangan, uji


def uji_k4(berkas):
    from scipy.stats import spearmanr
    from zxcvbn import zxcvbn

    _, uji = ambil_sampel(berkas)
    bandingan = [zxcvbn(p) for p in uji]
    acuan = [
        "Lemah" if z["score"] <= 1 else "Sedang" if z["score"] == 2 else "Kuat"
        for z in bandingan
    ]
    tebakan = [float(z["guesses_log10"]) for z in bandingan]
    hasil = [nilai_password(p) for p in uji]
    beda = [urutan(h["kategori"]) - urutan(a) for h, a in zip(hasil, acuan)]
    rho = spearmanr([h["skor"] for h in hasil], tebakan).statistic
    print(f"K4  {len(uji)} password, korelasi Spearman {rho:.3f}")
    print(
        f"    lebih tinggi {sum(b > 0 for b in beda)}, "
        f"sama {beda.count(0)}, lebih rendah satu tingkat {beda.count(-1)}, "
        f"dua tingkat {beda.count(-2)}"
    )
    silang = Counter(zip(acuan, (h["kategori"] for h in hasil)))
    for a in TINGKAT:
        print(f"    zxcvbn {a:<6}", [silang[a, b] for b in TINGKAT])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Pengujian proyek fuzzy password")
    parser.add_argument("--dataset", help="lokasi berkas dataset berlabel (CSV)")
    parser.add_argument("--rockyou", help="lokasi berkas rockyou.txt")
    pilihan = parser.parse_args()
    uji_k1()
    uji_k2()
    if pilihan.dataset:
        uji_k3(pilihan.dataset)
    if pilihan.rockyou:
        uji_k4(pilihan.rockyou)
