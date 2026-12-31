const { app, BrowserWindow } = require('electron'); const fs=require('fs'); const crypto=require('crypto');
const { WebSocketServer } = require('/home/claude/icerc-presenter/node_modules/ws');
const UD='/tmp/cf/ud19'; fs.rmSync(UD,{recursive:true,force:true}); fs.mkdirSync(UD+'/data/bibles',{recursive:true}); fs.copyFileSync('/home/claude/reel/ud/data/bibles/rv1909.json', UD+'/data/bibles/rv1909.json');
app.setPath('userData', UD); require('/home/claude/icerc-presenter/src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms)); const ok = (n, c, x='') => console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x ? ' — ' + x : ''));
const errs=[]; app.on('browser-window-created', (e, win) => win.webContents.on('console-message', (ev, l, m, ln, src) => { if (l >= 2 && !/Security|unsafe|Autofill|DevTools/.test(m)) errs.push(`${m} @${(src||'').split('/').pop()}:${ln}`); }));
// --- OBS falso (obs-websocket v5 con contraseña) ---
const PASS='secreta', salt='s4lt', challenge='ch4l';
const obs = { inputs: [], log: [] };
function startObs() { const wss = new WebSocketServer({ port: 4455 });
  wss.on('connection', ws => { ws.send(JSON.stringify({ op: 0, d: { rpcVersion: 1, authentication: { salt, challenge } } }));
    ws.on('message', raw => { const m = JSON.parse(raw);
      if (m.op === 1) { const sha = s => crypto.createHash('sha256').update(s).digest('base64'); if (m.d.authentication !== sha(sha(PASS + salt) + challenge)) return ws.close(4009); ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } })); }
      if (m.op === 6) { const { requestType: t, requestId, requestData: d } = m.d; obs.log.push(t); let res = {};
        if (t === 'GetInputList') res = { inputs: obs.inputs.map(i => ({ inputName: i.name })) };
        if (t === 'GetCurrentProgramScene') res = { currentProgramSceneName: 'Culto' };
        if (t === 'GetSceneList') res = { scenes: [{ sceneName: 'Culto' }, { sceneName: 'Espera' }] };
        if (t === 'CreateInput') obs.inputs.push({ name: d.inputName, scene: d.sceneName, settings: d.inputSettings });
        if (t === 'SetInputSettings') obs.inputs.find(i => i.name === d.inputName).settings = d.inputSettings;
        ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: true, code: 100 }, responseData: res } })); } }); });
  return wss; }
app.whenReady().then(async () => { await wait(3500); const [w] = BrowserWindow.getAllWindows(); w.setBounds({x:0,y:0,width:1500,height:900});
  const C = js => w.webContents.executeJavaScript(js).catch(e => 'ERR ' + e.message);
  ok('Mensaje al retorno en el encabezado', await C(`!!document.querySelector('#hdr .msggroup #stageMsg')`));
  await C(`document.getElementById('stageMsg').value='Último coro'; document.getElementById('btnMsgShow').click()`); await wait(400);
  ok('Mensaje al retorno funciona', await C(`live.stageMsg==='Último coro'`));
  // OBS: primero sin OBS abierto (espera), después aparece
  await C(`db.settings.obs.ws={on:true,host:'127.0.0.1',port:4455,password:'secreta',scene:''}; save('settings'); window.api.obsStart(db.settings.obs.ws)`); await wait(1500);
  ok('OBS cerrado: queda esperando', /waiting|connecting/.test((await C(`window.api.obsStatus()`)).state));
  let wss = startObs(); await wait(9500);
  let st = await C(`window.api.obsStatus()`);
  ok('OBS: se conecta solo cuando abre', st.state === 'on', st.msg);
  ok('OBS: crea la fuente de navegador en la escena al aire', obs.inputs.length === 1 && obs.inputs[0].scene === 'Culto' && /\/obs$/.test(obs.inputs[0].settings.url) && obs.inputs[0].settings.width === 1920, JSON.stringify(obs.inputs[0]?.settings?.url));
  ok('OBS: refresca la fuente', obs.log.includes('PressInputPropertiesButton'));
  // OBS se cierra y vuelve
  for (const c of wss.clients) c.terminate(); wss.close(); await wait(1500);
  ok('OBS cerrado: espera que vuelva', (await C(`window.api.obsStatus()`)).state === 'waiting');
  obs.log = []; wss = startObs(); await wait(9500);
  ok('OBS reabierto: reconecta y no duplica la fuente', (await C(`window.api.obsStatus()`)).state === 'on' && obs.inputs.length === 1 && obs.log.includes('SetInputSettings') && obs.log.includes('PressInputPropertiesButton'));
  await C(`window.api.obsDiagnose()`); await wait(500);
  ok('OBS: prueba pone la fuente en modo diagnóstico', /diagnostico/.test(obs.inputs[0].settings.url));
  { const ob = new BrowserWindow({ width: 960, height: 540 }); await ob.loadURL('http://127.0.0.1:8090/obs?diagnostico=1'); await wait(1500);
    ok('Página de diagnóstico muestra conexión', /Conectado/.test(await ob.webContents.executeJavaScript(`document.getElementById('diag')?.textContent||''`))); ob.close(); }
  ok('OBS: lista de escenas', JSON.stringify(await C(`window.api.obsScenes()`)) === '["Espera","Culto"]');
  await C(`openSettings('obs')`); await wait(1500);
  ok('Config OBS: punto verde', await C(`document.getElementById('obsDot')?.dataset.s`) === 'on');
  fs.writeFileSync('/tmp/cf/obs_auto.jpg', (await w.webContents.capturePage()).toJPEG(85));
  await C(`closeModal()`);
  // contraseña mala
  await C(`window.api.obsStart({...db.settings.obs.ws, password:'mala'})`); await wait(2000);
  ok('OBS: avisa contraseña incorrecta', /incorrecta/.test((await C(`window.api.obsStatus()`)).msg));
  await C(`window.api.obsStop()`); for (const c of wss.clients) c.terminate(); wss.close();
  // exportar sin contraseña
  const shareSrc = fs.readFileSync('/home/claude/icerc-presenter/src/share.js','utf8'); ok('Export quita contraseñas', /password: ''/.test(shareSrc) && /key: ''/.test(shareSrc));
  // --- Asistente con IA simulada ---
  await C(`db.songs.push({id:'s1',title:'Grande es tu fidelidad',text:'[Verso 1]\\na\\n\\n[Coro]\\nb'},{id:'s2',title:'Cuán grande es Él',text:'x'}); save('songs');
    db.settings.ai={provider:'gemini',key:'k',model:''};
    window.__steps=0;
    ICERC_AI.api.chat = async req => { window.__last=req; window.__steps++;
      const n=window.__steps;
      if(n===1) return {ok:true,text:'',calls:[{id:'1',name:'nuevo_culto',input:{nombre:'Culto domingo'}},{id:'2',name:'agregar_seccion',input:{titulo:'Alabanza'}},{id:'3',name:'buscar_canciones',input:{texto:'fidelidad'}}]};
      if(n===2) return {ok:true,text:'',calls:[{id:'4',name:'agregar_cancion',input:{id:'s1'}},{id:'5',name:'agregar_seccion',input:{titulo:'Palabra'}},{id:'6',name:'agregar_versiculo',input:{cita:'Juan 3:16-17'}}]};
      return {ok:true,text:'Listo, armé el **Culto domingo**.',calls:[]}; };
    ICERC_AI.toggle(true); document.getElementById('aiQ').value='Armá el culto del domingo con Grande es tu fidelidad y Juan 3:16-17'; ICERC_AI.send();`); await wait(2500);
  const set = await C(`JSON.stringify(getSet().items.map(i=>itemTitle(i)))`);
  ok('IA: arma el culto con secciones, canción y pasaje', set === JSON.stringify(['Alabanza','Grande es tu fidelidad','Palabra','Juan 3:16-17']), set + ' / ' + await C('getSet().name'));
  ok('IA: la búsqueda devolvió la canción', await C(`JSON.stringify(window.__last.messages.find(m=>m.role==='tool').results[2].output).includes('s1')`));
  ok('IA: manda herramientas y sistema', await C(`window.__last.tools.length>10 && /voseo/.test(window.__last.system)`));
  ok('IA: muestra la respuesta', await C(`document.getElementById('aiLog').textContent.includes('Culto domingo')`));
  fs.writeFileSync('/tmp/cf/ai.jpg', (await w.webContents.capturePage()).toJPEG(85));
  await C(`ICERC_AI.api.chat = async () => ({ok:true,text:'',calls:[{id:'9',name:'mostrar_versiculo',input:{cita:'Salmos 23:1'}}]}); window.__n2=0; const f=ICERC_AI.api.chat; ICERC_AI.api.chat = async r => (++window.__n2>1?{ok:true,text:'Al aire',calls:[]}:f(r)); document.getElementById('aiQ').value='mostrá salmo 23:1'; ICERC_AI.send()`); await wait(2000);
  ok('IA: manda un versículo al aire', await C(`liveItem?.type==='bible' && live.content.text?.length>5`), await C('live.content.ref'));
  await C(`ICERC_AI.api.chat = async () => ({ok:false,error:'API key not valid'}); document.getElementById('aiQ').value='hola'; ICERC_AI.send()`); await wait(800);
  ok('IA: error claro', await C(`document.querySelector('#aiLog .err')?.textContent.includes('API key')`));
  // Config IA
  await C(`ICERC_AI.toggle(false); openSettings('ai')`); await wait(1000);
  ok('Config IA se abre', await C(`!!document.getElementById('aiKey') && document.querySelectorAll('#aiProvSeg button.on').length===1`));
  await C(`closeModal()`);
  // Fondos: dibujar todos los presets
  const r = await C(`(()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const g=c.getContext('2d');let bad=[];for(const p of CP.BD.PRESETS){try{for(const tt of [0,1.3,7.9])CP.BD.frame(g,p.spec,tt,320,180)}catch(e){bad.push(p.name+': '+e.message)}}return JSON.stringify({n:CP.BD.PRESETS.length,types:Object.keys(CP.BD.TYPES).length,bad})})()`);
  ok('Fondos: todos los presets se dibujan', JSON.parse(r).bad.length === 0, r);
  // paleta
  await C(`db.settings.general.uiAccent='oceano'; applyUiTheme()`); ok('Paleta aplicada', await C(`document.documentElement.dataset.accent`) === 'oceano');
  console.log(errs.join('\n')); app.exit(0); });
