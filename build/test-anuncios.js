const electron = require('electron'); const { app, BrowserWindow } = electron; const fs = require('fs');
const UD = '/tmp/bug/ud4'; fs.rmSync(UD, { recursive: true, force: true }); app.setPath('userData', UD);
require('/home/claude/icerc-presenter/src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, c, x = '') => console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x ? ' — ' + x : ''));
app.whenReady().then(async () => {
  await wait(3500);
  const [w] = BrowserWindow.getAllWindows(); w.setContentSize(1300, 800); w.focus();
  w.webContents.on('console-message', (e, l, m, ln) => { if (l >= 2 && !/Security/.test(m)) console.log('CONSOLE', m, ln); });
  const C = js => w.webContents.executeJavaScript(js).catch(e => console.log('ERR', e.message));
  const ids = () => C(`db.announcements.map(a=>a.id).join(',')`);
  await C(`window.confirm=()=>true; db.announcements.push(...'12345'.split('').map(i=>({id:'a'+i,title:'Anuncio '+i,body:'Texto '+i,imgMode:'image'}))); save('announcements'); addToSet({type:'announcement',id:'a2'}); addToSet({type:'announcement',id:'a3'});`);
  await C(`document.querySelector('[data-tab=ann]').click()`); await wait(700);
  ok('Botones visibles sin pasar el mouse', await C(`getComputedStyle(document.querySelector('#aList .ann .acts')).display`) === 'flex');
  fs.writeFileSync('/tmp/bug/ann3.png', (await w.capturePage()).toPNG());
  // 🗑 de la fila
  await C(`document.querySelectorAll('#aList .ann')[0].querySelector('.acts .del').click()`); await wait(500);
  ok('🗑 borra', (await ids()) === 'a2,a3,a4,a5', await ids());
  // al aire + Supr
  await C(`goLive({type:'announcement',id:'a2'},0)`); await wait(800);
  await C(`document.querySelectorAll('#aList .ann')[0].click(); document.activeElement.blur()`); await wait(300);
  w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Delete' }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Delete' }); await wait(600);
  ok('Supr borra el seleccionado', (await ids()) === 'a3,a4,a5', await ids());
  ok('Se sacó del culto', !(await C(`getSet().items.some(i=>i.id==='a2')`)));
  ok('Se sacó del proyector', (await C(`live.content.kind`)) === 'none', await C('live.content.kind'));
  // editar → Borrar
  await C(`editAnn(findAnn('a4'))`); await wait(400); await C(`document.querySelector('#aDel').click()`); await wait(500);
  ok('Borrar desde Editar', (await ids()) === 'a3,a5', await ids());
  // Borrar varios
  await C(`document.querySelector('#aDelMany').click()`); await wait(400);
  await C(`document.querySelector('#dmAll').click()`); await wait(100);
  console.log('   botón:', await C(`document.querySelector('#dmOk').textContent`));
  fs.writeFileSync('/tmp/bug/ann4.png', (await w.capturePage()).toPNG());
  await C(`document.querySelector('#dmOk').click()`); await wait(500);
  ok('Borrar varios', (await ids()) === '' && !(await C(`getSet().items.some(i=>i.type==='announcement')`)));
  app.exit(0);
});
