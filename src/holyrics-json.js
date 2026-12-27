// Convierte una exportación JSON de Holyrics a canciones de ICERC Presenter
const fs = require('fs');
function holyricsSongs(arr) {
  return (Array.isArray(arr) ? arr : arr.songs || []).map(x => {
    const L = x.lyrics || {};
    const paras = (L.paragraphs || []).map(p => String(p.text || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, '')).join('\n').trim()).filter(Boolean);
    const text = (paras.length ? paras.join('\n\n') : String(L.full_text || '').replace(/\r/g, '').trim());
    return { id: 'holyrics-' + x.id, title: String(x.title || '').trim(), artist: String(x.artist || x.author || '').trim(), key: String(x.key || '').trim(), text, note: x.note || '', copyright: x.copyright || '' };
  }).filter(s => s.title && s.text);
}
module.exports = holyricsSongs;
if (require.main === module) {
  const songs = holyricsSongs(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
  fs.writeFileSync(process.argv[3], JSON.stringify(songs, null, 1));
  console.log(songs.length, 'canciones');
}
