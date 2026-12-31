const electron = require('electron'); const { app, BrowserWindow } = electron; const fs = require('fs');
const UD = '/tmp/bug/ud2'; fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD + '/data/bibles', { recursive: true });
fs.copyFileSync('/home/claude/reel/ud/data/bibles/rv1909.json', UD + '/data/bibles/rv1909.json');
app.setPath('userData', UD);
require('/home/claude/icerc-presenter/src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const errs = []; let step = 'inicio';
const ok = (name, cond, extra = '') => console.log((cond ? 'OK  ' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
app.on('browser-window-created', (e, win) => win.webContents.on('console-message', (ev, l, m, ln, src) => { if (l >= 2 && !/Autofill|DevTools|favicon/.test(m)) errs.push(`[${step}] ${m} @${(src || '').split('/').pop()}:${ln}`); }));
app.whenReady().then(async () => {
  await wait(3500);
  const [w] = BrowserWindow.getAllWindows(); w.setBounds({ x: 0, y: 0, width: 1500, height: 900 }); w.focus();
  const C = js => w.webContents.executeJavaScript(js).catch(e => { errs.push(`[${step}] EXEC ${e.message}`); return null; });
  const key = async k => { w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); w.webContents.sendInputEvent({ type: 'char', keyCode: k }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: k }); await wait(450); };
  const click = async sel => { const r = await C(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2];})()`); if (!r) return false; for (const t of ['mouseDown', 'mouseUp']) w.webContents.sendInputEvent({ type: t, x: Math.round(r[0]), y: Math.round(r[1]), button: 'left', clickCount: 1 }); await wait(500); return true; };
  const outVis = () => { const o = BrowserWindow.getAllWindows().find(x => /mode=main/.test(x.webContents.getURL())); return o ? o.isVisible() : null; };
  const L = () => C(`JSON.stringify({type:liveItem&&liveItem.type, idx:liveIdx, kind:live.content.kind})`);

  step = 'biblia';
  await click('[data-tab=bible]'); await wait(700);
  ok('Biblia: libros visibles', (await C(`document.querySelectorAll('.book').length`)) === 66);
  await C(`document.querySelectorAll('.book')[42].click()`); await wait(500);
  await C(`document.querySelectorAll('.num')[2].click()`); await wait(500);
  await C(`document.querySelectorAll('.num')[15].click()`); await wait(1500);
  let l = JSON.parse(await L()); ok('Biblia: versículo al aire con clic', l.type === 'bible' && l.kind === 'text', JSON.stringify(l));
  ok('Proyector visible', outVis() === true);
  await C(`document.activeElement.blur()`); await key('Right'); l = JSON.parse(await L()); ok('Biblia: → pasa de versículo', l.idx === 13, 'idx ' + l.idx);
  await click('#bLocate'); for (const ch of 'sal 23 1') { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await wait(30); }
  await key('Return'); await wait(1200);
  l = JSON.parse(await L()); ok('Biblia: buscar “sal 23 1” + Enter', l.type === 'bible', JSON.stringify(l) + ' ' + await C(`live.content.ref||live.content.title||''`));
  await key('Right'); l = JSON.parse(await L()); ok('Biblia: → después de buscar', l.idx === 1, 'idx ' + l.idx);

  step = 'canciones';
  await click('[data-tab=songs]');
  await C(`db.songs.push({id:'t1',title:'Prueba uno',text:'Uno a\\nuno b\\n\\nDos a\\ndos b\\n\\nTres a\\ntres b'}); save('songs'); renderTab();`); await wait(400);
  await click('#left input[placeholder^="Buscar"]'); for (const ch of 'prueba') { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await wait(30); } await wait(500);
  const liSel = await C(`(()=>{const el=[...document.querySelectorAll('#left .li')].find(e=>e.textContent.includes('Prueba uno')); if(!el) return null; el.id='__song'; return true;})()`);
  ok('Canciones: búsqueda encuentra la canción', !!liSel);
  await C(`document.getElementById('__song').click(); document.getElementById('__song').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`); await wait(1200);
  l = JSON.parse(await L()); ok('Canción al aire con doble clic', l.type === 'song' && l.idx === 0, JSON.stringify(l));
  await click('#left input[placeholder^="Buscar"]');
  await key('Escape'); await wait(800); ok('Esc con el cursor en el buscador oculta el proyector', outVis() === false);
  await C("document.querySelectorAll('#slides .slide')[1].click()"); await wait(900); ok('Clic en diapositiva vuelve a mostrar el proyector', outVis() === true);
  l = JSON.parse(await L()); ok('Clic en diapositiva 2 al aire', l.idx === 1, 'idx ' + l.idx);
  await click('#slZoomR'); await key('Right'); l = JSON.parse(await L()); ok('→ después de tocar la barra de tamaño', l.idx === 2, 'idx ' + l.idx);
  await key('Left'); l = JSON.parse(await L()); ok('← anterior', l.idx === 1);
  await key('F8'); ok('F8 fondo', await C('live.logo') === true); await key('F8');
  await key('F10'); ok('F10 negro', await C('live.black') === true); await key('F10');
  await key('F9'); ok('F9 sin letra', await C('live.hideText') === true); await key('F9');
  await key('Escape'); await wait(700); ok('Esc oculta el proyector', outVis() === false);
  await key('Right'); await wait(800); ok('→ vuelve a mostrar el proyector', outVis() === true);
  await C(`document.querySelector('#clrAll').click()`); await wait(500); ok('Botón Sacar todo', (await C('live.content.kind')) === 'none' || outVis() === false);

  step = 'culto';
  await C(`(async()=>{ addToSet({type:'song',id:'t1'}); addToSet({type:'countdown',minutes:5,title:'Comenzamos en'}); addToSet({type:'text',title:'Aviso',text:'Hola iglesia'}); addToSet({type:'songlist',title:'Hoy',songIds:['t1']}); addToSet({type:'bible',bookNum:19,book:18,bookName:'Salmos',chapter:22,from:0,to:2}); })()`); await wait(800);
  const n = await C(`getSet().items.length`); ok('Agregar al culto (5 tipos)', n >= 5, 'items ' + n);
  for (const [i, t] of [[1, 'countdown'], [2, 'text'], [3, 'songlist'], [4, 'bible']]) { await C(`goLive(getSet().items[${i}],0,true)`); await wait(900); l = JSON.parse(await L()); ok('Al aire desde el culto: ' + t, l.type === t, JSON.stringify(l)); }
  await C(`(()=>{const e=document.querySelectorAll('#setlist .si')[1]; const r=e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:r.left+20,clientY:r.top+8}));})()`); await wait(400);
  ok('Clic derecho en el culto muestra Editar', /Editar/.test(await C(`document.querySelector('#ctxMenu').innerText`) || '')); await C(`document.querySelector('#ctxMenu').hidden=true`);

  step = 'temas';
  const before = await C(`S().main.defaultTheme`); await C(`document.querySelector('#btnTheme').click()`); await wait(500); await C(`document.querySelectorAll('#ptGrid .tp-it')[2].click()`); await wait(500);
  ok('Botón Tema cambia el tema', (await C(`S().main.defaultTheme`)) !== before);
  await C(`ICERC_LAYOUT.hide('ctrl')`); await wait(300); ok('Sacar sección Controles', (await C(`!document.querySelector('#ctrlPanel').closest('.col')`)) === true);
  await C(`ICERC_LAYOUT.show('ctrl')`); await wait(300); ok('Volver a poner Controles', (await C(`!!document.querySelector('#ctrlPanel').closest('.col')`)) === true);
  ok('Encabezado en una sola fila', (await C(`document.querySelector('#hdr').offsetHeight`)) < 60);

  step = 'anuncios/contadores/medios';
  for (const t of ['ann', 'cd', 'media', 'themes', 'songs']) { await click(`[data-tab=${t}]`); await wait(400); }
  ok('Pestañas sin errores', true);

  step = 'configuración';
  await C(`openSettings('general')`); await wait(400);
  const secs = await C(`[...document.querySelectorAll('#pfNav button')].map(b=>b.dataset.k)`);
  for (const k of secs) { await C(`document.querySelector('#pfNav [data-k=${k}]').click()`); await wait(350); }
  ok('Configuración: ' + secs.length + ' secciones abren', secs.length >= 12);
  await C(`document.querySelector('.ui-seg [data-ui=light]')?.click()`); await wait(200); await C(`document.querySelector('#pfNav [data-k=general]').click()`); await wait(300);
  await C(`document.querySelector('.ui-seg [data-ui=light]').click()`); ok('Tema claro', await C(`document.documentElement.dataset.ui`) === 'light');
  await C(`document.querySelector('.ui-seg [data-ui=dark]').click()`); await C(`closeModal()`); await wait(300);
  await key('Escape'); 

  step = 'distribución';
  for (const p of ['vivoIzq', 'holyrics', 'operador', 'clasico']) { await C(`ICERC_LAYOUT.use('${p}')`); await wait(300); }
  ok('Distribuciones', (await C(`document.querySelectorAll('#col0 .panel, #col1 .panel, #col2 .panel').length`)) >= 5);

  step = 'retorno/estudio';
  await C(`toggleOutput('stage')`); await wait(2000);
  ok('Retorno abre', BrowserWindow.getAllWindows().some(x => /mode=stage/.test(x.webContents.getURL())));
  ok('Sin estudio de transmisión en el encabezado', await C(`!document.getElementById('btnStudio')`));
  { const ob = new BrowserWindow({ width: 960, height: 540, show: true }); await ob.loadURL('http://127.0.0.1:8090/obs'); await wait(1500);
    await C(`goLive({type:'song',id:'t1'},0,-1)`); await wait(1500);
    ok('OBS: la letra sale en el zócalo', await ob.webContents.executeJavaScript(`document.querySelector('.l-band.show .l-inner')?.textContent || ''`).then(t => /Uno a/.test(t)));
    ob.close(); }

  step = 'celular';
  const r = new BrowserWindow({ width: 400, height: 800, show: true }); await r.loadURL('http://127.0.0.1:8090/'); await wait(2500);
  const lib = await r.webContents.executeJavaScript(`document.body.innerText.length`).catch(() => 0); ok('Control celular carga', lib > 50);
  const before2 = await C('liveIdx');
  await C(`goLive({type:'song',id:'t1'},0,false)`); await wait(800);
  await r.webContents.executeJavaScript(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/Siguiente/.test(b.textContent)); b && b.click(); return !!b;})()`); await wait(900);
  ok('Celular: Siguiente avanza', (await C('liveIdx')) === 1, 'idx ' + await C('liveIdx'));
  r.close();

  console.log('\nERRORES (' + errs.length + '):'); errs.forEach(e => console.log('  ' + e.slice(0, 260)));
  app.exit(0);
});
