// Distribución de la pantalla de control: las secciones (Biblioteca, Diapositivas, En vivo, Culto)
// se arrastran desde su manija ⠿ a otra columna o arriba/abajo de otra sección.
// Los bordes entre columnas y la barra de abajo se ajustan arrastrando (doble clic = tamaño original).
(function () {
  const main = document.querySelector('main');
  const KEY = 'icerc-layout';
  const PRESETS = {
    clasico: { name: 'Clásico (en vivo a la derecha)', cols: [['lib'], ['slides'], ['live', 'set']] },
    vivoIzq: { name: 'En vivo a la izquierda', cols: [['live', 'set'], ['slides'], ['lib']] },
    holyrics: { name: 'Estilo Holyrics (culto a la izquierda)', cols: [['lib', 'set'], ['slides'], ['live']] },
    operador: { name: 'Operador (biblioteca y culto juntos)', cols: [['set', 'lib'], ['slides', 'live'], []] }
  };
  const DEF = { lw: 300, rw: 380, bh: 168, cols: PRESETS.clasico.cols };
  const IDS = ['lib', 'slides', 'live', 'set'];
  let L = JSON.parse(JSON.stringify(DEF));
  try { Object.assign(L, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const panel = id => document.querySelector(`.panel[data-p="${id}"]`);
  const col = i => document.getElementById('col' + i);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) {} };

  function normalize() {
    if (!Array.isArray(L.cols) || L.cols.length !== 3) L.cols = JSON.parse(JSON.stringify(DEF.cols));
    const seen = new Set();
    L.cols = L.cols.map(c => (Array.isArray(c) ? c : []).filter(id => IDS.includes(id) && !seen.has(id) && seen.add(id)));
    IDS.forEach(id => { if (!seen.has(id)) L.cols[id === 'lib' ? 0 : id === 'slides' ? 1 : 2].push(id); });
    // la columna del medio nunca queda vacía
    if (!L.cols[1].length) { const from = L.cols[0].length ? 0 : 2; L.cols[1].push(L.cols[from].pop()); }
  }
  let raf = 0;
  function sizes(notify = true) {
    const W = main.clientWidth, H = main.clientHeight;
    const e0 = !L.cols[0].length, e2 = !L.cols[2].length;
    L.lw = clamp(L.lw, 200, Math.max(200, W - (e2 ? 0 : L.rw) - 320));
    L.rw = clamp(L.rw, 240, Math.max(240, W - (e0 ? 0 : L.lw) - 320));
    L.bh = clamp(L.bh, 90, Math.max(90, H - 200));
    main.style.setProperty('--lw', e0 ? '0px' : L.lw + 'px');
    main.style.setProperty('--rw', e2 ? '0px' : L.rw + 'px');
    main.style.setProperty('--bh', L.bh + 'px');
    col(0).classList.toggle('empty', e0); col(2).classList.toggle('empty', e2);
    if (notify && !raf) raf = requestAnimationFrame(() => { raf = 0; window.dispatchEvent(new Event('resize')); });
  }
  function apply() {
    normalize();
    L.cols.forEach((ids, i) => ids.forEach(id => col(i).appendChild(panel(id))));
    sizes(); save();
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
    const g = document.createElement('button');
    g.className = 'grip'; g.type = 'button'; g.textContent = '⠿'; g.draggable = true;
    g.title = `Mover “${p.dataset.name}”: arrastralo a otra columna o arriba/abajo de otra sección`;
    g.addEventListener('dragstart', e => { dragId = p.dataset.p; e.dataTransfer.setData('text/panel', dragId); e.dataTransfer.effectAllowed = 'move'; document.body.classList.add('moving-panel'); p.classList.add('dragging'); });
    g.addEventListener('dragend', () => { dragId = null; clearMarks(); document.body.classList.remove('moving-panel'); p.classList.remove('dragging'); });
    p.appendChild(g);
  });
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
    use: key => { if (PRESETS[key]) { L.cols = JSON.parse(JSON.stringify(PRESETS[key].cols)); apply(); } },
    reset: () => { L = JSON.parse(JSON.stringify(DEF)); apply(); },
    set: cols => { L.cols = cols; apply(); }
  };
  apply();
})();
