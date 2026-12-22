/*
 * Mesin Fuzzy Mamdani untuk penilaian kekuatan password.
 * Porting dari fuzzy_engine.py (prototipe Python kelompok 3).
 * Parameter, aturan, dan cara hitung dibuat sama persis supaya hasil web = hasil Python.
 * Password hanya diproses di browser dan tidak pernah dikirim ke mana pun.
 */
(function (root) {
  "use strict";

  const COMMON_PASSWORDS = [
    "password", "password123", "123456", "12345678", "123456789",
    "qwerty", "qwerty123", "admin", "admin123", "welcome",
    "iloveyou", "abc123", "letmein", "monkey", "dragon",
    "rahasia", "sayang", "indonesia", "000000", "111111"
  ];

  // Parameter fungsi keanggotaan (sama dengan versi Python)
  const PARAMS = {
    panjang: {
      domain: [0, 64],
      sets: {
        pendek: { type: "trap", p: [0, 0, 6, 10] },
        sedang: { type: "tri", p: [8, 14, 20] },
        panjang: { type: "trap", p: [16, 22, 64, 64] }
      }
    },
    variasi: {
      domain: [0, 4],
      sets: {
        rendah: { type: "trap", p: [0, 0, 1, 2] },
        sedang: { type: "tri", p: [1, 2.5, 4] },
        tinggi: { type: "trap", p: [2.5, 4, 4, 4] }
      }
    },
    kemiripan: {
      domain: [0, 100],
      sets: {
        rendah: { type: "trap", p: [0, 0, 15, 40] },
        sedang: { type: "tri", p: [25, 50, 75] },
        tinggi: { type: "trap", p: [60, 80, 100, 100] }
      }
    },
    kekuatan: {
      domain: [0, 100],
      sets: {
        lemah: { type: "trap", p: [0, 0, 20, 45] },
        sedang: { type: "tri", p: [25, 50, 75] },
        kuat: { type: "trap", p: [55, 80, 100, 100] }
      }
    }
  };

  function clip01(v) { return Math.min(1, Math.max(0, v)); }

  // Sama dengan trimf di Python
  function trimf(x, abc) {
    const [a, b, c] = abc;
    let y = 0;
    if (b !== a) {
      if (x >= a && x <= b) y = (x - a) / (b - a);
    } else if (x === a) y = 1;
    if (c !== b) {
      if (x >= b && x <= c) y = Math.max(y, (c - x) / (c - b));
    } else if (x === c) y = 1;
    if (x === b) y = 1;
    return clip01(y);
  }

  // Sama dengan trapmf di Python
  function trapmf(x, abcd) {
    const [a, b, c, d] = abcd;
    let y = 0;
    if (b > a) {
      if (x >= a && x < b) y = (x - a) / (b - a);
    } else if (x === a) y = 1;
    if (x >= b && x <= c) y = 1;
    if (d > c) {
      if (x > c && x <= d) y = (d - x) / (d - c);
    } else if (x === d) y = 1;
    return clip01(y);
  }

  function mf(set, x) { return set.type === "tri" ? trimf(x, set.p) : trapmf(x, set.p); }

  function fuzzify(varName, x) {
    const out = {};
    for (const [name, set] of Object.entries(PARAMS[varName].sets)) out[name] = mf(set, x);
    return out;
  }

  // Porting difflib.SequenceMatcher(None, a, b).ratio() untuk string pendek (tanpa junk/autojunk)
  function sequenceRatio(a, b) {
    const A = Array.from(a), B = Array.from(b);
    const b2j = new Map();
    B.forEach((ch, j) => { if (!b2j.has(ch)) b2j.set(ch, []); b2j.get(ch).push(j); });

    function findLongestMatch(alo, ahi, blo, bhi) {
      let besti = alo, bestj = blo, bestsize = 0;
      let j2len = new Map();
      for (let i = alo; i < ahi; i++) {
        const newj2len = new Map();
        const js = b2j.get(A[i]) || [];
        for (const j of js) {
          if (j < blo) continue;
          if (j >= bhi) break;
          const k = (j2len.get(j - 1) || 0) + 1;
          newj2len.set(j, k);
          if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
        }
        j2len = newj2len;
      }
      while (besti > alo && bestj > blo && A[besti - 1] === B[bestj - 1]) { besti--; bestj--; bestsize++; }
      while (besti + bestsize < ahi && bestj + bestsize < bhi && A[besti + bestsize] === B[bestj + bestsize]) bestsize++;
      return [besti, bestj, bestsize];
    }

    let matches = 0;
    const queue = [[0, A.length, 0, B.length]];
    while (queue.length) {
      const [alo, ahi, blo, bhi] = queue.pop();
      const [i, j, k] = findLongestMatch(alo, ahi, blo, bhi);
      if (k) {
        matches += k;
        if (alo < i && blo < j) queue.push([alo, i, blo, j]);
        if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
      }
    }
    const total = A.length + B.length;
    return total ? (2 * matches) / total : 1;
  }

  function roundTo(v, d) {
    // pembulatan setara round() Python untuk keperluan tampilan
    const f = Math.pow(10, d);
    return Math.round((v + Number.EPSILON) * f) / f;
  }

  function similarityToCommon(password) {
    const candidate = password.toLowerCase();
    if (!candidate) return 100.0;
    let best = 0;
    for (const common of COMMON_PASSWORDS) best = Math.max(best, sequenceRatio(candidate, common) * 100);
    if (/^\d+$/.test(candidate) && ("0123456789".includes(candidate) || "9876543210".includes(candidate))) best = Math.max(best, 85);
    const chars = Array.from(candidate);
    if (new Set(chars).size <= 2 && chars.length >= 4) best = Math.max(best, 80);
    return roundTo(Math.min(best, 100), 2);
  }

  function countCharacterTypes(password) {
    const chars = Array.from(password);
    return [
      chars.some(c => /\p{Ll}/u.test(c)),
      chars.some(c => /\p{Lu}/u.test(c)),
      chars.some(c => /\p{Nd}/u.test(c)),
      chars.some(c => !/[\p{L}\p{N}]/u.test(c))
    ].filter(Boolean).length;
  }

  const LENGTH_NAMES = ["pendek", "sedang", "panjang"];
  const LEVEL_NAMES = ["rendah", "sedang", "tinggi"];
  const OUTPUT_X = Array.from({ length: 1001 }, (_, i) => i * 0.1);

  function ruleConsequent(li, vi, si) {
    const conceptual = li + vi + (2 - si);
    return conceptual <= 2 ? "lemah" : (conceptual <= 4 ? "sedang" : "kuat");
  }

  // Daftar lengkap 27 aturan (untuk ditampilkan)
  function allRules() {
    const rules = [];
    let n = 1;
    LENGTH_NAMES.forEach((l, li) => LEVEL_NAMES.forEach((v, vi) => LEVEL_NAMES.forEach((s, si) => {
      rules.push({ no: n++, panjang: l, variasi: v, kemiripan: s, output: ruleConsequent(li, vi, si) });
    })));
    return rules;
  }

  function trapz(y, x) {
    let s = 0;
    for (let i = 1; i < x.length; i++) s += (x[i] - x[i - 1]) * (y[i] + y[i - 1]) / 2;
    return s;
  }

  function fuzzyInference(length, variety, similarity) {
    const muL = fuzzify("panjang", length);
    const muV = fuzzify("variasi", variety);
    const muS = fuzzify("kemiripan", similarity);
    const outSets = PARAMS.kekuatan.sets;
    const outMu = {};
    for (const k of Object.keys(outSets)) outMu[k] = OUTPUT_X.map(x => mf(outSets[k], x));

    const aggregated = new Array(OUTPUT_X.length).fill(0);
    const fired = [];
    let no = 0;
    LENGTH_NAMES.forEach((l, li) => LEVEL_NAMES.forEach((v, vi) => LEVEL_NAMES.forEach((s, si) => {
      no++;
      const strength = Math.min(muL[l], muV[v], muS[s]);
      if (strength <= 0) return;
      const consequent = ruleConsequent(li, vi, si);
      const curve = outMu[consequent];
      for (let i = 0; i < aggregated.length; i++) aggregated[i] = Math.max(aggregated[i], Math.min(strength, curve[i]));
      fired.push({ no, panjang: l, variasi: v, kemiripan: s, alpha: strength, output: consequent });
    })));

    const area = trapz(aggregated, OUTPUT_X);
    const score = area > 0 ? trapz(OUTPUT_X.map((x, i) => x * aggregated[i]), OUTPUT_X) / area : 0;
    const category = score < 40 ? "Lemah" : (score < 70 ? "Sedang" : "Kuat");
    return {
      skor: roundTo(score, 2), skorMentah: score, kategori: category,
      derajatPanjang: muL, derajatVariasi: muV, derajatKemiripan: muS,
      aturanAktif: fired, outputX: OUTPUT_X, outputAgregasi: aggregated
    };
  }

  function evaluatePassword(password) {
    const length = Array.from(password).length;
    const variety = countCharacterTypes(password);
    const similarity = similarityToCommon(password);
    const r = fuzzyInference(length, variety, similarity);
    r.panjang = length;
    r.jumlahJenisKarakter = variety;
    r.kemiripan = similarity;
    return r;
  }

  const api = { PARAMS, COMMON_PASSWORDS, trimf, trapmf, mf, fuzzify, sequenceRatio,
    similarityToCommon, countCharacterTypes, fuzzyInference, evaluatePassword, allRules };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FuzzyPassword = api;
})(typeof window !== "undefined" ? window : globalThis);
