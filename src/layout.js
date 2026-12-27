// Distribución de la pantalla de control: las secciones (Biblioteca, Diapositivas, En vivo, Culto)
// se arrastran desde su manija ⠿ a otra columna o arriba/abajo de otra sección.
// Los bordes entre columnas y la barra de abajo se ajustan arrastrando (doble clic = tamaño original).
(function () {
  const main = document.querySelector('main');
  const KEY = 'icerc-layout';
  const PRESETS = {
    clasico: { name: 'Clásico (en vivo a la derecha)', cols: [['lib'], ['slides'], ['live', 'ctrl', 'set']] },
    vivoIzq: { name: 'En vivo a la izquierda', cols: [['live', 'ctrl', 'set'], ['slides'], ['lib']] },
    holyrics: { name: 'Estilo Holyrics (culto a la izquierda)', cols: [['lib', 'set'], ['slides'], ['live', 'ctrl']] },
    operador: { name: 'Operador (biblioteca y culto juntos)', cols: [['set', 'lib'], ['slides', 'live', 'ctrl'], []] }
  };
  const DEF = { lw: 300, rw: 380, bh: 168, cols: PRESETS.clasico.cols, hidden: [] };
  const IDS = ['lib', 'slides', 'live', 'ctrl', 'set'];
  // secciones que se pueden sacar de la vista (la biblioteca siempre queda)
  const HIDEABLE = ['slides', 'live', 'ctrl', 'set', 'bar'];
  const NAMES = { slides: 'Diapositivas', live: 'Vista en vivo (proyector)', ctrl: 'Controles en vivo (sacar, tema, temporizador)', set: 'Culto', bar: 'Barra en vivo (abajo)' };
  const stash = document.createElement('div'); stash.hidden = true; stash.id = 'panelStash'; document.body.appendChild(stash);
  let L = JSON.parse(JSON.stringify(DEF));
  try { Object.assign(L, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const panel = id => document.querySelector(`.panel[data-p="${id}"]`);
  const col = i => document.getElementById('col' + i);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) {} };

  function normalize() {
    if (!Array.isArray(L.cols) || L.cols.length !== 3) L.cols = JSON.parse(JSON.stringify(DEF.cols));
    if (!Array.isArray(L.hidden)) L.hidden = [];
    L.hidden = L.hidden.filter(id => HIDEABLE.includes(id));
    // distribuciones guardadas antes de que existiera “Controles”: va justo debajo de “En vivo”
    if (!L.cols.some(c => Array.isArray(c) && c.includes('ctrl'))) { const ci = L.cols.findIndex(c => Array.isArray(c) && c.includes('live')); if (ci >= 0) L.cols[ci].splice(L.cols[ci].indexOf('live') + 1, 0, 'ctrl'); }
    const seen = new Set();
    L.cols = L.cols.map(c => (Array.isArray(c) ? c : []).filter(id => IDS.includes(id) && !seen.has(id) && seen.add(id)));
    IDS.forEach(id => { if (!seen.has(id)) L.cols[id === 'lib' ? 0 : id === 'slides' ? 1 : 2].push(id); });
    // la columna del medio nunca queda vacía (contando solo lo que se ve)
    const vis = c => c.filter(id => !L.hidden.includes(id));
    if (!vis(L.cols[1]).length) { const from = vis(L.cols[2]).length ? 2 : 0; const mv = vis(L.cols[from]).slice(-1)[0]; if (mv) { L.cols[from] = L.cols[from].filter(x => x !== mv); L.cols[1].push(mv); } }
  }
  const visCol = i => L.cols[i].filter(id => !L.hidden.includes(id));
  let raf = 0;
  function sizes(notify = true) {
    const W = main.clientWidth, H = main.clientHeight;
    const e0 = !visCol(0).length, e2 = !visCol(2).length, hb = L.hidden.includes('bar');
    L.lw = clamp(L.lw, 200, Math.max(200, W - (e2 ? 0 : L.rw) - 320));
    L.rw = clamp(L.rw, 240, Math.max(240, W - (e0 ? 0 : L.lw) - 320));
    L.bh = clamp(L.bh, 90, Math.max(90, H - 200));
    main.style.setProperty('--lw', e0 ? '0px' : L.lw + 'px');
    main.style.setProperty('--rw', e2 ? '0px' : L.rw + 'px');
    main.style.setProperty('--bh', hb ? '0px' : L.bh + 'px');
    document.getElementById('bar').hidden = hb;
    col(0).classList.toggle('empty', e0); col(2).classList.toggle('empty', e2);
    if (notify && !raf) raf = requestAnimationFrame(() => { raf = 0; window.dispatchEvent(new Event('resize')); });
  }
  function apply() {
    normalize();
    L.cols.forEach((ids, i) => ids.forEach(id => (L.hidden.includes(id) ? stash : col(i)).appendChild(panel(id))));
    sizes(); save();
    window.dispatchEvent(new CustomEvent('icerc-layout'));
  }

  // ---- arrastrar secciones ----
  let dragId = null;
  const clearMarks = () => document.querySelectorAll('.drop-before,.drop-after,.drop-col').forEach(x => x.classList.remove('drop-before', 'drop-after', 'drop-col'));
  function target(e) {
    const p = e.target.closest('.panel');
    if (p && p.dataset.p !== dragId) { const r = p.getBoundingClientRect(); return { panel: p, after: e.clientY > r.top + r.height / 2 }; }
    const c = e.target.closest('.col'); return c ? { col: c } : null;
  }
  document.querySelectorAll('.panel').forEach(p => {
    const tools = document.createElement('div'); tools.className = 'ptools'; p.appendChild(tools);
    if (HIDEABLE.includes(p.dataset.p)) {
      const x = document.createElement('button'); x.className = 'pclose'; x.type = 'button'; x.textContent = '✕';
      x.title = `Sacar “${p.dataset.name}” de la vista (se vuelve a poner desde ▦ Vista)`;
      x.onclick = () => hide(p.dataset.p); tools.appendChild(x);
    }
    if (p.dataset.p === 'bar') return; // la barra de abajo no se mueve de lugar
    const g = document.createElement('button');
    g.className = 'grip'; g.type = 'button'; g.textContent = '⠿'; g.draggable = true;
    g.title = `Mover “${p.dataset.name}”: arrastralo a otra columna o arriba/abajo de otra sección`;
    g.addEventListener('dragstart', e => { dragId = p.dataset.p; e.dataTransfer.setData('text/panel', dragId); e.dataTransfer.effectAllowed = 'move'; document.body.classList.add('moving-panel'); p.classList.add('dragging'); });
    g.addEventListener('dragend', () => { dragId = null; clearMarks(); document.body.classList.remove('moving-panel'); p.classList.remove('dragging'); });
    tools.appendChild(g);
  });
  function hide(id) { if (!HIDEABLE.includes(id) || L.hidden.includes(id)) return; L.hidden.push(id); apply(); }
  function show(id) { L.hidden = L.hidden.filter(x => x !== id); apply(); }
  main.addEventListener('dragover', e => {
    if (!dragId) return;
    e.preventDefault(); clearMarks();
    const t = target(e); if (!t) return;
    if (t.panel) t.panel.classList.add(t.after ? 'drop-after' : 'drop-before'); else t.col.classList.add('drop-col');
  });
  main.addEventListener('drop', e => {
    if (!dragId) return;
    e.preventDefault();
    const t = target(e); clearMarks(); if (!t) return;
    L.cols = L.cols.map(c => c.filter(x => x !== dragId));
    if (t.panel) {
      const ci = +t.panel.parentElement.id.slice(3), arr = L.cols[ci];
      arr.splice(arr.indexOf(t.panel.dataset.p) + (t.after ? 1 : 0), 0, dragId);
    } else L.cols[+t.col.id.slice(3)].push(dragId);
    dragId = null; apply();
  });

  // ---- bordes ajustables ----
  const addRz = (el, cls, key, calc) => {
    const h = document.createElement('div'); h.className = 'rz ' + cls; h.title = 'Arrastrá para ajustar · doble clic para restablecer';
    el.appendChild(h);
    h.onpointerdown = e => {
      e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('drag');
      document.body.classList.add('resizing'); document.body.style.cursor = cls === 'v' ? 'col-resize' : 'row-resize';
      h.onpointermove = ev => { L[key] = calc(ev, main.getBoundingClientRect()); sizes(); };
      h.onpointerup = () => { h.onpointermove = null; h.classList.remove('drag'); document.body.classList.remove('resizing'); document.body.style.cursor = ''; save(); };
    };
    h.ondblclick = () => { L[key] = DEF[key]; sizes(); save(); };
  };
  addRz(col(0), 'v', 'lw', (e, r) => e.clientX - r.left);
  addRz(col(2), 'v', 'rw', (e, r) => r.right - e.clientX);
  addRz(document.getElementById('bar'), 'h', 'bh', (e, r) => r.bottom - e.clientY);
  // al cambiar el tamaño de la ventana solo se recalculan los anchos (sin volver a avisar, para no entrar en un bucle)
  window.addEventListener('resize', () => sizes(false));

  // para Configuración → Distribución
  window.ICERC_LAYOUT = {
    presets: PRESETS,
    current: () => JSON.parse(JSON.stringify(L.cols)),
    use: key => { if (PRESETS[key]) { L.cols = JSON.parse(JSON.stringify(PRESETS[key].cols)); L.hidden = []; apply(); } },
    reset: () => { L = JSON.parse(JSON.stringify(DEF)); apply(); },
    set: cols => { L.cols = cols; apply(); },
    hideable: HIDEABLE, names: NAMES,
    hidden: () => [...L.hidden], hide, show,
    toggle: id => (L.hidden.includes(id) ? show(id) : hide(id))
  };
  apply();
})();
