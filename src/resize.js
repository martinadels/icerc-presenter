// Paneles ajustables: arrastrar los bordes entre secciones (doble clic = tamaño original)
(function () {
  const main = document.querySelector('main');
  const KEY = 'icerc-layout';
  const DEF = { lw: 300, rw: 380, bh: 168 };
  let sz = { ...DEF };
  try { Object.assign(sz, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let raf = 0;
  const apply = () => {
    const W = main.clientWidth, H = main.clientHeight;
    sz.lw = clamp(sz.lw, 200, Math.max(200, W - sz.rw - 320));
    sz.rw = clamp(sz.rw, 260, Math.max(260, W - sz.lw - 320));
    sz.bh = clamp(sz.bh, 90, Math.max(90, H - 200));
    main.style.setProperty('--lw', sz.lw + 'px');
    main.style.setProperty('--rw', sz.rw + 'px');
    main.style.setProperty('--bh', sz.bh + 'px');
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; window.dispatchEvent(new Event('resize')); });
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(sz)); } catch (e) {} };
  const add = (sec, cls, key, calc) => {
    const h = document.createElement('div'); h.className = 'rz ' + cls; h.title = 'Arrastrá para ajustar · doble clic para restablecer';
    sec.appendChild(h);
    h.onpointerdown = e => {
      e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('drag');
      document.body.classList.add('resizing'); document.body.style.cursor = cls === 'v' ? 'col-resize' : 'row-resize';
      h.onpointermove = ev => { sz[key] = calc(ev, main.getBoundingClientRect()); apply(); };
      h.onpointerup = () => { h.onpointermove = null; h.classList.remove('drag'); document.body.classList.remove('resizing'); document.body.style.cursor = ''; save(); };
    };
    h.ondblclick = () => { sz[key] = DEF[key]; apply(); save(); };
  };
  add(document.getElementById('left'), 'v', 'lw', (e, r) => e.clientX - r.left);
  add(document.getElementById('right'), 'v', 'rw', (e, r) => r.right - e.clientX);
  add(document.getElementById('bar'), 'h', 'bh', (e, r) => r.bottom - e.clientY);
  window.addEventListener('resize', () => { if (!raf) { const W = main.clientWidth; if (W) main.style.setProperty('--lw', clamp(sz.lw, 200, Math.max(200, W - sz.rw - 320)) + 'px'); } });
  apply();
})();
