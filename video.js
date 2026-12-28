const W = 1080, H = 1920, FACE_H = 1180, FPS = 30;
const SPEED = 30 / 18;           // animasi asli 30 detik, di video jadi 18 detik
const DUR = 20;                  // detik: 18 animasi + 2 diam di mata
const BITRATE = 6e6;             // makin kecil makin ringan, tapi angkanya makin buram
const FRAMES = DUR * FPS;
const canvas = document.getElementById('out'), g = canvas.getContext('2d', { alpha: false });
let title = '';

/* ---------- kode yang diketik: potongan asli dari index.html ---------- */
const FONT = '22px Consolas, "Cascadia Mono", "Courier New", monospace';
const LH = 31, NUM_X = 104, CODE_X = 142, RIGHT = 1026, TOP = 1262, ROWS = 20;
const KEY = new Set('const let var for if else return continue break function new of in while true false null Infinity'.split(' '));
const COL = { text: '#d6d6d6', num: '#e3c78a', key: '#ff7b9c', str: '#a5d6a7', com: '#6f7a86', line: '#4c5157' };
function colorize(line) {
  const out = [], re = /(\/\/.*$)|('[^']*'|`[^`]*`|"[^"]*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|(.)/g;
  for (const m of line.matchAll(re)) {
    const c = m[1] ? COL.com : m[2] ? COL.str : m[3] ? COL.num : m[4] && KEY.has(m[4]) ? COL.key : COL.text;
    for (const ch of m[0]) out.push([ch, c]);
  }
  return out;
}
let rows = [], typedFrom = 0, total = 0, charW = 12;
async function loadCode() {
  const src = (await (await fetch('engine.html')).text()).split(/\r?\n/);
  const start = src.findIndex((l) => l.startsWith('const LID_BAND')), type = src.findIndex((l) => l.startsWith('LAYERS.forEach('));
  if (start < 0 || type < 0) throw new Error('potongan kode di engine.html nggak ketemu');
  g.font = FONT; charW = g.measureText('0').width;
  const cols = Math.floor((RIGHT - CODE_X) / charW);
  let pos = 0;
  for (let i = start; i < src.length && (i < type || pos - typedFrom < 2650); i++) {
    if (i === type) typedFrom = pos;
    let chars = colorize(src[i].replace(/(\S) {3,}(?=\/\/)/, '$1  ')), first = true;
    const indent = src[i].match(/^ */)[0].length;
    do {                                                       // baris panjang dilipat di spasi
      const pad = first ? 0 : indent + 4, room = cols - pad;
      let cut = chars.length;
      if (cut > room) { cut = room; for (let k = room; k > room * 0.5; k--) if (chars[k - 1][0] === ' ') { cut = k; break; } }
      rows.push({ n: first ? i + 1 : null, pad, chars: chars.slice(0, cut), at: pos });
      pos += cut + 1; chars = chars.slice(cut); first = false;
    } while (chars.length);
  }
  total = pos;
}
function drawCode(time) {
  g.fillStyle = '#050606'; g.fillRect(0, FACE_H, W, H - FACE_H);
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#e6e6e6'; g.font = '27px Consolas, "Cascadia Mono", monospace';
  g.fillText(title, 60, 1228);
  const typed = typedFrom + (total - typedFrom) * Math.min(1, time / DUR);
  let cur = 0; while (cur < rows.length - 1 && rows[cur + 1].at <= typed) cur++;
  // gulung halus: baris baru mendorong yang lama ke atas
  const into = Math.min(1, (typed - rows[cur].at) / 9), scroll = Math.max(0, cur - ROWS + (cur >= ROWS ? into * into * (3 - 2 * into) : 1));
  g.font = FONT;
  g.save(); g.beginPath(); g.rect(0, TOP - 8, W, H - TOP); g.clip();
  for (let i = Math.max(0, Math.floor(scroll)); i <= cur; i++) {
    const r = rows[i], y = TOP + (i - scroll) * LH + 23;
    g.globalAlpha = Math.max(0, Math.min(1, (i - scroll + 0.7) / 2.2));      // baris teratas memudar
    if (r.n) { g.fillStyle = COL.line; g.textAlign = 'right'; g.fillText(r.n, NUM_X, y); g.textAlign = 'left'; }
    const n = i < cur ? r.chars.length : Math.min(r.chars.length, Math.floor(typed - r.at));
    let x = CODE_X + r.pad * charW;
    for (let k = 0; k < n;) {                                  // satu tarikan per warna
      let e = k, s = ''; const c = r.chars[k][1];
      while (e < n && r.chars[e][1] === c) s += r.chars[e++][0];
      g.fillStyle = c; g.fillText(s, x, y); x += (e - k) * charW; k = e;
    }
    if (i === cur) { g.fillStyle = '#f2f2f2'; g.fillRect(x + 1, y - 18, 11, 23); }
  }
  g.restore();
}

/* ---------- satu frame video ---------- */
let F = null;
const vignette = (() => {                                       // sama dengan .vignette di index.html
  const c = document.createElement('canvas'); c.width = W; c.height = FACE_H; const v = c.getContext('2d');
  v.setTransform(W * 1.1, 0, 0, FACE_H * 0.85, W * 0.5, FACE_H * 0.48);
  const gr = v.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(0.82, 'rgba(0,0,0,.6)'); gr.addColorStop(1, '#000');
  v.fillStyle = gr; v.fillRect(-2, -2, 4, 4); return c;
})();
function drawFrame(i) {
  const time = i / FPS;
  F.draw(time * SPEED, time * 1400);
  g.drawImage(F.renderer.domElement, 0, 0, W, FACE_H);
  g.drawImage(vignette, 0, 0);
  const out = Math.max(0, (time - (DUR - 0.5)) / 0.45);          // tutup ke hitam supaya loop-nya nyambung ke awal
  if (out) { g.fillStyle = `rgba(0,0,0,${Math.min(1, out)})`; g.fillRect(0, 0, W, FACE_H); }
  // sambungan ke panel kode dibuat halus
  const gr = g.createLinearGradient(0, FACE_H - 90, 0, FACE_H); gr.addColorStop(0, 'rgba(5,6,6,0)'); gr.addColorStop(1, 'rgb(5,6,6)');
  g.fillStyle = gr; g.fillRect(0, FACE_H - 90, W, 90);
  drawCode(time);
}

/* ---------- rekam jadi MP4, frame per frame ---------- */
// Sebagian Safari nggak ngasih "decoderConfig" (kartu identitas video) bareng hasil encode.
// Kalau kosong, isinya disusun sendiri dari SPS dan PPS yang ada di dalam videonya.
// Ukuran 256-511 byte (00 00 01 xx) mirip kode pembuka Annex B, jadi cek dulu apa rantai ukurannya pas sampai ujung.
function isSized(d) {
  let i = 0;
  while (i + 4 < d.length) i += 4 + (((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0);
  return i === d.length;
}
const isAnnexB = (d) => d[0] === 0 && d[1] === 0 && (d[2] === 1 || (d[2] === 0 && d[3] === 1)) && !isSized(d);
function nals(d) {
  const out = [];
  if (isAnnexB(d)) {
    let from = -1;
    for (let i = 0; i + 2 < d.length; i++) if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 1) {
      if (from >= 0) out.push(d.subarray(from, i > from && d[i - 1] === 0 ? i - 1 : i));
      from = i + 3; i += 2;
    }
    if (from >= 0) out.push(d.subarray(from));
  } else {
    for (let i = 0; i + 4 < d.length;) { const n = ((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0; out.push(d.subarray(i + 4, i + 4 + n)); i += 4 + n; }
  }
  return out;
}
function makeDescription(d) {
  const all = nals(d), sps = all.find((n) => (n[0] & 31) === 7), pps = all.find((n) => (n[0] & 31) === 8);
  if (!sps || !pps) return null;
  const high = [100, 110, 122, 144].includes(sps[1]) ? [0xfd, 0xf8, 0xf8, 0] : [];
  return new Uint8Array([1, sps[1], sps[2], sps[3], 0xff, 0xe1, sps.length >> 8, sps.length & 255, ...sps, 1, pps.length >> 8, pps.length & 255, ...pps, ...high]);
}
function lengthPrefixed(d) {
  const list = nals(d), out = new Uint8Array(list.reduce((a, n) => a + 4 + n.length, 0)); let o = 0;
  for (const n of list) { new DataView(out.buffer).setUint32(o, n.length); out.set(n, o + 4); o += 4 + n.length; }
  return out;
}
function configOf(chunks, codec) {
  const key = chunks.find((c) => c.type === 'key'); if (!key) return null;
  const given = chunks.find((c) => c.config?.description)?.config;
  const description = given ? given.description : makeDescription(key.data); if (!description) return null;
  const cs = given?.colorSpace, out = { codec, codedWidth: W, codedHeight: H, description };
  if (cs?.primaries && cs.transfer && cs.matrix) out.colorSpace = cs;
  return out;
}

async function encode(cfg, count, paint, onProgress) {
  const chunks = []; let err = null;
  const enc = new VideoEncoder({
    output: (c, m) => { const data = new Uint8Array(c.byteLength); c.copyTo(data); chunks.push({ data, type: c.type, time: c.timestamp, config: m?.decoderConfig }); },
    error: (e) => (err = e),
  });
  try {
    enc.configure(cfg);
    for (let i = 0; i < count; i++) {
      if (err) throw err;
      paint(i);
      const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(f, { keyFrame: i % (FPS * 2) === 0 }); f.close();
      // kasih napas ke browser; dicek berkala, jadi nggak nyangkut di browser tanpa event "dequeue"
      while (enc.encodeQueueSize > 6 && !err) await new Promise((r) => setTimeout(r, 5));
      if (i % 10 === 0) { onProgress?.(i / count); await new Promise((r) => setTimeout(r, 0)); }
    }
    await enc.flush(); if (err) throw err;
    return chunks;
  } finally { if (enc.state !== 'closed') enc.close(); }
}

async function recordFrames(onProgress) {
  if (!('VideoEncoder' in window)) throw new Error('VideoEncoder nggak ada');
  // tes 3 frame dulu: ambil setelan pertama yang hasilnya beneran lengkap
  let cfg = null;
  search: for (const extra of [{}, { avc: { format: 'annexb' } }, { avc: { format: 'annexb' }, latencyMode: 'realtime' }]) {
    for (const codec of ['avc1.64002a', 'avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
      const c = { codec, width: W, height: H, bitrate: BITRATE, framerate: FPS, ...extra };
      try {
        if (!(await VideoEncoder.isConfigSupported(c)).supported) continue;
        const limit = new Promise((_, no) => setTimeout(() => no(new Error('kelamaan')), 5000));
        const test = await Promise.race([encode(c, 3, drawFrame), limit]);
        if (test.length === 3 && configOf(test, codec)) { cfg = c; break search; }
      } catch (e) { console.warn('setelan dilewat', codec, extra, e); }
    }
  }
  if (!cfg) throw new Error('nggak ada setelan video yang lengkap');
  const { Muxer, ArrayBufferTarget } = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5/build/mp4-muxer.mjs');
  const chunks = await encode(cfg, FRAMES, drawFrame, onProgress), decoderConfig = configOf(chunks, cfg.codec);
  if (!decoderConfig || chunks.length < FRAMES * 0.95) throw new Error(`hasil nggak lengkap (${chunks.length} dari ${FRAMES} frame)`);
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
  // urutan simpan bisa beda dari urutan tampil, jadi dua-duanya dicatat
  const order = chunks.map((c) => c.time).sort((a, b) => a - b), late = Math.max(...chunks.map((c, i) => order[i] - c.time));
  chunks.forEach((c, i) => {
    const time = c.time + late;
    muxer.addVideoChunkRaw(isAnnexB(c.data) ? lengthPrefixed(c.data) : c.data, c.type, time, Math.round(1e6 / FPS), i ? undefined : { decoderConfig }, time - order[i]);
  });
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

// cadangan: perekam bawaan browser, jalan 20 detik sesuai waktu asli
async function recordLive(onProgress) {
  const mimeType = ['video/mp4;codecs=avc1.64002a', 'video/mp4;codecs=avc1.42e028', 'video/mp4;codecs=avc1', 'video/mp4'].find((t) => window.MediaRecorder?.isTypeSupported(t));
  if (!mimeType || !canvas.captureStream) throw new Error('browser ini belum bisa bikin MP4. Coba update HP atau browsernya.');
  drawFrame(0);
  const stream = canvas.captureStream(FPS), rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: BITRATE }), parts = [];
  try {
    const done = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = (e) => no(e.error || new Error('perekam berhenti')); });
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.start();
    await new Promise((ok, no) => {
      const t0 = performance.now(); let n = 0;
      const step = (now) => {
        try {
          const time = Math.max(0, now - t0) / 1000;
          if (time >= DUR || rec.state === 'inactive') return ok();
          drawFrame(time * FPS); if (n++ % 10 === 0) onProgress(time / DUR);
          requestAnimationFrame(step);
        } catch (e) { no(e); }
      };
      requestAnimationFrame(step);
    });
    if (rec.state !== 'inactive') rec.stop();
    await done;
  } finally { stream.getTracks().forEach((t) => t.stop()); }
  const blob = new Blob(parts, { type: 'video/mp4' });
  if (blob.size < 1e5) throw new Error('hasil rekamannya kosong');
  return blob;
}

export async function record(name, onProgress) {
  title = name; onProgress(-1);
  if (!rows.length) await loadCode();
  const box = document.createElement('div'), frame = document.createElement('iframe');
  box.className = 'recorder'; frame.src = 'engine.html?rec&px=13'; box.append(frame); document.body.append(box);
  try {
    for (let k = 0; !(F = frame.contentWindow?.__face); k++) { if (k > 600) throw new Error('animasinya nggak kebuka'); await new Promise((r) => setTimeout(r, 100)); }
    try { return await recordFrames(onProgress); }
    catch (e) { console.warn('pindah ke perekam bawaan', e); onProgress(-1); return await recordLive(onProgress); }
  } finally { F = null; box.remove(); }
}
