/*
 * Mesin tampilan liquid glass.
 * Satu kanvas WebGL menggambar latar cair, lalu membiaskannya di setiap elemen [data-glass]
 * (tepi melengkung, pemisahan warna, kilau yang mengikuti pointer, dan panel yang bisa menyatu/berpisah).
 * File ini hanya mengurus tampilan. Tidak ada hitungan fuzzy dan tidak ada data yang dibaca dari sini.
 */
(function () {
  "use strict";

  const root = document.documentElement;
  const reduceQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const darkQuery = matchMedia("(prefers-color-scheme: dark)");
  const MAX_PANELS = 8, MAX_RIPPLES = 6;

  // ---------- pegas ----------
  class Spring {
    constructor(value, stiffness, damping) {
      this.value = value; this.target = value; this.velocity = 0;
      this.k = stiffness || 170; this.c = damping || 20; this.resting = true;
    }
    set(target) {
      if (target === this.target && this.resting) return;
      this.target = target; this.resting = false; this.snap = false;
      if (reduceQuery.matches) this.jump(target);
    }
    jump(value) { this.value = this.target = value; this.velocity = 0; this.resting = false; this.snap = true; }
    step(dt) {
      if (this.snap) { this.snap = false; this.resting = true; return true; }
      if (this.resting) return false;
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        this.velocity += ((this.target - this.value) * this.k - this.velocity * this.c) * h;
        this.value += this.velocity * h;
      }
      const scale = Math.max(1, Math.abs(this.target));
      if (Math.abs(this.velocity) < 0.002 * scale && Math.abs(this.target - this.value) < 0.0005 * scale) {
        this.value = this.target; this.velocity = 0; this.resting = true;
      }
      return true;
    }
  }

  // ---------- palet cairan, berubah mengikuti kategori ----------
  const hex = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
  const MOODS = {
    light: {
      neutral: ["#eef3fb", "#a5c3f6", "#dbe7fb", "#7fa9f0"],
      Lemah: ["#fdf2f0", "#ffb2a8", "#ffddd5", "#f58396"],
      Sedang: ["#fdf8ec", "#ffdc94", "#ffefcf", "#ffc16b"],
      Kuat: ["#edf8f3", "#97e2c5", "#d0f2e3", "#58c6bb"]
    },
    dark: {
      neutral: ["#060910", "#17398f", "#0c1b42", "#2c63d4"],
      Lemah: ["#0e0608", "#7a1a2a", "#3a0d18", "#c93a4d"],
      Sedang: ["#0d0904", "#74430a", "#33200c", "#b8701c"],
      Kuat: ["#040c0b", "#0a5846", "#062b26", "#1a9c78"]
    }
  };
  let mood = "neutral";
  const palette = MOODS[darkQuery.matches ? "dark" : "light"].neutral.map(hex);
  const edgeColor = [0, 0, 0];           // warna tepi atas/bawah halaman, menyatu dengan bilah browser
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  let edgeShown = "", edgeAt = 0;

  // ---------- status interaksi ----------
  const pointer = { sx: new Spring(innerWidth * 0.32, 60, 13), sy: new Spring(120, 60, 13), on: new Spring(0, 60, 14) };
  const slosh = new Spring(0, 70, 13);
  const merge = new Spring(0, 15, 7.4);
  const ripples = [];
  const panels = new Map();
  const frameCallbacks = [];
  let lastScroll = scrollY, glide = scrollY, speed = 0, busyUntil = 0;
  const busy = ms => { busyUntil = Math.max(busyUntil, performance.now() + ms); };

  // Setiap panel digerakkan pegas di sini, bersamaan dengan penggambaran kacanya, supaya isi dan kaca tidak pernah berselisih.
  function panelOf(el) {
    if (!panels.has(el)) panels.set(el, { el, radius: 28, moved: false, alpha: new Spring(1, 95, 17), x: new Spring(0, 96, 13.4), y: new Spring(0, 96, 13.4), s: new Spring(1, 110, 15) });
    return panels.get(el);
  }
  function stepPanel(p, dt) {
    const a = p.alpha.step(dt), x = p.x.step(dt), y = p.y.step(dt), z = p.s.step(dt);
    if (x || y || z) {
      const rest = !p.x.value && !p.y.value && p.s.value === 1;
      p.el.style.transform = rest ? "" : `translate3d(${p.x.value.toFixed(2)}px,${p.y.value.toFixed(2)}px,0) scale(${p.s.value.toFixed(4)})`;
    }
    return a || x || y || z;
  }

  // ---------- shader ----------
  const VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uScale; uniform vec2 uOrigin; uniform float uScroll; uniform vec2 uView;
uniform float uTime; uniform vec3 uBase, uC1, uC2, uC3; uniform float uDark;
uniform vec2 uPtr; uniform float uPtrOn; uniform float uSlosh; uniform float uMerge;
uniform float uN; uniform vec4 uRect[${MAX_PANELS}]; uniform vec2 uRad[${MAX_PANELS}];
uniform vec4 uRip[${MAX_RIPPLES}]; uniform float uRipN;
uniform vec3 uEdge; uniform float uDocH;

float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }

// Latar: lembaran cahaya terlipat yang mengalir pelan. soft = tingkat buram kaca.
vec3 wall(vec2 p, float soft){
  float S = max(uView.x, uView.y) * .92;
  vec2 q = vec2(p.x - uView.x * .5, p.y - uScroll * .24) / S;
  q = mat2(.93, .37, -.37, .93) * q;
  float t = uTime;
  vec3 col = mix(uBase, uC2, .35 + .35 * sin(q.x * 2.1 + q.y * 1.4 + t * .11));
  float P = 1.42;
  float w1 = 3.2 * (.0035 + soft * .55), w2 = 2.6 * (.075 + soft * .5), gain = .007 / (.007 + soft * .55);
  vec3 glow = mix(vec3(1.), uC3 + .22, uDark);
  for (int i = 0; i < 5; i++){
    float f = float(i);
    float s1 = sin(q.x * (1.7 + f * .33) + t * (.13 + f * .021) + f * 1.9);
    float y = f * .29 + .115 * s1 + .045 * sin(q.x * (4.1 - f * .4) - t * .19 + f * 3.1);
    float d = mod(q.y - y, P);
    float dd = d > P * .5 ? d - P : d, x = max(dd, 0.), a = abs(dd);
    float fall = exp(-x * (3.6 + f * .7));
    float fold = smoothstep(-soft, soft, dd) * fall * (1. - smoothstep(.40, .71, x));
    vec3 sheet = mix(uC1, uC3, clamp((.5 + .5 * sin(f * 2.2) * s1) * .8 + .45 * fall * fall * fall, 0., 1.));
    col = mix(col, sheet, fold * mix(.74, .78, uDark));
    float crest = max(0., 1. - a / w1), veil = max(0., 1. - a / w2);
    crest *= crest; veil *= veil;
    col = mix(col, glow, crest * gain * mix(.62, .42, uDark) + veil * mix(.22, .08, uDark));
  }
  return col;
}

float box(vec2 p, vec4 r, float rad){
  vec2 q = abs(p - r.xy) - r.zw + rad;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - rad;
}
float scene(vec2 p){
  float d = 1e5, k = max(uMerge, .001);
  for (int i = 0; i < ${MAX_PANELS}; i++){
    if (float(i) >= uN) break;
    float b = box(p, uRect[i], uRad[i].x);
    float h = max(k - abs(d - b), 0.) / k;
    d = min(d, b) - h * h * k * .25;
  }
  return d;
}
// Kepekatan kaca di titik p, diambil dari panel terdekat
float presence(vec2 p){
  float d = 1e5, a = 0.;
  for (int i = 0; i < ${MAX_PANELS}; i++){
    if (float(i) >= uN) break;
    float b = box(p, uRect[i], uRad[i].x);
    if (b < d){ d = b; a = uRad[i].y; }
  }
  return a;
}

// Riak dari ketikan/sentuhan dan tonjolan halus di bawah pointer
vec2 warp(vec2 p){
  vec2 o = vec2(0.);
  for (int i = 0; i < ${MAX_RIPPLES}; i++){
    if (float(i) >= uRipN) break;
    vec4 r = uRip[i];
    vec2 v = p - r.xy; float l = length(v) + .001;
    float x = (l - r.z * 520.) / 58.;
    o += v / l * sin(x * 2.1) * exp(-x * x) * r.w * exp(-r.z * 2.1);
  }
  vec2 v = p - uPtr; float g = dot(v, v) / 24000.;
  o -= v * exp(-g) * .26 * uPtrOn;
  return o;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale + uOrigin;
  vec2 w = warp(p);
  float d = scene(p);
  float solid = d < 120. ? presence(p) : 0.;
  float inside = clamp(.5 - d * uScale, 0., 1.) * solid;
  vec3 col = vec3(0.);

  if (inside < 1.){
    col = wall(p + w, .010);
    float rim = max(smoothstep(130., 0., p.y), smoothstep(uDocH - 190., uDocH, p.y));
    col = mix(col, uEdge, rim);
    if (solid > 0.){
    float s = scene(p - vec2(0., 16.));
    vec3 shade = mix(uC3 * .62 + .12, vec3(.12), uDark);
    col *= mix(vec3(1.), shade, solid * mix(.34, .50, uDark) * exp(-max(s, 0.) / 26.));
    col *= mix(vec3(1.), shade, solid * mix(.24, .26, uDark) * exp(-max(d, 0.) / 3.5));
    }
  }
  if (inside > 0.){
    float t = clamp(1. + d / 30., 0., 1.);
    vec2 n = vec2(0.);
    if (t > 0.){
      vec2 e = vec2(1.2, 0.);
      n = vec2(scene(p + e.xy) - scene(p - e.xy), scene(p + e.yx) - scene(p - e.yx));
      n /= max(length(n), 1e-4);
    }
    float bend = 1. - sqrt(max(1. - t * t, 0.));
    vec2 off = -n * bend * 96. + w * .7 + vec2(0., uSlosh * (.25 + bend));
    float soft = mix(.13, .008, smoothstep(0., .5, t));
    vec3 g;
    if (t > .02){
      g.r = wall(p + off * .84, soft).r;
      g.g = wall(p + off, soft).g;
      g.b = wall(p + off * 1.18, soft).b;
    } else g = wall(p + off, soft);

    vec3 tint = mix(vec3(1.), vec3(.045, .055, .08), uDark);
    g = mix(g, tint, mix(mix(.60, .58, uDark), mix(.06, .10, uDark), smoothstep(.05, .85, t)));

    vec2 toPtr = uPtr - p; float dist = length(toPtr) + .001;
    float key = pow(abs(dot(n, normalize(vec2(-.55, -.84)))), 3.);
    float follow = pow(abs(dot(n, toPtr / dist)), 2.) * exp(-dist / 260.) * uPtrOn;
    float line = smoothstep(2.4, .3, -d);
    float sheen = pow(t, 5.);
    float lit = line * (.30 + .75 * key + 1.1 * follow) + sheen * (.16 * key + .55 * follow);
    g += lit * mix(.62, .50, uDark);
    g += exp(-dist * dist / 30000.) * uPtrOn * mix(.05, .045, uDark);
    g -= smoothstep(9., 2.5, -d) * (1. - line) * mix(.05, .03, uDark) * (1. - key);
    col = mix(col, g, inside);
  }
  col += (hash(gl_FragCoord.xy) - .5) / 200.;
  gl_FragColor = vec4(col, 1.);
}`;

  const first = document.getElementById("liquid"), stage = first && first.parentNode;
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;top:0;left:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const UNIFORMS = ["uRes", "uScale", "uOrigin", "uScroll", "uView", "uTime", "uBase", "uC1", "uC2", "uC3", "uDark", "uPtr", "uPtrOn", "uSlosh", "uMerge", "uN", "uRect", "uRad", "uRip", "uRipN", "uEdge", "uDocH"];
  let glass = false, quality = 1, cssW = 0, viewH = innerHeight, tileH = innerHeight, docH = 0;

  // Halaman dilapisi tiga petak kanvas setinggi layar yang menempel pada halaman.
  // Petak hanya berpindah saat berada di luar layar, jadi latar tidak pernah melompat waktu digulir.
  class Tile {
    constructor(canvas) {
      this.canvas = canvas; this.index = null;
      canvas.style.visibility = "hidden";
      canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.gl = null; fail("konteks WebGL hilang"); });
      canvas.addEventListener("webglcontextrestored", () => { try { this.init(); if (tiles.every(t => t.gl)) ready(); } catch (e) { fail(e.message); } });
    }
    init() {
      const gl = this.canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
      if (!gl) throw new Error("WebGL tidak tersedia");
      const compile = (type, src) => {
        const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || "shader");
        return sh;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(prog, "a");
      gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      this.loc = {}; UNIFORMS.forEach(k => { this.loc[k] = gl.getUniformLocation(prog, k); });
      this.gl = gl; this.index = null; this.size();
    }
    size() {
      if (!this.gl || !cssW) return;
      const r = pixelRatio(), c = this.canvas;
      c.width = Math.round(cssW * r); c.height = Math.round((tileH + 1) * r);
      c.style.width = cssW + "px"; c.style.height = tileH + 1 + "px";
      this.gl.viewport(0, 0, c.width, c.height);
    }
    move(index) {
      if (this.index === index) return;
      this.index = index; this.top = index * tileH;
      this.canvas.style.visibility = "visible";
      this.canvas.style.transform = "translate3d(0," + this.top + "px,0)";
    }
  }
  const tiles = first ? [new Tile(first)] : [];
  function fail(why) { glass = false; root.classList.add("no-gl"); console.info("Mode kaca sederhana dipakai:", why); }
  function ready() { glass = true; root.classList.remove("no-gl"); resize(); }
  function initGL() {
    try {
      if (!first) throw new Error("kanvas tidak ada");
      while (tiles.length < 3) { const c = document.createElement("canvas"); stage.appendChild(c); tiles.push(new Tile(c)); }
      measure();
      tiles.forEach(t => t.init());
      ready();
    } catch (e) { fail(e.message); }
  }
  function pixelRatio() { return Math.min(devicePixelRatio || 1, 1.5) * quality; }
  function measure() { cssW = root.clientWidth; viewH = probe.offsetHeight || innerHeight; tileH = Math.ceil(viewH * 1.02 / 2) * 2; }
  function resize() {
    measure();
    tiles.forEach(t => { t.size(); t.index = null; t.canvas.style.visibility = "hidden"; });
    for (const p of panels.values()) p.radius = parseFloat(getComputedStyle(p.el).borderTopLeftRadius) || 28;
    busy(600);
  }
  // Bilah alamat ponsel yang muncul-hilang juga memicu "resize"; kanvas hanya dibuat ulang kalau ukurannya memang berubah.
  addEventListener("resize", () => { if (root.clientWidth !== cssW || (probe.offsetHeight || innerHeight) !== viewH) resize(); });
  new ResizeObserver(() => { docH = document.body.offsetHeight; busy(300); }).observe(document.body);

  const rects = new Float32Array(MAX_PANELS * 4), radii = new Float32Array(MAX_PANELS * 2), ripData = new Float32Array(MAX_RIPPLES * 4);

  function draw(time) {
    const sc = scrollY;
    // Gambar sedikit melewati layar, lebih jauh ke arah gulir supaya selalu siap sebelum terlihat.
    const near = viewH * 0.07, ahead = Math.min(viewH * 0.34, Math.abs(speed) * 7);
    const from = sc - near - (speed < 0 ? ahead : 0), to = sc + viewH + near + (speed > 0 ? ahead : 0);
    const center = Math.max(0, Math.floor((sc + viewH / 2) / tileH));
    for (let i = center - 1; i <= center + 1; i++) if (i >= 0) tiles[i % 3].move(i);

    let n = 0;
    for (const p of panels.values()) {
      if (n >= MAX_PANELS) break;
      if (p.alpha.value < 0.01 || p.el.offsetParent === null) continue;
      const b = p.el.getBoundingClientRect(), y = b.top + sc;
      if (y + b.height < from - 80 || y > to + 80) continue;
      rects[n * 4] = b.left + b.width / 2; rects[n * 4 + 1] = y + b.height / 2; rects[n * 4 + 2] = b.width / 2; rects[n * 4 + 3] = b.height / 2;
      radii[n * 2] = Math.min(p.radius * p.s.value, b.width / 2, b.height / 2); radii[n * 2 + 1] = Math.min(1, p.alpha.value);
      n++;
    }
    for (let i = ripples.length - 1; i >= 0; i--) if (time - ripples[i].t > 2.2) ripples.splice(i, 1);
    ripples.forEach((r, i) => ripData.set([r.x, r.y, time - r.t, r.a], i * 4));

    for (const t of tiles) {
      if (t.index === null || t.top > to || t.top + tileH < from) continue;
      const { gl, loc, canvas } = t, sy = canvas.height / (tileH + 1);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(edgeColor[0], edgeColor[1], edgeColor[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
      const a = Math.max(0, Math.floor((from - t.top) * sy)), z = Math.min(canvas.height, Math.ceil((to - t.top) * sy));
      if (z <= a) continue;
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, canvas.height - z, canvas.width, z - a);
      gl.uniform2f(loc.uRes, canvas.width, canvas.height);
      gl.uniform1f(loc.uScale, sy);
      gl.uniform2f(loc.uOrigin, 0, t.top);
      gl.uniform1f(loc.uScroll, glide);
      gl.uniform2f(loc.uView, cssW, viewH);
      gl.uniform1f(loc.uTime, reduceQuery.matches ? 12 : time + 12);
      gl.uniform3fv(loc.uBase, palette[0]); gl.uniform3fv(loc.uC1, palette[1]);
      gl.uniform3fv(loc.uC2, palette[2]); gl.uniform3fv(loc.uC3, palette[3]);
      gl.uniform3fv(loc.uEdge, edgeColor); gl.uniform1f(loc.uDocH, docH);
      gl.uniform1f(loc.uDark, darkQuery.matches ? 1 : 0);
      gl.uniform2f(loc.uPtr, pointer.sx.value, pointer.sy.value + sc);
      gl.uniform1f(loc.uPtrOn, pointer.on.value);
      gl.uniform1f(loc.uSlosh, slosh.value);
      gl.uniform1f(loc.uMerge, Math.max(0, merge.value));
      gl.uniform1f(loc.uN, n); gl.uniform1f(loc.uRipN, ripples.length);
      gl.uniform4fv(loc.uRect, rects); gl.uniform2fv(loc.uRad, radii); gl.uniform4fv(loc.uRip, ripData);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  // ---------- pengatur kualitas: turunkan resolusi kalau perangkat kewalahan ----------
  // Kalau penurunan resolusi tidak menolong (misalnya mode hemat daya membatasi 30 fps), resolusi dikembalikan.
  let total = 0, sampled = 0, before = 0, settled = false;
  function watchSpeed(dt) {
    if (settled || dt > 0.2) return;
    sampled++; total += dt;
    if (sampled < 60) return;
    const mean = total / sampled; sampled = 0; total = 0;
    if (before && mean > before * 0.9) { quality = Math.min(1, quality / 0.75); settled = true; resize(); return; }
    if (mean < 0.0215 || quality <= 0.45) { before = 0; return; }
    before = mean; quality *= 0.75; resize();
  }

  // ---------- putaran utama ----------
  let prev = performance.now(), start = prev, skip = false;
  function tick(now) {
    requestAnimationFrame(tick);
    const raw = (now - prev) / 1000; prev = now;
    const dt = Math.min(raw, 0.1);
    const sc = scrollY, delta = sc - lastScroll; lastScroll = sc;
    if (delta) busy(1600);
    // Kecepatan gulir dihaluskan dulu: angka mentah dari browser naik-turun dan membuat kaca bergetar.
    speed += ((raw > 0 ? delta / raw / 60 : 0) - speed) * Math.min(1, dt * 11);
    if (Math.abs(speed) < 0.02) speed = 0;
    if (!reduceQuery.matches) slosh.set(Math.max(-44, Math.min(44, speed * 1.7)));
    glide += (sc - glide) * (reduceQuery.matches ? 1 : 1 - Math.exp(-dt * 8));
    if (Math.abs(sc - glide) < 0.1) glide = sc;

    let moving = glide !== sc;
    [pointer.sx, pointer.sy, pointer.on, slosh, merge].forEach(v => { moving = v.step(dt) || moving; });
    for (const p of panels.values()) moving = stepPanel(p, dt) || moving;
    for (const fn of frameCallbacks) moving = fn(dt, now) || moving;

    const dark = darkQuery.matches, target = MOODS[dark ? "dark" : "light"][mood];
    const ease = reduceQuery.matches ? 1 : 1 - Math.exp(-dt * 2.6);
    palette.forEach((c, i) => {
      const g = hex(target[i]);
      for (let j = 0; j < 3; j++) { const d = g[j] - c[j]; if (Math.abs(d) > 0.002) { c[j] += d * ease; moving = true; } else c[j] = g[j]; }
    });
    for (let j = 0; j < 3; j++) edgeColor[j] = palette[0][j] + (palette[1][j] - palette[0][j]) * (dark ? 0.35 : 0.45);
    if (now - edgeAt > 90) {
      const shown = "rgb(" + edgeColor.map(v => Math.round(v * 255)).join(",") + ")";
      if (shown !== edgeShown) { edgeShown = shown; edgeAt = now; root.style.backgroundColor = shown; if (themeMeta) themeMeta.content = shown; }
    }

    if (!glass) return;
    watchSpeed(raw);
    // Saat benar-benar diam, latar cukup digambar separuh kecepatan supaya hemat baterai.
    skip = !skip;
    if (!moving && !ripples.length && now > busyUntil && (skip || reduceQuery.matches)) return;
    draw((now - start) / 1000);
  }

  // ---------- masukan pengguna ----------
  function trackPointer(e) {
    pointer.sx.set(e.clientX); pointer.sy.set(e.clientY); pointer.on.set(1); busy(500);
    const el = e.target.closest && e.target.closest("[data-shine]");
    if (el) {
      const b = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - b.left + "px"); el.style.setProperty("--my", e.clientY - b.top + "px");
    }
  }
  addEventListener("pointermove", trackPointer, { passive: true });
  addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse") { pointer.sx.jump(e.clientX); pointer.sy.jump(e.clientY); }
    trackPointer(e); api.ripple(e.clientX, e.clientY, 20);
  }, { passive: true });
  const release = e => { if (e.pointerType !== "mouse") pointer.on.set(0); };
  addEventListener("pointerup", release, { passive: true });
  addEventListener("pointercancel", release, { passive: true });
  root.addEventListener("pointerleave", () => pointer.on.set(0));

  const api = {
    Spring,
    reduced: () => reduceQuery.matches,
    onFrame(fn) { frameCallbacks.push(fn); },
    setMood(name) { mood = MOODS.light[name] ? name : "neutral"; busy(2200); },
    ripple(x, y, strength) {
      if (reduceQuery.matches) return;
      ripples.push({ x, y: y + scrollY, t: (performance.now() - start) / 1000, a: strength || 14 });
      if (ripples.length > MAX_RIPPLES) ripples.shift();
    },
    rippleAt(el, strength) { const b = el.getBoundingClientRect(); api.ripple(b.left + b.width / 2, b.top + b.height / 2, strength); },
    register(el, visible) {
      const p = panelOf(el);
      p.radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 28;
      p.alpha.jump(visible === false ? 0 : 1);
    },
    // Seberapa sigap sebuah panel bergerak
    tempo(el, stiffness, damping) { const p = panelOf(el); [p.x, p.y, p.s].forEach(s => { s.k = stiffness; s.c = damping; }); },
    show(el, visible) { panelOf(el).alpha.set(visible ? 1 : 0); busy(1200); },
    // Pindahkan panel: move = dengan pegas, put = langsung di tempat.
    move(el, x, y, s) { const p = panelOf(el); p.x.set(x); p.y.set(y); p.s.set(s); busy(1600); },
    put(el, x, y, s) { const p = panelOf(el); p.x.jump(x); p.y.jump(y); p.s.jump(s); stepPanel(p, 0.001); },
    // Panel menyatu seperti tetes air, lalu berpisah perlahan.
    fuse(amount) { if (reduceQuery.matches) return; merge.jump(amount || 90); merge.snap = false; merge.set(0); busy(1600); }
  };
  window.Liquid = api;

  initGL();
  requestAnimationFrame(tick);
})();
