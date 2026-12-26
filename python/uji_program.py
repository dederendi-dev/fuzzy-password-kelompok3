"""
Pengujian program terhadap empat kriteria keberhasilan.

  python uji_program.py                    -> K1 (hitungan manual), K2, dan K3
  python uji_program.py --rockyou BERKAS   -> ditambah K4 (pembanding zxcvbn)

BERKAS adalah rockyou.txt dari repositori SecLists. Isinya data bocor, jadi tidak
disertakan di sini. Sampel bisa dibuat ulang karena benih acaknya tetap.
"""
import argparse
import csv
import random
from collections import Counter
from fractions import Fraction
from fuzzy_engine import ATURAN, inferensi, nilai_password

TINGKAT = ["Lemah", "Sedang", "Kuat"]


# ---------- hitungan pembanding: luas dan momen tiap daerah (eksak) ----------
def garis_manual(alfa):
    """Titik-titik sudut daerah hasil komposisi, alfa = nilai tertinggi tiap keluaran."""
    bentuk = {"Lemah": [(0, 1), (25, 1), (50, 0)], "Sedang": [(25, 0), (50, 1), (75, 0)],
              "Kuat": [(50, 0), (75, 1), (100, 1)]}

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

    def turun(x, a, b): return max(Fraction(0), min(Fraction(1), (b - x) / (b - a)))
    def naik(x, a, b): return max(Fraction(0), min(Fraction(1), (x - a) / (b - a)))
    s = Fraction(5, 2)
    mp = {"Pendek": turun(p, 7, 10), "Sedang": min(naik(p, 7, 10), turun(p, 10, 15)), "Panjang": naik(p, 10, 15)}
    mv = {"Rendah": turun(v, 1, s), "Sedang": min(naik(v, 1, s), turun(v, s, 4)), "Tinggi": naik(v, s, 4)}
    mk = {"Rendah": turun(k, 25, 50), "Sedang": min(naik(k, 25, 50), turun(k, 50, 75)), "Tinggi": naik(k, 50, 75)}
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
    selisih = [abs(inferensi(n, v, c / n * 100)["skor"] - float(centroid_manual(n, v, Fraction(100 * c, n))))
               for n in range(1, 21) for v in range(1, 5) for c in range(0, n + 1)]
    print(f"K1  {len(selisih)} kombinasi input, selisih terbesar {max(selisih):.5f}")


def uji_k2():
    peta = {a[:3]: a[3] for a in ATURAN}
    print(f"K2  jumlah aturan {len(ATURAN)}, kombinasi berbeda {len(peta)}, keluaran {dict(Counter(peta.values()))}")
    kemiripan = [i * 0.5 for i in range(201)]
    hasil = {(n, v, k): inferensi(n, v, k) for n in range(1, 17) for v in range(1, 5) for k in kemiripan}
    urut = {t: i for i, t in enumerate(TINGKAT)}
    pasangan = {
        "panjang bertambah": [((n, v, k), (n + 1, v, k)) for n in range(1, 16) for v in range(1, 5) for k in kemiripan],
        "variasi bertambah": [((n, v, k), (n, v + 1, k)) for n in range(1, 17) for v in range(1, 4) for k in kemiripan],
        "kemiripan berkurang": [((n, v, kemiripan[i + 1]), (n, v, kemiripan[i]))
                                for n in range(1, 17) for v in range(1, 5) for i in range(200)],
    }
    for nama, daftar in pasangan.items():
        turun = sum(urut[hasil[b]["kategori"]] < urut[hasil[a]["kategori"]] for a, b in daftar)
        skor = max(hasil[a]["skor"] - hasil[b]["skor"] for a, b in daftar)
        print(f"    {nama:<20}: {len(daftar)} pasangan, kategori turun {turun}, penurunan skor terbesar {skor:.2f}")


def uji_k3():
    with open("data/skenario.csv", encoding="utf-8", newline="") as f:
        daftar = list(csv.DictReader(f))
    sesuai = 0
    for i, d in enumerate(daftar, start=1):
        h = nilai_password(d["password"])
        cocok = h["kategori"] == d["harapan"]
        sesuai += cocok
        print(f"    {i:>2} {d['password']:<26} p={h['panjang']:<3} v={h['variasi']} k={h['kemiripan']:6.2f} "
              f"skor={h['skor']:5.2f} {h['kategori']:<6} harapan={d['harapan']:<6} {'sesuai' if cocok else 'TIDAK'}")
    print(f"K3  {sesuai} dari {len(daftar)} sesuai = {sesuai / len(daftar) * 100:.1f}%")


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
    acuan = ["Lemah" if z["score"] <= 1 else "Sedang" if z["score"] == 2 else "Kuat" for z in bandingan]
    tebakan = [float(z["guesses_log10"]) for z in bandingan]
    hasil = [nilai_password(p) for p in uji]
    urut = {t: i for i, t in enumerate(TINGKAT)}
    beda = [urut[h["kategori"]] - urut[a] for h, a in zip(hasil, acuan)]
    print(f"K4  {len(uji)} password, korelasi Spearman {spearmanr([h['skor'] for h in hasil], tebakan).statistic:.3f}")
    print(f"    lebih tinggi {sum(b > 0 for b in beda)}, sama {sum(b == 0 for b in beda)}, "
          f"lebih rendah satu tingkat {sum(b == -1 for b in beda)}, dua tingkat {sum(b == -2 for b in beda)}")
    silang = Counter(zip(acuan, (h["kategori"] for h in hasil)))
    for a in TINGKAT:
        print(f"    zxcvbn {a:<6}", [silang[a, b] for b in TINGKAT])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Pengujian proyek fuzzy password")
    parser.add_argument("--rockyou", help="lokasi berkas rockyou.txt")
    pilihan = parser.parse_args()
    uji_k1()
    uji_k2()
    uji_k3()
    if pilihan.rockyou:
        uji_k4(pilihan.rockyou)
