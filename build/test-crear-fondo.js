const electron = require('electron'); const { app, BrowserWindow } = electron; const fs = require('fs');
const UD = '/tmp/bdt/ud'; fs.rmSync(UD, { recursive: true, force: true }); app.setPath('userData', UD);
require('/home/claude/icerc-presenter/src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, c, x = '') => console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x ? ' — ' + x : ''));
app.whenReady().then(async () => {
  await wait(3500);
  const [w] = BrowserWindow.getAllWindows(); w.setContentSize(1500, 940);
  w.webContents.on('console-message', (e, l, m, ln, src) => { if (l >= 2 && !/Security/.test(m)) console.log('CONSOLE', m, (src||'').split('/').pop() + ':' + ln); });
  const C = js => w.webContents.executeJavaScript(js).catch(e => { console.log('ERR', e.message); return null; });
  await C(`S().general.uiTheme='dark'; applyUiTheme(); window.confirm=()=>true; document.querySelector('[data-tab=themes]').click()`); await wait(700);
  ok('Botón “✨ Crear fondo” en Temas', !!(await C(`!!document.querySelector('#bdNew')`)));
  await C(`document.querySelector('#bdNew').click()`); await wait(1500);
  ok('Se abre el editor', !!(await C(`!!document.querySelector('#bdOverlay .bde')`)));
  ok('Plantillas', (await C(`document.querySelectorAll('.bde-pr').length`)) === 20);
  fs.writeFileSync('/tmp/bdt/editor.png', (await w.capturePage()).toPNG());
  // plantilla Galaxia
  await C(`[...document.querySelectorAll('.bde-pr')].find(b=>/Galaxia/.test(b.textContent)).click()`); await wait(500);
  ok('Plantilla cargada', (await C(`document.querySelector('#bdName').value`)) === 'Galaxia');
  // capa nueva: anillo
  await C(`document.querySelector('#bdAdd').click()`); await wait(300);
  await C(`[...document.querySelectorAll('#ctxMenu button')].find(b=>/Anillo/.test(b.textContent)).click()`); await wait(400);
  ok('Capa agregada', (await C(`document.querySelectorAll('.bde-li').length`)) === 3);
  // mover un control
  await C(`(()=>{const r=[...document.querySelectorAll('#bdProps input[type=range]')].find(i=>i.dataset.k==='radius'); r.value=35; r.dispatchEvent(new Event('input'));})()`); await wait(800);
  fs.writeFileSync('/tmp/bdt/editor2.png', (await w.capturePage()).toPNG());
  // animación: dos cuadros distintos
  const a1 = await C(`document.querySelector('#bdCv').toDataURL().length`); await wait(600); const a2 = await C(`document.querySelector('#bdCv').toDataURL()`); await wait(400); const a3 = await C(`document.querySelector('#bdCv').toDataURL()`);
  ok('La vista previa se mueve', a2 !== a3);
  await C(`document.querySelector('#bdName').value='Mi galaxia'; document.querySelector('#bdUse').click()`); await wait(1500);
  ok('Fondo guardado', (await C(`db.backgrounds.filter(b=>b.kind==='gen').length`)) === 1);
  ok('Tema creado y en uso', (await C(`findTheme(currentThemeId()).name`)) === 'Mi galaxia' && (await C(`findTheme(currentThemeId()).bg.kind`)) === 'gen');
  // al aire con letra → el proyector anima el fondo
  await C(`db.songs.push({id:'s1',title:'Prueba',text:'Santo santo santo\\nSeñor Dios'}); goLive({type:'song',id:'s1'},0,false)`); await wait(2500);
  const out = BrowserWindow.getAllWindows().find(x => /mode=main/.test(x.webContents.getURL()));
  if (out) { out.setContentSize(1280, 720); await wait(1200);
    const hasCv = await out.webContents.executeJavaScript(`!!document.querySelector('.o-bg canvas')`);
    const f1 = (await out.capturePage()).toJPEG(80); await wait(700); const f2 = (await out.capturePage()).toJPEG(80);
    fs.writeFileSync('/tmp/bdt/proj.jpg', f2);
    ok('Proyector con fondo animado', hasCv && Buffer.compare(f1, f2) !== 0); }
  else ok('Proyector abierto', false);
  // pestaña Temas lista los fondos creados
  await C(`renderTab()`); await wait(500);
  ok('“Fondos creados” en Temas', (await C(`document.querySelectorAll('#bdGrid .thumb').length`)) === 1);
  fs.writeFileSync('/tmp/bdt/tab.png', (await w.capturePage()).toPNG());
  // desde el editor de temas → Cambiar… → ✨ Creados
  await C(`editTheme(db.themes[0])`); await wait(1000);
  await C(`document.querySelector('#tBg').click()`); await wait(600);
  await C(`document.querySelector('#bgTabs [data-k=gen]').click()`); await wait(500);
  ok('Pestaña ✨ Creados al elegir fondo', (await C(`document.querySelectorAll('#bgGen .thumb').length`)) === 1);
  await C(`document.querySelector('#bgGen .thumb').click()`); await wait(500);
  ok('Fondo creado elegido en el editor de temas', (await C(`document.querySelector('#tBgName').textContent`)).includes('Mi galaxia'));
  await C(`closeModal(); closeModal2()`); await wait(300);
  // exportar video de 10 s
  await C(`recordBackdrop({kind:'gen', spec: db.backgrounds[0].spec, name:'Mi galaxia'}, 6)`); await wait(20000);
  const med = await C(`JSON.stringify(db.media.map(m=>[m.name,m.kind,m.url.split('.').pop()]))`);
  ok('Video exportado a Medios', /Mi galaxia/.test(med || ''), med);
  app.exit(0);
});
