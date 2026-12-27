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
