const electron = require('electron'); const { app, BrowserWindow, screen } = electron; const fs = require('fs');
const UD = '/tmp/tv/ud'; fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD + '/data/bibles', { recursive: true });
fs.copyFileSync('/home/claude/reel/ud/data/bibles/rv1909.json', UD + '/data/bibles/rv1909.json');
fs.copyFileSync('/tmp/tv/tla.json', UD + '/data/bibles/tla-test.json');
app.setPath('userData', UD);
require('/home/claude/icerc-presenter/src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(3500);
  const [w] = BrowserWindow.getAllWindows(); w.setContentSize(1300, 800);
  w.webContents.on('console-message', (e, l, m, ln, src) => { if (l >= 2 && !/Security/.test(m)) console.log('CONSOLE', m, (src||'').split('/').pop()+':'+ln); });
  const C = js => w.webContents.executeJavaScript(js).catch(e => console.log('ERR', e.message));
  const kinds = () => BrowserWindow.getAllWindows().map(x => (x.webContents.getURL().match(/mode=(\w+)/) || [])[1]).filter(Boolean).join(',');
  // retorno asignado a la única pantalla → no se tiene que abrir solo
  const did = screen.getPrimaryDisplay().id;
  await C(`S().screens.stage='${did}'; S().general.autoOpenStage=true; save('settings')`);
  await C(`document.querySelector('[data-tab=bible]').click()`); await wait(800);
  await C(`bnav.book=42; bnav.chapter=2; renderTab(); renderBibleCenter()`); await wait(600);
  await C(`document.querySelectorAll('#vNums .num')[15].click()`); await wait(1500);
  console.log('ventanas con 1 pantalla:', kinds());
  // 2 versiones
  await C(`document.querySelector('#bTwo').click()`); await wait(600);
  console.log('menu', await C(`document.querySelector('#ctxMenu').innerText.replace(/\\n/g,' | ')`));
  await C(`[...document.querySelectorAll('#ctxMenu button')].find(b=>/TLA/.test(b.textContent)).click()`); await wait(1500);
  console.log('versiones', await C(`JSON.stringify((live.content.versions||[]).map(v=>v.name))`), 'ref', await C('live.content.ref'), 'btn', await C(`document.querySelector('#bTwo').textContent`));
  fs.writeFileSync('/tmp/tv/two.png', (await w.capturePage()).toPNG());
  const out = BrowserWindow.getAllWindows().find(x => /mode=main/.test(x.webContents.getURL()));
  out.setContentSize(1280, 720); await wait(1200);
  fs.writeFileSync('/tmp/tv/proj.png', (await out.capturePage()).toPNG());
  // tema franja inferior
  await C(`(()=>{ const t=db.themes.find(t=>/Franja/.test(t.name)); setGlobalTheme(t.id); })()`); await wait(1500);
  fs.writeFileSync('/tmp/tv/proj_lower.png', (await out.capturePage()).toPNG());
  // apagar
  await C(`document.querySelector('#bTwo').click()`); await wait(1200);
  console.log('apagado', await C(`JSON.stringify(live.content.versions)`), await C(`document.querySelector('#bTwo').textContent`));
  app.exit(0);
});
