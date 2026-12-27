// Demo online: reemplaza la parte de escritorio (archivos, pantallas, servidor) por versiones en el navegador
(function () {
  const SEED = window.DEMO_SEED, BIBLES = JSON.parse(JSON.stringify(window.DEMO_BIBLES));
  const mem = JSON.parse(JSON.stringify(SEED));
  const status = { main: false, stage: false, monitor: false, studio: false };
  const files = {}, bytes = {};
  let nFile = 0, cbOutput = null, cbRemote = null;
  window.confirm = () => true;          // el visor no permite cuadros de confirmación
  window.alert = m => window.__toast && window.__toast(String(m));

  // Selector de archivos del navegador
  function pick(accept, multiple = true) {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple;
      i.onchange = () => res([...i.files]); i.click();
      setTimeout(() => { if (!i.files?.length) {} }, 0);
    });
  }
  const readAs = (f, how) => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr[how](f); });
  async function toMedia(f) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf') { const id = 'pdf' + (++nFile); bytes[id] = new Uint8Array(await readAs(f, 'readAsArrayBuffer')); return { name: f.name, kind: 'pdf', path: id }; }
    const kind = /^(mp4|webm|mov|m4v|mkv)$/.test(ext) ? 'video' : 'image';
    return { name: f.name, kind, url: kind === 'video' ? URL.createObjectURL(f) : await readAs(f, 'readAsDataURL') };
  }
  const ACCEPT = { visual: 'image/*,video/*', image: 'image/*', video: 'video/*', pdf: 'application/pdf' };

  // Importador de Biblias (el mismo código de la app, leyendo el archivo elegido)
  let BIBLE_TEXT = '';
  const parseBible = (function () {
    const module = { exports: {} };
    const require = n => n === 'fs' ? { readFileSync: () => BIBLE_TEXT } : { basename: (p, e) => p.replace(e || '', ''), extname: p => (p.match(/\.[^.]+$/) || [''])[0] };
    // Importa Biblias en formato Zefania XML o JSON a un formato interno:
// { name, books: [{ name, chapters: [[ "v1", "v2", ... ], ...] }] }
const fs = require('fs');
const path = require('path');

const BOOKS_ES = ['Génesis','Éxodo','Levítico','Números','Deuteronomio','Josué','Jueces','Rut','1 Samuel','2 Samuel','1 Reyes','2 Reyes','1 Crónicas','2 Crónicas','Esdras','Nehemías','Ester','Job','Salmos','Proverbios','Eclesiastés','Cantares','Isaías','Jeremías','Lamentaciones','Ezequiel','Daniel','Oseas','Joel','Amós','Abdías','Jonás','Miqueas','Nahúm','Habacuc','Sofonías','Hageo','Zacarías','Malaquías','Mateo','Marcos','Lucas','Juan','Hechos','Romanos','1 Corintios','2 Corintios','Gálatas','Efesios','Filipenses','Colosenses','1 Tesalonicenses','2 Tesalonicenses','1 Timoteo','2 Timoteo','Tito','Filemón','Hebreos','Santiago','1 Pedro','2 Pedro','1 Juan','2 Juan','3 Juan','Judas','Apocalipsis'];

const decode = s => s
  .replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const attr = (tag, name) => { const m = tag.match(new RegExp(name + '\\s*=\\s*"([^"]*)"', 'i')); return m ? m[1] : null; };

function parseZefania(xml, fallbackName) {
  const title = (xml.match(/<title>([\s\S]*?)<\/title>/i) || [])[1];
  const bibleName = attr((xml.match(/<XMLBIBLE[^>]*>/i) || [''])[0], 'biblename');
  const books = [];
  const bookRe = /<BIBLEBOOK([^>]*)>([\s\S]*?)<\/BIBLEBOOK>/gi;
  let bm;
  while ((bm = bookRe.exec(xml))) {
    const num = parseInt(attr(bm[1], 'bnumber')) || books.length + 1;
    const name = attr(bm[1], 'bname') || BOOKS_ES[num - 1] || ('Libro ' + num);
    const chapters = [];
    const chRe = /<CHAPTER([^>]*)>([\s\S]*?)<\/CHAPTER>/gi;
    let cm;
    while ((cm = chRe.exec(bm[2]))) {
      const cn = parseInt(attr(cm[1], 'cnumber')) || chapters.length + 1;
      const verses = [];
      const vRe = /<VERS([^>]*)>([\s\S]*?)<\/VERS>/gi;
      let vm;
      while ((vm = vRe.exec(cm[2]))) {
        const vn = parseInt(attr(vm[1], 'vnumber')) || verses.length + 1;
        verses[vn - 1] = decode(vm[2]);
      }
      chapters[cn - 1] = Array.from(verses, v => v || '');
    }
    const finalName = num <= 66 ? BOOKS_ES[num - 1] : name;
    books.push({ num, name: finalName, chapters: Array.from(chapters, c => c || []) });
  }
  books.sort((a, b) => a.num - b.num);
  return { name: bibleName || decode(title || '') || fallbackName, books };
}
// Si el XML trae nombres en inglés, usamos los nombres en español
function isSpanish(n) { return BOOKS_ES.some(b => b.toLowerCase().replace(/[áéíóú]/g, c => 'aeiou'['áéíóú'.indexOf(c)]) === n.toLowerCase().replace(/[áéíóú]/g, c => 'aeiou'['áéíóú'.indexOf(c)])); }

function parseJSON(data, fallbackName) {
  // Formato interno propio
  if (data.books && Array.isArray(data.books)) {
    return { name: data.name || fallbackName, short: data.short || '', books: data.books.map((b, i) => ({ num: i + 1, name: b.name || BOOKS_ES[i], chapters: b.chapters })) };
  }
  // Formato tipo [{abbrev, name?, chapters:[[...]]}] (muy común en GitHub)
  if (Array.isArray(data) && data[0] && data[0].chapters) {
    return { name: fallbackName, books: data.map((b, i) => ({ num: i + 1, name: b.name || BOOKS_ES[i] || b.abbrev, chapters: b.chapters })) };
  }
  throw new Error('Formato JSON de Biblia no reconocido');
}

const OSIS = ['Gen','Exod','Lev','Num','Deut','Josh','Judg','Ruth','1Sam','2Sam','1Kgs','2Kgs','1Chr','2Chr','Ezra','Neh','Esth','Job','Ps','Prov','Eccl','Song','Isa','Jer','Lam','Ezek','Dan','Hos','Joel','Amos','Obad','Jonah','Mic','Nah','Hab','Zeph','Hag','Zech','Mal','Matt','Mark','Luke','John','Acts','Rom','1Cor','2Cor','Gal','Eph','Phil','Col','1Thess','2Thess','1Tim','2Tim','Titus','Phlm','Heb','Jas','1Pet','2Pet','1John','2John','3John','Jude','Rev'];
function parseOSIS(xml, fallbackName) {
  const title = decode((xml.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '') || fallbackName;
  const books = OSIS.map((_, i) => ({ num: i + 1, name: BOOKS_ES[i], chapters: [] }));
  const put = (id, text) => {
    const [b, c, v] = id.split('.'); const bi = OSIS.indexOf(b); if (bi < 0 || !c || !v) return;
    const ch = books[bi].chapters[+c - 1] || (books[bi].chapters[+c - 1] = []);
    ch[+v - 1] = decode(text);
  };
  let m;
  const cont = /<verse\b[^>]*osisID="([^"]+)"[^>]*>([\s\S]*?)<\/verse>/g;
  while ((m = cont.exec(xml))) put(m[1].split(' ')[0], m[2]);
  const mile = /<verse\b[^>]*sID="[^"]*"[^>]*osisID="([^"]+)"[^>]*\/>([\s\S]*?)<verse\b[^>]*eID=/g;
  while ((m = mile.exec(xml))) put(m[1].split(' ')[0], m[2]);
  const used = books.filter(b => b.chapters.length).map(b => ({ ...b, chapters: Array.from(b.chapters, c => Array.from(c || [], v => v || '')) }));
  return { name: title, books: used };
}

function parseBibleFile(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const fallback = path.basename(file, path.extname(file));
  if (raw.trimStart().startsWith('<')) return /<osis\b/i.test(raw) ? parseOSIS(raw, fallback) : parseZefania(raw, fallback);
  return parseJSON(JSON.parse(raw), fallback);
}

module.exports = { parseBibleFile, BOOKS_ES };

    return module.exports.parseBibleFile;
  })();

  const QR = t => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="170" height="170"><rect width="170" height="170" fill="#fff"/><text x="85" y="78" font-family="Arial" font-size="14" text-anchor="middle" fill="#333">El código QR</text><text x="85" y="98" font-family="Arial" font-size="14" text-anchor="middle" fill="#333">aparece en la app</text></svg>`);

  window.api = {
    dbGet: async (n, d) => JSON.parse(JSON.stringify(mem[n] ?? d)),
    dbSet: async (n, o) => { mem[n] = JSON.parse(JSON.stringify(o)); return true; },
    displays: async () => [
      { id: 1, n: 1, primary: true, w: 1920, h: 1080, label: 'Pantalla 1 — 1920×1080 (principal)' },
      { id: 2, n: 2, primary: false, w: 1920, h: 1080, label: 'Pantalla 2 — 1920×1080 (proyector)' },
      { id: 3, n: 3, primary: false, w: 1920, h: 1080, label: 'Pantalla 3 — 1920×1080 (tele del frente)' }],
    identify: async () => window.__demoIdentify(),
    openOutput: async kind => { status[kind] = true; window.__demoOpen(kind); return { ...status }; },
    closeOutput: async kind => { status[kind] = false; window.__demoClose(kind); return { ...status }; },
    outputStatus: async () => ({ ...status }),
    sendLive: (out, meta) => { window.__demoOut = out; window.__demoMeta = meta; window.__demoRender && window.__demoRender(); window.__studioLive && window.__studioLive(out); },
    sendKey: () => {}, focusControl: () => {},
    importMedia: async kind => Promise.all((await pick(ACCEPT[kind] || 'image/*,video/*,application/pdf')).map(toMedia)),
    importPaths: async ids => Promise.all(ids.map(id => files[id]).filter(Boolean).map(toMedia)),
    pathForFile: f => { const id = 'f' + (++nFile); files[id] = f; return id; },
    readFile: async id => bytes[id],
    saveDataUrl: async (d, n) => ({ name: n, kind: 'image', url: d }),
    importFonts: async () => Promise.all((await pick('.ttf,.otf,.woff,.woff2')).map(async f => ({ family: f.name.replace(/\.[^.]+$/, '').replace(/[-_](Regular|Bold|Medium|Black|Light|SemiBold|ExtraBold)$/i, ''), url: await readAs(f, 'readAsDataURL') }))),
    importSongs: async () => (await Promise.all((await pick('.txt,.json,.cho,.chordpro,.pro')).map(async f => {
      let text = (await readAs(f, 'readAsText')).replace(/^\uFEFF/, ''); let title = f.name.replace(/\.[^.]+$/, '');
      if (/\.json$/i.test(f.name)) { try { const arr = JSON.parse(text); return (Array.isArray(arr) ? arr : arr.songs || []).map(x => { const L = x.lyrics || {}; const paras = (L.paragraphs || []).map(p => String(p.text || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, '')).join('\n').trim()).filter(Boolean); return { id: 'holyrics-' + x.id, title: String(x.title || '').trim(), artist: String(x.artist || x.author || '').trim(), key: String(x.key || '').trim(), text: paras.length ? paras.join('\n\n') : String(L.full_text || '').trim() }; }).filter(s => s.title && s.text); } catch { return []; } }
      const lines = text.replace(/\r/g, '').split('\n'); if (lines[0]?.trim().toLowerCase() === title.toLowerCase()) lines.shift();
      return [{ title, text: lines.join('\n').trim() }];
    }))).flat(),
    importBible: async () => {
      const out = [];
      for (const f of await pick('.xml,.json,.osis')) {
        BIBLE_TEXT = await readAs(f, 'readAsText');
        const b = parseBible(f.name); b.id = 'b' + (++nFile); BIBLES[b.id] = b; out.push({ id: b.id, name: b.name });
      }
      return out;
    },
    listBibles: async () => Object.values(BIBLES).map(b => ({ id: b.id, name: b.name, short: b.short || '' })),
    openExternal: async url => { window.open(url, '_blank'); },
    hideOutput: async () => true, showOutput: async () => true,
    updateInfo: async () => ({ shell: '1.5.0 (demo)', repo: '', auto: true }), updateCheck: async () => ({ error: 'En la demo online no hay actualizaciones; en el programa instalado sí.' }), updateRestart: async () => {}, updateRollback: async () => {}, onUpdate: () => {},
    appVersion: async () => '1.5.0 (demo)',
    onMediaProgress: () => {}, onBibleProgress: () => {},
    bibleCatalog: async () => ({ ok: true, list: [
      { key: 'valera', name: 'Reina Valera (1909)', lang: 'es', language: 'Spanish', license: 'Permiso de distribución (CrossWire)', url: 'https://api.getbible.net/v2/valera.json' },
      { key: 'sse', name: 'Sagradas Escrituras (1569)', lang: 'es', language: 'Spanish', license: 'Dominio público', url: 'https://api.getbible.net/v2/sse.json' },
      { key: 'rv1858', name: 'Reina Valera NT (1858)', lang: 'es', language: 'Spanish', license: 'Dominio público', url: 'https://api.getbible.net/v2/rv1858.json' },
      { key: 'kjv', name: 'King James Version', lang: 'en', language: 'English', license: 'Dominio público', url: 'https://api.getbible.net/v2/kjv.json' }] }),
    downloadBible: async () => ({ ok: false, error: 'en la demo online no se descargan Biblias; en el programa instalado sí' }),
    getBible: async id => JSON.parse(JSON.stringify(BIBLES[id])),
    renameBible: async (id, n) => { BIBLES[id].name = n; return true; },
    deleteBible: async id => { delete BIBLES[id]; return true; },
    captureSources: async () => [],
    remoteInfo: async () => ({ ips: ['192.168.0.25'], port: 8090, base: 'http://192.168.0.25:8090', qrRemote: QR(), qrPreacher: QR(), obs: 'http://localhost:8090/obs' }),
    dataFolder: async () => 'C:\\Users\\Iglesia\\AppData\\Roaming\\ICERC Presenter\\data',
    openFolder: async () => window.__toast('En la app se abre la carpeta de datos'),
    onLive: () => {}, onKey: () => {}, onUpload: () => {},
    onRemote: cb => { cbRemote = cb; },
    onOutputStatus: cb => { cbOutput = cb; },
    sendRemote: () => {}, studioState: () => {}, onStudioState: () => {},
    _setStatus: (k, v) => { status[k] = v; cbOutput && cbOutput({ ...status }); }
  };
})();
