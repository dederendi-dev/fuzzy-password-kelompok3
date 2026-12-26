/*
 * Mesin Fuzzy Mamdani untuk menentukan tingkat kekuatan password.
 * Parameter, 27 aturan, dan cara hitungnya sama dengan python/fuzzy_engine.py.
 * Tahapan: pembentukan himpunan fuzzy, implikasi MIN, komposisi MAX,
 * dan penegasan centroid.
 * Password hanya diproses di browser dan tidak pernah dikirim ke mana pun.
 */
(function (root) {
  "use strict";
  const DAFTAR =
    typeof module !== "undefined" && module.exports
      ? require("./password-umum.js")
      : root.PASSWORD_UMUM;
  const PASSWORD_UMUM = new Set(DAFTAR);
  const BAGIAN_MIN = 5;
  const BAGIAN_MAKS = Math.max(...DAFTAR.map((p) => p.length));
  const PANJANG_MAKS = 16,
    BATAS_SEDANG = 37.5,
    BATAS_KUAT = 62.5;
  const HURUF_ASLI = {
    4: "a",
    "@": "a",
    3: "e",
    1: "i",
    "!": "i",
    0: "o",
    5: "s",
    $: "s",
    7: "t",
  };

  // Himpunan fuzzy: linear turun (a, b), segitiga (a, b, c), linear naik (a, b)
  const PARAMS = {
    panjang: {
      domain: [0, 16],
      sets: {
        pendek: { type: "turun", p: [7, 10] },
        sedang: { type: "segitiga", p: [7, 10, 15] },
        panjang: { type: "naik", p: [10, 15] },
      },
    },
    variasi: {
      domain: [1, 4],
      sets: {
        rendah: { type: "turun", p: [1, 2.5] },
        sedang: { type: "segitiga", p: [1, 2.5, 4] },
        tinggi: { type: "naik", p: [2.5, 4] },
      },
    },
    kemiripan: {
      domain: [0, 100],
      sets: {
        rendah: { type: "turun", p: [25, 50] },
        sedang: { type: "segitiga", p: [25, 50, 75] },
        tinggi: { type: "naik", p: [50, 75] },
      },
    },
    kekuatan: {
      domain: [0, 100],
      sets: {
        lemah: { type: "turun", p: [25, 50] },
        sedang: { type: "segitiga", p: [25, 50, 75] },
        kuat: { type: "naik", p: [50, 75] },
      },
    },
  };

  const batasi = (v) => Math.min(1, Math.max(0, v));
  const linearTurun = (x, a, b) => batasi((b - x) / (b - a));
  const linearNaik = (x, a, b) => batasi((x - a) / (b - a));
  const segitiga = (x, a, b, c) => Math.min(linearNaik(x, a, b), linearTurun(x, b, c));
  const FUNGSI = { turun: linearTurun, naik: linearNaik, segitiga };
  const mf = (set, x) => FUNGSI[set.type](x, ...set.p);

  function fuzzify(varName, x) {
    const out = {};
    for (const [name, set] of Object.entries(PARAMS[varName].sets))
      out[name] = mf(set, x);
    return out;
  }

  // Jumlah terbanyak karakter yang menjadi bagian password umum, tanpa tumpang tindih
  function cocokkan(chars) {
    const n = chars.length,
      best = new Array(n + 1).fill(0),
      from = new Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      best[i] = best[i - 1];
      for (let k = BAGIAN_MIN; k <= Math.min(i, BAGIAN_MAKS); k++) {
        if (
          best[i - k] + k > best[i] &&
          PASSWORD_UMUM.has(chars.slice(i - k, i).join(""))
        ) {
          best[i] = best[i - k] + k;
          from[i] = k;
        }
      }
    }
    const bagian = [];
    for (let i = n; i > 0;) {
      if (from[i]) {
        bagian.unshift(chars.slice(i - from[i], i).join(""));
        i -= from[i];
      } else i--;
    }
    return { jumlah: best[n], bagian };
  }

  function similarityToCommon(password) {
    const kecil = Array.from(password.toLowerCase());
    const a = cocokkan(kecil),
      b = cocokkan(kecil.map((c) => HURUF_ASLI[c] || c));
    const hasil = b.jumlah > a.jumlah ? b : a;
    return {
      persen: (hasil.jumlah / Array.from(password).length) * 100,
      bagian: hasil.bagian,
    };
  }

  function characterTypes(password) {
    const chars = Array.from(password);
    return [
      chars.some((c) => /\p{Ll}/u.test(c)),
      chars.some((c) => /\p{Lu}/u.test(c)),
      chars.some((c) => /\p{Nd}/u.test(c)),
      chars.some((c) => !/[\p{L}\p{N}]/u.test(c)),
    ];
  }

  const LENGTH_NAMES = ["pendek", "sedang", "panjang"];
  const LEVEL_NAMES = ["rendah", "sedang", "tinggi"];
  const OUTPUT_X = Array.from({ length: 1001 }, (_, i) => i / 10);

  function ruleConsequent(p, v, k) {
    if (p === 0 || k === 2) return "lemah"; // Pendek, atau sangat mirip password umum
    if (p === 2 && k === 0) return "kuat"; // Panjang dan tidak mirip password umum
    const nilai = p + v + (2 - k);
    return nilai <= 2 ? "lemah" : nilai <= 4 ? "sedang" : "kuat";
  }

  const RULES = [];
  LENGTH_NAMES.forEach((l, p) =>
    LEVEL_NAMES.forEach((v, j) =>
      LEVEL_NAMES.forEach((s, k) => {
        RULES.push({
          no: RULES.length + 1,
          panjang: l,
          variasi: v,
          kemiripan: s,
          output: ruleConsequent(p, j, k),
        });
      }),
    ),
  );

  function trapz(y) {
    let s = 0;
    for (let i = 1; i < y.length; i++)
      s += ((OUTPUT_X[i] - OUTPUT_X[i - 1]) * (y[i] + y[i - 1])) / 2;
    return s;
  }
  const roundTo = (v, d) => Math.round((v + Number.EPSILON) * 10 ** d) / 10 ** d;
  const kategori = (skor) =>
    skor < BATAS_SEDANG ? "Lemah" : skor < BATAS_KUAT ? "Sedang" : "Kuat";

  function fuzzyInference(length, variety, similarity) {
    const muL = fuzzify("panjang", Math.min(length, PANJANG_MAKS));
    const muV = fuzzify("variasi", variety);
    const muS = fuzzify("kemiripan", similarity);
    const aggregated = new Array(OUTPUT_X.length).fill(0);
    const fired = [];
    for (const r of RULES) {
      // alfa-predikat dan fungsi implikasi MIN
      const alpha = Math.min(muL[r.panjang], muV[r.variasi], muS[r.kemiripan]);
      if (alpha <= 0) continue;
      const set = PARAMS.kekuatan.sets[r.output];
      // komposisi aturan MAX
      for (let i = 0; i < aggregated.length; i++)
        aggregated[i] = Math.max(aggregated[i], Math.min(alpha, mf(set, OUTPUT_X[i])));
      fired.push(Object.assign({ alpha }, r));
    }
    // penegasan centroid
    const score = trapz(OUTPUT_X.map((x, i) => x * aggregated[i])) / trapz(aggregated);
    return {
      skor: roundTo(score, 2),
      skorMentah: score,
      kategori: kategori(score),
      derajatPanjang: muL,
      derajatVariasi: muV,
      derajatKemiripan: muS,
      aturanAktif: fired,
      outputX: OUTPUT_X,
      outputAgregasi: aggregated,
    };
  }

  function evaluatePassword(password) {
    const length = Array.from(password).length;
    const types = characterTypes(password);
    const variety = types.filter(Boolean).length;
    const sim = similarityToCommon(password);
    const r = fuzzyInference(length, variety, sim.persen);
    return Object.assign(r, {
      panjang: length,
      jenisKarakter: types,
      jumlahJenisKarakter: variety,
      kemiripan: roundTo(sim.persen, 2),
      kemiripanMentah: sim.persen,
      bagianCocok: sim.bagian,
    });
  }

  const api = {
    PARAMS,
    RULES,
    PANJANG_MAKS,
    mf,
    fuzzify,
    similarityToCommon,
    characterTypes,
    fuzzyInference,
    evaluatePassword,
    allRules: () => RULES,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FuzzyPassword = api;
})(typeof window !== "undefined" ? window : globalThis);
