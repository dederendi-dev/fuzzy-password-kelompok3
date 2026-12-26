"""Menjalankan penilaian password lewat terminal."""

import argparse
from getpass import getpass
from fuzzy_engine import ATURAN, nilai_password

CONTOH = ["123456", "Admin-kampus", "B3rjalan_Pagi#72"]


def angka(x, desimal=2):
    return f"{x:.{desimal}f}".replace(".", ",")


def kalimat(p, v, k, hasil):
    return (
        f"IF Panjang {p.upper()} AND Variasi {v.upper()} AND Kemiripan {k.upper()} "
        f"THEN Kekuatan {hasil.upper()}"
    )


def tampilkan(password):
    h = nilai_password(password)
    print("\nNilai input (crisp)")
    print(f"  Panjang   : {h['panjang']} karakter")
    print(f"  Variasi   : {h['variasi']} jenis karakter")
    print(f"  Kemiripan : {angka(h['kemiripan'])} %")
    print("Fuzzifikasi")
    for label, kunci in [
        ("Panjang", "mu_panjang"),
        ("Variasi", "mu_variasi"),
        ("Kemiripan", "mu_kemiripan"),
    ]:
        isi = "; ".join(f"{n} = {angka(m, 4)}" for n, m in h[kunci].items())
        print(f"  {label:<10}: {isi}")
    print("Aturan yang aktif (implikasi MIN)")
    for a in h["aturan_aktif"]:
        print(
            f"  R{a['no']:<2} "
            + kalimat(a["panjang"], a["variasi"], a["kemiripan"], a["keluaran"])
            + f" (alfa = {angka(a['alfa'], 4)})"
        )
    print("Komposisi MAX dan defuzzifikasi centroid")
    print(f"  Skor      : {angka(h['skor'])}")
    print(f"  Kategori  : {h['kategori']}")


def main():
    parser = argparse.ArgumentParser(
        description="Tingkat kekuatan password - Fuzzy Mamdani"
    )
    parser.add_argument(
        "--contoh", action="store_true", help="jalankan tiga contoh password"
    )
    parser.add_argument(
        "--aturan", action="store_true", help="tampilkan 27 aturan fuzzy"
    )
    pilihan = parser.parse_args()
    if pilihan.aturan:
        for no, (p, v, k, hasil) in enumerate(ATURAN, start=1):
            print(f"R{no:<2} " + kalimat(p, v, k, hasil))
        return
    if pilihan.contoh:
        for password in CONTOH:
            print(f"\n=== Password uji: {password} ===", end="")
            tampilkan(password)
        return
    password = getpass("Masukkan password (tidak terlihat saat diketik): ")
    while not password:
        print("Password tidak boleh kosong.")
        password = getpass("Masukkan password (tidak terlihat saat diketik): ")
    tampilkan(password)


if __name__ == "__main__":
    main()
