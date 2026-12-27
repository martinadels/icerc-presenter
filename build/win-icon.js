// Pone el ícono y los datos de versión al .exe de Windows (sin necesitar Wine)
const fs = require('fs');
const ResEdit = require('resedit');
const PE = require('pe-library');
const [exePath, icoPath, version] = process.argv.slice(2);
const exe = PE.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = PE.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const targets = groups.length ? groups.map(g => [g.id, g.lang]) : [[1, 1033]];
for (const [id, lang] of targets) ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map(i => i.data));
const [maj, min, pat] = version.split('.').map(Number);
const vis = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
const vi = vis[0] || ResEdit.Resource.VersionInfo.createEmpty();
const langs = vi.getAllLanguagesForStringValues?.() || [{ lang: 1033, codepage: 1200 }];
for (const l of (langs.length ? langs : [{ lang: 1033, codepage: 1200 }]))
  vi.setStringValues(l, { ProductName: 'ICERC Presenter', FileDescription: 'ICERC Presenter', CompanyName: 'ICERC', LegalCopyright: '© ICERC', OriginalFilename: 'ICERC Presenter.exe', InternalName: 'ICERC Presenter', FileVersion: version, ProductVersion: version });
vi.setFileVersion(maj, min, pat, 0); vi.setProductVersion(maj, min, pat, 0);
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log('Ícono y versión aplicados a', exePath, 'grupos:', targets.map(t => t[0]).join(','));
