const W = 1080, H = 1920, FACE_H = 1180, FPS = 30;
const SPEED = 2;                 // animasi asli 30 detik, di video dipercepat 2x
const DUR = 17;                  // detik: 15 animasi + 2 diam di mata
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
export async function record(name, onProgress) {
  title = name; onProgress(-1);
  if (!('VideoEncoder' in window)) throw new Error('browser ini belum bisa bikin video. Coba Chrome atau Edge terbaru.');
  let cfg = null;
  for (const codec of ['avc1.64002a', 'avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const c = { codec, width: W, height: H, bitrate: 14e6, framerate: FPS };
    if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) { cfg = c; break; }
  }
  if (!cfg) throw new Error('browser ini nggak bisa bikin MP4. Coba Chrome atau Edge terbaru.');
  const { Muxer, ArrayBufferTarget } = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5/build/mp4-muxer.mjs');
  if (!rows.length) await loadCode();
  const box = document.createElement('div'), frame = document.createElement('iframe');
  box.className = 'recorder'; frame.src = 'engine.html?rec&px=13'; box.append(frame); document.body.append(box);
  let enc = null, err = null;
  try {
    for (let k = 0; !(F = frame.contentWindow?.__face); k++) { if (k > 600) throw new Error('animasinya nggak kebuka'); await new Promise((r) => setTimeout(r, 100)); }
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' });
    enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => (err = e) });
    enc.configure(cfg);
    for (let i = 0; i < FRAMES; i++) {
      if (err) throw err;
      drawFrame(i);
      const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(f, { keyFrame: i % (FPS * 2) === 0 }); f.close();
      // kasih napas ke browser; dicek berkala, jadi nggak nyangkut di browser tanpa event "dequeue"
      while (enc.encodeQueueSize > 6 && !err) await new Promise((r) => setTimeout(r, 5));
      if (i % 10 === 0) { onProgress(i / FRAMES); await new Promise((r) => setTimeout(r, 0)); }
    }
    await enc.flush(); if (err) throw err;
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } finally {
    if (enc && enc.state !== 'closed') enc.close();
    F = null; box.remove();
  }
}