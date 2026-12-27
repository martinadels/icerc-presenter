// Lee archivos de canciones de otros programas detectando el formato por el contenido:
// .mufl / .muf de Holyrics (zip, JSON, XML o comprimidos), JSON de Holyrics, XML (OpenLyrics y otros),
// texto y ChordPro. Devuelve { songs: [...], format, warnings: [...] }.
const path = require('path');
const zlib = require('zlib');
const AdmZip = require('adm-zip');
const holyricsJson = require('./holyrics-json');

const clean = s => String(s == null ? '' : s).replace(/\r/g, '').replace(/^\uFEFF/, '');
const decodeEntities = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const stripHtml = s => decodeEntities(String(s).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|line)>/gi, '\n').replace(/<[^>]+>/g, ''));
const tidy = t => clean(t).split('\n').map(l => l.replace(/\s+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();

function toText(buf) {
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) return buf.slice(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) { const b = Buffer.from(buf.slice(2)); b.swap16(); return b.toString('utf16le'); }
  // UTF-16 sin BOM (muchos ceros alternados)
  let z = 0; for (let i = 1; i < Math.min(buf.length, 400); i += 2) if (buf[i] === 0) z++;
  if (buf.length > 20 && z > Math.min(buf.length, 400) / 2 * 0.6) return buf.toString('utf16le');
  const u = buf.toString('utf8');
  return /\uFFFD/.test(u) ? buf.toString('latin1') : u;
}
const entropy = buf => { const c = new Array(256).fill(0); for (const x of buf) c[x]++; return -c.reduce((h, v) => v ? h + v / buf.length * Math.log2(v / buf.length) : h, 0); };
const isBinary = buf => { let bad = 0; const n = Math.min(buf.length, 2000); for (let i = 0; i < n; i++) { const c = buf[i]; if (c < 9 || (c > 13 && c < 32)) bad++; } return n && bad / n > 0.1; };

// ---------- JSON ----------
const pick = (o, keys) => { for (const k of keys) { const hit = Object.keys(o).find(x => x.toLowerCase() === k); if (hit && o[hit] != null && o[hit] !== '') return o[hit]; } return ''; };
function lyricsFrom(v) {
  if (v == null) return '';
  if (typeof v === 'string') return /<[a-z][\s\S]*>/i.test(v) ? stripHtml(v) : v;
  if (Array.isArray(v)) return v.map(x => typeof x === 'string' ? x : lyricsFrom(pick(x, ['text', 'texto', 'lyrics', 'content', 'lines', 'slide']) || x.paragraph || '')).filter(Boolean).join('\n\n');
  if (typeof v === 'object') return lyricsFrom(pick(v, ['paragraphs', 'full_text', 'text', 'slides', 'verses', 'parts']));
  return '';
}
function jsonSongs(data) {
  // formato de exportación de Holyrics (id + title + lyrics.paragraphs)
  const arr = Array.isArray(data) ? data : (data.songs || data.musics || data.music || data.items || data.data || null);
  const list = Array.isArray(arr) ? arr : (data && typeof data === 'object' ? [data] : []);
  const hol = holyricsJson(list);
  if (hol.length) return hol;
  return list.map((x, i) => {
    if (!x || typeof x !== 'object') return null;
    const title = String(pick(x, ['title', 'titulo', 'título', 'name', 'nombre', 'nome']) || '').trim();
    const text = tidy(lyricsFrom(pick(x, ['lyrics', 'letra', 'letras', 'text', 'texto', 'content', 'paragraphs', 'slides', 'verses'])));
    return title || text ? { id: x.id != null ? 'holyrics-' + x.id : undefined, title: title || 'Canción ' + (i + 1), artist: String(pick(x, ['artist', 'artista', 'author', 'autor']) || '').trim(), key: String(pick(x, ['key', 'tono', 'tom']) || '').trim(), text } : null;
  }).filter(s => s && s.text);
}

// ---------- XML ----------
function xmlTag(src, names) { for (const n of names) { const m = src.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i')); if (m) return decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim(); } return ''; }
function xmlSongs(src) {
  // OpenLyrics
  if (/<song[\s>]/i.test(src) && /<lyrics[\s>]/i.test(src) && /<verse[\s>]/i.test(src)) {
    const title = xmlTag(src, ['title']);
    const verses = [...src.matchAll(/<verse[^>]*>([\s\S]*?)<\/verse>/gi)].map(m => stripHtml(m[1].replace(/<lines[^>]*>/gi, '').replace(/<\/lines>/gi, '\n')).trim()).filter(Boolean);
    return [{ title: title || 'Canción', artist: xmlTag(src, ['author']), key: xmlTag(src, ['key']), text: tidy(verses.join('\n\n')) }];
  }
  // varias canciones dentro de <song>/<music>/<musica>
  const blocks = [...src.matchAll(/<(song|music|musica|música|cancion|canción)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => m[2]);
  const parts = blocks.length ? blocks : [src];
  return parts.map((b, i) => {
    const title = xmlTag(b, ['title', 'titulo', 'título', 'name', 'nome', 'nombre']);
    let text = '';
    const paras = [...b.matchAll(/<(paragraph|slide|verse|estrofa|parrafo|párrafo)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => stripHtml(m[2]).trim()).filter(Boolean);
    if (paras.length) text = paras.join('\n\n');
    else text = (() => { for (const n of ['lyrics', 'letra', 'text', 'texto', 'full_text', 'content']) { const m = b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i')); if (m) return stripHtml(m[1]); } return ''; })();
    return { title: title || 'Canción ' + (i + 1), artist: xmlTag(b, ['artist', 'artista', 'author', 'autor']), key: xmlTag(b, ['key', 'tono', 'tom']), text: tidy(text) };
  }).filter(s => s.text);
}

// ---------- texto / ChordPro ----------
function textSong(text, name) {
  text = clean(text);
  let title = name ? path.basename(name, path.extname(name)) : 'Canción';
  const tm = text.match(/\{(?:title|t):\s*([^}]+)\}/i);
  if (tm) { title = tm[1].trim(); text = text.replace(/\{[^}]*\}\s*\n?/g, ''); }
  const lines = text.split('\n');
  if (lines[0] && lines[0].trim().toLowerCase() === title.toLowerCase()) lines.shift();
  return { title, text: tidy(lines.join('\n')) };
}

// ---------- binario desconocido (por ejemplo objetos de Java): rescata los textos ----------
function stringsSongs(buf, name) {
  const runs = []; const s = buf.toString('latin1');
  // cadenas de Java serializado: 0x74 + largo (2 bytes) + texto
  for (let i = 0; i < buf.length - 3; i++) if (buf[i] === 0x74) { const n = buf.readUInt16BE(i + 1); if (n > 1 && i + 3 + n <= buf.length) { const t = buf.slice(i + 3, i + 3 + n).toString('utf8'); if (!/[\x00-\x08\uFFFD]/.test(t)) { runs.push(t); i += 2 + n; } } }
  if (!runs.length) for (const m of s.matchAll(/[\t\n\r\x20-\x7E\xA0-\xFF]{4,}/g)) runs.push(Buffer.from(m[0], 'latin1').toString('utf8'));
  const songs = [];
  runs.forEach((t, i) => {
    if ((t.match(/\n/g) || []).length >= 2 && t.length > 40) {
      const title = runs.slice(Math.max(0, i - 6), i).find(x => x.length > 1 && x.length < 90 && !/\n/.test(x) && /[a-záéíóúñ]/i.test(x) && !/^[a-z]+(\.[a-z]+)+$/i.test(x) && !/^\w+$/.test(x)) || (name ? path.basename(name, path.extname(name)) : 'Canción');
      songs.push({ title: title.trim(), text: tidy(/<[a-z][\s\S]*>/i.test(t) ? stripHtml(t) : t) });
    }
  });
  return songs;
}

function parse(buf, name = '', depth = 0, out = { songs: [], format: '', warnings: [] }) {
  if (!buf || !buf.length || depth > 4) return out;
  const setFmt = f => { if (!out.format) out.format = f; };
  // ZIP
  if (buf[0] === 0x50 && buf[1] === 0x4B) {
    setFmt('zip');
    let zip; try { zip = new AdmZip(buf); } catch (e) { out.warnings.push('No se pudo abrir el archivo comprimido'); return out; }
    for (const e of zip.getEntries()) { if (e.isDirectory || /(^|\/)(__MACOSX|\.)/.test(e.entryName) || /\.(jpe?g|png|gif|bmp|webp|mp4|mov|mp3|wav|ttf|otf)$/i.test(e.entryName)) continue; parse(e.getData(), e.entryName, depth + 1, out); }
    return out;
  }
  // GZIP / ZLIB
  if (buf[0] === 0x1F && buf[1] === 0x8B) { setFmt('gzip'); try { return parse(zlib.gunzipSync(buf), name, depth + 1, out); } catch { } }
  if (buf[0] === 0x78 && [0x01, 0x5E, 0x9C, 0xDA].includes(buf[1])) { try { const d = zlib.inflateSync(buf); setFmt('zlib'); return parse(d, name, depth + 1, out); } catch { } }
  // .mufl / .muf cifrados por Holyrics: bloques de 16 bytes sin ninguna estructura reconocible
  if (/\.(mufl|muf)$/i.test(name) && buf.length % 16 === 0 && entropy(buf) > 7.5) {
    setFmt('cifrado');
    out.warnings.push(`${path.basename(name)}: Holyrics guarda este archivo cifrado y solo Holyrics lo puede abrir. Exportá las canciones desde Holyrics en JSON (como el archivo de 182 canciones que ya importaste) o copiá la letra y usá “🌐 Buscar en internet” → “📋 Pegar del portapapeles”.`);
    return out;
  }
  // objetos de Java serializados (Holyrics está hecho en Java)
  if (buf[0] === 0xAC && buf[1] === 0xED) setFmt('java');
  if ((buf[0] === 0xAC && buf[1] === 0xED) || isBinary(buf)) {
    const got = stringsSongs(buf, name);
    if (got.length) { setFmt('binario'); out.format = out.format === 'java' ? 'java' : out.format; out.songs.push(...got); out.warnings.push(`${path.basename(name) || 'El archivo'}: formato interno desconocido, la letra se rescató de forma aproximada; revisala antes de importar.`); }
    return out;
  }
  const text = toText(buf).replace(/^\uFEFF/, '');
  const tr = text.trim();
  // base64 (un archivo entero codificado)
  if (tr.length > 40 && /^[A-Za-z0-9+/=\s]+$/.test(tr) && !/\s{2,}\S/.test(tr.slice(0, 200))) {
    try { const d = Buffer.from(tr, 'base64'); if (d.length > 20) { const before = out.songs.length; parse(d, name, depth + 1, out); if (out.songs.length > before) return out; } } catch { }
  }
  if (/^[\[{]/.test(tr)) {
    try { const got = jsonSongs(JSON.parse(tr)); setFmt('json'); out.songs.push(...got); return out; } catch { }
    // varias líneas JSON (una canción por línea)
    const lines = tr.split('\n').filter(l => /^\s*\{/.test(l));
    if (lines.length > 1) { try { const got = jsonSongs(lines.map(l => JSON.parse(l))); setFmt('json'); out.songs.push(...got); return out; } catch { } }
  }
  if (/^<\?xml|^<[a-z]/i.test(tr)) { const got = xmlSongs(tr); if (got.length) { setFmt('xml'); out.songs.push(...got); return out; } }
  if (/\.(json|xml|plist|properties|ini|cfg|db)$/i.test(name)) return out; // datos que no son letras
  if (tr) { setFmt('texto'); out.songs.push(textSong(text, name)); }
  return out;
}

function readSongFile(file) {
  const fs = require('fs');
  const buf = fs.readFileSync(file);
  const r = parse(buf, path.basename(file));
  r.songs = r.songs.filter(s => s && s.title && s.text).map(s => ({ ...s, title: String(s.title).trim(), text: s.text }));
  if (!r.songs.length && r.format !== 'cifrado') r.warnings.push(`${path.basename(file)}: no se encontraron canciones (formato no reconocido; primeros bytes ${buf.slice(0, 8).toString('hex')}).`);
  return r;
}
module.exports = { readSongFile, parse };

if (require.main === module) {
  for (const f of process.argv.slice(2)) { const r = readSongFile(f); console.log(f, '→', r.format, r.songs.length, 'canciones', r.warnings); r.songs.slice(0, 3).forEach(s => console.log(' •', s.title, '|', s.artist || '', '|', s.text.slice(0, 80).replace(/\n/g, ' / '))); }
}
