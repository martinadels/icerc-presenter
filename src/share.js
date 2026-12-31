// ICERC Presenter — exportar, importar y respaldar todo en un archivo .icerc (zip)
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const AdmZip = require('adm-zip');

const TOKEN = '{{ICERC_DATA}}';
const LISTS = ['songs', 'media', 'backgrounds', 'announcements', 'setlists', 'themes', 'presentations'];

module.exports = function makeShare({ DATA, MEDIA, FONTS, BIBLES, version }) {
  const dataUrl = pathToFileURL(DATA).href;
  const read = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return def; } };
  const write = (f, o) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(o, null, 1));
  // nombres de archivos de /media y /fonts que aparecen en un texto
  const refs = (text, folder) => {
    const out = new Set(), re = new RegExp(dataUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/' + folder + '/([^"\\\\)\\s]+)', 'g');
    let m; while ((m = re.exec(text))) out.add(decodeURIComponent(m[1]));
    return out;
  };

  // opts.cats: { songs, setlists, themes, media, announcements, presentations, bibles, studio, settings }
  // opts.songIds: limitar canciones; opts.setlistIds: limitar cultos
  function exportTo(file, opts = {}) {
    const cats = opts.cats || { songs: 1, setlists: 1, themes: 1, media: 1, announcements: 1, presentations: 1, bibles: 1, studio: 1, settings: 1 };
    const all = Object.fromEntries(LISTS.map(k => [k, read(k + '.json', [])]));
    const pick = Object.fromEntries(LISTS.map(k => [k, []]));
    const addById = (k, id) => { const x = all[k].find(i => i.id === id); if (x && !pick[k].includes(x)) pick[k].push(x); };
    if (cats.songs) for (const s of all.songs) if (!opts.songIds || opts.songIds.includes(s.id)) addById('songs', s.id);
    if (cats.setlists) for (const sl of all.setlists) {
      if (opts.setlistIds && !opts.setlistIds.includes(sl.id)) continue;
      pick.setlists.push(sl);
      for (const it of sl.items || []) {
        if (it.type === 'song') addById('songs', it.id);
        if (it.type === 'songlist') (it.songIds || []).forEach(id => addById('songs', id));
        if (it.type === 'announcement') addById('announcements', it.id);
        if (it.type === 'media') addById('media', it.id);
        if (it.type === 'pres') addById('presentations', it.id);
      }
    }
    if (cats.themes) { pick.themes = all.themes.slice(); pick.backgrounds = all.backgrounds.slice(); }
    for (const s of pick.songs) if (s.themeId) addById('themes', s.themeId);
    if (cats.media) pick.media = all.media.slice();
    if (cats.announcements) pick.announcements = all.announcements.slice();
    if (cats.presentations) pick.presentations = all.presentations.slice();
    const zip = new AdmZip();
    const files = {};
    for (const k of LISTS) if (pick[k].length) files[k + '.json'] = JSON.stringify(pick[k]);
    if (cats.settings) { const st = read('settings.json', {}); // las contraseñas y claves no viajan en los respaldos
      if (st.obs && st.obs.ws) st.obs = { ...st.obs, ws: { ...st.obs.ws, password: '' } };
      if (st.ai) st.ai = { ...st.ai, key: '' };
      files['settings.json'] = JSON.stringify(st); }
    else { const st = read('settings.json', {}); files['settings.json'] = JSON.stringify({ fonts: st.fonts || [] }); }
    if (cats.studio) { const st = read('stream.json', null); if (st) { const c = { ...st }; delete c.targets; files['stream.json'] = JSON.stringify(c); } }
    // medios y fuentes usados
    const allText = Object.values(files).join('\n');
    const media = refs(allText, 'media'), fonts = refs(allText, 'fonts');
    for (const [name, txt] of Object.entries(files)) zip.addFile('data/' + name, Buffer.from(txt.split(dataUrl).join(TOKEN), 'utf8'));
    for (const n of media) { const p = path.join(MEDIA, n); if (fs.existsSync(p)) zip.addLocalFile(p, 'media'); }
    for (const n of fonts) { const p = path.join(FONTS, n); if (fs.existsSync(p)) zip.addLocalFile(p, 'fonts'); }
    let bibles = 0;
    if (cats.bibles) for (const f of fs.readdirSync(BIBLES).filter(f => f.endsWith('.json'))) { zip.addLocalFile(path.join(BIBLES, f), 'bibles'); bibles++; }
    const summary = { songs: pick.songs.length, setlists: pick.setlists.length, themes: pick.themes.length, media: media.size, bibles, studio: !!files['stream.json'] };
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ app: 'ICERC Presenter', version, created: new Date().toISOString(), summary }, null, 1)));
    zip.writeZip(file);
    return summary;
  }

  // Suma lo que trae el archivo a lo que ya hay (mismo id = se actualiza; nuevo = se agrega)
  function importFrom(file) {
    const zip = new AdmZip(file);
    const man = zip.getEntry('manifest.json');
    if (!man) throw new Error('El archivo no es un paquete de ICERC Presenter.');
    const txt = name => { const e = zip.getEntry('data/' + name); return e ? zip.readAsText(e).split(TOKEN).join(dataUrl) : null; };
    const res = { songs: 0, setlists: 0, themes: 0, media: 0, bibles: 0, scenes: 0 };
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      const [dir, name] = e.entryName.split('/');
      if (!name) continue;
      const dest = dir === 'media' ? MEDIA : dir === 'fonts' ? FONTS : dir === 'bibles' ? BIBLES : null;
      if (!dest) continue;
      const p = path.join(dest, path.basename(name));
      if (!fs.existsSync(p)) { fs.writeFileSync(p, e.getData()); if (dir === 'media') res.media++; if (dir === 'bibles') res.bibles++; }
    }
    for (const k of LISTS) {
      const t = txt(k + '.json'); if (!t) continue;
      const inc = JSON.parse(t), cur = read(k + '.json', []);
      for (const x of inc) { const i = cur.findIndex(c => c.id === x.id); if (i >= 0) cur[i] = x; else cur.push(x); }
      write(k + '.json', cur);
      if (res[k] !== undefined) res[k] = inc.length;
    }
    const st = txt('settings.json');
    if (st) {
      const inc = JSON.parse(st), cur = read('settings.json', {});
      const fonts = [...(cur.fonts || [])];
      for (const f of inc.fonts || []) if (!fonts.find(x => x.family === f.family)) fonts.push(f);
      const merged = { ...inc, ...cur, fonts };
      for (const k of ['main', 'stage', 'obs', 'general']) if (inc[k] || cur[k]) merged[k] = { ...(inc[k] || {}), ...(cur[k] || {}) };
      if (!cur.main?.defaultTheme && inc.main?.defaultTheme) merged.main.defaultTheme = inc.main.defaultTheme;
      write('settings.json', merged);
    }
    const sm = txt('stream.json');
    if (sm) {
      const inc = JSON.parse(sm), cur = read('stream.json', null);
      if (!cur || !Array.isArray(cur.scenes)) write('stream.json', inc);
      else {
        for (const sc of inc.scenes || []) { const i = cur.scenes.findIndex(c => c.id === sc.id); if (i >= 0) cur.scenes[i] = sc; else cur.scenes.push(sc); res.scenes++; }
        cur.lowerthirds = cur.lowerthirds || [];
        for (const l of inc.lowerthirds || []) if (!cur.lowerthirds.find(x => x.id === l.id)) cur.lowerthirds.push(l);
        for (const k of ['lt', 'lyr', 'panel']) if (inc[k] && !cur[k]) cur[k] = inc[k];
        write('stream.json', cur);
      }
    }
    return res;
  }

  // Respaldo automático diario (se guardan los últimos 14)
  function autoBackup(dir, force = false) {
    fs.mkdirSync(dir, { recursive: true });
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const name = `Respaldo ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.icerc`;
    const file = path.join(dir, name);
    if (!force && fs.existsSync(file)) return null;
    exportTo(file + '.tmp', {});
    fs.renameSync(file + '.tmp', file);
    const old = fs.readdirSync(dir).filter(f => /^Respaldo .*\.icerc$/.test(f)).sort();
    while (old.length > 14) fs.rmSync(path.join(dir, old.shift()), { force: true });
    return file;
  }
  function lastBackup(dir) {
    try { const f = fs.readdirSync(dir).filter(f => /^Respaldo .*\.icerc$/.test(f)).sort().pop(); return f ? { name: f, path: path.join(dir, f), date: fs.statSync(path.join(dir, f)).mtime.toISOString() } : null; } catch { return null; }
  }
  return { exportTo, importFrom, autoBackup, lastBackup };
};
