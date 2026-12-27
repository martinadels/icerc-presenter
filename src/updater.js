// Actualizaciones automáticas del código (sin reinstalar).
// Cada versión nueva se publica en un repositorio público que solo tiene el paquete de actualización
// (el código del programa queda en un repositorio privado):
//   icerc-update.json  → { version, minShell, sha256, notes }
//   icerc-update.zip   → la carpeta src/ del programa
// La app los descarga, verifica el sha256, los guarda en la carpeta de datos y los usa al abrir de nuevo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');

module.exports = function makeUpdater({ app, net, getConfig, notify }) {
  const S = global.ICERC_SHELL || { version: app.getVersion(), cmp: () => 0, UP: path.join(app.getPath('userData'), 'update') };
  const UP = S.UP;
  const effective = () => S.codeVersion || S.version;
  let state = { checking: false, last: null, ready: null, error: '', needInstaller: null };

  const UPDATES_REPO = 'martinadels/icerc-presenter-updates';
  const cfg = () => { const c = getConfig() || {}; const repo = (c.repo || UPDATES_REPO).trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '').replace(/\.git$/, ''); return { repo, base: c.base || `https://raw.githubusercontent.com/${repo}/main`, auto: c.auto !== false }; };

  async function get(url, asBuffer) {
    const r = await net.fetch(url, { headers: { 'User-Agent': 'ICERC-Presenter', Accept: asBuffer ? 'application/octet-stream' : 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status + (r.status === 404 ? ' (todavía no hay actualizaciones publicadas, o el repositorio no es público)' : ''));
    return asBuffer ? Buffer.from(await r.arrayBuffer()) : r.json();
  }

  async function check(manual = false) {
    const { repo, base } = cfg();
    if (!repo || !base) { state.error = 'Sin origen de actualizaciones configurado'; return info(); }
    if (state.checking) return info();
    state.checking = true; state.error = '';
    try {
      const nc = '?t=' + Date.now();
      const man = JSON.parse((await get(`${base}/icerc-update.json${nc}`, true)).toString('utf8'));
      const rel = { html_url: `https://github.com/${repo}#descargar` };
      state.last = new Date().toISOString();
      let failed = null; try { failed = JSON.parse(fs.readFileSync(path.join(UP, 'failed.json'), 'utf8')); } catch {}
      if (failed && failed.version === man.version) { state.error = `La versión ${man.version} no funcionó en esta compu y se descartó; se espera la próxima.`; return info(); }
      if (S.cmp(man.version, effective()) <= 0) { state.ready = state.ready && S.cmp(state.ready.version, effective()) > 0 ? state.ready : null; return info(); }
      if (man.minShell && S.cmp(S.version, man.minShell) < 0) { state.needInstaller = { version: man.version, url: rel.html_url, notes: man.notes || '' }; notify('update:installer', state.needInstaller); return info(); }
      if (state.ready?.version === man.version) return info();
      const zip = await get(`${base}/icerc-update.zip${nc}`, true);
      const sha = crypto.createHash('sha256').update(zip).digest('hex');
      if (man.sha256 && sha !== man.sha256) {
        // recién publicada: GitHub puede servir unos minutos el paquete anterior desde su caché → se reintenta solo
        if (!state.retryT) state.retryT = setTimeout(() => { state.retryT = null; check(); }, 10 * 60 * 1000);
        throw new Error('La actualización recién se publicó y todavía no terminó de subir; se reintenta sola en 10 minutos.');
      }
      const dirName = 'v' + man.version, dir = path.join(UP, dirName), tmp = dir + '.tmp';
      fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
      new AdmZip(zip).extractAllTo(tmp, true);
      const root = fs.existsSync(path.join(tmp, 'main.js')) ? tmp : path.join(tmp, 'src');
      if (!fs.existsSync(path.join(root, 'main.js')) || !fs.existsSync(path.join(root, 'boot.js'))) throw new Error('La actualización está incompleta');
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(root, dir); fs.rmSync(tmp, { recursive: true, force: true });
      // la que está funcionando ahora queda como respaldo por si la nueva falla
      if (S.codeVersion && S.codeDir) fs.writeFileSync(path.join(UP, 'previous.json'), JSON.stringify({ version: S.codeVersion, dir: path.basename(S.codeDir) }));
      else fs.rmSync(path.join(UP, 'previous.json'), { force: true });
      fs.writeFileSync(path.join(UP, 'current.json'), JSON.stringify({ version: man.version, dir: dirName, minShell: man.minShell || '', notes: man.notes || '', date: new Date().toISOString() }, null, 1));
      // se borran las versiones viejas (queda la nueva y la que está abierta ahora)
      for (const f of fs.readdirSync(UP)) if (/^v\d/.test(f) && f !== dirName && path.join(UP, f) !== S.codeDir) fs.rmSync(path.join(UP, f), { recursive: true, force: true });
      state.ready = { version: man.version, notes: man.notes || '' };
      notify('update:ready', state.ready);
    } catch (e) { state.error = String(e.message || e); if (manual) console.error('actualización', e); }
    finally { state.checking = false; }
    return info();
  }

  function info() {
    const { repo, auto } = cfg();
    let failed = null; try { failed = JSON.parse(fs.readFileSync(path.join(UP, 'failed.json'), 'utf8')); } catch {}
    return { shell: S.version, code: S.codeVersion, version: effective(), repo, auto, last: state.last, ready: state.ready, error: state.error, needInstaller: state.needInstaller, failed, checking: state.checking };
  }
  function rollback() { try { fs.rmSync(path.join(UP, 'current.json'), { force: true }); } catch {} restart(); }
  function restart() { app.relaunch(); app.exit(0); }
  function bootOk() { try { fs.rmSync(path.join(UP, 'booting'), { force: true }); } catch {} }
  function start() {
    fs.mkdirSync(UP, { recursive: true });
    setTimeout(() => { if (cfg().auto) check(); }, 15000);
    setInterval(() => { if (cfg().auto) check(); }, 6 * 3600 * 1000);
  }
  return { check, info, rollback, restart, bootOk, start, effective };
};
