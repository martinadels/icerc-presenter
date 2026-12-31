// ICERC Presenter — Estudio de transmisión estilo OBS
// Escenas con fuentes, transiciones, modo estudio, mezclador de audio, filtros, lower thirds y salida a YouTube/Facebook/grabación
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const W = 1920, H = 1080;
const cv = $('#cv'), ctx = cv.getContext('2d');
const pv = $('#pv'); pv.width = 960; pv.height = 540; const pctx = pv.getContext('2d');
const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
const bufA = mk(), bufB = mk(), actx = bufA.getContext('2d'), bctx = bufB.getContext('2d');

// ---------- Configuración ----------
const FILTERS0 = { brightness: 100, contrast: 100, saturate: 100, hue: 0, blur: 0, gray: 0, sepia: 0 };
function S(type, name, x = 0, y = 0, w = W, h = H, extra = {}) {
  return { id: uid(), type, name, visible: true, locked: false, x, y, w, h, opacity: 100, fit: 'cover', mirror: false, crop: { l: 0, t: 0, r: 0, b: 0 }, filters: { ...FILTERS0 }, ...extra };
}
function defaultScenes() {
  const sc = (name, sources, extra = {}) => ({ id: uid(), name, sources, ...extra });
  return [
    sc('Cámara', [S('camera', 'Cámara')]),
    sc('Cámara + letra', [S('camera', 'Cámara'), S('presenter', 'Letra (lower third)', 0, 0, W, H, { mode: 'lower' })]),
    sc('Panel lateral', [S('camera', 'Cámara', 710, 0, 1210, H), S('presenter', 'Letra (panel lateral)', 0, 0, 710, H, { mode: 'panel' })]),
    sc('Proyector', [S('presenter', 'Proyector', 0, 0, W, H, { mode: 'program' })]),
    sc('Proyector + cámara', [S('presenter', 'Proyector', 0, 0, W, H, { mode: 'program' }), S('camera', 'Cámara', 1290, 690, 580, 326)]),
    sc('Inicio', [S('color', 'Fondo', 0, 0, W, H, { color: '#0d1b33' }), S('text', 'Bienvenida', 160, 400, 1600, 280, { text: 'Bienvenidos', font: 'Montserrat, Segoe UI, sans-serif', size: 110, color: '#ffffff', bold: true, align: 'center', shadow: true })], { autoLyrics: { song: false, bible: false } })
  ];
}
const DEF = {
  scenes: null, program: '', preview: '', studioMode: false, docks: true,
  tr: { type: 'fade', dur: 500 },
  autoOn: true, autoMap: {},
  audio: { micId: '', micVol: 100, micMute: false, desktop: false, deskVol: 80, deskMute: false, masterVol: 100 },
  targets: [
    { name: 'YouTube', url: 'rtmp://a.rtmp.youtube.com/live2', key: '', on: true },
    { name: 'Facebook', url: 'rtmps://live-api-s.facebook.com:443/rtmp', key: '', on: false },
    { name: 'Otro (RTMP)', url: '', key: '', on: false }
  ],
  res: '1080', bitrate: '4500', record: true, fps: 30, encoder: 'libx264', preset: 'veryfast', abr: 160, ar: 48000, recFormat: 'mp4', keyint: 2,
  confirmStart: true, confirmStop: true, dblTrans: true, swapAfter: true, reconnect: { on: true, delay: 10, retries: 20 },
  hotkeys: {}, quick: [{ type: 'cut', dur: 0 }, { type: 'fade', dur: 300 }, { type: 'black', dur: 800 }],
  dockUI: null, statusbar: true,
  panel: { bg: '#2b2b2b', color: '#ffffff' },
  lt: { template: 'moderno', accent: '#2f8cff', bg: '#0f1116', bgOpacity: 88, color: '#ffffff', font: 'Montserrat, Segoe UI, Arial, sans-serif', titleSize: 54, subSize: 34, pos: 'left', bottom: 14, anim: 'slide', autoHide: 0 },
  lyr: {
    song: { on: true, style: 'band-bg', font: 'Montserrat, Segoe UI, Arial, sans-serif', size: 5.2, color: '#ffffff', accent: '#2f8cff', width: 80, bottom: 6, position: 'bottom', hpos: 'center', align: 'center', bandOpacity: 55, upper: false, showRef: false, refOnTop: false },
    bible: { on: true, style: 'box', font: 'Segoe UI, Arial, sans-serif', size: 4, color: '#ffffff', accent: '#2f8cff', width: 72, bottom: 6, position: 'bottom', hpos: 'center', align: 'left', bandOpacity: 80, upper: false, showRef: true, refOnTop: true }
  },
  ann: { mode: 'lt', showImage: true, showText: true, pos: 'left', width: 62, bottom: 6, accent: '#2f8cff', bg: '#0f1116', bgOpacity: 88, color: '#ffffff', font: 'Montserrat, Segoe UI, Arial, sans-serif', titleSize: 46, textSize: 30, pipSize: 34, corner: 'br' },
  lowerthirds: [{ id: 'l1', title: 'Pastor Juan Pérez', sub: 'Pastor principal' }, { id: 'l2', title: 'Bienvenidos', sub: 'Iglesia ICERC' }]
};
let cfg = JSON.parse(JSON.stringify(DEF));
const saveCfg = () => { clearTimeout(saveCfg.t); saveCfg.t = setTimeout(() => { saveCfg.t = null; window.api.dbSet('stream', cfg); }, 300); };
window.__flushSaves = async () => { if (saveCfg.t) { clearTimeout(saveCfg.t); saveCfg.t = null; await window.api.dbSet('stream', cfg); } return true; };
window.addEventListener('beforeunload', () => { if (saveCfg.t) { clearTimeout(saveCfg.t); window.api.dbSet('stream', cfg); } });
const scene = id => cfg.scenes.find(s => s.id === id) || cfg.scenes[0];
let editTarget = 'preview';
const editScene = () => scene(cfg.studioMode && editTarget === 'preview' ? cfg.preview : cfg.program);
let selSrc = null;

let out = {};                         // lo que está al aire en el proyector (lo manda la ventana de control)
let ltShown = null, ltT = 0;
let tr = null;                        // transición en curso
let streaming = false, recording = false, startedAt = 0, recorder = null;

// ---------- Audio ----------
let audioCtx, master, masterAn, audioDest;
const strips = {};                    // id → { gain, an, name }
function initAudio() {
  if (audioCtx) return;
  audioCtx = new AudioContext({ sampleRate: 48000 });
  master = audioCtx.createGain(); masterAn = audioCtx.createAnalyser(); masterAn.fftSize = 1024;
  audioDest = audioCtx.createMediaStreamDestination();
  master.connect(masterAn); master.connect(audioDest);
}
function addStrip(id, node, name) {
  initAudio();
  const gain = audioCtx.createGain(), an = audioCtx.createAnalyser(); an.fftSize = 1024;
  node.connect(gain); gain.connect(an); gain.connect(master);
  strips[id] = { gain, an, name, node };
  return strips[id];
}
function removeStrip(id) { const s = strips[id]; if (!s) return; try { s.node.disconnect(); s.gain.disconnect(); } catch {} delete strips[id]; }
async function startMic() {
  removeStrip('mic');
  if (!cfg.audio.micId) return;
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: cfg.audio.micId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } });
    initAudio(); addStrip('mic', audioCtx.createMediaStreamSource(st), 'Mic / Aux');
  } catch (e) { showErr('No se pudo abrir el audio: ' + e.message); }
}
async function startDesktop() {
  removeStrip('desk');
  if (!cfg.audio.desktop) return;
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 2, maxHeight: 2 } } });
    st.getVideoTracks().forEach(t => t.stop());
    initAudio(); addStrip('desk', audioCtx.createMediaStreamSource(st), 'Audio del escritorio');
  } catch (e) { showErr('El audio del escritorio solo funciona en Windows.'); }
}

// ---------- Fuentes en ejecución ----------
const RT = {};       // id de fuente → { key, el, ... }
const CAMS = {};     // deviceId → stream (una cámara puede estar en varias escenas)
const rtKey = s => s.type + '|' + (s.deviceId || s.sourceId || s.url || '') + '|' + (s.bw || '') + 'x' + (s.bh || '') + '|' + (s.fps || '');
async function camStream(id) {
  if (window.__demoCam) return null;
  if (!CAMS[id]) CAMS[id] = navigator.mediaDevices.getUserMedia({ video: { deviceId: id ? { exact: id } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
  return CAMS[id];
}
function videoFrom(stream) { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; v.play().catch(() => {}); return v; }
async function ensureRT(s) {
  const key = rtKey(s);
  if (RT[s.id]?.key === key) return;
  disposeRT(s.id);
  const rt = RT[s.id] = { key };
  try {
    if (s.type === 'camera') {
      if (window.__demoCam) { rt.el = window.__demoCam; return; }
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'videoinput');
      if (!s.deviceId || (cams.length && cams[0].deviceId && !cams.some(c => c.deviceId === s.deviceId))) { if (cams[0]) s.deviceId = cams[0].deviceId; }
      rt.el = videoFrom(await camStream(s.deviceId || ''));
    }
    if (s.type === 'screen' || s.type === 'window') {
      if (!s.sourceId) return;
      const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: s.sourceId, maxWidth: 3840, maxHeight: 2160, maxFrameRate: 30 } } });
      rt.stream = st; rt.el = videoFrom(st);
    }
    if (s.type === 'image' && s.url) { rt.el = new Image(); rt.el.src = s.url; }
    if (s.type === 'video' && s.url) {
      const v = document.createElement('video'); v.src = s.url; v.loop = s.loop !== false; v.playsInline = true; v.crossOrigin = 'anonymous';
      rt.el = v; v.play().catch(() => {});
      initAudio(); addStrip(s.id, audioCtx.createMediaElementSource(v), s.name);
    }
    if (s.type === 'audio' && s.deviceId) {
      const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: s.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      rt.stream = st; initAudio(); addStrip(s.id, audioCtx.createMediaStreamSource(st), s.name);
    }
    if (s.type === 'browser' && s.url && window.api.browserOpen) window.api.browserOpen({ id: s.id, url: s.url, w: s.bw || 1280, h: s.bh || 720, fps: s.fps || 15 });
  } catch (e) { rt.error = e.message; showErr(`No se pudo abrir “${s.name}”: ${e.message}`); }
}
function disposeRT(id) {
  const rt = RT[id]; if (!rt) return;
  rt.stream?.getTracks().forEach(t => t.stop());
  if (rt.el?.tagName === 'VIDEO' && !rt.el.srcObject) { rt.el.pause(); rt.el.src = ''; }
  if (rt.key?.startsWith('browser') && window.api.browserClose) window.api.browserClose(id);
  removeStrip(id); delete RT[id];
}
function syncRuntimes() {
  const ids = new Set();
  for (const sc of cfg.scenes) for (const s of sc.sources) { ids.add(s.id); ensureRT(s); }
  for (const id of Object.keys(RT)) if (!ids.has(id)) disposeRT(id);
  renderMixer();
}
window.api.onBrowserFrame?.(async (id, buf) => {
  const rt = RT[id]; if (!rt) return;
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }));
  rt.el?.close?.(); rt.el = bmp;
});

// ---------- Dibujo ----------
const ready = el => el && (el instanceof ImageBitmap || el.tagName === 'CANVAS' || (el.tagName === 'VIDEO' && el.readyState >= 2) || (el.tagName === 'IMG' && el.complete && el.naturalWidth));
const dims = el => [el.videoWidth || el.naturalWidth || el.width, el.videoHeight || el.naturalHeight || el.height];
const filterStr = f => { if (!f) return 'none'; const p = []; if (f.brightness !== 100) p.push(`brightness(${f.brightness}%)`); if (f.contrast !== 100) p.push(`contrast(${f.contrast}%)`); if (f.saturate !== 100) p.push(`saturate(${f.saturate}%)`); if (f.hue) p.push(`hue-rotate(${f.hue}deg)`); if (f.blur) p.push(`blur(${f.blur}px)`); if (f.gray) p.push(`grayscale(${f.gray}%)`); if (f.sepia) p.push(`sepia(${f.sepia}%)`); return p.join(' ') || 'none'; };
function drawMedia(c, el, s) {
  if (!ready(el)) return false;
  const [sw0, sh0] = dims(el); if (!sw0 || !sh0) return false;
  const cr = s.crop || {}, sx = sw0 * (cr.l || 0) / 100, sy = sh0 * (cr.t || 0) / 100;
  const sw = sw0 - sx - sw0 * (cr.r || 0) / 100, sh = sh0 - sy - sh0 * (cr.b || 0) / 100;
  if (sw <= 0 || sh <= 0) return false;
  let dx = s.x, dy = s.y, dw = s.w, dh = s.h;
  if (s.fit !== 'stretch') { const k = s.fit === 'contain' ? Math.min(s.w / sw, s.h / sh) : Math.max(s.w / sw, s.h / sh); dw = sw * k; dh = sh * k; dx = s.x + (s.w - dw) / 2; dy = s.y + (s.h - dh) / 2; }
  c.save(); c.beginPath(); c.rect(s.x, s.y, s.w, s.h); c.clip();
  if (s.mirror) { c.translate(s.x * 2 + s.w, 0); c.scale(-1, 1); }
  c.drawImage(el, sx, sy, sw, sh, dx, dy, dw, dh);
  c.restore(); return true;
}
function wrap(c, text, maxW) {
  const lines = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    lines.push(line);
  }
  return lines;
}
function fitLines(c, text, font, maxW, maxH, size, minSize, lh = 1.22) {
  for (let s = size; s >= minSize; s -= 2) { c.font = font.replace('{s}', s); const lines = wrap(c, text, maxW); if (lines.length * s * lh <= maxH) return { lines, size: s }; }
  c.font = font.replace('{s}', minSize); return { lines: wrap(c, text, maxW), size: minSize };
}
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const fam = f => f || 'Segoe UI, Arial, sans-serif';

// Medios del proyector (fondo y diapositivas de imagen/video)
const pm = { bg: null, bgKey: '', prog: null, progKey: '' };
function pmEl(kind, url) { if (kind === 'video') { const v = document.createElement('video'); v.src = url; v.muted = true; v.loop = true; v.playsInline = true; v.play().catch(() => {}); return v; } const i = new Image(); i.src = url; return i; }
function syncPM() {
  const m = out.main || {}, th = CP.fullTheme(m.theme), bg = m.bgOverride || th.bg, c = m.content || {};
  const bk = bg && bg.kind === 'gen' && bg.spec ? 'gen' + CP.BD.hash(bg.spec) : bg && (bg.kind === 'image' || bg.kind === 'video') ? bg.kind + bg.url : '';
  if (bk !== pm.bgKey) {
    pm.bgKey = bk; pm.bg?._player?.stop?.();
    // fondo creado: se dibuja en un lienzo propio y el estudio lo copia en cada cuadro
    if (bk && bg.kind === 'gen') { const cv = document.createElement('canvas'); cv._player = CP.BD.play(cv, bg.spec, { w: 1280 }); pm.bg = cv; }
    else pm.bg = bk ? pmEl(bg.kind, bg.url) : null;
  }
  const pk = c.kind === 'media' ? c.mediaKind + c.url : '';
  if (pk !== pm.progKey) { pm.progKey = pk; pm.prog = pk ? pmEl(c.mediaKind, c.url) : null; }
  const A = m.itemType === 'announcement' ? m.ann : null, ak = A?.image ? A.imageKind + A.image : '';
  if (ak !== pm.annKey) { pm.annKey = ak; pm.ann = ak ? pmEl(A.imageKind, A.image) : null; }
}
const liveText = () => { const m = out.main || {}, c = m.content || {}; return c.kind === 'text' && m.itemType !== 'announcement' && !m.hideText && !m.black && !m.logo && !c.isTitle ? c : null; };
function drawProgram(c, s) {
  const m = out.main || {}, th = CP.fullTheme(m.theme), ct = m.content || {}, bg = m.bgOverride || th.bg;
  const { x, y, w, h } = s;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.fillStyle = bg.kind === 'color' ? bg.color : '#000'; c.fillRect(x, y, w, h);
  if (pm.bg) { c.globalAlpha *= (bg.opacity ?? 100) / 100; drawMedia(c, pm.bg, { x, y, w, h, fit: 'cover' }); c.globalAlpha = (s.opacity ?? 100) / 100; }
  if (m.black) { c.fillStyle = '#000'; c.fillRect(x, y, w, h); c.restore(); return; }
  if (ct.kind === 'media' && pm.prog) { c.fillStyle = '#000'; c.fillRect(x, y, w, h); drawMedia(c, pm.prog, { x, y, w, h, fit: 'contain' }); c.restore(); return; }
  let text = '';
  if (!m.hideText && !m.logo) { if (ct.kind === 'list') text = (ct.title ? ct.title + '\n' : '') + (ct.items || []).map((t, i) => (ct.numbered === false ? '• ' : (i + 1) + '. ') + t).join('\n'); if (ct.kind === 'text') text = th.upper ? (ct.text || '').toUpperCase() : ct.text; if (ct.kind === 'countdown') text = (ct.title ? ct.title + '\n' : '') + CP.fmtCountdown(ct.end); }
  if (text) {
    const k = h / H;
    const { lines, size } = fitLines(c, text, `${th.bold ? 700 : 400} {s}px ${fam(th.font)}`, w * 0.86, h * 0.8, Math.round(th.size / 100 * H * k), Math.max(10, Math.round(18 * k)), th.lineHeight);
    c.fillStyle = th.color; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (th.shadow.on) { c.shadowColor = th.shadow.color; c.shadowBlur = th.shadow.blur * 2 * k; c.shadowOffsetY = th.shadow.y * 2 * k; }
    const lh = size * th.lineHeight, top = y + h / 2 - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => c.fillText(l, x + w / 2, top + i * lh));
    c.shadowColor = 'transparent';
    if (ct.ref) { c.font = `600 ${Math.round(28 * k)}px ${fam(th.font)}`; c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.fillText(ct.ref, x + w * 0.96, y + h * 0.95); }
  }
  c.restore(); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
}
// Letra en la transmisión: canciones y Biblia, cada una con su estilo
const lyrKind = () => { const t = (out.main || {}).itemType; return t === 'bible' || t === 'text' ? 'bible' : 'song'; };
const lyr = { text: '', ref: '', kind: 'song', a: 0 };
// Anuncio al aire (para la transmisión): imagen + título + texto
const annS = { a: 0, d: null };
function updateAnn() {
  const m = out.main || {}, on = m.itemType === 'announcement' && m.ann && !m.black && !m.logo && !m.hideText;
  if (on) annS.d = m.ann;
  annS.a = on ? Math.min(1, annS.a + 0.12) : Math.max(0, annS.a - 0.12);
}
function updateLyr() {
  updateAnn();
  const ct = liveText();
  if (ct) { lyr.text = ct.text; lyr.ref = ct.ref ? ct.ref.split(' · ')[0] : ''; lyr.kind = lyrKind(); }
  lyr.a = ct ? Math.min(1, lyr.a + 0.18) : Math.max(0, lyr.a - 0.18);
}
// Dibuja la letra con un estilo (st). Sirve para la capa automática, la fuente "Letra" y las vistas previas.
let lyrTop = null; // borde superior de la letra en pantalla (para que el nombre no se le encime)
function drawLyrics(c, st, text, ref, alpha = 1) {
  if (!text || alpha <= 0.01) return;
  const size = Math.round(st.size / 100 * H), refSize = Math.round(size * 0.62), pad = Math.round(size * 0.55);
  const full = st.style === 'bar';
  const bw = full ? W : W * st.width / 100;
  const bx = full ? 0 : st.hpos === 'left' ? W * 0.05 : st.hpos === 'right' ? W * 0.95 - bw : (W - bw) / 2;
  const font = `700 {s}px ${fam(st.font)}`;
  const txt = st.upper ? text.toUpperCase() : text;
  const { lines, size: fs } = fitLines(c, txt, font, bw - pad * 2.4 - (st.style === 'box' ? 12 : 0), H * 0.32, size, Math.max(16, size * 0.5), 1.22);
  const showRef = st.showRef && ref;
  const refH = showRef ? refSize * 1.45 : 0;
  const bh = lines.length * fs * 1.22 + pad * 2 + refH;
  const by = st.position === 'top' ? H * st.bottom / 100 : H * (1 - st.bottom / 100) - bh;
  if (st.position !== 'top' && alpha > 0.2) lyrTop = lyrTop == null ? by : Math.min(lyrTop, by);
  c.save(); c.globalAlpha *= alpha;
  const slide = (1 - alpha) * 18; c.translate(0, st.position === 'top' ? -slide : slide);
  const m = out.main || {}, th = CP.fullTheme(m.theme), bg = m.bgOverride || th.bg;
  const op = (st.bandOpacity ?? 55) / 100;
  if (st.style === 'band-bg') {
    c.save(); roundRect(c, bx, by, bw, bh, 14); c.clip();
    if (pm.bg) { c.filter = 'blur(3px) brightness(.9)'; drawMedia(c, pm.bg, { x: bx - 10, y: by - 10, w: bw + 20, h: bh + 20, fit: 'cover' }); c.filter = 'none'; }
    else { c.fillStyle = bg.kind === 'color' ? bg.color : '#111'; c.fillRect(bx, by, bw, bh); }
    c.fillStyle = `rgba(0,0,0,${op})`; c.fillRect(bx, by, bw, bh); c.restore();
  } else if (st.style === 'band') { c.fillStyle = `rgba(0,0,0,${op})`; roundRect(c, bx, by, bw, bh, 14); c.fill(); }
  else if (st.style === 'bar') { c.fillStyle = `rgba(0,0,0,${op})`; c.fillRect(0, by, W, bh); }
  else if (st.style === 'box') { c.fillStyle = `rgba(15,17,22,${op})`; c.fillRect(bx, by, bw, bh); c.fillStyle = st.accent; c.fillRect(bx, by, 12, bh); }
  const left = st.align === 'left', tx = left ? bx + pad * 1.2 + (st.style === 'box' ? 12 : 0) : bx + bw / 2 + (st.style === 'box' ? 6 : 0);
  c.textAlign = left ? 'left' : 'center'; c.textBaseline = 'top';
  if (st.style === 'transparent') { c.shadowColor = '#000'; c.shadowBlur = 14; c.shadowOffsetY = 3; }
  let y = by + pad;
  if (showRef && st.refOnTop) { c.font = `700 ${refSize}px ${fam(st.font)}`; c.fillStyle = st.style === 'box' ? st.accent : st.color; c.fillText(ref, tx, y); y += refH; }
  c.font = font.replace('{s}', fs); c.fillStyle = st.color;
  // centrado vertical según la altura real de las letras (no la caja tipográfica)
  const lh = fs * 1.22, areaH = lines.length * lh;
  c.textBaseline = 'alphabetic';
  const asc = c.measureText(lines[0] || 'H').actualBoundingBoxAscent || fs * 0.72;
  const desc = c.measureText(lines[lines.length - 1] || 'H').actualBoundingBoxDescent || 0;
  let ly = y + (areaH - ((lines.length - 1) * lh + asc + desc)) / 2 + asc;
  lines.forEach(l => { c.fillText(l, tx, ly); ly += lh; });
  c.textBaseline = 'top'; y += areaH;
  if (showRef && !st.refOnTop) { c.font = `600 ${refSize}px ${fam(st.font)}`; c.globalAlpha *= 0.85; c.fillText(ref, tx, y + refSize * 0.25); }
  c.restore();
}
// La fuente "Letra (lower third)" usa el estilo del tipo que está al aire
function drawLower(c) { drawLyrics(c, cfg.lyr[lyr.kind], lyr.text, lyr.ref, lyr.a); }
const hasLyricsSource = sc => sc.sources.some(s => s.visible && s.type === 'presenter' && (s.mode === 'lower' || s.mode === 'panel'));
function drawAutoLyrics(c, sc) {
  const st = cfg.lyr[lyr.kind];
  if (!st.on || hasLyricsSource(sc) || (sc.autoLyrics || {})[lyr.kind] === false) return;
  drawLyrics(c, st, lyr.text, lyr.ref, lyr.a);
}
// Anuncio en la transmisión: lower third con la imagen, imagen en una esquina o pantalla completa
const showsProjector = sc => sc.sources.some(s => s.visible && s.type === 'presenter' && s.mode === 'program' && s.w >= W * 0.6);
function drawAnn(c, A, st, alpha, img) {
  if (!A || alpha <= 0.01 || st.mode === 'off') return;
  const e = 1 - Math.pow(1 - alpha, 3), f = fam(st.font);
  const ok = ready(img);
  c.save(); c.globalAlpha *= e;
  if (st.mode === 'full') {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    if (ok) drawMedia(c, img, { x: 0, y: 0, w: W, h: H, fit: 'contain' });
    else { c.fillStyle = st.color; c.font = `700 90px ${f}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(A.title || '', W / 2, H / 2, W * 0.9); }
    c.restore(); return;
  }
  if (st.mode === 'pip') {
    const w = W * st.pipSize / 100, h = w * 9 / 16, m = 50;
    const x = st.corner.includes('l') ? m : W - w - m, y = st.corner.includes('t') ? m : H - h - m - (st.showText && A.title ? 56 : 0);
    c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 30; c.shadowOffsetY = 8;
    c.fillStyle = '#000'; roundRect(c, x, y, w, h, 16); c.fill(); c.shadowColor = 'transparent';
    c.save(); roundRect(c, x, y, w, h, 16); c.clip(); if (ok) drawMedia(c, img, { x, y, w, h, fit: 'contain' }); c.restore();
    if (st.showText && A.title) {
      c.fillStyle = CP.hexA(st.bg, st.bgOpacity); roundRect(c, x, y + h + 8, w, 48, 10); c.fill();
      c.fillStyle = st.accent; c.fillRect(x, y + h + 8, 8, 48);
      c.fillStyle = st.color; c.font = `700 28px ${f}`; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(A.title, x + 22, y + h + 32, w - 34);
    }
    c.restore(); return;
  }
  // lower third: tarjeta abajo con la imagen a la izquierda y el título/texto al lado
  const hasImg = st.showImage && A.image, ts = st.titleSize, xs = st.textSize;
  const bh = Math.max(ts * 1.6 + (st.showText && A.text ? xs * 2.7 : 0) + 30, hasImg ? 170 : 0);
  const iw = hasImg ? bh * 16 / 9 : 0;
  const bw = Math.max(W * st.width / 100, iw + 300);
  const bx = st.pos === 'center' ? (W - bw) / 2 : st.pos === 'right' ? W - bw - 70 : 70;
  const by = H * (1 - st.bottom / 100) - bh + (1 - e) * 30;
  lyrTop = lyrTop == null ? by : Math.min(lyrTop, by);
  c.fillStyle = CP.hexA(st.bg, st.bgOpacity); roundRect(c, bx, by, bw, bh, 14); c.fill();
  c.fillStyle = st.accent; c.fillRect(bx, by + 14, 8, bh - 28);
  if (hasImg) { c.save(); roundRect(c, bx + 16, by + 10, iw - 20, bh - 20, 10); c.clip(); c.fillStyle = '#000'; c.fillRect(bx + 16, by + 10, iw - 20, bh - 20); if (ok) drawMedia(c, img, { x: bx + 16, y: by + 10, w: iw - 20, h: bh - 20, fit: 'contain' }); c.restore(); }
  const tx = bx + (hasImg ? iw + 14 : 34), tw = bw - (tx - bx) - 26;
  c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = st.color;
  c.font = `500 ${xs}px ${f}`;
  const textLines = st.showText && A.text ? wrap(c, A.text.replace(/\s*\n\s*/g, ' '), tw).slice(0, 2) : [];
  const totalH = ts * 1.15 + (textLines.length ? 10 + textLines.length * xs * 1.25 : 0);
  let y = by + (bh - totalH) / 2 + ts * 0.9;
  c.font = `700 ${ts}px ${f}`; c.fillText(A.title || '', tx, y, tw);
  if (textLines.length) {
    c.font = `500 ${xs}px ${f}`; c.globalAlpha *= 0.9; y += 10 + xs * 1.1;
    textLines.forEach(l => { c.fillText(l, tx, y, tw); y += xs * 1.25; });
  }
  c.restore();
}
function drawAutoAnn(c, sc) {
  if (cfg.ann.mode === 'off' || (sc.autoLyrics || {}).ann === false || showsProjector(sc)) return;
  drawAnn(c, annS.d, cfg.ann, annS.a, pm.ann);
}
// Panel lateral (estilo Hillsong): fondo liso con la cita y el texto
function drawPanel(c, s) {
  const P = cfg.panel;
  c.fillStyle = P.bg; c.fillRect(s.x, s.y, s.w, s.h);
  const ct = liveText(); if (!ct) return;
  const m = out.main || {};
  const pad = Math.max(40, s.w * 0.09), maxW = s.w - pad * 1.6;
  c.save(); c.fillStyle = P.color; c.textBaseline = 'top';
  let y = s.y + s.h * 0.13;
  const title = ct.ref ? ct.ref.split(' · ')[0] : (m.title || '');
  if (title) { const t = fitLines(c, title, '700 {s}px Segoe UI, Arial, sans-serif', maxW, 200, 62, 30, 1.15); t.lines.forEach(l => { c.fillText(l, s.x + pad, y); y += t.size * 1.15; }); y += 44; }
  const b = fitLines(c, ct.text, '400 {s}px Segoe UI, Arial, sans-serif', maxW, s.y + s.h - y - s.h * 0.1, 54, 22, 1.28);
  b.lines.forEach(l => { c.fillText(l, s.x + pad, y); y += b.size * 1.28; });
  c.restore();
}
function drawText(c, s) {
  if (s.bgOn) { c.fillStyle = s.bg || '#000'; c.fillRect(s.x, s.y, s.w, s.h); }
  const { lines, size } = fitLines(c, s.text || '', `${s.bold ? 700 : 400} {s}px ${fam(s.font)}`, s.w * 0.96, s.h, s.size || 72, 12, 1.2);
  c.fillStyle = s.color || '#fff'; c.textBaseline = 'middle'; c.textAlign = s.align || 'center';
  if (s.shadow) { c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 12; c.shadowOffsetY = 3; }
  const lh = size * 1.2, top = s.y + s.h / 2 - (lines.length - 1) * lh / 2;
  const x = c.textAlign === 'left' ? s.x + s.w * 0.02 : c.textAlign === 'right' ? s.x + s.w * 0.98 : s.x + s.w / 2;
  lines.forEach((l, i) => c.fillText(l, x, top + i * lh));
  c.shadowColor = 'transparent'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
}
function drawPlaceholder(c, s, label) {
  c.fillStyle = '#151922'; c.fillRect(s.x, s.y, s.w, s.h);
  c.fillStyle = 'rgba(255,255,255,.3)'; c.font = `600 ${Math.max(16, Math.min(48, s.h * 0.07))}px Segoe UI, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(label, s.x + s.w / 2, s.y + s.h / 2); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
}
function drawSource(c, s) {
  if (!s.visible) return;
  c.save(); c.globalAlpha = (s.opacity ?? 100) / 100; c.filter = filterStr(s.filters);
  const el = RT[s.id]?.el;
  switch (s.type) {
    case 'camera': if (!drawMedia(c, el, s)) drawPlaceholder(c, s, RT[s.id]?.error ? 'Cámara no disponible' : 'Conectando cámara…'); break;
    case 'screen': case 'window': if (!drawMedia(c, el, s)) drawPlaceholder(c, s, s.sourceId ? 'Conectando captura…' : 'Elegí qué capturar (⚙)'); break;
    case 'image': case 'video': case 'browser': if (!drawMedia(c, el, s)) drawPlaceholder(c, s, s.url ? 'Cargando…' : 'Elegí el archivo (⚙)'); break;
    case 'color': c.fillStyle = s.color || '#000'; c.fillRect(s.x, s.y, s.w, s.h); break;
    case 'text': drawText(c, s); break;
    case 'presenter': c.filter = 'none'; if (s.mode === 'lower') drawLower(c); else if (s.mode === 'panel') drawPanel(c, s); else drawProgram(c, s); break;
  }
  c.restore();
}
function renderScene(c, sc, scale = 1, opts = {}) {
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  lyrTop = null;
  for (const s of sc.sources) drawSource(c, s);
  if (!opts.noAuto) { drawAutoAnn(c, sc); drawAutoLyrics(c, sc); }
  if (!opts.noLT) drawNameLT(c);
  c.setTransform(1, 0, 0, 1, 0, 0);
}
// Lower third de nombre (título + subtítulo) con plantillas
let ltSince = 0;
function drawNameLT(c, lt = ltShown, t = ltT, L = cfg.lt) {
  if (!lt || t <= 0) return;
  const e = 1 - Math.pow(1 - Math.min(1, t), 3);
  const ts = L.titleSize || 54, ss = L.subSize || 34, f = fam(L.font);
  c.save();
  c.font = `700 ${ts}px ${f}`; const tw = c.measureText(lt.title).width;
  c.font = `500 ${ss}px ${f}`; const sw = lt.sub ? c.measureText(lt.sub).width : 0;
  const padX = ts * 0.75, boxH = ts * 1.75, subH = ss * 1.6;
  const w = Math.max(tw, sw) + padX * 2;
  const totalH = boxH + (lt.sub ? subH : 0);
  const x0 = L.pos === 'center' ? (W - w) / 2 : L.pos === 'right' ? W - w - 110 : 110;
  let y0 = H * (1 - (L.bottom ?? 14) / 100) - totalH;
  if (lyrTop != null && y0 + totalH > lyrTop - 16) y0 = lyrTop - 16 - totalH;
  const slide = L.anim === 'slide' ? (1 - e) * 70 : 0;
  const x = x0 - (L.pos === 'right' ? -slide : slide);
  c.globalAlpha = e;
  const bg = CP.hexA(L.bg, L.bgOpacity), grow = L.anim === 'slide' ? e : 1;
  c.textBaseline = 'middle';
  if (L.template === 'moderno') {
    c.fillStyle = L.accent; c.fillRect(x, y0, 12, totalH);
    c.fillStyle = bg; c.fillRect(x + 12, y0, w * grow, boxH);
    c.fillStyle = L.color; c.font = `700 ${ts}px ${f}`; c.fillText(lt.title, x + 12 + padX * 0.6, y0 + boxH / 2);
    if (lt.sub) { c.fillStyle = L.accent; c.fillRect(x + 12, y0 + boxH, (sw + padX * 1.2) * grow, subH); c.fillStyle = L.color; c.font = `500 ${ss}px ${f}`; c.fillText(lt.sub, x + 12 + padX * 0.6, y0 + boxH + subH / 2); }
  } else if (L.template === 'caja') {
    c.fillStyle = bg; roundRect(c, x, y0, w, totalH + ss * 0.3, 16); c.fill();
    c.fillStyle = L.accent; c.fillRect(x + padX, y0, Math.min(140, w - padX * 2), 6);
    c.fillStyle = L.color; c.font = `700 ${ts}px ${f}`; c.fillText(lt.title, x + padX, y0 + boxH / 2 + 4);
    if (lt.sub) { c.globalAlpha = e * 0.8; c.font = `500 ${ss}px ${f}`; c.fillText(lt.sub, x + padX, y0 + boxH + subH / 2 - ss * 0.15); }
  } else if (L.template === 'minimal') {
    c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = 14; c.shadowOffsetY = 3;
    c.fillStyle = L.color; c.font = `700 ${ts}px ${f}`; c.fillText(lt.title, x, y0 + boxH / 2);
    c.shadowColor = 'transparent'; c.fillStyle = L.accent; c.fillRect(x, y0 + boxH * 0.92, Math.max(tw, sw) * grow, 5);
    if (lt.sub) { c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = 12; c.fillStyle = L.color; c.font = `500 ${ss}px ${f}`; c.fillText(lt.sub, x, y0 + boxH + subH / 2); }
  } else if (L.template === 'pildora') {
    c.fillStyle = L.accent; roundRect(c, x, y0, (tw + padX * 2) * grow, boxH, boxH / 2); c.fill();
    c.fillStyle = L.color; c.font = `700 ${ts}px ${f}`; c.fillText(lt.title, x + padX, y0 + boxH / 2);
    if (lt.sub) { c.fillStyle = bg; roundRect(c, x + padX * 0.5, y0 + boxH + 8, (sw + padX * 1.4) * grow, subH, subH / 2); c.fill(); c.fillStyle = L.color; c.font = `500 ${ss}px ${f}`; c.fillText(lt.sub, x + padX * 1.2, y0 + boxH + 8 + subH / 2); }
  }
  c.restore();
}

// ---------- Transiciones ----------
function transitionTo(id, type = cfg.tr.type, dur = cfg.tr.dur) {
  if (!cfg.scenes.find(s => s.id === id)) return;
  if (id === cfg.program && !tr) return;
  if (type === 'cut' || dur <= 0) tr = null; else tr = { from: cfg.program, to: id, start: performance.now(), dur, type };
  cfg.program = id; saveCfg(); renderScenes(); sendState();
}
const ease = p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
function sceneWeight(id) {
  if (!tr) return id === cfg.program ? 1 : 0;
  const p = ease(Math.min(1, (performance.now() - tr.start) / tr.dur));
  return id === tr.to ? p : id === tr.from ? 1 - p : 0;
}

// ---------- Bucle de dibujo ----------
function frame() {
  syncPM();
  updateLyr();
  if (ltShown && cfg.lt.autoHide > 0 && Date.now() - ltSince > cfg.lt.autoHide * 1000) { ltShown = null; renderLTs(); sendState(); }
  ltT = ltShown ? Math.min(1, ltT + (cfg.lt.anim === 'fade' ? 0.09 : 0.07)) : Math.max(0, ltT - 0.1);
  if (tr && performance.now() - tr.start >= tr.dur) tr = null;
  if (!tr && tbarP > 0 && cfg.studioMode) {
    renderScene(actx, scene(cfg.program)); renderScene(bctx, scene(cfg.preview));
    ctx.drawImage(bufA, 0, 0); ctx.globalAlpha = tbarP; ctx.drawImage(bufB, 0, 0); ctx.globalAlpha = 1;
  } else if (!tr) renderScene(ctx, scene(cfg.program));
  else {
    const p = ease((performance.now() - tr.start) / tr.dur);
    renderScene(actx, scene(tr.from)); renderScene(bctx, scene(tr.to));
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (tr.type === 'fade') { ctx.drawImage(bufA, 0, 0); ctx.globalAlpha = p; ctx.drawImage(bufB, 0, 0); ctx.globalAlpha = 1; }
    else if (tr.type === 'black') { if (p < .5) { ctx.drawImage(bufA, 0, 0); ctx.fillStyle = `rgba(0,0,0,${p * 2})`; } else { ctx.drawImage(bufB, 0, 0); ctx.fillStyle = `rgba(0,0,0,${(1 - p) * 2})`; } ctx.fillRect(0, 0, W, H); }
    else if (tr.type === 'slide') { ctx.drawImage(bufA, -p * W, 0); ctx.drawImage(bufB, (1 - p) * W, 0); }
    else if (tr.type === 'swipe') { ctx.drawImage(bufA, 0, 0); ctx.drawImage(bufB, (1 - p) * W, 0); }
  }
  if (cfg.studioMode) renderScene(pctx, scene(cfg.preview), 0.5);
  updateSel();
  fpsCount++;
}
let tbarP = 0, fpsCount = 0, fpsReal = 30, loopT = null;
function setFps() { clearInterval(loopT); loopT = setInterval(frame, 1000 / (cfg.fps || 30)); }
setFps();
setInterval(() => { fpsReal = fpsCount; fpsCount = 0; }, 1000);

// Volumen de cada canal: global siempre; los de escena solo cuando su escena está en el programa
const toGain = v => Math.pow(v / 100, 2);
setInterval(() => {
  if (!audioCtx) return;
  const t = audioCtx.currentTime, set = (g, v) => g.gain.setTargetAtTime(v, t, 0.05);
  if (strips.mic) set(strips.mic.gain, cfg.audio.micMute ? 0 : toGain(cfg.audio.micVol));
  if (strips.desk) set(strips.desk.gain, cfg.audio.deskMute ? 0 : toGain(cfg.audio.deskVol));
  set(master, toGain(cfg.audio.masterVol));
  for (const sc of cfg.scenes) for (const s of sc.sources) if (strips[s.id]) set(strips[s.id].gain, s.mute || !s.visible ? 0 : toGain(s.vol ?? 100) * sceneWeight(sc.id));
  // vúmetros
  document.querySelectorAll('.strip').forEach(el => {
    const an = el.dataset.id === 'master' ? masterAn : strips[el.dataset.id]?.an; if (!an) return;
    const a = new Float32Array(an.fftSize); an.getFloatTimeDomainData(a);
    let pk = 0; for (const v of a) pk = Math.max(pk, Math.abs(v));
    const db = pk > 0 ? 20 * Math.log10(pk) : -60;
    el.querySelector('.meter div').style.width = Math.max(0, Math.min(100, (db + 60) / 60 * 100)) + '%';
  });
}, 60);

// ---------- Escenas automáticas ----------
let lastAutoKey = '';
function autoKey() {
  const m = out.main || {}, c = m.content || {}, t = m.itemType || 'none';
  if (!c.kind || c.kind === 'none') return 'none';
  if (t === 'announcement') return m.black || m.logo ? 'none' : t;
  if (['song', 'bible', 'text'].includes(t) && !liveText()) return 'none';
  return t;
}
function applyAuto() {
  if (!cfg.autoOn) return;
  const k = autoKey(); if (k === lastAutoKey) return; lastAutoKey = k;
  const id = cfg.autoMap[k]; if (id && id !== cfg.program) transitionTo(id);
}

// ---------- Selección y edición con el mouse ----------
// Recuadro rojo con 8 puntos para cambiar el tamaño (se dibuja encima, no sale en la transmisión)
const selBox = document.createElement('div');
selBox.style.cssText = 'position:fixed;border:2px solid #ff3b3b;pointer-events:none;z-index:4;display:none;box-sizing:border-box';
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HPOS = { nw: [0, 0], n: [.5, 0], ne: [1, 0], e: [1, .5], se: [1, 1], s: [.5, 1], sw: [0, 1], w: [0, .5] };
const CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
for (const h of HANDLES) { const d = document.createElement('div'); d.dataset.h = h; d.style.cssText = `position:absolute;width:12px;height:12px;background:#ff3b3b;border:2px solid #fff;border-radius:2px;left:calc(${HPOS[h][0] * 100}% - 7px);top:calc(${HPOS[h][1] * 100}% - 7px)`; selBox.appendChild(d); }
document.body.appendChild(selBox);
const editCanvas = () => cfg.studioMode && editTarget === 'preview' ? pv : cv;
// Área donde realmente se ve la imagen dentro del lienzo (respeta 16:9 sin estirar)
function canvasRect(c = editCanvas()) {
  const b = c.getBoundingClientRect(), k = Math.min(b.width / W, b.height / H);
  const w = W * k, h = H * k;
  return { r: { left: b.left + (b.width - w) / 2, top: b.top + (b.height - h) / 2, width: w, height: h }, k };
}
const selected = () => editScene().sources.find(x => x.id === selSrc);
function updateSel() {
  const s = selected();
  if (!s || !cfg.docks || s.type === 'audio') { selBox.style.display = 'none'; return; }
  const { r, k } = canvasRect();
  if (!r.width) { selBox.style.display = 'none'; return; }
  // el recuadro se limita al área visible del lienzo para que los puntos se puedan agarrar
  const x1 = Math.max(0, s.x) * k, y1 = Math.max(0, s.y) * k, x2 = Math.min(W, s.x + s.w) * k, y2 = Math.min(H, s.y + s.h) * k;
  selBox.style.display = 'block';
  selBox.style.left = r.left + x1 + 'px'; selBox.style.top = r.top + y1 + 'px';
  selBox.style.width = Math.max(6, x2 - x1) + 'px'; selBox.style.height = Math.max(6, y2 - y1) + 'px';
  selBox.style.borderStyle = s.locked ? 'dashed' : 'solid';
  selBox.querySelectorAll('[data-h]').forEach(d => d.style.display = s.locked ? 'none' : 'block');
}
// ¿Qué punto está bajo el mouse? (en píxeles de pantalla, con margen generoso)
function handleAt(e, s) {
  const { r, k } = canvasRect();
  const x1 = r.left + Math.max(0, s.x) * k, y1 = r.top + Math.max(0, s.y) * k, x2 = r.left + Math.min(W, s.x + s.w) * k, y2 = r.top + Math.min(H, s.y + s.h) * k;
  for (const h of HANDLES) { const hx = x1 + (x2 - x1) * HPOS[h][0], hy = y1 + (y2 - y1) * HPOS[h][1]; if (Math.abs(e.clientX - hx) <= 11 && Math.abs(e.clientY - hy) <= 11) return h; }
  return null;
}
const pickable = s => s.visible && !(s.type === 'presenter' && s.mode === 'lower') && s.type !== 'audio';
let drag = null;
function onDown(e) {
  const target = cfg.studioMode && e.currentTarget === pv ? 'preview' : 'program';
  if (target !== editTarget) { editTarget = target; selSrc = null; renderScenes(); }
  const { r, k } = canvasRect(), px = (e.clientX - r.left) / k, py = (e.clientY - r.top) / k;
  const sc = editScene(), cur = selected();
  const h = cur && !cur.locked ? handleAt(e, cur) : null;
  if (h && e.button === 0) { drag = { s: cur, mode: h, px, py, o: { ...cur } }; e.preventDefault(); return; }
  const hit = [...sc.sources].reverse().find(s => pickable(s) && px >= s.x && px <= s.x + s.w && py >= s.y && py <= s.y + s.h);
  selSrc = hit?.id || null; renderSources();
  if (hit && !hit.locked && e.button === 0) { drag = { s: hit, mode: 'move', px, py, o: { ...hit } }; e.preventDefault(); }
}
function onHover(e) {
  if (drag) return;
  const c = e.currentTarget, cur = selected();
  const isEdit = cfg.studioMode ? true : c === cv;
  if (!isEdit) return;
  const h = cur && !cur.locked && (c === editCanvas()) ? handleAt(e, cur) : null;
  if (h) { c.style.cursor = CURSOR[h]; return; }
  const { r, k } = canvasRect(c), px = (e.clientX - r.left) / k, py = (e.clientY - r.top) / k;
  const sc = scene(cfg.studioMode && c === pv ? cfg.preview : cfg.program);
  const hit = [...sc.sources].reverse().find(s => pickable(s) && px >= s.x && px <= s.x + s.w && py >= s.y && py <= s.y + s.h);
  c.style.cursor = hit && !hit.locked ? 'move' : 'default';
}
const SNAP = 14;
function onMove(e) {
  if (!drag) return;
  const { r, k } = canvasRect(), px = (e.clientX - r.left) / k, py = (e.clientY - r.top) / k;
  const dx = px - drag.px, dy = py - drag.py, s = drag.s, o = drag.o;
  if (drag.mode === 'move') {
    s.x = Math.round(o.x + dx); s.y = Math.round(o.y + dy);
    if (Math.abs(s.x) < SNAP) s.x = 0; if (Math.abs(s.y) < SNAP) s.y = 0;
    if (Math.abs(s.x + s.w - W) < SNAP) s.x = W - s.w; if (Math.abs(s.y + s.h - H) < SNAP) s.y = H - s.h;
    if (Math.abs(s.x + s.w / 2 - W / 2) < SNAP) s.x = Math.round(W / 2 - s.w / 2); if (Math.abs(s.y + s.h / 2 - H / 2) < SNAP) s.y = Math.round(H / 2 - s.h / 2);
    return;
  }
  const m = drag.mode;
  let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
  if (m.includes('w')) x1 = Math.min(x2 - 20, o.x + dx);
  if (m.includes('e')) x2 = Math.max(x1 + 20, o.x + o.w + dx);
  if (m.includes('n')) y1 = Math.min(y2 - 20, o.y + dy);
  if (m.includes('s')) y2 = Math.max(y1 + 20, o.y + o.h + dy);
  // las esquinas mantienen la proporción en cámaras, imágenes y videos (Shift = libre)
  if (m.length === 2 && !e.shiftKey && ['camera', 'image', 'video', 'screen', 'window', 'browser'].includes(s.type)) {
    const ar = o.w / o.h, nw = x2 - x1, nh = nw / ar;
    if (m.includes('n')) y1 = y2 - nh; else y2 = y1 + nh;
  }
  for (const v of [0, W]) { if (Math.abs(x1 - v) < SNAP) x1 = v; if (Math.abs(x2 - v) < SNAP) x2 = v; }
  for (const v of [0, H]) { if (Math.abs(y1 - v) < SNAP) y1 = v; if (Math.abs(y2 - v) < SNAP) y2 = v; }
  s.x = Math.round(x1); s.y = Math.round(y1); s.w = Math.round(x2 - x1); s.h = Math.round(y2 - y1);
}
function onUp() { if (drag) { drag = null; saveCfg(); } }
for (const c of [cv, pv]) {
  c.addEventListener('pointerdown', onDown); c.addEventListener('pointermove', onHover);
  c.addEventListener('dblclick', () => { const s = selected(); if (s) openProps(s); });
  c.addEventListener('contextmenu', e => { e.preventDefault(); const s = selected(); if (s) sourceMenu(e, s); else menuAt(e, [['＋ Agregar fuente…', () => addSourceMenu($('#srcAdd'))], ['⚙ Opciones de la escena…', openSceneProps]]); });
}
window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
// Flechas del teclado: mover la fuente elegida (con Alt) — sin Alt siguen pasando diapositivas
function nudge(e) {
  const s = selected(); if (!s || s.locked || !e.altKey) return false;
  const st = e.shiftKey ? 20 : 2, d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
  if (!d) return false; s.x += d[0]; s.y += d[1]; saveCfg(); return true;
}

// ---------- Paneles ----------
const ICON = { camera: '🎥', screen: '🖥', window: '🪟', image: '🖼', video: '🎬', browser: '🌐', audio: '🎙', color: '🎨', text: '🔤', presenter: '✝' };
function renderScenes() {
  const box = $('#scenes'); box.innerHTML = '';
  for (const sc of cfg.scenes) {
    const d = document.createElement('div');
    d.className = 'it' + (sc.id === editScene().id ? ' sel' : '') + (sc.id === cfg.program ? ' prog' : '') + (cfg.studioMode && sc.id === cfg.preview ? ' prev' : '');
    const off = sc.autoLyrics && (sc.autoLyrics.song === false || sc.autoLyrics.bible === false);
    d.innerHTML = `<span class="t">${esc(sc.name)}</span>${off ? '<span class="muted" title="Letra automática apagada en esta escena">✝̸</span>' : ''}${sc.id === cfg.program ? '<span class="muted">al aire</span>' : ''}`;
    d.onclick = () => { if (cfg.studioMode) { cfg.preview = sc.id; editTarget = 'preview'; saveCfg(); } else transitionTo(sc.id); selSrc = null; renderScenes(); renderSources(); };
    d.ondblclick = () => { if (cfg.studioMode && cfg.dblTrans !== false) { cfg.preview = sc.id; studioTransition(); } };
    d.oncontextmenu = e => { e.preventDefault(); d.onclick(); menuAt(e, [
      ...(cfg.studioMode ? [['▶ Pasar al aire', () => { cfg.preview = sc.id; studioTransition(); }]] : []),
      ['✎ Renombrar', () => $('#scRen').click()], ['⧉ Duplicar', () => $('#scDup').click()], ['⚙ Opciones de la escena…', openSceneProps],
      ['▲ Subir', () => $('#scUp').click()], ['▼ Bajar', () => $('#scDown').click()], '-', ['🗑 Quitar escena', () => $('#scDel').click(), { dis: cfg.scenes.length < 2 }]]); };
    box.appendChild(d);
  }
  $('#pgName').textContent = scene(cfg.program).name; $('#pvName').textContent = cfg.studioMode ? scene(cfg.preview).name : '';
  renderSources();
}
function renderSources() {
  const sc = editScene(), box = $('#sources'); box.innerHTML = '';
  $('#srcScene').textContent = '· ' + sc.name;
  [...sc.sources].reverse().forEach(s => {
    const d = document.createElement('div');
    d.className = 'it' + (s.id === selSrc ? ' sel' : '') + (s.visible ? '' : ' hidden');
    d.innerHTML = `<span class="ic">${ICON[s.type] || '•'}</span><span class="t">${esc(s.name)}</span>`;
    const eye = document.createElement('button'); eye.className = 'b' + (s.visible ? '' : ' off'); eye.textContent = '👁'; eye.title = 'Mostrar/ocultar';
    eye.onclick = e => { e.stopPropagation(); s.visible = !s.visible; saveCfg(); renderSources(); renderMixer(); };
    const lock = document.createElement('button'); lock.className = 'b' + (s.locked ? '' : ' off'); lock.textContent = '🔒'; lock.title = 'Bloquear posición';
    lock.onclick = e => { e.stopPropagation(); s.locked = !s.locked; saveCfg(); renderSources(); };
    d.append(eye, lock);
    d.onclick = () => { selSrc = s.id; renderSources(); };
    d.ondblclick = () => openProps(s);
    d.oncontextmenu = e => { e.preventDefault(); selSrc = s.id; renderSources(); sourceMenu(e, s); };
    box.appendChild(d);
  });
  if (!sc.sources.length) box.innerHTML = '<div class="muted" style="padding:8px">Escena vacía. Tocá ＋ para agregar fuentes.</div>';
  const cur = sc.sources.find(x => x.id === selSrc);
  $('#ctxName').textContent = cur ? cur.name : 'Ninguna fuente seleccionada'; $('#ctxName').classList.toggle('on', !!cur);
  $('#ctxProps').disabled = $('#ctxFilt').disabled = !cur;
}
function renderMixer() {
  const box = $('#mixer'); box.innerHTML = '';
  const row = (id, name, vol, mute, onVol, onMute) => {
    const d = document.createElement('div'); d.className = 'strip' + (id === 'master' ? ' master' : ''); d.dataset.id = id;
    const dbv = vol > 0 ? (20 * Math.log10(toGain(vol))).toFixed(1) + ' dB' : '-∞';
    d.innerHTML = `<span class="n">${esc(name)}</span><span class="db">${dbv}</span><div class="meter"><div></div></div><div class="ctl"><input type="range" min="0" max="100" value="${vol}">${onMute ? `<button class="${mute ? 'm' : ''}" title="Silenciar">${mute ? '🔇' : '🔊'}</button>` : ''}</div>`;
    d.querySelector('input').oninput = e => { onVol(+e.target.value); d.querySelector('.db').textContent = +e.target.value > 0 ? (20 * Math.log10(toGain(+e.target.value))).toFixed(1) + ' dB' : '-∞'; saveCfg(); };
    if (onMute) d.querySelector('button').onclick = () => { onMute(); saveCfg(); renderMixer(); };
    box.appendChild(d);
  };
  row('master', 'Salida (master)', cfg.audio.masterVol, false, v => cfg.audio.masterVol = v);
  if (cfg.audio.micId) row('mic', 'Mic / Aux', cfg.audio.micVol, cfg.audio.micMute, v => cfg.audio.micVol = v, () => cfg.audio.micMute = !cfg.audio.micMute);
  if (cfg.audio.desktop) row('desk', 'Audio del escritorio', cfg.audio.deskVol, cfg.audio.deskMute, v => cfg.audio.deskVol = v, () => cfg.audio.deskMute = !cfg.audio.deskMute);
  for (const sc of cfg.scenes) for (const s of sc.sources) if (s.type === 'video' || s.type === 'audio') row(s.id, `${s.name} · ${sc.name}`, s.vol ?? 100, !!s.mute, v => s.vol = v, () => s.mute = !s.mute);
  if (!cfg.audio.micId) box.insertAdjacentHTML('beforeend', '<div class="muted">Elegí la entrada de audio (mezcladora) en ⚙ Ajustes → Audio.</div>');
}
function renderLTs() {
  const box = $('#lts'); box.innerHTML = '';
  for (const l of cfg.lowerthirds) {
    const d = document.createElement('div'); d.className = 'it lt' + (ltShown?.id === l.id ? ' sel' : '');
    d.innerHTML = `<span class="t"><b></b><span class="s"></span></span>`;
    d.querySelector('b').textContent = l.title; d.querySelector('.s').textContent = l.sub || '';
    const ed = document.createElement('button'); ed.className = 'b'; ed.textContent = '✎'; ed.onclick = e => { e.stopPropagation(); editLT(l); };
    const del = document.createElement('button'); del.className = 'b'; del.textContent = '🗑'; del.onclick = e => { e.stopPropagation(); cfg.lowerthirds = cfg.lowerthirds.filter(x => x !== l); if (ltShown?.id === l.id) ltShown = null; saveCfg(); renderLTs(); };
    d.append(ed, del);
    d.onclick = () => toggleLT(l.id);
    box.appendChild(d);
  }
}
function toggleLT(id) { const l = cfg.lowerthirds.find(x => x.id === id); ltShown = ltShown?.id === id ? null : l || null; if (ltShown) { ltT = 0; ltSince = Date.now(); } renderLTs(); sendState(); }
function ui() {
  document.body.classList.toggle('studio', !!cfg.studioMode);
  document.body.classList.toggle('nodocks', !cfg.docks);
  $('#showDocks').hidden = cfg.docks;
  $('#studioMode').classList.toggle('on', !!cfg.studioMode); $('#ctxMv').classList.toggle('on', !$('#mv').hidden || !!(mvChild && !mvChild.closed));
  $('#goLive').textContent = reconnecting ? 'Reconectando… (cancelar)' : streaming ? 'Detener transmisión' : 'Iniciar transmisión';
  $('#goLive').classList.toggle('stop', streaming || reconnecting);
  $('#goRec').textContent = recording && !streaming ? 'Detener grabación' : 'Iniciar grabación';
  $('#goRec').classList.toggle('stop', recording && !streaming);
  $('#sbLive').classList.toggle('on', streaming); $('#sbRec').classList.toggle('on', recording);
  document.querySelector('.statusbar').hidden = cfg.statusbar === false;
  renderQuick();
  $('#goRec').disabled = streaming;
  $('#goRec').title = streaming ? (cfg.record ? 'Se está grabando junto con la transmisión' : 'Activá la grabación en Ajustes antes de transmitir') : '';
  $('#bLive').hidden = !streaming; $('#bRec').hidden = !recording;
  cv.parentElement.classList.toggle('live', streaming);
  $('#lySong').checked = cfg.lyr.song.on; $('#lyBible').checked = cfg.lyr.bible.on; $('#anMode').value = cfg.ann.mode;
  $('#trType').value = cfg.tr.type; $('#trDur').value = cfg.tr.dur; $('#autoOn').checked = cfg.autoOn;
  renderScenes(); renderMixer(); renderLTs();
}

// ---------- Ventanas (modales) ----------
function modal(html, cls = '') { $('#mbox').className = 'mbox ' + cls; $('#mbox').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; $('#mbox').innerHTML = ''; }
function ask(title, value) {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3><input type="text" id="aIn" value="${esc(value || '')}"><div class="btns"><button id="aNo">Cancelar</button><button class="p" id="aOk">Aceptar</button></div>`);
    const i = $('#aIn'); i.focus(); i.select();
    const done = v => { closeModal(); res(v); };
    $('#aOk').onclick = () => done(i.value.trim()); $('#aNo').onclick = () => done(null);
    i.onkeydown = e => { if (e.key === 'Enter') done(i.value.trim()); if (e.key === 'Escape') done(null); };
  });
}
async function deviceOptions(kind, sel) {
  let devs = [];
  try { devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === kind); } catch {}
  return '<option value="">— Elegir —</option>' + devs.map((d, i) => `<option value="${d.deviceId}" ${d.deviceId === sel ? 'selected' : ''}>${esc(d.label || (kind === 'videoinput' ? 'Cámara ' : 'Entrada ') + (i + 1))}</option>`).join('');
}

const TYPE_LABEL = { camera: 'Cámara / capturadora de video', screen: 'Captura de pantalla', window: 'Captura de ventana', image: 'Imagen', video: 'Video (archivo)', browser: 'Enlace web', audio: 'Entrada de audio', color: 'Color', text: 'Texto', presenter: 'Letra / proyector de ICERC' };
function addSourceMenu(btn) {
  const m = $('#menu');
  const items = [['camera'], ['screen'], ['window'], ['image'], ['video'], ['browser'], ['audio'], ['color'], ['text'], ['presenter', 'lower', '✝ Letra como lower third'], ['presenter', 'panel', '✝ Letra en panel lateral'], ['presenter', 'program', '✝ Proyector completo']];
  m.innerHTML = items.map(([t, mode, l], i) => `<button data-i="${i}">${l || ICON[t] + ' ' + TYPE_LABEL[t]}</button>`).join('');
  const r = btn.getBoundingClientRect(); m.style.left = r.left + 'px'; m.style.top = Math.max(10, r.top - 12 - items.length * 33) + 'px'; m.hidden = false;
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const [t, mode, l] = items[+b.dataset.i];
    const extra = { camera: {}, screen: {}, window: {}, image: { fit: 'contain' }, video: { fit: 'contain', loop: true, vol: 100 }, browser: { url: 'https://', bw: 1280, bh: 720, fps: 15 }, audio: { vol: 100 }, color: { color: '#000000' }, text: { text: 'Texto', font: 'Segoe UI, Arial, sans-serif', size: 80, color: '#ffffff', bold: true, align: 'center', shadow: true }, presenter: { mode } }[t];
    const box = t === 'text' ? [160, 420, 1600, 240] : t === 'audio' ? [0, 0, 0, 0] : [0, 0, W, H];
    const s = S(t, (l ? l.replace('✝ ', '') : TYPE_LABEL[t]), ...box, extra);
    if (t === 'presenter' && mode === 'panel') { s.w = 710; }
    editScene().sources.push(s); selSrc = s.id; m.hidden = true;
    saveCfg(); renderSources(); openProps(s, true);
  };
}
document.addEventListener('pointerdown', e => { if (!$('#menu').hidden && !e.target.closest('#menu, #srcAdd, [data-menu], #qAdd, #tMenu')) closeMenu(); });

async function openProps(s, isNew = false) {
  if (!s) return;
  const t = s.type;
  let body = '';
  if (t === 'camera') body = `<span>Dispositivo</span><select id="pDev">${await deviceOptions('videoinput', s.deviceId)}</select>`;
  if (t === 'audio') body = `<span>Dispositivo</span><select id="pDev">${await deviceOptions('audioinput', s.deviceId)}</select>`;
  if (t === 'screen' || t === 'window') body = `<span>${t === 'screen' ? 'Pantalla' : 'Ventana'}</span><div><div class="grid" id="pPick">Buscando…</div></div>`;
  if (t === 'image' || t === 'video') body = `<span>Archivo</span><div><button id="pFile">Elegir ${t === 'image' ? 'imagen' : 'video'}…</button> <span class="muted" id="pFileN">${esc(s.fileName || '')}</span></div>${t === 'video' ? `<span>Opciones</span><div><label class="chk"><input type="checkbox" id="pLoop" ${s.loop !== false ? 'checked' : ''}> Repetir en loop</label></div>` : ''}`;
  if (t === 'browser') body = `<span>Dirección (URL)</span><input type="text" id="pUrl" value="${esc(s.url)}"><span>Tamaño de la página</span><div><input type="number" id="pBw" value="${s.bw}" style="width:80px"> × <input type="number" id="pBh" value="${s.bh}" style="width:80px"> · <input type="number" id="pFps" value="${s.fps}" style="width:60px"> fps</div>${window.api.browserOpen ? '' : '<span></span><div class="muted">Los enlaces web funcionan en la app instalada.</div>'}`;
  if (t === 'color') body = `<span>Color</span><input type="color" id="pColor" value="${s.color}">`;
  if (t === 'text') body = `<span>Texto</span><textarea id="pText" rows="3">${esc(s.text)}</textarea><span>Fuente</span><input type="text" id="pFont" value="${esc(s.font)}"><span>Tamaño / color</span><div><input type="number" id="pSize" value="${s.size}" style="width:80px"> <input type="color" id="pTColor" value="${s.color}"> <label class="chk" style="display:inline-flex"><input type="checkbox" id="pBold" ${s.bold ? 'checked' : ''}> Negrita</label> <label class="chk" style="display:inline-flex"><input type="checkbox" id="pShadow" ${s.shadow ? 'checked' : ''}> Sombra</label></div><span>Alineación</span><select id="pAlign"><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select><span>Fondo</span><div><label class="chk" style="display:inline-flex"><input type="checkbox" id="pBgOn" ${s.bgOn ? 'checked' : ''}> Con fondo</label> <input type="color" id="pBg" value="${s.bg || '#000000'}"></div>`;
  if (t === 'presenter') body = `<span>Muestra</span><select id="pMode"><option value="lower">Letra como lower third</option><option value="panel">Letra en panel lateral</option><option value="program">Proyector completo</option></select><span></span><div class="muted">Toma lo que está al aire en ICERC Presenter (canciones, Biblia, predicador, anuncios). El estilo y las medidas se ajustan en 🎨 Estilo y medidas de la letra (panel “Letra y lower thirds”); el del panel lateral en ⚙ Ajustes.</div>`;
  const geo = t === 'audio' ? '' : `<span>Posición (x, y)</span><div><input type="number" id="gX" value="${s.x}" style="width:80px"> <input type="number" id="gY" value="${s.y}" style="width:80px"></div>
    <span>Tamaño (ancho × alto)</span><div><input type="number" id="gW" value="${s.w}" style="width:80px"> × <input type="number" id="gH" value="${s.h}" style="width:80px"> <button id="gFull">Pantalla completa</button> <button id="gCenter">Centrar</button></div>
    <span>Ajuste</span><select id="gFit"><option value="cover">Rellenar (recorta)</option><option value="contain">Mostrar todo</option><option value="stretch">Estirar</option></select>
    <span>Recorte % (izq, arr, der, abajo)</span><div>${['l', 't', 'r', 'b'].map(k => `<input type="number" id="gC${k}" value="${s.crop[k]}" min="0" max="90" style="width:62px">`).join(' ')}</div>
    <span>Opciones</span><div><label class="chk" style="display:inline-flex"><input type="checkbox" id="gMirror" ${s.mirror ? 'checked' : ''}> Espejar</label></div>`;
  modal(`<h3>${ICON[t]} ${isNew ? 'Nueva fuente: ' : ''}${esc(TYPE_LABEL[t])}</h3><div class="form"><span>Nombre</span><input type="text" id="pName" value="${esc(s.name)}">${body}${geo}</div><div class="btns">${isNew ? '<button id="pCancel">Cancelar</button>' : ''}<button id="pFilt">✨ Filtros…</button><button class="p" id="pOk">Listo</button></div>`);
  const f = id => document.getElementById(id);
  if (f('pAlign')) f('pAlign').value = s.align; if (f('pMode')) f('pMode').value = s.mode; if (f('gFit')) f('gFit').value = s.fit;
  const read = () => {
    s.name = f('pName').value || s.name;
    if (f('pDev')) s.deviceId = f('pDev').value;
    if (f('pLoop')) s.loop = f('pLoop').checked;
    if (f('pUrl')) { s.url = f('pUrl').value.trim(); s.bw = +f('pBw').value || 1280; s.bh = +f('pBh').value || 720; s.fps = +f('pFps').value || 15; }
    if (f('pColor')) s.color = f('pColor').value;
    if (f('pText')) Object.assign(s, { text: f('pText').value, font: f('pFont').value, size: +f('pSize').value, color: f('pTColor').value, bold: f('pBold').checked, shadow: f('pShadow').checked, align: f('pAlign').value, bgOn: f('pBgOn').checked, bg: f('pBg').value });
    if (f('pMode')) s.mode = f('pMode').value;
    if (f('gX')) { s.x = +f('gX').value; s.y = +f('gY').value; s.w = +f('gW').value; s.h = +f('gH').value; s.fit = f('gFit').value; s.mirror = f('gMirror').checked; s.crop = { l: +f('gCl').value, t: +f('gCt').value, r: +f('gCr').value, b: +f('gCb').value }; }
  };
  $('#mbox').querySelectorAll('input,select,textarea').forEach(el => el.addEventListener('input', () => { read(); }));
  if (f('pDev')) f('pDev').onchange = () => { read(); ensureRT(s).then(renderMixer); };
  if (f('gFull')) f('gFull').onclick = () => { Object.assign(s, { x: 0, y: 0, w: W, h: H }); f('gX').value = 0; f('gY').value = 0; f('gW').value = W; f('gH').value = H; };
  if (f('gCenter')) f('gCenter').onclick = () => { s.x = Math.round((W - s.w) / 2); s.y = Math.round((H - s.h) / 2); f('gX').value = s.x; f('gY').value = s.y; };
  if (f('pFile')) f('pFile').onclick = async () => {
    const [m] = await window.api.importMedia(t);
    if (m) { s.url = m.url; s.fileName = m.name; if (s.name === TYPE_LABEL[t]) { s.name = m.name; f('pName').value = m.name; } f('pFileN').textContent = m.name; ensureRT(s).then(renderMixer); }
  };
  if (f('pPick')) {
    (async () => {
      const list = (await window.api.captureSources().catch(() => [])).filter(x => x.id.startsWith(t === 'screen' ? 'screen:' : 'window:'));
      const g = f('pPick'); if (!g) return;
      g.innerHTML = list.length ? '' : '<div class="muted">No se encontró nada para capturar. En Mac hay que dar permiso de Grabación de pantalla (Ajustes del Sistema → Privacidad).</div>';
      for (const x of list) {
        const d = document.createElement('div'); d.className = 'pick' + (x.id === s.sourceId ? ' sel' : '');
        d.innerHTML = `<img src="${x.thumb}"><div>${esc(x.name)}</div>`;
        d.onclick = () => { s.sourceId = x.id; s.sourceName = x.name; if (s.name === TYPE_LABEL[t]) { s.name = x.name; f('pName').value = x.name; } g.querySelectorAll('.pick').forEach(p => p.classList.remove('sel')); d.classList.add('sel'); ensureRT(s); };
        g.appendChild(d);
      }
    })();
  }
  if (f('pCancel')) f('pCancel').onclick = () => { const sc = editScene(); sc.sources = sc.sources.filter(x => x !== s); disposeRT(s.id); selSrc = null; closeModal(); saveCfg(); renderSources(); renderMixer(); };
  f('pFilt').onclick = () => { read(); openFilters(s); };
  f('pOk').onclick = () => { read(); closeModal(); saveCfg(); syncRuntimes(); renderSources(); };
}
function openFilters(s) {
  const rows = [['brightness', 'Brillo', 0, 200, '%'], ['contrast', 'Contraste', 0, 200, '%'], ['saturate', 'Saturación', 0, 300, '%'], ['hue', 'Tono (color)', -180, 180, '°'], ['blur', 'Desenfoque', 0, 20, 'px'], ['gray', 'Blanco y negro', 0, 100, '%'], ['sepia', 'Sepia', 0, 100, '%']];
  s.filters = { ...FILTERS0, ...(s.filters || {}) };
  modal(`<h3>✨ Filtros · ${esc(s.name)}</h3><div class="filt">${rows.map(([k, l, a, b, u]) => `<div class="row"><span>${l}</span><input type="range" min="${a}" max="${b}" value="${s.filters[k]}" data-k="${k}"><span>${s.filters[k]}${u}</span></div>`).join('')}
    <div class="row"><span>Opacidad</span><input type="range" min="0" max="100" value="${s.opacity}" data-k="opacity"><span>${s.opacity}%</span></div></div>
    <div class="muted">Los cambios se ven en vivo. Para retocar la cámara: subí un poco brillo y contraste, y bajá o subí la saturación.</div>
    <div class="btns"><button id="fReset">Restablecer</button><button class="p" id="fOk">Listo</button></div>`);
  $('#mbox').querySelectorAll('[data-k]').forEach(r => r.oninput = () => {
    const k = r.dataset.k, v = +r.value; if (k === 'opacity') s.opacity = v; else s.filters[k] = v;
    r.nextElementSibling.textContent = v + (rows.find(x => x[0] === k)?.[4] || '%');
  });
  $('#fReset').onclick = () => { s.filters = { ...FILTERS0 }; s.opacity = 100; openFilters(s); };
  $('#fOk').onclick = () => { closeModal(); saveCfg(); };
}
function editLT(l) {
  modal(`<h3>${l ? 'Editar' : 'Nuevo'} lower third</h3><div class="form"><span>Título</span><input type="text" id="lT" placeholder="Pastor Juan Pérez"><span>Subtítulo</span><input type="text" id="lS" placeholder="Pastor principal"></div><div class="btns"><button id="lNo">Cancelar</button><button class="p" id="lOk">Guardar</button></div>`);
  $('#lT').value = l?.title || ''; $('#lS').value = l?.sub || ''; $('#lT').focus();
  $('#lNo').onclick = closeModal;
  $('#lOk').onclick = () => { const t = $('#lT').value.trim(); if (t) { if (l) { l.title = t; l.sub = $('#lS').value.trim(); } else cfg.lowerthirds.push({ id: uid(), title: t, sub: $('#lS').value.trim() }); saveCfg(); renderLTs(); sendState(); } closeModal(); };
}
// Estilo y medidas de la letra (canciones / Biblia) con vista previa en vivo
const FONTS = ['Montserrat, Segoe UI, Arial, sans-serif', 'Segoe UI, Arial, sans-serif', 'Arial, sans-serif', 'Helvetica Neue, Arial, sans-serif', 'Georgia, serif', 'Trebuchet MS, sans-serif', 'Verdana, sans-serif', 'Impact, sans-serif'];
const fontOpts = sel => FONTS.map(f => `<option value="${esc(f)}" ${f === sel ? 'selected' : ''}>${esc(f.split(',')[0])}</option>`).join('') + (FONTS.includes(sel) ? '' : `<option value="${esc(sel)}" selected>${esc(String(sel).split(',')[0])}</option>`);
let stylePv = null;
function startStylePreview(canvas, draw) {
  clearInterval(stylePv);
  const c = canvas.getContext('2d'), k = canvas.width / W;
  stylePv = setInterval(() => { if (!document.body.contains(canvas)) return clearInterval(stylePv); renderScene(c, scene(cfg.program), k, { noAuto: true, noLT: true }); c.setTransform(k, 0, 0, k, 0, 0); draw(c); c.setTransform(1, 0, 0, 1, 0, 0); }, 100);
}
function openLyrStyle(kind = 'song') {
  const st = cfg.lyr[kind];
  const sample = kind === 'song' ? ['Mi corazón entona la canción\nCuán grande es Él, cuán grande es Él', ''] : ['Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.', 'Juan 3:16'];
  modal(`<h3>🎨 Letra en la transmisión</h3>
    <div class="tabs2"><button data-k="song" class="${kind === 'song' ? 'on' : ''}">Canciones</button><button data-k="bible" class="${kind === 'bible' ? 'on' : ''}">Biblia y predicador</button></div>
    <div class="stylebox"><canvas id="lyPv" width="960" height="540"></canvas><div class="form">
      <span>Mostrar</span><label class="chk"><input type="checkbox" data-k="on"> Automáticamente en todas las escenas</label>
      <span>Estilo</span><select data-k="style"><option value="band-bg">Franja con el fondo actual</option><option value="band">Franja oscura</option><option value="bar">Barra de borde a borde</option><option value="box">Caja con acento (tipo tarjeta)</option><option value="transparent">Solo texto con sombra</option></select>
      <span>Fuente</span><select data-k="font">${fontOpts(st.font)}</select>
      <span>Tamaño del texto</span><input type="range" min="2" max="9" step="0.1" data-k="size">
      <span>Ancho</span><input type="range" min="30" max="100" data-k="width">
      <span>Distancia al borde</span><input type="range" min="0" max="40" step="0.5" data-k="bottom">
      <span>Ubicación</span><div><select data-k="position"><option value="bottom">Abajo</option><option value="top">Arriba</option></select> <select data-k="hpos"><option value="center">Centro</option><option value="left">Izquierda</option><option value="right">Derecha</option></select></div>
      <span>Alineación del texto</span><select data-k="align"><option value="center">Centrado</option><option value="left">A la izquierda</option></select>
      <span>Colores</span><div>Texto <input type="color" data-k="color"> Acento <input type="color" data-k="accent"></div>
      <span>Oscurecer fondo</span><input type="range" min="0" max="100" data-k="bandOpacity">
      <span>Opciones</span><div><label class="chk"><input type="checkbox" data-k="upper"> MAYÚSCULAS</label><label class="chk"><input type="checkbox" data-k="showRef"> Mostrar cita / título</label><label class="chk"><input type="checkbox" data-k="refOnTop"> Cita arriba del texto</label></div>
    </div></div>
    <div class="muted">Para que una escena no muestre la letra: elegí la escena y tocá ⚙ en el panel Escenas. Las escenas que ya tienen una fuente de letra (lower third o panel lateral) no la duplican.</div>
    <div class="btns"><button class="p" id="lyOk">Listo</button></div>`, 'wide');
  $('#mbox').querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k; if (el.closest('.tabs2')) return;
    if (el.type === 'checkbox') el.checked = !!st[k]; else el.value = st[k];
    el.oninput = el.onchange = () => { st[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value; saveCfg(); ui(); };
  });
  $('#mbox').querySelectorAll('.tabs2 button').forEach(b => b.onclick = () => openLyrStyle(b.dataset.k));
  $('#lyOk').onclick = closeModal;
  startStylePreview($('#lyPv'), c => drawLyrics(c, st, liveText() && lyr.kind === kind ? lyr.text : sample[0], liveText() && lyr.kind === kind ? lyr.ref : sample[1], 1));
}
function openLtStyle() {
  const L = cfg.lt;
  const demo = ltShown || cfg.lowerthirds[0] || { title: 'Pastor Juan Pérez', sub: 'Pastor principal' };
  modal(`<h3>🎨 Estilo de los lower thirds</h3>
    <div class="stylebox"><canvas id="ltPv" width="960" height="540"></canvas><div class="form">
      <span>Plantilla</span><select data-k="template"><option value="moderno">Moderno (barra + caja)</option><option value="caja">Caja redondeada</option><option value="minimal">Minimalista (texto y línea)</option><option value="pildora">Píldora</option></select>
      <span>Fuente</span><select data-k="font">${fontOpts(L.font)}</select>
      <span>Tamaño del título</span><input type="range" min="28" max="96" data-k="titleSize">
      <span>Tamaño del subtítulo</span><input type="range" min="18" max="64" data-k="subSize">
      <span>Posición</span><select data-k="pos"><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select>
      <span>Altura desde abajo</span><input type="range" min="2" max="60" step="0.5" data-k="bottom">
      <span>Colores</span><div>Acento <input type="color" data-k="accent"> Fondo <input type="color" data-k="bg"> Texto <input type="color" data-k="color"></div>
      <span>Opacidad del fondo</span><input type="range" min="0" max="100" data-k="bgOpacity">
      <span>Animación</span><select data-k="anim"><option value="slide">Deslizar</option><option value="fade">Fundido</option></select>
      <span>Ocultar solo después de</span><div><input type="number" min="0" max="120" data-k="autoHide" style="width:70px"> segundos <span class="muted">(0 = no se oculta solo)</span></div>
    </div></div>
    <div class="btns"><button class="p" id="ltOk">Listo</button></div>`, 'wide');
  $('#mbox').querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k; el.value = L[k];
    el.oninput = el.onchange = () => { L[k] = el.type === 'range' || el.type === 'number' ? +el.value : el.value; saveCfg(); };
  });
  $('#ltOk').onclick = closeModal;
  startStylePreview($('#ltPv'), c => drawNameLT(c, demo, 1, L));
}
function openAnnStyle() {
  const A = cfg.ann;
  const demo = { title: 'Retiro de jóvenes', text: 'Sábado 20 · 9 h · Anotate en la mesa de entrada' };
  modal(`<h3>📢 Anuncios en la transmisión</h3>
    <div class="stylebox"><canvas id="anPv" width="960" height="540"></canvas><div class="form">
      <span>Cómo se muestran</span><select data-k="mode"><option value="lt">Lower third (imagen + texto abajo)</option><option value="pip">Imagen en una esquina</option><option value="full">Imagen en pantalla completa</option><option value="off">No mostrar en la transmisión</option></select>
      <span>Qué incluir</span><div><label class="chk"><input type="checkbox" data-k="showImage"> Imagen</label><label class="chk"><input type="checkbox" data-k="showText"> Título y texto</label></div>
      <span>Posición (lower third)</span><select data-k="pos"><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select>
      <span>Ancho</span><input type="range" min="35" max="96" data-k="width">
      <span>Altura desde abajo</span><input type="range" min="0" max="40" step="0.5" data-k="bottom">
      <span>Esquina (imagen)</span><select data-k="corner"><option value="br">Abajo a la derecha</option><option value="bl">Abajo a la izquierda</option><option value="tr">Arriba a la derecha</option><option value="tl">Arriba a la izquierda</option></select>
      <span>Tamaño de la imagen</span><input type="range" min="15" max="60" data-k="pipSize">
      <span>Fuente</span><select data-k="font">${fontOpts(A.font)}</select>
      <span>Tamaño del título</span><input type="range" min="24" max="80" data-k="titleSize">
      <span>Tamaño del texto</span><input type="range" min="16" max="56" data-k="textSize">
      <span>Colores</span><div>Acento <input type="color" data-k="accent"> Fondo <input type="color" data-k="bg"> Texto <input type="color" data-k="color"></div>
      <span>Opacidad del fondo</span><input type="range" min="0" max="100" data-k="bgOpacity">
    </div></div>
    <div class="muted">Se muestra solo cuando pasás un anuncio. En escenas que ya muestran el proyector completo no se agrega (la imagen ya se ve). Para apagarlo en una escena: ⚙ en el panel Escenas.</div>
    <div class="btns"><button class="p" id="anOk">Listo</button></div>`, 'wide');
  $('#mbox').querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k;
    if (el.type === 'checkbox') el.checked = !!A[k]; else el.value = A[k];
    el.oninput = el.onchange = () => { A[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value; saveCfg(); ui(); };
  });
  $('#anOk').onclick = closeModal;
  const demoImg = document.createElement('canvas'); demoImg.width = 640; demoImg.height = 360;
  { const g = demoImg.getContext('2d'), gr = g.createLinearGradient(0, 0, 640, 360); gr.addColorStop(0, '#1d4e89'); gr.addColorStop(1, '#7b2cbf'); g.fillStyle = gr; g.fillRect(0, 0, 640, 360); g.fillStyle = '#fff'; g.font = '700 54px Segoe UI, Arial'; g.textAlign = 'center'; g.fillText('RETIRO', 320, 170); g.font = '500 30px Segoe UI, Arial'; g.fillText('Imagen del anuncio', 320, 225); }
  startStylePreview($('#anPv'), c => { const live = annS.d && annS.a > 0; drawAnn(c, live ? annS.d : { ...demo, image: 'demo' }, A, 1, live ? pm.ann : demoImg); });
}
function openSceneProps() {
  const sc = editScene(); sc.autoLyrics = sc.autoLyrics || {};
  modal(`<h3>⚙ Escena: ${esc(sc.name)}</h3><div class="form">
    <span>Nombre</span><input type="text" id="spName" value="${esc(sc.name)}">
    <span>Letra automática</span><div><label class="chk"><input type="checkbox" id="spSong" ${sc.autoLyrics.song !== false ? 'checked' : ''}> Mostrar la letra de las canciones en esta escena</label>
    <label class="chk"><input type="checkbox" id="spBible" ${sc.autoLyrics.bible !== false ? 'checked' : ''}> Mostrar versículos y predicador en esta escena</label>
    <label class="chk"><input type="checkbox" id="spAnn" ${sc.autoLyrics.ann !== false ? 'checked' : ''}> Mostrar los anuncios en esta escena</label></div>
    <span></span><div class="muted">${hasLyricsSource(sc) ? 'Esta escena ya tiene una fuente de letra propia, así que la letra automática no se agrega encima.' : 'Útil para apagar la letra en escenas como “Inicio”, una pantalla de espera o un video.'}</div>
  </div><div class="btns"><button class="p" id="spOk">Listo</button></div>`);
  $('#spOk').onclick = () => { sc.name = $('#spName').value.trim() || sc.name; sc.autoLyrics.song = $('#spSong').checked; sc.autoLyrics.bible = $('#spBible').checked; sc.autoLyrics.ann = $('#spAnn').checked; saveCfg(); closeModal(); renderScenes(); sendState(); };
}
function openAutoCfg() {
  const types = [['song', 'Canciones'], ['bible', 'Biblia'], ['text', 'Predicador'], ['announcement', 'Anuncios'], ['pres', 'Presentaciones (PDF)'], ['media', 'Imágenes y videos'], ['countdown', 'Contadores'], ['capture', 'Pantalla compartida'], ['none', 'Nada al aire / sin letra']];
  const opts = sel => '<option value="">— no cambiar —</option>' + cfg.scenes.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  modal(`<h3>⚡ Escenas automáticas</h3><div class="muted">Cuando pasás algo en ICERC Presenter, el programa cambia solo a esta escena (con la transición elegida).</div>
    <div class="form">${types.map(([k, l]) => `<span>${l}</span><select data-a="${k}">${opts(cfg.autoMap[k])}</select>`).join('')}</div><div class="btns"><button class="p" id="aOk">Listo</button></div>`);
  $('#mbox').querySelectorAll('[data-a]').forEach(e => e.onchange = () => { cfg.autoMap[e.dataset.a] = e.target.value; saveCfg(); lastAutoKey = ''; });
  $('#aOk').onclick = closeModal;
}
function openVcam() {
  const url = 'http://localhost:8090/programa';
  modal(`<h3>📷 Zoom, Meet y Teams</h3>
    <div class="zbox"><b>Opción 1 — Sin instalar nada (recomendada)</b>
      <ol style="line-height:1.7;margin:6px 0 0">
        <li>Tocá <b>Abrir ventana de programa</b> (abajo).</li>
        <li>En Zoom: <b>Compartir pantalla</b> → elegí la ventana <b>“ICERC Presenter — Programa”</b>.</li>
        <li>Marcá <b>“Compartir sonido”</b> y, si es video, <b>“Optimizar para video”</b>.</li>
      </ol>
      <div class="muted">La gente en Zoom ve exactamente lo que sale en el programa (cámara, letra, lower thirds), en tiempo real.</div></div>
    <div class="muted" style="line-height:1.6"><b>Opción 2 — Como cámara web</b>: para que Zoom vea el estudio <i>como cámara</i> hace falta un controlador de cámara virtual instalado en la compu. Mientras tanto se puede usar el de <b>OBS Studio</b> (gratis):</div>
    <ol style="line-height:1.7;margin:0">
      <li>Instalá OBS Studio (obsproject.com) en la compu de la iglesia.</li>
      <li>En OBS: <b>Fuentes → ＋ → Navegador</b>, pegá esta dirección, ancho 1920 y alto 1080: <div style="display:flex;gap:6px;margin:4px 0"><input type="text" readonly value="${url}" style="flex:1"><button id="vCopy">Copiar</button></div></li>
      <li>En OBS tocá <b>Iniciar cámara virtual</b>.</li>
      <li>En Zoom: <b>Configuración → Video → Cámara: “OBS Virtual Camera”</b>.</li>
    </ol>
    <div class="btns"><button id="vWin">🖵 Abrir ventana de programa</button><button class="p" id="vOk">Listo</button></div>`);
  $('#vCopy').onclick = () => { navigator.clipboard.writeText(url).catch(() => {}); $('#vCopy').textContent = 'Copiado'; };
  $('#vWin').onclick = () => { openProgramWindow(); closeModal(); };
  $('#vOk').onclick = closeModal;
}
function openProgramWindow() { if (window.api.openProgramWindow) window.api.openProgramWindow(); else showErr('La ventana de programa se abre en la app instalada.'); }

// ---------- Transmisión / grabación ----------
let progStream = null;
function programStream() {
  initAudio();
  if (!progStream) progStream = new MediaStream([...cv.captureStream(cfg.fps || 30).getVideoTracks(), ...audioDest.stream.getAudioTracks()]);
  return progStream;
}
function targetUrls() { return cfg.targets.filter(t => t.on && t.url).map(t => t.url.replace(/\/+$/, '') + (t.key ? '/' + t.key.trim() : '')); }
async function start(withStream) {
  showErr('');
  const urls = withStream ? targetUrls() : [];
  if (withStream && !urls.length) return showErr('Activá al menos un destino en ⚙ Ajustes y poné la clave de transmisión.');
  if (withStream && cfg.targets.some(t => t.on && t.url && !t.key && !t.name.startsWith('Otro'))) return showErr('Falta la clave de transmisión (stream key) de un destino activo (⚙ Ajustes).');
  const ms = programStream();
  if (withStream && cfg.confirmStart && !reconnecting && !(await askYes('¿Iniciar la transmisión?', 'Se va a transmitir a: ' + cfg.targets.filter(t => t.on).map(t => t.name).join(', ')))) return;
  const r = await window.api.streamStart({ urls, record: !withStream || cfg.record, res: cfg.res, bitrate: +cfg.bitrate, fps: cfg.fps, encoder: cfg.encoder, preset: cfg.preset, abr: cfg.abr, ar: cfg.ar, recFormat: cfg.recFormat, keyint: cfg.keyint });
  if (!r.ok) return showErr(r.error);
  const mime = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  recorder = new MediaRecorder(ms, { mimeType: mime, videoBitsPerSecond: 16e6, audioBitsPerSecond: 192000 });
  recorder.ondataavailable = async e => { if (e.data.size) window.api.streamChunk(await e.data.arrayBuffer()); };
  recorder.onstop = () => window.api.streamStop();
  recorder.start(250);
  streaming = withStream; recording = !withStream || cfg.record; if (!reconnecting) startedAt = Date.now(); if (withStream) wantStream = true; reconnecting = false;
  if (r.file) setStatus('Grabando en: ' + r.file);
  ui(); sendState();
}
let reconnecting = false, retries = 0, wantStream = false;
function stop() { wantStream = false; if (recorder && recorder.state !== 'inactive') recorder.stop(); recorder = null; streaming = false; recording = false; ui(); sendState(); }
window.api.onStreamStatus(s => { retries = 0; setStatus(`${streaming ? '● En vivo' : '⏺ Grabando'} ${s.time || ''} · ${s.bitrate || ''}${s.fps ? ' · ' + s.fps + ' fps' : ''}`); });
window.api.onStreamEnded(e => {
  const was = wantStream, bad = e.code && e.code !== 0 && e.code !== 255;
  if (recorder) { recorder.onstop = null; if (recorder.state !== 'inactive') recorder.stop(); recorder = null; }
  streaming = false; recording = false;
  if (bad && /h264_(nvenc|qsv|amf|videotoolbox)/.test(cfg.encoder) && Date.now() - startedAt < 6000) showErr('El codificador por placa de video no funcionó en esta compu. Cambialo a “Software (x264)” en Configuración → Salida.\n' + (e.log || ''));
  else if (bad) showErr('Se cortó:\n' + (e.log || ''));
  else setStatus(e.file ? 'Grabación guardada: ' + e.file : 'Transmisión terminada');
  // reconexión automática (como OBS) si la transmisión se cortó sola
  if (was && bad && cfg.reconnect.on && retries < cfg.reconnect.retries) {
    retries++; reconnecting = true; setStatus(`Reconectando en ${cfg.reconnect.delay} s… (intento ${retries} de ${cfg.reconnect.retries})`);
    setTimeout(() => { if (reconnecting) start(true); }, cfg.reconnect.delay * 1000);
  } else { wantStream = false; retries = 0; }
  ui(); sendState();
});
function setStatus(t) { $('#status').textContent = t; }
function showErr(t) { $('#err').textContent = t || ''; }
const hms = ms => { const t = Math.floor(ms / 1000), z = n => String(n).padStart(2, '0'); return `${z(Math.floor(t / 3600))}:${z(Math.floor(t / 60) % 60)}:${z(t % 60)}`; };
setInterval(() => {
  const el = streaming || recording ? hms(Date.now() - startedAt) : '00:00:00';
  if (streaming || recording) { $('#bLive').textContent = '● EN VIVO ' + el; $('#bRec').textContent = '⏺ REC ' + el; }
  $('#sbLive').textContent = '🔴 EN VIVO ' + (streaming ? el : '00:00:00'); $('#sbRec').textContent = '⏺ REC ' + (recording ? el : '00:00:00');
  $('#sbFps').textContent = `${fpsReal.toFixed(2)} / ${(cfg.fps || 30).toFixed(2)} FPS`;
}, 500);

// Ventana de programa / OBS: se envía la imagen por WebRTC dentro de la misma compu
const peers = {};
async function rtcJoin(id) {
  peers[id]?.close();
  const pc = new RTCPeerConnection({ iceServers: [] }); peers[id] = pc;
  const st = programStream();
  st.getTracks().forEach(t => { const snd = pc.addTrack(t, st); if (t.kind === 'video') { const p = snd.getParameters(); p.encodings = [{ maxBitrate: 12e6 }]; p.degradationPreference = 'maintain-resolution'; snd.setParameters(p).catch(() => {}); } });
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) { pc.close(); delete peers[id]; } };
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise(r => { if (pc.iceGatheringState === 'complete') r(); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); setTimeout(r, 1500); });
  window.api.sendRemote({ type: 'rtc', to: id, sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } });
}

function sendState() {
  window.api.studioState({ streaming, recording, layout: cfg.program, current: cfg.program, scenes: cfg.scenes.map(s => ({ id: s.id, name: s.name })), program: cfg.program, lts: cfg.lowerthirds.map(l => ({ id: l.id, title: l.title, sub: l.sub })), ltShown: ltShown?.id || null, studioMode: !!cfg.studioMode, preview: cfg.preview, annMode: cfg.ann?.mode || 'lt' });
}

// ---------- Preguntas sí/no ----------
function askYes(title, text = '') {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3>${text ? `<div class="muted">${esc(text)}</div>` : ''}<div class="btns"><button id="yNo">Cancelar</button><button class="p" id="ySi">Sí</button></div>`);
    const done = v => { closeModal(); res(v); };
    $('#ySi').onclick = () => done(true); $('#yNo').onclick = () => done(false); $('#ySi').focus();
  });
}

// ---------- Menús desplegables (barra de menú, ⋮, transiciones rápidas) ----------
function closeMenu() { $('#menu').hidden = true; document.querySelectorAll('.menubar > button.open').forEach(b => b.classList.remove('open')); }
// items: [label, fn, {on, key, dis}] o '-' para separador
function openMenu(anchor, items, below = true) {
  const m = $('#menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<div class="sep"></div>' : `<button data-i="${i}" class="${it[2] && 'on' in it[2] ? 'chk' + (it[2].on ? ' on' : '') : ''}" ${it[2]?.dis ? 'disabled' : ''}>${esc(it[0])}${it[2]?.key ? `<span class="k">${esc(it[2].key)}</span>` : ''}</button>`).join('');
  m.hidden = false;
  const r = anchor.getBoundingClientRect(), mr = m.getBoundingClientRect();
  let x = r.left, y = below ? r.bottom + 2 : r.top - mr.height - 4;
  if (y < 4) y = r.bottom + 2;
  if (y + mr.height > innerHeight - 4) y = Math.max(4, innerHeight - mr.height - 4);
  if (x + mr.width > innerWidth - 4) x = Math.max(4, innerWidth - mr.width - 4);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  m.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const it = items[+b.dataset.i]; closeMenu(); it[1]?.(); };
}
const TR_NAME = { cut: 'Corte', fade: 'Fundido', slide: 'Deslizar', swipe: 'Barrido', black: 'Fundido a negro' };
const DOCK_NAME = { scenes: 'Escenas', sources: 'Fuentes', mixer: 'Mezclador de audio', trans: 'Transiciones de escena', lyrics: 'Letra y lower thirds', controls: 'Controles' };
function selTransform(fn) { const s = selected(); if (!s) return; fn(s); saveCfg(); }
const MENUS = {
  archivo: () => [
    ['Mostrar grabaciones', () => window.api.openRecDir()],
    ['Configuración…', openSettings, { key: 'Ctrl+,' }],
    '-',
    ['Cerrar el estudio', () => window.close()]
  ],
  editar: () => {
    const s = selected(), d = !s;
    return [
      ['Propiedades de la fuente…', () => s && openProps(s), { dis: d }],
      ['Filtros…', () => s && openFilters(s), { dis: d }],
      '-',
      ['Ajustar a la pantalla', () => selTransform(s => { s.x = 0; s.y = 0; s.w = W; s.h = H; }), { dis: d }],
      ['Centrar en la pantalla', () => selTransform(s => { s.x = Math.round((W - s.w) / 2); s.y = Math.round((H - s.h) / 2); }), { dis: d }],
      ['Voltear horizontal (espejo)', () => selTransform(s => { s.mirror = !s.mirror; }), { dis: d }],
      ['Bloquear / desbloquear posición', () => selTransform(s => { s.locked = !s.locked; renderSources(); }), { dis: d }],
      '-',
      ['Quitar fuente', () => $('#srcDel').click(), { dis: d, key: 'Supr' }]
    ];
  },
  ver: () => [
    ['Pantalla completa', () => window.api.toggleFullscreen?.(), { key: 'F11' }],
    ['Modo estudio', () => $('#studioMode').click(), { on: !!cfg.studioMode }],
    ['Multiview', () => openMultiview(), { on: !$('#mv').hidden }],
    ['Multiview en ventana aparte', () => openMultiviewWindow()],
    ['Ventana de programa', openProgramWindow],
    '-',
    ['Docks', () => { cfg.docks = !cfg.docks; saveCfg(); ui(); }, { on: !!cfg.docks, key: 'Ctrl+H' }],
    ['Barra de estado', () => { cfg.statusbar = cfg.statusbar === false; saveCfg(); ui(); }, { on: cfg.statusbar !== false }]
  ],
  docks: () => [
    ...Object.keys(DOCK_NAME).map(id => [DOCK_NAME[id], () => { const h = cfg.dockUI.hidden; cfg.dockUI.hidden = h.includes(id) ? h.filter(x => x !== id) : [...h, id]; cfg.docks = true; applyDocks(); ui(); }, { on: !cfg.dockUI.hidden.includes(id) }]),
    '-',
    ['Bloquear docks', () => { cfg.dockUI.lock = !cfg.dockUI.lock; applyDocks(); }, { on: !!cfg.dockUI.lock }],
    ['Volver a acoplar todos', () => { cfg.dockUI.float = {}; applyDocks(); }],
    ['Restablecer docks', () => { cfg.dockUI = defaultDockUI(); cfg.docks = true; applyDocks(); ui(); }]
  ],
  herr: () => [
    ['Escenas automáticas…', openAutoCfg],
    ['Estilo y medidas de la letra…', () => openLyrStyle(lyr.kind)],
    ['Estilo de los lower thirds…', openLtStyle],
    ['Anuncios en la transmisión…', openAnnStyle],
    ['Zoom / cámara virtual…', openVcam],
    '-',
    ['Atajos de teclado…', () => openSettings('hotkeys')]
  ],
  ayuda: () => [
    ['Atajos de teclado', () => openSettings('hotkeys')],
    ['Acerca del estudio', () => modal(`<h3>ICERC Presenter — Estudio</h3><div class="muted" style="line-height:1.7">Funciona como OBS: escenas, fuentes, mezclador, transiciones, modo estudio, multiview, transmisión a YouTube/Facebook/RTMP y grabación.<br>Ctrl+H oculta los docks · F11 pantalla completa · Supr quita la fuente · Alt+flechas mueve la fuente.</div><div class="btns"><button class="p" onclick="closeModal()">Listo</button></div>`)]
  ]
};
document.querySelectorAll('[data-menu]').forEach(b => {
  b.onclick = () => { const open = b.classList.contains('open'); closeMenu(); if (open) return; b.classList.add('open'); openMenu(b, MENUS[b.dataset.menu]()); };
  b.onmouseenter = () => { if (!$('#menu').hidden && document.querySelector('.menubar > button.open') && !b.classList.contains('open')) b.click(); };
});

// clic derecho en cualquier lugar
const menuAt = (e, items) => openMenu({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) }, items);
function sourceMenu(e, s) {
  menuAt(e, [
    ['⚙ Propiedades…', () => openProps(s)], ['✨ Filtros…', () => openFilters(s)], '-',
    [s.visible ? '🙈 Ocultar' : '👁 Mostrar', () => { s.visible = !s.visible; saveCfg(); renderSources(); renderMixer(); }],
    [s.locked ? '🔓 Desbloquear posición' : '🔒 Bloquear posición', () => { s.locked = !s.locked; saveCfg(); renderSources(); }],
    ['Ajustar a la pantalla', () => selTransform(x => { x.x = 0; x.y = 0; x.w = W; x.h = H; })],
    ['Centrar en la pantalla', () => selTransform(x => { x.x = Math.round((W - x.w) / 2); x.y = Math.round((H - x.h) / 2); })],
    ['Voltear horizontal (espejo)', () => selTransform(x => { x.mirror = !x.mirror; })],
    ['▲ Traer adelante', () => $('#srcUp').click()], ['▼ Mandar atrás', () => $('#srcDown').click()], '-',
    ['🗑 Quitar fuente', () => $('#srcDel').click()]
  ]);
}
// ---------- Docks: reordenar, cambiar de ancho/alto, desacoplar y ocultar ----------
const defaultDockUI = () => ({ order: ['scenes', 'sources', 'mixer', 'trans', 'lyrics', 'controls'], hidden: [], float: {}, w: { scenes: 1, sources: 1.15, mixer: 1.5, trans: 1, lyrics: 1.1, controls: .95 }, h: 260, lock: false });
const dockEl = id => document.querySelector(`.dock[data-dock="${id}"]`);
function setupDocks() {
  const d = cfg.dockUI || {}, def = defaultDockUI();
  cfg.dockUI = { ...def, ...d, w: { ...def.w, ...(d.w || {}) }, float: { ...(d.float || {}) }, hidden: Array.isArray(d.hidden) ? d.hidden : [] };
  const ord = cfg.dockUI.order.filter(id => def.order.includes(id)); def.order.forEach(id => ord.includes(id) || ord.push(id)); cfg.dockUI.order = ord;
  document.querySelectorAll('.dock').forEach(el => {
    const id = el.dataset.dock, h = el.querySelector('h4');
    if (!h.querySelector('.hb')) {
      const fl = document.createElement('button'); fl.className = 'hb fl'; fl.textContent = '⧉'; fl.title = 'Desacoplar / acoplar';
      fl.onclick = e => { e.stopPropagation(); toggleFloat(id); };
      const x = document.createElement('button'); x.className = 'hb'; x.textContent = '✕'; x.title = 'Cerrar este dock (se vuelve a abrir desde el menú Docks)';
      x.onclick = e => { e.stopPropagation(); cfg.dockUI.hidden.push(id); applyDocks(); };
      h.append(fl, x);
      h.addEventListener('pointerdown', e => dockDragStart(e, id));
      h.addEventListener('dblclick', e => { if (!e.target.closest('.hb') && !cfg.dockUI.lock) toggleFloat(id); });
      new ResizeObserver(() => { const f = cfg.dockUI.float[id]; if (f && el.classList.contains('floating') && el.offsetWidth) { f.w = el.offsetWidth; f.h = el.offsetHeight; saveCfg(); } }).observe(el);
    }
  });
  applyDocks();
}
function toggleFloat(id) {
  const f = cfg.dockUI.float;
  if (f[id]) delete f[id];
  else { const r = dockEl(id).getBoundingClientRect(); f[id] = { x: Math.max(10, r.left), y: Math.max(40, r.top - 240), w: Math.max(260, r.width), h: Math.max(220, r.height) }; }
  applyDocks();
}
function applyDocks() {
  const D = cfg.dockUI, box = $('#docks');
  box.querySelectorAll('.vsplit').forEach(v => v.remove());
  document.body.classList.toggle('dlock', !!D.lock);
  box.style.setProperty('--dh', D.h + 'px');
  let prev = null;
  for (const id of D.order) {
    const el = dockEl(id), fl = D.float[id], hid = D.hidden.includes(id);
    el.classList.toggle('hide', hid);
    el.classList.toggle('floating', !!fl);
    if (fl) {
      if (el.parentElement !== document.body) document.body.appendChild(el);
      const x = Math.min(Math.max(0, fl.x), innerWidth - 120), y = Math.min(Math.max(0, fl.y), innerHeight - 60);
      Object.assign(el.style, { left: x + 'px', top: y + 'px', width: fl.w + 'px', height: fl.h + 'px' });
      continue;
    }
    Object.assign(el.style, { left: '', top: '', width: '', height: '' });
    el.style.setProperty('--dw', D.w[id] || 1);
    if (hid) { box.appendChild(el); continue; }
    if (prev) { const v = document.createElement('div'); v.className = 'vsplit'; v.onpointerdown = e => splitStart(e, prev, id); box.appendChild(v); }
    box.appendChild(el); prev = id;
  }
  saveCfg(); updateSel();
}
// arrastrar el título: reordenar o soltar fuera para desacoplar; si está flotando, moverlo
let ddrag = null;
function dockDragStart(e, id) {
  if (e.button !== 0 || e.target.closest('.hb') || cfg.dockUI.lock) return;
  const el = dockEl(id), r = el.getBoundingClientRect();
  ddrag = { id, el, x0: e.clientX, y0: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, floating: !!cfg.dockUI.float[id], moved: false };
  e.preventDefault();
}
window.addEventListener('pointermove', e => {
  if (!ddrag) return;
  if (!ddrag.moved && Math.hypot(e.clientX - ddrag.x0, e.clientY - ddrag.y0) < 6) return;
  ddrag.moved = true;
  if (ddrag.floating) { const f = cfg.dockUI.float[ddrag.id]; f.x = e.clientX - ddrag.ox; f.y = Math.max(0, e.clientY - ddrag.oy); ddrag.el.style.left = f.x + 'px'; ddrag.el.style.top = f.y + 'px'; return; }
  ddrag.el.classList.add('dragging');
  document.querySelectorAll('.dock').forEach(d => d.classList.remove('dropL', 'dropR'));
  const t = dockAt(e.clientX, e.clientY);
  if (t && t.el !== ddrag.el) t.el.classList.add(t.after ? 'dropR' : 'dropL');
});
window.addEventListener('pointerup', e => {
  if (!ddrag) return;
  const d = ddrag; ddrag = null;
  d.el.classList.remove('dragging'); document.querySelectorAll('.dock').forEach(x => x.classList.remove('dropL', 'dropR'));
  if (!d.moved) return;
  if (d.floating) { saveCfg(); return; }
  const br = $('#docks').getBoundingClientRect();
  if (e.clientY < br.top - 40) { cfg.dockUI.float[d.id] = { x: e.clientX - d.ox, y: Math.max(30, e.clientY - 14), w: Math.max(260, d.el.offsetWidth), h: Math.max(220, d.el.offsetHeight) }; return applyDocks(); }
  const t = dockAt(e.clientX, e.clientY);
  if (t && t.id !== d.id) { const o = cfg.dockUI.order.filter(x => x !== d.id); o.splice(o.indexOf(t.id) + (t.after ? 1 : 0), 0, d.id); cfg.dockUI.order = o; applyDocks(); }
});
function dockAt(x, y) {
  for (const el of $('#docks').querySelectorAll('.dock:not(.hide)')) {
    const r = el.getBoundingClientRect();
    if (x >= r.left && x <= r.right) return { el, id: el.dataset.dock, after: x > r.left + r.width / 2 };
  }
  return null;
}
// cambiar el ancho entre dos docks
function splitStart(e, a, b) {
  if (cfg.dockUI.lock) return;
  e.preventDefault();
  const v = e.currentTarget; v.classList.add('drag');
  const docked = [...$('#docks').querySelectorAll('.dock:not(.hide)')];
  docked.forEach(el => cfg.dockUI.w[el.dataset.dock] = el.getBoundingClientRect().width);
  const wa = cfg.dockUI.w[a], wb = cfg.dockUI.w[b], x0 = e.clientX;
  const mv = ev => { const dx = Math.max(190 - wa, Math.min(wb - 190, ev.clientX - x0)); cfg.dockUI.w[a] = wa + dx; cfg.dockUI.w[b] = wb - dx; dockEl(a).style.setProperty('--dw', cfg.dockUI.w[a]); dockEl(b).style.setProperty('--dw', cfg.dockUI.w[b]); };
  const up = () => { v.classList.remove('drag'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); saveCfg(); updateSel(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
// cambiar la altura de los docks
$('#hsplit').onpointerdown = e => {
  e.preventDefault(); const v = e.currentTarget; v.classList.add('drag');
  const bottom = $('#docks').getBoundingClientRect().bottom;
  const mv = ev => { cfg.dockUI.h = Math.round(Math.max(110, Math.min(innerHeight * 0.7, bottom - ev.clientY))); $('#docks').style.setProperty('--dh', cfg.dockUI.h + 'px'); updateSel(); };
  const up = () => { v.classList.remove('drag'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); saveCfg(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
};
window.addEventListener('resize', () => cfg.dockUI && applyDocks());

// ---------- Modo estudio: transición, transiciones rápidas y barra T ----------
function studioTransition(type, dur) {
  if (!cfg.studioMode) return;
  const p = cfg.program;
  transitionTo(cfg.preview, type, dur);
  if (cfg.swapAfter !== false) cfg.preview = p;
  saveCfg(); renderScenes();
}
function renderQuick() {
  const box = $('#quick'); if (!box) return; box.innerHTML = '';
  cfg.quick.forEach((q, i) => {
    const d = document.createElement('div');
    d.innerHTML = `<button title="Pasar la vista previa al programa con esta transición">${esc(TR_NAME[q.type] || q.type)}${q.type !== 'cut' ? ` (${q.dur} ms)` : ''}</button><button title="Quitar">✕</button>`;
    d.firstChild.onclick = () => studioTransition(q.type, q.dur);
    d.lastChild.onclick = () => { cfg.quick.splice(i, 1); saveCfg(); renderQuick(); };
    box.appendChild(d);
  });
}
$('#qAdd').onclick = e => openMenu(e.currentTarget, Object.keys(TR_NAME).map(t => [TR_NAME[t], async () => {
  let dur = 0;
  if (t !== 'cut') { const v = await ask('Duración de “' + TR_NAME[t] + '” (milisegundos)', '500'); if (v == null) return; dur = Math.max(50, Math.min(5000, +v || 500)); }
  cfg.quick.push({ type: t, dur }); saveCfg(); renderQuick();
}]));
$('#tMenu').onclick = e => openMenu(e.currentTarget, [
  ...Object.keys(TR_NAME).map(t => [TR_NAME[t], () => { cfg.tr.type = t; saveCfg(); ui(); }, { on: cfg.tr.type === t }]),
  '-',
  [`Duración: ${cfg.tr.dur} ms…`, async () => { const v = await ask('Duración de la transición (ms)', String(cfg.tr.dur)); if (v != null) { cfg.tr.dur = Math.max(0, Math.min(5000, +v || 0)); saveCfg(); ui(); } }],
  ['Intercambiar vista previa y programa al pasar', () => { cfg.swapAfter = cfg.swapAfter === false; saveCfg(); }, { on: cfg.swapAfter !== false }],
  ['Doble clic en una escena la pasa al aire', () => { cfg.dblTrans = !cfg.dblTrans; saveCfg(); }, { on: !!cfg.dblTrans }]
]);
$('#tbar').oninput = e => { tbarP = +e.target.value / 1000; };
$('#tbar').onchange = e => {
  if (+e.target.value >= 980) { tbarP = 0; studioTransition('cut'); } else tbarP = 0;
  e.target.value = 0;
};

// ---------- Multiview: vista previa + programa + 8 escenas ----------
const mvc = $('#mvc'), mvx = mvc.getContext('2d');
const thumb = document.createElement('canvas'); thumb.width = 320; thumb.height = 180; const thx = thumb.getContext('2d');
let mvChild = null, mvT = null;
const MV_CELLS = () => {
  const c = [{ k: 'preview', x: 0, y: 0, w: 640, h: 360 }, { k: 'program', x: 640, y: 0, w: 640, h: 360 }];
  for (let i = 0; i < 8; i++) c.push({ k: 'scene', i, x: (i % 4) * 320, y: 360 + Math.floor(i / 4) * 180, w: 320, h: 180 });
  return c;
};
function mvLabel(x, y, w, h, text, color) {
  mvx.font = '600 15px Segoe UI, Arial, sans-serif'; mvx.textAlign = 'center'; mvx.textBaseline = 'middle';
  const tw = Math.min(w - 10, mvx.measureText(text).width + 18);
  mvx.fillStyle = 'rgba(0,0,0,.72)'; mvx.fillRect(x + (w - tw) / 2, y + 8, tw, 24);
  mvx.fillStyle = color || '#fff'; mvx.fillText(text, x + w / 2, y + 20, w - 16);
}
function drawMultiview() {
  mvx.fillStyle = '#000'; mvx.fillRect(0, 0, 1280, 720);
  const prevId = cfg.studioMode ? cfg.preview : cfg.program;
  for (const c of MV_CELLS()) {
    let border = '#555', label = '';
    if (c.k === 'preview') { mvx.drawImage(cfg.studioMode ? pv : cv, c.x, c.y, c.w, c.h); label = 'Vista previa'; border = '#555'; }
    else if (c.k === 'program') { mvx.drawImage(cv, c.x, c.y, c.w, c.h); label = 'Programa'; border = '#555'; }
    else {
      const sc = cfg.scenes[c.i];
      if (sc) {
        renderScene(thx, sc, 320 / W, { noLT: sc.id !== cfg.program });
        mvx.drawImage(thumb, c.x, c.y, c.w, c.h); label = sc.name;
        if (sc.id === cfg.program) border = '#e5484d'; else if (sc.id === prevId && cfg.studioMode) border = '#2ecc71';
      }
    }
    if (label) mvLabel(c.x, c.y, c.w, c.h, label);
    mvx.lineWidth = border === '#555' ? 2 : 5; mvx.strokeStyle = border;
    mvx.strokeRect(c.x + mvx.lineWidth / 2, c.y + mvx.lineWidth / 2, c.w - mvx.lineWidth, c.h - mvx.lineWidth);
  }
}
function mvLoop() {
  const on = !$('#mv').hidden || (mvChild && !mvChild.closed);
  if (!on) { clearInterval(mvT); mvT = null; if (mvChild?.closed) closeMultiviewWindow(); return; }
  drawMultiview();
}
function startMv() { if (!mvT) mvT = setInterval(mvLoop, 1000 / 15); ui(); }
function openMultiview() { if (mvChild && !mvChild.closed) { mvChild.focus(); return; } $('#mv').hidden = false; $('#mv').classList.remove('full'); $('#mvWrap').appendChild(mvc); startMv(); }
function closeMultiview() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $('#mv').hidden = true; ui(); }
function mvCellAt(e) {
  const b = mvc.getBoundingClientRect(), k = Math.min(b.width / 1280, b.height / 720);
  const x = (e.clientX - b.left - (b.width - 1280 * k) / 2) / k, y = (e.clientY - b.top - (b.height - 720 * k) / 2) / k;
  return MV_CELLS().find(c => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
}
mvc.addEventListener('click', e => {
  const c = mvCellAt(e); if (!c || c.k !== 'scene') return;
  const sc = cfg.scenes[c.i]; if (!sc) return;
  if (cfg.studioMode) { cfg.preview = sc.id; editTarget = 'preview'; saveCfg(); renderScenes(); } else transitionTo(sc.id);
});
mvc.addEventListener('dblclick', e => {
  const c = mvCellAt(e); if (!c) return;
  if (c.k === 'scene' && cfg.scenes[c.i] && cfg.studioMode) { cfg.preview = cfg.scenes[c.i].id; studioTransition(); }
  else if (c.k === 'preview' && cfg.studioMode) studioTransition();
});
function openMultiviewWindow() {
  if (mvChild && !mvChild.closed) { mvChild.focus(); return; }
  $('#mv').hidden = true;
  mvChild = window.open('', 'icerc-multiview', 'width=1280,height=760');
  if (!mvChild) { openMultiview(); return; }
  const d = mvChild.document;
  d.open(); d.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>ICERC Presenter — Multiview</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden;font:12px Segoe UI,Arial,sans-serif;color:#8a91a0}canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;cursor:pointer}#h{position:absolute;right:8px;top:6px;z-index:2;background:rgba(0,0,0,.6);padding:3px 8px;border-radius:4px}</style></head><body><div id="h">Clic: vista previa · Doble clic: al aire · F11: pantalla completa</div></body></html>`); d.close();
  d.body.appendChild(mvc);
  setTimeout(() => d.getElementById('h')?.remove(), 6000);
  mvChild.addEventListener('keydown', e => { if (e.key === 'F11') { e.preventDefault(); d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen().catch(() => {}); } });
  mvChild.addEventListener('beforeunload', () => setTimeout(closeMultiviewWindow, 0));
  startMv();
}
function closeMultiviewWindow() { mvChild = null; $('#mvWrap').appendChild(mvc); ui(); }
$('#ctxMv').onclick = () => (!$('#mv').hidden ? closeMultiview() : openMultiview());
$('#mvClose').onclick = closeMultiview;
$('#mvWin').onclick = openMultiviewWindow;
$('#mvFull').onclick = () => { $('#mv').classList.add('full'); $('#mv').requestFullscreen?.().catch(() => {}); };
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) $('#mv').classList.remove('full'); });
$('#ctxProps').onclick = () => { const s = selected(); if (s) openProps(s); };
$('#ctxFilt').onclick = () => { const s = selected(); if (s) openFilters(s); };

// ---------- Atajos de teclado (como OBS) ----------
const comboOf = e => {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return '';
  const k = e.key.length === 1 ? e.key.toUpperCase() : e.key === ' ' ? 'Espacio' : e.key;
  return [e.ctrlKey && 'Ctrl', e.metaKey && 'Cmd', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
};
function hotkeyActions() {
  return [
    ['stream', 'Iniciar / detener transmisión', () => $('#goLive').click()],
    ['rec', 'Iniciar / detener grabación', () => $('#goRec').click()],
    ['studio', 'Modo estudio', () => $('#studioMode').click()],
    ['trans', 'Transición (modo estudio)', () => studioTransition()],
    ['mv', 'Multiview', () => $('#ctxMv').click()],
    ['ltHide', 'Ocultar lower third', () => $('#ltHide').click()],
    ...cfg.scenes.map(sc => ['scene:' + sc.id, 'Escena: ' + sc.name, () => { if (cfg.studioMode) { cfg.preview = sc.id; saveCfg(); renderScenes(); } else transitionTo(sc.id); }]),
    ...cfg.lowerthirds.map(l => ['lt:' + l.id, 'Lower third: ' + l.title, () => toggleLT(l.id)])
  ];
}
function runHotkey(e) {
  const c = comboOf(e); if (!c) return false;
  if ((e.ctrlKey || e.metaKey) && e.key === ',') { openSettings(); return true; }
  const a = hotkeyActions().find(([id]) => cfg.hotkeys[id] === c);
  if (!a) return false;
  a[2](); return true;
}

// ---------- Configuración (como OBS: General, Transmisión, Salida, Audio, Video, Atajos, Avanzado) ----------
const SET_KEYS = ['targets', 'res', 'bitrate', 'record', 'fps', 'encoder', 'preset', 'abr', 'ar', 'recFormat', 'keyint', 'audio', 'panel', 'lt', 'confirmStart', 'confirmStop', 'dblTrans', 'swapAfter', 'reconnect', 'hotkeys', 'statusbar', 'autoOn'];
const ENC_NAME = { libx264: 'Software (x264) — funciona en todas las compus', h264_nvenc: 'Placa NVIDIA (NVENC)', h264_qsv: 'Intel Quick Sync (QSV)', h264_amf: 'Placa AMD (AMF)', h264_videotoolbox: 'Apple (VideoToolbox) — Mac' };
let setTab = 'general', draft = null;
async function openSettings(tab) {
  if (typeof tab === 'string') setTab = tab;
  draft = JSON.parse(JSON.stringify(Object.fromEntries(SET_KEYS.map(k => [k, cfg[k]]))));
  const encs = (await window.api.streamEncoders?.().catch(() => null)) || ['libx264'];
  const mics = await deviceOptions('audioinput', draft.audio.micId);
  const TABS = [['general', '⚙ General'], ['stream', '📡 Transmisión'], ['output', '💾 Salida'], ['audio', '🔊 Audio'], ['video', '🖥 Video'], ['hotkeys', '⌨ Atajos'], ['look', '🎨 Apariencia'], ['adv', '🛠 Avanzado']];
  modal(`<div class="set-wrap"><h3>Configuración</h3><div class="set"><nav>${TABS.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</nav><div class="pane" id="sPane"></div></div>
    <div class="btns"><button id="sCancel">Cancelar</button><button id="sApply">Aplicar</button><button class="p" id="sOk">Aceptar</button></div></div>`, 'settings');
  const pane = $('#sPane');
  const chk = (k, label, obj = draft) => `<label class="chk"><input type="checkbox" data-b="${k}" ${k.split('.').reduce((o, p) => o?.[p], obj) ? 'checked' : ''}> ${label}</label>`;
  const sel = (k, opts) => `<select data-v="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`;
  const get = k => k.split('.').reduce((o, p) => o?.[p], draft);
  const set = (k, v) => { const ps = k.split('.'); let o = draft; ps.slice(0, -1).forEach(p => o = o[p]); o[ps.at(-1)] = v; };
  const views = {
    general: () => `<fieldset><legend>Transmisión</legend>${chk('confirmStart', 'Pedir confirmación al iniciar la transmisión')}${chk('confirmStop', 'Pedir confirmación al terminar la transmisión')}${chk('record', 'Grabar automáticamente cuando transmito')}</fieldset>
      <fieldset><legend>Modo estudio</legend>${chk('swapAfter', 'Al pasar, la escena que estaba al aire vuelve a la vista previa')}${chk('dblTrans', 'Doble clic en una escena la pasa al aire')}</fieldset>
      <fieldset><legend>Escenas automáticas</legend>${chk('autoOn', 'Cambiar de escena sola según lo que se pasa en el proyector')}<div style="margin-top:6px"><button id="sAuto">Configurar qué escena va con cada cosa…</button></div></fieldset>`,
    stream: () => `<div class="muted">Activá uno o varios destinos. Se transmite a todos a la vez. La clave sale del panel de YouTube Studio / Facebook Live.</div>
      ${draft.targets.map((t, i) => `<fieldset><legend><label class="chk"><input type="checkbox" data-b="targets.${i}.on" ${t.on ? 'checked' : ''}> ${esc(t.name)}</label></legend><div class="form">
        <span>Servidor</span><input type="text" data-v="targets.${i}.url" placeholder="rtmp://servidor/app">
        <span>Clave de transmisión</span><div class="keyrow"><input type="password" data-v="targets.${i}.key" placeholder="Pegá la clave (stream key)"><button data-show="${i}">Mostrar</button></div></div></fieldset>`).join('')}`,
    output: () => `<fieldset><legend>Transmisión</legend><div class="form">
        <span>Bitrate de video</span><div class="keyrow"><input type="number" data-v="bitrate" min="500" max="20000" step="100"><span class="muted" style="align-self:center">kbps (YouTube 1080p: 4500–6000 · 720p: 2500–4000)</span></div>
        <span>Codificador</span>${sel('encoder', encs.map(e => [e, ENC_NAME[e] || e]))}
        <span>Preset (x264)</span>${sel('preset', [['ultrafast', 'ultrafast — usa menos la compu'], ['superfast', 'superfast'], ['veryfast', 'veryfast (recomendado)'], ['faster', 'faster'], ['fast', 'fast — mejor calidad, más pesado']])}
        <span>Bitrate de audio</span>${sel('abr', [[96, '96 kbps'], [128, '128 kbps'], [160, '160 kbps'], [192, '192 kbps'], [256, '256 kbps'], [320, '320 kbps']])}
      </div></fieldset>
      <fieldset><legend>Grabación</legend><div class="form">
        <span>Formato</span>${sel('recFormat', [['mp4', 'MP4 (se puede abrir aunque se corte la luz)'], ['mkv', 'MKV']])}
        <span>Carpeta</span><div><button id="sRecDir">📁 Abrir carpeta de grabaciones</button></div>
      </div></fieldset>`,
    audio: () => `<fieldset><legend>Dispositivos</legend><div class="form">
        <span>Mic / Aux (mezcladora)</span><select data-v="audio.micId">${mics}</select>
        <span>Audio del escritorio</span>${chk('audio.desktop', 'Incluir el sonido de la compu (Windows)')}
        <span>Frecuencia de muestreo</span>${sel('ar', [[44100, '44,1 kHz'], [48000, '48 kHz (recomendado)']])}
      </div></fieldset>`,
    video: () => `<fieldset><legend>Video</legend><div class="form">
        <span>Resolución base (lienzo)</span><input type="text" value="1920x1080" disabled>
        <span>Resolución de salida</span>${sel('res', [['1080', '1920x1080 (1080p)'], ['720', '1280x720 (720p)'], ['480', '854x480 (480p, internet lento)']])}
        <span>FPS</span>${sel('fps', [[24, '24'], [25, '25'], [30, '30 (recomendado)'], [60, '60 (necesita una compu potente)']])}
        <span>Intervalo de fotogramas clave</span>${sel('keyint', [[1, '1 s'], [2, '2 s (YouTube y Facebook piden 2)'], [4, '4 s']])}
      </div></fieldset>`,
    hotkeys: () => `<div class="muted">Hacé clic en el casillero y apretá la tecla o combinación (por ejemplo Ctrl+1). Funcionan con la ventana del estudio activa. ✕ borra el atajo.</div>
      <fieldset><legend>Atajos</legend><div class="hk">${hotkeyActions().map(([id, l]) => `<span>${esc(l)}</span><input type="text" readonly data-hk="${esc(id)}" value="${esc(draft.hotkeys[id] || '')}" placeholder="—"><button data-hkx="${esc(id)}">✕</button>`).join('')}</div></fieldset>`,
    look: () => `<fieldset><legend>Estudio</legend>${chk('statusbar', 'Mostrar la barra de estado')}<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button id="sDockReset">Restablecer docks</button><button id="sLyr">🎨 Estilo de la letra…</button><button id="sLt">🎨 Estilo de lower thirds…</button></div></fieldset>
      <fieldset><legend>Panel lateral</legend><div class="form"><span>Fondo</span><input type="color" data-v="panel.bg"><span>Texto</span><input type="color" data-v="panel.color"></div></fieldset>`,
    adv: () => `<fieldset><legend>Reconexión automática</legend>${chk('reconnect.on', 'Si se corta internet, volver a conectar sola')}<div class="form" style="margin-top:6px">
        <span>Esperar antes de reintentar</span><div class="keyrow"><input type="number" data-v="reconnect.delay" min="2" max="120"><span class="muted" style="align-self:center">segundos</span></div>
        <span>Cantidad de intentos</span><input type="number" data-v="reconnect.retries" min="1" max="100"></div></fieldset>`
  };
  const show = t => {
    setTab = t;
    $('#mbox').querySelectorAll('.set nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    pane.innerHTML = views[t]();
    pane.querySelectorAll('[data-v]').forEach(el => {
      const v = get(el.dataset.v); if (v != null) el.value = String(v);
      el.oninput = el.onchange = () => set(el.dataset.v, el.type === 'number' || /^(fps|abr|ar|keyint)$/.test(el.dataset.v) ? +el.value : el.value);
    });
    pane.querySelectorAll('[data-b]').forEach(el => el.onchange = () => set(el.dataset.b, el.checked));
    pane.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; b.textContent = i.type === 'password' ? 'Mostrar' : 'Ocultar'; });
    pane.querySelectorAll('[data-hk]').forEach(el => {
      el.onfocus = () => el.classList.add('rec'); el.onblur = () => el.classList.remove('rec');
      el.onkeydown = e => { e.preventDefault(); e.stopPropagation(); if (e.key === 'Tab') return; if (e.key === 'Backspace' || e.key === 'Delete') { el.value = ''; delete draft.hotkeys[el.dataset.hk]; return; } const c = comboOf(e); if (!c) return; for (const k in draft.hotkeys) if (draft.hotkeys[k] === c) { delete draft.hotkeys[k]; const o = pane.querySelector(`[data-hk="${CSS.escape(k)}"]`); if (o) o.value = ''; } draft.hotkeys[el.dataset.hk] = c; el.value = c; el.blur(); };
    });
    pane.querySelectorAll('[data-hkx]').forEach(b => b.onclick = () => { delete draft.hotkeys[b.dataset.hkx]; b.previousElementSibling.value = ''; });
    const on = (id, f) => { const el = pane.querySelector('#' + id); if (el) el.onclick = f; };
    on('sAuto', () => { apply(); openAutoCfg(); }); on('sRecDir', () => window.api.openRecDir());
    on('sDockReset', () => { cfg.dockUI = defaultDockUI(); cfg.docks = true; applyDocks(); ui(); });
    on('sLyr', () => { apply(); openLyrStyle(lyr.kind); }); on('sLt', () => { apply(); openLtStyle(); });
  };
  const apply = () => {
    const micCh = draft.audio.micId !== cfg.audio.micId, deskCh = draft.audio.desktop !== cfg.audio.desktop, fpsCh = draft.fps !== cfg.fps;
    // el volumen se maneja desde el mezclador: no pisar lo que se movió mientras la ventana estaba abierta
    draft.audio = { ...cfg.audio, micId: draft.audio.micId, desktop: draft.audio.desktop };
    Object.assign(cfg, JSON.parse(JSON.stringify(draft)));
    if (fpsCh) { setFps(); if (!streaming && !recording) progStream = null; }
    if (micCh) startMic().then(renderMixer);
    if (deskCh) startDesktop().then(renderMixer);
    saveCfg(); ui();
  };
  $('#mbox').querySelectorAll('.set nav button').forEach(b => b.onclick = () => show(b.dataset.t));
  $('#sCancel').onclick = closeModal;
  $('#sApply').onclick = apply;
  $('#sOk').onclick = () => { apply(); closeModal(); };
  show(setTab);
}

// ---------- Eventos ----------
$('#scAdd').onclick = async () => { const n = await ask('Nueva escena', 'Escena ' + (cfg.scenes.length + 1)); if (!n) return; const sc = { id: uid(), name: n, sources: [] }; cfg.scenes.push(sc); if (cfg.studioMode) cfg.preview = sc.id; else cfg.program = sc.id; saveCfg(); renderScenes(); sendState(); };
$('#scDel').onclick = () => { if (cfg.scenes.length < 2) return; const sc = editScene(); sc.sources.forEach(s => disposeRT(s.id)); cfg.scenes = cfg.scenes.filter(x => x !== sc); if (!cfg.scenes.find(s => s.id === cfg.program)) cfg.program = cfg.scenes[0].id; if (!cfg.scenes.find(s => s.id === cfg.preview)) cfg.preview = cfg.scenes[0].id; saveCfg(); renderScenes(); renderMixer(); sendState(); };
$('#scRen').onclick = async () => { const sc = editScene(); const n = await ask('Renombrar escena', sc.name); if (n) { sc.name = n; saveCfg(); renderScenes(); sendState(); } };
$('#scDup').onclick = () => { const sc = editScene(); const c = JSON.parse(JSON.stringify(sc)); c.id = uid(); c.name = sc.name + ' (copia)'; c.sources.forEach(s => s.id = uid()); cfg.scenes.splice(cfg.scenes.indexOf(sc) + 1, 0, c); saveCfg(); syncRuntimes(); renderScenes(); };
const moveIn = (arr, item, d) => { const i = arr.indexOf(item), j = i + d; if (i < 0 || j < 0 || j >= arr.length) return; arr.splice(i, 1); arr.splice(j, 0, item); };
$('#scUp').onclick = () => { moveIn(cfg.scenes, editScene(), -1); saveCfg(); renderScenes(); };
$('#scDown').onclick = () => { moveIn(cfg.scenes, editScene(), 1); saveCfg(); renderScenes(); };
$('#srcAdd').onclick = e => addSourceMenu(e.currentTarget);
$('#srcDel').onclick = () => { const sc = editScene(), s = sc.sources.find(x => x.id === selSrc); if (!s) return; sc.sources = sc.sources.filter(x => x !== s); disposeRT(s.id); selSrc = null; saveCfg(); renderSources(); renderMixer(); };
$('#srcProps').onclick = () => openProps(editScene().sources.find(x => x.id === selSrc));
$('#srcFilt').onclick = () => { const s = editScene().sources.find(x => x.id === selSrc); if (s) openFilters(s); };
$('#srcUp').onclick = () => { const sc = editScene(), s = sc.sources.find(x => x.id === selSrc); if (s) { moveIn(sc.sources, s, 1); saveCfg(); renderSources(); } };
$('#srcDown').onclick = () => { const sc = editScene(), s = sc.sources.find(x => x.id === selSrc); if (s) { moveIn(sc.sources, s, -1); saveCfg(); renderSources(); } };
$('#trType').onchange = e => { cfg.tr.type = e.target.value; saveCfg(); };
$('#trDur').oninput = e => { cfg.tr.dur = +e.target.value; saveCfg(); };
$('#autoOn').onchange = e => { cfg.autoOn = e.target.checked; lastAutoKey = ''; saveCfg(); applyAuto(); };
$('#autoCfg').onclick = openAutoCfg;
$('#tBtn').onclick = () => studioTransition();
$('#ltNew').onclick = () => editLT(null);
$('#ltStyle').onclick = openLtStyle;
$('#lyStyle').onclick = () => openLyrStyle(lyr.kind);
$('#anMode').onchange = e => { cfg.ann.mode = e.target.value; saveCfg(); };
$('#anStyle').onclick = openAnnStyle;
$('#lySong').onchange = e => { cfg.lyr.song.on = e.target.checked; saveCfg(); };
$('#lyBible').onchange = e => { cfg.lyr.bible.on = e.target.checked; saveCfg(); };
$('#scProps').onclick = openSceneProps;
$('#ltHide').onclick = () => { ltShown = null; renderLTs(); sendState(); };
$('#goLive').onclick = async () => { if (reconnecting) { reconnecting = false; wantStream = false; retries = 0; setStatus('Reconexión cancelada'); return ui(); } if (streaming) { if (!cfg.confirmStop || await askYes('¿Terminar la transmisión?', 'Se corta la transmisión en vivo.')) stop(); } else start(true); };
$('#goRec').onclick = () => recording ? stop() : start(false);
$('#vcam').onclick = openVcam;
$('#progWin').onclick = openProgramWindow;
$('#settings').onclick = openSettings;
$('#studioMode').onclick = () => { cfg.studioMode = !cfg.studioMode; if (cfg.studioMode && !cfg.preview) cfg.preview = cfg.program; selSrc = null; saveCfg(); ui(); };
$('#hideDocks').onclick = () => { cfg.docks = false; saveCfg(); ui(); };
$('#showDocks').onclick = () => { cfg.docks = true; saveCfg(); ui(); };
document.addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || !$('#modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
  if (runHotkey(e)) { e.preventDefault(); return; }
  if (e.key === 'F11') { e.preventDefault(); window.api.toggleFullscreen?.(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') { cfg.docks = !cfg.docks; saveCfg(); ui(); return; }
  if (e.key === 'Escape' && !$('#mv').hidden) { closeMultiview(); return; }
  if (e.key === 'Delete' && selSrc) { $('#srcDel').click(); return; }
  if (nudge(e)) { e.preventDefault(); return; }
  window.api.sendKey({ key: e.key, code: e.code });
});
window.api.onLive(s => { out = s || {}; applyAuto(); });
window.api.onStudioCmd(c => {
  if (c.cmd === 'layout' || c.cmd === 'scene') { const id = cfg.scenes.find(s => s.id === c.value || s.name === c.value)?.id; if (id) transitionTo(id); }
  if (c.cmd === 'lt') toggleLT(c.id);
  if (c.cmd === 'preview') { const id = cfg.scenes.find(s => s.id === c.value)?.id; if (id) { cfg.preview = id; saveCfg(); renderScenes(); sendState(); } }
  if (c.cmd === 'studioTrans') { studioTransition(); sendState(); }
  if (c.cmd === 'studioMode') { $('#studioMode').click(); sendState(); }
  if (c.cmd === 'annMode' && ['lt', 'pip', 'full', 'off'].includes(c.value)) { cfg.ann.mode = c.value; saveCfg(); ui(); sendState(); }
  if (c.cmd === 'ltHide') { ltShown = null; renderLTs(); sendState(); }
  if (c.cmd === 'toggleStream') streaming ? stop() : start(true);
  if (c.cmd === 'toggleRec') recording ? stop() : start(false);
  if (c.cmd === 'rtcJoin') rtcJoin(c.id);
  if (c.cmd === 'rtcAnswer') peers[c.id]?.setRemoteDescription(c.sdp).catch(() => {});
});
window.addEventListener('resize', updateSel);

(async function init() {
  const saved = await window.api.dbGet('stream', {});
  cfg = { ...JSON.parse(JSON.stringify(DEF)), ...saved, tr: { ...DEF.tr, ...(saved.tr || {}) }, audio: { ...DEF.audio, ...(saved.audio || {}) }, panel: { ...DEF.panel, ...(saved.panel || {}) }, lt: { ...DEF.lt, ...(saved.lt || {}) }, ann: { ...DEF.ann, ...(saved.ann || {}) }, lyr: { song: { ...DEF.lyr.song, ...((saved.lyr || {}).song || {}) }, bible: { ...DEF.lyr.bible, ...((saved.lyr || {}).bible || {}) } } };
  if (!Array.isArray(cfg.scenes) || !cfg.scenes.length) {
    cfg.scenes = defaultScenes();
    // Compatibilidad con la versión 0.3: cámara y audio elegidos antes
    if (saved.cameraId) cfg.scenes.forEach(sc => sc.sources.forEach(s => { if (s.type === 'camera') s.deviceId = saved.cameraId; }));
    if (saved.micId && !cfg.audio.micId) cfg.audio.micId = saved.micId;
    const byName = n => cfg.scenes.find(s => s.name === n).id;
    cfg.autoMap = { song: byName('Cámara + letra'), bible: byName('Panel lateral'), text: byName('Panel lateral'), announcement: byName('Cámara + letra'), pres: byName('Proyector'), media: byName('Proyector'), countdown: byName('Proyector'), capture: byName('Proyector'), none: byName('Cámara') };
    cfg.program = byName('Cámara'); cfg.preview = byName('Inicio');
  }
  if (!scene(cfg.program)) cfg.program = cfg.scenes[0].id;
  if (!cfg.preview || !cfg.scenes.find(s => s.id === cfg.preview)) cfg.preview = cfg.program;
  try { const mics = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'audioinput'); if (cfg.audio.micId && mics.length && mics[0].deviceId && !mics.some(m => m.deviceId === cfg.audio.micId)) cfg.audio.micId = ''; } catch {}
  if (!cfg.audio.micId) { try { const d = (await navigator.mediaDevices.enumerateDevices()).find(x => x.kind === 'audioinput'); if (d?.deviceId) cfg.audio.micId = d.deviceId; } catch {} }
  cfg.reconnect = { ...DEF.reconnect, ...(saved.reconnect || {}) }; cfg.hotkeys = cfg.hotkeys || {}; if (!Array.isArray(cfg.quick)) cfg.quick = JSON.parse(JSON.stringify(DEF.quick));
  setupDocks(); setFps();
  saveCfg(); ui();
  try { const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); s.getTracks().forEach(t => t.stop()); } catch {}
  initAudio(); await startMic(); await startDesktop(); syncRuntimes(); renderMixer(); sendState();
  document.addEventListener('pointerdown', () => audioCtx?.state === 'suspended' && audioCtx.resume(), { once: true });
})();
