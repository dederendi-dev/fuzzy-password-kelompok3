(function () {
  "use strict";
  const F = window.FuzzyPassword;
  const L = window.Liquid;
  const CFG = window.APP_CONFIG || {};
  const $ = id => document.getElementById(id);
  const root = document.documentElement;

  const SAMPLES = ["123456", "amin123", "AminKKN2026!", "B3rjalan_Pagi#72", "qwerty123", "R4nd0m!K0d3_83x"];
  const SET_COLORS = ["var(--s1)", "var(--s2)", "var(--s3)"];
  const OUT_COLORS = { lemah: "var(--lemah)", sedang: "var(--sedang)", kuat: "var(--kuat)" };
  const LABEL = { pendek: "Pendek", sedang: "Sedang", panjang: "Panjang", rendah: "Rendah", tinggi: "Tinggi", lemah: "Lemah", kuat: "Kuat" };

  const formats = {};
  const nf = (v, d) => (formats[d] = formats[d] || new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })).format(Number(v));
  const cap = s => LABEL[s] || s;
  const lerp = (a, b, t) => a + (b - a) * t;

  let current = null;     // hasil evaluasi terakhir (tanpa password)
  let chosen = null;      // kategori pilihan pengguna
  let sentFor = null;     // penanda agar satu hasil tidak terkirim dua kali

  // ---------- grafik SVG ----------
  function svgEl(tag, attrs, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "stroke" || k === "fill") el.style[k] = v; else el.setAttribute(k, v);
    }
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function makeAxes(svg, W, H, P, dom, ticks) {
    const [d0, d1] = dom;
    const sx = x => P.l + (x - d0) / (d1 - d0) * (W - P.l - P.r);
    const sy = y => H - P.b - y * (H - P.t - P.b);
    [0, 0.5, 1].forEach(t => {
      svg.appendChild(svgEl("line", { x1: P.l, y1: sy(t), x2: W - P.r, y2: sy(t), class: t ? "grid" : "axis" }));
      svg.appendChild(svgEl("text", { x: P.l - 7, y: sy(t) + 4, "text-anchor": "end" }, nf(t, t % 1 ? 1 : 0)));
    });
    ticks.forEach(t => svg.appendChild(svgEl("text", { x: sx(t), y: H - P.b + 18, "text-anchor": "middle" }, nf(t, t % 1 ? 1 : 0))));
    return { sx, sy };
  }

  function curvePoints(set, dom, sx, sy, n) {
    const pts = [];
    const brk = new Set(set.p.filter(v => v >= dom[0] && v <= dom[1]));
    for (let i = 0; i <= n; i++) brk.add(dom[0] + (dom[1] - dom[0]) * i / n);
    [...brk].sort((a, b) => a - b).forEach(x => pts.push(`${sx(x).toFixed(1)},${sy(F.mf(set, x)).toFixed(1)}`));
    return pts.join(" ");
  }
  const peakOf = set => set.type === "tri" ? set.p[1] : (set.p[1] + set.p[2]) / 2;

  // Grafik keanggotaan: penanda meluncur ke nilai baru, angka akhirnya tetap angka asli dari mesin fuzzy.
  class MemberChart {
    constructor(box, list, varName, ticks) {
      Object.assign(this, { box, list, varName, ticks, def: F.PARAMS[varName], names: Object.keys(F.PARAMS[varName].sets) });
      this.x = new L.Spring(this.def.domain[0], 120, 19);
      this.list.replaceChildren(...this.names.map((k, i) => {
        const row = document.createElement("div");
        row.innerHTML = `<span class="n" style="color:${SET_COLORS[i]}">μ${cap(k)}</span><span class="val"></span>`;
        return row;
      }));
      this.width = 0;
      new ResizeObserver(() => this.build()).observe(box);
    }
    build() {
      const W = Math.round(this.box.clientWidth);
      if (!W || W === this.width) return;
      this.width = W;
      const H = 206, P = { l: 30, r: 10, t: 30, b: 28 }, dom = this.def.domain;
      const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": "Grafik fungsi keanggotaan " + this.varName });
      const { sx, sy } = makeAxes(svg, W, H, P, dom, this.ticks);
      this.sx = sx; this.sy = sy;
      let edge = P.l - 12;
      Object.entries(this.def.sets).forEach(([name, set], i) => {
        svg.appendChild(svgEl("polyline", { points: curvePoints(set, dom, sx, sy, 200), class: "curve draw", pathLength: 1, "stroke-dasharray": 1, stroke: SET_COLORS[i] }));
        const half = cap(name).length * 3.8;
        const x = Math.min(W - P.r - half, Math.max(edge + half, sx(peakOf(set))));
        edge = x + half + 9;
        svg.appendChild(svgEl("text", { x, y: 15, "text-anchor": "middle", class: "name", fill: SET_COLORS[i] }, cap(name)));
      });
      this.probe = svg.appendChild(svgEl("line", { y1: sy(0), y2: sy(1.04), class: "probe" }));
      this.dots = this.names.map((n, i) => svg.appendChild(svgEl("circle", { r: 6, class: "dot", fill: SET_COLORS[i] })));
      this.box.replaceChildren(svg);
      this.paint();
    }
    set(value, mu) {
      this.mu = mu;
      this.x.set(Math.min(Math.max(value, this.def.domain[0]), this.def.domain[1]));
    }
    paint() {
      const v = this.x.value, settled = this.x.resting;
      const now = this.names.map(n => settled && this.mu ? this.mu[n] : F.mf(this.def.sets[n], v));
      this.names.forEach((n, i) => {
        const row = this.list.children[i], text = nf(now[i], 4), val = row.lastElementChild;
        if (val.textContent !== text) val.textContent = text;
        row.classList.toggle("on", now[i] > 0);
      });
      if (!this.probe) return;
      const x = this.sx(v);
      this.probe.setAttribute("x1", x); this.probe.setAttribute("x2", x);
      this.dots.forEach((d, i) => {
        d.setAttribute("cx", x); d.setAttribute("cy", this.sy(now[i]));
        d.style.opacity = now[i] > 0 ? 1 : 0;
      });
    }
    frame(dt) { if (!this.x.step(dt)) return false; this.paint(); return true; }
  }

  class OutputChart {
    constructor(box) {
      this.box = box; this.width = 0; this.t = new L.Spring(1, 110, 21); this.z = new L.Spring(50, 90, 14);
      new ResizeObserver(() => this.build()).observe(box);
    }
    build() {
      const W = Math.round(this.box.clientWidth);
      if (!W || W === this.width) return;
      this.width = W;
      const small = W < 560, H = small ? 250 : 320, P = { l: 32, r: small ? 12 : 18, t: 34, b: 30 }, def = F.PARAMS.kekuatan;
      const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": "Grafik komposisi aturan dan centroid" });
      const { sx, sy } = makeAxes(svg, W, H, P, def.domain, small ? [0, 20, 40, 60, 80, 100] : [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
      this.sx = sx; this.sy = sy;
      Object.entries(def.sets).forEach(([name, set]) => {
        svg.appendChild(svgEl("polyline", { points: curvePoints(set, def.domain, sx, sy, 200), class: "ghost", stroke: OUT_COLORS[name] }));
        svg.appendChild(svgEl("text", { x: sx(peakOf(set)), y: 17, "text-anchor": "middle", class: "name", fill: OUT_COLORS[name] }, cap(name)));
      });
      this.area = svg.appendChild(svgEl("path", { class: "area" }));
      this.line = svg.appendChild(svgEl("line", { y1: sy(0), y2: sy(1), class: "center" }));
      this.text = svg.appendChild(svgEl("text", { class: "ztext", y: sy(0.86) }));
      this.box.replaceChildren(svg);
      this.paint();
    }
    set(r) {
      const shown = this.next ? this.next.map((v, i) => lerp(this.prev[i], v, Math.min(1, Math.max(0, this.t.value)))) : r.outputAgregasi.map(() => 0);
      this.r = r; this.prev = shown; this.next = r.outputAgregasi;
      this.t.jump(0); this.t.snap = false; this.t.set(1); this.z.set(r.skorMentah);
    }
    paint() {
      if (!this.area || !this.next) return;
      const { sx, sy, r } = this, xs = r.outputX, t = Math.min(1, Math.max(0, this.t.value)), step = this.t.resting ? 2 : 5;
      let d = `M ${sx(xs[0])} ${sy(0)}`;
      for (let i = 0; i < xs.length; i += step) d += ` L ${sx(xs[i]).toFixed(1)} ${sy(lerp(this.prev[i], this.next[i], t)).toFixed(1)}`;
      const last = xs.length - 1;
      d += ` L ${sx(xs[last])} ${sy(lerp(this.prev[last], this.next[last], t)).toFixed(1)} L ${sx(xs[last])} ${sy(0)} Z`;
      this.area.setAttribute("d", d);
      const z = this.z.value, x = sx(z), right = z <= 62;
      this.line.setAttribute("x1", x); this.line.setAttribute("x2", x);
      this.text.setAttribute("x", x + (right ? 10 : -10)); this.text.setAttribute("text-anchor", right ? "start" : "end");
      this.text.textContent = `z* = ${nf(this.z.resting ? r.skor : z, 2)}`;
    }
    frame(dt) { const a = this.t.step(dt), b = this.z.step(dt); if (a || b) this.paint(); return a || b; }
  }

  const charts = {
    panjang: new MemberChart($("chartPanjang"), $("muPanjang"), "panjang", [0, 8, 16, 32, 48, 64]),
    variasi: new MemberChart($("chartVariasi"), $("muVariasi"), "variasi", [0, 1, 2, 3, 4]),
    kemiripan: new MemberChart($("chartKemiripan"), $("muKemiripan"), "kemiripan", [0, 25, 50, 75, 100])
  };
  $("chartOutput").classList.add("plot");
  const outBox = document.createElement("div");
  $("chartOutput").appendChild(outBox);
  const output = new OutputChart(outBox);

  // ---------- skor dan tetes kaca di meter ----------
  const score = new L.Spring(0, 78, 13), scoreNum = new L.Spring(0, 90, 19), squash = new L.Spring(0, 210, 13);
  const track = $("meterTrack"), lens = $("meterPin"), lensView = $("lensView");
  lensView.appendChild(track.cloneNode(true)).removeAttribute("id");
  let trackW = 0, exactScore = 0;
  new ResizeObserver(() => { trackW = track.clientWidth; lensView.style.width = trackW + "px"; lensView.style.height = track.clientHeight + "px"; paintLens(); }).observe(track);

  function paintLens() {
    if (!trackW) return;
    const x = trackW * score.value / 100, zoom = 1.7, w = 70, h = 50, th = 26;
    const s = Math.max(-0.2, Math.min(0.34, squash.value));
    lens.style.transform = `translate3d(${x}px,0,0) scale(${1 + s},${1 - s * 0.72})`;
    lensView.style.transform = `translate(${w / 2 - x * zoom}px,${h / 2 - th / 2 * zoom}px) scale(${zoom})`;
  }

  // ---------- tetes pada pilihan dan dok ----------
  class Droplet {
    constructor(host) {
      this.host = host; this.el = host.querySelector(".drop"); this.shown = false;
      this.x = new L.Spring(0, 260, 24); this.w = new L.Spring(0, 260, 26); this.s = new L.Spring(0, 240, 14);
    }
    moveTo(btn, instant) {
      this.btn = btn;
      const m = instant || !this.shown ? "jump" : "set";
      this.x[m](btn.offsetLeft); this.w[m](btn.offsetWidth);
      this.el.style.top = btn.offsetTop + "px"; this.el.style.height = btn.offsetHeight + "px";
      this.shown = true;
    }
    frame(dt) {
      const a = this.x.step(dt), b = this.w.step(dt);
      this.s.set(Math.min(0.3, Math.abs(this.x.velocity) / 2600));
      const c = this.s.step(dt);
      if (a || b || c) {
        this.el.style.width = this.w.value + "px";
        this.el.style.transform = `translate3d(${this.x.value}px,0,0) scale(${1 + this.s.value},${1 - this.s.value * 0.6})`;
      }
      return a || b || c;
    }
  }
  const pickDrop = new Droplet($("choice")), dock = $("dock"), dockDrop = new Droplet(dock);

  L.onFrame(dt => {
    let moving = false;
    if (scoreNum.step(dt)) { $("scoreVal").textContent = nf(scoreNum.resting ? exactScore : scoreNum.value, 2); moving = true; }
    const a = score.step(dt);
    squash.set(Math.min(0.3, Math.abs(score.velocity) / 420));
    const b = squash.step(dt);
    if (a || b) { paintLens(); moving = true; }
    for (const c of Object.values(charts)) moving = c.frame(dt) || moving;
    moving = output.frame(dt) || moving;
    moving = pickDrop.frame(dt) || moving;
    if (!dock.hidden) { followScroll(); moving = dockDrop.frame(dt) || moving; }
    return moving;
  });

  // ---------- tampilan ----------
  function closestCommon(pw) {
    const c = pw.toLowerCase();
    let best = { name: "-", score: -1 };
    F.COMMON_PASSWORDS.forEach(p => { const s = F.sequenceRatio(c, p) * 100; if (s > best.score) best = { name: p, score: s }; });
    return best.name;
  }

  const TYPE_NAMES = ["huruf kecil", "huruf besar", "angka", "simbol"];
  $("features").innerHTML = `
      <div class="feat"><p class="k">Panjang password</p><p class="v" data-f="len"></p><p class="d">karakter (semesta 0–64)</p></div>
      <div class="feat wide"><p class="k">Variasi jenis karakter</p><p class="v"><span data-f="var"></span> <small>dari 4</small></p>
        <div class="chips">${TYPE_NAMES.map(n => `<span class="chip">${n}</span>`).join("")}</div></div>
      <div class="feat"><p class="k">Kemiripan dengan password umum</p><p class="v" data-f="sim"></p><p class="d">paling mirip: <code data-f="near"></code></p></div>`;
  const feat = k => $("features").querySelector(`[data-f="${k}"]`);
  const chips = [...$("features").querySelectorAll(".chip")];

  function renderFeatures(pw, r) {
    const chars = Array.from(pw);
    const types = [
      chars.some(c => /\p{Ll}/u.test(c)), chars.some(c => /\p{Lu}/u.test(c)),
      chars.some(c => /\p{Nd}/u.test(c)), chars.some(c => !/[\p{L}\p{N}]/u.test(c))
    ];
    feat("len").textContent = r.panjang;
    feat("var").textContent = r.jumlahJenisKarakter;
    feat("sim").textContent = nf(r.kemiripan, 2) + "%";
    feat("near").textContent = closestCommon(pw);
    chips.forEach((c, i) => {
      if (types[i] && !c.classList.contains("on")) { c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); }
      c.classList.toggle("on", types[i]);
    });
  }

  const heads = [...$("firedTable").querySelectorAll("th")].map(t => t.textContent);
  $("allRules").querySelector("tbody").innerHTML = F.allRules().map(x => `<tr data-no="${x.no}"><td>R${x.no}</td><td>${cap(x.panjang)}</td><td>${cap(x.variasi)}</td><td>${cap(x.kemiripan)}</td><td class="out-${x.output}">${cap(x.output)}</td></tr>`).join("");

  function renderRules(r) {
    $("firedTable").querySelector("tbody").innerHTML = r.aturanAktif.map(a => {
      const cells = [`R${a.no}`, cap(a.panjang), cap(a.variasi), cap(a.kemiripan), cap(a.output),
        `min(${nf(r.derajatPanjang[a.panjang], 4)}; ${nf(r.derajatVariasi[a.variasi], 4)}; ${nf(r.derajatKemiripan[a.kemiripan], 4)}) = <b>${nf(a.alpha, 4)}</b>`];
      return `<tr>${cells.map((c, i) => `<td data-label="${heads[i]}"${i === 4 ? ` class="out-${a.output}"` : ""}>${c}</td>`).join("")}</tr>`;
    }).join("");
    const active = new Set(r.aturanAktif.map(a => String(a.no)));
    $("allRules").querySelectorAll("tbody tr").forEach(tr => tr.classList.toggle("active", active.has(tr.dataset.no)));
  }

  // ---------- muncul dan hilangnya panel ----------
  const hero = $("hero"), inputCard = document.querySelector(".input-card"), result = $("result"), stepsBox = $("steps"), steps = [...document.querySelectorAll(".step")];
  const wide = matchMedia("(min-width: 900px)");
  let open = false, closing = 0;
  // Sebelum ada hasil, kartu input berada di tengah pada layar lebar.
  const centered = () => wide.matches && !open ? (hero.clientWidth - inputCard.offsetWidth) / 2 : 0;
  // Titik asal kartu skor: tersembunyi di balik kartu input, lalu memisah dari sana.
  const origin = () => wide.matches ? [-0.62 * result.offsetWidth, 0, 0.72] : [0, -0.96 * result.offsetHeight, 0.7];

  L.register(inputCard, false); L.register(result, false);
  L.tempo(inputCard, 190, 20.5); L.tempo(result, 190, 20.5);
  steps.forEach(s => { L.register(s, false); L.put(s, 0, 54, 0.955); s.classList.add("pre"); });
  L.put(inputCard, centered(), 40, 0.8); L.move(inputCard, centered(), 0, 1); L.show(inputCard, true);
  if (!L.reduced()) setTimeout(() => L.rippleAt(inputCard, 24), 420);
  wide.addEventListener("change", () => L.put(inputCard, centered(), 0, 1));
  addEventListener("resize", () => { if (!open) L.put(inputCard, centered(), 0, 1); });

  const seen = new IntersectionObserver(list => list.forEach(e => {
    if (!e.isIntersecting || !open) return;
    e.target.classList.remove("pre"); L.show(e.target, true); L.move(e.target, 0, 0, 1); seen.unobserve(e.target);
    e.target.querySelectorAll("figure:not(.seen)").forEach(f => { drawn.unobserve(f); drawn.observe(f); });
  }), { rootMargin: "0px 0px -2% 0px" });
  // Kurva tiap grafik digambar ketika grafiknya sendiri masuk layar, bukan semuanya sekaligus.
  const drawn = new IntersectionObserver(list => list.forEach(e => {
    if (!e.isIntersecting || !open || e.target.closest(".pre")) return;
    e.target.classList.add("seen"); drawn.unobserve(e.target);
  }), { threshold: 0.35 });

  function openResult() {
    if (open) return;
    open = true; clearTimeout(closing);
    result.classList.add("pre"); result.hidden = false; stepsBox.hidden = false; dock.hidden = false; dock.classList.add("away");
    L.register(result, true); L.put(result, ...origin());
    void result.offsetWidth;
    result.classList.remove("pre");
    L.move(inputCard, 0, 0, 1); L.move(result, 0, 0, 1);
    score.jump(16); L.fuse(120);
    activeDock = null; lastY = -1;
    steps.forEach(s => { if (s.classList.contains("pre")) seen.observe(s); });
  }
  function closeResult() {
    if (!open) return;
    open = false;
    result.classList.add("pre"); L.move(result, ...origin()); L.move(inputCard, centered(), 0, 1); L.fuse(90);
    steps.forEach(s => { seen.unobserve(s); s.classList.add("pre"); L.show(s, false); L.move(s, 0, 54, 0.955); });
    dock.classList.add("away");
    closing = setTimeout(() => { result.hidden = true; stepsBox.hidden = true; dock.hidden = true; }, L.reduced() ? 0 : 640);
  }

  function setMood(name) {
    if (name) root.dataset.mood = name; else delete root.dataset.mood;
    L.setMood(name || "neutral");
  }

  function update() {
    const pw = $("pw").value;
    document.querySelectorAll("#sampleList button").forEach(b => b.classList.toggle("on", b.textContent === pw));
    if (!pw) { current = null; closeResult(); setMood(null); return; }
    const r = F.evaluatePassword(pw);
    openResult();
    exactScore = r.skor; scoreNum.set(r.skor); score.set(r.skor);
    const badge = $("catBadge");
    if (badge.textContent !== r.kategori) {
      badge.textContent = r.kategori; badge.classList.remove("swap"); void badge.offsetWidth; badge.classList.add("swap");
    }
    setMood(r.kategori);
    renderFeatures(pw, r);
    charts.panjang.set(r.panjang, r.derajatPanjang);
    charts.variasi.set(r.jumlahJenisKarakter, r.derajatVariasi);
    charts.kemiripan.set(r.kemiripan, r.derajatKemiripan);
    renderRules(r);
    output.set(r);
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
  const picks = [...document.querySelectorAll("#choice button")];
  function resetChoice() {
    chosen = null; sentFor = null;
    picks.forEach(b => { b.classList.remove("sel"); b.setAttribute("aria-pressed", "false"); });
    $("choice").classList.remove("has"); pickDrop.shown = false;
    $("sendBtn").disabled = true;
    $("sendStatus").textContent = dbReady()
      ? "Yang disimpan hanya angka fitur, skor, kategori sistem, dan pilihanmu. Password tidak ikut disimpan."
      : "Database belum terhubung, jadi penilaian belum bisa dikirim. Perhitungan fuzzy tetap berjalan normal.";
  }
  picks.forEach(b => b.addEventListener("click", () => {
    chosen = b.dataset.cat;
    picks.forEach(x => { x.classList.toggle("sel", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    $("choice").style.setProperty("--pick", `var(--f-${chosen.toLowerCase()})`);
    $("choice").style.setProperty("--on-pick", `var(--o-${chosen.toLowerCase()})`);
    pickDrop.moveTo(b); $("choice").classList.add("has");
    $("sendBtn").disabled = !dbReady() || !current || sentFor === current;
  }));
  $("sendBtn").addEventListener("click", async () => {
    if (!current || !chosen || !dbReady()) return;
    const sending = current;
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
      if (current !== sending) return;
      sentFor = current;
      $("sendStatus").textContent = "Terima kasih, penilaianmu sudah tersimpan.";
      const btn = $("sendBtn"); btn.classList.remove("done"); void btn.offsetWidth; btn.classList.add("done");
      L.rippleAt(btn, 34);
    } catch (e) {
      if (current !== sending) return;
      $("sendBtn").disabled = false;
      $("sendStatus").textContent = "Gagal mengirim (" + e.message + "). Coba lagi.";
    }
  });

  // ---------- input ----------
  const field = $("pw");
  let typing = 0;
  function rippleFromCaret() {
    const b = field.getBoundingClientRect();
    L.ripple(b.left + Math.min(b.width - 150, 24 + field.value.length * 11.5), b.top + b.height / 2, 11);
  }
  field.addEventListener("input", () => { clearInterval(typing); update(); rippleFromCaret(); });
  $("toggle").addEventListener("click", () => {
    const show = field.type === "password";
    field.type = show ? "text" : "password";
    $("toggle").textContent = show ? "Sembunyikan" : "Tampilkan";
    $("toggle").setAttribute("aria-label", show ? "Sembunyikan password" : "Tampilkan password");
  });
  // Contoh uji diketikkan huruf demi huruf supaya perubahan skornya terlihat.
  function typeSample(text) {
    clearInterval(typing);
    if (L.reduced()) { field.value = text; update(); bringScoreIntoView(); return; }
    const chars = Array.from(text); let i = 0;
    typing = setInterval(() => {
      field.value = chars.slice(0, ++i).join(""); update(); rippleFromCaret();
      if (i === 1) setTimeout(bringScoreIntoView, 120);
      if (i >= chars.length) clearInterval(typing);
    }, 34);
  }
  $("sampleList").replaceChildren(...SAMPLES.map(s => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = s; b.dataset.shine = "";
    b.addEventListener("click", () => typeSample(s));
    return b;
  }));

  // ---------- daftar 27 aturan: buka-tutup mulus ----------
  const details = document.querySelector("details"), summary = details.querySelector("summary");
  const fold = document.createElement("div"); fold.className = "fold";
  summary.after(fold); fold.append(details.querySelector(".table-scroll"));
  let folding = null;
  summary.addEventListener("click", e => {
    e.preventDefault();
    const willOpen = !details.classList.contains("open");
    const from = details.open ? fold.offsetHeight : 0;
    if (folding) folding.cancel();
    details.open = true; details.classList.toggle("open", willOpen);
    const to = willOpen ? fold.scrollHeight : 0;
    folding = fold.animate([{ height: from + "px", opacity: willOpen ? 0.2 : 1 }, { height: to + "px", opacity: willOpen ? 1 : 0 }],
      { duration: L.reduced() ? 1 : 560, easing: "cubic-bezier(.3,.8,.25,1)" });
    folding.onfinish = () => { folding = null; if (!willOpen) details.open = false; };
  });

  // ---------- dok langkah ----------
  const dockButtons = [...dock.querySelectorAll("button")];
  const targets = dockButtons.map(b => b.dataset.go === "top" ? hero : steps[b.dataset.go - 1]);
  // offsetTop tidak terpengaruh animasi, jadi tujuan gulirnya selalu tepat
  const pageTop = el => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
  const glideTo = y => scrollTo({ top: Math.max(0, y), behavior: L.reduced() ? "auto" : "smooth" });
  dockButtons.forEach((b, i) => {
    if (b.dataset.go !== "top") b.setAttribute("aria-label", "Langkah " + targets[i].querySelector("h2").textContent.replace(/^(\d)/, "$1: "));
    b.addEventListener("click", () => glideTo(b.dataset.go === "top" ? 0 : pageTop(targets[i]) - 20));
  });
  let lastY = -1, activeDock = null, editing = false;
  // Dok baru muncul setelah pengguna mulai turun ke langkah perhitungan.
  function followScroll() {
    if (scrollY === lastY) return;
    lastY = scrollY;
    const line = innerHeight * 0.3;
    let idx = 0;
    targets.forEach((t, i) => { if (pageTop(t) - scrollY < line) idx = i; });
    if (scrollY < 40) idx = 0;
    else if (innerHeight + scrollY >= document.documentElement.scrollHeight - 8) idx = targets.length - 1;
    dock.classList.toggle("away", !open || editing || idx === 0);
    if (activeDock === idx) return;
    const first = activeDock === null || activeDock === 0;
    activeDock = idx;
    dockButtons.forEach((b, i) => { b.classList.toggle("on", i === idx); if (i === idx) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    dockDrop.moveTo(dockButtons[idx], first);
  }
  // Di ponsel, geser secukupnya supaya kartu skor terlihat utuh.
  function bringScoreIntoView() {
    if (matchMedia("(min-width: 900px)").matches || !open) return;
    const need = pageTop(result) + result.offsetHeight + 16 - innerHeight;
    if (need > scrollY) glideTo(Math.min(need, pageTop(hero) - 10));
  }
  if (matchMedia("(pointer: coarse)").matches) {
    field.addEventListener("focus", () => { editing = true; lastY = -1; });
    field.addEventListener("blur", () => { editing = false; lastY = -1; });
  }
  field.addEventListener("keydown", e => { if (e.key === "Enter") { field.blur(); setTimeout(bringScoreIntoView, 260); } });
  addEventListener("resize", () => {
    if (activeDock !== null && !dock.hidden) dockDrop.moveTo(dockButtons[activeDock], true);
    if (pickDrop.btn && chosen) pickDrop.moveTo(pickDrop.btn, true);
  });

  resetChoice();
})();
