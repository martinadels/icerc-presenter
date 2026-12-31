// ICERC Presenter — ventana de control
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const { esc, parseSong } = CP;
const BM = window.BIBLE_META;

// ---------- Datos ----------
const db = { backgrounds: [], songs: [], media: [], announcements: [], setlists: [], themes: [], presentations: [], settings: {} };
const DEFAULTS = {
  general: { autoOpen: true, autoOpenStage: true, titleSlide: false, liveOnDblClick: true, endAction: 'next', startWith: 'none', confirmDelete: true, escAction: 'desktop', uiTheme: 'system' },
  screens: { main: null, stage: null },
  main: { logoUrl: '', defaultTheme: '', bibleTheme: '', preacherTheme: '', layoutSong: 'full', layoutBible: 'full', layoutText: 'full', trans: '300', transType: 'fade' },
  stage: { ...CP.STAGE_DEFAULT },
  obs: { ...CP.LOWER_DEFAULT },
  fonts: [],
  bibleVersions: ['', '', ''], bibleOn: [true, false, false],
  bible: { perSlide: 1, verseNums: true, showRef: true, showVersion: true },
  remote: { pin: '', allowStream: true },
  updates: { repo: '', auto: true },
  keys: { next: 'ArrowRight', prev: 'ArrowLeft', logo: 'F8', hide: 'F9', black: 'F10', clear: 'Escape' },
  lastSet: null
};
const SAMPLE_THEMES = [
  { name: 'Tema 1 · Negro', bg: { kind: 'color', color: '#000000' } },
  { name: 'Tema 2 · Azul', bg: { kind: 'color', color: '#0d2a52' }, upper: true },
  { name: 'Tema 3 · Franja inferior', bg: { kind: 'color', color: '#000000' }, valign: 'bottom', size: 7, box: { on: true, color: '#000000', opacity: 55 } },
  { name: 'Tema 4 · Claro', bg: { kind: 'color', color: '#ececec' }, color: '#111111', shadow: { on: false }, upper: true, size: 8 }
];

let tab = 'songs';
let selected = null, selFromSet = -1;
let liveItem = null, liveIdx = -1, liveFromSet = -1, liveSlides = [], liveStart = Date.now();
let curSet = null;
let obsTestUntil = 0; // prueba del zócalo en OBS (Configuración → OBS)
let bibles = [];
const bibleCache = {};
const bnav = { book: 0, chapter: 0, verse: -1 };
const live = { bgOverride: null, content: { kind: 'none' }, black: false, logo: false, hideText: false, stageMsg: '', timer: { running: false, end: 0, remaining: null } };
let outStatusCache = { main: false, stage: false, monitor: false };
let localFonts = null;

const saveTimers = {};
function save(name) { clearTimeout(saveTimers[name]); saveTimers[name] = setTimeout(() => { delete saveTimers[name]; window.api.dbSet(name, db[name]); }, 250); }
window.__flushSaves = async () => { const names = Object.keys(saveTimers); for (const n of names) { clearTimeout(saveTimers[n]); delete saveTimers[n]; await window.api.dbSet(n, db[n]); } return true; };
window.addEventListener('beforeunload', () => { for (const n of Object.keys(saveTimers)) { clearTimeout(saveTimers[n]); window.api.dbSet(n, db[n]); } });
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2200); }
const S = () => db.settings;

// ---------- Ítems ----------
const findSong = id => db.songs.find(s => s.id === id);
const findMedia = id => db.media.find(m => m.id === id);
const findAnn = id => db.announcements.find(a => a.id === id);
const findPres = id => db.presentations.find(p => p.id === id);
const findTheme = id => db.themes.find(t => t.id === id);
const ICONS = { songlist: '📋', song: '🎵', media: '🖼', announcement: '📢', countdown: '⏱', bible: '📖', pres: '📑', text: '✍️', capture: '📡', section: '' };

async function loadBible(id) { if (!id) return null; if (!bibleCache[id]) bibleCache[id] = await window.api.getBible(id).catch(() => null); return bibleCache[id]; }

function itemTitle(it) {
  switch (it.type) {
    case 'song': return findSong(it.id)?.title || '(canción borrada)';
    case 'songlist': return it.title || 'Lista de canciones';
    case 'media': return findMedia(it.id)?.name || '(medio borrado)';
    case 'pres': return findPres(it.id)?.name || '(presentación borrada)';
    case 'announcement': return findAnn(it.id)?.title || '(anuncio borrado)';
    case 'countdown': return it.title || (it.until ? `Cuenta regresiva hasta ${it.until}` : `Cuenta regresiva ${it.minutes} min`);
    case 'bible': return `${it.bookName} ${it.chapter + 1}${it.from != null ? ':' + (it.from + 1) + (it.to != null && it.to !== it.from ? '-' + (it.to + 1) : '') : ''}`;
    case 'text': return it.title || 'Texto en vivo';
    case 'capture': return it.name || 'Pantalla compartida';
    case 'section': return it.title || 'Sección';
  }
  return '';
}

function themeFor(it) {
  const m = (db.settings && db.settings.main) || DEFAULTS.main;
  let id = m.defaultTheme;
  if (it?.type === 'song') { const so = findSong(it.id); if (so?.ownOn && so.themeId) id = so.themeId; }
  if (it?.type === 'songlist') id = m.defaultTheme;
  if (it?.type === 'bible') id = m.bibleTheme || id;
  if (it?.type === 'text') id = m.preacherTheme || id;
  if (it?.type === 'announcement') id = findAnn(it.id)?.themeId || id;
  if (it?.type === 'countdown') id = it.themeId || m.countdownTheme || id;
  return findTheme(id) || db.themes[0] || CP.DEFAULT_THEME;
}
function itemBg(it) {
  if (it?.type === 'song') { const so = findSong(it.id); return so?.ownOn && so.bg ? so.bg : null; }
  if (it?.type === 'announcement') { const a = findAnn(it.id); return a?.image && a.imgMode === 'bg' ? { kind: a.image.kind, url: a.image.url } : null; }
  return null;
}
const fitOf = m => ({ fit: m.fit || 'contain', zoom: m.zoom ?? 100, px: m.px ?? 50, py: m.py ?? 50 });
// Una canción con fondo propio fijo gana sobre el “Fondo en vivo”; si no, manda el fondo en vivo
const ownBgFixed = it => (it?.type === 'song' && !!findSong(it.id)?.ownOn && !!findSong(it.id)?.bg) || (it?.type === 'announcement' && !!itemBg(it));

function splitLines(slides) {
  const out = [];
  for (const s of slides) {
    if (s.isTitle || !s.rows) { out.push(s); continue; }
    let buf = [], first = true;
    for (const r of s.rows) {
      buf.push(r);
      const t = r.map(x => x.t).join('').replace(/\s+/g, ' ').trim();
      if (t) { out.push({ ...s, label: first ? s.label : '', rows: buf, text: t, hasChords: buf.some(q => q.some(x => x.c)) }); buf = []; first = false; }
    }
    if (buf.length && out.length) out[out.length - 1].rows.push(...buf);
  }
  return out;
}
async function slidesOf(it) {
  if (!it || it.type === 'section') return [];
  if (it.type === 'song') {
    const s = findSong(it.id); if (!s) return [];
    const ts = s.titleSlide ?? S().general.titleSlide;
    const sl = parseSong(s.text, { title: ts ? s.title : '' });
    // letra desplazable “por línea”: cada renglón es una diapositiva (se avanza línea por línea)
    const fl = CP.fullTheme(themeFor(it)).flow;
    return fl.on && fl.unit === 'line' ? splitLines(sl) : sl;
  }
  if (it.type === 'songlist') {
    const titles = (it.songIds || []).map(id => findSong(id)?.title).filter(Boolean);
    return [{ label: it.title || 'Lista de canciones', list: { title: it.title || 'Canciones de hoy', items: titles, numbered: it.numbered !== false }, text: (it.title || 'Canciones de hoy') + '\n' + titles.join('\n') }];
  }
  if (it.type === 'announcement') {
    const a = findAnn(it.id); if (!a) return [];
    // anuncio de imagen: la imagen ES el anuncio (el texto se usa solo en la transmisión)
    if (a.image && a.imgMode !== 'bg') return [{ label: a.title, media: { ...a.image, fit: a.fit || 'contain', zoom: a.zoom, px: a.px, py: a.py }, text: [a.title, a.body].filter(Boolean).join('\n') }];
    return (a.body || a.title).split(/\n\s*\n/).filter(p => p.trim()).map(p => ({ label: a.title, text: p.trim() }));
  }
  if (it.type === 'media') { const m = findMedia(it.id); return m ? [{ label: m.kind === 'video' ? 'Video' : 'Imagen', media: m, text: m.name }] : []; }
  if (it.type === 'pres') { const p = findPres(it.id); return p ? p.pages.map((u, i) => ({ label: 'Página ' + (i + 1), media: { kind: 'image', url: u, name: p.name }, text: '' })) : []; }
  if (it.type === 'countdown') return [{ label: 'Contador', countdown: it, text: itemTitle(it) }];
  if (it.type === 'text') return [{ label: it.title || 'Texto', text: it.text || '' }];
  if (it.type === 'capture') return [{ label: 'Pantalla', capture: it, text: it.name }];
  if (it.type === 'bible') {
    const versions = S().bibleVersions.map((id, i) => S().bibleOn[i] ? id : '').filter(Boolean);
    const ids = it.bibleIds || (versions.length ? versions : [it.bibleId]);
    const bs = (await Promise.all(ids.map(loadBible))).filter(Boolean);
    if (!bs.length) return [];
    const bookOf = b => b.books.find(x => (x.num || 0) === it.bookNum) || b.books[it.book];
    const ch0 = bookOf(bs[0])?.chapters[it.chapter] || [];
    const from = it.from ?? 0, to = it.to ?? ch0.length - 1;
    const out = [];
    // versículos por diapositiva (Configuración → Biblia)
    const per = Math.max(1, Math.min(6, +S().bible.perSlide || 1)), num = S().bible.verseNums && per > 1;
    const vname = bs.map(b => b.short || b.name).join(' / ');
    for (let v = from; v <= to && v < ch0.length; v += per) {
      const last = Math.min(v + per - 1, to, ch0.length - 1);
      const ref = `${it.bookName} ${it.chapter + 1}:${v + 1}${last > v ? '-' + (last + 1) : ''}`;
      const texts = bs.map(b => { const c = bookOf(b)?.chapters[it.chapter] || []; const vs = []; for (let k = v; k <= last; k++) if (c[k]) vs.push((num ? (k + 1) + ' ' : '') + c[k]); return vs.join(' '); }).filter(Boolean);
      // con 2 o más versiones, cada una va en su bloque con su nombre (la cita queda sin los nombres)
      const versions = bs.length > 1 ? bs.map((b, i) => { const c = bookOf(b)?.chapters[it.chapter] || []; const vs = []; for (let k = v; k <= last; k++) if (c[k]) vs.push((num ? (k + 1) + ' ' : '') + c[k]); return { name: b.short || b.name, text: vs.join(' ') }; }).filter(x => x.text) : null;
      out.push({ label: ref, text: texts.join('\n\n'), versions: versions && versions.length > 1 ? versions : null, ref: S().bible.showVersion === false || (versions && versions.length > 1) ? ref : ref + ' · ' + vname, verse: v });
    }
    return out;
  }
  return [];
}

function sectionColor(label) {
  const l = (label || '').toLowerCase();
  if (/t[ií]tulo/.test(l)) return '#444b57';
  if (/pre/.test(l)) return '#d9822b';
  if (/coro|chorus|estribillo/.test(l)) return '#c0392b';
  if (/puente|bridge/.test(l)) return '#8e44ad';
  if (/verso|verse|estrofa/.test(l)) return '#2471a3';
  if (/intro|final|outro|tag|interludio/.test(l)) return '#5d6d7e';
  if (/:\d/.test(l)) return '#1e8449';
  if (/p[aá]gina/.test(l)) return '#7d5a1f';
  return '#117a65';
}

// ---------- Salida ----------
function computeEnd(cd) {
  if (cd.until) { const [h, m] = cd.until.split(':').map(Number); const d = new Date(); d.setHours(h, m || 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); return d.getTime(); }
  return Date.now() + (cd.minutes || 5) * 60000;
}
const sameItem = (a, b) => a && b && JSON.stringify(a) === JSON.stringify(b);

async function goLive(it, idx, fromSet = -1) {
  const slides = await slidesOf(it);
  if (!slides.length) return;
  idx = Math.max(0, Math.min(idx, slides.length - 1));
  if (!sameItem(it, liveItem)) liveStart = Date.now();
  const s = slides[idx];
  // Al mandar algo al aire, las teclas pasan a controlar las diapositivas
  if (!modalOpen() && /INPUT|SELECT|BUTTON/.test(document.activeElement?.tagName)) document.activeElement.blur();
  liveItem = it; liveIdx = idx; liveFromSet = fromSet; liveSlides = slides;
  if (s.media) live.content = { kind: 'media', mediaKind: s.media.kind, url: s.media.url, name: s.media.name, label: s.label, loop: s.media.loop !== false, ...fitOf(s.media) };
  else if (s.capture) live.content = { kind: 'capture', sourceId: s.capture.sourceId, name: s.capture.name, label: 'Pantalla compartida' };
  else if (s.countdown) live.content = { kind: 'countdown', end: computeEnd(s.countdown), title: s.countdown.title || '', label: 'Cuenta regresiva' };
  else if (s.list) live.content = { kind: 'list', title: s.list.title, items: s.list.items, numbered: s.list.numbered, text: s.text, label: s.label };
  else {
    live.content = { kind: 'text', text: s.text, rows: s.rows, ref: s.ref, label: s.label, isTitle: !!s.isTitle, versions: s.versions || null };
    // para la letra desplazable: todas las líneas del ítem y cuál es la actual
    if (CP.fullTheme(themeFor(it)).flow.on && !s.isTitle && !s.versions) {
      const fl = slides.filter(x => !x.isTitle && !x.media && !x.list && !x.countdown && !x.capture && x.text);
      live.content.flow = { items: fl.map(x => x.text), idx: fl.indexOf(s) };
    }
  }
  live.black = false; live.logo = false; live.hideText = false;
  await autoOpen();
  await push();
  if (fromSet >= 0 && !sameItem(selected, it)) { selected = it; selFromSet = fromSet; await renderCenter(); renderSetlist(); }
  highlight(); renderBar();
  if (tab === 'bible' && it.type === 'bible') markBibleLive();
}

async function autoOpen() {
  const g = S().general;
  if (!g.autoOpen) return;
  if (!outStatusCache.main) outStatus(await window.api.openOutput('main', S().screens.main));
  // el retorno se abre solo únicamente si hay una 3.ª pantalla (compu + proyector + retorno) y está asignada a otra pantalla que el proyector
  if (g.autoOpenStage && !outStatusCache.stage && S().screens.stage) {
    const ds = await window.api.displays().catch(() => []);
    const st = String(S().screens.stage), mn = String(S().screens.main || '');
    const stageOk = ds.length >= 3 && ds.some(d => String(d.id) === st && !d.primary) && st !== mn;
    if (stageOk) outStatus(await window.api.openOutput('stage', S().screens.stage));
  }
  window.api.focusControl();
}

// índice del próximo elemento del culto que no sea un título de sección
function setStep(set, from, dir) { if (!set) return -1; for (let i = from + dir; i >= 0 && i < set.items.length; i += dir) if (set.items[i].type !== 'section') return i; return -1; }
async function nextInfo() {
  if (!liveItem) return null;
  if (liveIdx + 1 < liveSlides.length) return liveSlides[liveIdx + 1];
  const set = getSet();
  const ni = liveFromSet >= 0 ? setStep(set, liveFromSet, 1) : -1;
  if (ni >= 0) {
    const ns = await slidesOf(set.items[ni]);
    if (ns[0]) return { ...ns[0], label: '▶ ' + itemTitle(set.items[ni]) };
  }
  return null;
}

function buildOut(n) {
  const theme = themeFor(liveItem);
  const t = liveItem?.type || 'none';
  const lay = t === 'bible' ? S().main.layoutBible : t === 'song' ? S().main.layoutSong : t === 'text' ? S().main.layoutText : 'full';
  const mc = live.content?.kind === 'text' && live.content.ref && S().bible.showRef === false ? { ...live.content, ref: '' } : live.content;
  const main = { theme, bgOverride: ownBgFixed(liveItem) ? itemBg(liveItem) : (live.bgOverride || itemBg(liveItem)), content: mc, black: live.black, logo: live.logo, logoUrl: S().main.logoUrl, hideText: live.hideText, trans: +(S().main.trans ?? 300), transType: S().main.transType || 'fade', ann: t === 'announcement' ? annInfo(liveItem) : null, itemType: t, title: liveItem ? itemTitle(liveItem) : '', layout: lay || 'full' };
  const stage = { content: live.content, black: live.black, logo: live.logo, next: n ? { label: n.label, text: n.text || '' } : null, timer: live.timer, stageMsg: live.stageMsg };
  return { main, stage, stageCfg: S().stage, lowerCfg: S().obs, fonts: S().fonts, obsTest: obsTestUntil > Date.now() ? { text: 'Prueba de ICERC Presenter\nSi ves esto, OBS está conectado', theme: main.theme, bg: main.bgOverride } : null };
}
let lastOut = null;
async function push() {
  if (!db.settings || !db.settings.main) return;
  if (desktopShown && (live.content?.kind !== 'none' || live.logo || live.black)) { desktopShown = false; window.api.showOutput?.('main'); }
  const n = await nextInfo();
  const out = buildOut(n);
  lastOut = out;
  const set = getSet();
  const meta = {
    title: liveItem ? itemTitle(liveItem) : '', index: liveIdx, hasTitle: !!liveSlides[0]?.isTitle,
    slides: liveSlides.map(s => ({ label: s.label, text: (s.text || '').slice(0, 160), img: s.media?.kind === 'image' ? mediaHttp(s.media.url) : '' })),
    setlist: set ? set.items.map(i => ({ title: itemTitle(i), icon: ICONS[i.type], section: i.type === 'section' })) : [], setIndex: liveFromSet,
    black: live.black, logo: live.logo, hideText: live.hideText, liveType: liveItem?.type || '',
    themeId: currentThemeId(), stageMsg: live.stageMsg, timer: live.timer, setId: curSet, live: liveItem ? { type: liveItem.type, id: liveItem.id } : null,
    transType: S().main.transType || 'fade', trans: +(S().main.trans ?? 300)
  };
  window.api.sendLive(out, meta);
  CP.ensureFonts(S().fonts);
  CP.renderMain($('#preview'), out.main, { muted: true });
  if ($('#showStagePv').checked) CP.renderStage($('#stagePv'), out.stage, out.stageCfg);
  $('#btnBlack').classList.toggle('on', live.black);
  $('#btnHide').classList.toggle('on', live.hideText);
  $('#btnLogo').classList.toggle('on', live.logo);
  const bo = live.bgOverride;
  $('#bgName').textContent = (out.main.theme && out.main.theme.name) || '—';
  if ($('#themeName')) $('#themeName').textContent = ((out.main.theme && out.main.theme.name) || '—').replace(/^Tema \d+ · /, '');
  $$('#themeStrip .ts-it').forEach((d, i) => { const t = db.themes[i]; if (t) d.classList.toggle('sel', t.id === currentThemeId()); });
  void bo;
}
const mediaHttp = u => u ? '/media/' + encodeURIComponent(decodeURIComponent(u.split('/').pop())) : '';

async function next() {
  if (!liveItem) { if (selected) return goLive(selected, 0, selFromSet); return; }
  if (liveIdx + 1 < liveSlides.length) return goLive(liveItem, liveIdx + 1, liveFromSet);
  const set = getSet();
  const ni = liveFromSet >= 0 ? setStep(set, liveFromSet, 1) : -1;
  if (S().general.endAction !== 'stay' && ni >= 0) return goLive(set.items[ni], 0, ni);
}
async function prev() {
  if (!liveItem) return;
  if (liveIdx > 0) return goLive(liveItem, liveIdx - 1, liveFromSet);
  const set = getSet();
  const pi = liveFromSet > 0 ? setStep(set, liveFromSet, -1) : -1;
  if (pi >= 0) { const it = set.items[pi]; return goLive(it, (await slidesOf(it)).length - 1, pi); }
}
function toggle(key) { live[key] = !live[key]; push(); }
// Esc: saca todo y, si así está configurado, oculta el proyector para que se vea la pantalla de la compu
let desktopShown = false;
async function escAction() {
  exitPresentation();
  if (S().general.escAction === 'clear') return;
  if (outStatusCache.main && await window.api.hideOutput?.('main')) { desktopShown = true; toast('Proyector: se ve la pantalla de la compu (se vuelve a mostrar al pasar algo)'); }
}
function exitPresentation() { live.content = { kind: 'none' }; live.black = false; live.logo = false; live.hideText = false; liveItem = null; liveIdx = -1; liveSlides = []; push(); highlight(); renderBar(); if (tab === 'bible') markBibleLive(); }

// ---------- Barra en vivo (estilo Holyrics) ----------
const slideNum = (slides, i) => slides[0]?.isTitle ? i : i + 1;
function renderBar() {
  const box = $('#barCells');
  box.innerHTML = '';
  $('#barTitle').textContent = liveItem ? ICONS[liveItem.type] + ' ' + itemTitle(liveItem) : 'Nada al aire';
  liveSlides.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'cell' + (i === liveIdx ? ' live' : ''); d.style.setProperty('--sc', sectionColor(s.label));
    const chords = s.chordLine ? s.chordLine : '';
    const txt = s.media ? (s.media.kind === 'video' ? '🎬 ' : '🖼 ') + (s.media.name || '') : s.text;
    d.innerHTML = (s.label && !s.isTitle ? `<span class="lb">${esc(s.label)}</span>` : '') + (chords ? `<div class="cc">${esc(chords)}</div>` : '') + `<div class="ct">${esc(txt).replace(/\n/g, '<br>')}</div><div class="cn">${slideNum(liveSlides, i)}</div>`;
    d.onclick = () => goLive(liveItem, i, liveFromSet);
    d.oncontextmenu = e => { const it = liveItem; ctxMenu(e, [['▶ Al aire esta diapositiva', () => goLive(it, i, liveFromSet)], ...(editItemFor(it, liveFromSet) ? [editItemFor(it, liveFromSet)] : []), '-', ['✕ Sacar el texto del aire', clearText], ['✕ Sacar el medio', clearMedia], ['⏹ Sacar todo', exitPresentation]]); };
    box.appendChild(d);
  });
  const cur = box.querySelector('.cell.live');
  if (cur) box.scrollTo({ left: cur.offsetLeft - box.clientWidth / 2 + cur.clientWidth / 2, behavior: 'smooth' });
}
setInterval(() => { $('#elapsed').textContent = liveItem ? CP.fmtTime(Date.now() - liveStart) : '00:00'; }, 500);

// ---------- Tema de la app (claro / oscuro / igual al sistema) ----------
const uiMq = window.matchMedia('(prefers-color-scheme: dark)');
function applyUiTheme() {
  const pref = (db.settings && db.settings.general && db.settings.general.uiTheme) || 'system';
  const mode = pref === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : pref;
  document.documentElement.dataset.ui = mode;
  const acc = (db.settings && db.settings.general && db.settings.general.uiAccent) || 'grafito';
  document.documentElement.dataset.accent = acc;
  try { localStorage.setItem('icerc-ui', mode); localStorage.setItem('icerc-acc', acc); } catch { }
  window.api.setUiTheme?.(pref);
}
uiMq.addEventListener('change', () => { if ((S().general.uiTheme || 'system') === 'system') applyUiTheme(); });
// evita el destello oscuro al abrir: usa el último modo conocido hasta cargar la configuración
try { const m = localStorage.getItem('icerc-ui'); if (m) document.documentElement.dataset.ui = m; document.documentElement.dataset.accent = localStorage.getItem('icerc-acc') || 'grafito'; } catch { }
// paletas de la ventana de control (minimalistas)
const UI_ACCENTS = [['grafito', 'Grafito', '#0a0a0a', '#8a8a8a', '#f2f2f2'], ['bosque', 'Bosque', '#051F20', '#235347', '#8EB69B'], ['oceano', 'Océano', '#021024', '#052659', '#7DA0CA'], ['tierra', 'Tierra', '#291C0E', '#6E473B', '#E1D4C2'], ['vino', 'Atardecer', '#1a1f2e', '#B51A2B', '#FFA586']];

// ---------- Centro ----------
// tamaño de las miniaturas: se elige con − / + / barra o Ctrl + rueda, y se recuerda
function slideSize(v) {
  let w = +v || +localStorage.getItem('icerc-slw') || 240; w = Math.max(150, Math.min(560, w));
  try { localStorage.setItem('icerc-slw', w); } catch { }
  $('#slides').style.setProperty('--slw', w + 'px'); const r = $('#slZoomR'); if (r) r.value = w;
  return w;
}
(function initSlideZoom() {
  const z = $('#slZoom'); if (!z) return; slideSize();
  z.querySelectorAll('button').forEach(b => b.onclick = () => slideSize(+$('#slZoomR').value + (b.dataset.z === '+' ? 40 : -40)));
  $('#slZoomR').oninput = e => slideSize(e.target.value);
  $('#slides').addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); slideSize(+$('#slZoomR').value + (e.deltaY < 0 ? 20 : -20)); }, { passive: false });
})();
async function selectItem(it, fromSet = -1) { selected = it; selFromSet = fromSet; await renderCenter(); renderSetlist(); if (tab !== 'bible') renderTab(); }

function miniSlide(s, i, slides, it) {
  const d = document.createElement('div');
  d.className = 'slide'; d.dataset.idx = i;
  d.style.setProperty('--sc', sectionColor(s.label));
  d.innerHTML = `<div class="pv"></div><div class="lab"><span><i></i>${esc(s.label || '—')}</span><span class="n">${slideNum(slides, i)}</span></div>`;
  const pv = d.querySelector('.pv');
  requestAnimationFrame(() => {
    const content = s.list ? { kind: 'list', title: s.list.title, items: s.list.items, numbered: s.list.numbered } : s.media ? { kind: 'media', mediaKind: s.media.kind, url: s.media.url, ...fitOf(s.media) } : s.countdown ? { kind: 'countdown', end: Date.now() + (s.countdown.minutes || 5) * 60000, title: s.countdown.title } : s.capture ? { kind: 'none' } : { kind: 'text', text: s.text, ref: s.ref };
    CP.renderMain(pv, { theme: themeFor(it), bgOverride: itemBg(it), content }, { thumb: true, muted: true });
  });
  return d;
}

async function renderCenter() {
  if (tab === 'bible') return renderBibleCenter();
  const box = $('#slides'), acts = $('#itemActions');
  box.style.display = ''; acts.innerHTML = '';
  if (!selected) {
    $('#itemTitle').textContent = 'ICERC Presenter';
    box.innerHTML = `<div class="empty">Doble clic en una canción, pasaje o medio para mandarlo al aire.<br>Clic en una diapositiva = al aire · <b>← →</b> / <b>Espacio</b> / clicker para avanzar<br><b>F8</b> fondo · <b>F9</b> sin letra · <b>F10</b> negro · <b>Esc</b> salir · <b>números</b> para ir a una diapositiva</div>`;
    return;
  }
  $('#itemTitle').textContent = ICONS[selected.type] + ' ' + itemTitle(selected);
  if (selFromSet < 0) acts.appendChild(btn('＋ Al culto', () => addToSet(selected)));
  acts.appendChild(btn('▶ Al aire', () => goLive(selected, 0, selFromSet), 'primary'));
  if (selected.type === 'song') acts.appendChild(btn('✎ Editar', () => editSong(findSong(selected.id))));
  if (selected.type === 'announcement') acts.appendChild(btn('✎ Editar', () => editAnn(findAnn(selected.id))));
  if (selected.type === 'media' && findMedia(selected.id)) acts.appendChild(btn('⚙ Ajustar a la pantalla', () => editMediaFit(findMedia(selected.id))));
  if (selected.type === 'announcement' && findAnn(selected.id)?.image) acts.appendChild(btn('⚙ Ajustar la imagen', () => editAnnFit(findAnn(selected.id))));
  if (selected.type === 'songlist') acts.appendChild(btn('✎ Editar lista', () => editSongList(selected, selFromSet)));
  const slides = await slidesOf(selected);
  box.innerHTML = '';
  if (!slides.length) { box.innerHTML = '<div class="empty">Sin diapositivas.</div>'; return; }
  const it = selected;
  slides.forEach((s, i) => {
    const d = miniSlide(s, i, slides, it); d.onclick = () => goLive(it, i, selFromSet);
    d.oncontextmenu = e => ctxMenu(e, [['▶ Al aire esta diapositiva', () => goLive(it, i, selFromSet)],
      ...(editItemFor(it, selFromSet) ? [editItemFor(it, selFromSet)] : []),
      ...(selFromSet < 0 ? [['＋ Agregar al culto', () => addToSet(it)]] : []), '-',
      ['✕ Sacar el texto del aire', clearText], ['⏹ Sacar todo', exitPresentation]]);
    box.appendChild(d);
  });
  highlight();
}

// Tira de temas debajo de las diapositivas: elegir un tema cambia todo (letra, Biblia, anuncios, contadores)
function currentThemeId() { return themeFor(liveItem && liveItem.type !== 'media' ? liveItem : { type: tab === 'bible' ? 'bible' : 'song' })?.id || S().main.defaultTheme; }
// vuelve a mandar al aire lo que está, por si el tema cambió la forma de dividir la letra (línea / estrofa)
async function relive() {
  if (!liveItem || !['song', 'bible', 'text', 'announcement'].includes(liveItem.type) || live.content?.kind !== 'text') return push();
  const cur = (live.content.text || '').split('\n')[0].trim();
  const sl = await slidesOf(liveItem);
  let i = sl.findIndex(x => (x.text || '').split('\n').some(l => l.trim() === cur));
  goLive(liveItem, i < 0 ? Math.min(liveIdx, sl.length - 1) : i, liveFromSet);
}
function setGlobalTheme(id) {
  const m = S().main; m.defaultTheme = id; m.bibleTheme = ''; m.preacherTheme = ''; m.countdownTheme = '';
  save('settings'); renderThemeStrip(); renderCenter(); relive();
  toast('Tema “' + (findTheme(id)?.name || '') + '” para todo');
}
// El tema se elige con el botón “🎨 Tema” (arriba de las diapositivas) o con “Cambiar…” en Controles.
// La tira de temas de abajo se sacó para que las diapositivas y la Biblia tengan todo el alto.
function renderThemeStrip() {
  $('#themeStrip').hidden = true;
  const t = findTheme(currentThemeId()) || db.themes[0];
  const nm = t ? t.name.replace(/^Tema \d+ · /, '') : '—';
  if ($('#themeName')) $('#themeName').textContent = nm;
  if ($('#slZoom')) $('#slZoom').hidden = tab === 'bible';
  if ($('#btnTheme')) { $('#btnTheme').hidden = !['songs', 'bible', 'ann', 'cd', 'media'].includes(tab); $('#btnTheme').title = 'Tema en uso: ' + (t ? t.name : '—') + ' · clic para cambiarlo'; }
}
function pickThemeModal() {
  const cur = currentThemeId();
  const sample = (liveSlides[liveIdx] && !liveSlides[liveIdx].media && liveSlides[liveIdx].text) || 'Cuán grande es Él';
  openModal2(`<div class="tp-head"><h3>🎨 Elegir tema</h3><span class="muted">Un clic lo aplica a todo: canciones, Biblia, anuncios y contadores. Clic derecho para editarlo, duplicarlo o borrarlo.</span></div>
    <div class="tp-grid" id="ptGrid"></div>
    <div class="btns"><button id="ptNew">＋ Nuevo tema</button><button id="ptEdit">✎ Editar temas</button><span class="grow"></span><button id="ptNo" class="primary">Cerrar</button></div>`, 'wide');
  for (const t of db.themes) {
    const d = document.createElement('div'); d.className = 'tp-it' + (t.id === cur ? ' sel' : ''); d.title = t.name;
    d.innerHTML = `<div class="pv"></div><div class="nm"><span>${esc(t.name.replace(/^Tema \d+ · /, ''))}</span>${t.id === cur ? '<em>En uso</em>' : ''}</div>`;
    d.onclick = () => { setGlobalTheme(t.id); closeModal2(); };
    d.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); themeMenu(e, t, true); };
    $('#ptGrid').appendChild(d);
    requestAnimationFrame(() => CP.renderMain(d.querySelector('.pv'), { theme: t, content: { kind: 'text', text: sample } }, { thumb: true }));
  }
  $('#ptNo').onclick = closeModal2;
  $('#ptNew').onclick = () => { closeModal2(); document.querySelector('[data-tab=themes]').click(); $('#thNew')?.click(); };
  $('#ptEdit').onclick = () => { closeModal2(); document.querySelector('[data-tab=themes]').click(); };
}

function highlight() {
  const same = sameItem(liveItem, selected);
  $$('#slides .slide').forEach(d => d.classList.toggle('live', same && +d.dataset.idx === liveIdx));
  $('#slides .slide.live')?.scrollIntoView({ block: 'nearest' });
  $$('#setlist .si').forEach(d => d.classList.toggle('live', !!liveItem && +d.dataset.idx === liveFromSet));
}
function btn(label, fn, cls) { const b = document.createElement('button'); b.textContent = label; b.onclick = e => { e.stopPropagation(); fn(); }; if (cls) b.className = cls; return b; }

// ---------- Culto ----------
function getSet() { return db.setlists.find(s => s.id === curSet); }
function renderSetSelect() {
  if (!db.setlists.length) { db.setlists.push({ id: uid(), name: 'Culto ' + new Date().toLocaleDateString('es-AR'), items: [] }); save('setlists'); }
  if (!getSet()) curSet = db.setlists[db.setlists.length - 1].id;
  $('#setSel').innerHTML = db.setlists.map(s => `<option value="${s.id}" ${s.id === curSet ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
}
function renderSetlist() {
  const set = getSet(), box = $('#setlist');
  box.innerHTML = '';
  if (!set?.items.length) { box.innerHTML = '<div class="hint">Arrastrá acá canciones, pasajes, medios o anuncios<br>o usá “＋ Al culto”</div>'; return; }
  set.items.forEach((it, i) => {
    const d = document.createElement('div');
    if (it.type === 'section') {
      d.className = 'si sec'; d.dataset.idx = i; d.draggable = true;
      d.innerHTML = `<span class="t">${esc(itemTitle(it))}</span>`;
      const ren = async () => { const v = await askText('Sección', 'Nombre', it.title || ''); if (v) { it.title = v; save('setlists'); renderSetlist(); } };
      d.appendChild(btn('✕', () => { set.items.splice(i, 1); if (selFromSet > i) selFromSet--; save('setlists'); renderSetlist(); }, 'x'));
      d.ondblclick = ren;
      d.ondragstart = e => e.dataTransfer.setData('text/set-index', String(i));
      d.oncontextmenu = e => ctxMenu(e, [['✎ Renombrar', ren],
        ['▲ Subir', () => { if (i > 0) { set.items.splice(i - 1, 0, set.items.splice(i, 1)[0]); save('setlists'); renderSetlist(); } }],
        ['▼ Bajar', () => { if (i < set.items.length - 1) { set.items.splice(i + 1, 0, set.items.splice(i, 1)[0]); save('setlists'); renderSetlist(); } }],
        '-', ['✕ Quitar la sección', () => { set.items.splice(i, 1); save('setlists'); renderSetlist(); }, 1]]);
      d.ondragover = e => { e.preventDefault(); d.classList.add('drop-before'); };
      d.ondragleave = () => d.classList.remove('drop-before');
      d.ondrop = e => { e.preventDefault(); e.stopPropagation(); d.classList.remove('drop-before'); dropOnSet(e, i); };
      box.appendChild(d); return;
    }
    d.className = 'si' + (selFromSet === i ? ' sel' : ''); d.dataset.idx = i; d.draggable = true;
    d.innerHTML = `<span class="ic">${ICONS[it.type]}</span><span class="t">${esc(itemTitle(it))}</span>`;
    d.appendChild(btn('✕', () => { set.items.splice(i, 1); if (selFromSet === i) selFromSet = -1; save('setlists'); renderSetlist(); }, 'x'));
    d.onclick = () => selectItem(it, i);
    d.ondblclick = () => goLive(it, 0, i);
    d.ondragstart = e => e.dataTransfer.setData('text/set-index', String(i));
    d.oncontextmenu = e => ctxMenu(e, [['▶ Al aire', () => goLive(it, 0, i)], ['👁 Ver diapositivas', () => selectItem(it, i)], '-',
      ['▲ Subir', () => { if (i > 0) { set.items.splice(i - 1, 0, set.items.splice(i, 1)[0]); save('setlists'); renderSetlist(); } }],
      ['▼ Bajar', () => { if (i < set.items.length - 1) { set.items.splice(i + 1, 0, set.items.splice(i, 1)[0]); save('setlists'); renderSetlist(); } }],
      ...(editItemFor(it, i) ? [editItemFor(it, i)] : []),
      ['⧉ Duplicar en el culto', () => { set.items.splice(i + 1, 0, JSON.parse(JSON.stringify(it))); save('setlists'); renderSetlist(); }],
      '-', ['✕ Quitar del culto', () => { set.items.splice(i, 1); if (selFromSet === i) selFromSet = -1; save('setlists'); renderSetlist(); }, 1]]);
    d.ondragover = e => { e.preventDefault(); d.classList.add('drop-before'); };
    d.ondragleave = () => d.classList.remove('drop-before');
    d.ondrop = e => { e.preventDefault(); e.stopPropagation(); d.classList.remove('drop-before'); dropOnSet(e, i); };
    box.appendChild(d);
  });
  highlight();
}
function addToSet(it, at) {
  const set = getSet(); if (!set) return;
  const copy = JSON.parse(JSON.stringify(it));
  if (at == null) set.items.push(copy); else set.items.splice(at, 0, copy);
  save('setlists'); renderSetlist(); toast('Agregado al culto');
}
function dropOnSet(e, at) {
  const set = getSet();
  const from = e.dataTransfer.getData('text/set-index');
  if (from !== '') { const [m] = set.items.splice(+from, 1); set.items.splice(at == null ? set.items.length : at > +from ? at - 1 : at, 0, m); save('setlists'); renderSetlist(); return; }
  const json = e.dataTransfer.getData('text/item');
  if (json) addToSet(JSON.parse(json), at);
}
const draggable = (el, it) => { el.draggable = true; el.ondragstart = e => e.dataTransfer.setData('text/item', JSON.stringify(it)); el.oncontextmenu = e => itemMenu(e, it); };

// ---------- Pestañas ----------
function renderTab() {
  $('#tabBody').style.overflow = '';
  renderThemeStrip();
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  ({ songs: tabSongs, bible: tabBible, media: tabMedia, ann: tabAnn, cd: tabCd, themes: tabThemes })[tab]($('#tabBody'));
}

let songFilter = '';
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function tabSongs(body) {
  const keep = document.activeElement?.id === 'songSearch';
  body.innerHTML = `<div class="toolbar"><input id="songSearch" placeholder="Buscar título o letra…" value="${esc(songFilter)}"><button id="songNew" title="Nueva canción">＋</button></div>
    <div class="toolbar"><button id="songWeb" title="Buscar una canción en internet y pegarla con o sin acordes">🌐 Buscar en internet</button><button id="songImp" title="Importar canciones exportadas de Holyrics (.txt o .json) o ChordPro">⇪ Importar</button><button id="songLists" title="Mostrar en el proyector la lista de canciones del servicio">📋 Lista de canciones</button></div><div class="list" id="songList"></div>`;
  const q = norm(songFilter);
  const list = db.songs.filter(s => !q || norm(s.title + ' ' + s.text + ' ' + (s.artist || '')).includes(q)).sort((a, b) => a.title.localeCompare(b.title, 'es'));
  const box = $('#songList');
  if (!list.length) box.innerHTML = `<div class="muted">${db.songs.length ? 'Sin resultados.' : 'Sin canciones todavía.'}</div>`;
  for (const s of list) {
    const it = { type: 'song', id: s.id };
    const d = document.createElement('div');
    d.className = 'li' + (selected?.type === 'song' && selected.id === s.id && selFromSet < 0 ? ' sel' : '');
    d.innerHTML = `<span class="t">${esc(s.title)}</span><span class="s">${esc(s.key || '')}</span><span class="acts"></span>`;
    d.querySelector('.acts').append(btn('＋', () => addToSet(it)), btn('✎', () => editSong(s)), btn('🗑', () => { if (confirm(`¿Borrar “${s.title}”?`)) { db.songs = db.songs.filter(x => x !== s); save('songs'); renderTab(); } }));
    d.onclick = () => selectItem(it);
    d.ondblclick = () => goLive(it, 0);
    draggable(d, it);
    box.appendChild(d);
  }
  const inp = $('#songSearch');
  inp.oninput = () => { songFilter = inp.value; renderTab(); };
  inp.onkeydown = e => { if (e.key === 'Enter' && list[0]) goLive({ type: 'song', id: list[0].id }, 0); };
  if (keep) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  $('#songNew').onclick = () => editSong(null);
  $('#songLists').onclick = () => editSongList(null);
  $('#songWeb').onclick = openSongWeb;
  $('#songImp').onclick = async () => {
    const res = await window.api.importSongs();
    const files = Array.isArray(res) ? res : (res?.songs || []);
    if (!files.length) { if (res?.warnings?.length) alert('No se pudo importar:\n\n' + res.warnings.join('\n')); return; }
    // con varias canciones, o con un .mufl de Holyrics, se examinan y eligen antes de importar
    const picked = (files.length > 1 || res?.examine) ? await pickSongsToImport(files, res?.warnings || []) : files;
    if (!picked?.length) return;
    let n = 0;
    for (const f of picked) { if (f.id && db.songs.some(x => x.id === f.id)) continue; db.songs.push({ id: f.id || uid(), title: f.title, artist: f.artist || '', key: f.key || '', text: f.text }); n++; }
    save('songs'); renderTab(); toast(n ? `Se importaron ${n} canciones` + (n < picked.length ? ` (${picked.length - n} ya estaban)` : '') : 'Esas canciones ya estaban cargadas');
  };
}


// ---------- Descargar Biblias desde internet ----------
async function openBibleDownload() {
  openModal2(`<h3>🌐 Descargar Biblias</h3>
    <div class="muted" style="line-height:1.5">Versiones de <b>getBible.net</b> que se pueden distribuir libremente (dominio público o con permiso). Se descargan una vez y quedan guardadas: después funcionan sin internet.<br>
    La <b>RVR 1960</b> tiene derechos de autor de las Sociedades Bíblicas y no se puede descargar así; si la tienen en un archivo (Zefania/OSIS XML o JSON), cargala con <b>⇪ Importar archivo</b>.</div>
    <div class="toolbar" style="margin:10px 0"><input id="bdQ" placeholder="🔎 Buscar versión o idioma…"><select id="bdL"><option value="es">Español</option><option value="">Todos los idiomas</option></select></div>
    <div id="bdList" class="bd-list"><div class="muted">Buscando versiones disponibles…</div></div>
    <div class="btns"><button id="bdImp">⇪ Importar archivo…</button><span class="grow"></span><button class="primary" id="bdClose">Listo</button></div>`, 'wide');
  $('#bdClose').onclick = () => { closeModal2(); if (tab === 'bible') { renderTab(); renderBibleCenter(); } };
  $('#bdImp').onclick = async () => { await importBible(); };
  const r = await window.api.bibleCatalog();
  const box = $('#bdList'); if (!box) return;
  if (!r.ok) { box.innerHTML = `<div class="muted">No se pudo conectar con internet (${esc(r.error)}). Revisá la conexión y volvé a intentar.</div>`; return; }
  const have = new Set((await window.api.listBibles()).map(b => b.name));
  const draw = () => {
    const q = norm($('#bdQ').value), lang = $('#bdL').value;
    const list = r.list.filter(x => (!lang || x.lang === lang) && (!q || norm(x.name + ' ' + x.language + ' ' + x.key).includes(q))).sort((a, b) => (a.lang === 'es' ? 0 : 1) - (b.lang === 'es' ? 0 : 1) || a.name.localeCompare(b.name));
    box.innerHTML = list.length ? '' : '<div class="muted">Sin resultados.</div>';
    for (const x of list) {
      const d = document.createElement('div'); d.className = 'bd-item';
      const got = have.has(x.name);
      d.innerHTML = `<div class="bd-i"><b>${esc(x.name)}</b><small>${esc(x.language)} · ${esc(x.license || 'Libre')}</small></div><div class="bd-p" hidden><i></i></div><button ${got ? 'disabled' : 'class="primary"'}>${got ? '✔ Instalada' : '⬇ Descargar'}</button>`;
      const b = d.querySelector('button'), bar = d.querySelector('.bd-p');
      b.onclick = async () => {
        b.disabled = true; b.textContent = 'Descargando…'; bar.hidden = false; d.dataset.key = x.key;
        const res = await window.api.downloadBible(x);
        bar.hidden = true;
        if (res.ok) { b.textContent = '✔ Instalada'; have.add(x.name); const v = S().bibleVersions; if (!v[0]) { v[0] = res.id; save('settings'); } toast('Biblia descargada: ' + res.name); }
        else { b.disabled = false; b.textContent = '⬇ Reintentar'; toast('No se pudo descargar: ' + res.error); }
      };
      box.appendChild(d);
    }
  };
  $('#bdQ').oninput = draw; $('#bdL').onchange = draw; draw();
}
window.api.onBibleProgress?.(p => { const d = document.querySelector(`.bd-item[data-key="${CSS.escape(p.key)}"] .bd-p i`); if (d) d.style.width = (p.total ? Math.round(p.got / p.total * 100) : Math.min(95, Math.round(p.got / 40000))) + '%'; });

// ---------- Buscar canciones en internet y pegarlas (con o sin acordes) ----------
const SONG_SITES = [
  ['google', 'Google (letra y acordes)', q => 'https://www.google.com/search?q=' + encodeURIComponent(q + ' acordes')],
  ['lacuerda', 'LaCuerda.net (acordes)', q => 'https://acordes.lacuerda.net/busca.php?exp=' + encodeURIComponent(q)],
  ['cifra', 'Cifra Club (acordes)', q => 'https://www.cifraclub.com/?q=' + encodeURIComponent(q)],
  ['letras', 'Letras.com (solo letra)', q => 'https://www.letras.com/?q=' + encodeURIComponent(q)]
];
// limpia lo pegado de una página: tablaturas, “Intro:”, publicidad, acordes entre corchetes, etc.
function cleanPastedSong(raw, withChords) {
  let lines = String(raw || '').replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  lines = lines.filter(l => !/^\s*[eBGDAE]?\|?[-\d|hpbr\/\\~x ]{8,}\|?\s*$/.test(l))                 // tablaturas
    .filter(l => !/^\s*(tono|tonalidad|capo|afinaci[oó]n|cejilla|acordes?|ver video|imprimir|compartir|publicidad)\b.*:?/i.test(l) || CP.isChordLine(l));
  let text = inlineToLines(lines.join('\n'));
  text = text.split('\n').map(l => l.replace(/^\s*(intro|interludio|final|solo|instrumental)\s*:\s*/i, '')).join('\n');
  if (!withChords) text = text.split('\n').filter(l => !CP.isChordLine(l) || !l.trim()).join('\n');
  return text.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}
function openSongWeb() {
  openModal(`<h3>🌐 Buscar y pegar una canción</h3>
    <div class="sw-grid">
      <div class="sw-col">
        <div class="pf-card"><h4>1 · Buscar</h4><div class="sw-pad">
          <input id="swQ" placeholder="Nombre de la canción y artista">
          <div class="toolbar" style="margin-top:6px">${SONG_SITES.map(([k, l]) => `<button data-site="${k}">${l}</button>`).join('')}</div>
          <div class="muted" style="margin-top:6px">Se abre el navegador. Seleccioná la letra (con los acordes si querés), copiala y pegala abajo.</div></div></div>
        <div class="pf-card"><h4>2 · Pegar</h4><div class="sw-pad">
          <textarea id="swTxt" rows="14" placeholder="Pegá acá la canción copiada de la página…"></textarea>
          <div class="toolbar" style="margin-top:6px"><span class="seg" id="swMode"><button data-m="1" class="on">Con acordes</button><button data-m="0">Sin acordes</button></span><button id="swPaste">📋 Pegar del portapapeles</button></div></div></div>
      </div>
      <div class="sw-col">
        <div class="pf-card"><h4>3 · Revisar y guardar</h4><div class="sw-pad">
          <div class="fld2"><input id="swTitle" placeholder="Título"><input id="swArtist" placeholder="Artista"></div>
          <input id="swKey" placeholder="Tono (opcional)" style="margin-top:6px">
          <div class="muted" style="margin:8px 0 4px">Así queda (los acordes van en su propia línea, arriba de la letra):</div>
          <pre id="swOut" class="sw-out"></pre>
          <div class="muted" id="swInfo"></div></div></div>
      </div>
    </div>
    <div class="btns"><button id="swCancel">Cancelar</button><button class="primary" id="swSave">💾 Guardar canción</button></div>`, 'wide');
  let withChords = true;
  const upd = () => {
    const raw = $('#swTxt').value;
    if (!$('#swTitle').value.trim()) { const first = raw.split('\n').map(l => l.trim()).find(l => l && !CP.isChordLine(l)); if (first && first.length < 60) $('#swTitle').placeholder = 'Título (ej.: ' + first + ')'; }
    const t = cleanPastedSong(raw, withChords);
    $('#swOut').textContent = t || '—';
    const sl = t ? parseSong(t) : [];
    $('#swInfo').textContent = t ? `${sl.length} diapositivas${withChords ? (sl.some(x => x.hasChords) ? ' · con acordes para el retorno' : ' · no se detectaron acordes') : ''}` : '';
  };
  $('#swTxt').oninput = upd;
  $$('#swMode button').forEach(b => b.onclick = () => { withChords = b.dataset.m === '1'; $$('#swMode button').forEach(x => x.classList.toggle('on', x === b)); upd(); });
  $$('[data-site]').forEach(b => b.onclick = () => { const q = $('#swQ').value.trim(); if (!q) return $('#swQ').focus(); const site = SONG_SITES.find(x => x[0] === b.dataset.site); window.api.openExternal(site[2](q)); if (!$('#swTitle').value) $('#swTitle').value = q.split(/\s[-–]\s/)[0]; });
  $('#swPaste').onclick = async () => { try { $('#swTxt').value = await navigator.clipboard.readText(); upd(); } catch { toast('Pegalo con Ctrl+V (Cmd+V en Mac)'); $('#swTxt').focus(); } };
  $('#swCancel').onclick = closeModal;
  $('#swSave').onclick = () => {
    const text = cleanPastedSong($('#swTxt').value, withChords);
    if (!text) return toast('Pegá la letra primero');
    const title = $('#swTitle').value.trim() || ($('#swTitle').placeholder.match(/ej\.: (.+)\)/)?.[1]) || 'Canción nueva';
    // si la primera línea es el título, no se repite como letra
    let body = text.split('\n'); if (norm(body[0]).trim() === norm(title).trim()) { body.shift(); while (body.length && !body[0].trim()) body.shift(); }
    const finalText = body.join('\n');
    const so = { id: uid(), title, artist: $('#swArtist').value.trim(), key: $('#swKey').value.trim(), text: finalText };
    db.songs.push(so); save('songs'); closeModal(); tab = 'songs'; renderTab(); selectItem({ type: 'song', id: so.id }); toast('Canción guardada: ' + title);
  };
  setTimeout(() => $('#swQ').focus(), 50);
}

// Elegir qué canciones importar de un archivo con muchas
function pickSongsToImport(files, warnings = []) {
  return new Promise(resolve => {
    const have = new Set(db.songs.map(x => x.id)), haveT = new Set(db.songs.map(x => norm(x.title)));
    const isDup = f => (f.id && have.has(f.id)) || haveT.has(norm(f.title));
    const sel = new Set(files.map((f, i) => isDup(f) ? -1 : i).filter(i => i >= 0));
    let q = '', cur = -1;
    openModal2(`<h3>⇪ Importar canciones</h3>
      <div class="muted">${files.length === 1 ? 'Se encontró <b>1</b> canción' : `Se encontraron <b>${files.length}</b> canciones`}. Marcá las que quieras traer (las que ya tenés aparecen como “ya está”). Tocá una para examinarla y corregirla antes de importar.</div>
      ${warnings.length ? `<div class="imp-warn">⚠ ${warnings.map(esc).join('<br>⚠ ')}</div>` : ''}
      <div class="imp-grid">
        <div class="imp-col"><div class="toolbar"><input id="ipQ" placeholder="🔎 Buscar por título, artista o letra…"></div>
          <div class="toolbar"><button id="ipAll">Marcar todas</button><button id="ipNone">Ninguna</button><button id="ipNew">Solo las nuevas</button><span class="muted" id="ipN"></span></div>
          <div class="list imp-list" id="ipL"></div></div>
        <div class="imp-col"><div class="muted">Examinar y corregir</div>
          <div id="ipEd" hidden><input id="ipT" placeholder="Título"><div class="row2"><input id="ipA" placeholder="Artista / autor"><input id="ipK" placeholder="Tono" style="max-width:90px"></div>
          <textarea id="ipTx" spellcheck="false"></textarea><div class="muted" id="ipSrc"></div></div>
          <pre class="sw-out" id="ipPv">Tocá una canción para ver la letra.</pre></div>
      </div>
      <div class="btns"><button id="ipX">Cancelar</button><button class="primary" id="ipOk">Importar</button></div>`, 'wide');
    const draw = () => {
      const n = norm(q), box = $('#ipL'); box.innerHTML = '';
      files.forEach((f, i) => {
        if (n && !norm(f.title + ' ' + (f.artist || '') + ' ' + f.text).includes(n)) return;
        const d = document.createElement('div'); d.className = 'li' + (i === cur ? ' sel' : '');
        d.innerHTML = `<input type="checkbox" ${sel.has(i) ? 'checked' : ''}><span class="t">${esc(f.title)}</span>${isDup(f) ? '<span class="s" style="color:#e0b040">ya está</span>' : ''}<span class="s">${esc([f.artist, f.key].filter(Boolean).join(' · '))}</span>`;
        const cb = d.querySelector('input');
        cb.onclick = e => { e.stopPropagation(); cb.checked ? sel.add(i) : sel.delete(i); count(); };
        d.onclick = () => { cur = i; show(f); box.querySelectorAll('.li').forEach(x => x.classList.remove('sel')); d.classList.add('sel'); };
        d.ondblclick = () => { cb.checked = !cb.checked; cb.onclick({ stopPropagation() {} }); };
        box.appendChild(d);
      });
      count();
    };
    const show = f => {
      $('#ipPv').hidden = true; $('#ipEd').hidden = false;
      $('#ipT').value = f.title; $('#ipA').value = f.artist || ''; $('#ipK').value = f.key || ''; $('#ipTx').value = f.text;
      const n = f.text.split(/\n\s*\n/).filter(x => x.trim()).length;
      $('#ipSrc').textContent = [f.source ? 'Archivo: ' + f.source : '', n + (n === 1 ? ' estrofa' : ' estrofas')].filter(Boolean).join(' · ');
    };
    const edit = () => { const f = files[cur]; if (!f) return; f.title = $('#ipT').value.trim() || f.title; f.artist = $('#ipA').value.trim(); f.key = $('#ipK').value.trim(); f.text = $('#ipTx').value; const el = $('#ipL .li.sel .t'); if (el) el.textContent = f.title; };
    ['#ipT', '#ipA', '#ipK', '#ipTx'].forEach(id => $(id).oninput = edit);
    const count = () => { $('#ipN').textContent = `${sel.size} marcadas`; $('#ipOk').textContent = sel.size ? `Importar ${sel.size}` : 'Importar'; $('#ipOk').disabled = !sel.size; };
    $('#ipQ').oninput = e => { q = e.target.value; draw(); };
    $('#ipAll').onclick = () => { const n = norm(q); files.forEach((f, i) => { if (!n || norm(f.title + ' ' + (f.artist || '') + ' ' + f.text).includes(n)) sel.add(i); }); draw(); };
    $('#ipNone').onclick = () => { sel.clear(); draw(); };
    $('#ipNew').onclick = () => { sel.clear(); files.forEach((f, i) => { if (!isDup(f)) sel.add(i); }); draw(); };
    $('#ipX').onclick = () => { closeModal2(); resolve(null); };
    $('#ipOk').onclick = () => { closeModal2(); resolve([...sel].sort((a, b) => a - b).map(i => files[i])); };
    draw();
    if (files.length) { cur = 0; show(files[0]); draw(); }
  });
}

// ---------- Biblia (estilo grilla de colores) ----------
async function activeBibles() {
  bibles = await window.api.listBibles();
  const v = S().bibleVersions;
  if (!v[0] && bibles[0]) { v[0] = bibles[0].id; save('settings'); }
  return v.map((id, i) => S().bibleOn[i] && bibles.find(b => b.id === id) ? id : '').filter(Boolean);
}
async function primaryBible() { const ids = await activeBibles(); return ids[0] ? loadBible(ids[0]) : null; }
const bookIdx = (b, num) => Math.max(0, b.books.findIndex(x => (x.num || 0) === num));

async function tabBible(body) {
  const ids = await activeBibles();
  if (!bibles.length) {
    body.innerHTML = `<div class="muted">No hay Biblias cargadas.<br><br>Descargá versiones libres de internet (Reina-Valera 1909 y otras) o importá el archivo de la versión que usan (por ejemplo RVR 1960) en formato <b>Zefania XML</b>, <b>OSIS XML</b> o <b>JSON</b>. Podés cargar todas las versiones que quieras y mostrar hasta 3 juntas.</div><div class="toolbar"><button id="bDl" class="primary">🌐 Descargar de internet</button><button id="bImp">⇪ Importar archivo</button></div>`;
    $('#bImp').onclick = importBible; $('#bDl').onclick = openBibleDownload; renderBibleCenter(); return;
  }
  const b = await loadBible(ids[0] || bibles[0].id);
  const book = b.books[bnav.book] || b.books[0];
  const opt = i => `<option value="">—</option>` + bibles.map(x => `<option value="${x.id}" ${x.id === S().bibleVersions[i] ? 'selected' : ''}>${esc(x.short || x.name)}</option>`).join('');
  body.innerHTML = `<div class="bv-head">${esc(book.name)}: ${bnav.chapter + 1}</div>
    <div class="bv-vers2">
      <div class="vrow"><span class="vlab">Versión</span><select data-v="0">${opt(0)}</select></div>
      <div class="vrow ${S().bibleOn[1] && S().bibleVersions[1] ? 'on' : ''}"><label class="switch" title="Mostrar una segunda versión debajo, en el proyector"><input type="checkbox" data-on="1" ${S().bibleOn[1] && S().bibleVersions[1] ? 'checked' : ''}><i></i></label><span class="vlab">2.ª versión</span><select data-v="1">${opt(1)}</select></div>
      ${S().bibleVersions[2] ? `<div class="vrow"><label class="switch"><input type="checkbox" data-on="2" ${S().bibleOn[2] ? 'checked' : ''}><i></i></label><span class="vlab">3.ª versión</span><select data-v="2">${opt(2)}</select></div>` : ''}
    </div>
    <div class="toolbar"><button id="bDl" title="Descargar versiones libres de internet">🌐 Descargar</button><button id="bImp">⇪ Importar</button><button id="bMng" title="Renombrar o quitar versiones">⚙</button><button id="bAddCh" title="Agregar el capítulo al culto">＋ Culto</button></div>
    <div class="verses" id="bVerses" style="flex:1;overflow:auto;min-height:0"></div>`;
  body.style.overflow = 'hidden';
  const ch = book.chapters[bnav.chapter] || [];
  const vb = $('#bVerses');
  const it = bibleItem(b);
  ch.forEach((t, v) => {
    const d = document.createElement('div');
    d.className = 'verse'; d.dataset.v = v;
    d.innerHTML = `<b>${v + 1}</b> – ${esc(t)}`;
    d.onclick = () => { bnav.verse = v; goLive(it, vIdx(v)); };
    draggable(d, { ...it, from: v, to: v });
    vb.appendChild(d);
  });
  body.querySelectorAll('[data-on]').forEach(c => c.onchange = () => { const i = +c.dataset.on; if (c.checked && !S().bibleVersions[i]) { c.checked = false; return pickSecondBible(null, i); } setBibleOn(i, c.checked); });
  body.querySelectorAll('[data-v]').forEach(sel => sel.onchange = () => { S().bibleVersions[+sel.dataset.v] = sel.value; if (sel.value) S().bibleOn[+sel.dataset.v] = true; save('settings'); renderTab(); renderBibleCenter(); if (liveItem?.type === 'bible') goLive(liveItem, liveIdx, liveFromSet); });
  $('#bImp').onclick = importBible;
  $('#bMng').onclick = manageBibles;
  if ($('#bDl')) $('#bDl').onclick = openBibleDownload;
  $('#bAddCh').onclick = () => addToSet(it);
  markBibleLive();
}
function bibleItem(b) {
  const book = b.books[bnav.book] || b.books[0];
  return { type: 'bible', bookNum: book.num || bnav.book + 1, book: bnav.book, bookName: book.name, chapter: bnav.chapter };
}
// número de diapositiva de un versículo (con varios versículos por diapositiva)
const vIdx = v => Math.floor(Math.max(0, v) / Math.max(1, +S().bible?.perSlide || 1));
function markBibleLive() {
  const isLive = liveItem?.type === 'bible' && liveItem.book === bnav.book && liveItem.chapter === bnav.chapter;
  const v = isLive ? liveSlides[liveIdx]?.verse : -1, per = Math.max(1, +S().bible?.perSlide || 1);
  $$('#bVerses .verse').forEach(d => d.classList.toggle('live', v >= 0 && +d.dataset.v >= v && +d.dataset.v < v + per));
  $('#bVerses .verse.live')?.scrollIntoView({ block: 'nearest' });
  $$('#vNums .num').forEach(d => d.classList.toggle('lv', +d.dataset.v === v));
}
async function renderBibleCenter() {
  const box = $('#slides'), acts = $('#itemActions');
  const b = await primaryBible();
  acts.innerHTML = '';
  if (!b) { $('#itemTitle').textContent = '📖 Biblia'; box.style.display = ''; box.innerHTML = '<div class="empty">Importá una Biblia desde la izquierda.</div>'; return; }
  $('#itemTitle').textContent = '📖 ' + b.name;
  const two = S().bibleOn[1] && S().bibleVersions[1];
  const tb = btn(two ? '📖📖 2 versiones: SÍ' : '📖 2 versiones', toggleTwoVersions, two ? 'on' : '');
  tb.id = 'bTwo'; tb.title = two ? 'Se muestran dos versiones, una debajo de la otra. Clic para volver a una sola.' : 'Mostrar una segunda versión debajo (por ejemplo la que usa el predicador). Clic derecho para elegir cuál.';
  tb.oncontextmenu = e => { e.preventDefault(); pickSecondBible(e, 1); };
  acts.appendChild(tb);
  acts.appendChild(btn('▶ Capítulo al aire', () => goLive(bibleItem(b), vIdx(Math.max(0, bnav.verse)))));
  box.style.display = 'block'; box.style.padding = '0';
  const book = b.books[bnav.book] || b.books[0];
  const color = BM.colors[BM.group(book.num || bnav.book + 1)];
  box.innerHTML = `<div class="bgrid-wrap bfit"><div class="books">${b.books.map((x, i) => {
    const n = x.num || i + 1; const c = BM.colors[BM.group(n)];
    return `<div class="book ${i === bnav.book ? 'sel' : ''}" data-b="${i}" style="background:${c}"><b>${esc(BM.abbr[n - 1] || x.name.slice(0, 3))}</b><small>${esc(x.name)}</small></div>`;
  }).join('')}</div>
  <div class="cv"><div class="ncol"><div class="ncap">Capítulo · ${esc(book.name)}</div><div class="nums" id="cNums">${book.chapters.map((_, i) => `<div class="num ${i === bnav.chapter ? 'sel' : ''}" data-c="${i}" style="background:${color}">${i + 1}</div>`).join('')}</div></div>
  <div class="ncol"><div class="ncap">Versículo · ${esc(book.name)} ${bnav.chapter + 1}</div><div class="nums" id="vNums">${(book.chapters[bnav.chapter] || []).map((_, i) => `<div class="num" data-v="${i}" style="background:${color};filter:saturate(.7) brightness(1.15)">${i + 1}</div>`).join('')}</div></div></div>
  <div class="locate"><span class="muted">Escribí para ubicar:</span><input id="bLocate" placeholder="Ej: jn 3 16 · sal 23 · 1co 13 4  (Enter = al aire)"></div></div>`;
  box.querySelectorAll('.book').forEach(d => d.onclick = () => { bnav.book = +d.dataset.b; bnav.chapter = 0; bnav.verse = -1; renderTab(); renderBibleCenter(); });
  box.querySelectorAll('[data-c]').forEach(d => d.onclick = () => { bnav.chapter = +d.dataset.c; bnav.verse = -1; renderTab(); renderBibleCenter(); });
  box.querySelectorAll('#vNums .num').forEach(d => d.onclick = () => { bnav.verse = +d.dataset.v; goLive(bibleItem(b), +d.dataset.v); });
  const loc = $('#bLocate');
  loc.onkeydown = e => {
    if (e.key !== 'Enter') return;
    const r = parseRef(loc.value, b);
    if (!r) { loc.style.borderColor = '#e5484d'; return; }
    loc.style.borderColor = ''; loc.value = '';
    bnav.book = r.book; bnav.chapter = Math.min(r.chapter, b.books[r.book].chapters.length - 1); bnav.verse = r.verse ?? 0;
    renderTab(); renderBibleCenter().then(() => goLive(bibleItem(b), vIdx(bnav.verse)));
  };
  fitBible();
  markBibleLive();
}
// Calcula el tamaño de libros, capítulos y versículos para que todo entre en el panel sin scroll
// (incluso Salmos 119, con 176 versículos).
function fitGrid(n, w, h, ratio = 1.15) {
  let best = { c: 1, s: 0 };
  for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c); const s = Math.min((w / c) / ratio, h / r); if (s > best.s) best = { c, s }; }
  return best;
}
function fitBible() {
  const wrap = document.querySelector('#slides .bfit'); if (!wrap) return;
  const books = wrap.querySelector('.books'), cv = wrap.querySelector('.cv'), loc = wrap.querySelector('.locate');
  const cN = wrap.querySelector('#cNums'), vN = wrap.querySelector('#vNums');
  const W = wrap.clientWidth, H = wrap.clientHeight - (loc ? loc.offsetHeight : 0);
  if (W < 50 || H < 50) return;
  const nb = books.children.length, nc = cN.children.length, nv = vN.children.length || 1;
  const GAP = 10, CAP = 20, Wn = W - GAP;
  // se prueba cuánto alto darle a los libros (más o menos) y se elige el reparto donde todo queda más grande
  let pick = null;
  for (const frac of [0.46, 0.42, 0.38, 0.34, 0.3]) {
    let bb = { c: 11, h: 0 };
    // los libros siempre en 11 columnas (cada libro queda en el mismo lugar); solo con la ventana muy angosta se usan menos
    { const c = W / 11 >= 44 ? 11 : Math.max(6, Math.floor(W / 44)); const r = Math.ceil(nb / c); bb = { c, h: Math.min((W / c) / 1.2, (H * frac) / r) }; }
    const bh = Math.floor(Math.min(bb.h, 64));
    const Hn = H - bh * Math.ceil(nb / bb.c) - 8 - CAP;
    let best = null;
    for (let r = 0.15; r <= 0.85; r += 0.05) {
      const a = fitGrid(nc, Wn * r, Hn), b = fitGrid(nv, Wn * (1 - r), Hn), sc = Math.min(a.s, b.s);
      if (!best || sc > best.sc) best = { r, a, b, sc };
    }
    const score = Math.min(bh * 0.75, best.sc);
    if (!pick || score > pick.score + 0.5) pick = { score, bb, bh, best };
  }
  const { bb, bh, best } = pick;
  books.style.gridTemplateColumns = `repeat(${bb.c}, 1fr)`; books.style.gridAutoRows = bh + 'px';
  books.classList.toggle('bnoname', bh < 38);
  books.style.setProperty('--bf', Math.max(11, Math.min(26, bh * (bh < 38 ? 0.5 : 0.42))) + 'px');
  books.style.setProperty('--bs', Math.max(8, Math.min(11, bh * 0.2)) + 'px');
  const put = (el, g, w) => { const s = Math.floor(Math.min(g.s, 70)); el.style.width = Math.floor(w) + 'px'; el.style.gridTemplateColumns = `repeat(${g.c}, 1fr)`; el.style.gridAutoRows = s + 'px'; el.style.setProperty('--nf', Math.max(10, Math.min(24, s * 0.46)) + 'px'); };
  put(cN, best.a, Wn * best.r); put(vN, best.b, Wn * (1 - best.r));
}
// ---------- 2 versiones a la vez (una debajo de la otra) ----------
function setBibleOn(i, on) {
  S().bibleOn[0] = true; S().bibleOn[i] = !!on && !!S().bibleVersions[i]; save('settings');
  renderTab(); renderBibleCenter();
  if (liveItem?.type === 'bible') goLive(liveItem, liveIdx, liveFromSet);
  toast(S().bibleOn[i] ? `Se muestran 2 versiones: ${[0, i].map(k => (bibles.find(b => b.id === S().bibleVersions[k]) || {}).short || '').join(' + ')}` : 'Una sola versión');
}
function pickSecondBible(e, i = 1) {
  const others = bibles.filter(b => b.id !== S().bibleVersions[0]);
  const r = (e && e.currentTarget ? e.currentTarget : $('#bTwo') || $('#itemTitle')).getBoundingClientRect();
  ctxMenu({ preventDefault() {}, stopPropagation() {}, clientX: r.left, clientY: r.bottom + 4 }, [
    ...others.map(b => ['📖 ' + (b.short || b.name) + (b.short && b.name !== b.short ? ' — ' + b.name : ''), () => { S().bibleVersions[i] = b.id; setBibleOn(i, true); }]),
    ...(others.length ? ['-'] : []),
    ['🌐 Descargar otra versión…', () => openBibleDownload()], ['⇪ Importar una versión (archivo)…', () => importBible()]
  ]);
}
function toggleTwoVersions(e) {
  if (S().bibleOn[1] && S().bibleVersions[1]) return setBibleOn(1, false);
  if (S().bibleVersions[1] && bibles.some(b => b.id === S().bibleVersions[1])) return setBibleOn(1, true);
  pickSecondBible(e, 1);
}
function parseRef(q, bible) {
  const m = q.trim().match(/^(\d?\s*[a-záéíóúñü]+\.?)\s*(\d+)?(?:\s*[:.,\s]\s*(\d+))?/i);
  if (!m) return null;
  const key = norm(m[1]).replace(/[\s.]/g, '');
  let bi = bible.books.findIndex(b => norm(BM.abbr[(b.num || 0) - 1] || '').replace(/\s/g, '') === key);
  if (bi < 0) bi = bible.books.findIndex(b => norm(b.name).replace(/\s/g, '').startsWith(key));
  if (bi < 0) return null;
  return { book: bi, chapter: m[2] ? +m[2] - 1 : 0, verse: m[3] ? +m[3] - 1 : null };
}
async function importBible() {
  try { const r = await window.api.importBible(); if (r.length) { const v = S().bibleVersions; if (!v[0]) v[0] = r[0].id; save('settings'); toast('Biblia importada: ' + r.map(x => x.name).join(', ')); renderTab(); renderBibleCenter(); } }
  catch (e) { alert('No se pudo importar la Biblia: ' + e.message); }
}
function manageBibles() {
  openModal(`<h3>Versiones de la Biblia</h3><div class="form" id="bmList"></div><div class="btns"><button class="primary" id="bmOk">Listo</button></div>`);
  const list = $('#bmList');
  for (const b of bibles) {
    const name = document.createElement('label'); name.textContent = b.short || b.name;
    const row = document.createElement('div'); row.className = 'toolbar';
    const inp = document.createElement('input'); inp.value = b.name;
    row.append(inp, btn('Guardar', async () => { await window.api.renameBible(b.id, inp.value); delete bibleCache[b.id]; toast('Guardado'); }), btn('🗑 Quitar', async () => { if (confirm('¿Quitar ' + b.name + '?')) { await window.api.deleteBible(b.id); delete bibleCache[b.id]; S().bibleVersions = S().bibleVersions.map(x => x === b.id ? '' : x); save('settings'); closeModal(); renderTab(); renderBibleCenter(); } }));
    list.append(name, row);
  }
  $('#bmOk').onclick = () => { closeModal(); renderTab(); renderBibleCenter(); };
}

// ---------- Medios ----------
function tabMedia(body) {
  body.innerHTML = `<div class="toolbar"><button id="mImp" style="flex:1">⇪ Imágenes / videos / PDF / PowerPoint</button></div>
    <button id="mCap" title="Proyectar otra ventana o el celular por AirPlay / Miracast">📡 Pantalla o ventana externa</button>
    <div class="muted">Imágenes, videos y PDF para pasar a la iglesia (cualquier formato: los que no se pueden ver directo se convierten solos). Clic: ver · Doble clic: al aire · ⚙ o clic derecho: ajustar a la pantalla.</div>
    <div id="presList" class="list"></div><div class="grid-media" id="mGrid"></div>`;
  const pl = $('#presList');
  for (const p of db.presentations) {
    const it = { type: 'pres', id: p.id };
    const d = document.createElement('div');
    d.className = 'li' + (selected?.type === 'pres' && selected.id === p.id ? ' sel' : '');
    d.innerHTML = `<span>📑</span><span class="t">${esc(p.name)}</span><span class="s">${p.pages.length} pág.</span><span class="acts"></span>`;
    d.querySelector('.acts').append(btn('＋', () => addToSet(it)), btn('🗑', () => { if (confirm('¿Quitar presentación?')) { db.presentations = db.presentations.filter(x => x !== p); save('presentations'); renderTab(); } }));
    d.onclick = () => selectItem(it); d.ondblclick = () => goLive(it, 0); draggable(d, it);
    pl.appendChild(d);
  }
  const g = $('#mGrid');
  for (const m of db.media) {
    const it = { type: 'media', id: m.id };
    const d = document.createElement('div');
    d.className = 'thumb' + (selected?.type === 'media' && selected.id === m.id ? ' sel' : '');
    d.innerHTML = (m.kind === 'video' ? `<video src="${m.url}#t=1" muted preload="metadata"></video>` : `<img src="${m.url}" loading="lazy">`) + `<div class="nm">${m.kind === 'video' ? '🎬 ' : ''}${esc(m.name)}</div><div class="acts"></div>`;
    d.querySelector('.acts').append(btn('＋', () => addToSet(it)), btn('⚙', () => editMediaFit(m)), btn('🗑', () => { if (confirm('¿Quitar de la biblioteca?')) { db.media = db.media.filter(x => x !== m); save('media'); renderTab(); } }));
    d.onclick = () => selectItem(it); d.ondblclick = () => goLive(it, 0); draggable(d, it);
    g.appendChild(d);
  }
  $('#mImp').onclick = async () => addFiles(await window.api.importMedia());
  $('#mCap').onclick = pickCapture;
  body.ondragover = e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); };
  body.ondrop = async e => { e.preventDefault(); const paths = [...e.dataTransfer.files].map(f => window.api.pathForFile(f)); addFiles(await window.api.importPaths(paths)); };
}
async function addFiles(list, goShow = false) {
  let last = null;
  const bad = list.filter(f => f.error); list = list.filter(f => !f.error);
  if (bad.length) alert('No se pudieron agregar:\n' + bad.map(f => '• ' + f.name + ' — ' + f.error).join('\n') + '\n\nProbá guardarlos como JPG / PNG (fotos) o MP4 (videos).');
  for (const f of list) {
    if (f.kind === 'pdf') { const p = await pdfToPres(f); if (p) last = { type: 'pres', id: p.id }; }
    else { const m = { id: uid(), name: f.name, kind: f.kind, url: f.url, fit: 'contain' }; db.media.push(m); last = { type: 'media', id: m.id }; }
  }
  save('media'); save('presentations');
  if (tab === 'media') renderTab();
  if (goShow && last) goLive(last, 0);
  return last;
}
async function pdfToPres(f) {
  toast('Convirtiendo PDF…');
  try {
    // pdf.js se toma siempre de la instalación (también cuando el código viene de una actualización)
    const root = (await window.api.appRoot?.()) || new URL('..', location.href).href.replace(/\/$/, '');
    const pdfjs = await import(root + '/node_modules/pdfjs-dist/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = root + '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
    const data = await window.api.readFile(f.path);
    const doc = await pdfjs.getDocument({ data }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const vp0 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 1920 / vp0.width });
      const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      const saved = await window.api.saveDataUrl(cv.toDataURL('image/jpeg', 0.9), f.name + ' p' + i + '.jpg');
      pages.push(saved.url);
    }
    const p = { id: uid(), name: f.name.replace(/\.(pdf|pptx?|ppsx?|pptm|potx|key|odp)$/i, ''), pages };
    db.presentations.push(p); save('presentations');
    toast(`Presentación lista (${pages.length} páginas)`);
    return p;
  } catch (e) { console.error(e); alert('No se pudo convertir el PDF: ' + e.message); return null; }
}
async function pickCapture() {
  openModal(`<h3>📡 Mostrar una pantalla o ventana</h3>
    <div class="muted" style="margin-bottom:10px">Elegí la ventana que querés proyectar. Para que el predicador muestre su celular o iPad sin cables, abrí primero un receptor:
    <b>Windows</b>: app “Pantalla inalámbrica / Conectar” (Android con Miracast) o un receptor AirPlay como <b>AirServer</b>, <b>LonelyScreen</b> o <b>UxPlay</b> (iPhone/iPad). <b>Mac</b>: QuickTime → Nueva grabación de película → elegir el iPhone por cable, o un receptor AirPlay.
    En Mac, la primera vez hay que dar permiso de <b>Grabación de pantalla</b> en Ajustes del Sistema → Privacidad.</div>
    <div class="grid-media" id="capGrid" style="grid-template-columns:repeat(4,1fr)">Buscando ventanas…</div>
    <div class="btns"><button id="capClose">Cerrar</button></div>`);
  $('#capClose').onclick = closeModal;
  try {
    const src = await window.api.captureSources();
    const g = $('#capGrid'); g.innerHTML = '';
    for (const s of src) {
      const d = document.createElement('div'); d.className = 'thumb';
      d.innerHTML = `<img src="${s.thumb}"><div class="nm">${esc(s.name)}</div>`;
      d.onclick = () => { closeModal(); goLive({ type: 'capture', sourceId: s.id, name: s.name }, 0); };
      g.appendChild(d);
    }
    if (!src.length) g.textContent = 'No se encontraron ventanas (¿falta el permiso de grabación de pantalla?).';
  } catch (e) { $('#capGrid').textContent = 'Error: ' + e.message; }
}

// ---------- Anuncios ----------
// Un anuncio puede ser solo una imagen (flyer), texto, o texto sobre una imagen de fondo
function annInfo(it) { const a = findAnn(it?.id); return a ? { title: a.title, text: a.body || '', image: a.image?.url || '', imageKind: a.image?.kind || '' } : null; }
function tabAnn(body) {
  body.innerHTML = `<div class="toolbar"><button id="aImg" class="primary" title="Elegí una o varias imágenes: cada una queda como un anuncio">🖼 Imagen como anuncio</button><button id="aNew">＋ Anuncio con texto</button><button id="aDelMany" title="Elegir varios anuncios para borrarlos de una vez">🗑 Borrar varios…</button></div>
    <div class="muted">Clic: ver · Doble clic: al aire · <b>Supr</b>: borrar el seleccionado · Clic derecho: más opciones.</div><div class="ann-list" id="aList"></div>`;
  const box = $('#aList');
  if (!db.announcements.length) box.innerHTML = '<div class="muted">Sin anuncios. Agregá una imagen (flyer) o un anuncio con texto.</div>';
  for (const a of db.announcements) {
    const it = { type: 'announcement', id: a.id };
    const d = document.createElement('div');
    d.className = 'ann' + (selected?.type === 'announcement' && selected.id === a.id ? ' sel' : '');
    const pic = a.image ? (a.image.kind === 'video' ? `<video src="${a.image.url}#t=1" muted preload="metadata"></video>` : `<img src="${a.image.url}" loading="lazy">`) : `<div class="ann-txt">${esc((a.body || a.title).slice(0, 80))}</div>`;
    d.innerHTML = `<div class="ann-pv">${pic}</div><div class="ann-info"><span class="t">${esc(a.title)}</span><span class="s">${a.image ? (a.imgMode === 'bg' ? 'Texto sobre imagen' : 'Imagen') : 'Texto'}</span></div><span class="acts"></span>`;
    const [b1, b2, b3] = [btn('＋', () => addToSet(it)), btn('✎', () => editAnn(a)), btn('🗑', () => delAnn(a), 'del')];
    b1.title = 'Agregar al culto'; b2.title = 'Editar'; b3.title = 'Borrar este anuncio';
    d.querySelector('.acts').append(b1, b2, b3);
    d.onclick = () => selectItem(it); d.ondblclick = () => goLive(it, 0); draggable(d, it);
    box.appendChild(d);
  }
  $('#aNew').onclick = () => editAnn(null);
  $('#aDelMany').onclick = delManyAnn; $('#aDelMany').disabled = !db.announcements.length;
  $('#aImg').onclick = async () => {
    const files = (await window.api.importMedia('visual')).filter(f => !f.error && f.kind !== 'pdf');
    for (const f of files) db.announcements.push({ id: uid(), title: f.name.replace(/\.[^.]+$/, ''), body: '', image: { kind: f.kind, url: f.url, name: f.name }, imgMode: 'image', fit: 'contain' });
    if (files.length) { save('announcements'); renderTab(); toast(files.length === 1 ? 'Anuncio agregado' : files.length + ' anuncios agregados'); }
  };
  body.ondragover = e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); };
  body.ondrop = async e => {
    e.preventDefault();
    const files = (await window.api.importPaths([...e.dataTransfer.files].map(f => window.api.pathForFile(f)))).filter(f => !f.error && f.kind !== 'pdf');
    for (const f of files) db.announcements.push({ id: uid(), title: f.name.replace(/\.[^.]+$/, ''), body: '', image: { kind: f.kind, url: f.url, name: f.name }, imgMode: 'image', fit: 'contain' });
    if (files.length) { save('announcements'); renderTab(); }
  };
}
function editAnnFit(a) {
  editMediaFit({ name: a.title, kind: a.image.kind, url: a.image.url, fit: a.fit, zoom: a.zoom, px: a.px, py: a.py }, x => {
    Object.assign(a, { fit: x.fit, zoom: x.zoom, px: x.px, py: x.py }); save('announcements'); renderTab();
    if (selected?.type === 'announcement' && selected.id === a.id) renderCenter();
    if (liveItem?.type === 'announcement' && liveItem.id === a.id) goLive(liveItem, liveIdx, liveFromSet);
  });
}
// Borra anuncios por id: también los saca de todos los cultos y del proyector si estaban al aire
function removeAnns(ids) {
  const set = new Set(ids);
  db.announcements = db.announcements.filter(x => !set.has(x.id));
  let touched = false;
  for (const sl of db.setlists || []) { const n = sl.items.length; sl.items = sl.items.filter(i => !(i.type === 'announcement' && set.has(i.id))); if (sl.items.length !== n) touched = true; }
  if (selected?.type === 'announcement' && set.has(selected.id)) { selected = null; renderCenter(); }
  if (liveItem?.type === 'announcement' && set.has(liveItem.id)) { live.content = { kind: 'none' }; liveItem = null; liveIdx = -1; liveSlides = []; push(); highlight(); renderBar(); }
  save('announcements'); if (touched) save('setlists');
  renderTab(); renderSetlist();
}
function delAnn(a) {
  if (!a) return;
  if (S().general.confirmDelete !== false && !confirm('¿Borrar el anuncio “' + a.title + '”?\n\nTambién se saca de los cultos donde esté.')) return;
  removeAnns([a.id]); toast('Anuncio borrado');
}
function delManyAnn() {
  if (!db.announcements.length) return;
  openModal(`<h3>🗑 Borrar anuncios</h3><div class="muted">Marcá los que querés borrar. También se sacan de los cultos donde estén.</div>
    <div class="toolbar" style="margin:8px 0"><button id="dmAll">Marcar todos</button><button id="dmNone">Ninguno</button></div>
    <div class="dm-list">${db.announcements.map(a => `<label class="dm-it"><input type="checkbox" value="${a.id}"><span class="dm-pv">${a.image ? (a.image.kind === 'video' ? `<video src="${a.image.url}#t=1" muted preload="metadata"></video>` : `<img src="${a.image.url}" loading="lazy">`) : `<span>${esc((a.body || a.title).slice(0, 40))}</span>`}</span><span class="dm-t">${esc(a.title)}</span></label>`).join('')}</div>
    <div class="btns"><button id="dmNo">Cancelar</button><button class="danger" id="dmOk" disabled>Borrar</button></div>`);
  const boxes = [...document.querySelectorAll('.dm-list input')];
  const upd = () => { const n = boxes.filter(b => b.checked).length; $('#dmOk').disabled = !n; $('#dmOk').textContent = n ? `Borrar ${n} ${n === 1 ? 'anuncio' : 'anuncios'}` : 'Borrar'; };
  boxes.forEach(b => b.onchange = upd);
  $('#dmAll').onclick = () => { boxes.forEach(b => b.checked = true); upd(); };
  $('#dmNone').onclick = () => { boxes.forEach(b => b.checked = false); upd(); };
  $('#dmNo').onclick = closeModal;
  $('#dmOk').onclick = () => { const ids = boxes.filter(b => b.checked).map(b => b.value); closeModal(); removeAnns(ids); toast(ids.length === 1 ? 'Anuncio borrado' : ids.length + ' anuncios borrados'); };
}
function editAnn(a) {
  const x = JSON.parse(JSON.stringify(a || { id: uid(), title: '', body: '', imgMode: 'image', fit: 'contain' }));
  openModal(`<h3>${a ? 'Editar anuncio' : 'Nuevo anuncio'}</h3>
    <div class="ann-ed">
      <div class="form">
        <label>Título</label><input id="aTitle" value="${esc(x.title)}" placeholder="Ej.: Retiro de jóvenes">
        <label>Imagen</label><div class="toolbar"><button id="aPick">📁 Elegir archivo…</button><button id="aLib">🖼 De Medios…</button><button id="aNoImg">Sin imagen</button></div>
        <label>Cómo se muestra</label><select id="aMode"><option value="image">La imagen es el anuncio (pantalla completa)</option><option value="bg">Texto encima de la imagen (de fondo)</option></select>
        <label>Ajuste de la imagen</label><select id="aFit"><option value="contain">Ajustar: se ve completa</option><option value="cover">Llenar la pantalla (recorta)</option><option value="fill">Estirar</option></select>
        <label>Texto</label><textarea id="aBody" rows="6" placeholder="Opcional. Con imagen, el texto se usa en el lower third de la transmisión.">${esc(x.body)}</textarea>
        <label>Tema (si es de texto)</label><select id="aTheme"><option value="">El tema general</option>${db.themes.map(t => `<option value="${t.id}" ${t.id === x.themeId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      </div>
      <div><div class="ann-prev o-root" id="aPv"></div><div class="muted" style="margin-top:6px">Una línea en blanco separa el texto en varias diapositivas.</div></div>
    </div>
    <div class="btns">${a ? '<button id="aDel" class="danger" title="Borrar este anuncio">🗑 Borrar</button><span class="grow"></span>' : ''}<button id="aCancel">Cancelar</button><button class="primary" id="aSave">Guardar</button></div>`);
  $('#aMode').value = x.imgMode || 'image'; $('#aFit').value = x.fit || 'contain';
  const pv = () => {
    x.title = $('#aTitle').value; x.body = $('#aBody').value; x.imgMode = $('#aMode').value; x.fit = $('#aFit').value; x.themeId = $('#aTheme').value;
    $('#aMode').disabled = $('#aFit').disabled = $('#aNoImg').disabled = !x.image;
    const el = $('#aPv'); const theme = findTheme(x.themeId) || themeFor({ type: 'song' });
    const content = x.image && x.imgMode !== 'bg' ? { kind: 'media', mediaKind: x.image.kind, url: x.image.url, ...fitOf(x) } : { kind: 'text', text: (x.body || x.title || 'Anuncio').split(/\n\s*\n/)[0] };
    CP.renderMain(el, { theme, bgOverride: x.image && x.imgMode === 'bg' ? { kind: x.image.kind, url: x.image.url } : null, content }, { muted: true });
  };
  ['aTitle', 'aBody', 'aMode', 'aFit', 'aTheme'].forEach(id => $('#' + id).addEventListener('input', pv));
  const setImg = f => { if (!f) return; x.image = { kind: f.kind, url: f.url, name: f.name }; if (!$('#aTitle').value.trim()) $('#aTitle').value = (f.name || '').replace(/\.[^.]+$/, ''); pv(); };
  $('#aPick').onclick = async () => { const [f] = (await window.api.importMedia('visual')).filter(f => !f.error && f.kind !== 'pdf'); setImg(f); };
  $('#aLib').onclick = () => pickFromMedia(setImg);
  $('#aNoImg').onclick = () => { delete x.image; pv(); };
  $('#aCancel').onclick = closeModal;
  if (a && $('#aDel')) $('#aDel').onclick = () => { const cur = findAnn(a.id); closeModal(); delAnn(cur); };
  $('#aSave').onclick = () => {
    pv(); x.title = x.title.trim() || x.image?.name?.replace(/\.[^.]+$/, '') || 'Anuncio';
    if (a) Object.keys(a).forEach(k => delete a[k]);
    const target = a || {}; Object.assign(target, x);
    if (!a) db.announcements.push(target);
    save('announcements'); closeModal(); renderTab(); renderSetlist();
    if (selected?.type === 'announcement' && selected.id === target.id) renderCenter();
    if (liveItem?.type === 'announcement' && liveItem.id === target.id) goLive(liveItem, liveIdx, liveFromSet);
  };
  requestAnimationFrame(pv);
}
// elegir una imagen o video que ya está en Medios
function pickFromMedia(cb) {
  const box = document.createElement('div');
  box.innerHTML = `<div class="sub-modal"><div class="modal-box"><h3>Elegir de Medios</h3><div class="grid-media" id="pmG" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr));max-height:60vh;overflow:auto"></div><div class="btns"><button id="pmX">Cancelar</button></div></div></div>`;
  document.body.appendChild(box);
  const g = box.querySelector('#pmG');
  if (!db.media.length) g.innerHTML = '<div class="muted">No hay imágenes ni videos en Medios.</div>';
  for (const m of db.media) {
    const d = document.createElement('div'); d.className = 'thumb';
    d.innerHTML = (m.kind === 'video' ? `<video src="${m.url}#t=1" muted preload="metadata"></video>` : `<img src="${m.url}" loading="lazy">`) + `<div class="nm">${esc(m.name)}</div>`;
    d.onclick = () => { box.remove(); cb(m); };
    g.appendChild(d);
  }
  box.querySelector('#pmX').onclick = () => box.remove();
}

// ---------- Ajustar una imagen o video a la pantalla del proyector ----------
function editMediaFit(m, onSave) {
  if (!m) return;
  const x = { fit: m.fit || 'contain', zoom: m.zoom ?? 100, px: m.px ?? 50, py: m.py ?? 50, loop: m.loop !== false };
  openModal(`<h3>⚙ Ajustar a la pantalla — ${esc(m.name)}</h3>
    <div class="fit-ed">
      <div><div class="fit-prev o-root" id="fPv"></div><div class="muted" id="fInfo" style="margin-top:6px">&nbsp;</div></div>
      <div class="fit-ctl">
        <div class="fit-modes">
          <button data-f="contain"><b>Ajustar</b><small>Se ve completa, con bordes negros si no es 16:9</small></button>
          <button data-f="cover"><b>Llenar pantalla</b><small>Ocupa todo, recorta los bordes</small></button>
          <button data-f="fill"><b>Estirar</b><small>Ocupa todo deformando la imagen</small></button>
        </div>
        <label class="rowl">Zoom <input type="range" id="fZoom" min="100" max="300" step="1"><span id="fZoomV"></span></label>
        <label class="rowl">Horizontal <input type="range" id="fPx" min="0" max="100" step="1"><span id="fPxV"></span></label>
        <label class="rowl">Vertical <input type="range" id="fPy" min="0" max="100" step="1"><span id="fPyV"></span></label>
        ${m.kind === 'video' ? '<label class="chk"><input type="checkbox" id="fLoop"> Repetir el video</label>' : ''}
        <button id="fReset">Volver a como estaba (Ajustar, sin zoom)</button>
        <div class="muted">Lo que ves acá es lo que sale en el proyector y en el retorno.</div>
      </div>
    </div>
    <div class="btns"><button id="fCancel">Cancelar</button><button class="primary" id="fSave">Guardar</button></div>`);
  const draw = () => {
    $$('.fit-modes [data-f]').forEach(b => b.classList.toggle('on', b.dataset.f === x.fit));
    $('#fZoom').value = x.zoom; $('#fPx').value = x.px; $('#fPy').value = x.py;
    $('#fZoomV').textContent = x.zoom + '%'; $('#fPxV').textContent = x.px + '%'; $('#fPyV').textContent = x.py + '%';
    CP.renderMain($('#fPv'), { theme: CP.DEFAULT_THEME, content: { kind: 'media', mediaKind: m.kind, url: m.url, ...x } }, { muted: true });
  };
  $$('.fit-modes [data-f]').forEach(b => b.onclick = () => { x.fit = b.dataset.f; draw(); });
  $('#fZoom').oninput = e => { x.zoom = +e.target.value; draw(); };
  $('#fPx').oninput = e => { x.px = +e.target.value; draw(); };
  $('#fPy').oninput = e => { x.py = +e.target.value; draw(); };
  if ($('#fLoop')) { $('#fLoop').checked = x.loop; $('#fLoop').onchange = e => { x.loop = e.target.checked; }; }
  $('#fReset').onclick = () => { Object.assign(x, { fit: 'contain', zoom: 100, px: 50, py: 50 }); draw(); };
  $('#fCancel').onclick = closeModal;
  $('#fSave').onclick = () => {
    if (onSave) { onSave(x); closeModal(); toast('Ajuste guardado'); return; }
    Object.assign(m, x); save('media'); closeModal(); renderTab();
    if (selected?.type === 'media' && selected.id === m.id) renderCenter();
    if (liveItem?.type === 'media' && liveItem.id === m.id && live.content.kind === 'media') { Object.assign(live.content, fitOf(m), { loop: m.loop !== false }); push(); }
    toast('Ajuste guardado');
  };
  // aviso del formato real del archivo
  const probe = m.kind === 'video' ? document.createElement('video') : new Image();
  const done = () => {
    const w = probe.videoWidth || probe.naturalWidth, h = probe.videoHeight || probe.naturalHeight; if (!w || !h) return;
    const r = w / h, name = Math.abs(r - 16 / 9) < 0.03 ? '16:9 (ideal)' : Math.abs(r - 4 / 3) < 0.03 ? '4:3' : r < 1 ? 'vertical' : Math.abs(r - 1) < 0.03 ? 'cuadrada' : r.toFixed(2) + ':1';
    $('#fInfo') && ($('#fInfo').textContent = `Archivo: ${w}×${h} · formato ${name}` + (name.startsWith('16:9') ? '' : ' — elegí Ajustar o Llenar pantalla según cómo se lea mejor.'));
  };
  if (m.kind === 'video') { probe.preload = 'metadata'; probe.onloadedmetadata = done; } else probe.onload = done;
  probe.src = m.url;
  requestAnimationFrame(draw);
}

// ---------- Clic derecho ----------
function ctxMenu(e, items) {
  e.preventDefault(); e.stopPropagation();
  let m = $('#ctxMenu'); if (!m) { m = document.createElement('div'); m.id = 'ctxMenu'; document.body.appendChild(m); }
  m.innerHTML = items.map((it, i) => it === '-' ? '<div class="sep"></div>' : `<button data-i="${i}" ${it[2] ? 'class="danger"' : ''}>${it[0]}</button>`).join('');
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(e.clientX, innerWidth - r.width - 6) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - r.height - 6) + 'px';
  m.onclick = ev => { const b = ev.target.closest('button[data-i]'); if (!b) return; m.hidden = true; items[+b.dataset.i][1](); };
}
document.addEventListener('pointerdown', e => { const m = $('#ctxMenu'); if (m && !m.hidden && !e.target.closest('#ctxMenu')) m.hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ctxMenu') && !$('#ctxMenu').hidden) $('#ctxMenu').hidden = true; }, true);
function dupItem(list, x, key) { const c = JSON.parse(JSON.stringify(x)); c.id = uid(); c[key] = (c[key] || '') + ' (copia)'; return c; }
// “Editar” para cualquier tipo de ítem (canción, anuncio, medio, lista, contador, texto, Biblia)
function editItemFor(it, setIdx = -1) {
  if (!it) return null;
  if (it.type === 'song' && findSong(it.id)) return ['✎ Editar canción', () => editSong(findSong(it.id))];
  if (it.type === 'announcement' && findAnn(it.id)) return ['✎ Editar anuncio', () => editAnn(findAnn(it.id))];
  if (it.type === 'media' && findMedia(it.id)) return ['⚙ Ajustar a la pantalla…', () => editMediaFit(findMedia(it.id))];
  if (it.type === 'songlist') return ['✎ Editar lista de canciones', () => editSongList(it, setIdx)];
  if (it.type === 'countdown') return ['✎ Editar contador', async () => {
    const t = await askText('Editar contador', 'Título (ej.: Comenzamos en)', it.title || ''); if (t === null) return;
    const m = await askText('Editar contador', 'Minutos (o una hora, ej.: 19:30)', it.until || String(it.minutes || 5)); if (m === null) return;
    it.title = t; if (/^\d{1,2}:\d{2}$/.test(m.trim())) { it.until = m.trim(); delete it.minutes; } else { it.minutes = Math.max(1, +m || 5); delete it.until; }
    save('setlists'); renderSetlist(); if (sameItem(liveItem, it)) goLive(it, 0, liveFromSet);
  }];
  if (it.type === 'text') return ['✎ Editar texto', async () => { const t = await askText('Editar texto', 'Texto', it.text || ''); if (t === null) return; it.text = t; save('setlists'); renderSetlist(); if (sameItem(liveItem, it)) goLive(it, 0, liveFromSet); }];
  if (it.type === 'bible') return ['📖 Abrir en la Biblia', async () => { const b = await primaryBible(); if (!b) return; const bi = b.books.findIndex(k => k.num === it.bookNum); if (bi >= 0) { bnav.book = bi; bnav.chapter = it.chapter; bnav.verse = it.from ?? 0; } tab = 'bible'; document.querySelector('[data-tab=bible]')?.click(); }];
  return null;
}
// inPicker: el menú se abrió desde la ventana “Elegir tema” → la ventana queda abierta y se actualiza
function themeMenu(e, t, inPicker = false) {
  const refresh = () => { renderThemeStrip(); if (tab === 'themes') renderTab(); if (inPicker) pickThemeModal(); };
  ctxMenu(e, [['✔ Usar para todo', () => { setGlobalTheme(t.id); if (inPicker) closeModal2(); }],
    ['✎ Editar tema', () => { if (inPicker) closeModal2(); editTheme(t); }],
    ['⧉ Duplicar', () => { const c = { ...JSON.parse(JSON.stringify(t)), id: uid(), name: t.name + ' (copia)' }; db.themes.push(c); save('themes'); refresh(); }],
    ['✎ Renombrar', async () => { const n = await askText('Renombrar tema', 'Nombre', t.name); if (n) { t.name = n; save('themes'); } if (inPicker) pickThemeModal(); else refresh(); }], '-',
    ['🗑 Borrar tema', () => { if (db.themes.length > 1 && confirm('¿Borrar el tema “' + t.name + '”?')) { db.themes = db.themes.filter(x => x !== t); save('themes'); refresh(); } }, 1]]);
}
function itemMenu(e, it) {
  const L = [['▶ Al aire', () => goLive(it, 0)], ['👁 Ver diapositivas', () => selectItem(it)], ['＋ Agregar al culto', () => addToSet(it)]];
  if (it.type === 'song') { const so = findSong(it.id); if (so) L.push('-', ['✎ Editar canción', () => editSong(so)], ['⧉ Duplicar', () => { db.songs.push(dupItem(db.songs, so, 'title')); save('songs'); renderTab(); }], ['🗑 Borrar canción', () => { if (confirm('¿Borrar “' + so.title + '”?')) { db.songs = db.songs.filter(x => x !== so); save('songs'); renderTab(); } }, 1]); }
  if (it.type === 'media') { const m = findMedia(it.id); if (m) L.push('-', ['⚙ Ajustar a la pantalla…', () => editMediaFit(m)], ['🗑 Quitar de Medios', () => { if (confirm('¿Quitar de la biblioteca?')) { db.media = db.media.filter(x => x !== m); save('media'); renderTab(); } }, 1]); }
  if (it.type === 'announcement') { const a = findAnn(it.id); if (a) L.push('-', ['✎ Editar anuncio', () => editAnn(a)], ...(a.image ? [['⚙ Ajustar la imagen…', () => editAnnFit(a)]] : []), ['⧉ Duplicar', () => { db.announcements.push(dupItem(db.announcements, a, 'title')); save('announcements'); renderTab(); }], ['🗑 Borrar anuncio', () => delAnn(a), 1]); }
  if (['songlist', 'countdown', 'text', 'bible'].includes(it.type) && editItemFor(it)) L.push('-', editItemFor(it));
  if (it.type === 'pres') { const p = findPres(it.id); if (p) L.push('-', ['🗑 Quitar presentación', () => { if (confirm('¿Quitar presentación?')) { db.presentations = db.presentations.filter(x => x !== p); save('presentations'); renderTab(); } }, 1]); }
  ctxMenu(e, L);
}

// ---------- Contadores ----------
function tabCd(body) {
  const opts = db.themes.map(t => `<option value="${t.id}" ${t.id === S().main.countdownTheme ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  body.innerHTML = `<div class="cd-theme"><span class="muted">Tema / fondo del contador:</span><select id="cdTheme"><option value="">El tema general</option>${opts}</select></div>
    <div class="muted">Clic: al aire · ＋: al culto. El temporizador del retorno está a la derecha (⏱ Retorno).</div>
    <div class="cd-quick" id="cdQuick"></div>
    <div class="panel-title" style="padding-left:0">PERSONALIZADO</div>
    <div class="form" style="grid-template-columns:100px 1fr">
      <label>Título</label><input id="cdTitle" placeholder="Ej: Comenzamos en">
      <label>Minutos</label><input id="cdMin" type="number" min="1" value="5">
      <label>o hasta la hora</label><input id="cdUntil" type="time">
    </div>
    <div class="toolbar"><button id="cdGo" style="flex:1" class="primary">▶ Al aire</button><button id="cdAdd" style="flex:1">＋ Al culto</button></div>`;
  const q = $('#cdQuick');
  for (const min of [1, 2, 3, 5, 10, 15]) {
    const it = { type: 'countdown', minutes: min, title: '' };
    const w = document.createElement('div'); w.className = 'toolbar';
    const b1 = btn(min + ' min', () => goLive(it, 0)); b1.style.flex = '1';
    w.append(b1, btn('＋', () => addToSet(it)));
    q.appendChild(w);
  }
  $('#cdTheme').onchange = e => { S().main.countdownTheme = e.target.value; save('settings'); if (liveItem?.type === 'countdown') push(); };
  const custom = () => ({ type: 'countdown', title: $('#cdTitle').value.trim(), minutes: +$('#cdMin').value || 5, until: $('#cdUntil').value || '' });
  $('#cdGo').onclick = () => goLive(custom(), 0);
  $('#cdAdd').onclick = () => addToSet(custom());
}

// ---------- Temas ----------
function tabThemes(body) {
  const gens = genBackgrounds();
  body.innerHTML = `<div class="toolbar"><button id="thNew">＋ Nuevo tema</button><button id="bdNew" class="primary" title="Crear un fondo animado propio (haces de luz, partículas, estrellas, ondas…)">✨ Crear fondo</button><button id="bdFree" title="Páginas con fondos en movimiento gratis para iglesias">⬇ Fondos gratis</button></div>
    <div class="muted">Clic para editar. ⭐ = tema por defecto de las canciones.</div><div class="grid-media" id="thGrid"></div>
    ${gens.length ? `<div class="th-sub">✨ Fondos creados <span class="muted">· clic para editar, clic derecho para más</span></div><div class="grid-media" id="bdGrid"></div>` : ''}`;
  $('#bdNew').onclick = () => openBackdropEditor();
  $('#bdFree').onclick = e => { const go = u => window.api.openExternal(u);
    ctxMenu(e, [['Life.Church Open · loops gratis (1080p y 4K)', () => go('https://open.life.church/')], ['Church Motion Graphics · fondos gratis', () => go('https://www.churchmotiongraphics.com/')], ['Pixabay · videos de fondo worship', () => go('https://pixabay.com/videos/search/worship%20background/')], ['Pexels · videos abstractos', () => go('https://www.pexels.com/search/videos/abstract%20background/')],
      '-', ['Después de bajarlos: arrastralos a Medios o tocá Importar', () => { tab = 'media'; document.querySelector('[data-tab=media]')?.click(); }]]); };
  if (gens.length) {
    const gg = $('#bdGrid');
    for (const b of gens) {
      const d = document.createElement('div'); d.className = 'thumb'; d.title = b.name + ' · clic para editar';
      d.innerHTML = `<div class="pv"><img src="${b.thumb || ''}" style="width:100%;height:100%;object-fit:cover"></div><div class="nm">${esc(b.name)}</div>`;
      d.onclick = () => openBackdropEditor(b);
      d.oncontextmenu = e => ctxMenu(e, [['✎ Editar fondo', () => openBackdropEditor(b)],
        ['🎨 Crear un tema con este fondo', () => { const base = findTheme(currentThemeId()) || db.themes[0]; const t = { ...JSON.parse(JSON.stringify(base)), id: uid(), name: b.name, bg: { kind: 'gen', spec: b.spec, name: b.name, genId: b.id, opacity: 100 } }; db.themes.push(t); save('themes'); setGlobalTheme(t.id); renderTab(); toast('Tema “' + b.name + '” creado y en uso'); }],
        ['🎬 Exportar como video…', () => exportBackdropVideo({ kind: 'gen', spec: b.spec, name: b.name }, d)],
        ['⧉ Duplicar', () => { db.backgrounds.push({ ...JSON.parse(JSON.stringify(b)), id: uid(), name: b.name + ' (copia)' }); save('backgrounds'); renderTab(); }], '-',
        ['🗑 Borrar fondo', () => { if (confirm('¿Borrar el fondo “' + b.name + '”? Los temas que lo usan lo conservan.')) { db.backgrounds = db.backgrounds.filter(x => x !== b); save('backgrounds'); renderTab(); } }, 1]]);
      gg.appendChild(d);
    }
  }
  const g = $('#thGrid');
  for (const t of db.themes) {
    const d = document.createElement('div'); d.className = 'thumb';
    d.title = t.name + ' · clic para editar, clic derecho para más opciones';
    d.innerHTML = `<div class="pv"></div><div class="nm">${S().main.defaultTheme === t.id ? '⭐ ' : ''}${esc(t.name.replace(/^Tema \d+ · /, ''))}</div><div class="acts"></div>`;
    d.querySelector('.acts').append(btn('⭐', () => { S().main.defaultTheme = t.id; save('settings'); renderTab(); push(); }), btn('⧉', () => { const c = { ...JSON.parse(JSON.stringify(t)), id: uid(), name: t.name + ' (copia)' }; db.themes.push(c); save('themes'); renderTab(); }), btn('🗑', () => { if (db.themes.length > 1 && confirm('¿Borrar tema?')) { db.themes = db.themes.filter(x => x !== t); save('themes'); renderTab(); } }));
    d.onclick = () => editTheme(t);
    d.oncontextmenu = e => themeMenu(e, t);
    g.appendChild(d);
    requestAnimationFrame(() => CP.renderMain(d.querySelector('.pv'), { theme: t, content: { kind: 'text', text: 'Cuán grande es Él' } }, { thumb: true }));
  }
  $('#thNew').onclick = () => { const t = { ...JSON.parse(JSON.stringify(CP.DEFAULT_THEME)), id: uid(), name: 'Tema ' + (db.themes.length + 1) }; db.themes.push(t); save('themes'); editTheme(t); };
}

const BASE_FONTS = ['Montserrat, Segoe UI, Arial, sans-serif', 'Segoe UI, Arial, sans-serif', 'Arial, sans-serif', 'Helvetica Neue, Arial, sans-serif', 'Calibri, sans-serif', 'Verdana, sans-serif', 'Trebuchet MS, sans-serif', 'Georgia, serif', 'Times New Roman, serif', 'Impact, sans-serif', 'Futura, sans-serif', 'Avenir Next, sans-serif'];
async function fontList() {
  if (localFonts === null) {
    localFonts = [];
    try { if (window.queryLocalFonts) { const f = await window.queryLocalFonts(); localFonts = [...new Set(f.map(x => x.family))].sort(); } } catch {}
  }
  return [...S().fonts.map(f => `"${f.family}"`), ...BASE_FONTS, ...localFonts.map(f => `"${f}"`)];
}

async function editTheme(t) {
  const th = CP.fullTheme(t);
  const fonts = await fontList();
  let ttab = 'font';
  openModal(`<div class="th-top">
      <div class="th-bgbox"><span class="muted" style="grid-column:1/3;text-align:center">Fondo</span>
        <button id="tBg">Cambiar…</button><span id="tBgName" class="muted"></span>
        <label class="muted">Opacidad</label><input type="number" id="tBgOp" min="0" max="100" style="width:70px">
      </div>
      <div class="th-panel">
        <div class="mtabs">${[['font', 'Fuente / Alinear'], ['flow', '✨ Modo de letra'], ['fx', 'Efecto'], ['box', 'Color de fondo'], ['outline', 'Contorno'], ['opts', 'Ajustes']].map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</div>
        <div data-p="font" class="th-row">
          <select id="tFont" style="width:230px">${fonts.map(f => `<option value='${esc(f)}' ${f === th.font ? 'selected' : ''}>${esc(f.replace(/"/g, '').split(',')[0])}</option>`).join('')}</select>
          <button id="tFontImp" title="Importar archivo .ttf / .otf">＋ Fuente</button>
          <input type="color" id="tColor"><label>Tamaño <input type="number" id="tSize" min="2" max="30" step="0.5"> %</label>
          <span class="seg"><button id="tBold"><b>B</b></button><button id="tItal"><i>I</i></button></span>
          <label>Interlineado <input type="number" id="tLh" min="0.8" max="2.5" step="0.05"></label>
          <label>Espaciado <input type="number" id="tLs" min="-10" max="40" step="1"></label>
          <span class="seg" id="tAlign">${[['left', '⇤'], ['center', '↔'], ['right', '⇥'], ['justify', '☰']].map(([v, l]) => `<button data-a="${v}">${l}</button>`).join('')}</span>
          <span class="seg" id="tVal">${[['top', '⤒'], ['center', '↕'], ['bottom', '⤓']].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</span>
        </div>
        <div data-p="flow" class="th-row">
          <span class="seg" id="tFlow"><button data-fl="0">Diapositivas clásicas</button><button data-fl="1">Letra desplazable (estilo Spotify)</button></span>
          <label>Diseño <select id="tFlS"><option value="minimal">Minimal</option><option value="spotify">Spotify</option><option value="cine">Cine (concierto)</option></select></label>
          <label>Avanzar <select id="tFlU"><option value="line">línea por línea</option><option value="stanza">por estrofa</option></select></label>
          <label>Línea actual <input type="color" id="tFlA"></label>
          <label>Las demás <input type="number" id="tFlD" min="5" max="80"> %</label>
          <label>Altura <input type="number" id="tFlP" min="20" max="80"> %</label>
        </div>
        <div data-p="fx" class="th-row"><label><input type="checkbox" id="tSh"> Sombra</label><input type="color" id="tShC"><label>Difuminado <input type="number" id="tShB" min="0" max="60"></label><label>X <input type="number" id="tShX" min="-30" max="30"></label><label>Y <input type="number" id="tShY" min="-30" max="30"></label></div>
        <div data-p="box" class="th-row"><label><input type="checkbox" id="tBox"> Caja detrás del texto</label><input type="color" id="tBoxC"><label>Opacidad <input type="number" id="tBoxO" min="0" max="100"> %</label></div>
        <div data-p="outline" class="th-row"><label><input type="checkbox" id="tOl"> Contorno</label><input type="color" id="tOlC"><label>Grosor <input type="number" id="tOlW" min="0" max="12" step="0.5"></label></div>
        <div data-p="opts" class="th-row"><label><input type="checkbox" id="tUp"> MAYÚSCULAS</label><label>Márgenes % ↑ <input type="number" id="tMt" min="0" max="45"></label><label>→ <input type="number" id="tMr" min="0" max="45"></label><label>↓ <input type="number" id="tMb" min="0" max="45"></label><label>← <input type="number" id="tMl" min="0" max="45"></label></div>
      </div>
      <div class="th-save"><input id="tName" style="text-align:center"><button class="primary" id="tSave">💾 Guardar</button><button id="tCancel">Cancelar</button></div>
    </div>
    <div class="th-preview"><div class="pv" id="tPv"></div></div>`, 'full');
  const f = id => document.getElementById(id);
  const set = () => {
    f('tName').value = th.name; f('tBgOp').value = th.bg.opacity ?? 100; f('tColor').value = th.color; f('tSize').value = th.size;
    f('tLh').value = th.lineHeight; f('tLs').value = th.letterSpacing; f('tBold').classList.toggle('on', th.bold); f('tItal').classList.toggle('on', th.italic);
    $$('#tAlign button').forEach(b => b.classList.toggle('on', b.dataset.a === th.align)); $$('#tVal button').forEach(b => b.classList.toggle('on', b.dataset.v === th.valign));
    f('tSh').checked = th.shadow.on; f('tShC').value = th.shadow.color; f('tShB').value = th.shadow.blur; f('tShX').value = th.shadow.x; f('tShY').value = th.shadow.y;
    f('tBox').checked = th.box.on; f('tBoxC').value = th.box.color; f('tBoxO').value = th.box.opacity;
    f('tOl').checked = th.outline.on; f('tOlC').value = th.outline.color; f('tOlW').value = th.outline.width;
    f('tUp').checked = th.upper; f('tMt').value = th.margin.t; f('tMr').value = th.margin.r; f('tMb').value = th.margin.b; f('tMl').value = th.margin.l;
    f('tBgName').textContent = bgLabel(th.bg);
    $$('#tFlow button').forEach(b => b.classList.toggle('on', (b.dataset.fl === '1') === !!th.flow.on));
    f('tFlS').value = th.flow.style; f('tFlU').value = th.flow.unit; f('tFlA').value = th.flow.accent; f('tFlD').value = th.flow.dim; f('tFlP').value = th.flow.pos;
    ['tFlS', 'tFlU', 'tFlA', 'tFlD', 'tFlP'].forEach(id => f(id).disabled = !th.flow.on);
  };
  const read = () => {
    th.name = f('tName').value; th.bg.opacity = +f('tBgOp').value; th.font = f('tFont').value; th.color = f('tColor').value; th.size = +f('tSize').value;
    th.lineHeight = +f('tLh').value; th.letterSpacing = +f('tLs').value;
    th.shadow = { on: f('tSh').checked, color: f('tShC').value, blur: +f('tShB').value, x: +f('tShX').value, y: +f('tShY').value };
    th.box = { on: f('tBox').checked, color: f('tBoxC').value, opacity: +f('tBoxO').value };
    th.outline = { on: f('tOl').checked, color: f('tOlC').value, width: +f('tOlW').value };
    th.upper = f('tUp').checked; th.margin = { t: +f('tMt').value, r: +f('tMr').value, b: +f('tMb').value, l: +f('tMl').value };
    th.flow = { ...th.flow, style: f('tFlS').value, unit: f('tFlU').value, accent: f('tFlA').value, dim: +f('tFlD').value, pos: +f('tFlP').value };
  };
  const FL_DEMO = ['Cuán grande es Él', 'Que primero nos amó', 'Mi Salvador y Rey', 'Por siempre cantaré', 'Su amor no tiene fin', 'Aleluya'];
  const pv = () => {
    const el = f('tPv');
    if (th.flow.on) { if (!el._flowPv) { el._init = false; el.innerHTML = ''; el._flowPv = true; } CP.renderMain(el, { theme: th, trans: 300, content: { kind: 'text', text: FL_DEMO[2], flow: { items: FL_DEMO, idx: el._fi ?? 2 } } }, { muted: true }); return; }
    el._flowPv = false; el._init = false; el.innerHTML = ''; CP.renderMain(el, { theme: th, content: { kind: 'text', text: 'Prueba de fuente\nAa Bb Cc Çç Xx Yy Zz\n1 2 3 4 5 6 7 8 9 0\nÁá Éé Íí Óó Úú Ññ' } }, { muted: true });
  };
  // en la vista previa del modo desplazable la línea actual avanza sola, para ver la transición
  const flTimer = setInterval(() => { const el = f('tPv'); if (!el) return clearInterval(flTimer); if (th.flow.on) { el._fi = ((el._fi ?? 2) + 1) % FL_DEMO.length; pv(); } }, 1600);
  const tabs = () => { $$('.th-panel .mtabs button').forEach(b => b.classList.toggle('on', b.dataset.t === ttab)); $$('.th-panel [data-p]').forEach(p => p.style.display = p.dataset.p === ttab ? '' : 'none'); };
  set(); tabs(); pv();
  $$('.th-panel .mtabs button').forEach(b => b.onclick = () => { ttab = b.dataset.t; tabs(); });
  $('#modalBox').querySelectorAll('input,select').forEach(el => el.addEventListener('input', () => { read(); pv(); }));
  f('tBold').onclick = () => { th.bold = !th.bold; set(); pv(); };
  f('tItal').onclick = () => { th.italic = !th.italic; set(); pv(); };
  $$('#tAlign button').forEach(b => b.onclick = () => { th.align = b.dataset.a; set(); pv(); });
  $$('#tFlow button').forEach(b => b.onclick = () => { th.flow.on = b.dataset.fl === '1'; set(); pv(); });
  $$('#tVal button').forEach(b => b.onclick = () => { th.valign = b.dataset.v; set(); pv(); });
  f('tBg').onclick = () => pickBackground(bg => { if (bg) { th.bg = { ...bg, opacity: th.bg.opacity ?? 100 }; set(); pv(); } }, true);
  f('tFontImp').onclick = async () => {
    const nf = await window.api.importFonts();
    if (!nf.length) return;
    for (const x of nf) if (!S().fonts.find(y => y.family === x.family)) S().fonts.push(x);
    save('settings'); CP.ensureFonts(S().fonts);
    const sel = f('tFont');
    for (const x of nf) sel.insertAdjacentHTML('afterbegin', `<option value='"${esc(x.family)}"'>${esc(x.family)}</option>`);
    sel.value = `"${nf[0].family}"`; read(); pv(); toast('Fuente agregada');
  };
  f('tCancel').onclick = closeModal;
  f('tSave').onclick = () => { read(); Object.assign(t, JSON.parse(JSON.stringify(th))); save('themes'); closeModal(); if (tab === 'themes') renderTab(); renderCenter(); renderThemeStrip?.(); relive(); toast('Tema guardado'); };
}
const bgLabel = bg => !bg ? '—' : bg.kind === 'gen' ? '✨ ' + (bg.name || 'Fondo creado') : bg.kind === 'color' ? 'Color' : bg.kind === 'transparent' ? 'Transparente' : bg.kind === 'none' ? 'Ninguno' : (bg.name || (bg.kind === 'video' ? 'Video' : 'Imagen'));

// Selector de fondo (estilo Holyrics): Mis imágenes · Mis videos · Color · Transparente
async function addBackgrounds(list) {
  const out = [];
  for (const f of list) if (f.kind === 'image' || f.kind === 'video') { const b = { id: uid(), name: f.name, kind: f.kind, url: f.url }; db.backgrounds.push(b); out.push(b); }
  save('backgrounds'); return out;
}
function pickBackground(cb, second = false) {
  let btab = 'image';
  const open = second ? openModal2 : openModal, close = second ? closeModal2 : closeModal;
  open(`<h3>Fondo del tema</h3><div class="muted" style="margin:-6px 0 8px">Estos fondos son solo para temas (detrás de la letra). Lo que querés pasar como imagen o video a la iglesia va en Medios.</div><div class="mtabs" id="bgTabs">
    <button data-k="image">Fondos: imágenes (${db.backgrounds.filter(m => m.kind === 'image').length})</button><button data-k="video">Fondos: videos (${db.backgrounds.filter(m => m.kind === 'video').length})</button><button data-k="gen">✨ Creados (${db.backgrounds.filter(m => m.kind === 'gen').length})</button><button data-k="color">Color</button><button data-k="transparent">Transparente</button></div>
    <div id="bgBody" style="flex:1;overflow:auto;min-height:340px"></div>
    <div class="btns"><button id="bgCancel">Cancelar</button></div>`);
  const draw = () => {
    $$('#bgTabs button').forEach(b => b.classList.toggle('on', b.dataset.k === btab));
    const body = $('#bgBody');
    if (btab === 'color') {
      body.innerHTML = `<div class="toolbar" style="max-width:340px"><input type="color" id="bgC" value="#000000" style="width:80px;height:50px"><button class="primary" id="bgCok">Usar este color</button></div>
        <div class="grid-media" style="grid-template-columns:repeat(8,1fr);margin-top:12px">${['#000000', '#0d2a52', '#1b1b1b', '#3b0a0a', '#0b3b2a', '#2b1a4a', '#ececec', '#ffffff'].map(c => `<div class="thumb" data-c="${c}" style="background:${c}"></div>`).join('')}</div>`;
      $('#bgCok').onclick = () => { close(); cb({ kind: 'color', color: $('#bgC').value }); };
      body.querySelectorAll('[data-c]').forEach(d => d.onclick = () => { close(); cb({ kind: 'color', color: d.dataset.c }); });
      return;
    }
    if (btab === 'gen') {
      body.innerHTML = `<div class="grid-media" style="grid-template-columns:repeat(5,1fr)" id="bgGen"></div>`;
      const gg = $('#bgGen');
      const nw = document.createElement('div'); nw.className = 'drop'; nw.innerHTML = '✨ Crear un fondo nuevo';
      nw.onclick = () => openBackdropEditor(null, bg => { close(); cb(bg); });
      for (const b of db.backgrounds.filter(x => x.kind === 'gen')) {
        const d = document.createElement('div'); d.className = 'thumb';
        d.innerHTML = `<img src="${b.thumb || ''}"><div class="nm">✨ ${esc(b.name)}</div><div class="acts"></div>`;
        d.querySelector('.acts').append(btn('✎', () => openBackdropEditor(b, bg => { close(); cb(bg); })));
        d.onclick = e => { if (e.target.closest('.acts')) return; close(); cb({ kind: 'gen', spec: JSON.parse(JSON.stringify(b.spec)), name: b.name, genId: b.id }); };
        gg.appendChild(d);
      }
      gg.appendChild(nw);
      return;
    }
    if (btab === 'transparent') { body.innerHTML = `<div class="muted">Sin fondo (útil para OBS / transmisión).</div><button class="primary" id="bgT">Usar transparente</button>`; $('#bgT').onclick = () => { close(); cb({ kind: 'transparent' }); }; return; }
    body.innerHTML = `<div class="grid-media" style="grid-template-columns:repeat(5,1fr)" id="bgGrid"></div>`;
    const g = $('#bgGrid');
    for (const m of db.backgrounds.filter(x => x.kind === btab)) {
      const d = document.createElement('div'); d.className = 'thumb';
      d.innerHTML = (m.kind === 'video' ? `<video src="${m.url}#t=1" muted preload="metadata"></video>` : `<img src="${m.url}" loading="lazy">`) + `<div class="nm">${esc(m.name)}</div><div class="acts"></div>`;
      d.querySelector('.acts').append(btn('🗑', () => { db.backgrounds = db.backgrounds.filter(x => x !== m); save('backgrounds'); draw(); }));
      d.onclick = () => { close(); cb({ kind: m.kind, url: m.url, name: m.name }); };
      g.appendChild(d);
    }
    const drop = document.createElement('div'); drop.className = 'drop'; drop.textContent = 'Clic para elegir un archivo o arrastralo acá';
    drop.onclick = async () => { await addBackgrounds(await window.api.importMedia(btab)); draw(); };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = async e => { e.preventDefault(); await addBackgrounds(await window.api.importPaths([...e.dataTransfer.files].map(f => window.api.pathForFile(f)))); draw(); };
    g.appendChild(drop);
  };
  $$('#bgTabs button').forEach(b => b.onclick = () => { btab = b.dataset.k; draw(); });
  $('#bgCancel').onclick = () => { close(); cb(null); };
  draw();
}

// ---------- Editor de canciones (estilo Holyrics) ----------
function editSong(song) {
  const s = song ? JSON.parse(JSON.stringify(song)) : { id: uid(), title: '', artist: '', note: '', author: '', copyright: '', key: '', text: '', themeId: '', bg: null, titleSlide: null };
  let view = 'public', strip = 'theme';
  openModal(`<div class="se">
    <div class="se-left">
      <div class="se-tools"><button class="primary" id="eSave">💾 Guardar</button><button id="eCancel">Cancelar</button><span class="grow"></span>
        <button id="eTrDown" title="Bajar medio tono">♭ −½</button><button id="eTrUp" title="Subir medio tono">♯ +½</button></div>
      <div class="fld"><small>Título</small><input id="eTitle" value="${esc(s.title)}"></div>
      <div class="fld2"><div class="fld"><small>Artista</small><input id="eArtist" value="${esc(s.artist || '')}"></div><div class="fld"><small>Tono</small><input id="eKey" value="${esc(s.key || '')}"></div></div>
      <div class="fld2"><div class="fld"><small>Autor</small><input id="eAuthor" value="${esc(s.author || '')}"></div><div class="fld"><small>Copyright</small><input id="eCopy" value="${esc(s.copyright || '')}"></div></div>
      <div class="fld"><small>Nota</small><input id="eNote" value="${esc(s.note || '')}"></div>
      <textarea id="eText" spellcheck="false" placeholder="Pegá o escribí la letra.

Una línea en blanco = nueva diapositiva.
Los acordes van en su propia línea, arriba de la letra:

Do              Re
Que primero nos amó
Sol
Cuán bello es">${esc(s.text)}</textarea>
    </div>
    <div class="se-right">
      <div class="se-rtop"><span class="muted">Vista:</span><span class="seg"><button data-view="public">Público</button><button data-view="stage">Retorno (acordes)</button></span>
        <label class="chk" style="padding:0"><input type="checkbox" id="eTS"> Diapositiva de título</label><span class="grow"></span><span class="muted" id="eCount"></span></div>
      <div class="se-pv" id="ePv"></div>
      <div class="se-strip"><div class="stabs"><button data-s="theme">Tema</button><button data-s="image">Fondos: imágenes</button><button data-s="video">Fondos: videos</button><button data-s="none">Quitar fondo</button></div><div class="items" id="eStrip"></div>
        <div class="own"><label class="chk"><input type="checkbox" id="eOwn"> <b>Fondo propio fijo</b></label><div class="muted">Activado: esta canción siempre sale con su tema y fondo, aunque cambies el tema general o el fondo en vivo. Desactivado: usa el tema que elijas en la tira de temas.</div></div></div>
    </div></div>`, 'full');
  const ta = $('#eText');
  ta.value = inlineToLines(ta.value);
  $('#eTS').checked = s.titleSlide ?? S().general.titleSlide;
  const pv = () => {
    s.title = $('#eTitle').value;
    const slides = parseSong(ta.value, { title: $('#eTS').checked ? s.title : '' });
    const box = $('#ePv'); box.innerHTML = '';
    $('#eCount').textContent = slides.length + ' diapositivas';
    const it = { type: 'song', id: '__edit' };
    const theme = (s.ownOn && findTheme(s.themeId)) || themeFor(null);
    slides.forEach((sl, i) => {
      const d = document.createElement('div'); d.className = 'slide';
      d.innerHTML = `<div class="lab" style="background:${sectionColor(sl.label)}"><span>${esc(sl.label || '—')}</span><span>${slideNum(slides, i)}</span></div><div class="pv"></div>`;
      box.appendChild(d);
      const el = d.querySelector('.pv');
      if (view === 'public') CP.renderMain(el, { theme, bgOverride: s.ownOn ? s.bg : null, content: { kind: 'text', text: sl.text } }, { thumb: true });
      else CP.renderStage(el, { content: { kind: 'text', text: sl.text, rows: sl.rows, label: sl.label } }, { ...S().stage, showNext: false, showTimer: false, showClock: false });
    });
    void it;
    $$('.se-rtop [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  };
  const drawStrip = () => {
    $$('.se-strip [data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === strip));
    const box = $('#eStrip'); box.innerHTML = '';
    if (strip === 'none') { s.bg = null; box.innerHTML = '<span class="muted" style="align-self:center">Sin imagen ni video propio: usa el fondo de su tema.</span>'; pv(); return; }
    const items = strip === 'theme' ? [{ id: '', name: 'Por defecto' }, ...db.themes] : db.backgrounds.filter(m => m.kind === strip);
    for (const x of items) {
      const d = document.createElement('div');
      const isSel = strip === 'theme' ? (s.themeId || '') === x.id : s.bg?.url === x.url;
      d.className = 'it' + (isSel ? ' sel' : '');
      d.innerHTML = `<div class="thumb"><div class="pv"></div></div>${esc(x.name)}`;
      box.appendChild(d);
      const el = d.querySelector('.pv');
      if (strip === 'theme') CP.renderMain(el, { theme: findTheme(x.id) || themeFor(null), content: { kind: 'text', text: 'Aa Bb' } }, { thumb: true });
      else CP.setMedia(el, { kind: x.kind, url: x.url }, { thumb: true });
      d.onclick = () => { if (strip === 'theme') s.themeId = x.id; else s.bg = { kind: x.kind, url: x.url, name: x.name }; if (x.id !== '' || strip !== 'theme') { s.ownOn = true; $('#eOwn').checked = true; } drawStrip(); pv(); };
    }
    if (strip !== 'theme') { const add = document.createElement('div'); add.className = 'it'; add.innerHTML = '<div class="thumb drop" style="aspect-ratio:16/9">＋</div>Agregar fondo'; add.onclick = async () => { const nb = await addBackgrounds(await window.api.importMedia(strip)); if (nb[0]) { s.bg = { kind: nb[0].kind, url: nb[0].url, name: nb[0].name }; s.ownOn = true; $('#eOwn').checked = true; } drawStrip(); pv(); }; box.appendChild(add); }
  };
  let t; ta.oninput = () => { clearTimeout(t); t = setTimeout(pv, 200); };
  $('#eOwn').checked = !!s.ownOn;
  $('#eOwn').onchange = e => { s.ownOn = e.target.checked; pv(); };
  $('#eTitle').oninput = pv; $('#eTS').onchange = pv;
  $$('.se-rtop [data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; pv(); });
  $$('.se-strip [data-s]').forEach(b => b.onclick = () => { strip = b.dataset.s; drawStrip(); });
  $('#eTrUp').onclick = () => { ta.value = CP.transposeText(ta.value, 1); pv(); };
  $('#eTrDown').onclick = () => { ta.value = CP.transposeText(ta.value, -1); pv(); };
  ta.onkeydown = e => { if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); } };
  $('#eCancel').onclick = closeModal;
  $('#eSave').onclick = () => {
    Object.assign(s, { title: $('#eTitle').value.trim() || 'Sin título', artist: $('#eArtist').value.trim(), key: $('#eKey').value.trim(), author: $('#eAuthor').value.trim(), copyright: $('#eCopy').value.trim(), note: $('#eNote').value.trim(), text: inlineToLines(ta.value), titleSlide: $('#eTS').checked });
    if (song) Object.assign(song, s); else db.songs.push(s);
    save('songs'); closeModal(); renderTab(); renderSetlist();
    if (selected?.type === 'song' && selected.id === s.id) renderCenter(); else if (!song) selectItem({ type: 'song', id: s.id });
    if (liveItem?.type === 'song' && liveItem.id === s.id) goLive(liveItem, liveIdx, liveFromSet);
    toast('Canción guardada');
  };
  pv(); drawStrip();
  setTimeout(() => (song ? ta : $('#eTitle')).focus(), 50);
}

// Lista de canciones del servicio: todos los títulos en una sola imagen
function editSongList(item, fromSet = -1) {
  const it = item ? JSON.parse(JSON.stringify(item)) : { type: 'songlist', title: 'Canciones de hoy', songIds: [], numbered: true };
  let q = '';
  openModal(`<h3>📋 Lista de canciones</h3>
    <div class="split" style="flex:1;min-height:0">
      <div style="display:flex;flex-direction:column;gap:8px;min-height:0">
        <div class="form" style="grid-template-columns:110px 1fr"><label>Título</label><input id="slTitle"><label>Opciones</label><label class="chk" style="padding:0"><input type="checkbox" id="slNum"> Numerar</label></div>
        <div class="toolbar"><input id="slQ" placeholder="Buscar canción…"><button id="slFromSet" title="Usar las canciones que están en el culto">⤵ Del culto</button></div>
        <div class="list" id="slAll" style="overflow:auto;flex:1;min-height:150px"></div>
        <div class="muted">Elegidas (en este orden):</div>
        <div class="list" id="slSel" style="overflow:auto;max-height:200px"></div>
      </div>
      <div><div class="pv" id="slPv" style="width:100%;aspect-ratio:16/9;position:relative;border:1px solid var(--line);border-radius:6px"></div><div class="muted" style="margin-top:6px">Todo entra en una imagen: el tamaño se ajusta solo y con muchas canciones se arma en dos columnas. Usa el tema y el fondo que estén puestos.</div></div>
    </div>
    <div class="btns"><button id="slCancel">Cancelar</button><button id="slAdd">＋ Al culto</button><button class="primary" id="slShow">▶ Mostrar ahora</button></div>`, 'full');
  $('#slTitle').value = it.title; $('#slNum').checked = it.numbered !== false;
  const draw = () => {
    const all = $('#slAll'); all.innerHTML = '';
    db.songs.filter(x => !q || norm(x.title).includes(norm(q))).sort((a, b) => a.title.localeCompare(b.title, 'es')).forEach(x => {
      const d = document.createElement('div'); const on = it.songIds.includes(x.id);
      d.className = 'li' + (on ? ' sel' : ''); d.innerHTML = `<span>${on ? '☑' : '☐'}</span><span class="t">${esc(x.title)}</span>`;
      d.onclick = () => { it.songIds = on ? it.songIds.filter(i => i !== x.id) : [...it.songIds, x.id]; draw(); };
      all.appendChild(d);
    });
    const sel = $('#slSel'); sel.innerHTML = it.songIds.length ? '' : '<div class="muted">Tocá canciones de la lista de arriba.</div>';
    it.songIds.forEach((id, i) => {
      const d = document.createElement('div'); d.className = 'li';
      d.innerHTML = `<span class="s">${i + 1}.</span><span class="t">${esc(findSong(id)?.title || '?')}</span>`;
      d.append(btn('▲', () => { if (i) { it.songIds.splice(i - 1, 0, it.songIds.splice(i, 1)[0]); draw(); } }), btn('▼', () => { if (i < it.songIds.length - 1) { it.songIds.splice(i + 1, 0, it.songIds.splice(i, 1)[0]); draw(); } }), btn('✕', () => { it.songIds.splice(i, 1); draw(); }));
      sel.appendChild(d);
    });
    const el = $('#slPv'); el._init = false; el.innerHTML = '';
    const titles = it.songIds.map(id => findSong(id)?.title).filter(Boolean);
    CP.renderMain(el, { theme: themeFor({ type: 'songlist' }), bgOverride: live.bgOverride, content: { kind: 'list', title: it.title, items: titles.length ? titles : ['(elegí canciones)'], numbered: it.numbered } }, { thumb: true });
  };
  $('#slTitle').oninput = e => { it.title = e.target.value; draw(); };
  $('#slNum').onchange = e => { it.numbered = e.target.checked; draw(); };
  $('#slQ').oninput = e => { q = e.target.value; draw(); };
  $('#slFromSet').onclick = () => { const set = getSet(); const ids = (set?.items || []).filter(x => x.type === 'song').map(x => x.id); it.songIds = [...new Set([...it.songIds, ...ids])]; draw(); };
  $('#slCancel').onclick = closeModal;
  $('#slAdd').onclick = () => { if (fromSet >= 0) { getSet().items[fromSet] = it; save('setlists'); renderSetlist(); } else addToSet(it); closeModal(); };
  $('#slShow').onclick = () => { closeModal(); if (fromSet >= 0) { getSet().items[fromSet] = it; save('setlists'); renderSetlist(); goLive(it, 0, fromSet); } else goLive(it, 0); };
  draw();
}

// Pasa acordes escritos dentro de la letra ([G]Hola) a una línea propia arriba
function inlineToLines(text) {
  return String(text).split('\n').flatMap(line => {
    if (!/\[[^\]]+\]/.test(line) || /^\s*\[[^\]]+\]\s*$/.test(line) && !CP.isChord(line.trim().slice(1, -1))) return [line];
    let chords = '', lyric = '', found = false;
    for (const part of line.split(/(\[[^\]]+\])/)) {
      const m = /^\[([^\]]+)\]$/.exec(part);
      if (m && CP.isChord(m[1])) { const at = Math.max(lyric.length, chords.length ? chords.length + 1 : 0); chords = chords.padEnd(at) + m[1]; found = true; }
      else lyric += part;
    }
    if (!found) return [line];
    return [chords, lyric.length ? lyric : ' '];
  }).join('\n');
}

// ---------- Configuración ----------
// ---------- Configuración (estilo preferencias profesionales: secciones a la izquierda, tarjetas a la derecha) ----------
const PREF_SECTIONS = [
  ['general', '⚙', 'General', 'Cómo se comporta el programa al usarlo en vivo.'],
  ['layout', '▦', 'Distribución', 'Dónde va cada sección de la pantalla de control.'],
  ['screens', '🖥', 'Pantallas', 'Qué pantalla es el proyector y cuál el retorno.'],
  ['main', '📽', 'Proyector', 'Temas, diseños, transiciones y logo de la pantalla principal.'],
  ['songs', '🎵', 'Canciones', 'Diapositivas, letra desplazable e importación.'],
  ['bible', '📖', 'Biblia', 'Versiones, versículos por diapositiva y cita.'],
  ['stage', '🎤', 'Retorno', 'Lo que ven los músicos y el predicador.'],
  ['obs', '📡', 'OBS', 'Zócalos para la transmisión: letras, versículos, textos e imágenes en OBS con una dirección.'],
  ['ai', '✨', 'Asistente IA', 'Conectá una IA para armar el culto, buscar canciones y versículos pidiéndolo en tus palabras.'],
  ['phones', '📱', 'Control celular', 'Controlar desde el celular, la tablet o el iPad.'],
  ['keys', '⌨', 'Atajos de teclado', 'Teclas para pasar diapositivas, negro, fondo, etc.'],
  ['data', '💾', 'Datos y respaldos', 'Exportar, importar y respaldos automáticos.'],
  ['updates', '⬆', 'Actualizaciones', 'Los arreglos y mejoras llegan solos a todas las compus, sin reinstalar.'],
  ['adv', '🛠', 'Avanzado', 'Restablecer, carpeta de datos e información.']
];
let prefAdv = false;
async function openSettings(startTab = 'general') {
  let stab = PREF_SECTIONS.some(x => x[0] === startTab) ? startTab : 'general';
  openModal(`<div class="prefs">
      <aside><div class="pf-search"><input id="pfQ" placeholder="🔎 Buscar opción…"></div><nav id="pfNav"></nav></aside>
      <div class="pf-main"><div class="pf-head"><div><h2 id="pfT"></h2><div class="muted" id="pfD"></div></div>
        <label class="pf-adv"><input type="checkbox" id="pfAdv"> Opciones avanzadas</label></div>
        <div class="pf-body" id="sBody"></div></div>
    </div>
    <div class="btns"><span class="muted grow">Los cambios se guardan solos.</span><button class="primary" id="sClose">Listo</button></div>`, 'full prefs-box');
  const nav = $('#pfNav');
  nav.innerHTML = PREF_SECTIONS.map(([k, ic, l]) => `<button data-k="${k}"><span class="ic">${ic}</span>${l}</button>`).join('');
  nav.querySelectorAll('button').forEach(b => b.onclick = () => { stab = b.dataset.k; $('#pfQ').value = ''; draw(); });
  $('#pfAdv').checked = prefAdv;
  $('#pfAdv').onchange = e => { prefAdv = e.target.checked; $('#sBody').classList.toggle('show-adv', prefAdv); };
  $('#sClose').onclick = () => { closeModal(); push(); };
  // buscar: muestra solo las filas que coinciden, en la sección actual
  $('#pfQ').oninput = e => {
    const q = norm(e.target.value);
    $('#sBody').querySelectorAll('.pf-row').forEach(r => r.classList.toggle('pf-hide', !!q && !norm(r.textContent).includes(q)));
    $('#sBody').querySelectorAll('.pf-card').forEach(c => c.classList.toggle('pf-hide', !!q && !c.querySelector('.pf-row:not(.pf-hide)')));
  };
  const themeOpts = sel => `<option value="">— el primero —</option>` + db.themes.map(t => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  // fila: título + explicación a la izquierda, control a la derecha
  const row = (title, desc, ctl, adv = false) => `<div class="pf-row${adv ? ' adv' : ''}"><div class="pf-l"><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</div><div class="pf-c">${ctl}</div></div>`;
  const card = (title, rows, adv = false) => `<section class="pf-card${adv ? ' adv' : ''}"><h4>${title}</h4>${rows}</section>`;
  const sw = k => `<label class="switch"><input type="checkbox" data-k2="${k}"><i></i></label>`;
  const selx = (k, opts) => `<select data-k2="${k}">${opts.map(([v, l]) => `<option value="${esc(String(v))}">${esc(l)}</option>`).join('')}</select>`;
  const bindAll = (obj, onChange) => $('#sBody').querySelectorAll('[data-k2]').forEach(el => {
    const k = el.dataset.k2;
    if (el.type === 'checkbox') el.checked = !!obj[k]; else el.value = obj[k] ?? '';
    el.oninput = el.onchange = () => { obj[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? +el.value : el.value; save('settings'); onChange?.(); };
  });
  const LAYOUTS = [['full', 'Pantalla completa (según el tema)'], ['lower', 'Franja inferior'], ['panel', 'Panel lateral (texto a un lado)']];
  async function draw() {
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === stab));
    const sec = PREF_SECTIONS.find(x => x[0] === stab);
    $('#pfT').textContent = sec[1] + '  ' + sec[2]; $('#pfD').textContent = sec[3];
    const body = $('#sBody'); body.classList.toggle('show-adv', prefAdv); body.scrollTop = 0;
    const st = S();
    if (stab === 'general') {
      body.innerHTML = card('Apariencia',
        row('Tema de la app', 'Colores de esta ventana de control. “Igual al sistema” cambia solo cuando la compu pasa a modo claro u oscuro. No cambia lo que se ve en el proyector.', `<span class="seg ui-seg">${[['system', '💻 Igual al sistema'], ['light', '☀ Claro'], ['dark', '🌙 Oscuro']].map(([v, l]) => `<button data-ui="${v}">${l}</button>`).join('')}</span>`) +
          row('Colores', 'Paleta de la ventana de control. Lo que está al aire siempre se marca en rojo.', `<span class="acc-pick">${UI_ACCENTS.map(([v, l, a, b, c]) => `<button data-acc="${v}" title="${l}"><i style="background:linear-gradient(135deg,${a} 0 34%,${b} 34% 67%,${c} 67%)"></i><span>${l}</span></button>`).join('')}</span>`)) +
        card('En vivo',
        row('Abrir el proyector solo', 'Al mandar algo al aire, si el proyector está cerrado se abre.', sw('autoOpen')) +
        row('…y también el retorno', 'Solo si hay 3 pantallas (compu, proyector y retorno) y el retorno tiene su propia pantalla asignada. Con 2 pantallas se abre solo con el botón Retorno.', sw('autoOpenStage')) +
        row('Doble clic manda al aire', 'Si lo apagás, el doble clic solo muestra las diapositivas.', sw('liveOnDblClick')) +
        row('Tecla Esc (salir)', 'Qué muestra el proyector al apretar Esc. Al pasar algo de nuevo, el proyector vuelve solo.', selx('escAction', [['desktop', 'La pantalla de la compu (oculta el proyector)'], ['clear', 'El fondo del tema']])) +
        row('Al terminar un ítem del culto', 'Qué pasa al avanzar después de la última diapositiva.', selx('endAction', [['next', 'Pasar al siguiente ítem del culto'], ['stay', 'Quedarse en la última diapositiva']]))) +
        card('Al abrir el programa',
        row('El proyector empieza con', 'Lo que se ve en el proyector apenas se abre.', selx('startWith', [['none', 'Nada (fondo del tema)'], ['logo', 'El fondo / logo (F8)'], ['black', 'Negro (F10)']]))) +
        card('Seguridad', row('Confirmar antes de borrar', 'Pregunta antes de borrar canciones, medios o anuncios.', sw('confirmDelete')), true);
      bindAll(st.general);
      const segs = body.querySelectorAll('.ui-seg button');
      const mark = () => segs.forEach(b => b.classList.toggle('on', b.dataset.ui === (st.general.uiTheme || 'system')));
      segs.forEach(b => b.onclick = () => { st.general.uiTheme = b.dataset.ui; save('settings'); applyUiTheme(); mark(); });
      mark();
      const accs = body.querySelectorAll('.acc-pick button');
      const markA = () => accs.forEach(b => b.classList.toggle('on', b.dataset.acc === (st.general.uiAccent || 'grafito')));
      accs.forEach(b => b.onclick = () => { st.general.uiAccent = b.dataset.acc; save('settings'); applyUiTheme(); markA(); }); markA();
    }
    if (stab === 'layout') {
      const P = window.ICERC_LAYOUT;
      const names = { lib: 'Biblioteca', slides: 'Diapositivas', live: 'En vivo', ctrl: 'Controles', set: 'Culto' };
      const mini = cols => `<div class="lay-mini">${cols.map((c, i) => `<div class="${i === 1 ? 'mid' : ''}">${c.map(id => `<span class="lp-${id}">${names[id]}</span>`).join('') || '<em>—</em>'}</div>`).join('')}</div>`;
      body.innerHTML = card('Distribuciones listas', `<div class="lay-grid">${Object.entries(P.presets).map(([k, p]) => `<button class="lay-opt" data-l="${k}">${mini(p.cols)}<b>${esc(p.name)}</b></button>`).join('')}</div>`) +
        card('Secciones visibles', P.hideable.map(id => row(P.names[id], id === 'bar' ? 'La franja de abajo con las diapositivas que están al aire.' : 'Sacala si no la usás; la podés volver a poner cuando quieras (también desde ▦ Vista arriba a la derecha).', `<label class="switch"><input type="checkbox" data-vis="${id}" ${P.hidden().includes(id) ? '' : 'checked'}><i></i></label>`)).join('') + row('Biblioteca', 'Siempre visible.', '<span class="muted">Fija</span>')) +
        card('A tu manera', row('Mover una sección', 'Pasá el mouse sobre una sección y arrastrá su manija <b>⠿</b> (arriba a la derecha) a otra columna, o arriba/abajo de otra sección.', '<span class="muted">Actual:</span>' + mini(P.current())) +
          row('Tamaños', 'Los bordes entre columnas y la barra de abajo se agrandan arrastrándolos. Doble clic en un borde lo vuelve al tamaño original.', '') +
          row('Volver a como venía', 'Pone todo como al instalar: biblioteca a la izquierda, en vivo y culto a la derecha.', '<button id="layReset">Restablecer distribución</button>'));
      body.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { P.use(b.dataset.l); draw(); toast('Distribución aplicada'); });
      body.querySelectorAll('[data-vis]').forEach(c => c.onchange = () => { c.checked ? P.show(c.dataset.vis) : P.hide(c.dataset.vis); draw(); });
      $('#layReset').onclick = () => { P.reset(); draw(); toast('Distribución restablecida'); };
    }
    if (stab === 'screens') {
      const ds = await window.api.displays();
      const opt = sel => `<option value="">Automático</option>` + ds.map(d => `<option value="${d.id}" ${String(d.id) === String(sel) ? 'selected' : ''}>${esc(d.label)}</option>`).join('');
      body.innerHTML = card('Pantallas conectadas', `<div class="screens">${ds.map(d => `<div class="scr-card"><b>${d.n}</b> ${d.primary ? '<span class="muted">principal</span>' : ''}<div class="muted">${d.w}×${d.h}</div><div>${String(d.id) === String(st.screens.main) ? '📽 Proyector' : ''} ${String(d.id) === String(st.screens.stage) ? '🎤 Retorno' : ''}</div></div>`).join('')}</div>` +
          row('Identificar', 'Muestra un número grande en cada pantalla durante 3 segundos.', '<button id="sIdent" class="primary">🔢 Identificar pantallas</button>')) +
        card('Salidas',
          row('📽 Proyector', 'La pantalla principal de la iglesia.', `<div class="toolbar"><select id="sMainD">${opt(st.screens.main)}</select><button id="sMainO">Abrir / reubicar</button></div>`) +
          row('🎤 Retorno', 'La tele o monitor que mira el que está al frente.', `<div class="toolbar"><select id="sStageD">${opt(st.screens.stage)}</select><button id="sStageO">Abrir / reubicar</button></div>`) +
          row('Prueba en esta compu', 'Si elegís la pantalla de esta compu, la salida se abre como ventana para probar. En otra pantalla, en pantalla completa.', ''));
      $('#sIdent').onclick = () => window.api.identify();
      $('#sMainD').onchange = e => { st.screens.main = e.target.value || null; save('settings'); draw(); };
      $('#sStageD').onchange = e => { st.screens.stage = e.target.value || null; save('settings'); draw(); };
      $('#sMainO').onclick = async () => outStatus(await window.api.openOutput('main', st.screens.main));
      $('#sStageO').onclick = async () => outStatus(await window.api.openOutput('stage', st.screens.stage));
    }
    if (stab === 'main') {
      body.innerHTML = card('Temas',
          row('Tema general', 'El que se usa para todo (también se elige con un clic en la tira de temas).', `<select data-k2="defaultTheme">${themeOpts(st.main.defaultTheme)}</select>`) +
          row('Tema para la Biblia', 'Vacío = el general.', `<select data-k2="bibleTheme">${themeOpts(st.main.bibleTheme)}</select>`, true) +
          row('Tema para el predicador', 'Vacío = el general.', `<select data-k2="preacherTheme">${themeOpts(st.main.preacherTheme)}</select>`, true) +
          row('Editar temas', 'Fuente, colores, fondos y la letra desplazable estilo Spotify.', '<button id="sThemes">🎨 Abrir temas…</button>')) +
        card('Transiciones',
          row('Cambio entre diapositivas', 'Cómo pasa de una letra a la otra.', selx('transType', [['fade', 'Fundido'], ['up', 'Subir suave'], ['zoom', 'Acercar suave']])) +
          row('Velocidad', '', selx('trans', [[0, 'Instantáneo (corte)'], [200, 'Rápida'], [300, 'Normal (recomendada)'], [500, 'Lenta'], [800, 'Muy lenta']]))) +
        card('Diseño de la pantalla',
          row('Canciones', '', selx('layoutSong', LAYOUTS)) + row('Biblia', '', selx('layoutBible', LAYOUTS)) + row('Predicador', '', selx('layoutText', LAYOUTS))) +
        card('Fondo / logo (F8)', row('Imagen', st.main.logoUrl ? 'Cargada ✔' : 'Sin imagen: F8 muestra el fondo del tema.', '<div class="toolbar"><button id="sLogo">Elegir imagen…</button><button id="sLogoX">Quitar</button></div>'));
      bindAll(st.main, () => { relive(); });
      $('#sLogo').onclick = async () => { const [m] = await window.api.importMedia('image'); if (m && !m.error) { st.main.logoUrl = m.url; save('settings'); draw(); push(); } };
      $('#sLogoX').onclick = () => { st.main.logoUrl = ''; save('settings'); draw(); push(); };
      $('#sThemes').onclick = () => { closeModal(); tab = 'themes'; renderTab(); };
    }
    if (stab === 'songs') {
      body.innerHTML = card('Diapositivas',
          row('Diapositiva de título', 'Agrega el nombre de la canción como diapositiva 0 en canciones nuevas.', sw('titleSlide'))) +
        card('Letra desplazable (estilo Spotify)',
          row('Qué es', 'Se ven varias líneas de la canción y la que se canta queda resaltada; al avanzar se desliza suave. Se activa en el tema: <b>Temas → ✎ → ✨ Modo de letra</b>. Ya vienen tres temas listos: Minimal, Spotify y Cine.', '<button id="sFlowT">Usar “Desplazable · Minimal”</button>')) +
        card('Buscar e importar',
          row('Buscar canciones en internet', 'Abre el navegador con la búsqueda y después pegás la letra con o sin acordes.', '<button id="sSongWeb">🌐 Buscar / pegar canción…</button>') +
          row('Importar archivos', 'Holyrics (.txt o .json) y ChordPro.', '<button id="sSongImp">⇪ Importar…</button>'));
      bindAll(st.general);
      $('#sFlowT').onclick = () => { if (findTheme('tema-flow-minimal')) { setGlobalTheme('tema-flow-minimal'); } };
      $('#sSongWeb').onclick = () => { closeModal(); openSongWeb(); };
      $('#sSongImp').onclick = () => { closeModal(); tab = 'songs'; renderTab(); $('#songImp')?.click(); };
    }
    if (stab === 'bible') {
      body.innerHTML = card('Versiones',
          row('Versiones instaladas', bibles.length ? bibles.map(b => esc(b.name)).join(' · ') : 'Ninguna todavía.', '<div class="toolbar"><button id="sBDl" class="primary">🌐 Descargar versiones…</button><button id="sBImp">⇪ Importar archivo…</button></div>')) +
        card('Diapositivas',
          row('Versículos por diapositiva', 'Con pasajes largos conviene 2 o 3.', selx('perSlide', [[1, '1 versículo'], [2, '2 versículos'], [3, '3 versículos'], [4, '4 versículos']])) +
          row('Número de versículo', 'Cuando hay más de un versículo por diapositiva, muestra el número delante de cada uno.', sw('verseNums'))) +
        card('Cita en el proyector',
          row('Mostrar la cita', 'Ej.: “Juan 3:16”.', sw('showRef')) +
          row('Incluir la versión', 'Ej.: “Juan 3:16 · RVR1960”.', sw('showVersion')));
      bindAll(st.bible, () => { relive(); });
      $('#sBDl').onclick = () => openBibleDownload();
      $('#sBImp').onclick = () => importBible();
    }
    if (stab === 'stage') {
      body.innerHTML = `<div class="pf-split"><div>` + card('Qué se muestra',
          row('Acordes', '', sw('showChords')) + row('Siguiente diapositiva', '', sw('showNext')) + row('Hora actual', '', sw('showClock')) +
          row('Temporizador', 'Se maneja desde ⏱ Retorno en el panel En vivo.', sw('showTimer')) + row('Nombre de la sección', 'Coro, Verso…', sw('showLabel')) +
          row('Imágenes, videos y presentaciones', 'El retorno muestra lo mismo que el proyector cuando pasás un medio.', sw('showMedia'))) +
        card('Letra',
          row('Cifrado de los acordes', 'Para que todos lean igual, sin importar cómo se cargó la canción.', selx('notation', [['asis', 'Como está escrito'], ['latin', 'Latino (Do Re Mi)'], ['english', 'Americano (C D E)']])) +
          row('Tamaño', '', '<input type="range" min="50" max="160" data-k2="scale">') + row('MAYÚSCULAS', '', sw('upper'))) +
        card('Colores', row('Letra', '', '<input type="color" data-k2="textColor">') + row('Acordes', '', '<input type="color" data-k2="chordColor">') +
          row('“Siguiente”', '', '<input type="color" data-k2="nextColor">') + row('Fondo', '', '<input type="color" data-k2="bgColor">')) +
        `</div><div class="pf-sticky"><div class="pv stagepv" id="sStagePv"></div><div class="muted">Vista previa del retorno.</div></div></div>`;
      const pvS = () => { const el = $('#sStagePv'); el._init = false; el.innerHTML = ''; CP.renderStage(el, { content: { kind: 'text', label: 'Coro', text: 'Que primero nos amó', rows: parseSong('Do        Re\nQue primero nos amó\nSol\nCuán bello es')[0].rows }, next: { label: 'Verso 2', text: 'Que todos puedan conocer' }, timer: { running: true, end: Date.now() + 25 * 60000 } }, st.stage); };
      if (st.stage.showMedia === undefined) st.stage.showMedia = true;
      bindAll(st.stage, () => { pvS(); push(); }); pvS();
    }
    if (stab === 'obs') {
      const r = await window.api.remoteInfo();
      st.obs.show = { ...CP.LOWER_DEFAULT.show, ...(st.obs.show || {}) };
      const showSw = (k, l) => `<label class="chipsw"><input type="checkbox" data-show="${k}"><span>${l}</span></label>`;
      body.innerHTML = `<div class="pf-split"><div>` + card('OBS automático',
          `<div class="obs-auto"><span class="obs-dot" id="obsDot"></span><span id="obsMsg">…</span></div>` +
          row('Conectar solo', 'Al abrir el programa se conecta con OBS, crea la fuente del zócalo si no existe y la refresca. Si OBS se cierra y se vuelve a abrir, se reconecta solo.', '<label class="switch"><input type="checkbox" id="owOn"><i></i></label>') +
          row('Contraseña de OBS', 'En OBS: <i>Herramientas → Configuración del servidor WebSocket</i> → activá el servidor y tocá <i>Mostrar información de conexión</i>. No viaja en los respaldos.', '<input type="password" id="owPass" placeholder="(si OBS la pide)" style="width:200px">') +
          row('Escena', 'Dónde se crea la fuente la primera vez. Después podés moverla o copiarla a otras escenas en OBS.', '<select id="owScene"><option value="">La escena que está al aire</option></select>', true) +
          row('Puerto', 'El mismo número que figura en OBS → Herramientas → Configuración del servidor WebSocket (normalmente 4455).', '<input type="number" id="owPort" style="width:100px">') + row('Compu de OBS', 'Dejá 127.0.0.1 si OBS está en esta misma compu.', '<input id="owHost" style="width:160px">', true) +
          `<div class="row-btns"><button id="owGo" class="primary">Conectar ahora</button><button id="owRef">↻ Refrescar la fuente</button><button id="owTest">▶ Probar en OBS</button></div>`) +
        card('Agregar la fuente a mano',
          `<div class="obs-steps"><div><b>1</b><span>En OBS: <i>Fuentes</i> → <i>＋</i> → <i>Navegador</i>.</span></div><div><b>2</b><span>Pegá esta dirección y poné <i>1920 × 1080</i>.</span></div><div><b>3</b><span>Es lo mismo que hace <i>OBS automático</i>, pero a mano.</span></div></div>` +
          row('Dirección', 'Funciona en esta compu. Si OBS está en otra compu de la misma red, usá la otra dirección.', `<div class="urlbox"><input readonly id="sObsUrl" value="${r.obs}"><button id="sCopy" class="primary">Copiar</button></div>`) +
          (r.ips && r.ips[0] && r.ips[0] !== 'localhost' ? row('Desde otra compu', '', `<div class="urlbox"><input readonly id="sObsLan" value="${r.base}/obs"><button id="sCopy2">Copiar</button></div>`) : '') +
          row('Otras vistas', `<code>?modo=full</code> igual al proyector · <code>?modo=stage</code> el retorno.`, '', true)) +
        card('Qué se muestra en OBS',
          `<div class="chips">${showSw('song', '🎵 Letras')}${showSw('bible', '📖 Versículos')}${showSw('text', '✍️ Textos')}${showSw('ann', '📢 Anuncios')}${showSw('countdown', '⏱ Contadores')}</div>` +
          row('Imágenes y videos', 'Lo que se proyecta (fotos, flyers, videos) también puede salir en la transmisión.', selx('media', [['pip', 'En un recuadro'], ['full', 'Pantalla completa'], ['off', 'No mostrar']])) +
          row('Esquina del recuadro', '', selx('pipPos', [['tr', 'Arriba a la derecha'], ['tl', 'Arriba a la izquierda'], ['br', 'Abajo a la derecha'], ['bl', 'Abajo a la izquierda']])) +
          row('Tamaño del recuadro', '', '<input type="range" min="15" max="60" data-k2="pipSize">')) +
        card('Estilo del zócalo',
          row('Estilo', '', selx('style', [['band-bg', 'Franja con el fondo del tema'], ['card', 'Tarjeta moderna'], ['band', 'Franja oscura'], ['transparent', 'Solo texto con sombra']])) +
          row('Fuente', '', `<select data-k2="font">${(await fontList()).map(f => `<option value='${esc(f)}'>${esc(f.replace(/"/g, '').split(',')[0])}</option>`).join('')}</select>`) +
          row('Tamaño', '', '<input type="range" min="3" max="12" step="0.5" data-k2="size">') + row('Color', '', '<input type="color" data-k2="color">') +
          row('Posición', '', selx('position', [['bottom', 'Abajo'], ['top', 'Arriba']])) +
          row('Ancho de la franja', '', '<input type="range" min="40" max="100" data-k2="width">', true) + row('Oscurecer franja', '', '<input type="range" min="0" max="90" data-k2="bandOpacity">', true) +
          row('Cita bíblica', '', sw('showRef')) + row('MAYÚSCULAS', '', sw('upper'))) +
        `</div><div class="pf-sticky"><div class="pv checker" id="sObsPv" style="width:100%;aspect-ratio:16/9;position:relative;border-radius:8px"></div><div class="muted">Vista previa de OBS con lo que está al aire (o un ejemplo).</div></div></div>`;
      const copy = (id) => { navigator.clipboard.writeText($(id).value); toast('Dirección copiada'); };
      $('#sCopy').onclick = () => copy('#sObsUrl');
      $('#sCopy2') && ($('#sCopy2').onclick = () => copy('#sObsLan'));
      const pvO = () => {
        const el = $('#sObsPv'); el._init = false; el.innerHTML = '';
        const c = lastOut?.main?.content;
        const m = c && (c.kind === 'text' || c.kind === 'media' || c.kind === 'countdown') ? lastOut.main : { theme: themeFor(liveItem), bgOverride: live.bgOverride, itemType: 'song', content: { kind: 'text', text: 'Cuan grande es Él\nCuan grande es Él' } };
        CP.renderLower(el, m, st.obs);
      };
      body.querySelectorAll('[data-show]').forEach(el => { el.checked = st.obs.show[el.dataset.show] !== false; el.onchange = () => { st.obs.show = { ...st.obs.show, [el.dataset.show]: el.checked }; save('settings'); pvO(); push(); }; });
      bindAll(st.obs, () => { pvO(); push(); }); pvO();
      // OBS automático
      const ow = st.obs.ws = { on: false, host: '127.0.0.1', port: 4455, password: '', scene: '', ...(st.obs.ws || {}) };
      $('#owOn').checked = !!ow.on; $('#owPass').value = ow.password; $('#owPort').value = ow.port; $('#owHost').value = ow.host;
      const sc = $('#owScene'); if (ow.scene) sc.insertAdjacentHTML('beforeend', `<option>${esc(ow.scene)}</option>`); sc.value = ow.scene;
      const loadScenes = async () => { const list = await window.api.obsScenes(); if (!list.length) return; sc.innerHTML = '<option value="">La escena que está al aire</option>' + list.map(n => `<option>${esc(n)}</option>`).join(''); sc.value = list.includes(ow.scene) ? ow.scene : ''; };
      const saveOw = () => { ow.password = $('#owPass').value; ow.port = +$('#owPort').value || 4455; ow.host = $('#owHost').value.trim() || '127.0.0.1'; ow.scene = sc.value; save('settings'); };
      ['#owPass', '#owPort', '#owHost'].forEach(id => $(id).onchange = async () => { saveOw(); if (ow.on) showObs(await window.api.obsStart(ow)); }); sc.onchange = saveOw;
      $('#owOn').onchange = async () => { saveOw(); ow.on = $('#owOn').checked; save('settings'); showObs(ow.on ? await window.api.obsStart(ow) : await window.api.obsStop()); };
      $('#owGo').onclick = async () => { saveOw(); ow.on = true; $('#owOn').checked = true; save('settings'); showObs(await window.api.obsStart(ow)); };
      $('#owTest').onclick = async () => { obsTest(12); if (await window.api.obsDiagnose()) toast('Mirá OBS: tiene que aparecer una franja de prueba y un cartel arriba a la izquierda'); };
      $('#owRef').onclick = async () => toast((await window.api.obsRefresh()) ? 'Fuente de OBS refrescada' : 'OBS no está conectado');
      obsUiHook = st2 => { if (st2.state === 'on') loadScenes(); };
      showObs(await window.api.obsStatus());
    }
    if (stab === 'ai') {
      const ai = st.ai = { provider: 'gemini', key: '', model: '', ...(st.ai || {}) };
      const prov = [['gemini', 'Gemini (Google)', 'Tiene uso gratis con límites diarios. Sacá la clave en aistudio.google.com → Get API key.', 'https://aistudio.google.com/apikey'], ['claude', 'Claude (Anthropic)', 'Pago por uso (centavos por pedido). Sacá la clave en console.anthropic.com → API Keys.', 'https://console.anthropic.com/settings/keys']];
      body.innerHTML = card('Conexión',
          row('Proveedor', '', `<span class="seg" id="aiProvSeg">${prov.map(([v, l]) => `<button data-p="${v}">${l}</button>`).join('')}</span>`) +
          `<div class="ai-help" id="aiHelp"></div>` +
          row('Clave (API key)', 'Se guarda solo en esta compu y no viaja en los respaldos.', '<input type="password" id="aiKey" placeholder="Pegá la clave acá" style="width:260px">') +
          row('Modelo', 'Dejalo vacío para usar el recomendado.', '<span class="urlbox"><input id="aiModel" placeholder="(recomendado)" style="width:200px" list="aiModels"><datalist id="aiModels"></datalist><button id="aiList">Ver modelos</button></span>') +
          `<div class="row-btns"><button class="primary" id="aiTest">Probar conexión</button><span class="muted" id="aiTestR"></span></div>`) +
        card('Qué puede hacer', `<ul class="ai-can"><li>Armar el culto con secciones, canciones, pasajes, textos y contadores.</li><li>Buscar canciones de la biblioteca por título o por una frase de la letra.</li><li>Agregar o mostrar al aire un versículo (sale siempre de la Biblia cargada, nunca de memoria).</li><li>Crear canciones con la letra que le pegues, ya separada en Verso, Coro y Puente.</li><li>Crear anuncios y mandar mensajes al retorno.</li></ul><div class="muted">Se abre con el botón ✨ Asistente de arriba.</div>`);
      const help = () => { const p = prov.find(x => x[0] === ai.provider); $('#aiHelp').innerHTML = `${esc(p[2])} <a href="#" id="aiGet">Abrir la página para sacar la clave ↗</a>`; $('#aiGet').onclick = e => { e.preventDefault(); window.api.openExternal ? window.api.openExternal(p[3]) : window.open(p[3]); }; };
      const segs = body.querySelectorAll('#aiProvSeg button');
      const mark = () => { segs.forEach(b => b.classList.toggle('on', b.dataset.p === ai.provider)); help(); };
      segs.forEach(b => b.onclick = () => { if (ai.provider !== b.dataset.p) { ai.provider = b.dataset.p; ai.model = ''; $('#aiModel').value = ''; save('settings'); } mark(); });
      $('#aiKey').value = ai.key; $('#aiModel').value = ai.model;
      $('#aiKey').onchange = () => { ai.key = $('#aiKey').value.trim(); save('settings'); };
      $('#aiModel').onchange = () => { ai.model = $('#aiModel').value.trim(); save('settings'); };
      $('#aiList').onclick = async () => { const l = await window.api.aiModels({ provider: ai.provider, key: ai.key }); $('#aiModels').innerHTML = l.map(m => `<option value="${esc(m)}">`).join(''); toast(l.length ? l.length + ' modelos: elegí uno en la casilla' : 'No se pudo traer la lista (revisá la clave)'); $('#aiModel').focus(); };
      $('#aiTest').onclick = async () => { $('#aiTestR').textContent = 'Probando…'; const r = await window.api.aiChat({ provider: ai.provider, key: ai.key, model: ai.model, system: 'Respondé solo: OK', messages: [{ role: 'user', text: 'Decí OK' }], tools: [] }); $('#aiTestR').textContent = r.ok ? '✓ Conectado' : '✗ ' + r.error; };
      mark();
    }
    if (stab === 'phones') {
      const r = await window.api.remoteInfo();
      body.innerHTML = card('Conectar', `<div class="muted" style="margin-bottom:10px">El celular o la tablet tienen que estar en el <b>mismo WiFi</b> que esta compu. Escaneá el código con la cámara. Si el sistema pregunta por el firewall, permití el acceso en redes privadas.</div>
          <div class="qr"><div><img src="${r.qrRemote}"><div><b>Control remoto</b><br><span class="muted">${r.base}/</span></div><div class="muted">Todo el programa desde el celu:<br>diapositivas, canciones, Biblia, medios,<br>anuncios, contadores, temas y transmisión.</div></div>
          <div><img src="${r.qrPreacher}"><div><b>Predicador</b><br><span class="muted">${r.base}/predicador</span></div><div class="muted">Escribir en vivo, mandar fotos y<br>presentaciones desde el celu o iPad.</div></div></div>
          ${r.ips.length > 1 ? `<div class="muted" style="margin-top:8px">Otras direcciones de esta compu: ${r.ips.slice(1).join(', ')}</div>` : ''}`) +
        card('Seguridad',
          row('PIN del control remoto', 'Si ponés un PIN, el celular lo pide la primera vez. Vacío = sin PIN.', '<input type="text" data-k2="pin" maxlength="8" placeholder="Ej.: 1234" style="width:120px">')) +
        card('Mostrar la pantalla del celular (sin cables)', `<div class="muted" style="line-height:1.7">Usá un receptor en esta compu y después <b>Medios → 📡 Pantalla o ventana externa</b>:<br>• <b>Android</b> en Windows: “Conectar” / Pantalla inalámbrica (Miracast).<br>• <b>iPhone / iPad</b>: un receptor AirPlay (AirServer, LonelyScreen o UxPlay).<br>• <b>Mac</b>: QuickTime → Nueva grabación de película → el iPhone por cable.</div>`, true);
      bindAll(st.remote);
    }
    if (stab === 'keys') {
      const ACTS = [['next', 'Siguiente diapositiva', 'También: → ↓ Espacio, Av Pág (clicker)'], ['prev', 'Diapositiva anterior', 'También: ← ↑ Re Pág'], ['logo', 'Fondo / logo', 'También: L'], ['hide', 'Sacar la letra', 'También: T'], ['black', 'Negro', 'También: B o punto'], ['clear', 'Salir (sacar todo)', '']];
      body.innerHTML = card('Teclas', ACTS.map(([k, l, d]) => row(l, d, `<div class="keyrow"><input type="text" readonly class="keycap" data-key="${k}" value="${esc(st.keys[k] || '')}"><button data-kx="${k}" title="Volver a la tecla de siempre">↺</button></div>`)).join('') +
          row('Cómo cambiar una tecla', 'Hacé clic en el casillero y apretá la tecla nueva (por ejemplo una del clicker).', '')) +
        card('Siempre disponibles', row('Números', 'Escribí el número de la diapositiva para ir directo.', '<span class="muted">0 – 9</span>') + row('Mac', 'Si las teclas F hacen otra cosa, usá fn + F8, o L, T, B.', ''));
      body.querySelectorAll('[data-key]').forEach(el => {
        el.onfocus = () => el.classList.add('rec'); el.onblur = () => el.classList.remove('rec');
        el.onkeydown = e => { e.preventDefault(); e.stopPropagation(); if (e.key === 'Tab') return; const n = keyName(e); if (!n) return; st.keys[el.dataset.key] = n; el.value = n; save('settings'); el.blur(); };
      });
      body.querySelectorAll('[data-kx]').forEach(b => b.onclick = () => { st.keys[b.dataset.kx] = DEFAULTS.keys[b.dataset.kx]; save('settings'); draw(); });
    }
    if (stab === 'data') {
      const bi = await window.api.backupInfo().catch(() => ({}));
      body.innerHTML = card('Compartir con otra compu',
          row('Exportar', 'Arma un archivo .icerc con lo que elijas (canciones, cultos, temas, fondos, Biblias, escenas…).', '<button class="primary" id="sExp">📤 Exportar / compartir…</button>') +
          row('Importar', 'Se suma a lo que ya hay, no borra nada. También podés hacer doble clic en el archivo.', '<button id="sImp">📥 Importar .icerc…</button>')) +
        card('Respaldos automáticos',
          row('Último respaldo', bi.last ? new Date(bi.last.date).toLocaleString('es-AR') : 'Todavía ninguno.', '<button id="sBk">💾 Hacer respaldo ahora</button>') +
          row('Dónde se guardan', `Uno por día, se guardan los últimos 14.<br><code>${esc(bi.dir || '')}</code>`, '<button id="sBkDir">📁 Abrir carpeta</button>')) +
        card('Contenido', row('En este programa', `${db.songs.length} canciones · ${db.media.length} medios · ${db.presentations.length} presentaciones · ${db.themes.length} temas · ${db.setlists.length} cultos · ${db.announcements.length} anuncios`, ''));
      $('#sExp').onclick = () => openExport();
      $('#sImp').onclick = async () => { const r = await window.api.importData(); if (r) toast('Importado'); };
      $('#sBk').onclick = async () => { const f = await window.api.backupNow(); toast(f ? 'Respaldo guardado' : 'No se pudo hacer el respaldo'); draw(); };
      $('#sBkDir').onclick = () => window.api.openBackups();
    }
    if (stab === 'updates') {
      const u = await window.api.updateInfo?.() || {};
      const when = d => d ? new Date(d).toLocaleString('es-AR') : 'todavía no';
      body.innerHTML = card('Versión',
          row('Versión en uso', u.code ? `${esc(u.code)} (actualizada sin reinstalar · instalada: ${esc(u.shell)})` : esc(u.shell || ''), '') +
          (u.ready ? row('✅ Actualización lista', `Versión ${esc(u.ready.version)}${u.ready.notes ? ': ' + esc(u.ready.notes) : ''}. Se aplica la próxima vez que abras el programa.`, '<button class="primary" id="uRestart">Reiniciar ahora</button>') : '') +
          (u.needInstaller ? row('⚠ Hace falta instalar', `La versión ${esc(u.needInstaller.version)} trae cambios grandes y necesita el instalador nuevo (una sola vez).`, '<button class="primary" id="uInst">Descargar instalador</button>') : '') +
          (u.failed ? row('Se volvió a la versión instalada', `La actualización ${esc(u.failed.version)} no pudo abrir y se descartó sola.`, '', true) : '')) +
        card('Buscar actualizaciones',
          row('Buscar solas', 'Al abrir el programa y cada 6 horas. Se descargan en segundo plano y nunca reinician solas en medio de un culto.', sw('auto')) +
          row('Buscar ahora', u.error ? '⚠ ' + esc(u.error) : 'Última búsqueda: ' + when(u.last), '<button id="uCheck">⬆ Buscar actualizaciones</button>') +
          row('Origen', 'Repositorio de GitHub de la iglesia (usuario/repositorio). Todas las compus tienen que usar el mismo.', `<input type="text" data-k2="repo" placeholder="martinadels/icerc-presenter-updates" style="width:260px">`, !u.repo ? false : true) +
          row('Volver a la versión instalada', 'Descarta la actualización descargada y reinicia con la versión del instalador.', '<button id="uBack">Volver a la instalada</button>', true));
      bindAll(st.updates);
      $('#uCheck').onclick = async () => { $('#uCheck').disabled = true; $('#uCheck').textContent = 'Buscando…'; const r = await window.api.updateCheck(); toast(r.ready ? 'Actualización ' + r.ready.version + ' lista' : r.error ? r.error : 'Ya tenés la última versión'); draw(); };
      $('#uRestart') && ($('#uRestart').onclick = () => window.api.updateRestart());
      $('#uInst') && ($('#uInst').onclick = () => window.api.openExternal(u.needInstaller.url));
      $('#uBack').onclick = () => { if (confirm('¿Volver a la versión instalada y reiniciar el programa?')) window.api.updateRollback(); };
    }
    if (stab === 'adv') {
      const folder = await window.api.dataFolder();
      const ver = await window.api.appVersion?.().catch(() => '') || '';
      body.innerHTML = card('Carpeta de datos',
          row('Ubicación', `Todo lo que cargás se copia acá. Al actualizar o reinstalar, esta carpeta no se toca.<br><code>${esc(folder)}</code>`, '<button id="sOpenF">Abrir</button>')) +
        card('Restablecer',
          row('Configuración', 'Vuelve las opciones a como venían. No borra canciones, medios, temas ni cultos.', '<button id="sResetCfg" class="danger">Restablecer configuración</button>') +
          row('Distribución de la pantalla', '', '<button id="sResetLay">Restablecer distribución</button>') +
          row('Temas de ejemplo', 'Vuelve a agregar los temas que vienen con el programa (los tuyos no se tocan).', '<button id="sSampleT">Agregar temas de ejemplo</button>', true)) +
        card('Acerca de', row('ICERC Presenter', ver ? 'Versión ' + esc(ver) : '', ''));
      $('#sOpenF').onclick = () => window.api.openFolder();
      $('#sResetLay').onclick = () => { window.ICERC_LAYOUT.reset(); toast('Distribución restablecida'); };
      $('#sResetCfg').onclick = () => {
        if (!confirm('¿Restablecer toda la configuración? (no se borra tu contenido)')) return;
        const keep = { screens: st.screens, fonts: st.fonts, bibleVersions: st.bibleVersions, bibleOn: st.bibleOn, lastSet: st.lastSet };
        db.settings = JSON.parse(JSON.stringify({ ...DEFAULTS, ...keep, general: { ...DEFAULTS.general, flowThemes: true } }));
        db.settings.main.defaultTheme = db.themes[0]?.id || ''; save('settings'); push(); draw(); toast('Configuración restablecida');
      };
      $('#sSampleT').onclick = () => { SAMPLE_THEMES.forEach((t, i) => { if (!findTheme('tema-' + (i + 1))) db.themes.push({ ...CP.fullTheme(t), id: 'tema-' + (i + 1) }); }); S().general.flowThemes = false; save('themes'); save('settings'); toast('Listo: se agregan al volver a abrir'); };
    }
    if ($('#pfQ').value) $('#pfQ').oninput({ target: $('#pfQ') });
  }
  draw();
}

async function openPhones() { await openSettings('phones'); }

// Exportar / compartir: elegir qué va en el archivo .icerc
function openExport() {
  const cats = { songs: true, setlists: true, themes: true, media: true, announcements: true, presentations: true, bibles: true, settings: false };
  let onlySongs = null, onlySet = null;
  const L = { songs: 'Canciones', setlists: 'Cultos', themes: 'Temas', media: 'Imágenes y videos', announcements: 'Anuncios', presentations: 'Presentaciones (PDF)', bibles: 'Biblias', settings: 'Configuración (proyector, retorno, OBS)' };
  openModal2(`<h3>📤 Exportar / compartir</h3>
    <div class="form" style="grid-template-columns:150px 1fr">
      <label>Nombre del archivo</label><input id="exName" value="ICERC Presenter">
      <label>Incluir</label><div>${Object.keys(L).map(k => `<label class="chk" style="padding:2px 0"><input type="checkbox" data-c="${k}" ${cats[k] ? 'checked' : ''}> ${L[k]}</label>`).join('')}</div>
      <label>Solo algunas</label><div class="toolbar"><button id="exPickSongs">Elegir canciones…</button><span class="muted" id="exSongsN">todas</span></div>
      <label></label><div class="toolbar"><button id="exCurSet">Solo el culto actual</button><span class="muted" id="exSetN">todos</span></div>
      <label></label><div class="muted">Las canciones, anuncios, fondos y presentaciones que usa un culto se incluyen solas. Las claves de transmisión no se exportan.</div>
    </div>
    <div class="btns"><button id="exNo">Cancelar</button><button class="primary" id="exOk">Exportar…</button></div>`);
  $$('#modalBox2 [data-c]').forEach(c => c.onchange = () => { cats[c.dataset.c] = c.checked; });
  $('#exCurSet').onclick = () => { onlySet = onlySet ? null : [curSet]; $('#exSetN').textContent = onlySet ? '“' + (getSet()?.name || '') + '”' : 'todos'; $('#exCurSet').classList.toggle('on', !!onlySet); };
  $('#exPickSongs').onclick = () => {
    const box = document.createElement('div');
    box.innerHTML = `<div style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:70;display:flex;align-items:center;justify-content:center"><div class="modal-box small" style="max-height:80vh"><h3>Elegir canciones</h3><div class="list" id="exL" style="overflow:auto;max-height:55vh"></div><div class="btns"><button id="exAll">Todas</button><button class="primary" id="exLOk">Listo</button></div></div></div>`;
    document.body.appendChild(box);
    const sel = new Set(onlySongs || db.songs.map(x => x.id));
    const draw = () => { $('#exL').innerHTML = ''; db.songs.slice().sort((a, b) => a.title.localeCompare(b.title, 'es')).forEach(x => { const d = document.createElement('div'); d.className = 'li' + (sel.has(x.id) ? ' sel' : ''); d.innerHTML = `<span>${sel.has(x.id) ? '☑' : '☐'}</span><span class="t">${esc(x.title)}</span>`; d.onclick = () => { sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id); draw(); }; $('#exL').appendChild(d); }); };
    draw();
    $('#exAll').onclick = () => { db.songs.forEach(x => sel.add(x.id)); draw(); };
    $('#exLOk').onclick = () => { onlySongs = sel.size === db.songs.length ? null : [...sel]; $('#exSongsN').textContent = onlySongs ? onlySongs.length + ' elegidas' : 'todas'; box.remove(); };
  };
  $('#exNo').onclick = closeModal2;
  $('#exOk').onclick = async () => {
    const r = await window.api.exportData({ cats, songIds: onlySongs, setlistIds: onlySet, name: $('#exName').value.trim() || 'ICERC Presenter' });
    if (!r) return;
    closeModal2();
    const s = r.summary;
    toast(`Exportado: ${s.songs} canciones, ${s.setlists} cultos, ${s.media} medios${s.bibles ? ', ' + s.bibles + ' Biblias' : ''}`);
  };
}

// ---------- Modales ----------
function askText(title, label, value = '') {
  return new Promise(res => {
    openModal2(`<h3>${esc(title)}</h3><div class="form" style="grid-template-columns:140px 1fr"><label>${esc(label)}</label><input id="askIn" value="${esc(value)}"></div><div class="btns"><button id="askNo">Cancelar</button><button class="primary" id="askOk">Aceptar</button></div>`, 'small');
    const inp = $('#askIn'); setTimeout(() => { inp.focus(); inp.select(); }, 30);
    const done = v => { closeModal2(); res(v); };
    $('#askOk').onclick = () => done(inp.value.trim());
    $('#askNo').onclick = () => done(null);
    inp.onkeydown = e => { if (e.key === 'Enter') done(inp.value.trim()); if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  });
}
function openModal(html, cls = '') { $('#modalBox').className = 'modal-box ' + cls; $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); $('#modalBox').innerHTML = ''; }
function openModal2(html, cls = '') { $('#modalBox2').className = 'modal-box ' + cls; $('#modalBox2').innerHTML = html; $('#modal2').classList.remove('hidden'); }
function closeModal2() { $('#modal2').classList.add('hidden'); $('#modalBox2').innerHTML = ''; }
const modalOpen = () => !$('#modal').classList.contains('hidden') || !$('#modal2').classList.contains('hidden');

// ---------- Teclado ----------
let numBuf = '', numT;
// tecla de un evento como texto (para los atajos configurables)
const keyName = e => { if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return ''; const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key; return [e.ctrlKey && 'Ctrl', e.metaKey && 'Cmd', e.altKey && 'Alt', e.shiftKey && e.key.length > 1 && 'Shift', k].filter(Boolean).join('+'); };
function handleKey(k) {
  const key = k.key;
  // atajos propios (Configuración → Atajos de teclado)
  const kn = k.ctrlKey !== undefined ? keyName(k) : (key === ' ' ? 'Space' : key?.length === 1 ? key.toUpperCase() : key);
  const K = S().keys || {};
  const act = { next, prev, logo: () => toggle('logo'), hide: () => toggle('hideText'), black: () => toggle('black'), clear: escAction };
  for (const a in act) if (K[a] && K[a] !== DEFAULTS.keys[a] && K[a] === kn) return act[a]();
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(key)) return next();
  if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(key)) return prev();
  if (key === 'F8' || key === 'l' || key === 'L') return toggle('logo');
  if (key === 'F9' || key === 't' || key === 'T') return toggle('hideText');
  if (key === 'F10' || key === 'b' || key === 'B' || key === '.') return toggle('black');
  if (key === 'Escape') return escAction();
  if (/^[0-9]$/.test(key) && liveItem) {
    numBuf += key; clearTimeout(numT);
    numT = setTimeout(() => { const n = +numBuf; numBuf = ''; const idx = liveSlides[0]?.isTitle ? n : n - 1; if (idx >= 0 && idx < liveSlides.length) goLive(liveItem, idx, liveFromSet); }, 450);
  }
}
document.addEventListener('keydown', e => {
  if (modalOpen()) { if (e.key === 'Escape') { if (!$('#modal2').classList.contains('hidden')) closeModal2(); else closeModal(); } return; }
  // solo cuenta como “escribiendo” un cuadro de texto (no la barra de tamaño, casillas, menús ni botones)
  const ae = document.activeElement;
  const typing = !!ae && (ae.tagName === 'TEXTAREA' || ae.isContentEditable || (ae.tagName === 'INPUT' && !/^(range|checkbox|radio|color|button|submit|file)$/i.test(ae.type)));
  if (typing) {
    // Esc y F8 / F9 / F10 funcionan siempre, aunque el cursor esté en un buscador
    if (e.key === 'Escape') { ae.blur(); e.preventDefault(); handleKey(e); }
    else if (['F8', 'F9', 'F10'].includes(e.key)) { e.preventDefault(); handleKey(e); }
    return;
  }
  if ((e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) && tab === 'ann' && selected?.type === 'announcement' && !modalOpen()) { e.preventDefault(); delAnn(findAnn(selected.id)); return; }
  if (ae && ae.tagName !== 'BODY' && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', ' ', 'PageDown', 'PageUp'].includes(e.key)) ae.blur();
  // En la Biblia, escribir letras abre el buscador rápido
  if (tab === 'bible' && /^[a-zA-Záéíóúñ]$/.test(e.key) && $('#bLocate')) { $('#bLocate').focus(); return; }
  if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'F8', 'F9', 'F10'].includes(e.key)) e.preventDefault();
  handleKey(e);
});
window.api.onKey(handleKey);

// ---------- Eventos ----------
// al cambiar el tamaño de los paneles se vuelven a dibujar las miniaturas para que el texto entre
{ let t, lastW = 0; new ResizeObserver(() => { const w = $('#slides').clientWidth; if (Math.abs(w - lastW) < 8) return; lastW = w; clearTimeout(t); t = setTimeout(() => { if (tab !== 'bible') renderCenter(); }, 200); if (tab === 'bible') requestAnimationFrame(fitBible); }).observe($('#slides')); }
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; const was = tab; tab = b.dataset.tab; renderTab(); if (tab === 'bible' || was === 'bible') { $('#slides').style.padding = ''; renderCenter(); } };
$('#btnBlack').onclick = () => toggle('black');
$('#btnHide').onclick = () => toggle('hideText');
$('#btnLogo').onclick = () => toggle('logo');
$('#btnClear').onclick = escAction;
$('#btnSettings').onclick = () => openSettings();
$('#btnPhones').onclick = openPhones;
$('#bgPick').onclick = pickThemeModal;
$('#btnTheme').onclick = pickThemeModal;
// la grilla de la Biblia se reacomoda con cualquier cambio de tamaño (también de alto)
new ResizeObserver(() => { if (tab === 'bible') fitBible(); }).observe($('#slides'));

// ---------- Encabezado: si no entra en una fila, primero se ocultan textos secundarios y después todos ----------
function fitHeader() {
  const h = $('#hdr'); if (!h) return;
  h.classList.remove('c1', 'c2', 'c3', 'c4');
  for (const c of ['c1', 'c2', 'c3', 'c4']) { if (h.scrollWidth <= h.clientWidth + 1) break; h.classList.add(c); }
}
new ResizeObserver(fitHeader).observe($('#hdr')); window.addEventListener('resize', fitHeader); setTimeout(fitHeader, 50);

// ---------- ▦ Vista: qué secciones se ven ----------
function viewMenu(e) {
  const P = window.ICERC_LAYOUT; if (!P) return;
  const hid = P.hidden();
  const r = $('#btnView').getBoundingClientRect();
  const items = P.hideable.map(id => [(hid.includes(id) ? '☐  ' : '☑  ') + P.names[id], () => { P.toggle(id); toast((hid.includes(id) ? 'Se muestra: ' : 'Se ocultó: ') + P.names[id].replace(/ \(.*/, '')); }]);
  ctxMenu({ preventDefault() {}, stopPropagation() {}, clientX: r.left, clientY: r.bottom + 4 }, [
    ['☑  Biblioteca (siempre visible)', () => {}],
    ...items, '-',
    ...Object.entries(P.presets).map(([k, p]) => ['▦ ' + p.name, () => { P.use(k); toast('Distribución aplicada'); }]), '-',
    ...[['system', '💻 Igual al sistema'], ['light', '☀ Claro'], ['dark', '🌙 Oscuro']].map(([v, l]) => [((S().general.uiTheme || 'system') === v ? '●  ' : '○  ') + 'Apariencia: ' + l, () => { S().general.uiTheme = v; save('settings'); applyUiTheme(); }]), '-',
    ...UI_ACCENTS.map(([v, l]) => [((S().general.uiAccent || 'grafito') === v ? '●  ' : '○  ') + 'Colores: ' + l, () => { S().general.uiAccent = v; save('settings'); applyUiTheme(); }]), '-',
    ['↺ Mostrar todo y restablecer', () => { P.reset(); toast('Distribución restablecida'); }],
    ['⚙ Más opciones de distribución…', () => openSettings('layout')]
  ]);
}
$('#btnView').onclick = viewMenu;
window.addEventListener('icerc-layout', () => { if (tab === 'bible') requestAnimationFrame(fitBible); });
// Sacar del aire: texto, medio o todo
function clearText() { if (['text', 'list', 'countdown'].includes(live.content.kind)) { live.content = { kind: 'none' }; push(); highlight(); toast('Texto fuera del aire'); } else { live.hideText = !live.hideText; push(); } }
function clearMedia() { if (['media', 'capture'].includes(live.content.kind)) { live.content = { kind: 'none' }; liveItem = null; liveIdx = -1; liveSlides = []; push(); highlight(); renderBar(); toast('Medio fuera del aire'); } else toast('No hay ningún medio al aire'); }
$('#clrText').onclick = clearText;
$('#clrMedia').onclick = clearMedia;
$('#clrAll').onclick = exitPresentation;
$('#btnClearAll').onclick = () => $('#clrAll').click();
$$('.bar-top .hint[data-k]').forEach(b => b.onclick = () => handleKey({ key: b.dataset.k }));
$('#showStagePv').onchange = e => { $('#stagePvWrap').hidden = !e.target.checked; if (e.target.checked) { $('#stagePv')._init = false; push(); } };
function showStageMsg() { const t = $('#stageMsg').value.trim(); if (!t) return toast('Escribí un mensaje'); live.stageMsg = t; push(); $('#btnMsgShow').classList.add('on'); toast('Mensaje en el retorno'); }
function hideStageMsg() { live.stageMsg = ''; push(); $('#btnMsgShow').classList.remove('on'); }
$('#stageMsg').onkeydown = e => { if (e.key === 'Enter') { showStageMsg(); e.target.blur(); } };
$('#btnMsgShow').onclick = showStageMsg;
$('#btnMsgClear').onclick = hideStageMsg;

// Temporizador del retorno
function timerUpdate() {
  const t = live.timer; const el = $('#tShow');
  el.dataset.end = t.running ? t.end : ''; el.dataset.rem = t.running ? '' : (t.remaining ?? '');
  if (!t.running && t.remaining == null) el.textContent = '';
  push();
}
$('#tStart').onclick = () => { const t = live.timer; const ms = t.remaining != null ? t.remaining : (+$('#tMin').value || 30) * 60000; t.end = Date.now() + ms; t.running = true; t.remaining = null; timerUpdate(); };
$('#tPause').onclick = () => { const t = live.timer; if (!t.running) return; t.remaining = t.end - Date.now(); t.running = false; timerUpdate(); };
$('#tReset').onclick = () => { live.timer = { running: false, end: 0, remaining: null }; timerUpdate(); };

// estado de la conexión con OBS (punto en Configuración → OBS y aviso cuando cambia)
let obsUiHook = null, obsLast = '';
function obsTest(secs = 8) { obsTestUntil = Date.now() + secs * 1000; push(); setTimeout(push, secs * 1000 + 100); toast('Prueba enviada a OBS por ' + secs + ' segundos'); }
function showObs(st) {
  if (!st) return;
  const d = document.getElementById('obsDot'), m = document.getElementById('obsMsg');
  if (d) d.dataset.s = st.state; if (m) m.textContent = st.msg;
  if (obsUiHook && document.getElementById('obsDot')) obsUiHook(st);
}
window.api.onObsStatus?.(st => { showObs(st); if (st.state !== obsLast && (st.state === 'on' || st.state === 'error')) toast('OBS: ' + st.msg); obsLast = st.state; });
async function toggleOutput(kind) {
  if (kind === 'studio') { openSettings('obs'); return; } // el estudio se reemplazó por la dirección para OBS
  const s = outStatusCache[kind] ? await window.api.closeOutput(kind) : await window.api.openOutput(kind, kind === 'main' ? S().screens.main : kind === 'stage' ? S().screens.stage : null);
  outStatus(s); setTimeout(push, 400);
}
function outStatus(s) { outStatusCache = s; $('#btnMain').classList.toggle('on', s.main); $('#btnStage').classList.toggle('on', s.stage); $('#btnMonitor').classList.toggle('on', s.monitor); }
$('#btnMain').onclick = () => toggleOutput('main');
$('#btnStage').onclick = () => toggleOutput('stage');
$('#btnMonitor').onclick = () => toggleOutput('monitor');
window.api.onOutputStatus(outStatus);

$('#setSel').onchange = e => { curSet = e.target.value; selFromSet = -1; S().lastSet = curSet; save('settings'); renderSetlist(); };
$('#setNew').onclick = async () => { const name = await askText('Nuevo culto', 'Nombre del culto', 'Culto ' + new Date().toLocaleDateString('es-AR')); if (!name) return; const s = { id: uid(), name, items: [] }; db.setlists.push(s); curSet = s.id; save('setlists'); renderSetSelect(); renderSetlist(); };
$('#setSec').onclick = e => {
  const set = getSet(); if (!set) return;
  const add = async name => { if (name === null) name = await askText('Nueva sección', 'Nombre', ''); if (!name) return; set.items.push({ type: 'section', title: name }); save('setlists'); renderSetlist(); };
  ctxMenu(e, [...['Pre-culto', 'Alabanza', 'Bienvenida', 'Palabra', 'Ofrenda', 'Cierre'].map(n => [n, () => add(n)]), '-', ['Otra…', () => add(null)]]);
};
$('#setRen').onclick = async () => { const s = getSet(); const name = await askText('Renombrar culto', 'Nombre del culto', s.name); if (name) { s.name = name; save('setlists'); renderSetSelect(); } };
$('#setDel').onclick = () => { const s = getSet(); if (!confirm(`¿Eliminar “${s.name}”?`)) return; db.setlists = db.setlists.filter(x => x !== s); curSet = null; save('setlists'); renderSetSelect(); renderSetlist(); };
const sl = $('#setlist');
sl.ondragover = e => { e.preventDefault(); sl.classList.add('dragover'); };
sl.ondragleave = () => sl.classList.remove('dragover');
sl.ondrop = e => { e.preventDefault(); sl.classList.remove('dragover'); dropOnSet(e, null); };

// Celular, predicador
// biblioteca completa para el control celular
async function remoteLib() {
  const b = await primaryBible().catch(() => null);
  const ann = db.announcements.map(a => ({ id: a.id, title: a.title, img: a.image?.kind === 'image' ? mediaHttp(a.image.url) : '', text: (a.body || '').slice(0, 80) }));
  return {
    type: 'lib',
    songs: db.songs.map(x => ({ id: x.id, title: x.title, key: x.key || '', artist: x.artist || '' })).sort((a, c) => a.title.localeCompare(c.title, 'es')),
    media: db.media.map(m => ({ id: m.id, name: m.name, kind: m.kind, img: m.kind === 'image' ? mediaHttp(m.url) : '' })),
    ann, pres: db.presentations.map(p => ({ id: p.id, name: p.name, img: mediaHttp(p.pages[0] || ''), count: p.pages.length })),
    themes: db.themes.map(t => CP.fullTheme(t)).map((t, i) => ({ id: db.themes[i].id, name: t.name, theme: t })),
    sets: db.setlists.map(x => ({ id: x.id, name: x.name })),
    bible: b ? { name: b.name, books: b.books.map(k => ({ name: k.name, num: k.num, ch: k.chapters.map(c => c.length) })) } : null
  };
}
window.api.onRemote(async c => {
  if (c.cmd === 'getLib') return window.api.sendRemote(await remoteLib());
  if (c.cmd === 'live' && c.item) { const sl = await slidesOf(c.item); if (sl.length) goLive(c.item, c.idx || 0); return; }
  if (c.cmd === 'addSet' && c.item) { addToSet(c.item); window.api.sendRemote({ type: 'toast', text: 'Agregado al culto' }); return; }
  if (c.cmd === 'theme' && findTheme(c.id)) return setGlobalTheme(c.id);
  if (c.cmd === 'set' && db.setlists.some(x => x.id === c.id)) { curSet = c.id; selFromSet = -1; S().lastSet = curSet; save('settings'); renderSetlist(); return push(); }
  if (c.cmd === 'clrText') return clearText();
  if (c.cmd === 'clrMedia') return clearMedia();
  if (c.cmd === 'msgShow') { live.stageMsg = c.text ?? live.stageMsg; $('#stageMsg').value = live.stageMsg; $('#btnMsgShow').classList.toggle('on', !!live.stageMsg); return push(); }
  if (c.cmd === 'msgHide') { live.stageMsg = ''; $('#btnMsgShow').classList.remove('on'); return push(); }
  if (c.cmd === 'timer') { if (c.min) $('#tMin').value = c.min; ({ start: $('#tStart'), pause: $('#tPause'), reset: $('#tReset') })[c.action]?.click(); return; }
  if (c.cmd === 'countdown') return goLive({ type: 'countdown', minutes: Math.max(1, +c.minutes || 5), title: c.title || '' }, 0);
  if (c.cmd === 'trans') { if (c.transType) S().main.transType = c.transType; if (c.trans != null) S().main.trans = String(c.trans); save('settings'); return push(); }
  if (c.cmd === 'bible') {
    const b = await primaryBible(); if (!b) return;
    const bi = b.books.findIndex(k => k.num === c.bookNum); if (bi < 0) return;
    bnav.book = bi; bnav.chapter = Math.max(0, Math.min(c.chapter || 0, b.books[bi].chapters.length - 1)); bnav.verse = c.verse || 0;
    if (tab === 'bible') { renderTab(); renderBibleCenter(); }
    return goLive(bibleItem(b), vIdx(c.verse || 0));
  }
  if (c.cmd === 'next') next();
  else if (c.cmd === 'prev') prev();
  else if (c.cmd === 'goto' && liveItem) goLive(liveItem, c.index, liveFromSet);
  else if (c.cmd === 'item') { const s = getSet(); if (s?.items[c.index]) goLive(s.items[c.index], 0, c.index); }
  else if (c.cmd === 'black') toggle('black');
  else if (c.cmd === 'hide') toggle('hideText');
  else if (c.cmd === 'logo') toggle('logo');
  else if (c.cmd === 'clear') escAction();
  else if (c.cmd === 'msg') { live.stageMsg = c.text || ''; $('#stageMsg').value = live.stageMsg; $('#btnMsgShow').classList.toggle('on', !!live.stageMsg); push(); }
  else if (c.cmd === 'text') { if (!c.text?.trim()) return exitPresentation(); goLive({ type: 'text', title: 'Predicador', text: c.text }, 0); }
  else if (c.cmd === 'getSongs') window.api.sendRemote({ type: 'songs', list: db.songs.map(x => ({ id: x.id, title: x.title, key: x.key || '' })).sort((a, b) => a.title.localeCompare(b.title, 'es')) });
  else if (c.cmd === 'song') { if (findSong(c.id)) goLive({ type: 'song', id: c.id }, 0); }
  else if (c.cmd === 'bibleRef') {
    const b = await primaryBible(); if (!b) return;
    const r = parseRef(c.text || '', b); if (!r) return window.api.sendRemote({ type: 'toast', text: 'No encontré esa cita' });
    bnav.book = r.book; bnav.chapter = Math.min(r.chapter, b.books[r.book].chapters.length - 1);
    goLive(bibleItem(b), r.verse ?? 0);
  }
  else if (c.cmd === 'showPres') { const p = db.presentations[c.index]; if (p) goLive({ type: 'pres', id: p.id }, 0); }
});
// aviso de actualización (sin interrumpir: se aplica al volver a abrir)
window.api.onUpdate?.((kind, d) => {
  let b = $('#updBar'); if (!b) { b = document.createElement('div'); b.id = 'updBar'; document.body.appendChild(b); }
  b.innerHTML = kind === 'ready'
    ? `<span>⬆ Hay una actualización lista (versión ${esc(d.version)}). Se aplica la próxima vez que abras el programa.</span><button id="updNow">Reiniciar ahora</button><button id="updX" title="Cerrar">✕</button>`
    : `<span>⚠ La versión ${esc(d.version)} necesita el instalador nuevo (una sola vez).</span><button id="updNow">Descargar</button><button id="updX">✕</button>`;
  $('#updNow').onclick = () => kind === 'ready' ? (liveItem && !confirm('Hay algo al aire. ¿Reiniciar igual?') ? null : window.api.updateRestart()) : window.api.openExternal(d.url);
  $('#updX').onclick = () => b.remove();
});
window.api.onMediaProgress?.(p => toast(p.pct >= 100 ? `Listo: ${p.name}` : `Convirtiendo ${p.what === 'video' ? 'video' : 'imagen'} “${p.name}”… ${p.pct}%`));
window.api.onUpload(async f => {
  toast(`Archivo recibido (${f.from}): ${f.name}`);
  await addFiles([f], f.show);
});
window.addEventListener('resize', () => { $('#preview')._init = false; $('#preview').innerHTML = ''; push(); });

// ---------- Inicio ----------
(async function init() {
  for (const k of ['songs', 'media', 'announcements', 'setlists', 'themes', 'presentations']) db[k] = await window.api.dbGet(k, []);
  db.backgrounds = await window.api.dbGet('backgrounds', null);
  if (!Array.isArray(db.backgrounds)) {
    // primera vez: los medios que ya se usaban como fondo de un tema o canción pasan a la biblioteca de fondos
    const used = new Set(JSON.stringify([db.themes, db.songs]).match(/file:[^"]+/g) || []);
    db.backgrounds = db.media.filter(m => used.has(m.url)).map(m => ({ ...m, id: uid() }));
    save('backgrounds');
  }
  const s = await window.api.dbGet('settings', {});
  db.settings = { ...DEFAULTS, ...s };
  for (const k of ['general', 'screens', 'main', 'stage', 'obs', 'bible', 'remote', 'keys', 'updates']) db.settings[k] = { ...DEFAULTS[k], ...(s[k] || {}) };
  applyUiTheme();
  if (db.settings.general.startWith === 'logo') live.logo = true;
  if (db.settings.general.startWith === 'black') live.black = true;
  // Compatibilidad con la versión 0.1
  if (s.mainDisplay && !s.screens) db.settings.screens = { main: s.mainDisplay, stage: s.stageDisplay };
  if (s.logoUrl && !db.settings.main.logoUrl) db.settings.main.logoUrl = s.logoUrl;
  if (typeof s.stageChords === 'boolean' && !s.stage) db.settings.stage.showChords = s.stageChords;
  for (const so of db.songs) if (so.ownOn === undefined) so.ownOn = !!(so.themeId || so.bg);
  if (!db.themes.length) { db.themes = SAMPLE_THEMES.map((t, i) => ({ ...CP.fullTheme(t), id: 'tema-' + (i + 1) })); db.settings.main.defaultTheme = db.themes[0].id; save('themes'); save('settings'); }
  // temas de ejemplo con la letra desplazable (se agregan una sola vez)
  if (!db.settings.general.flowThemes) {
    const base = { size: 9, font: 'Montserrat, Segoe UI, Arial, sans-serif', shadow: { on: true, color: '#000000', blur: 18, x: 0, y: 2 }, margin: { t: 4, r: 8, b: 4, l: 8 } };
    const add = (id, t) => { if (!db.themes.some(x => x.id === id)) db.themes.push({ ...CP.fullTheme({ ...base, ...t }), id }); };
    add('tema-flow-minimal', { name: 'Desplazable · Minimal', bg: { kind: 'color', color: '#0b0d12' }, flow: { on: true, style: 'minimal', unit: 'line', accent: '#ffffff', dim: 28, pos: 50 } });
    add('tema-flow-spotify', { name: 'Desplazable · Spotify', size: 8.5, bg: { kind: 'color', color: '#3a2a5a' }, color: '#ffffff', shadow: { on: false }, margin: { t: 4, r: 8, b: 4, l: 9 }, flow: { on: true, style: 'spotify', unit: 'line', accent: '#ffffff', dim: 45, pos: 40 } });
    add('tema-flow-cine', { name: 'Desplazable · Cine', size: 8, bg: { kind: 'color', color: '#4a2f2a' }, font: 'Georgia, "Times New Roman", serif', color: '#f2e6df', flow: { on: true, style: 'cine', unit: 'line', accent: '#bfe3ff', dim: 32, pos: 50 } });
    db.settings.general.flowThemes = true; save('themes'); save('settings');
  }
  if (!db.songs.length) {
    db.songs.push({ id: 'ejemplo-cuan-bello', title: 'Ejemplo — Cuán bello', artist: '', key: 'Do', titleSlide: true, text: 'Cuán bello\n\nDo              Re\nQue primero nos amó\nSol\nCuán bello es\n\nDo                    Re\nQue todos puedan conocer\nMim\nQue hay alguien\nDo         Re\nQue primero\n\nOh oh' });
    save('songs');
  }
  curSet = S().lastSet;
  CP.ensureFonts(S().fonts);
  renderSetSelect(); renderSetlist(); renderTab(); renderCenter(); renderBar();
  outStatus(await window.api.outputStatus());
  push();
})();

// =====================================================================
// ✨ Crear fondo: editor de fondos animados con capas (como los “Backdrops” de ProPresenter)
// Se guarda en db.backgrounds como { id, name, kind: 'gen', spec, thumb } y se usa en cualquier tema.
// =====================================================================
const BD = CP.BD;
const clone = o => JSON.parse(JSON.stringify(o));
const newIds = spec => { spec.layers.forEach(L => L.id = uid()); return spec; };
function genBackgrounds() { return db.backgrounds.filter(b => b.kind === 'gen'); }

// item: fondo creado a editar (o null para uno nuevo). onUse(bg): si viene, el botón principal devuelve el fondo para usarlo en un tema.
function openBackdropEditor(item = null, onUse = null) {
  const spec = item ? clone(item.spec) : newIds(clone(BD.PRESETS[0].spec));
  let sel = spec.layers.length - 1, cat = 'Todas', paused = false, name = item ? item.name : '', player = null;
  const ov = document.createElement('div'); ov.id = 'bdOverlay';
  ov.innerHTML = `<div class="bde-box">
    <div class="bde-head"><h3>✨ ${item ? 'Editar fondo' : 'Crear fondo'}</h3><span class="muted">Elegí una plantilla y ajustala con capas. Se mueve en vivo en el proyector.</span><span class="grow"></span><button class="bde-x" id="bdClose" title="Cerrar">✕</button></div>
    <div class="bde">
      <div class="bde-l">
        <div class="bde-pv"><canvas id="bdCv"></canvas></div>
        <div class="bde-bar">
          <button id="bdPlay" title="Pausar / seguir">⏸</button>
          <label>Velocidad <input type="range" id="bdSpeed" min="0" max="3" step="0.05"><b id="bdSpeedV"></b></label>
          <label title="Pulso para las capas que “laten” (anillo, ecualizador, brillo)">Pulso <input type="number" id="bdBpm" min="30" max="200" step="1"> lpm</label>
          <span class="grow"></span><button id="bdRandom" title="Mezclar colores y formas al azar">🎲 Sorprendeme</button>
        </div>
        <div class="bde-cats" id="bdCats"></div>
        <div class="bde-presets" id="bdPresets"></div>
      </div>
      <div class="bde-r">
        <div class="bde-sec"><div class="bde-h">Colores</div>
          <div class="bde-row"><span>Fondo</span><input type="color" id="bdBg"></div>
          <div class="bde-row"><span>Paleta</span><span class="bde-pal" id="bdPal"></span><button id="bdPalApply" title="Pinta todas las capas con estos colores">Aplicar a todo</button></div>
        </div>
        <div class="bde-sec bde-lay"><div class="bde-h">Capas <span class="grow"></span><button id="bdAdd">＋ Capa</button></div><div id="bdLayers"></div></div>
        <div class="bde-sec bde-props" id="bdProps"></div>
      </div>
    </div>
    <div class="bde-foot"><input id="bdName" placeholder="Nombre del fondo (por ejemplo: Haces azules)"><span class="grow"></span>
      <button id="bdExport" title="Graba unos segundos como video y lo agrega a Medios">🎬 Exportar video…</button>
      <button id="bdSave">Guardar fondo</button>
      <button class="primary" id="bdUse">${onUse ? 'Usar en este tema' : 'Guardar y crear un tema'}</button></div>
  </div>`;
  document.body.appendChild(ov);
  const q = s => ov.querySelector(s);
  const close = () => { player?.stop(); ov.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey, true);
  player = BD.play(q('#bdCv'), spec, { w: 1280, paused: () => paused });
  q('#bdName').value = name;
  q('#bdSpeed').value = spec.speed ?? 1; q('#bdSpeedV').textContent = (spec.speed ?? 1).toFixed(2) + '×';
  q('#bdBpm').value = spec.bpm || 72; q('#bdBg').value = spec.bg || '#000000';
  q('#bdSpeed').oninput = e => { spec.speed = +e.target.value; q('#bdSpeedV').textContent = spec.speed.toFixed(2) + '×'; };
  q('#bdBpm').oninput = e => { spec.bpm = Math.max(30, Math.min(200, +e.target.value || 72)); };
  q('#bdBg').oninput = e => { spec.bg = e.target.value; };
  q('#bdPlay').onclick = () => { paused = !paused; q('#bdPlay').textContent = paused ? '▶' : '⏸'; };
  q('#bdClose').onclick = close;
  ov.addEventListener('pointerdown', e => { if (e.target === ov) close(); });
  // paleta: arranca con los colores de las capas
  const pal = [...new Set(spec.layers.flatMap(L => [L.c1, L.c2, L.c3]).filter(Boolean))].slice(0, 4);
  while (pal.length < 4) pal.push(['#3b82f6', '#8b5cf6', '#ec4899', '#ffffff'][pal.length]);
  const drawPal = () => { q('#bdPal').innerHTML = pal.map((c, i) => `<input type="color" value="${c}" data-i="${i}">`).join(''); q('#bdPal').querySelectorAll('input').forEach(inp => inp.oninput = () => pal[+inp.dataset.i] = inp.value); };
  drawPal();
  q('#bdPalApply').onclick = () => { spec.layers.forEach((L, i) => { if (L.type === 'vignette') return; L.c1 = pal[i % 4]; L.c2 = pal[(i + 1) % 4]; L.c3 = pal[(i + 2) % 4]; }); drawProps(); toast('Colores aplicados a todas las capas'); };

  // plantillas
  const drawCats = () => { q('#bdCats').innerHTML = BD.CATS.map(c => `<button data-c="${c}" class="${c === cat ? 'on' : ''}">${c}</button>`).join(''); q('#bdCats').querySelectorAll('button').forEach(b => b.onclick = () => { cat = b.dataset.c; drawCats(); drawPresets(); }); };
  const thumbs = {};
  const drawPresets = () => {
    const box = q('#bdPresets'); box.innerHTML = '';
    BD.PRESETS.filter(p => cat === 'Todas' || p.cat === cat).forEach(p => {
      const d = document.createElement('button'); d.className = 'bde-pr'; d.title = 'Usar la plantilla “' + p.name + '”';
      d.innerHTML = `<img src="${thumbs[p.name] || (thumbs[p.name] = BD.thumb(p.spec, 240))}"><span>${esc(p.name)}</span>`;
      d.onclick = () => { const s2 = newIds(clone(p.spec)); Object.keys(spec).forEach(k => delete spec[k]); Object.assign(spec, s2); sel = spec.layers.length - 1; if (!q('#bdName').value || BD.PRESETS.some(x => x.name === q('#bdName').value)) q('#bdName').value = p.name;
        q('#bdBg').value = spec.bg; q('#bdSpeed').value = spec.speed; q('#bdSpeedV').textContent = spec.speed.toFixed(2) + '×'; q('#bdBpm').value = spec.bpm; drawLayers(); drawProps(); };
      box.appendChild(d);
    });
  };
  // capas (la de arriba de la lista es la que se ve encima)
  const drawLayers = () => {
    const box = q('#bdLayers'); box.innerHTML = '';
    spec.layers.map((L, i) => [L, i]).reverse().forEach(([L, i]) => {
      const T = BD.TYPES[L.type]; const d = document.createElement('div'); d.className = 'bde-li' + (i === sel ? ' sel' : '') + (L.on ? '' : ' off');
      d.innerHTML = `<button class="eye" title="${L.on ? 'Ocultar' : 'Mostrar'} capa">${L.on ? '👁' : '◌'}</button><span class="ic">${T.ic}</span><span class="nm">${esc(T.n)}</span><span class="sw" style="background:linear-gradient(90deg,${L.c1},${L.c2})"></span>
        <button data-a="up" title="Subir">▲</button><button data-a="down" title="Bajar">▼</button><button data-a="dup" title="Duplicar">⧉</button><button data-a="del" title="Borrar capa">🗑</button>`;
      d.onclick = e => { const a = e.target.closest('button'); if (!a) { sel = i; drawLayers(); drawProps(); return; }
        if (a.classList.contains('eye')) { L.on = !L.on; }
        else if (a.dataset.a === 'up' && i < spec.layers.length - 1) { [spec.layers[i], spec.layers[i + 1]] = [spec.layers[i + 1], spec.layers[i]]; sel = i + 1; }
        else if (a.dataset.a === 'down' && i > 0) { [spec.layers[i], spec.layers[i - 1]] = [spec.layers[i - 1], spec.layers[i]]; sel = i - 1; }
        else if (a.dataset.a === 'dup') { const c = clone(L); c.id = uid(); c.seed = Math.floor(Math.random() * 9999) + 1; spec.layers.splice(i + 1, 0, c); sel = i + 1; }
        else if (a.dataset.a === 'del') { spec.layers.splice(i, 1); sel = Math.min(sel, spec.layers.length - 1); }
        drawLayers(); drawProps(); };
      box.appendChild(d);
    });
    if (!spec.layers.length) box.innerHTML = '<div class="muted" style="padding:10px">Sin capas. Tocá “＋ Capa” o elegí una plantilla.</div>';
  };
  q('#bdAdd').onclick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    ctxMenu({ preventDefault() {}, stopPropagation() {}, clientX: r.left - 120, clientY: r.bottom + 4 }, Object.entries(BD.TYPES).map(([k, T]) => [T.ic + '  ' + T.n, () => { spec.layers.push(BD.layer(k, { c1: pal[0], c2: pal[1], c3: pal[2] })); sel = spec.layers.length - 1; drawLayers(); drawProps(); }]));
  };
  // controles de la capa elegida
  const drawProps = () => {
    const box = q('#bdProps'); const L = spec.layers[sel];
    if (!L) { box.innerHTML = ''; return; }
    const T = BD.TYPES[L.type];
    const slider = p => `<div class="bde-sl"><span>${p.n.replace(/ \(.*/, '')}</span>${/\(/.test(p.n) ? `<select data-k="${p.k}">${p.n.match(/\((.*)\)/)[1].split(' · ').map(o => { const [v, ...n] = o.split(' '); return `<option value="${v}" ${+v === +L[p.k] ? 'selected' : ''}>${n.join(' ')}</option>`; }).join('')}</select>` : `<input type="range" data-k="${p.k}" min="${p.min}" max="${p.max}" step="${p.step}" value="${L[p.k]}"><b>${Math.round(L[p.k])}</b>`}</div>`;
    box.innerHTML = `<div class="bde-h">${T.ic} ${esc(T.n)} <span class="grow"></span><button id="bdSeed" title="Misma capa con otra distribución al azar">🎲 Variación</button></div>
      <div class="bde-row"><span>Colores</span>${(L.type === 'vignette' ? ['c1'] : ['c1', 'c2', 'c3']).map(k => `<input type="color" data-c="${k}" value="${L[k] || '#ffffff'}">`).join('')}
        <span>Mezcla</span><select data-k="blend">${BD.BLEND_NAMES.map(([v, n]) => `<option value="${v}" ${v === L.blend ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      ${T.text ? `<div class="bde-row"><span>Texto</span><input id="bdText" value="${esc(L.text || '')}" maxlength="40"></div>` : ''}
      ${T.react ? `<label class="bde-row chk"><input type="checkbox" id="bdReact" ${(L.type === 'ring' ? L.react !== false : !!L.react) ? 'checked' : ''}> Late con el pulso</label>` : ''}
      <div class="bde-grp">Forma</div>${T.p.map(slider).join('')}
      <div class="bde-grp">Lugar y movimiento</div>${BD.COMMON.map(slider).join('')}`;
    box.querySelectorAll('input[type=range]').forEach(inp => inp.oninput = () => { L[inp.dataset.k] = +inp.value; inp.nextElementSibling.textContent = Math.round(+inp.value); });
    box.querySelectorAll('select[data-k]').forEach(sl => sl.onchange = () => { L[sl.dataset.k] = sl.dataset.k === 'blend' ? sl.value : +sl.value; });
    box.querySelectorAll('[data-c]').forEach(inp => inp.oninput = () => { L[inp.dataset.c] = inp.value; drawLayers(); });
    q('#bdText') && (q('#bdText').oninput = e => L.text = e.target.value);
    q('#bdReact') && (q('#bdReact').onchange = e => L.react = e.target.checked);
    q('#bdSeed').onclick = () => { L.seed = Math.floor(Math.random() * 9999) + 1; };
  };
  q('#bdRandom').onclick = () => {
    const P = BD.PRESETS[Math.floor(Math.random() * BD.PRESETS.length)];
    const hue = () => '#' + [0, 0, 0].map(() => Math.floor(40 + Math.random() * 215).toString(16).padStart(2, '0')).join('');
    const s2 = newIds(clone(P.spec)); const pl = [hue(), hue(), hue()];
    s2.layers.forEach((L, i) => { if (L.type !== 'vignette') { L.c1 = pl[i % 3]; L.c2 = pl[(i + 1) % 3]; L.c3 = '#ffffff'; } L.seed = Math.floor(Math.random() * 9999) + 1; });
    s2.bg = BD.mix(pl[0], '#000000', .9);
    Object.keys(spec).forEach(k => delete spec[k]); Object.assign(spec, s2); sel = spec.layers.length - 1; q('#bdBg').value = spec.bg; drawLayers(); drawProps();
  };
  const result = () => ({ kind: 'gen', spec: clone(spec), name: q('#bdName').value.trim() || 'Fondo creado' });
  const store = () => {
    const r = result(); const thumb = BD.thumb(r.spec, 320);
    if (item && db.backgrounds.includes(item)) Object.assign(item, { name: r.name, spec: r.spec, thumb });
    else { item = { id: uid(), name: r.name, kind: 'gen', spec: r.spec, thumb }; db.backgrounds.push(item); }
    save('backgrounds');
    // los temas que ya usan este fondo se actualizan
    let changed = false; db.themes.forEach(t => { if (t.bg && t.bg.kind === 'gen' && t.bg.genId === item.id) { t.bg = { ...t.bg, spec: r.spec, name: r.name }; changed = true; } });
    if (changed) { save('themes'); push(); }
    return item;
  };
  q('#bdSave').onclick = () => { store(); toast('Fondo guardado: ' + item.name); if (tab === 'themes') renderTab(); close(); };
  q('#bdUse').onclick = () => {
    const it = store();
    const bg = { kind: 'gen', spec: clone(it.spec), name: it.name, genId: it.id, opacity: 100 };
    if (onUse) { onUse(bg); close(); return; }
    const base = findTheme(currentThemeId()) || db.themes[0];
    const t = { ...clone(base), id: uid(), name: it.name, bg };
    db.themes.push(t); save('themes'); setGlobalTheme(t.id);
    toast('Tema “' + t.name + '” creado y en uso'); if (tab === 'themes') renderTab(); close();
  };
  q('#bdExport').onclick = () => exportBackdropVideo(result());
  drawCats(); drawPresets(); drawLayers(); drawProps();
}

// Graba el fondo como video (para usarlo en otros programas o como medio) y lo agrega a Medios
function exportBackdropVideo(r, anchor) {
  const at = (anchor || document.querySelector('#bdExport'))?.getBoundingClientRect() || { left: 200, top: 200 };
  ctxMenu({ preventDefault() {}, stopPropagation() {}, clientX: at.left, clientY: at.top - 170 }, [10, 20, 30, 60].map(n => ['🎬 Video de ' + n + ' segundos', () => recordBackdrop(r, n)]));
}
function recordBackdrop(r, S2) {
  const cv = document.createElement('canvas'); const pl = BD.play(cv, r.spec, { w: 1920, h: 1080, fps: 30 });
  const stream = cv.captureStream(30);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 });
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const ov = document.createElement('div'); ov.id = 'bdRec'; ov.innerHTML = `<div class="bde-rec"><b>🎬 Grabando “${esc(r.name)}”…</b><div class="bar"><i></i></div><span class="muted">Dejá la ventana abierta. Tarda ${S2} segundos.</span></div>`; document.body.appendChild(ov);
  const t0 = performance.now(); const iv = setInterval(() => { ov.querySelector('i').style.width = Math.min(100, (performance.now() - t0) / (S2 * 10)) + '%'; }, 200);
  rec.onstop = async () => {
    clearInterval(iv); pl.stop(); ov.querySelector('b').textContent = '🎬 Guardando en Medios…';
    try {
      const buf = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer();
      const m = await window.api.mediaFromBuffer({ name: r.name + '.webm', data: buf, secs: S2 });
      if (!m || m.error) throw new Error(m?.error || 'no se pudo guardar');
      db.media.push({ id: uid(), name: r.name, kind: m.kind || 'video', url: m.url, fit: 'cover', loop: true }); save('media');
      toast('Video agregado a Medios: ' + r.name);
      if (tab === 'media') renderTab();
    } catch (e) { alert('No se pudo exportar el video: ' + e.message); }
    ov.remove();
  };
  rec.start(500); setTimeout(() => rec.state !== 'inactive' && rec.stop(), S2 * 1000);
}
