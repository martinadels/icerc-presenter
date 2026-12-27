// Arma una actualización de código: dist/update/icerc-update.zip + icerc-update.json
// Uso: node build/make-update.js "Qué cambió" [minShell]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const AdmZip = require('adm-zip');
const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const out = path.join(root, 'dist', 'update');
fs.mkdirSync(out, { recursive: true });
const zip = new AdmZip();
for (const f of fs.readdirSync(path.join(root, 'src'))) {
  const p = path.join(root, 'src', f);
  if (fs.statSync(p).isDirectory()) zip.addLocalFolder(p, f); else zip.addLocalFile(p);
}
const buf = zip.toBuffer();
fs.writeFileSync(path.join(out, 'icerc-update.zip'), buf);
const man = { version: pkg.version, minShell: process.argv[3] || pkg.icercUpdate?.minShell || '1.5.0', sha256: crypto.createHash('sha256').update(buf).digest('hex'), notes: process.argv[2] || '', date: new Date().toISOString() };
fs.writeFileSync(path.join(out, 'icerc-update.json'), JSON.stringify(man, null, 1));
console.log('Actualización', man.version, '→', out, (buf.length / 1024).toFixed(0) + ' KB');
