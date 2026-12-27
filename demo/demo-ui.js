// Demo online: pantallas simuladas (proyector, retorno, OBS) y el estudio en una capa
{
  const css = document.createElement('style');
  css.textContent = `
  #dBanner { height: 30px; display: flex; align-items: center; justify-content: center; gap: 10px; background: #2f8cff; color: #fff; font-size: 13px; font-weight: 600; padding: 0 10px; text-align: center; }
  #dBanner span { opacity: .85; font-weight: 400; }
  main { height: calc(100% - 76px) !important; }
  .dwin { position: fixed; z-index: 40; width: 420px; background: #1b1e24; border: 1px solid #3a404c; border-radius: 10px; box-shadow: 0 14px 50px rgba(0,0,0,.6); overflow: hidden; }
  .dhead { display: flex; align-items: center; gap: 8px; padding: 7px 10px; background: #0c0e11; cursor: move; font-weight: 700; font-size: 12px; user-select: none; }
  .dhead span { flex: 1; }
  .dhead button { padding: 2px 9px; }
  .dtabs { display: flex; gap: 3px; padding: 6px 8px 0; }
  .dtabs button { flex: 1; font-size: 12px; padding: 5px; }
  .dbody { padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .dbody .lbl { font-size: 10px; font-weight: 800; letter-spacing: .1em; color: #8a91a0; }
  .dscr { position: relative; width: 100%; aspect-ratio: 16/9; border-radius: 4px; border: 1px solid #333; }
  .dnum { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; z-index: 9; font: 800 64px Segoe UI, sans-serif; color: #fff; background: rgba(47,140,255,.55); }
  .dwin.min .dtabs, .dwin.min .dbody { display: none; }
  #dStudio { position: fixed; inset: 0; z-index: 70; background: #121418; display: none; flex-direction: column; }
  #dStudio .bar { display: flex; align-items: center; gap: 10px; padding: 6px 12px; background: #0c0e11; border-bottom: 1px solid #30353f; font-weight: 700; }
  #dStudio .bar span { flex: 1; }
  #dStudio iframe { flex: 1; border: 0; width: 100%; }
  @media (max-width: 900px) { .dwin { width: 300px; } }`;
  document.head.appendChild(css);

  document.body.insertAdjacentHTML('afterbegin', `<div id="dBanner">Demo online de ICERC Presenter <span>· los cambios no se guardan · transmitir, el celular y AirPlay funcionan en la app instalada</span></div>`);
  document.body.insertAdjacentHTML('beforeend', `
  <div class="dwin" id="dScreens" style="right:395px;bottom:180px;display:none">
    <div class="dhead"><span>🖥 Pantallas de la iglesia (simuladas)</span><button id="dMin" title="Minimizar">–</button></div>
    <div class="dtabs"><button data-d="both" class="on">Proyector + Retorno</button><button data-d="main">Proyector</button><button data-d="stage">Retorno</button><button data-d="obs">OBS</button></div>
    <div class="dbody">
      <div class="lbl" data-s="main">● PROYECTOR</div><div class="dscr" id="dMain" data-s="main"><div class="dnum">2</div></div>
      <div class="lbl" data-s="stage">🎤 RETORNO</div><div class="dscr" id="dStage" data-s="stage"><div class="dnum">3</div></div>
      <div class="lbl" data-s="obs">OBS · LOWER THIRD (fuente de navegador)</div><div class="dscr checker" id="dObs" data-s="obs"></div>
    </div>
  </div>
  <div id="dStudio"><div class="bar"><span>📡 Estudio de transmisión — demo (cámara simulada · en la app instalada se abre en su propia ventana)</span><button id="dStudioClose">✕ Cerrar estudio</button></div><iframe id="dStudioFrame"></iframe></div>`);

  const win = document.getElementById('dScreens');
  let view = 'both';
  const showView = () => {
    win.querySelectorAll('.dtabs button').forEach(b => b.classList.toggle('on', b.dataset.d === view));
    win.querySelectorAll('[data-s]').forEach(e => { e.style.display = view === 'both' ? (e.dataset.s === 'obs' ? 'none' : '') : (e.dataset.s === view ? '' : 'none'); });
    win.querySelectorAll('.dscr').forEach(e => { e._init = false; [...e.children].forEach(c => { if (!c.classList.contains('dnum')) c.remove(); }); });
    window.__demoRender();
  };
  win.querySelectorAll('.dtabs button').forEach(b => b.onclick = () => { view = b.dataset.d; showView(); });
  document.getElementById('dMin').onclick = () => win.classList.toggle('min');
  // arrastrar la ventanita
  { const h = win.querySelector('.dhead'); let sx, sy, ox, oy;
    h.onpointerdown = e => { if (e.target.tagName === 'BUTTON') return; sx = e.clientX; sy = e.clientY; const r = win.getBoundingClientRect(); ox = r.left; oy = r.top; h.setPointerCapture(e.pointerId); };
    h.onpointermove = e => { if (sx == null) return; win.style.left = Math.max(0, ox + e.clientX - sx) + 'px'; win.style.top = Math.max(0, oy + e.clientY - sy) + 'px'; win.style.right = 'auto'; win.style.bottom = 'auto'; };
    h.onpointerup = () => { sx = null; }; }

  // El contenido de cada pantalla vive en un div propio para no borrar el número de "Identificar"
  const slot = id => { const el = document.getElementById(id); let s = el.querySelector('.slot'); if (!s) { s = document.createElement('div'); s.className = 'slot'; s.style.cssText = 'position:absolute;inset:0;border-radius:4px;overflow:hidden'; el.appendChild(s); } return s; };
  window.__demoRender = () => {
    const out = window.__demoOut; if (!out || win.style.display === 'none') return;
    CP.ensureFonts(out.fonts);
    if (document.getElementById('dMain').offsetParent) CP.renderMain(slot('dMain'), out.main);
    if (document.getElementById('dStage').offsetParent) CP.renderStage(slot('dStage'), out.stage, out.stageCfg);
    if (document.getElementById('dObs').offsetParent) CP.renderLower(slot('dObs'), out.main, out.lowerCfg);
  };
  window.__demoOpen = kind => {
    if (kind === 'studio') { const f = document.getElementById('dStudioFrame'); if (!f.src) f.src = 'studio.html'; document.getElementById('dStudio').style.display = 'flex'; return; }
    win.style.display = ''; win.classList.remove('min');
    if (kind === 'stage' && view === 'main') view = 'both';
    if (kind === 'main' && view === 'stage') view = 'both';
    showView();
  };
  window.__demoClose = kind => {
    if (kind === 'studio') { document.getElementById('dStudio').style.display = 'none'; return; }
    const st = window.api && window.api.outputStatus;
    st && st().then(s => { if (!s.main && !s.stage && !s.monitor) win.style.display = 'none'; });
  };
  document.getElementById('dStudioClose').onclick = () => { document.getElementById('dStudio').style.display = 'none'; window.api._setStatus('studio', false); };
  window.__demoIdentify = () => {
    win.style.display = ''; view = 'both'; showView();
    document.querySelectorAll('.dnum').forEach(n => n.style.display = 'flex');
    const one = document.createElement('div'); one.className = 'dnum'; one.textContent = '1'; one.style.cssText = 'display:flex;position:fixed;inset:0;z-index:60;font-size:160px;background:rgba(47,140,255,.25);pointer-events:none';
    document.body.appendChild(one);
    setTimeout(() => { document.querySelectorAll('.dnum').forEach(n => n.style.display = 'none'); one.remove(); }, 2500);
  };
  window.__toast = m => toast(m);
  window.addEventListener('resize', () => window.__demoRender());
}
