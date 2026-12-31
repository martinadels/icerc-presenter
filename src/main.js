// ICERC Presenter — proceso principal
const { app, BrowserWindow, ipcMain, screen, dialog, desktopCapturer, session, shell, Menu, net } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const { pathToFileURL } = require('url');
const { WebSocketServer } = require('ws');
const { spawn, execFile } = require('child_process');
const QRCode = require('qrcode');
const { parseBibleFile } = require('./bible-import');

app.setName('ICERC Presenter');
// Video local entre el estudio y la ventana de programa (sin ocultar direcciones locales)
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('allow-loopback-in-peer-connection');
const DATA = path.join(app.getPath('userData'), 'data');
const MEDIA = path.join(DATA, 'media');
const FONTS = path.join(DATA, 'fonts');
const BIBLES = path.join(DATA, 'bibles');

// Migrar datos de "Culto Presenter" (versión 0.1) la primera vez
function migrate() {
  const old = path.join(app.getPath('appData'), 'Culto Presenter', 'data');
  if (!fs.existsSync(DATA) && fs.existsSync(old)) {
    try {
      fs.cpSync(old, DATA, { recursive: true });
      const oldUrl = pathToFileURL(old).href, newUrl = pathToFileURL(DATA).href;
      for (const f of fs.readdirSync(DATA).filter(f => f.endsWith('.json'))) {
        const p = path.join(DATA, f);
        fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split(oldUrl).join(newUrl));
      }
    } catch (e) { console.error('migración', e); }
  }
}
migrate();
for (const d of [DATA, MEDIA, FONTS, BIBLES]) fs.mkdirSync(d, { recursive: true });

const readJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return def; } };
const writeJSON = (f, obj) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(obj, null, 1));

let control = null;
const outputs = { main: null, stage: null, monitor: null, studio: null };
let lastStudio = {};
let lastOut = {}, lastMeta = {};
const PRELOAD = path.join(__dirname, 'preload.js');
const SHELL = global.ICERC_SHELL || { version: app.getVersion(), appDir: path.join(__dirname, '..') };
const updater = require('./updater')({ app, net, getConfig: () => readJSON('settings.json', {}).updates, notify: (ch, d) => control?.webContents.send(ch, d) });

// ---------- Ventanas ----------
function createControl() {
  control = new BrowserWindow({
    width: 1600, height: 950, minWidth: 1180, minHeight: 700, title: 'ICERC Presenter', backgroundColor: '#121418',
    webPreferences: { preload: PRELOAD }
  });
  control.removeMenu();
  control.loadFile(path.join(__dirname, 'control.html'));
  // la versión abrió bien: se confirma (si una actualización no llega hasta acá, al próximo inicio se vuelve a la instalada)
  control.webContents.once('did-finish-load', () => setTimeout(() => updater.bootOk(), 8000));
  control.on('closed', () => { control = null; for (const k in outputs) outputs[k]?.close(); app.quit(); });
}

function openOutput(kind, displayId) {
  if (outputs[kind]) { outputs[kind].close(); outputs[kind] = null; }
  if (kind === 'studio') return status(); // el estudio de transmisión se reemplazó por la dirección para OBS
  if (kind === 'monitor') {
    const w = new BrowserWindow({ width: 900, height: 330, title: 'Monitor — Proyector y Retorno', backgroundColor: '#15171c', alwaysOnTop: true, show: false, webPreferences: { preload: PRELOAD } });
    w.once('ready-to-show', () => { w.showInactive(); setTimeout(() => control?.focus(), 150); });
    w.removeMenu();
    w.loadFile(path.join(__dirname, 'output.html'), { query: { mode: 'monitor' } });
    return track(kind, w);
  }
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  let d = displays.find(x => String(x.id) === String(displayId));
  if (!d) d = displays.find(x => x.id !== primary.id) || primary;
  const external = d.id !== primary.id;
  const b = d.bounds;
  const w = new BrowserWindow({
    x: external ? b.x : b.x + 60 + (kind === 'stage' ? 40 : 0), y: external ? b.y : b.y + 60 + (kind === 'stage' ? 40 : 0),
    width: external ? b.width : 800, height: external ? b.height : 450,
    frame: !external, fullscreen: false, backgroundColor: '#000', title: kind === 'main' ? 'Proyector' : 'Retorno',
    show: false, webPreferences: { preload: PRELOAD, backgroundThrottling: false }
  });
  // Mostrar sin robar el foco: el teclado sigue funcionando en la ventana de control.
  // En otra pantalla ocupa todo (en Mac sin abrir un "escritorio" aparte).
  w.once('ready-to-show', () => {
    w.showInactive();
    if (external) { if (process.platform === 'darwin') w.setSimpleFullScreen(true); else { w.setBounds(b); w.setAlwaysOnTop(true, 'screen-saver'); } }
    setTimeout(() => control?.focus(), 150);
  });
  w._external = external; w._extBounds = b;
  w.removeMenu();
  w.loadFile(path.join(__dirname, 'output.html'), { query: { mode: kind } });
  return track(kind, w);
}
function track(kind, w) {
  w.webContents.on('did-finish-load', () => w.webContents.send('live', lastOut));
  w.on('closed', () => { outputs[kind] = null; control?.webContents.send('output-status', status()); });
  outputs[kind] = w;
  return status();
}
const status = () => ({ main: !!outputs.main, stage: !!outputs.stage, monitor: !!outputs.monitor, studio: !!outputs.studio });

// Muestra un número grande en cada pantalla durante 3 segundos
function identify() {
  const primary = screen.getPrimaryDisplay();
  screen.getAllDisplays().forEach((d, i) => {
    const w = new BrowserWindow({ ...d.bounds, frame: false, transparent: true, alwaysOnTop: true, focusable: false, skipTaskbar: true, hasShadow: false });
    w.setIgnoreMouseEvents(true);
    const label = `Pantalla ${i + 1}${d.id === primary.id ? ' · principal' : ''}<br><small>${d.size.width}×${d.size.height}</small>`;
    w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Segoe UI,Arial;background:rgba(0,0,0,.35)"><div style="background:#2f8cff;color:#fff;border-radius:30px;padding:40px 70px;text-align:center;font-size:90px;font-weight:800;box-shadow:0 10px 60px #000">${i + 1}<div style="font-size:30px;font-weight:600">${label}</div></div></body>`));
    setTimeout(() => !w.isDestroyed() && w.close(), 3000);
  });
}

// ---------- IPC ----------
ipcMain.handle('db:get', (_e, name, def) => readJSON(name + '.json', def));
ipcMain.handle('db:set', (_e, name, obj) => { writeJSON(name + '.json', obj); return true; });
ipcMain.handle('displays', () => {
  const p = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({ id: d.id, n: i + 1, primary: d.id === p, w: d.size.width, h: d.size.height, label: `Pantalla ${i + 1} — ${d.size.width}×${d.size.height}${d.id === p ? ' (principal)' : ''}` }));
});
ipcMain.handle('identify', () => identify());
ipcMain.handle('output:open', (_e, kind, id) => openOutput(kind, id));
ipcMain.handle('output:close', (_e, kind) => { outputs[kind]?.close(); outputs[kind] = null; return status(); });
ipcMain.handle('output:status', () => status());
// Esc: ocultar el proyector para que se vea la pantalla de la compu, y volver a mostrarlo al pasar algo
ipcMain.handle('output:hide', (_e, kind) => { const w = outputs[kind]; if (!w || w.isDestroyed() || !w.isVisible()) return false; w.hide(); return true; });
ipcMain.handle('output:show', (_e, kind) => {
  const w = outputs[kind]; if (!w || w.isDestroyed() || w.isVisible()) return false;
  w.showInactive();
  // en otra pantalla vuelve a ocupar todo
  if (w._external) { if (process.platform === 'darwin') { if (!w.isSimpleFullScreen()) w.setSimpleFullScreen(true); } else { w.setBounds(w._extBounds); w.setAlwaysOnTop(true, 'screen-saver'); } }
  setTimeout(() => control?.focus(), 150);
  return true;
});
ipcMain.on('live', (_e, out, meta) => {
  lastOut = out; lastMeta = meta || lastMeta;
  for (const k in outputs) outputs[k]?.webContents.send('live', out);
  broadcast({ type: 'state', out, meta: lastMeta });
});
ipcMain.on('key', (_e, k) => control?.webContents.send('key', k));
ipcMain.on('focus-control', () => control?.focus());

// Formatos: los que se ven directo y los que se convierten solos con el ffmpeg incluido
// Clic derecho en cuadros de texto: cortar, copiar, pegar (en listas y diapositivas cada pantalla arma su propio menú)
app.on('web-contents-created', (_e, wc) => wc.on('context-menu', (_ev, p) => {
  if (!p.isEditable && !p.selectionText) return;
  const t = p.isEditable ? [{ role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' }, { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { type: 'separator' }, { role: 'selectAll', label: 'Seleccionar todo' }] : [{ role: 'copy', label: 'Copiar' }];
  Menu.buildFromTemplate(t).popup({ window: BrowserWindow.fromWebContents(wc) || undefined });
}));
const VIDEO_OK = ['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.ogv'];
const VIDEO_CONV = ['.avi', '.wmv', '.flv', '.mpg', '.mpeg', '.mpe', '.3gp', '.3g2', '.mts', '.m2ts', '.ts', '.vob', '.asf', '.divx', '.f4v', '.mxf', '.rm', '.rmvb', '.dv', '.m2v', '.mod', '.tod', '.qt', '.mjpeg', '.gifv'];
const IMG_OK = ['.jpg', '.jpeg', '.jfif', '.pjpeg', '.pjp', '.png', '.apng', '.gif', '.webp', '.bmp', '.svg', '.avif', '.ico'];
const IMG_CONV = ['.heic', '.heif', '.tif', '.tiff', '.tga', '.psd', '.dds', '.exr', '.jp2', '.j2k', '.pcx', '.ppm', '.pgm', '.pbm', '.sgi', '.xbm', '.xwd', '.qoi'];
const VIDEO = [...VIDEO_OK, ...VIDEO_CONV], IMG = [...IMG_OK, ...IMG_CONV];
// PowerPoint / Keynote / Impress: se convierten a PDF con lo que haya instalado en la compu
const SLIDES = ['.pptx', '.ppt', '.pps', '.ppsx', '.pptm', '.potx', '.key', '.odp'];
const sofficePath = () => [process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'LibreOffice', 'program', 'soffice.exe'), process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'LibreOffice', 'program', 'soffice.exe'), '/Applications/LibreOffice.app/Contents/MacOS/soffice', '/usr/bin/soffice', '/usr/bin/libreoffice', '/snap/bin/libreoffice'].filter(Boolean).find(p => { try { return fs.existsSync(p); } catch { return false; } });
const run = (cmd, args, timeout = 180000) => new Promise((res, rej) => execFile(cmd, args, { timeout, windowsHide: true }, (e, out, err) => e ? rej(new Error(String(err || e.message).slice(0, 300))) : res(out)));
async function slidesToPdf(src) {
  const dest = newMediaPath('.pdf'), tries = [];
  const ext = path.extname(src).toLowerCase();
  // 1) Windows con PowerPoint instalado
  if (process.platform === 'win32' && ext !== '.key') {
    const ps = `$ErrorActionPreference='Stop'; $pp = New-Object -ComObject PowerPoint.Application; $p = $pp.Presentations.Open('${src.replace(/'/g, "''")}', $true, $false, $false); $p.SaveAs('${dest.replace(/'/g, "''")}', 32); $p.Close(); if ($pp.Presentations.Count -eq 0) { $pp.Quit() }`;
    try { await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps]); if (fs.existsSync(dest)) return dest; } catch (e) { tries.push('PowerPoint: ' + e.message); }
  }
  // 2) Mac con Keynote (abre .key y .pptx)
  if (process.platform === 'darwin') {
    const as = `tell application "Keynote"\nset d to open POSIX file "${src.replace(/"/g, '\\"')}"\nexport d to POSIX file "${dest.replace(/"/g, '\\"')}" as PDF\nclose d saving no\nend tell`;
    try { await run('osascript', ['-e', as]); if (fs.existsSync(dest)) return dest; } catch (e) { tries.push('Keynote: ' + e.message); }
  }
  // 3) LibreOffice (gratis, Windows y Mac)
  const so = sofficePath();
  if (so) {
    const out = fs.mkdtempSync(path.join(app.getPath('temp'), 'icerc-'));
    try {
      await run(so, ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', out, src]);
      const f = fs.readdirSync(out).find(x => x.toLowerCase().endsWith('.pdf'));
      if (f) { fs.copyFileSync(path.join(out, f), dest); fs.rmSync(out, { recursive: true, force: true }); return dest; }
    } catch (e) { tries.push('LibreOffice: ' + e.message); }
  }
  throw new Error('Para abrir PowerPoint hace falta tener instalado Microsoft PowerPoint (Windows), Keynote (Mac) o LibreOffice (gratis). Si no, guardala como PDF desde PowerPoint y cargá el PDF.' + (tries.length ? ' [' + tries.join(' · ') + ']' : ''));
}
const newMediaPath = ext => path.join(MEDIA, Date.now() + '_' + Math.random().toString(36).slice(2, 7) + ext);
const sendProgress = p => control?.webContents.send('media:progress', p);
function runFF(args, onTime) {
  return new Promise((res, rej) => {
    let err = '', dur = 0;
    const p = spawn(ffmpegPath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    p.stderr.on('data', d => {
      const t = d.toString(); err = (err + t).slice(-4000);
      const dm = /Duration: (\d+):(\d+):([\d.]+)/.exec(t); if (dm) dur = +dm[1] * 3600 + +dm[2] * 60 + +dm[3];
      const tm = /time=(\d+):(\d+):([\d.]+)/.exec(t); if (tm && dur && onTime) onTime(Math.min(99, Math.round((+tm[1] * 3600 + +tm[2] * 60 + +tm[3]) / dur * 100)));
    });
    p.on('error', rej);
    p.on('exit', code => code === 0 ? res(err) : rej(new Error(err.split('\n').filter(Boolean).slice(-2).join(' '))));
  });
}
// Qué codecs tiene un video (para saber si se puede ver directo)
async function probe(file) {
  const out = await new Promise(r => execFile(ffmpegPath(), ['-hide_banner', '-i', file], { timeout: 20000 }, (_e, _o, err) => r(String(err || ''))));
  const v = /Stream #[^\n]*Video: (\w+)/.exec(out)?.[1] || '', a = /Stream #[^\n]*Audio: (\w+)/.exec(out)?.[1] || '';
  return { v, a };
}
async function storeFile(src, name) {
  const base = path.basename(name || src), ext = path.extname(base).toLowerCase();
  if (ext === '.pdf') { const dest = newMediaPath('.pdf'); fs.copyFileSync(src, dest); return { name: base, kind: 'pdf', url: pathToFileURL(dest).href, path: dest }; }
  if (SLIDES.includes(ext)) {
    sendProgress({ name: base, pct: 0, what: 'presentación' });
    try { const dest = await slidesToPdf(src); sendProgress({ name: base, pct: 100, what: 'presentación' }); return { name: base, kind: 'pdf', url: pathToFileURL(dest).href, path: dest, converted: true }; }
    catch (e) { return { name: base, error: e.message || String(e) }; }
  }
  const isVid = VIDEO.includes(ext), isImg = IMG.includes(ext);
  if (!isVid && !isImg) return { name: base, error: 'Formato no reconocido' };
  try {
    if (isImg) {
      if (IMG_OK.includes(ext)) { const dest = newMediaPath(ext); fs.copyFileSync(src, dest); return { name: base, kind: 'image', url: pathToFileURL(dest).href, path: dest }; }
      sendProgress({ name: base, pct: 0, what: 'imagen' });
      const dest = newMediaPath(ext === '.heic' || ext === '.heif' ? '.jpg' : '.png');
      if ((ext === '.heic' || ext === '.heif') && process.platform === 'darwin') await new Promise((r, j) => execFile('sips', ['-s', 'format', 'jpeg', src, '--out', dest], e => e ? j(e) : r()));
      else await runFF(['-hide_banner', '-y', '-i', src, '-frames:v', '1', dest]);
      sendProgress({ name: base, pct: 100, what: 'imagen' });
      return { name: base, kind: 'image', url: pathToFileURL(dest).href, path: dest, converted: true };
    }
    // video: si ya se puede ver, se copia; si no, se convierte a MP4 (H.264 + AAC)
    const { v, a } = VIDEO_OK.includes(ext) ? await probe(src) : { v: '?', a: '?' };
    const vOk = ['h264', 'vp8', 'vp9', 'av1', 'theora'].includes(v), aOk = !a || ['aac', 'mp3', 'opus', 'vorbis', 'flac'].includes(a);
    if (VIDEO_OK.includes(ext) && vOk && aOk) { const dest = newMediaPath(ext); fs.copyFileSync(src, dest); return { name: base, kind: 'video', url: pathToFileURL(dest).href, path: dest }; }
    const dest = newMediaPath('.mp4');
    const vArgs = vOk ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-vf', "scale='min(1920,iw)':-2"];
    sendProgress({ name: base, pct: 0, what: 'video' });
    await runFF(['-hide_banner', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', ...vArgs, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', dest], pct => sendProgress({ name: base, pct, what: 'video' }));
    sendProgress({ name: base, pct: 100, what: 'video' });
    return { name: base, kind: 'video', url: pathToFileURL(dest).href, path: dest, converted: true };
  } catch (e) { return { name: base, error: 'No se pudo convertir: ' + (e.message || e).slice(0, 200) }; }
}
async function storeAll(files) { const out = []; for (const f of files) out.push(await storeFile(f)); return out; }
ipcMain.handle('media:import', async (_e, kind) => {
  const ext = kind === 'image' ? IMG : kind === 'video' ? VIDEO : kind === 'pdf' ? ['.pdf', ...SLIDES] : kind === 'visual' ? [...IMG, ...VIDEO] : [...IMG, ...VIDEO, '.pdf', ...SLIDES];
  const label = kind === 'image' ? 'Imágenes' : kind === 'video' ? 'Videos' : kind === 'pdf' ? 'PDF y PowerPoint' : 'Imágenes, videos, PDF y PowerPoint';
  const r = await dialog.showOpenDialog(control, { properties: ['openFile', 'multiSelections'], filters: [{ name: label, extensions: ext.map(e => e.slice(1)) }, { name: 'Todos los archivos', extensions: ['*'] }] });
  return r.canceled ? [] : storeAll(r.filePaths);
});
ipcMain.handle('media:importPaths', (_e, paths) => storeAll(paths));
ipcMain.handle('media:saveDataUrl', (_e, dataUrl, name) => {
  const m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  const ext = m[1].includes('png') ? '.png' : '.jpg';
  const dest = path.join(MEDIA, Date.now() + '_' + Math.random().toString(36).slice(2, 7) + ext);
  fs.writeFileSync(dest, Buffer.from(m[2], 'base64'));
  return { name: name || path.basename(dest), kind: 'image', url: pathToFileURL(dest).href };
});
ipcMain.handle('fonts:import', async () => {
  const r = await dialog.showOpenDialog(control, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Fuentes', extensions: ['ttf', 'otf', 'woff', 'woff2'] }] });
  if (r.canceled) return [];
  return r.filePaths.map(f => {
    const dest = path.join(FONTS, path.basename(f).replace(/[^\w.\- ]/g, '_'));
    fs.copyFileSync(f, dest);
    return { family: path.basename(f, path.extname(f)).replace(/[-_](Regular|Bold|Medium|Black|Light|SemiBold|ExtraBold)$/i, ''), url: pathToFileURL(dest).href };
  });
});
// video exportado desde “Crear fondo”: llega como datos y se guarda (y convierte) como cualquier medio
ipcMain.handle('media:fromBuffer', async (e, { name, data, secs }) => {
  const tmp = path.join(require('os').tmpdir(), 'icerc-fondo-' + Date.now() + '.webm');
  try {
    fs.writeFileSync(tmp, Buffer.from(data));
    // MP4 a 30 cuadros fijos (se abre en cualquier programa) y con el final empalmado con el principio,
    // para que al repetirse en loop no se note el corte
    const L = Math.max(4, +secs || 20), dest = newMediaPath('.mp4');
    const loop = `[0:v]fps=30,split[a][b];[a]trim=start=1:end=${L},setpts=PTS-STARTPTS[A];[b]trim=start=0:end=1,setpts=PTS-STARTPTS[B];[A][B]xfade=transition=fade:duration=1:offset=${L - 2},format=yuv420p[v]`;
    try { await runFF(['-y', '-i', tmp, '-filter_complex', loop, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-r', '30', '-movflags', '+faststart', dest]); }
    catch { await runFF(['-y', '-i', tmp, '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart', dest]); }
    return { name: (name || 'Fondo').replace(/\.webm$/i, '') + '.mp4', kind: 'video', url: pathToFileURL(dest).href, path: dest };
  } catch (err) { return { error: err.message || String(err) }; }
  finally { try { fs.unlinkSync(tmp); } catch { } }
});
ipcMain.on('ui:theme', (e, v) => { try { require('electron').nativeTheme.themeSource = ['light', 'dark', 'system'].includes(v) ? v : 'system'; } catch { } });
ipcMain.handle('songs:importFiles', async () => {
  const r = await dialog.showOpenDialog(control, { properties: ['openFile', 'multiSelections'], filters: [
    { name: 'Canciones (Holyrics .mufl / .muf / .json / .txt, ChordPro, OpenLyrics)', extensions: ['mufl', 'muf', 'json', 'txt', 'cho', 'chordpro', 'pro', 'xml', 'zip'] },
    { name: 'Todos los archivos', extensions: ['*'] }] });
  if (r.canceled) return { songs: [], warnings: [], examine: false };
  const { readSongFile } = require('./song-file');
  const songs = [], warnings = [], formats = new Set();
  for (const f of r.filePaths) {
    try { const x = readSongFile(f); songs.push(...x.songs.map(s => ({ ...s, source: path.basename(f) }))); warnings.push(...x.warnings); if (x.format) formats.add(x.format); }
    catch (e) { warnings.push(path.basename(f) + ': ' + e.message); }
  }
  const examine = songs.length > 1 || r.filePaths.some(f => /\.(mufl|muf|zip)$/i.test(f)) || warnings.length > 0;
  return { songs, warnings, examine, formats: [...formats] };
});
ipcMain.handle('bible:import', async () => {
  const r = await dialog.showOpenDialog(control, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Biblias (Zefania/OSIS XML, JSON)', extensions: ['xml', 'json', 'osis'] }] });
  if (r.canceled) return [];
  return r.filePaths.map(f => {
    const b = parseBibleFile(f);
    b.id = 'b' + Date.now() + Math.random().toString(36).slice(2, 5);
    fs.writeFileSync(path.join(BIBLES, b.id + '.json'), JSON.stringify(b));
    return { id: b.id, name: b.name };
  });
});

// ---------- Descargar Biblias de internet (getBible.net: versiones de dominio público o con permiso de distribución) ----------
const BIBLE_CATALOG = 'https://api.getbible.net/v2/translations.json';
const SHORT_NAMES = { valera: 'RV1909', rv1858: 'RV1858', sse: 'SSE1569', kjv: 'KJV', akjv: 'AKJV', asv: 'ASV', web: 'WEB', ylt: 'YLT', almeida: 'ARC', luther1912: 'LUT1912', ls1910: 'LSG1910' };
async function fetchJSON(url, onProgress) {
  const r = await net.fetch(url, { headers: { 'User-Agent': 'ICERC-Presenter' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const total = +r.headers.get('content-length') || 0, reader = r.body.getReader(), parts = [];
  let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(Buffer.from(value)); got += value.length;
    if (onProgress && Date.now() - last > 200) { last = Date.now(); onProgress(got, total); }
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
ipcMain.handle('bible:catalog', async () => {
  try {
    const d = await fetchJSON(BIBLE_CATALOG);
    return { ok: true, list: Object.entries(d).map(([k, t]) => ({ key: k, name: t.translation, lang: t.lang, language: t.language, license: t.distribution_license || '', about: (t.distribution_about || t.description || '').replace(/<[^>]+>/g, ' ').slice(0, 220), url: t.url || `https://api.getbible.net/v2/${k}.json` })) };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('bible:download', async (_e, item) => {
  try {
    const send = (got, total) => control?.webContents.send('bible:progress', { key: item.key, got, total });
    const d = await fetchJSON(item.url, send);
    const { BOOKS_ES } = require('./bible-import');
    const es = (d.lang || item.lang) === 'es';
    const clean = t => String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const books = (d.books || []).map(b => {
      const chapters = [];
      for (const c of b.chapters || []) { const vs = []; for (const v of c.verses || []) vs[(v.verse || vs.length + 1) - 1] = clean(v.text); chapters[(c.chapter || chapters.length + 1) - 1] = Array.from(vs, v => v || ''); }
      return { num: b.nr, name: es ? b.name : (b.name || BOOKS_ES[b.nr - 1]), chapters: Array.from(chapters, c => c || []) };
    }).filter(b => b.chapters.length);
    if (!books.length) throw new Error('La versión vino vacía');
    const id = 'b' + Date.now() + Math.random().toString(36).slice(2, 5);
    const bible = { id, name: d.translation || item.name, short: SHORT_NAMES[item.key] || String(item.key).toUpperCase(), source: 'getbible.net', books };
    fs.writeFileSync(path.join(BIBLES, id + '.json'), JSON.stringify(bible));
    return { ok: true, id, name: bible.name };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('bible:list', () => fs.readdirSync(BIBLES).filter(f => f.endsWith('.json')).map(f => {
  try { const b = JSON.parse(fs.readFileSync(path.join(BIBLES, f), 'utf8')); return { id: b.id, name: b.name, short: b.short || '' }; } catch { return null; }
}).filter(Boolean));
ipcMain.handle('bible:get', (_e, id) => JSON.parse(fs.readFileSync(path.join(BIBLES, id + '.json'), 'utf8')));
ipcMain.handle('bible:rename', (_e, id, name) => { const p = path.join(BIBLES, id + '.json'); const b = JSON.parse(fs.readFileSync(p, 'utf8')); b.name = name; fs.writeFileSync(p, JSON.stringify(b)); return true; });
ipcMain.handle('bible:delete', (_e, id) => { fs.rmSync(path.join(BIBLES, id + '.json'), { force: true }); return true; });
ipcMain.handle('capture:sources', async () => (await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 320, height: 180 } }))
  .filter(s => !/ICERC Presenter|Proyector|Retorno|Monitor/.test(s.name))
  .map(s => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() })));
// ---------- OBS por WebSocket ----------
const obsWs = require('./obs-ws').createObs({ onStatus: st => control?.webContents.send('obsws:status', st) });
const obsCfg = w => ({ host: w.host || '127.0.0.1', port: +w.port || 4455, password: w.password || '', scene: w.scene || '', name: w.name || 'ICERC Zócalo', url: `http://127.0.0.1:${PORT}/obs` });
ipcMain.handle('obsws:start', (_e, w) => { obsWs.start(obsCfg(w)); return obsWs.status(); });
ipcMain.handle('obsws:stop', () => { obsWs.stop(); return obsWs.status(); });
ipcMain.handle('obsws:status', () => obsWs.status());
ipcMain.handle('obsws:scenes', async () => { try { return await obsWs.scenes(); } catch { return []; } });
ipcMain.handle('obsws:diagnose', async () => { try { await obsWs.diagnose(); return true; } catch { return false; } });
ipcMain.handle('obsws:refresh', async () => { try { await obsWs.refresh(); return true; } catch { return false; } });
app.on('before-quit', () => obsWs.stop());

// ---------- Asistente IA ----------
const ai = require('./ai');
ipcMain.handle('ai:chat', async (_e, req) => { try { return { ok: true, ...(await ai.chat(net, req)) }; } catch (e) { return { ok: false, error: e.message }; } });
ipcMain.handle('ai:models', (_e, req) => ai.models(net, req));

ipcMain.handle('remote:info', async () => {
  const ips = lanIPs();
  const base = `http://${ips[0]}:${PORT}`;
  return {
    ips, port: PORT, base,
    qrRemote: await QRCode.toDataURL(base + '/'), qrPreacher: await QRCode.toDataURL(base + '/predicador'),
    obs: `http://localhost:${PORT}/obs`
  };
});
ipcMain.handle('file:read', (_e, p) => new Uint8Array(fs.readFileSync(p)));
ipcMain.handle('data:folder', () => DATA);

// ---------- Compartir, importar y respaldos ----------
const share = require('./share')({ DATA, MEDIA, FONTS, BIBLES, version: (global.ICERC_SHELL?.codeVersion || app.getVersion()) });
const BACKUPS = path.join(app.getPath('documents'), 'ICERC Presenter', 'Respaldos');
const flushAll = async () => { for (const w of [control, outputs.studio]) { try { await w?.webContents.executeJavaScript('window.__flushSaves && window.__flushSaves()'); } catch {} } };
ipcMain.handle('data:export', async (_e, opts) => {
  await flushAll();
  const d = new Date(), z = n => String(n).padStart(2, '0');
  const r = await dialog.showSaveDialog(control, { title: 'Exportar / compartir', defaultPath: path.join(app.getPath('documents'), `${opts.name || 'ICERC Presenter'} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.icerc`), filters: [{ name: 'Paquete de ICERC Presenter', extensions: ['icerc'] }] });
  if (r.canceled || !r.filePath) return null;
  const summary = share.exportTo(r.filePath, opts);
  shell.showItemInFolder(r.filePath);
  return { file: r.filePath, summary };
});
async function importFile(file) {
  const res = share.importFrom(file);
  control?.webContents.reload();
  if (outputs.studio) outputs.studio.webContents.reload();
  return res;
}
ipcMain.handle('data:import', async (_e, file) => {
  if (!file) {
    const r = await dialog.showOpenDialog(control, { title: 'Importar', properties: ['openFile'], filters: [{ name: 'Paquete de ICERC Presenter', extensions: ['icerc', 'zip'] }] });
    if (r.canceled) return null; file = r.filePaths[0];
  }
  try { await flushAll(); share.autoBackup(BACKUPS, true); } catch {}
  return importFile(file);
});
ipcMain.handle('data:backupNow', async () => { await flushAll(); return share.autoBackup(BACKUPS, true); });
ipcMain.handle('data:backupInfo', () => ({ dir: BACKUPS, last: share.lastBackup(BACKUPS) }));
ipcMain.handle('data:openBackups', () => { fs.mkdirSync(BACKUPS, { recursive: true }); return shell.openPath(BACKUPS); });
// Abrir un .icerc con doble clic (o arrastrándolo sobre el programa)
function fileArg(argv) { return (argv || []).find(a => /\.icerc$/i.test(a) && fs.existsSync(a)); }
async function askImport(file) {
  if (!file || !control) return;
  const r = await dialog.showMessageBox(control, { type: 'question', buttons: ['Cancelar', 'Importar'], defaultId: 1, message: 'Importar ' + path.basename(file) + '?', detail: 'Se suman las canciones, cultos, temas, fondos, Biblias y escenas que trae el archivo. No se borra nada de lo que ya tenés (antes se hace un respaldo).' });
  if (r.response === 1) { try { share.autoBackup(BACKUPS, true); } catch {} importFile(file); }
}
app.on('open-file', (e, file) => { e.preventDefault(); if (control) askImport(file); else app.once('browser-window-created', () => setTimeout(() => askImport(file), 3000)); });
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => { if (control) { if (control.isMinimized()) control.restore(); control.focus(); askImport(fileArg(argv)); } });
ipcMain.handle('open:external', (_e, url) => shell.openExternal(url));
ipcMain.handle('open:folder', () => shell.openPath(DATA));

// ---------- Transmisión / grabación con ffmpeg ----------
let ffmpeg = null, ffLog = [], recFile = null;
function ffmpegPath() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const packed = path.join(process.resourcesPath || '', 'bin', exe);
  if (app.isPackaged && fs.existsSync(packed)) return packed;
  const local = path.join(__dirname, '..', 'bin', `${process.platform}-${process.arch}`, exe);
  return fs.existsSync(local) ? local : 'ffmpeg';
}
const REC_DIR = path.join(app.getPath('videos'), 'ICERC Presenter');
function stopFfmpeg() { if (!ffmpeg) return; try { ffmpeg.stdin.end(); } catch {} const p = ffmpeg; setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, 8000); }
ipcMain.handle('stream:start', (_e, o) => {
  if (ffmpeg) return { ok: false, error: 'Ya hay una transmisión en curso.' };
  const outs = [];
  for (const u of o.urls || []) outs.push(`[f=flv:onfail=ignore]${u}`);
  recFile = null;
  if (o.record) {
    fs.mkdirSync(REC_DIR, { recursive: true });
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const mkv = o.recFormat === 'mkv';
    recFile = path.join(REC_DIR, `Culto ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${mkv ? 'mkv' : 'mp4'}`);
    outs.push(`[f=${mkv ? 'matroska' : 'mp4:movflags=+frag_keyframe+empty_moov+default_base_moof'}]${recFile.replace(/\\/g, '/').replace(/:/g, '\\:')}`);
  }
  if (!outs.length) return { ok: false, error: 'No hay destino ni grabación.' };
  const size = { '1080': '1920x1080', '720': '1280x720', '480': '854x480' }[o.res] || '1920x1080';
  const br = +o.bitrate || 4500, fps = +o.fps || 30, gop = Math.round(fps * (+o.keyint || 2));
  const enc = o.encoder || 'libx264';
  const vEnc = {
    libx264: ['-c:v', 'libx264', '-preset', o.preset || 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p'],
    h264_nvenc: ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'll', '-pix_fmt', 'yuv420p'],
    h264_qsv: ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-pix_fmt', 'nv12'],
    h264_amf: ['-c:v', 'h264_amf', '-usage', 'lowlatency', '-pix_fmt', 'yuv420p'],
    h264_videotoolbox: ['-c:v', 'h264_videotoolbox', '-realtime', '1', '-pix_fmt', 'yuv420p']
  }[enc] || ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p'];
  const args = ['-hide_banner', '-loglevel', 'info', '-fflags', '+genpts', '-thread_queue_size', '1024', '-i', 'pipe:0',
    '-map', '0:v', '-map', '0:a', '-s', size, '-r', String(fps), ...vEnc,
    '-b:v', br + 'k', '-maxrate', br + 'k', '-bufsize', br * 2 + 'k', '-g', String(gop), '-keyint_min', String(gop), '-sc_threshold', '0',
    '-c:a', 'aac', '-b:a', (+o.abr || 160) + 'k', '-ar', String(+o.ar || 48000), '-ac', '2', '-flags', '+global_header', '-f', 'tee', outs.join('|')];
  try { ffmpeg = spawn(ffmpegPath(), args, { stdio: ['pipe', 'ignore', 'pipe'] }); }
  catch (e) { return { ok: false, error: 'No se pudo iniciar ffmpeg: ' + e.message }; }
  ffLog = [];
  const studio = () => outputs.studio?.webContents;
  ffmpeg.stderr.on('data', d => {
    const t = d.toString();
    for (const line of t.split(/\r|\n/)) if (line.trim()) { ffLog.push(line); if (ffLog.length > 30) ffLog.shift(); }
    const m = /time=(\S+).*bitrate=\s*(\S+).*speed=\s*(\S+)/.exec(t), f = /fps=\s*([\d.]+)/.exec(t);
    if (m) studio()?.send('stream:status', { time: m[1].split('.')[0], bitrate: m[2], speed: m[3], fps: f ? f[1] : '' });
  });
  ffmpeg.stdin.on('error', () => {});
  ffmpeg.on('error', e => { studio()?.send('stream:ended', { code: 1, log: 'ffmpeg: ' + e.message }); ffmpeg = null; });
  ffmpeg.on('exit', code => { studio()?.send('stream:ended', { code, log: ffLog.slice(-8).join('\n'), file: recFile }); ffmpeg = null; });
  return { ok: true, file: recFile };
});
// Codificadores H.264 que trae el ffmpeg incluido (los de placa de video aparecen solo si existen)
let encCache = null;
ipcMain.handle('app:version', () => updater.effective());
ipcMain.handle('app:root', () => pathToFileURL(SHELL.appDir).href);
ipcMain.handle('update:check', () => updater.check(true));
ipcMain.handle('update:info', () => updater.info());
ipcMain.handle('update:restart', () => updater.restart());
ipcMain.handle('update:rollback', () => updater.rollback());
ipcMain.handle('stream:encoders', () => {
  if (encCache) return encCache;
  return new Promise(res => {
    try {
      execFile(ffmpegPath(), ['-hide_banner', '-encoders'], { timeout: 8000 }, (err, out) => {
        const all = String(out || '');
        encCache = ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_videotoolbox'].filter(e => e === 'libx264' || new RegExp('\\s' + e + '\\s').test(all));
        res(encCache);
      });
    } catch { res(['libx264']); }
  });
});
ipcMain.on('stream:chunk', (_e, buf) => { if (ffmpeg?.stdin.writable) ffmpeg.stdin.write(Buffer.from(buf)); });
ipcMain.handle('stream:stop', () => { stopFfmpeg(); return true; });
ipcMain.handle('stream:recdir', () => { fs.mkdirSync(REC_DIR, { recursive: true }); return shell.openPath(REC_DIR); });
ipcMain.on('studio-state', (_e, st) => { lastStudio = st; broadcast({ type: 'studio', state: st }); control?.webContents.send('studio-state', st); });
ipcMain.on('remote:send', (_e, msg) => broadcast(msg));
let progWin = null;
ipcMain.on('program:open', () => {
  if (progWin && !progWin.isDestroyed()) { progWin.show(); progWin.focus(); return; }
  progWin = new BrowserWindow({ width: 960, height: 540, title: 'ICERC Presenter — Programa', backgroundColor: '#000' });
  progWin.removeMenu();
  progWin.loadURL(`http://localhost:${PORT}/programa`);
  progWin.on('closed', () => { progWin = null; });
});
ipcMain.on('win:fullscreen', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setFullScreen(!w.isFullScreen()); });
// Enlaces web como fuente: una ventana invisible que se dibuja fuera de pantalla
const browsers = {};
ipcMain.on('browser:open', (_e, o) => {
  browsers[o.id]?.destroy();
  const w = new BrowserWindow({ show: false, width: o.w || 1280, height: o.h || 720, webPreferences: { offscreen: true } });
  w.webContents.setFrameRate(Math.min(30, o.fps || 15));
  w.webContents.setAudioMuted(true);
  w.webContents.on('paint', (_ev, _dirty, img) => { const st = outputs.studio; if (st && !st.isDestroyed()) st.webContents.send('browser:frame', o.id, img.toJPEG(82)); });
  w.loadURL(o.url).catch(() => {});
  browsers[o.id] = w;
});
ipcMain.on('browser:close', (_e, id) => { browsers[id]?.destroy(); delete browsers[id]; });

// ---------- Servidor local: celular, predicador, OBS ----------
const PORT = 8090;
let wss;
function lanIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  return out.length ? out : ['localhost'];
}
let rcCache = { t: 0, v: {} };
function remoteCfg() {
  if (Date.now() - rcCache.t < 1500) return rcCache.v;
  try { rcCache = { t: Date.now(), v: JSON.parse(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8')).remote || {} }; } catch { rcCache = { t: Date.now(), v: {} }; }
  return rcCache.v;
}
function broadcast(msg) { if (!wss) return; const s = JSON.stringify(msg); for (const c of wss.clients) if (c.readyState === 1) c.send(s); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' };
function sendFile(res, file, req) {
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const size = fs.statSync(file).size;
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range) {
    const start = range[1] ? +range[1] : 0, end = range[2] ? +range[2] : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Access-Control-Allow-Origin': '*' });
  fs.createReadStream(file).pipe(res);
}
function startServer() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const p = decodeURIComponent(u.pathname);
    if (req.method === 'POST' && p === '/upload') {
      const name = (u.searchParams.get('name') || 'archivo').replace(/[^\w.\- ]/g, '_');
      const tmp = path.join(os.tmpdir(), 'icerc_' + Date.now() + '_' + name);
      const ws = fs.createWriteStream(tmp);
      req.pipe(ws);
      ws.on('finish', async () => {
        try {
          const f = await storeFile(tmp, name); fs.rmSync(tmp, { force: true });
          if (f.error) { res.writeHead(415); res.end(f.error); return; }
          control?.webContents.send('upload', { ...f, from: u.searchParams.get('from') || 'remoto', show: u.searchParams.get('show') === '1' });
          res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true }));
        } catch (e) { res.writeHead(500); res.end(String(e)); }
      });
      return;
    }
    if (p === '/' ) return sendFile(res, path.join(__dirname, 'remote.html'), req);
    if (p === '/predicador') return sendFile(res, path.join(__dirname, 'predicador.html'), req);
    if (p === '/obs') return sendFile(res, path.join(__dirname, 'obs.html'), req);
    if (p === '/programa') return sendFile(res, path.join(__dirname, 'programa.html'), req);
    if (p === '/render.js' || p === '/output.css') return sendFile(res, path.join(__dirname, p.slice(1)), req);
    if (p.startsWith('/media/')) return sendFile(res, path.join(MEDIA, path.basename(p)), req);
    if (p.startsWith('/fonts/')) return sendFile(res, path.join(FONTS, path.basename(p)), req);
    res.writeHead(404); res.end();
  });
  wss = new WebSocketServer({ server });
  wss.on('connection', ws => {
    ws.send(JSON.stringify({ type: 'state', out: lastOut, meta: lastMeta }));
    ws.on('message', m => {
      try {
        const c = JSON.parse(m);
        // PIN y permisos del control remoto (Configuración → Control celular)
        const rc = remoteCfg();
        if (rc.pin && String(c.pin || '') !== String(rc.pin) && !String(c.cmd).startsWith('rtc')) { ws.send(JSON.stringify({ type: 'pin', bad: !!c.pin })); return; }
        if (c.cmd === 'hello') { ws.send(JSON.stringify({ type: 'ok' })); return; }
        if (c.target === 'studio') return;
        else control?.webContents.send('remote', c);
      } catch {}
    });
  });
  server.on('error', e => console.error('Servidor:', e.message));
  server.listen(PORT, '0.0.0.0');
}

app.whenReady().then(() => {
  if (process.platform === 'darwin') { const { systemPreferences } = require('electron'); systemPreferences.askForMediaAccess('camera').catch(() => {}); systemPreferences.askForMediaAccess('microphone').catch(() => {}); }
  // Permitir listar las fuentes instaladas y capturar ventanas/pantallas
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(['local-fonts', 'media', 'display-capture', 'fullscreen'].includes(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => ['local-fonts', 'media', 'display-capture', 'fullscreen'].includes(perm));
  createControl();
  updater.start();
  startServer();
  // OBS automático: si está activado, se conecta solo y deja la fuente del zócalo lista
  setTimeout(() => { const w = (readJSON('settings.json', {}).obs || {}).ws; if (w && w.on) obsWs.start(obsCfg(w)); }, 2500);
  // respaldo diario y archivo .icerc abierto con doble clic
  setTimeout(() => { try { share.autoBackup(BACKUPS); } catch (e) { console.error('respaldo', e); } }, 20000);
  setInterval(() => { try { share.autoBackup(BACKUPS); } catch {} }, 3 * 3600 * 1000);
  const f = fileArg(process.argv); if (f) setTimeout(() => askImport(f), 3500);
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => stopFfmpeg());
