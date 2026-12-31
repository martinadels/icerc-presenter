// Conexión con OBS por obs-websocket (viene incluido en OBS 28 o más nuevo: Herramientas → Configuración del servidor WebSocket).
// Crea o actualiza sola la fuente de navegador con el zócalo y la refresca cada vez que OBS o el programa arrancan,
// así nunca hay que entrar a OBS a reactivarla.
const WebSocket = require('ws');
const crypto = require('crypto');

const sha = s => crypto.createHash('sha256').update(s).digest('base64');

function createObs({ onStatus = () => { } } = {}) {
  let ws = null, cfg = null, retryT = null, reqN = 0, ready = false, wanted = false;
  const pending = new Map();
  let status = { state: 'off', msg: 'Apagado' };
  const set = (state, msg, extra = {}) => { status = { state, msg, ...extra }; onStatus(status); };

  function cleanup() {
    ready = false;
    for (const [, p] of pending) p.reject(new Error('Se cortó la conexión con OBS'));
    pending.clear();
    if (ws) { try { ws.removeAllListeners(); ws.terminate(); } catch { } }
    ws = null;
  }
  function scheduleRetry() {
    clearTimeout(retryT);
    if (wanted) retryT = setTimeout(open, 8000);
  }
  function request(requestType, requestData = {}) {
    return new Promise((resolve, reject) => {
      if (!ws || !ready) return reject(new Error('OBS no está conectado'));
      const requestId = 'r' + (++reqN);
      const t = setTimeout(() => { pending.delete(requestId); reject(new Error('OBS no respondió')); }, 8000);
      pending.set(requestId, { resolve: v => { clearTimeout(t); resolve(v); }, reject: e => { clearTimeout(t); reject(e); } });
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }
  function open() {
    cleanup();
    if (!wanted || !cfg) return;
    const url = `ws://${cfg.host || '127.0.0.1'}:${cfg.port || 4455}`;
    set('connecting', 'Conectando con OBS…');
    try { ws = new WebSocket(url, 'obswebsocket.json', { handshakeTimeout: 5000 }); } catch (e) { set('error', 'Dirección no válida'); return scheduleRetry(); }
    ws.on('message', async raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m.op === 0) { // Hello
        const d = { rpcVersion: 1, eventSubscriptions: 0 };
        const a = m.d.authentication;
        if (a) {
          if (!cfg.password) { set('error', 'OBS pide contraseña: copiala de OBS → Herramientas → Servidor WebSocket'); wanted = false; return cleanup(); }
          d.authentication = sha(sha(cfg.password + a.salt) + a.challenge);
        }
        ws.send(JSON.stringify({ op: 1, d }));
      } else if (m.op === 2) { // Identified
        ready = true;
        try { const r = await ensureSource(); set('on', r.created ? `Conectado · se creó la fuente “${cfg.name}” en la escena ${r.scene}` : `Conectado · fuente “${cfg.name}” lista`, r); }
        catch (e) { set('on', 'Conectado, pero no se pudo preparar la fuente: ' + e.message); }
      } else if (m.op === 7) { // respuesta
        const p = pending.get(m.d.requestId); if (!p) return;
        pending.delete(m.d.requestId);
        if (m.d.requestStatus && m.d.requestStatus.result) p.resolve(m.d.responseData || {});
        else p.reject(new Error((m.d.requestStatus && m.d.requestStatus.comment) || 'Error de OBS'));
      }
    });
    ws.on('close', code => {
      const wasReady = ready; cleanup();
      if (code === 4009) { set('error', 'Contraseña de OBS incorrecta'); wanted = false; return; }
      if (wanted) { set('waiting', wasReady ? 'Se cerró OBS · espero a que vuelva a abrirse…' : `No encuentro OBS en el puerto ${cfg.port || 4455}. Fijate que OBS esté abierto, con el servidor WebSocket activado y el mismo puerto.`); scheduleRetry(); }
    });
    ws.on('error', () => { }); // el cierre se maneja en 'close'
  }

  async function ensureSource() {
    const name = cfg.name || 'ICERC Zócalo';
    const inputSettings = { url: cfg.url, width: 1920, height: 1080, fps_custom: true, fps: 60, reroute_audio: false, shutdown: false, restart_when_active: false, css: 'body { background-color: rgba(0,0,0,0); margin: 0; overflow: hidden; }' };
    const { inputs = [] } = await request('GetInputList', { inputKind: 'browser_source' });
    let created = false, scene = '';
    if (inputs.find(i => i.inputName === name)) {
      await request('SetInputSettings', { inputName: name, inputSettings, overlay: true });
    } else {
      scene = cfg.scene || (await request('GetCurrentProgramScene')).currentProgramSceneName;
      await request('CreateInput', { sceneName: scene, inputName: name, inputKind: 'browser_source', inputSettings, sceneItemEnabled: true });
      created = true;
    }
    await refresh();
    return { created, scene, name };
  }
  async function refresh() {
    try { await request('PressInputPropertiesButton', { inputName: cfg.name || 'ICERC Zócalo', propertyName: 'refreshnocache' }); } catch { }
  }
  // muestra el cartel de diagnóstico dentro de OBS por unos segundos
  async function diagnose(secs = 12) {
    const name = cfg.name || 'ICERC Zócalo';
    await request('SetInputSettings', { inputName: name, inputSettings: { url: cfg.url + '?diagnostico=1' }, overlay: true });
    await refresh();
    setTimeout(async () => { try { await request('SetInputSettings', { inputName: name, inputSettings: { url: cfg.url }, overlay: true }); await refresh(); } catch { } }, secs * 1000);
  }
  async function scenes() {
    const r = await request('GetSceneList');
    return (r.scenes || []).map(s => s.sceneName).reverse();
  }

  return {
    start(c) { cfg = { ...c }; wanted = true; clearTimeout(retryT); open(); },
    stop() { wanted = false; clearTimeout(retryT); cleanup(); set('off', 'Apagado'); },
    update(c) { cfg = { ...cfg, ...c }; if (ready) return ensureSource(); },
    status: () => status,
    ensureSource: () => ensureSource(),
    refresh, scenes, diagnose,
    isReady: () => ready,
  };
}

module.exports = { createObs };
