// ICERC Presenter — motor compartido: canciones con acordes, temas, proyector, retorno y lower third
(function (g) {
  // Acordes en cifrado americano (G, Am7, D/F#) y latino (Do, RE, Sol7, La m)
  const ROOT = '(?:[A-G]|D[oO]|R[eE]|M[iI]|F[aA]|S[oO][lL]|L[aA]|S[iI])';
  const CHORD = new RegExp('^' + ROOT + '(?:#|b|♯|♭)?(?:m|M|maj|min|dim|aug|sus|add|º|°|\\+|-)?[0-9]*(?:(?:sus|add|maj|b|#|\\+|-|m)[0-9]*)*(?:\\([^)]*\\))?(?:\\/' + ROOT + '(?:#|b)?)?$');
  const isChord = s => CHORD.test(String(s).trim());
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ¿Es una línea solo de acordes? (estilo Holyrics: "//Do//      //RE//" o "G    D/F#   Em")
  function isChordLine(line) {
    const clean = line.replace(/[\/|()\[\]]/g, ' ').replace(/\bx\d+\b/gi, ' ').trim();
    if (!clean) return /\/\/|\|/.test(line) && false;
    const toks = clean.split(/\s+/);
    return toks.length > 0 && toks.every(isChord);
  }
  function chordTokens(line) {
    const clean = line.replace(/[\/|()\[\]]/g, ' ');
    const out = []; const re = /\S+/g; let m;
    while ((m = re.exec(clean))) if (isChord(m[0])) out.push({ c: m[0], i: m.index });
    return out;
  }
  function mergeRow(chordLine, lyric) {
    const toks = chordTokens(chordLine);
    if (!toks.length) return [{ c: '', t: lyric }];
    const segs = [];
    if (toks[0].i > 0) segs.push({ c: '', t: lyric.slice(0, toks[0].i) });
    toks.forEach((tk, k) => {
      const end = k + 1 < toks.length ? toks[k + 1].i : undefined;
      segs.push({ c: tk.c, t: lyric.slice(tk.i, end) });
    });
    if (!segs[0].c && !segs[0].t) segs.shift();
    return segs;
  }
  function inlineRow(line) {
    const parts = line.split(/(\[[^\]]+\])/);
    const segs = []; let chord = null;
    for (const p of parts) {
      const m = /^\[([^\]]+)\]$/.exec(p);
      if (m && isChord(m[1])) { if (chord !== null) segs.push({ c: chord, t: '' }); chord = m[1]; continue; }
      if (chord !== null) { segs.push({ c: chord, t: p }); chord = null; } else if (p) segs.push({ c: '', t: p });
    }
    if (chord !== null) segs.push({ c: chord, t: '' });
    return segs.length ? segs : [{ c: '', t: '' }];
  }

  // Texto → diapositivas. [Verso]/[Coro] = sección · línea en blanco = nueva diapositiva
  function parseSong(text, opts = {}) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const sections = []; let cur = null;
    for (const line of lines) {
      const m = /^\s*\[([^\]]+)\]\s*$/.exec(line);
      if (m && !isChord(m[1])) { cur = { label: m[1].trim(), lines: [] }; sections.push(cur); continue; }
      if (!cur) { cur = { label: '', lines: [] }; sections.push(cur); }
      cur.lines.push(line);
    }
    const slides = [];
    if (opts.title) slides.push({ label: 'Título', rows: [[{ c: '', t: opts.title }]], text: opts.title, isTitle: true });
    for (const s of sections) {
      let block = [];
      const flush = () => {
        if (block.some(l => l.trim())) {
          const rows = []; let pending = null;
          for (const l of block) {
            if (isChordLine(l)) { if (pending !== null) rows.push([{ c: '', t: '' }].concat(chordTokens(pending).map(t => ({ c: t.c, t: ' ' })))); pending = l; continue; }
            rows.push(pending !== null ? mergeRow(pending, l) : inlineRow(l));
            pending = null;
          }
          if (pending !== null) rows.push(chordTokens(pending).map(t => ({ c: t.c, t: '  ' })));
          const text = rows.map(r => r.map(x => x.t).join('').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
          const chordLine = block.find(isChordLine) || '';
          slides.push({ label: s.label, rows, text, chordLine: chordLine.trim(), hasChords: rows.some(r => r.some(x => x.c)) });
        }
        block = [];
      };
      for (const l of s.lines) { if (!l.trim()) flush(); else block.push(l); }
      flush();
    }
    return slides;
  }

  // Acordes en cifrado americano (C D E) o latino (Do Re Mi), como prefiera la banda
  const NOT_EN = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], NOT_LA = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
  function chordName(c, mode) {
    if (!c || !mode || mode === 'asis') return c;
    return String(c).replace(/(^|\/)(Do|Re|Mi|Fa|Sol|La|Si|[A-G])/g, (m, pre, root) => {
      const i = NOT_EN.indexOf(root) >= 0 ? NOT_EN.indexOf(root) : NOT_LA.indexOf(root);
      if (i < 0) return m;
      return pre + (mode === 'latin' ? NOT_LA[i] : NOT_EN[i]);
    });
  }
  function rowsHTML(rows, mode) {
    return (rows || []).map(r => '<div class="ln">' + r.map(s =>
      `<span class="sg">${s.c ? `<b class="ch">${esc(chordName(s.c, mode))}</b>` : '<b class="ch e"></b>'}<span class="tx">${esc(s.t) || '&nbsp;'}</span></span>`).join('') + '</div>').join('');
  }

  // Transponer acordes (americano y latino)
  const EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const ENF = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const LA = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  function transposeChord(ch, n) {
    return ch.replace(new RegExp('(^|\\/)(' + ROOT + ')(#|b)?', 'g'), (m, pre, root, acc) => {
      const latin = root.length > 1;
      const up = latin && root === root.toUpperCase();
      const base = latin ? root[0].toUpperCase() + root.slice(1).toLowerCase() : root;
      let idx = latin ? LA.indexOf(base) : EN.indexOf(base);
      if (acc === '#') idx++; if (acc === 'b') idx--;
      idx = ((idx + n) % 12 + 12) % 12;
      let out = latin ? LA[idx] : (acc === 'b' ? ENF[idx] : EN[idx]);
      if (up) out = out.toUpperCase();
      return pre + out;
    });
  }
  function transposeText(text, n) {
    return text.split('\n').map(line => {
      if (isChordLine(line)) return line.replace(/[^\s\/|()]+/g, t => isChord(t) ? transposeChord(t, n) : t);
      return line.replace(/\[([^\]]+)\]/g, (m, c) => isChord(c) ? '[' + transposeChord(c, n) + ']' : m);
    }).join('\n');
  }

  // ---------- Temas ----------
  const DEFAULT_THEME = {
    name: 'Tema', bg: { kind: 'color', color: '#000000', url: '', opacity: 100 },
    font: 'Montserrat, Segoe UI, Arial, sans-serif', size: 10, color: '#ffffff', bold: true, italic: false,
    lineHeight: 1.25, letterSpacing: 0, align: 'center', valign: 'center', upper: false,
    margin: { t: 6, r: 6, b: 6, l: 6 },
    shadow: { on: true, color: '#000000', blur: 12, x: 0, y: 3 },
    outline: { on: false, color: '#000000', width: 2 },
    box: { on: false, color: '#000000', opacity: 50 },
    // modo de letra desplazable (estilo letras de Spotify): se ven varias líneas y la actual se resalta
    flow: { on: false, style: 'minimal', unit: 'line', accent: '#ffffff', dim: 30, pos: 50 }
  };
  const fullTheme = t => {
    const d = JSON.parse(JSON.stringify(DEFAULT_THEME));
    t = t || {};
    return { ...d, ...t, bg: { ...d.bg, ...(t.bg || {}) }, margin: { ...d.margin, ...(t.margin || {}) }, shadow: { ...d.shadow, ...(t.shadow || {}) }, outline: { ...d.outline, ...(t.outline || {}) }, box: { ...d.box, ...(t.box || {}) }, flow: { ...d.flow, ...(t.flow || {}) } };
  };
  const hexA = (hex, op) => { const h = (hex || '#000').replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${(op ?? 100) / 100})`; };

  function styleText(textEl, inner, th, h) {
    textEl.style.fontFamily = th.font;
    textEl.style.color = th.color;
    textEl.style.fontWeight = th.bold ? 700 : 400;
    textEl.style.fontStyle = th.italic ? 'italic' : 'normal';
    textEl.style.textTransform = th.upper ? 'uppercase' : 'none';
    textEl.style.textAlign = th.align === 'justify' ? 'justify' : th.align;
    textEl.style.alignItems = { left: 'flex-start', right: 'flex-end' }[th.align] || 'center';
    textEl.style.justifyContent = { top: 'flex-start', bottom: 'flex-end' }[th.valign] || 'center';
    textEl.style.padding = `${th.margin.t}% ${th.margin.r}% ${th.margin.b}% ${th.margin.l}%`;
    inner.style.lineHeight = th.lineHeight;
    inner.style.letterSpacing = (th.letterSpacing || 0) / 100 + 'em';
    const k = h / 540;
    inner.style.textShadow = th.shadow.on ? `${th.shadow.x * k}px ${th.shadow.y * k}px ${th.shadow.blur * k}px ${th.shadow.color}` : 'none';
    inner.style.webkitTextStroke = th.outline.on ? `${th.outline.width * k}px ${th.outline.color}` : '0';
    inner.style.paintOrder = 'stroke fill';
    inner.style.background = th.box.on ? hexA(th.box.color, th.box.opacity) : 'transparent';
    inner.style.padding = th.box.on ? '.25em .6em' : '0';
    inner.style.borderRadius = th.box.on ? '.2em' : '0';
  }

  function fitText(el, maxPx, minPx = 12) {
    const box = el.parentElement;
    let size = maxPx; el.style.fontSize = size + 'px';
    let guard = 70;
    const cs = getComputedStyle(box);
    const availH = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    while (guard-- > 0 && size > minPx && (el.scrollHeight > availH + 1 || el.scrollWidth > availW + 1)) {
      size = Math.max(minPx, size * 0.93); el.style.fontSize = size + 'px';
    }
  }

  const fmtTime = ms => {
    const neg = ms < 0; let s = Math.round(Math.abs(ms) / 1000);
    const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
    return (neg ? '-' : '') + (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0');
  };
  const fmtCountdown = end => fmtTime(Math.max(0, end - Date.now()));

  // Media (imagen, video, captura de ventana). Reutiliza el elemento si no cambió.
  // Imágenes y videos. Con "fadeMs" el cambio es suave: el medio nuevo se carga por detrás y,
  // recién cuando ya se puede ver, aparece encima del anterior (sin cuadros negros en el medio).
  function setMedia(el, m, { muted = false, thumb = false, mapUrl = u => u, key = '_k', fadeMs = 0, blackBg = false } = {}) {
    const k = m && (m.url || m.sourceId) ? m.kind + '|' + (m.url || m.sourceId) : '';
    if (el[key] === k) { if (m && el._node) { applyFit(el._node, m); if (!el._node._fading) el._node.style.opacity = (m.opacity ?? 100) / 100; } return; }
    el[key] = k;
    const old = [...el.children];
    const smooth = fadeMs > 0 && !thumb;
    const dropOld = () => old.forEach(n => { if (n.tagName === 'VIDEO') { try { n.pause(); n.srcObject?.getTracks?.().forEach(t => t.stop()); } catch {} } n.remove(); });
    const fadeOutOld = () => {
      if (!smooth || !old.length) return dropOld();
      old.forEach(n => animOp(n, +n.style.opacity || 1, 0, fadeMs));
      setTimeout(dropOld, fadeMs + 40);
    };
    el._node = null;
    if (!k) return fadeOutOld();
    let node;
    if (m.kind === 'video') {
      node = document.createElement('video');
      node.src = mapUrl(m.url) + (thumb ? '#t=1' : ''); node.muted = muted || thumb; node.playsInline = true;
      node.loop = m.loop !== false; node.preload = thumb ? 'metadata' : 'auto';
      if (!thumb) { node.autoplay = true; node.play().catch(() => {}); }
    } else if (m.kind === 'image') {
      node = document.createElement('img'); node.decoding = 'async'; node.src = mapUrl(m.url);
    } else if (m.kind === 'capture' && !thumb && navigator.mediaDevices) {
      node = document.createElement('video'); node.muted = true; node.autoplay = true;
      navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: m.sourceId, maxWidth: 3840, maxHeight: 2160 } } })
        .then(s => { node.srcObject = s; node.play().catch(() => {}); }).catch(e => console.warn('captura', e));
    }
    if (!node) return fadeOutOld();
    const target = (m.opacity ?? 100) / 100;
    applyFit(node, m);
    node.style.position = 'absolute'; node.style.inset = '0'; node.style.width = '100%'; node.style.height = '100%';
    if (blackBg) node.style.background = '#000';
    el._node = node;
    if (!smooth) { dropOld(); node.style.opacity = target; el.appendChild(node); return; }
    node.style.opacity = 0;
    el.appendChild(node);
    let shown = false;
    node._fading = true;
    const show = () => {
      if (shown || el._node !== node) return; shown = true;
      setTimeout(() => { node._fading = false; cancelAnimationFrame(node._raf); node.style.opacity = target; }, fadeMs + 50);
      animOp(node, 0, target, fadeMs);
      // el anterior se va recién cuando el nuevo ya tapó la pantalla
      setTimeout(dropOld, fadeMs + 40);
    };
    if (node.tagName === 'IMG') { if (node.complete && node.naturalWidth) show(); else { node.onload = show; node.onerror = show; node.decode?.().then(show, () => {}); } }
    else { node.addEventListener('loadeddata', show, { once: true }); node.addEventListener('playing', show, { once: true }); node.addEventListener('error', show, { once: true }); }
    setTimeout(show, 1500); // por las dudas, que nunca quede trabado
  }

  // opacidad animada cuadro por cuadro
  function animOp(n, from, to, ms) {
    cancelAnimationFrame(n._raf); n.style.transition = 'none';
    const t0 = performance.now();
    const step = () => { const k = Math.max(0, Math.min(1, (performance.now() - t0) / ms)), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; n.style.opacity = from + (to - from) * e; if (k < 1) n._raf = requestAnimationFrame(step); };
    n.style.opacity = from; n._raf = requestAnimationFrame(step);
  }
  // Cómo se acomoda una imagen o video en la pantalla: ajustar (se ve entera), llenar (recorta), estirar;
  // con zoom y posición para elegir qué parte se ve.
  function applyFit(node, m) {
    const fit = m.fit === 'fill' ? 'fill' : m.fit === 'contain' ? 'contain' : 'cover';
    const px = m.px ?? 50, py = m.py ?? 50, z = (m.zoom ?? 100) / 100;
    node.style.objectFit = fit;
    node.style.objectPosition = `${px}% ${py}%`;
    node.style.transformOrigin = `${px}% ${py}%`;
    node.style.transform = z !== 1 ? `scale(${z})` : '';
  }

  // ---------- Pantalla principal ----------
  // st: { theme, bgOverride, content, black, logo, logoUrl, hideText }
  function renderMain(root, st, opts = {}) {
    st = st || {};
    const mapUrl = opts.mapUrl || (u => u);
    if (!root._init) {
      root.innerHTML = `<div class="o-bg"></div><div class="o-media"></div><div class="o-text"><div class="o-inner"></div></div><div class="o-ref"></div><div class="o-wall"><img></div><div class="o-black"></div>`;
      root.classList.add('o-root'); root._init = true;
    }
    let th = fullTheme(st.theme);
    const c = st.content || { kind: 'none' };
    const h = root.clientHeight || 540;
    const layout = c.kind === 'text' && !c.isTitle ? (st.layout || 'full') : 'full';
    if (layout === 'lower') th = { ...th, valign: 'bottom', size: Math.min(th.size, 7), box: { on: true, color: '#000000', opacity: 55 }, margin: { ...th.margin, b: 5 } };
    if (layout === 'panel') th = { ...th, valign: 'top', align: 'left', size: Math.min(th.size, 6), upper: false, box: { on: false }, shadow: { ...th.shadow, on: false }, margin: { t: 12, r: 8, b: 8, l: 10 } };
    root.style.setProperty('--h', h + 'px');
    const bg = st.bgOverride || th.bg;
    // velocidad del cambio suave (Configuración → Proyector). En miniaturas siempre es inmediato.
    const fade = opts.thumb ? 0 : Math.max(0, +(st.trans ?? 300) || 0);
    root.style.transition = fade ? `background-color ${fade}ms ease` : '';
    root.style.background = bg.kind === 'color' ? bg.color : bg.kind === 'transparent' ? 'transparent' : '#000';
    setMedia(root.querySelector('.o-bg'), bg.kind === 'image' || bg.kind === 'video' ? bg : null, { muted: true, thumb: opts.thumb, mapUrl, key: '_bg', fadeMs: fade });
    const mediaC = c.kind === 'media' ? { kind: c.mediaKind, url: c.url, loop: c.loop, fit: c.fit || 'contain', zoom: c.zoom, px: c.px, py: c.py } : c.kind === 'capture' ? { kind: 'capture', sourceId: c.sourceId, fit: 'contain' } : null;
    setMedia(root.querySelector('.o-media'), mediaC, { muted: opts.muted, thumb: opts.thumb, mapUrl, key: '_m', fadeMs: fade, blackBg: true });
    root.querySelector('.o-media').style.background = 'transparent';

    const textEl = root.querySelector('.o-text'), inner = root.querySelector('.o-inner');
    styleText(textEl, inner, th, h);
    // letra desplazable: todas las líneas de la canción/pasaje, la actual resaltada y centrada
    const useFlow = !opts.thumb && th.flow.on && c.kind === 'text' && !c.isTitle && !(c.versions && c.versions.length > 1) && layout === 'full' && Array.isArray(c.flow?.items) && c.flow.items.length > 0;
    const flowShown = useFlow && !st.hideText && !st.logo;
    renderFlow(root, th, useFlow ? c.flow : null, h, fade, st.transType, flowShown);
    if (useFlow) { textEl.style.visibility = 'hidden'; inner._sig = ''; inner._html = ''; } else textEl.style.visibility = '';
    textEl.style.right = layout === 'panel' ? '62%' : '0';
    textEl.style.background = layout === 'panel' ? (st.panelBg || '#2b2b2b') : 'transparent';
    let html = '', ref = '';
    if (!st.hideText && !st.logo) {
      if (c.kind === 'text') {
        html = esc(c.text || '').replace(/\n/g, '<br>'); ref = c.ref || '';
        // dos o más versiones de la Biblia: una debajo de la otra, cada una con su nombre
        if (Array.isArray(c.versions) && c.versions.length > 1) html = c.versions.map(v => `<div class="o-ver"><div class="o-vtag">${esc(v.name)}</div><div class="o-vtx">${esc(v.text).replace(/\n/g, '<br>')}</div></div>`).join('');
        if (layout === 'panel') { const t = c.ref ? c.ref.split(' · ')[0] : (st.title || ''); html = (t ? `<div class="o-ptitle">${esc(t)}</div>` : '') + html; ref = ''; }
      }
      if (c.kind === 'list') {
        html = listHTML(c);
      }
      if (c.kind === 'countdown') html = (c.title ? `<div class="cd-title">${esc(c.title)}</div>` : '') + `<div class="cd-time" data-end="${c.end}">${fmtCountdown(c.end)}</div>`;
    }
    const textKey = c.kind === 'countdown' ? 'cd|' + (c.title || '') + '|' + c.end : html;
    const sig = textKey + '|' + th.size + '|' + h + '|' + th.font + '|' + th.upper + '|' + layout;
    if (inner._sig !== sig) {
      // cambio suave de letra: la anterior se desvanece mientras la nueva aparece, en el mismo lugar
      const onlyStyle = inner._html === textKey;
      const hadText = !!(inner._html && inner.style.display !== 'none');
      if (fade && !onlyStyle && hadText) {
        textEl.querySelectorAll('.o-ghost').forEach(g => g.remove());
        const g = inner.cloneNode(true);
        g.classList.remove('fade'); g.classList.add('o-ghost');
        const tt = st.transType || 'fade';
        Object.assign(g.style, { position: 'absolute', left: inner.offsetLeft + 'px', top: inner.offsetTop + 'px', width: inner.offsetWidth + 'px', height: inner.offsetHeight + 'px', margin: 0, opacity: 1, transition: `opacity ${Math.round(fade * 0.45)}ms ease-in, transform ${Math.round(fade * 0.5)}ms ease-in` });
        textEl.appendChild(g);
        requestAnimationFrame(() => { g.style.opacity = 0; if (tt === 'up') g.style.transform = `translateY(${-h * 0.05}px)`; if (tt === 'zoom') g.style.transform = 'scale(1.04)'; });
        setTimeout(() => g.remove(), fade + 60);
      }
      inner._sig = sig; inner._html = textKey;
      inner.innerHTML = html;
      inner.style.animationDuration = fade ? Math.round(hadText ? fade * 0.6 : fade) + 'ms' : '';
      inner.style.animationDelay = fade && hadText ? Math.round(fade * 0.4) + 'ms' : '0ms';
      inner.className = 'o-inner' + (c.kind === 'countdown' ? ' cd' : '') + (c.kind === 'list' ? ' lst' : '');
      if (fade && !onlyStyle && html) { void inner.offsetWidth; inner.classList.add(st.transType === 'up' ? 't-up' : st.transType === 'zoom' ? 't-zoom' : 'fade'); } // reinicia la animación en cada cambio
      inner.style.display = html ? '' : 'none';
      // en las miniaturas la letra tiene un mínimo legible
      if (html) fitText(inner, Math.max(opts.thumb ? 13 : 0, c.kind === 'countdown' ? h * 0.22 : (th.size / 100) * h), opts.thumb ? 9 : h * 0.025);
    }
    const refEl = root.querySelector('.o-ref');
    refEl.textContent = ref; refEl.style.fontFamily = th.font; refEl.style.color = th.color;
    const wall = root.querySelector('.o-wall');
    fadeEl(wall, st.logo ? 1 : 0, fade ? Math.max(fade, 250) : 0);
    const img = wall.querySelector('img');
    if (st.logoUrl) { const u = mapUrl(st.logoUrl); if (img.getAttribute('src') !== u) img.src = u; img.style.display = ''; } else img.style.display = 'none';
    fadeEl(root.querySelector('.o-black'), st.black ? 1 : 0, fade ? Math.max(fade, 250) : 0);
  }
  const black0 = f => f ? `opacity ${Math.max(f, 250)}ms ease` : 'none';
  // fundido cuadro por cuadro (no depende de las transiciones CSS, así nunca queda trabado a mitad de camino)
  function fadeEl(el, to, ms) {
    el.style.transition = 'none';
    if (el._op === undefined || !ms) { cancelAnimationFrame(el._raf); el._op = to; el._to = to; el.style.opacity = to; return; }
    if (el._to === to) return;
    el._to = to; cancelAnimationFrame(el._raf);
    const from = el._op, t0 = performance.now();
    const step = () => {
      const k = Math.max(0, Math.min(1, (performance.now() - t0) / ms)), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      el._op = from + (to - from) * e; el.style.opacity = el._op;
      if (k < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
    // si la ventana está tapada o minimizada el navegador pausa la animación: igual termina en el valor final
    clearTimeout(el._fin); el._fin = setTimeout(() => { if (el._to === to) { cancelAnimationFrame(el._raf); el._op = to; el.style.opacity = to; } }, ms + 60);
  }

  // ---------- Letra desplazable (estilo Spotify) ----------
  // Diseños: minimal (centrado, las demás tenues), spotify (a la izquierda, grande, las ya cantadas se apagan),
  // cine (mayúsculas espaciadas, la actual en color con brillo suave, como en conciertos)
  function renderFlow(root, th, flow, h, fade, transType, shown) {
    let el = root.querySelector('.o-flow');
    if (!flow) { if (el) { el.style.opacity = 0; el._sig = ''; } return; }
    if (!el) { el = document.createElement('div'); el.className = 'o-flow'; el.innerHTML = '<div class="fl-track"></div>'; root.insertBefore(el, root.querySelector('.o-ref')); }
    const F = th.flow, track = el.firstChild, style = F.style || 'minimal';
    const fs = (th.size / 100) * h * (style === 'cine' ? 0.62 : style === 'spotify' ? 0.82 : 0.72);
    const sig = flow.items.join('\u0001') + '|' + style + '|' + fs + '|' + th.font + '|' + th.upper + '|' + F.unit;
    el.className = 'o-flow fl-' + style;
    Object.assign(el.style, {
      // la caja va de borde a borde; los márgenes del tema son el espacio del texto al borde.
      // Siempre queda lugar para que la línea actual (que se agranda) y el brillo no se corten.
      left: '0', right: '0', top: th.margin.t + '%', bottom: th.margin.b + '%',
      fontFamily: th.font, fontWeight: style === 'cine' ? '600' : th.bold ? '800' : '500', fontStyle: th.italic ? 'italic' : 'normal',
      textAlign: style === 'spotify' ? 'left' : th.align === 'justify' ? 'center' : th.align,
      opacity: shown ? 1 : 0, transition: `opacity ${Math.max(fade, 250)}ms ease`
    });
    const room = style === 'spotify' ? 2.5 : 4.5;
    track.style.paddingLeft = Math.max(th.margin.l, room) + '%'; track.style.paddingRight = Math.max(th.margin.r, room) + '%';
    el.style.setProperty('--fl-c', th.color); el.style.setProperty('--fl-a', F.accent || th.color);
    el.style.setProperty('--fl-dim', Math.max(0.05, (F.dim ?? 30) / 100));
    el.style.setProperty('--fl-sh', th.shadow.on ? `${th.shadow.x}px ${th.shadow.y}px ${th.shadow.blur}px ${th.shadow.color}` : 'none');
    const dur = fade ? Math.max(fade * 1.8, 520) : 0;
    el.style.setProperty('--fl-dur', dur + 'ms');
    if (el._sig !== sig) {
      el._sig = sig;
      track.style.transition = 'none';
      track.innerHTML = flow.items.map((t, i) => `<div class="fl-line" data-i="${i}">${esc(th.upper || style === 'cine' ? t.toUpperCase() : t).replace(/\n/g, '<br>')}</div>`).join('');
      track.style.fontSize = fs + 'px'; track.style.lineHeight = th.lineHeight;
      track.style.letterSpacing = style === 'cine' ? '0.12em' : (th.letterSpacing / 10) + 'px';
      el._idx = -1;
    }
    const idx = Math.max(0, Math.min(flow.items.length - 1, flow.idx | 0));
    const lines = track.children, base = Math.max(0.05, (F.dim ?? 30) / 100);
    for (let i = 0; i < lines.length; i++) {
      const d = i - idx, ad = Math.abs(d), L = lines[i];
      L.classList.toggle('on', d === 0); L.classList.toggle('past', d < 0);
      // las líneas se apagan según la distancia a la actual
      L.style.opacity = d === 0 ? 1 : style === 'spotify' && d < 0 ? Math.max(0.12, base * 0.7) : Math.max(0.06, base * (1 - (ad - 1) * 0.22));
    }
    const act = lines[idx];
    if (act) {
      const H = el.clientHeight || h * 0.8, pos = (F.pos ?? 50) / 100;
      const y = H * (style === 'spotify' ? Math.min(pos, 0.42) : pos) - (act.offsetTop + act.offsetHeight / 2);
      const first = el._idx === -1;
      track.style.transition = first || !dur ? 'none' : `transform ${dur}ms cubic-bezier(.22,.61,.36,1)`;
      track.style.transform = `translateY(${Math.round(y)}px)`;
      el._idx = idx;
    }
  }

  // lista de canciones (proyector y retorno): columnas según la cantidad
  function listHTML(c) {
    const items = c.items || [], tag = c.numbered === false ? 'ul' : 'ol';
    const cols = items.length > 16 ? ' three' : items.length > 7 ? ' two' : '';
    return (c.title ? `<div class="o-ltitle">${esc(c.title)}</div>` : '') + `<${tag} class="o-list${cols}">${items.map(t => `<li>${esc(t)}</li>`).join('')}</${tag}>`;
  }

  // ---------- Retorno ----------
  const STAGE_DEFAULT = { notation: 'asis', showMedia: true, showChords: true, showNext: true, showClock: true, showTimer: true, showLabel: true, upper: false, scale: 100, textColor: '#ffffff', chordColor: '#ffcc33', bgColor: '#000000', nextColor: '#8fa3b3', font: 'Segoe UI, Arial, sans-serif' };
  function renderStage(root, st, cfg, opts = {}) {
    st = st || {}; cfg = { ...STAGE_DEFAULT, ...(cfg || {}) };
    if (!root._init) {
      root.innerHTML = `<div class="s-top"><span class="s-label"></span><span class="s-right"><span class="s-timer"></span><span class="s-clock"></span></span></div><div class="s-cur"><div class="s-inner"></div></div><div class="s-msg"></div><div class="s-next"><small>SIGUIENTE</small><div class="s-ntext"></div></div>`;
      root.classList.add('s-root'); root._init = true;
    }
    const h = root.clientHeight || 540;
    root.style.setProperty('--h', h + 'px');
    root.style.background = cfg.bgColor; root.style.color = cfg.textColor; root.style.fontFamily = cfg.font;
    root.style.setProperty('--chord', cfg.chordColor);
    root.classList.toggle('chords', !!cfg.showChords);
    const c = st.content || {};
    root.querySelector('.s-label').textContent = cfg.showLabel ? (c.label || '') : '';
    root.querySelector('.s-clock').style.display = cfg.showClock ? '' : 'none';
    const tEl = root.querySelector('.s-timer');
    const t = st.timer;
    tEl.style.display = cfg.showTimer && t && (t.running || t.remaining != null) ? '' : 'none';
    if (t) { tEl.dataset.end = t.running ? t.end : ''; tEl.dataset.rem = t.running ? '' : (t.remaining ?? ''); }
    const inner = root.querySelector('.s-inner');
    let html;
    if (st.black) html = '<span class="s-dim">— PANTALLA EN NEGRO —</span>';
    else if (c.kind === 'text') html = c.rows ? rowsHTML(c.rows, cfg.notation) : esc(c.text).replace(/\n/g, '<br>') + (c.ref ? `<div class="s-ref">${esc(c.ref)}</div>` : '');
    else if (c.kind === 'media') html = '<div class="s-media"></div>';
    else if (c.kind === 'capture') html = `<span class="s-dim">[Pantalla compartida] ${esc(c.name || '')}</span>`;
    // lista de canciones: igual que en el proyector (en 2 o 3 columnas si son muchas)
    else if (c.kind === 'list') html = listHTML(c);
    else if (c.kind === 'countdown') html = `<span class="cd-time" data-end="${c.end}">${fmtCountdown(c.end)}</span>`;
    else html = st.logo ? '<span class="s-dim">— FONDO / LOGO —</span>' : '';
    inner.style.textTransform = cfg.upper ? 'uppercase' : 'none';
    const sig = html + h + cfg.showChords + cfg.scale + cfg.upper + cfg.notation;
    const isMedia = c.kind === 'media' && !st.black && cfg.showMedia !== false;
    const msig = sig + (isMedia ? c.url : '');
    if (inner._sig !== msig) {
      inner._sig = msig; inner.innerHTML = html;
      const box = root.querySelector('.s-cur');
      box.style.display = 'flex';
      inner.style.width = isMedia ? '100%' : ''; inner.style.height = isMedia ? '100%' : '';
      if (!isMedia) fitText(inner, h * (cfg.showChords ? 0.13 : 0.17) * cfg.scale / 100, 14);
    }
    // el retorno muestra la imagen o el video igual que el proyector (con el mismo ajuste)
    if (isMedia) setMedia(inner.querySelector('.s-media'), { kind: c.mediaKind, url: c.url, fit: c.fit || 'contain', zoom: c.zoom, px: c.px, py: c.py, loop: c.loop }, { muted: true, mapUrl: opts.mapUrl, key: '_sm' });
    const nx = root.querySelector('.s-next');
    nx.style.display = cfg.showNext ? '' : 'none';
    nx.style.color = cfg.nextColor;
    const n = st.next;
    root.querySelector('.s-ntext').innerHTML = n ? (n.label ? `<b>${esc(n.label)}</b> — ` : '') + esc(n.text || '').replace(/\n/g, ' / ') : '—';
    const msg = root.querySelector('.s-msg');
    msg.style.display = st.stageMsg ? '' : 'none'; msg.textContent = st.stageMsg || '';
  }

  // ---------- Lower third (OBS / transmisión) ----------
  const LOWER_DEFAULT = { style: 'band-bg', font: 'Montserrat, Segoe UI, Arial, sans-serif', size: 6, color: '#ffffff', position: 'bottom', showRef: true, bandOpacity: 55, width: 90, upper: false };
  function renderLower(root, st, cfg, opts = {}) {
    st = st || {}; cfg = { ...LOWER_DEFAULT, ...(cfg || {}) };
    const mapUrl = opts.mapUrl || (u => u);
    if (!root._init) {
      root.innerHTML = `<div class="l-band"><div class="l-bg"></div><div class="l-shade"></div><div class="l-text"><div class="l-inner"></div><div class="l-ref"></div></div></div>`;
      root.classList.add('l-root'); root._init = true;
    }
    const h = root.clientHeight || 540;
    const th = fullTheme(st.theme);
    const c = st.content || {};
    const show = !st.black && !st.hideText && c.kind === 'text' && c.text && !c.isTitle;
    const band = root.querySelector('.l-band');
    band.classList.toggle('show', !!show);
    band.style.width = cfg.width + '%';
    band.style.top = cfg.position === 'top' ? '4%' : 'auto';
    band.style.bottom = cfg.position === 'top' ? 'auto' : '5%';
    band.className = 'l-band ' + cfg.style + (show ? ' show' : '');
    const bg = st.bgOverride || th.bg;
    setMedia(root.querySelector('.l-bg'), cfg.style === 'band-bg' && (bg.kind === 'image' || bg.kind === 'video') ? { ...bg, opacity: 100 } : null, { muted: true, mapUrl, key: '_lb' });
    root.querySelector('.l-bg').style.background = cfg.style === 'band-bg' && bg.kind === 'color' ? bg.color : 'transparent';
    root.querySelector('.l-shade').style.background = cfg.style === 'transparent' ? 'transparent' : `rgba(0,0,0,${cfg.bandOpacity / 100})`;
    const inner = root.querySelector('.l-inner');
    inner.style.fontFamily = cfg.font; inner.style.color = cfg.color;
    inner.style.textTransform = cfg.upper ? 'uppercase' : 'none';
    if (show) {
      const html = esc(c.text).replace(/\n/g, '<br>');
      if (inner._sig !== html + h) { inner._sig = html + h; inner.innerHTML = html; fitText(inner, h * cfg.size / 100, 12); }
    }
    const ref = root.querySelector('.l-ref');
    ref.textContent = show && cfg.showRef ? (c.ref || '') : '';
    ref.style.fontFamily = cfg.font;
  }

  // Fuentes importadas
  function ensureFonts(list, mapUrl = u => u) {
    let tag = document.getElementById('cp-fonts');
    if (!tag) { tag = document.createElement('style'); tag.id = 'cp-fonts'; document.head.appendChild(tag); }
    const css = (list || []).map(f => `@font-face{font-family:"${f.family}";src:url("${mapUrl(f.url)}");font-weight:100 900;font-style:normal;}`).join('\n');
    if (tag.textContent !== css) tag.textContent = css;
  }

  // Tic de relojes y contadores
  setInterval(() => {
    document.querySelectorAll('.cd-time[data-end]').forEach(e => { e.textContent = fmtCountdown(+e.dataset.end); });
    document.querySelectorAll('.s-clock').forEach(e => { e.textContent = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); });
    document.querySelectorAll('.s-timer').forEach(e => {
      const ms = e.dataset.end ? +e.dataset.end - Date.now() : e.dataset.rem !== '' && e.dataset.rem != null ? +e.dataset.rem : null;
      if (ms == null || isNaN(ms)) return;
      e.textContent = '⏱ ' + fmtTime(ms); e.classList.toggle('warn', ms < 60000); e.classList.toggle('over', ms < 0);
    });
  }, 250);

  g.CP = { parseSong, rowsHTML, isChord, isChordLine, transposeText, esc, renderMain, renderStage, renderLower, fitText, fmtCountdown, fmtTime, fullTheme, DEFAULT_THEME, STAGE_DEFAULT, LOWER_DEFAULT, ensureFonts, hexA, setMedia, applyFit, chordName };
})(window);
