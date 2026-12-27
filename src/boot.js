// ICERC Presenter — arranque.
// Si hay una actualización de código descargada (en la carpeta de datos del usuario), se usa esa;
// si no, la que vino con el instalador. Así los arreglos llegan a todas las compus sin reinstalar.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const Module = require('module');

const UP = path.join(app.getPath('userData'), 'update');
const appDir = path.join(__dirname, '..');
// los módulos (ws, qrcode, pdfjs…) siempre se toman de la instalación
process.env.NODE_PATH = [path.join(appDir, 'node_modules'), process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
Module._initPaths();

const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
global.ICERC_SHELL = { appDir, version: app.getVersion(), codeVersion: null, codeDir: null, cmp, UP };

let entry = path.join(__dirname, 'main.js');
try {
  const curFile = path.join(UP, 'current.json');
  if (fs.existsSync(curFile)) {
    const cur = JSON.parse(fs.readFileSync(curFile, 'utf8'));
    const dir = path.join(UP, cur.dir || '');
    const flag = path.join(UP, 'booting');
    const usable = cmp(cur.version, app.getVersion()) > 0 && (!cur.minShell || cmp(app.getVersion(), cur.minShell) >= 0) && fs.existsSync(path.join(dir, 'main.js'));
    // si la última vez esta actualización no llegó a abrir la ventana, se descarta y se vuelve a la instalada
    const crashed = fs.existsSync(flag) && fs.readFileSync(flag, 'utf8') === cur.version;
    if (usable && !crashed) {
      fs.writeFileSync(flag, cur.version);
      global.ICERC_SHELL.codeVersion = cur.version; global.ICERC_SHELL.codeDir = dir;
      entry = path.join(dir, 'main.js');
    } else if (crashed || !usable) {
      if (crashed) fs.writeFileSync(path.join(UP, 'failed.json'), JSON.stringify({ ...cur, failedAt: new Date().toISOString() }));
      fs.rmSync(curFile, { force: true }); fs.rmSync(flag, { force: true });
      // vuelve a la última actualización que sí funcionaba (o a la instalada)
      const prev = path.join(UP, 'previous.json');
      if (crashed && fs.existsSync(prev)) {
        const p = JSON.parse(fs.readFileSync(prev, 'utf8')), pdir = path.join(UP, p.dir || '');
        if (cmp(p.version, app.getVersion()) > 0 && fs.existsSync(path.join(pdir, 'main.js'))) {
          fs.renameSync(prev, curFile); fs.writeFileSync(flag, p.version);
          global.ICERC_SHELL.codeVersion = p.version; global.ICERC_SHELL.codeDir = pdir; entry = path.join(pdir, 'main.js');
        }
      }
    }
  }
} catch (e) { console.error('actualización', e); }

try { require(entry); }
catch (e) {
  // la actualización falló al cargar: se marca y se reinicia con la versión instalada
  if (entry !== path.join(__dirname, 'main.js')) {
    // queda marcada como fallida; al reiniciar, boot.js vuelve a la anterior que funcionaba
    try { fs.writeFileSync(path.join(UP, 'booting'), global.ICERC_SHELL.codeVersion || ''); } catch {}
    app.relaunch(); app.exit(0);
  } else throw e;
}
