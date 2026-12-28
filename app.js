// Deteksi wajah, pengatur titik, dan alur halaman. Semua foto diproses di browser pengunjung.
import { record } from './video.js?v=3';
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODELS = 'https://storage.googleapis.com/mediapipe-models/';
const $ = (id) => document.getElementById(id);

const COARSE = matchMedia('(pointer: coarse)').matches;    // HP: hemat memori
const W = 736, H = 872;
// Iris di foto baru ditaruh di titik yang sama dengan foto asli, jadi skala wajahnya ikut sama
// dan ukuran lain di index.html (bulu mata, lipatan kelopak, zoom) tetap pas.
const TARGET = [[257.5, 395], [473.75, 395]];

// nomor titik MediaPipe: sudut luar, kelopak atas ke sudut dalam, lalu kelopak bawah balik ke luar
const LIDS = [
  [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249],
];
const UPPER = 9;
const IRIS = [[468, 469, 470, 471, 472], [473, 474, 475, 476, 477]];
const BROWS = [[70, 63, 105, 66, 107, 46, 53, 52, 65, 55], [300, 293, 334, 296, 336, 276, 283, 282, 295, 285]];
const NOSE_IDS = [168, 6, 197, 195, 5, 4, 1, 2, 98, 327, 64, 294, 48, 278, 129, 358];
const SKIN = [151, 9, 50, 280, 205, 425, 101, 330, 199];
// hasil deteksi pada foto asli; hidung baru dibandingkan ke sini
const REF = { fw: 454.5, fh: 523, cx: 375.5, cy: 492.3, nose: [[361.8, 397.4], [360.4, 425.7], [358.6, 450.7], [357.5, 473], [356, 496.8], [355.2, 524.8], [355.4, 544.2], [358, 558.1], [307.1, 544.4], [411.6, 545.9], [301.2, 534.4], [417.3, 536], [301, 528], [416.6, 530], [295.5, 522.1], [425.5, 524.4]] };
// titik pegangan hidung di koordinat foto asli: pangkal, ujung, sayap kiri, sayap kanan
const NOSE_REF = [[357.5, 395], [357.5, 520], [302, 536], [414, 536]];

const SLIDERS = {
  skin: ['Terang kulit', 0.25, 0.95, 0.76], contrast: ['Kontras', 0.6, 1.8, 1], shadow: ['Angkat rambut/gelap', 0, 2.5, 1.5], detail: ['Detail lokal', 0, 1.2, 0.3],
  iris: ['Terang iris', 0, 0.6, 0.36], bg: ['Gelapin background', 0, 1, 0.85], nose: ['Bayangan hidung', 0, 1.2, 0.6],
};
const val = {};
for (const [k, [name, min, max, def]] of Object.entries(SLIDERS)) {
  const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('span');
  Object.assign(i, { type: 'range', min, max, step: 0.01, value: def, id: 's_' + k });
  val[k] = def; o.textContent = def;
  i.oninput = () => { val[k] = +i.value; o.textContent = i.value; if (S) { if (k !== 'nose') tone(); draw(); } };
  l.append(name, i, o); $('sliders').append(l);
}

function setSlider(k, v) { val[k] = v = Math.round(v * 100) / 100; const i = $('s_' + k); i.value = v; i.nextSibling.textContent = v; }

let S = null;              // semua data foto yang lagi dikerjain
let models = null;
const loadModels = () => models ??= (async () => {
  const { FaceLandmarker, ImageSegmenter, FilesetResolver } = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
  const fs = await FilesetResolver.forVisionTasks(CDN);
  const face = await FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MODELS + 'face_landmarker/face_landmarker/float16/1/face_landmarker.task' }, runningMode: 'IMAGE', numFaces: 2 });
  const seg = await ImageSegmenter.createFromOptions(fs, { baseOptions: { modelAssetPath: MODELS + 'image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false });
  return { face, seg };
})().catch((e) => { models = null; throw e; });

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mean = (ps) => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function detect(face, canvas, w, h) {
  const r = face.detect(canvas);
  return r.faceLandmarks.map((f) => f.map((p) => [p.x * w, p.y * h]));
}

// affine kuadrat terkecil: src -> dst, hasil [a,b,c,d,e,f]
function fitAffine(src, dst) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
  src.forEach(([x, y], i) => { const v = [x, y, 1]; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) A[r][c] += v[r] * v[c]; bx[r] += v[r] * dst[i][0]; by[r] += v[r] * dst[i][1]; } });
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A), solve = (b) => [0, 1, 2].map((k) => det(A.map((row, r) => row.map((v, c) => (c === k ? b[r] : v)))) / D);
  return [...solve(bx), ...solve(by)];
}
const apply = (m, [x, y]) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]];

async function load(blob) {
  $('warn').textContent = ''; S = null;
  $('status').textContent = 'Nyiapin model (pertama kali agak lama)...';
  let bmp;
  try { bmp = await createImageBitmap(blob); }
  catch { $('status').textContent = 'Foto nggak kebaca. Kalau dari iPhone (HEIC), ekspor dulu jadi JPG.'; return; }
  const { face, seg } = await loadModels();
  $('status').textContent = 'Nyari wajah...';

  // tahap 1: cari wajah di foto utuh
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const small = mk(Math.round(bmp.width * k), Math.round(bmp.height * k));
  small.getContext('2d').drawImage(bmp, 0, 0, small.width, small.height);
  const faces = detect(face, small, bmp.width, bmp.height);
  if (!faces.length) { $('status').textContent = 'Wajah nggak ketemu. Pakai foto yang wajahnya lebih besar dan menghadap depan.'; return; }
  const size = (f) => dist(f[234], f[454]);
  const f0 = faces.sort((a, b) => size(b) - size(a))[0];

  // tahap 2: putar, skala, dan geser supaya iris jatuh di TARGET
  const [a, b] = IRIS.map((ids) => f0[ids[0]]);
  const iod = dist(a, b), span = dist(...TARGET);
  const out = iod > 300 && !COARSE ? 2 : 1;                       // foto tajam disimpan dobel resolusi
  const sc = span / iod, ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  const co = Math.cos(ang) * sc, si = Math.sin(ang) * sc;
  const e = TARGET[0][0] - (co * a[0] - si * a[1]), f = TARGET[0][1] - (si * a[0] + co * a[1]);
  const al = mk(W * out, H * out), g = al.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.setTransform(co * out, si * out, -si * out, co * out, e * out, f * out);
  g.drawImage(bmp, 0, 0);

  // tahap 3: deteksi ulang di foto yang udah lurus, lebih teliti
  const f1 = detect(face, al, W, H)[0];
  if (!f1) { $('status').textContent = 'Wajah hilang setelah diluruskan. Coba foto lain.'; return; }
  let mask = null;
  const r = seg.segment(al), m = r.confidenceMasks[0];
  mask = { w: m.width, h: m.height, d: m.getAsFloat32Array().slice() };
  const nose = f1[4], at = mask.d[Math.round(nose[1] / H * mask.h) * mask.w + Math.round(nose[0] / W * mask.w)];
  if (at < 0.5) mask.d = mask.d.map((v) => 1 - v);     // pastikan 1 = orang
  r.close?.();

  // sisi foto yang nggak nutup bingkai dipudarkan supaya nggak ada garis potong
  const inv = (x, y) => { const dx = x - e, dy = y - f, s2 = sc * sc; return [(co * dx + si * dy) / s2, (-si * dx + co * dy) / s2]; };
  const tol = 15 / sc;                                 // celah kecil aman, pinggir frame toh memudar sendiri
  const cs = [[0, 0], [W, 0], [0, H], [W, H]].map((p) => inv(...p));
  const gap = [cs.some((p) => p[0] < -tol), cs.some((p) => p[1] < -tol), cs.some((p) => p[0] > bmp.width + tol), cs.some((p) => p[1] > bmp.height + tol)];

  const n = W * H * out * out, src = g.getImageData(0, 0, W * out, H * out).data;
  const lum = new Float32Array(n), keep = new Float32Array(n);
  for (let y = 0, i = 0; y < H * out; y++) for (let x = 0; x < W * out; x++, i++) {
    lum[i] = (0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2]) / 255;
    let d = 1e9;
    if (gap.some(Boolean)) { const p = inv(x / out, y / out); if (gap[0]) d = Math.min(d, p[0]); if (gap[1]) d = Math.min(d, p[1]); if (gap[2]) d = Math.min(d, bmp.width - p[0]); if (gap[3]) d = Math.min(d, bmp.height - p[1]); d *= sc; }
    keep[i] = smooth(0, 70, d);
  }
  S = { w: W * out, h: H * out, out, lum, keep, mask, f: f1, iod, img: mk(W * out, H * out) };
  S.auto = points(f1);
  // kepala nengok: bayangan hidung tambahan (dirancang buat wajah lurus) diturunin
  const yaw = Math.abs(f1[4][0] - (f1[468][0] + f1[473][0]) / 2) / span;
  // foto gelap dramatis: bayangannya dijaga, nggak dipaksa jadi terang
  const { sk } = S.levels = levels(), dark = 1 - smooth(0.3, 0.6, sk);
  setSlider('skin', Math.min(0.76, sk ** 0.6)); setSlider('shadow', 1.5 - 1.1 * dark);
  setSlider('nose', (0.6 - 0.45 * smooth(0.04, 0.13, yaw)) * (1 - 0.5 * dark));
  S.def = { skin: val.skin, shadow: val.shadow, nose: val.nose };
  S.pts = structuredClone(S.auto);
  tone(); draw(); warnings(gap);
  return true;
}

function points(f) {
  const eyes = [0, 1].map((k) => {
    const ring = IRIS[k].slice(1).map((i) => f[i]), c = f[IRIS[k][0]];
    const R = ring.reduce((s, p) => s + dist(p, c), 0) / 4 * 0.9;     // lingkaran MediaPipe ~10% lebih besar dari iris yang diukur tangan
    return { iris: [...c], R, lid: LIDS[k].map((i) => [...f[i]]), catch: catchlight(c, R, k) };
  });
  const m = REF ? fitAffine(REF.nose, NOSE_IDS.map((i) => f[i])) : [1, 0, 0, 0, 1, 0];
  return { eyes, nose: NOSE_REF.map((p) => apply(m, p)) };
}

// pantulan cahaya: gumpalan paling terang di dalam iris; kalau nggak jelas, pakai posisi foto asli
function catchlight(c, R, k) {
  const { lum, w, out } = S ?? {}; const fallback = [c[0] + (k ? -0.3 : 0.25) * R, c[1] - 0.28 * R];
  if (!lum) return fallback;
  let sum = 0, cnt = 0, best = -1, bp = null;
  for (let y = -0.7 * R; y <= 0.35 * R; y += 0.5) for (let x = -0.65 * R; x <= 0.65 * R; x += 0.5) {
    if (Math.hypot(x, y) > 0.7 * R) continue;
    let v = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += lum[Math.round((c[1] + y + j) * out) * w + Math.round((c[0] + x + i) * out)] / 9;
    sum += v; cnt++;
    if (v > best) { best = v; bp = [c[0] + x, c[1] + y]; }
  }
  return best > sum / cnt + 0.18 ? bp : fallback;
}

function warnings(gap) {
  const f = S.f, w = [], mid = (f[468][0] + f[473][0]) / 2, off = (f[4][0] - mid) / dist(...TARGET);
  if (S.iod < 150) w.push(`Wajahnya kecil (jarak mata ${Math.round(S.iod)} px, idealnya 200+), close-up mata bakal agak lembek.`);
  if (Math.abs(off) > 0.12) w.push('Kepala agak nengok. Efek 3D dan bayangan hidung paling pas kalau menghadap lurus.');
  S.pts.eyes.forEach((e, i) => { const h = dist(f[i ? 386 : 159], f[i ? 374 : 145]) / dist(e.lid[0], e.lid[8]); if (h < 0.2) w.push(`Mata ${i ? 'kanan' : 'kiri'} (di gambar) kebuka sedikit, irisnya jadi ketutup kelopak.`); });
  if (gap.some(Boolean)) w.push('Crop foto terlalu mepet, sisi yang kosong gua pudarin ke hitam. Lebih bagus kalau ada ruang di atas kepala dan bahu.');
  $('warn').textContent = w.join('\n');
}

function boxBlur(a, w, h, r) {
  let s = a, t;
  for (let pass = 0; pass < 2; pass++) for (const [n, m, dn, dm] of [[h, w, w, 1], [w, h, 1, w]]) {
    t = new Float32Array(a.length);
    for (let j = 0; j < n; j++) {
      let sum = 0; const o = j * dn;
      for (let i = -r; i <= r; i++) sum += s[o + clamp(i, 0, m - 1) * dm];
      for (let i = 0; i < m; i++) { t[o + i * dm] = sum / (2 * r + 1); sum += s[o + Math.min(m - 1, i + r + 1) * dm] - s[o + Math.max(0, i - r) * dm]; }
    }
    s = t;
  }
  return s;
}

const inPoly = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if ((b > y) !== (q > y) && x < (p - a) * (y - b) / (q - b) + a) c = !c; } return c; };

// titik hitam, titik putih, dan terang kulit (0..1) di foto ini
function levels() {
  const { w, h, out, lum, f } = S;
  S.blur ??= boxBlur(lum, w, h, 14 * out);
  const face = [];
  for (let y = Math.round(f[10][1]); y < f[152][1]; y += 3) for (let x = Math.round(f[234][0]); x < f[454][0]; x += 3) if (x >= 0 && x < W && y >= 0 && y < H) face.push(lum[y * out * w + x * out]);
  face.sort((a, b) => a - b);
  const lo = face[Math.floor(face.length * 0.005)] * 0.5, hi = Math.max(lo + 0.1, face[Math.floor(face.length * 0.995)]);
  const skin = SKIN.map((i) => S.blur[clamp(Math.round(f[i][1] * out), 0, h - 1) * w + clamp(Math.round(f[i][0] * out), 0, w - 1)]).sort((a, b) => a - b)[4];
  return { lo, hi, sk: clamp((skin - lo) / (hi - lo), 0.05, 0.97) };
}

// grayscale -> level -> gamma (kulit ke target) -> kontras -> detail -> background -> iris
function tone() {
  const { w, h, out, lum, keep, mask } = S, n = lum.length;
  const { lo, hi, sk } = S.levels ??= levels(), gam = clamp(Math.log(val.skin) / Math.log(sk), 0.35, 2.2);
  const v = S.v = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) {
    const my = clamp((y + 0.5) / h * mask.h - 0.5, 0, mask.h - 1.001), y0 = my | 0, fy = my - y0;
    for (let x = 0; x < w; x++, i++) {
      const mx = clamp((x + 0.5) / w * mask.w - 0.5, 0, mask.w - 1.001), x0 = mx | 0, fx = mx - x0, o = y0 * mask.w + x0;
      const p = (mask.d[o] * (1 - fx) + mask.d[o + 1] * fx) * (1 - fy) + (mask.d[o + mask.w] * (1 - fx) + mask.d[o + mask.w + 1] * fx) * fy;
      let q = Math.pow(clamp((lum[i] + val.detail * (lum[i] - S.blur[i]) - lo) / (hi - lo)), gam);
      q = clamp(val.skin + (q - val.skin) * val.contrast);
      q += val.shadow * q * (1 - q) ** 4;               // bagian gelap naik, kulit terang nyaris tetap
      v[i] = q * keep[i] * (1 - val.bg * (1 - smooth(0.2, 0.8, p)));
    }
  }
  // iris gelap diangkat (gamma, jadi seratnya ikut kebaca), pinggirnya halus
  for (const e of S.pts.eyes) {
    const R = e.R * out, cx = e.iris[0] * out, cy = e.iris[1] * out, px = [];
    for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < R && inPoly(e.lid, x / out, y / out)) px.push([y * w + x, d / R]);
    }
    const mid = px.filter((p) => p[1] > 0.45 && p[1] < 0.9).map((p) => v[p[0]]).sort((a, b) => a - b);
    const med = clamp(mid[mid.length >> 1] ?? 0.3, 0.02, 0.98);
    if (med >= val.iris) continue;
    const gi = Math.log(val.iris) / Math.log(med);
    for (const [i, d] of px) { const t = 1 - smooth(0.85, 1, d); v[i] = v[i] * (1 - t) + Math.pow(Math.max(v[i], 0.02), gi) * t; }
  }
  const g = S.img.getContext('2d'), im = g.createImageData(w, h);
  for (let i = 0; i < n; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v[i] * 255; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0);
}

/* ---------- gambar + geser titik ---------- */
const VIEWS = [
  { c: $('main'), box: () => [0, 0, W, H] },
  { c: $('eyeA'), box: () => around(S.pts.eyes[0].iris, 104) },
  { c: $('eyeB'), box: () => around(S.pts.eyes[1].iris, 104) },
  { c: $('nose'), box: () => around(mean(S.pts.nose), 230) },
];
const around = ([x, y], w) => [x - w / 2, y - w * 0.375, w, w * 0.75];

function handles() {
  const hs = [];
  S.pts.eyes.forEach((e) => {
    e.lid.forEach((p) => hs.push({ p, color: '#4dff88', set: (q) => { p[0] = q[0]; p[1] = q[1]; } }));
    hs.push({ p: e.iris, color: '#ff5d5d', set: (q) => { const d = [q[0] - e.iris[0], q[1] - e.iris[1]]; for (const t of [e.iris, e.catch]) { t[0] += d[0]; t[1] += d[1]; } } });
    hs.push({ p: [e.iris[0] + e.R, e.iris[1]], color: '#ff5d5d', set: (q) => { e.R = clamp(dist(q, e.iris), 6, 40); } });
    hs.push({ p: e.catch, color: '#ffe14d', set: (q) => { e.catch[0] = q[0]; e.catch[1] = q[1]; } });
  });
  S.pts.nose.forEach((p) => hs.push({ p, color: '#59b8ff', set: (q) => { p[0] = q[0]; p[1] = q[1]; } }));
  return hs;
}
function draw() {
  for (const v of VIEWS) {
    if (!(drag && drag.v === v)) v.b = v.box();
    const [x, y, w] = v.b, k = v.c.width / w, g = v.c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, v.c.width, v.c.height);
    g.setTransform(k, 0, 0, k, -x * k, -y * k); g.imageSmoothingQuality = 'high';
    g.drawImage(S.img, 0, 0, W, H);
    if (!$('dots').checked) continue;
    g.lineWidth = 1.5 / k;
    for (const e of S.pts.eyes) {
      g.strokeStyle = '#4dff88'; g.beginPath(); e.lid.forEach((p) => g.lineTo(...p)); g.closePath(); g.stroke();
      g.strokeStyle = '#ff5d5d'; g.beginPath(); g.arc(...e.iris, e.R, 0, 7); g.stroke();
    }
    const [t, tip, l, r] = S.pts.nose;
    g.strokeStyle = '#59b8ff'; g.beginPath(); g.moveTo(...t); g.lineTo(...tip); g.moveTo(...l); g.lineTo(...tip); g.lineTo(...r); g.stroke();
    if (v.c.id !== 'main') for (const q of handles()) { g.fillStyle = q.color; g.beginPath(); g.arc(...q.p, 4 / k, 0, 7); g.fill(); }
  }
}
let drag = null;
for (const v of VIEWS.slice(1)) {
  const pos = (ev) => { const r = v.c.getBoundingClientRect(); return [v.b[0] + (ev.clientX - r.left) / r.width * v.b[2], v.b[1] + (ev.clientY - r.top) / r.height * v.b[3]]; };
  v.c.onpointerdown = (ev) => {
    if (!S) return;
    const p = pos(ev), hs = handles(); let bi = -1, bd = v.b[2] * 0.05;
    hs.forEach((h, i) => { const d = dist(h.p, p); if (d < bd) { bd = d; bi = i; } });
    if (bi >= 0) { drag = { v, i: bi }; v.c.setPointerCapture(ev.pointerId); }
  };
  v.c.onpointermove = (ev) => { if (drag?.v === v) { handles()[drag.i].set(pos(ev)); draw(); } };
  v.c.onpointerup = v.c.onpointercancel = () => { if (drag) { drag = null; tone(); draw(); } };
}

function config() {
  const r2 = (x) => Math.round(x * 100) / 100, P = (p) => p.map(r2), f = S.f, { eyes, nose } = S.pts;
  const fw = dist(f[234], f[454]), fh = dist(f[10], f[152]);
  const kx = REF ? fw / REF.fw : 1, ky = REF ? fh / REF.fh : 1;
  const c = mean([f[234], f[454]]), cy = (f[10][1] + f[152][1]) / 2;
  return {
    photo: [W, H],
    eyes: eyes.map((e) => ({ iris: P(e.iris), R: r2(e.R), socket: P(mean([e.lid[0], e.lid[8]])), catch: P(e.catch), upper: UPPER, lid: e.lid.map(P) })),
    nose: { map: fitAffine(NOSE_REF, nose).map((x) => +x.toFixed(5)), strength: val.nose },
    dome: [50 + (REF ? (c[0] - REF.cx) / 7.36 : 0), 62 + (REF ? (cy - REF.cy) / 7.36 : 0), 31 * kx, 46 * ky].map(r2),
    brows: { y: r2(mean(BROWS.flat().map((i) => f[i]))[1]), list: BROWS.map((ids) => { const xs = ids.map((i) => f[i][0]); return [r2((Math.min(...xs) + Math.max(...xs)) / 2), r2((Math.max(...xs) - Math.min(...xs)) / 2)]; }) },
  };
}

/* ---------- alur halaman: home -> view (animasi) -> edit ---------- */
const screen = (name) => { document.body.dataset.screen = name; };
let live = null, liveW = 0;
async function show() {                                         // kirim foto + koordinat ke mesin animasi
  const png = await new Promise((ok) => S.img.toBlob(ok, 'image/png'));
  if (window.__digit) URL.revokeObjectURL(window.__digit.photo);
  window.__digit = { photo: URL.createObjectURL(png), cfg: config() };
  screen('view'); await play();
}
async function play() {
  live?.remove();
  const f = live = document.createElement('iframe');
  f.title = 'Animasi wajah dari angka'; f.src = 'engine.html'; liveW = innerWidth;
  $('stage').append(f);
  for (let k = 0; f === live && !f.contentWindow?.__face; k++) {
    if (k > 300) throw new Error('animasinya nggak kebuka. Browser ini mungkin nggak dukung WebGL');
    await new Promise((r) => setTimeout(r, 100));
  }
}
// layar diputar atau jendela berubah lebar: susunan digit dihitung ulang
let rs = 0;
addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { if (live && document.body.dataset.screen === 'view' && !$('maker').open && Math.abs(innerWidth - liveW) > liveW * 0.1) play().catch(fail); }, 500); });

// wajah contoh di halaman awal (demo.png + demo.json)
let demo = null;
async function showDemo() {
  try {
    const r = await fetch('demo.json'); if (!r.ok) return;
    const cfg = await r.json(); if (busy || demo || document.body.dataset.screen !== 'home') return;
    window.__digit = { photo: 'demo.png', cfg };
    demo = document.createElement('iframe'); demo.title = 'Contoh animasi wajah dari angka'; demo.src = 'engine.html?loop';
    document.body.classList.add('has-demo'); $('demo').append(demo);
  } catch (e) { console.warn('demo nggak kebuka', e); }
}
function hideDemo() { demo?.remove(); demo = null; }

let busy = false;
async function start(blob) {
  if (!blob || busy) return;
  busy = true; hideDemo(); screen('home'); live?.remove(); live = null; document.body.classList.add('busy');
  try { if (await load(blob)) { $('status').textContent = ''; await show(); } }
  catch (e) { fail(e); }
  finally { busy = false; document.body.classList.remove('busy'); $('file').value = ''; if (document.body.dataset.screen === 'home') showDemo(); }
}
function fail(e) {
  console.error(e); screen('home');
  $('status').textContent = `Gagal: ${e.message}. Cek koneksi internet, terus coba lagi.`;
}
$('file').onchange = (ev) => start(ev.target.files[0]);
addEventListener('dragover', (ev) => ev.preventDefault());
addEventListener('drop', (ev) => { ev.preventDefault(); if (!$('maker').open) start(ev.dataTransfer.files[0]); });
$('change').onclick = () => $('file').click();
$('edit').onclick = () => { live?.remove(); live = null; screen('edit'); draw(); };
$('apply').onclick = () => show().catch(fail);
$('reset').onclick = () => { S.pts = structuredClone(S.auto); for (const [k, d] of Object.entries(SLIDERS)) setSlider(k, S.def[k] ?? d[3]); tone(); draw(); };
$('dots').onchange = () => S && draw();

/* ---------- download video ---------- */
let file = null;
$('video').onclick = () => { file = null; $('saveVideo').hidden = true; $('makeVideo').hidden = false; $('makeStatus').textContent = '20 detik, 1080x1920, tanpa suara.'; $('maker').showModal(); };
$('name').oninput = () => { $('saveVideo').hidden = true; $('makeVideo').hidden = false; };   // nama ganti: rekam ulang
$('closeMaker').onclick = () => $('maker').close();
$('maker').oncancel = (ev) => { if (busy) ev.preventDefault(); };
$('makeVideo').onclick = async () => {
  busy = true; $('makeVideo').disabled = $('closeMaker').disabled = true;
  live?.remove(); live = null;                                  // satu WebGL aja yang jalan, biar HP nggak berat
  try {
    const blob = await record($('name').value.trim() || 'digit-face', (p) => { $('makeStatus').textContent = p < 0 ? 'Nyiapin animasi...' : `Ngerekam ${Math.round(p * 100)}%. Jangan pindah tab dulu.`; });
    file = new File([blob], 'digit-face.mp4', { type: 'video/mp4' });
    $('makeStatus').textContent = `Jadi, ${(blob.size / 1e6).toFixed(1)} MB.`;
    $('makeVideo').hidden = true; $('saveVideo').hidden = false;
  } catch (e) { console.error(e); $('makeStatus').textContent = 'Gagal: ' + e.message; }
  busy = false; $('makeVideo').disabled = $('closeMaker').disabled = false;
};
$('saveVideo').onclick = async () => {
  if (COARSE && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('maker').onclose = () => { if (!live && window.__digit) play().catch(fail); };

/* ---------- digit beterbangan di halaman awal ---------- */
(() => {
  const c = $('rain'), g = c.getContext('2d'); let ps = [];
  const fit = () => { const d = Math.min(devicePixelRatio, 2); c.width = innerWidth * d; c.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0);
    ps = Array.from({ length: Math.min(420, innerWidth * innerHeight / 2600) }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, v: 8 + Math.random() * 34, p: Math.random() * 6.3, n: Math.random() * 10 | 0 })); };
  const paint = (t) => { g.clearRect(0, 0, innerWidth, innerHeight);
    for (const q of ps) { const x = (q.x + t * q.v) % (innerWidth + 20) - 10, y = q.y + Math.sin(t * 0.6 + q.p) * 14; g.font = `${9 + q.v / 6}px Consolas, Menlo, monospace`; g.fillStyle = `rgba(255,255,255,${0.08 + q.v / 90})`; g.fillText((q.n + (t * 0.7 + q.p | 0)) % 10, x, y); } };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const loop = (ms) => { if (document.body.dataset.screen === 'home') paint(ms / 1000); if (!still) requestAnimationFrame(loop); };
  fit(); addEventListener('resize', () => { fit(); paint(0); }); requestAnimationFrame(loop);
})();
showDemo();
