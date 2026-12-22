(function () {
  "use strict";
  const F = window.FuzzyPassword;
  const CFG = window.APP_CONFIG || {};
  const $ = id => document.getElementById(id);

  const SAMPLES = ["123456", "amin123", "AminKKN2026!", "B3rjalan_Pagi#72", "qwerty123", "R4nd0m!K0d3_83x"];
  const SET_COLORS = ["#3446c4", "#9b4dca", "#0f9b8e"];
  const OUT_COLORS = { lemah: "#d64545", sedang: "#d99a00", kuat: "#1f9d55" };
  const LABEL = { pendek: "Pendek", sedang: "Sedang", panjang: "Panjang", rendah: "Rendah", tinggi: "Tinggi", lemah: "Lemah", kuat: "Kuat" };

  const nf = (v, d) => Number(v).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
  const cap = s => LABEL[s] || s;

  let current = null;     // hasil evaluasi terakhir (tanpa password)
  let chosen = null;      // kategori pilihan pengguna
  let sentFor = null;     // penanda agar satu hasil tidak terkirim dua kali

  // ---------- grafik SVG ----------
  function svgEl(tag, attrs, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function makeAxes(svg, W, H, P, dom, ticks) {
    const [d0, d1] = dom;
    const sx = x => P.l + (x - d0) / (d1 - d0) * (W - P.l - P.r);
    const sy = y => H - P.b - y * (H - P.t - P.b);
    svg.appendChild(svgEl("line", { x1: P.l, y1: sy(0), x2: W - P.r, y2: sy(0), stroke: "currentColor", "stroke-opacity": .35 }));
    svg.appendChild(svgEl("line", { x1: P.l, y1: sy(0), x2: P.l, y2: sy(1), stroke: "currentColor", "stroke-opacity": .35 }));
    [0, 0.5, 1].forEach(t => {
      svg.appendChild(svgEl("text", { x: P.l - 6, y: sy(t) + 4, "text-anchor": "end", "font-size": 10, fill: "currentColor", "fill-opacity": .6 }, nf(t, t % 1 ? 1 : 0)));
      if (t > 0) svg.appendChild(svgEl("line", { x1: P.l, y1: sy(t), x2: W - P.r, y2: sy(t), stroke: "currentColor", "stroke-opacity": .08 }));
    });
    ticks.forEach(t => svg.appendChild(svgEl("text", { x: sx(t), y: H - P.b + 14, "text-anchor": "middle", "font-size": 10, fill: "currentColor", "fill-opacity": .6 }, nf(t, t % 1 ? 1 : 0))));
    return { sx, sy };
  }

  function curvePoints(set, dom, sx, sy, n) {
    const pts = [];
    const brk = new Set(set.p.filter(v => v >= dom[0] && v <= dom[1]));
    for (let i = 0; i <= n; i++) brk.add(dom[0] + (dom[1] - dom[0]) * i / n);
    [...brk].sort((a, b) => a - b).forEach(x => pts.push(`${sx(x).toFixed(1)},${sy(F.mf(set, x)).toFixed(1)}`));
    return pts.join(" ");
  }

  function drawMF(container, varName, value, ticks) {
    const W = 320, H = 170, P = { l: 30, r: 10, t: 12, b: 26 };
    const def = F.PARAMS[varName];
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Grafik fungsi keanggotaan " + varName });
    const { sx, sy } = makeAxes(svg, W, H, P, def.domain, ticks);
    Object.entries(def.sets).forEach(([name, set], i) => {
      svg.appendChild(svgEl("polyline", { points: curvePoints(set, def.domain, sx, sy, 200), fill: "none", stroke: SET_COLORS[i], "stroke-width": 2 }));
    });
    const v = Math.min(Math.max(value, def.domain[0]), def.domain[1]);
    svg.appendChild(svgEl("line", { x1: sx(v), y1: sy(0), x2: sx(v), y2: sy(1.02), stroke: "currentColor", "stroke-width": 1.5, "stroke-dasharray": "4 3" }));
    Object.entries(def.sets).forEach(([name, set], i) => {
      const mu = F.mf(set, v);
      if (mu > 0) svg.appendChild(svgEl("circle", { cx: sx(v), cy: sy(mu), r: 4, fill: SET_COLORS[i], stroke: "#fff", "stroke-width": 1.5 }));
    });
    container.replaceChildren(svg);
  }

  function drawOutput(container, r) {
    const W = 760, H = 230, P = { l: 34, r: 14, t: 14, b: 28 };
    const def = F.PARAMS.kekuatan;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Grafik komposisi aturan dan centroid" });
    const { sx, sy } = makeAxes(svg, W, H, P, def.domain, [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    Object.entries(def.sets).forEach(([name, set]) => {
      svg.appendChild(svgEl("polyline", { points: curvePoints(set, def.domain, sx, sy, 200), fill: "none", stroke: OUT_COLORS[name], "stroke-width": 1.5, "stroke-opacity": .55, "stroke-dasharray": "5 4" }));
      const mid = set.type === "tri" ? set.p[1] : (set.p[1] + set.p[2]) / 2;
      svg.appendChild(svgEl("text", { x: sx(mid), y: sy(1) - 2, "text-anchor": "middle", "font-size": 11, fill: OUT_COLORS[name], "font-weight": 700 }, cap(name)));
    });
    // daerah hasil komposisi MAX
    const xs = r.outputX, ys = r.outputAgregasi;
    let d = `M ${sx(xs[0])} ${sy(0)}`;
    for (let i = 0; i < xs.length; i += 2) d += ` L ${sx(xs[i]).toFixed(1)} ${sy(ys[i]).toFixed(1)}`;
    d += ` L ${sx(xs[xs.length - 1])} ${sy(ys[ys.length - 1])} L ${sx(xs[xs.length - 1])} ${sy(0)} Z`;
    svg.appendChild(svgEl("path", { d, fill: "#3446c4", "fill-opacity": .28, stroke: "#3446c4", "stroke-width": 2 }));
    // centroid
    const z = r.skorMentah;
    svg.appendChild(svgEl("line", { x1: sx(z), y1: sy(0), x2: sx(z), y2: sy(1), stroke: "currentColor", "stroke-width": 2 }));
    const right = z <= 70;
    svg.appendChild(svgEl("text", { x: sx(z) + (right ? 8 : -8), y: sy(0.92), "text-anchor": right ? "start" : "end", "font-size": 13, "font-weight": 700, fill: "currentColor" }, `z* = ${nf(r.skor, 2)}`));
    container.replaceChildren(svg);
  }

  // ---------- tampilan ----------
  function muList(el, mu) {
    el.replaceChildren(...Object.entries(mu).map(([k, v], i) => {
      const row = document.createElement("div");
      row.innerHTML = `<span style="color:${SET_COLORS[i]}">μ${cap(k)}</span>${v > 0 ? "<b>" : "<span>"}${nf(v, 4)}${v > 0 ? "</b>" : "</span>"}`;
      return row;
    }));
  }

  function closestCommon(pw) {
    const c = pw.toLowerCase();
    let best = { name: "-", score: -1 };
    F.COMMON_PASSWORDS.forEach(p => { const s = F.sequenceRatio(c, p) * 100; if (s > best.score) best = { name: p, score: s }; });
    return best.name;
  }

  function renderFeatures(pw, r) {
    const chars = Array.from(pw);
    const types = [
      ["huruf kecil", chars.some(c => /\p{Ll}/u.test(c))],
      ["huruf besar", chars.some(c => /\p{Lu}/u.test(c))],
      ["angka", chars.some(c => /\p{Nd}/u.test(c))],
      ["simbol", chars.some(c => !/[\p{L}\p{N}]/u.test(c))]
    ];
    $("features").innerHTML = `
      <div class="feat"><p class="k">Panjang password</p><p class="v">${r.panjang}</p><p class="d">karakter (semesta 0–64)</p></div>
      <div class="feat"><p class="k">Variasi jenis karakter</p><p class="v">${r.jumlahJenisKarakter} <small>dari 4</small></p>
        <div class="chips">${types.map(([n, on]) => `<span class="chip${on ? " on" : ""}">${n}</span>`).join("")}</div></div>
      <div class="feat"><p class="k">Kemiripan dengan password umum</p><p class="v">${nf(r.kemiripan, 2)}%</p><p class="d">paling mirip: <code>${closestCommon(pw)}</code></p></div>`;
  }

  function renderRules(r) {
    const tb = $("firedTable").querySelector("tbody");
    tb.innerHTML = r.aturanAktif.map(a => `<tr><td>R${a.no}</td><td>${cap(a.panjang)}</td><td>${cap(a.variasi)}</td><td>${cap(a.kemiripan)}</td>
      <td class="out-${a.output}">${cap(a.output)}</td><td>min(${nf(r.derajatPanjang[a.panjang], 4)}; ${nf(r.derajatVariasi[a.variasi], 4)}; ${nf(r.derajatKemiripan[a.kemiripan], 4)}) = <b>${nf(a.alpha, 4)}</b></td></tr>`).join("");
    const active = new Set(r.aturanAktif.map(a => a.no));
    $("allRules").querySelector("tbody").innerHTML = F.allRules().map(x => `<tr class="${active.has(x.no) ? "active" : ""}"><td>R${x.no}</td><td>${cap(x.panjang)}</td><td>${cap(x.variasi)}</td><td>${cap(x.kemiripan)}</td><td class="out-${x.output}">${cap(x.output)}</td></tr>`).join("");
  }

  function update() {
    const pw = $("pw").value;
    if (!pw) { $("result").hidden = true; $("steps").hidden = true; current = null; return; }
    const r = F.evaluatePassword(pw);
    $("result").hidden = false; $("steps").hidden = false;
    $("scoreVal").textContent = nf(r.skor, 2);
    const badge = $("catBadge"); badge.textContent = r.kategori; badge.className = "badge " + r.kategori;
    $("meterPin").style.left = Math.min(100, Math.max(0, r.skor)) + "%";
    renderFeatures(pw, r);
    drawMF($("chartPanjang"), "panjang", r.panjang, [0, 8, 16, 32, 48, 64]); muList($("muPanjang"), r.derajatPanjang);
    drawMF($("chartVariasi"), "variasi", r.jumlahJenisKarakter, [0, 1, 2, 3, 4]); muList($("muVariasi"), r.derajatVariasi);
    drawMF($("chartKemiripan"), "kemiripan", r.kemiripan, [0, 25, 50, 75, 100]); muList($("muKemiripan"), r.derajatKemiripan);
    renderRules(r);
    drawOutput($("chartOutput"), r);
    $("centroidText").innerHTML = `Centroid z* = <b>${nf(r.skor, 2)}</b>, sehingga kategori kekuatan password adalah <b>${r.kategori}</b> (Lemah &lt; 40, Sedang 40 sampai &lt; 70, Kuat ≥ 70).`;
    current = {
      panjang: r.panjang, jumlah_jenis_karakter: r.jumlahJenisKarakter, kemiripan: r.kemiripan,
      skor: r.skor, kategori_sistem: r.kategori, jumlah_aturan_aktif: r.aturanAktif.length
    };
    resetChoice();
  }

  // ---------- penilaian pengguna (Supabase) ----------
  const dbReady = () => !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  function sourceLabel() {
    const h = location.hostname;
    return (!h || h === "localhost" || h === "127.0.0.1" || h.endsWith(".local")) ? "lokal" : "online";
  }
  function resetChoice() {
    chosen = null; sentFor = null;
    document.querySelectorAll("#choice button").forEach(b => b.classList.remove("sel"));
    $("sendBtn").disabled = true;
    $("sendStatus").textContent = dbReady()
      ? "Yang disimpan hanya angka fitur, skor, kategori sistem, dan pilihanmu. Password tidak ikut disimpan."
      : "Database belum terhubung, jadi penilaian belum bisa dikirim. Perhitungan fuzzy tetap berjalan normal.";
  }
  document.querySelectorAll("#choice button").forEach(b => b.addEventListener("click", () => {
    chosen = b.dataset.cat;
    document.querySelectorAll("#choice button").forEach(x => x.classList.toggle("sel", x === b));
    $("sendBtn").disabled = !dbReady() || !current || sentFor === current;
  }));
  $("sendBtn").addEventListener("click", async () => {
    if (!current || !chosen || !dbReady()) return;
    const payload = Object.assign({}, current, { kategori_pengguna: chosen, sesuai: chosen === current.kategori_sistem, sumber: sourceLabel() });
    $("sendBtn").disabled = true; $("sendStatus").textContent = "Mengirim...";
    try {
      const res = await fetch(`${CFG.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${CFG.TABLE}`, {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json", apikey: CFG.SUPABASE_ANON_KEY, Prefer: "return=minimal" },
          CFG.SUPABASE_ANON_KEY.startsWith("eyJ") ? { Authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}` } : {}),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(res.status + " " + (await res.text()).slice(0, 200));
      sentFor = current;
      $("sendStatus").textContent = "Terima kasih, penilaianmu sudah tersimpan.";
    } catch (e) {
      $("sendBtn").disabled = false;
      $("sendStatus").textContent = "Gagal mengirim (" + e.message + "). Coba lagi.";
    }
  });

  // ---------- input ----------
  $("pw").addEventListener("input", update);
  $("toggle").addEventListener("click", () => {
    const show = $("pw").type === "password";
    $("pw").type = show ? "text" : "password";
    $("toggle").textContent = show ? "Sembunyikan" : "Tampilkan";
  });
  $("sampleList").replaceChildren(...SAMPLES.map(s => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = s;
    b.addEventListener("click", () => { $("pw").value = s; update(); });
    return b;
  }));
  resetChoice();
})();
