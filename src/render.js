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
    const k = m && m.kind === 'gen' && m.spec ? 'gen|' + BD.hash(m.spec) + (thumb ? '|t' : '') : m && (m.url || m.sourceId) ? m.kind + '|' + (m.url || m.sourceId) : '';
    if (el[key] === k) { if (m && el._node) { applyFit(el._node, m); if (!el._node._fading) el._node.style.opacity = (m.opacity ?? 100) / 100; } return; }
    el[key] = k;
    const old = [...el.children];
    const smooth = fadeMs > 0 && !thumb;
    const dropOld = () => old.forEach(n => { n._player?.stop?.(); if (n.tagName === 'VIDEO') { try { n.pause(); n.srcObject?.getTracks?.().forEach(t => t.stop()); } catch {} } n.remove(); });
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
    } else if (m.kind === 'gen' && m.spec) {
      // fondo creado: se dibuja en vivo
      node = document.createElement('canvas'); node._player = BD.play(node, m.spec, { thumb, w: thumb ? 384 : 1280 });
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
    if (node.tagName === 'CANVAS') show();
    else if (node.tagName === 'IMG') { if (node.complete && node.naturalWidth) show(); else { node.onload = show; node.onerror = show; node.decode?.().then(show, () => {}); } }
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
    setMedia(root.querySelector('.o-bg'), bg.kind === 'image' || bg.kind === 'video' || bg.kind === 'gen' ? bg : null, { muted: true, thumb: opts.thumb, mapUrl, key: '_bg', fadeMs: fade });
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
  // Zócalo para OBS: letras, versículos, textos, anuncios y contadores en una franja; imágenes y videos
  // en un recuadro en la esquina o a pantalla completa. Fondo transparente.
  const LOWER_DEFAULT = { style: 'band-bg', font: 'Montserrat, Segoe UI, Arial, sans-serif', size: 6, color: '#ffffff', position: 'bottom', showRef: true, bandOpacity: 55, width: 90, upper: false,
    show: { song: true, bible: true, text: true, ann: true, countdown: true }, media: 'pip', pipPos: 'tr', pipSize: 30 };
  function renderLower(root, st, cfg, opts = {}) {
    st = st || {}; cfg = { ...LOWER_DEFAULT, ...(cfg || {}) }; const show = { ...LOWER_DEFAULT.show, ...(cfg.show || {}) };
    const mapUrl = opts.mapUrl || (u => u);
    if (!root._init) {
      root.innerHTML = `<div class="l-media"></div><div class="l-band"><div class="l-bg"></div><div class="l-shade"></div><div class="l-text"><div class="l-kick"></div><div class="l-inner"></div><div class="l-ref"></div></div></div>`;
      root.classList.add('l-root'); root._init = true;
    }
    const h = root.clientHeight || 540;
    root.style.setProperty('--h', h + 'px');
    const th = fullTheme(st.theme);
    const c = st.content || {};
    const type = st.itemType || '';
    const allow = type === 'song' ? show.song : type === 'bible' ? show.bible : type === 'announcement' ? show.ann : type === 'countdown' ? show.countdown : show.text;
    // texto
    let text = '', kick = '';
    if (!st.black && !st.hideText && allow) {
      if (c.kind === 'text' && c.text && !c.isTitle) text = c.text;
      else if (c.kind === 'countdown') { kick = c.title || ''; text = ''; }
    }
    const isCd = !st.black && allow && c.kind === 'countdown';
    const vis = !!text || isCd;
    const band = root.querySelector('.l-band');
    band.className = 'l-band ' + cfg.style + (vis ? ' show' : '');
    band.style.width = cfg.width + '%';
    band.style.top = cfg.position === 'top' ? '4%' : 'auto';
    band.style.bottom = cfg.position === 'top' ? 'auto' : '5%';
    const bg = st.bgOverride || th.bg;
    setMedia(root.querySelector('.l-bg'), cfg.style === 'band-bg' && (bg.kind === 'image' || bg.kind === 'video' || bg.kind === 'gen') ? { ...bg, opacity: 100 } : null, { muted: true, mapUrl, key: '_lb' });
    root.querySelector('.l-bg').style.background = cfg.style === 'band-bg' && bg.kind === 'color' ? bg.color : 'transparent';
    root.querySelector('.l-shade').style.background = cfg.style === 'transparent' ? 'transparent' : cfg.style === 'card' ? `rgba(10,12,18,${Math.max(.5, cfg.bandOpacity / 100)})` : `rgba(0,0,0,${cfg.bandOpacity / 100})`;
    const inner = root.querySelector('.l-inner');
    inner.style.fontFamily = cfg.font; inner.style.color = cfg.color;
    inner.style.textTransform = cfg.upper ? 'uppercase' : 'none';
    const kk = root.querySelector('.l-kick'); kk.textContent = kick; kk.style.fontFamily = cfg.font;
    if (isCd) { const sig = 'cd' + c.end + h; if (inner._sig !== sig) { inner._sig = sig; inner.innerHTML = `<span class="cd-time" data-end="${c.end}">${fmtCountdown(c.end)}</span>`; inner.style.fontSize = (h * cfg.size / 100 * 1.4) + 'px'; } }
    else if (text) {
      const html = esc(text).replace(/\n/g, '<br>');
      if (inner._sig !== html + h) { inner._sig = html + h; inner.innerHTML = html; fitText(inner, h * cfg.size / 100, 12); }
    }
    const ref = root.querySelector('.l-ref');
    ref.textContent = text && cfg.showRef ? (c.ref || '') : '';
    ref.style.fontFamily = cfg.font;
    // imágenes y videos (también los flyers de anuncios)
    const md = root.querySelector('.l-media');
    const m = !st.black && cfg.media !== 'off' && (c.kind === 'media' && (c.mediaKind === 'image' || c.mediaKind === 'video') && (type === 'announcement' ? show.ann : true)) ? { kind: c.mediaKind, url: c.url, fit: cfg.media === 'full' ? (c.fit || 'contain') : 'cover', loop: c.loop !== false } : null;
    md.className = 'l-media ' + (cfg.media === 'full' ? 'full' : 'pip ' + cfg.pipPos) + (m ? ' show' : '');
    if (cfg.media !== 'full') md.style.width = cfg.pipSize + '%'; else md.style.width = '';
    setMedia(md, m, { muted: true, mapUrl, key: '_lm', fadeMs: 300 });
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

  // =====================================================================
  // Fondos creados (“Crear fondo”): animaciones hechas con capas, dibujadas en vivo.
  // Un fondo es { v:1, bg:'#05060a', speed:1, bpm:72, layers:[{ type, on, opacity, blend, c1, c2, c3, scale, rotate, x, y, speed, seed, …}] }
  // Se dibuja a una resolución liviana (los fondos son suaves) y el navegador lo escala a la pantalla.
  // =====================================================================
  const BD = (() => {
    const TAU = Math.PI * 2;
    let grainTex = null;
    const BLENDS = { normal: 'source-over', screen: 'screen', add: 'lighter', multiply: 'multiply', overlay: 'overlay', soft: 'soft-light', color: 'color-dodge' };
    const BLEND_NAMES = [['normal', 'Normal'], ['screen', 'Aclarar'], ['add', 'Sumar luz'], ['overlay', 'Superponer'], ['soft', 'Luz suave'], ['multiply', 'Multiplicar'], ['color', 'Sobreexponer']];
    const rnd = seed => { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
    const hex = (h, a = 1) => { h = String(h || '#ffffff').replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h, 16) || 0; return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${Math.max(0, Math.min(1, a))})`; };
    const mix = (a, b, k) => { const p = x => { x = String(x).replace('#', ''); const n = parseInt(x.length === 3 ? x.split('').map(c => c + c).join('') : x, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }; const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
    const cols = L => [L.c1 || '#3b82f6', L.c2 || L.c1 || '#a855f7', L.c3 || L.c2 || L.c1 || '#ffffff'];
    const pick = (L, i) => cols(L)[i % 3];
    // pulso de “sonido” simulado con el pulso por minuto (golpe rápido y caída suave)
    const beat = (t, bpm) => { const ph = (t * (bpm || 72) / 60) % 1; return Math.exp(-ph * 5.5); };

    // --- tipos de capa: nombre, categoría, parámetros propios y función de dibujo ---
    // p(key, nombre, min, max, valor, paso)
    const P = (k, n, min, max, v, step = 1) => ({ k, n, min, max, v, step });
    const TYPES = {
      gradient: { n: 'Degradado', ic: '🌈', p: [P('angle', 'Ángulo', 0, 360, 135), P('drift', 'Movimiento', 0, 100, 40)],
        draw(c, L, t, W, H) { const a = (L.angle + Math.sin(t * .25) * L.drift * .6) * Math.PI / 180, r = Math.hypot(W, H) / 2, cx = W / 2, cy = H / 2;
          const g = c.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          const s = (Math.sin(t * .2) * .5 + .5) * L.drift / 250; const [a1, a2, a3] = cols(L);
          g.addColorStop(0, a1); g.addColorStop(Math.min(.95, Math.max(.05, .5 + s - .1)), a2); g.addColorStop(1, a3); c.fillStyle = g; c.fillRect(0, 0, W, H); } },
      blobs: { n: 'Fluido', ic: '🫧', p: [P('count', 'Cantidad', 2, 14, 6), P('size', 'Tamaño', 10, 100, 55), P('soft', 'Suavidad', 0, 100, 80)],
        draw(c, L, t, W, H) { const R = rnd(L.seed); const n = L.count | 0;
          for (let i = 0; i < n; i++) { const sx = R(), sy = R(), ph = R() * TAU, sp = .15 + R() * .35, rr = (.25 + R() * .6) * L.size / 100 * Math.max(W, H) * .55;
            const x = W * (.5 + Math.sin(t * sp + ph) * .42 * (sx + .4)), y = H * (.5 + Math.cos(t * sp * .8 + ph * 1.3) * .42 * (sy + .4));
            const g = c.createRadialGradient(x, y, 0, x, y, rr); const col = pick(L, i);
            g.addColorStop(0, hex(col, 1)); g.addColorStop(Math.max(.01, 1 - L.soft / 100) * .9, hex(col, .85)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); } } },
      beams: { n: 'Haces de luz', ic: '🔦', p: [P('count', 'Cantidad', 1, 24, 8), P('width', 'Ancho', 1, 100, 30), P('soft', 'Suavidad', 0, 100, 85), P('angle', 'Ángulo', -80, 80, -25), P('sweep', 'Barrido', 0, 100, 35)],
        draw(c, L, t, W, H) { const R = rnd(L.seed), n = L.count | 0, D = Math.hypot(W, H);
          c.save(); c.translate(W / 2, H / 2); c.rotate(L.angle * Math.PI / 180);
          for (let i = 0; i < n; i++) { const base = (R() - .5) * D * 1.1, ph = R() * TAU, sp = .2 + R() * .5, w = (.3 + R()) * L.width / 100 * W * .12 + 2;
            const x = base + Math.sin(t * sp + ph) * L.sweep / 100 * W * .25, a = (.35 + .65 * (Math.sin(t * sp * 1.7 + ph) * .5 + .5));
            const g = c.createLinearGradient(x - w, 0, x + w, 0), col = pick(L, i), sf = Math.min(.49, (1 - L.soft / 100) * .5);
            g.addColorStop(0, hex(col, 0)); g.addColorStop(.5 - sf, hex(col, a)); g.addColorStop(.5 + sf, hex(col, a)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.fillRect(x - w, -D, w * 2, D * 2); }
          c.restore(); } },
      rays: { n: 'Rayos', ic: '☀️', p: [P('count', 'Cantidad', 3, 60, 18), P('width', 'Ancho', 1, 100, 40), P('spin', 'Giro', -100, 100, 15), P('fade', 'Largo', 10, 100, 85)],
        draw(c, L, t, W, H) { const n = L.count | 0, R0 = Math.hypot(W, H), cx = W * L.x / 100, cy = H * L.y / 100, rot = t * L.spin / 400;
          const g = c.createRadialGradient(cx, cy, 0, cx, cy, R0 * L.fade / 100); g.addColorStop(0, hex(L.c1, 1)); g.addColorStop(.4, hex(L.c2, .6)); g.addColorStop(1, hex(L.c2, 0));
          c.fillStyle = g; const hw = Math.PI / n * L.width / 100;
          for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R0, a - hw, a + hw); c.closePath(); c.fill(); } }, place: true },
      glow: { n: 'Brillo', ic: '✨', p: [P('size', 'Tamaño', 5, 120, 60), P('pulse', 'Pulso', 0, 100, 30)],
        draw(c, L, t, W, H, ctx) { const k = 1 + (L.pulse / 100) * (.25 * Math.sin(t * 1.3) + .35 * (L.react ? beat(ctx.time, ctx.bpm) : 0));
          const cx = W * L.x / 100, cy = H * L.y / 100, r = Math.max(W, H) * L.size / 100 * .6 * k;
          const g = c.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, hex(L.c3 || '#ffffff', .95)); g.addColorStop(.25, hex(L.c1, .7)); g.addColorStop(.6, hex(L.c2, .25)); g.addColorStop(1, hex(L.c2, 0));
          c.fillStyle = g; c.fillRect(0, 0, W, H); }, place: true, react: true },
      haze: { n: 'Niebla', ic: '🌫️', p: [P('density', 'Densidad', 1, 12, 6), P('size', 'Tamaño', 20, 120, 70)],
        draw(c, L, t, W, H) { const R = rnd(L.seed + 7);
          for (let i = 0; i < L.density; i++) { const y = H * (.2 + R() * .8), sp = .02 + R() * .05, rr = Math.max(W, H) * L.size / 100 * (.35 + R() * .4);
            const x = ((R() + t * sp) % 1.6 - .3) * W; const g = c.createRadialGradient(x, y, 0, x, y, rr); const col = pick(L, i);
            g.addColorStop(0, hex(col, .55)); g.addColorStop(1, hex(col, 0)); c.fillStyle = g; c.fillRect(x - rr, y - rr, rr * 2, rr * 2); } } },
      particles: { n: 'Partículas', ic: '🌟', p: [P('count', 'Cantidad', 5, 400, 90), P('size', 'Tamaño', 1, 100, 25), P('soft', 'Desenfoque', 0, 100, 60), P('dir', 'Dirección (0 sube · 1 cae · 2 flota · 3 titila)', 0, 3, 0)],
        draw(c, L, t, W, H, ctx) { const R = rnd(L.seed + 3), n = L.count | 0, base = Math.max(W, H) / 1000;
          for (let i = 0; i < n; i++) { const x0 = R(), y0 = R(), s = (.3 + R() * R() * 2.2) * L.size / 25 * base * 4 + .6, sp = (.02 + R() * .06), ph = R() * TAU, col = pick(L, i);
            let x = x0 * W, y = y0 * H, a = .35 + R() * .65; const d = L.dir | 0;
            if (d === 0) y = ((y0 - t * sp) % 1 + 1) % 1 * (H + 40) - 20, x += Math.sin(t * .6 + ph) * 14 * base;
            else if (d === 1) y = ((y0 + t * sp) % 1) * (H + 40) - 20, x += Math.sin(t * .5 + ph) * 18 * base;
            else if (d === 2) x = ((x0 + t * sp * .5) % 1) * (W + 40) - 20, y += Math.sin(t * .7 + ph) * 24 * base;
            else a *= .5 + .5 * Math.sin(t * (1 + R() * 2) + ph);
            const r = s * (1 + L.soft / 40);
            const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hex(col, a)); g.addColorStop(Math.max(.05, 1 - L.soft / 100), hex(col, a * .9)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } } },
      stars: { n: 'Estrellas', ic: '🌌', p: [P('count', 'Cantidad', 50, 900, 350), P('depth', 'Velocidad de viaje', 0, 100, 25), P('twinkle', 'Titileo', 0, 100, 50)],
        draw(c, L, t, W, H) { const R = rnd(L.seed + 11), n = L.count | 0, cx = W * L.x / 100, cy = H * L.y / 100, base = Math.max(W, H) / 1000;
          for (let i = 0; i < n; i++) { const ang = R() * TAU, z0 = R(), sp = L.depth / 100 * .25, ph = R() * TAU, col = pick(L, i);
            const z = ((z0 + t * sp) % 1); const dist = Math.pow(z, 2.2) * Math.hypot(W, H) * .75; const x = cx + Math.cos(ang) * dist, y = cy + Math.sin(ang) * dist;
            if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
            const a = Math.min(1, z * 2.2) * (1 - L.twinkle / 100 * (.5 + .5 * Math.sin(t * 3 + ph)) * .8), r = (.4 + z * 2.2) * base * 1.3;
            c.fillStyle = hex(col, a); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } }, place: true },
      waves: { n: 'Ondas', ic: '🌊', p: [P('count', 'Cantidad', 1, 30, 9), P('amp', 'Altura', 0, 100, 35), P('freq', 'Frecuencia', 1, 100, 25), P('thick', 'Grosor', 1, 40, 3)],
        draw(c, L, t, W, H) { const n = L.count | 0; c.lineWidth = L.thick * Math.max(W, H) / 1000 * 1.5; c.lineCap = 'round';
          for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : .5; c.strokeStyle = hex(mix(L.c1, L.c2, k), .25 + .75 * (1 - Math.abs(k - .5))); c.beginPath();
            for (let x = 0; x <= W; x += 8) { const y = H * L.y / 100 + (k - .5) * H * .35 + Math.sin(x / W * TAU * L.freq / 20 + t * .9 + i * .45) * H * L.amp / 400 * (1 + Math.sin(t * .3 + i) * .3); x ? c.lineTo(x, y) : c.moveTo(x, y); }
            c.stroke(); } } },
      aurora: { n: 'Aurora', ic: '🌠', p: [P('bands', 'Bandas', 1, 6, 3), P('height', 'Altura', 10, 100, 55), P('flow', 'Ondulación', 0, 100, 50)],
        draw(c, L, t, W, H) { for (let b = 0; b < L.bands; b++) { const col = pick(L, b), top = H * (.12 + b * .1), hh = H * L.height / 100;
          // cortinas suaves: franjas finas que se superponen (sin que se noten las uniones)
          const step = Math.max(2, W / 320);
          for (let x = 0; x < W; x += step) { const y = top + Math.sin(x / W * 5 + t * .35 + b * 1.7) * H * L.flow / 600 + Math.sin(x / W * 13 - t * .5 + b) * H * L.flow / 1600;
            const a = .22 * Math.pow(.55 + .45 * Math.sin(x / W * 7 + t * .6 + b * 2), 2); const g = c.createLinearGradient(0, y, 0, y + hh); g.addColorStop(0, hex(col, 0)); g.addColorStop(.18, hex(col, a)); g.addColorStop(.55, hex(col, a * .35)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.fillRect(x, y, step * 2.2, hh); } } } },
      grid: { n: 'Geometría', ic: '🔷', p: [P('shape', 'Forma (0 líneas · 1 hexágonos · 2 triángulos · 3 puntos)', 0, 3, 1), P('size', 'Tamaño', 10, 200, 70), P('thick', 'Grosor', 1, 20, 2), P('drift', 'Movimiento', 0, 100, 30)],
        draw(c, L, t, W, H) { const s = L.size * Math.max(W, H) / 1000, sh = L.shape | 0, off = (t * L.drift / 100 * s * .4) % (s * 2);
          c.lineWidth = L.thick * Math.max(W, H) / 1000; c.strokeStyle = hex(L.c1, .8); c.fillStyle = hex(L.c1, .8);
          const pulse = i => .35 + .65 * (Math.sin(t * .8 + i * .37) * .5 + .5);
          if (sh === 0) { for (let x = -s * 2 + off; x < W + s * 2; x += s) { c.globalAlpha = pulse(x); c.beginPath(); c.moveTo(x, 0); c.lineTo(x + H * .3, H); c.stroke(); } }
          else if (sh === 3) { let i = 0; for (let y = -s + off / 2; y < H + s; y += s) for (let x = -s + off; x < W + s; x += s) { c.globalAlpha = pulse(i++); c.beginPath(); c.arc(x, y, c.lineWidth * 1.3, 0, TAU); c.fill(); } }
          else { const hgt = sh === 1 ? s * Math.sqrt(3) / 2 : s * .866; let i = 0;
            for (let r = -1, y = -hgt + (off / 2) % hgt; y < H + hgt; y += hgt, r++) for (let x = -s * 2 + (r % 2 ? s * .75 : 0) + off % (s * 1.5); x < W + s * 2; x += s * 1.5) {
              c.globalAlpha = pulse(i++); c.beginPath(); const n = sh === 1 ? 6 : 3, rr = s / 2;
              for (let k = 0; k <= n; k++) { const a = k * TAU / n + (sh === 2 ? (i % 2 ? Math.PI : 0) - Math.PI / 2 : 0); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; k ? c.lineTo(px, py) : c.moveTo(px, py); }
              c.stroke(); } }
          c.globalAlpha = 1; } },
      tubes: { n: 'Tubos', ic: '🎚️', p: [P('count', 'Cantidad', 2, 60, 22), P('width', 'Ancho', 1, 100, 25), P('flicker', 'Movimiento', 0, 100, 40)],
        draw(c, L, t, W, H, ctx) { const R = rnd(L.seed + 5), n = L.count | 0, w = W / n * L.width / 100;
          for (let i = 0; i < n; i++) { const ph = R() * TAU, sp = .5 + R() * 1.5, x = (i + .5) * W / n, hgt = H * (.35 + .65 * (.5 + .5 * Math.sin(t * sp * L.flicker / 50 + ph))) * (L.react ? .6 + .4 * beat(ctx.time + i * .02, ctx.bpm) : 1);
            const g = c.createLinearGradient(0, H, 0, H - hgt); const col = pick(L, i); g.addColorStop(0, hex(col, .95)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.fillRect(x - w / 2, H - hgt, w, hgt); } }, react: true },
      ring: { n: 'Anillo de sonido', ic: '⭕', p: [P('radius', 'Tamaño', 5, 60, 22), P('ticks', 'Rayitas', 0, 200, 90), P('thick', 'Grosor', 1, 30, 6), P('pulse', 'Pulso', 0, 100, 60)],
        draw(c, L, t, W, H, ctx) { const cx = W * L.x / 100, cy = H * L.y / 100, b = (L.react === false ? .3 + .2 * Math.sin(t * 2) : beat(ctx.time, ctx.bpm)) * L.pulse / 100, r = Math.min(W, H) * L.radius / 100 * (1 + b * .08), lw = L.thick * Math.min(W, H) / 500;
          const g = c.createRadialGradient(cx, cy, r * .2, cx, cy, r * 1.05); g.addColorStop(0, hex(L.c2, .5)); g.addColorStop(.85, hex(L.c1, .35)); g.addColorStop(1, hex(L.c1, 0)); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r * 1.05, 0, TAU); c.fill();
          c.lineWidth = lw; c.strokeStyle = hex(L.c3 || '#ffffff', .95); c.shadowColor = hex(L.c1, 1); c.shadowBlur = lw * 3; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke(); c.shadowBlur = 0;
          const R = rnd(L.seed + 1); c.lineWidth = Math.max(1, lw * .45); c.strokeStyle = hex(L.c1, .9);
          for (let i = 0; i < L.ticks; i++) { const a = i / L.ticks * TAU, v = .25 + .75 * Math.abs(Math.sin(t * 2 + i * .7 + R() * 6)) * (.4 + b), len = r * .35 * v;
            c.beginPath(); c.moveTo(cx + Math.cos(a) * (r + lw * 1.5), cy + Math.sin(a) * (r + lw * 1.5)); c.lineTo(cx + Math.cos(a) * (r + lw * 1.5 + len), cy + Math.sin(a) * (r + lw * 1.5 + len)); c.stroke(); } }, place: true, react: true },
      words: { n: 'Palabras', ic: '🔤', p: [P('size', 'Tamaño', 5, 60, 22), P('scroll', 'Desplazamiento', 0, 100, 20), P('rows', 'Filas', 1, 8, 3)],
        draw(c, L, t, W, H) { const txt = (L.text || 'SANTO').toUpperCase() + '   ', fs = H * L.size / 100; c.font = `900 ${fs}px "Inter Display", Inter, Arial, sans-serif`; c.textBaseline = 'middle';
          const tw = Math.max(1, c.measureText(txt).width);
          for (let r = 0; r < L.rows; r++) { const y = H * (r + .5) / L.rows, dir = r % 2 ? 1 : -1, off = ((t * L.scroll * W / 900 * dir) % tw + tw) % tw;
            c.fillStyle = hex(pick(L, r), 1); for (let x = -tw + off; x < W + tw; x += tw) c.fillText(txt, x, y); } }, text: true },
      spot: { n: 'Luces de escenario', ic: '🎭', p: [P('count', 'Cantidad', 1, 12, 5), P('width', 'Apertura', 5, 100, 35), P('swing', 'Movimiento', 0, 100, 45), P('length', 'Largo', 20, 140, 110)],
        draw(c, L, t, W, H, ctx) { const n = L.count | 0, R = rnd(L.seed + 21), len = H * L.length / 100, top = H * (L.y - 50) / 100 - H * .05;
          for (let i = 0; i < n; i++) { const ph = R() * TAU, sp = .25 + R() * .35, x0 = W * (n === 1 ? L.x / 100 : .08 + .84 * i / (n - 1));
            const a = Math.sin(t * sp + ph) * L.swing / 100 * .7 + (n > 1 ? (i / (n - 1) - .5) * -.25 : 0), hw = L.width / 100 * .22 + .02;
            const k = L.react ? .55 + .45 * beat(ctx.time + i * .11, ctx.bpm) : .75 + .25 * Math.sin(t * 1.1 + ph);
            c.save(); c.translate(x0, top); c.rotate(a);
            const g = c.createLinearGradient(0, 0, 0, len); const col = pick(L, i); g.addColorStop(0, hex(L.c3 || '#ffffff', .95 * k)); g.addColorStop(.08, hex(col, .7 * k)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.beginPath(); c.moveTo(-W * .006, 0); c.lineTo(W * .006, 0); c.lineTo(Math.tan(hw) * len, len); c.lineTo(-Math.tan(hw) * len, len); c.closePath(); c.fill();
            const hg = c.createRadialGradient(0, 0, 0, 0, 0, W * .05); hg.addColorStop(0, hex(L.c3 || '#ffffff', k)); hg.addColorStop(1, hex(col, 0)); c.fillStyle = hg; c.fillRect(-W * .05, -W * .05, W * .1, W * .1);
            c.restore(); } }, place: true, react: true },
      cross: { n: 'Cruz de luz', ic: '✝️', p: [P('size', 'Tamaño', 10, 100, 55), P('thick', 'Grosor', 1, 40, 6), P('glow', 'Resplandor', 0, 100, 70), P('pulse', 'Respiración', 0, 100, 25)],
        draw(c, L, t, W, H) { const cx = W * L.x / 100, cy = H * L.y / 100, h = H * L.size / 100, w = h * .62, th = Math.max(2, L.thick * H / 600), k = 1 + L.pulse / 100 * .12 * Math.sin(t * .9);
          const gl = c.createRadialGradient(cx, cy - h * .12, 0, cx, cy - h * .12, h * .9 * k); gl.addColorStop(0, hex(L.c2, .55 * L.glow / 100)); gl.addColorStop(1, hex(L.c2, 0)); c.fillStyle = gl; c.fillRect(0, 0, W, H);
          c.shadowColor = hex(L.c2, 1); c.shadowBlur = th * 6 * L.glow / 100; c.fillStyle = hex(L.c1, .95);
          c.fillRect(cx - th / 2, cy - h / 2, th, h); c.fillRect(cx - w / 2, cy - h * .22 - th / 2, w, th); c.shadowBlur = 0; }, place: true },
      leak: { n: 'Destello de color', ic: '🌅', p: [P('count', 'Cantidad', 1, 6, 3), P('size', 'Tamaño', 20, 150, 90), P('drift', 'Movimiento', 0, 100, 40)],
        draw(c, L, t, W, H) { const R = rnd(L.seed + 31);
          for (let i = 0; i < L.count; i++) { const side = R(), ph = R() * TAU, sp = .05 + R() * .1, rr = Math.max(W, H) * L.size / 100 * (.4 + R() * .4);
            const x = (side < .5 ? -.1 : 1.1) * W + Math.sin(t * sp + ph) * W * L.drift / 300, y = H * (.2 + R() * .6) + Math.cos(t * sp * 1.3 + ph) * H * L.drift / 300;
            const g = c.createRadialGradient(x, y, 0, x, y, rr); const col = pick(L, i); g.addColorStop(0, hex(col, .85)); g.addColorStop(.35, hex(col, .4)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.fillRect(0, 0, W, H); } } },
      flare: { n: 'Destello de lente', ic: '💫', p: [P('size', 'Tamaño', 5, 100, 40), P('rings', 'Reflejos', 0, 10, 5), P('drift', 'Movimiento', 0, 100, 30)],
        draw(c, L, t, W, H) { const cx = W * (L.x / 100 + Math.sin(t * .15) * L.drift / 400), cy = H * (L.y / 100 + Math.cos(t * .12) * L.drift / 500), r = Math.max(W, H) * L.size / 100 * .25;
          let g = c.createRadialGradient(cx, cy, 0, cx, cy, r * 2.2); g.addColorStop(0, hex(L.c3 || '#ffffff', 1)); g.addColorStop(.12, hex(L.c1, .7)); g.addColorStop(1, hex(L.c1, 0)); c.fillStyle = g; c.fillRect(0, 0, W, H);
          g = c.createLinearGradient(0, cy, W, cy); g.addColorStop(0, hex(L.c2, 0)); g.addColorStop(cx / W, hex(L.c2, .5)); g.addColorStop(1, hex(L.c2, 0)); c.fillStyle = g; c.fillRect(0, cy - r * .03, W, r * .06);
          const vx = W / 2 - cx, vy = H / 2 - cy;
          for (let i = 1; i <= L.rings; i++) { const k = i / L.rings * 2, x = cx + vx * k, y = cy + vy * k, rr = r * (.15 + ((i * 37) % 10) / 18); const col = pick(L, i);
            const rg = c.createRadialGradient(x, y, rr * .6, x, y, rr); rg.addColorStop(0, hex(col, .06)); rg.addColorStop(.9, hex(col, .22)); rg.addColorStop(1, hex(col, 0)); c.fillStyle = rg; c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); } }, place: true },
      mesh: { n: 'Degradado suave', ic: '🎨', p: [P('flow', 'Movimiento', 0, 100, 35), P('soft', 'Suavidad', 30, 100, 80)],
        draw(c, L, t, W, H) { const pts = [[0, 0], [1, 0], [1, 1], [0, 1]], cs = [L.c1, L.c2, L.c3 || L.c1, L.c2], f = L.flow / 100, D = Math.hypot(W, H) * L.soft / 100;
          pts.forEach(([px, py], i) => { const x = W * (px + Math.sin(t * .17 + i * 1.9) * .35 * f + (px ? -.1 : .1)), y = H * (py + Math.cos(t * .13 + i * 2.3) * .35 * f + (py ? -.1 : .1));
            const g = c.createRadialGradient(x, y, 0, x, y, D); g.addColorStop(0, hex(cs[i], 1)); g.addColorStop(1, hex(cs[i], 0)); c.fillStyle = g; c.fillRect(0, 0, W, H); }); } },
      smoke: { n: 'Humo', ic: '💨', p: [P('density', 'Densidad', 5, 80, 30), P('size', 'Tamaño', 10, 100, 45), P('rise', 'Subida', 0, 100, 30)],
        draw(c, L, t, W, H) { const R = rnd(L.seed + 41);
          for (let i = 0; i < L.density; i++) { const x0 = R(), life = (R() + t * (.01 + R() * .03) * L.rise / 30) % 1, ph = R() * TAU;
            const x = W * x0 + Math.sin(t * .2 + ph) * W * .06, y = H * (1.1 - life * 1.2), rr = Math.max(W, H) * L.size / 100 * (.12 + life * .35);
            const a = Math.sin(life * Math.PI) * .35, col = pick(L, i); const g = c.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, hex(col, a)); g.addColorStop(1, hex(col, 0));
            c.fillStyle = g; c.fillRect(x - rr, y - rr, rr * 2, rr * 2); } } },
      sweep: { n: 'Barras LED', ic: '📶', p: [P('count', 'Cantidad', 1, 30, 8), P('thick', 'Grosor', 1, 100, 20), P('soft', 'Suavidad', 0, 100, 70), P('dir', 'Dirección (0 horizontal · 1 vertical)', 0, 1, 0)],
        draw(c, L, t, W, H, ctx) { const n = L.count | 0, vert = (L.dir | 0) === 1, S = vert ? W : H, T2 = vert ? H : W;
          for (let i = 0; i < n; i++) { const pos = (((i / n) + t * .04) % 1) * S * 1.2 - S * .1, w = Math.max(1, L.thick / 100 * S / n), k = L.react ? .4 + .6 * beat(ctx.time + i * .07, ctx.bpm) : .5 + .5 * Math.sin(t * 1.3 + i);
            const g = vert ? c.createLinearGradient(pos - w, 0, pos + w, 0) : c.createLinearGradient(0, pos - w, 0, pos + w), col = pick(L, i), sf = Math.min(.49, (1 - L.soft / 100) * .5);
            g.addColorStop(0, hex(col, 0)); g.addColorStop(.5 - sf, hex(col, k)); g.addColorStop(.5 + sf, hex(col, k)); g.addColorStop(1, hex(col, 0)); c.fillStyle = g;
            vert ? c.fillRect(pos - w, 0, w * 2, T2) : c.fillRect(0, pos - w, T2, w * 2); } }, react: true },
      grain: { n: 'Grano de película', ic: '🎞️', p: [P('amount', 'Intensidad', 0, 100, 25)],
        draw(c, L, t, W, H) { if (!grainTex) { grainTex = document.createElement('canvas'); grainTex.width = grainTex.height = 256; const g = grainTex.getContext('2d'), d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }
          c.globalAlpha *= L.amount / 100 * .6; const ox = (Math.floor(t * 24) * 73) % 256, oy = (Math.floor(t * 24) * 151) % 256; c.translate(-ox, -oy); c.fillStyle = c.createPattern(grainTex, 'repeat'); c.fillRect(0, 0, W + 256, H + 256); } },
      vignette: { n: 'Viñeta', ic: '⚫', p: [P('amount', 'Intensidad', 0, 100, 60), P('size', 'Centro libre', 0, 100, 45)],
        draw(c, L, t, W, H) { const r = Math.hypot(W, H) / 2; const g = c.createRadialGradient(W / 2, H / 2, r * L.size / 100 * .9, W / 2, H / 2, r);
          g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, hex(L.c1 || '#000000', L.amount / 100)); c.fillStyle = g; c.fillRect(0, 0, W, H); } },
    };
    const COMMON = [P('opacity', 'Opacidad', 0, 100, 100), P('speed', 'Velocidad', 0, 300, 100), P('scale', 'Escala', 30, 300, 100), P('rotate', 'Rotación', -180, 180, 0), P('x', 'Posición X', 0, 100, 50), P('y', 'Posición Y', 0, 100, 50)];

    function layer(type, over = {}) {
      const T = TYPES[type]; const L = { id: Math.random().toString(36).slice(2, 9), type, on: true, blend: type === 'vignette' ? 'normal' : 'screen', c1: '#3b82f6', c2: '#8b5cf6', c3: '#ffffff', seed: Math.floor(Math.random() * 9999) + 1 };
      [...COMMON, ...T.p].forEach(p => L[p.k] = p.v); if (T.text) L.text = 'SANTO'; if (type === 'ring' || type === 'tubes') L.react = true; if (type === 'vignette') L.c1 = '#000000'; if (type === 'grain') L.blend = 'overlay';
      return Object.assign(L, over);
    }
    // Plantillas por categoría (como punto de partida)
    const PR = (name, cat, bg, layers, extra = {}) => ({ name, cat, spec: { v: 1, bg, speed: 1, bpm: 72, ...extra, layers: layers.map(([t, o]) => layer(t, { seed: 1 + (name.length * 37 + t.length * 11) % 997, ...o })) } });
    const PRESETS = [
      PR('Haces azules', 'Luz', '#020617', [['gradient', { c1: '#020617', c2: '#0b2a6b', c3: '#020617', blend: 'normal', angle: 100, drift: 30 }], ['beams', { c1: '#60a5fa', c2: '#93c5fd', c3: '#1d4ed8', count: 9, width: 35, angle: -22, opacity: 70 }], ['particles', { c1: '#bfdbfe', c2: '#ffffff', count: 60, size: 12, dir: 0, opacity: 70 }], ['vignette', { amount: 65 }]]),
      PR('Rayos dorados', 'Luz', '#140800', [['glow', { c1: '#f59e0b', c2: '#7c2d12', c3: '#fff7ed', size: 70, y: 30 }], ['rays', { c1: '#fde68a', c2: '#f59e0b', count: 24, width: 35, spin: 10, y: 20, opacity: 45 }], ['haze', { c1: '#7c2d12', c2: '#b45309', opacity: 50 }], ['vignette', { amount: 70 }]]),
      PR('Reflector', 'Luz', '#05060a', [['glow', { c1: '#a78bfa', c2: '#1e1b4b', c3: '#ffffff', size: 55, y: 0, pulse: 20 }], ['beams', { c1: '#c4b5fd', c2: '#e9d5ff', count: 4, width: 70, soft: 95, angle: 0, sweep: 50, opacity: 45 }], ['haze', { c1: '#4c1d95', c2: '#1e1b4b', opacity: 55 }], ['vignette', { amount: 75 }]]),
      PR('Fluido violeta', 'Fluido', '#0b0418', [['blobs', { c1: '#7c3aed', c2: '#db2777', c3: '#2563eb', count: 6, size: 65, soft: 85, blend: 'screen', opacity: 85 }], ['vignette', { amount: 50 }]]),
      PR('Atardecer', 'Fluido', '#1a0505', [['gradient', { c1: '#4c0519', c2: '#c2410c', c3: '#f59e0b', angle: 90, drift: 35, blend: 'normal' }], ['blobs', { c1: '#fb7185', c2: '#fbbf24', c3: '#f97316', count: 4, size: 70, opacity: 55 }], ['vignette', { amount: 55 }]]),
      PR('Océano', 'Fluido', '#021014', [['gradient', { c1: '#02131a', c2: '#064e5b', c3: '#021014', angle: 90, blend: 'normal' }], ['blobs', { c1: '#06b6d4', c2: '#0ea5e9', c3: '#14b8a6', count: 5, size: 60, opacity: 60 }], ['waves', { c1: '#67e8f9', c2: '#a5f3fc', count: 7, amp: 25, opacity: 35, y: 70 }]]),
      PR('Bokeh cálido', 'Partículas', '#0a0603', [['gradient', { c1: '#0a0603', c2: '#3b1d0a', c3: '#0a0603', angle: 90, blend: 'normal' }], ['particles', { c1: '#fbbf24', c2: '#fb923c', c3: '#fde68a', count: 55, size: 85, soft: 85, dir: 2, opacity: 70 }], ['vignette', { amount: 60 }]]),
      PR('Lluvia de luz', 'Partículas', '#030712', [['particles', { c1: '#93c5fd', c2: '#e0e7ff', c3: '#ffffff', count: 220, size: 10, soft: 40, dir: 0 }], ['glow', { c1: '#1d4ed8', c2: '#020617', size: 90, y: 100, opacity: 60 }]]),
      PR('Polvo de oro', 'Partículas', '#050302', [['particles', { c1: '#fcd34d', c2: '#fde68a', c3: '#ffffff', count: 160, size: 9, soft: 30, dir: 3 }], ['glow', { c1: '#b45309', c2: '#1c0a00', size: 80, opacity: 50 }], ['vignette', { amount: 70 }]]),
      PR('Galaxia', 'Espacio', '#000005', [['blobs', { c1: '#4c1d95', c2: '#1e3a8a', c3: '#831843', count: 5, size: 70, soft: 90, opacity: 50 }], ['stars', { c1: '#ffffff', c2: '#bfdbfe', c3: '#fde68a', count: 500, depth: 12, twinkle: 60 }]]),
      PR('Viaje estelar', 'Espacio', '#000000', [['stars', { c1: '#ffffff', c2: '#93c5fd', count: 700, depth: 70, twinkle: 20 }], ['glow', { c1: '#1d4ed8', c2: '#000000', size: 35, opacity: 60 }]]),
      PR('Aurora', 'Naturaleza', '#010409', [['aurora', { c1: '#34d399', c2: '#22d3ee', c3: '#a78bfa', bands: 3, height: 55, flow: 55, blend: 'add' }], ['stars', { c1: '#ffffff', c2: '#d1fae5', count: 250, depth: 0, twinkle: 70, opacity: 70 }], ['vignette', { amount: 50 }]]),
      PR('Bosque en niebla', 'Naturaleza', '#020a05', [['gradient', { c1: '#021208', c2: '#0f3b23', c3: '#021208', angle: 90, blend: 'normal' }], ['haze', { c1: '#4ade80', c2: '#86efac', density: 6, size: 60, opacity: 16 }], ['rays', { c1: '#dcfce7', c2: '#166534', count: 10, width: 18, spin: 3, y: -15, fade: 70, opacity: 16 }]]),
      PR('Hexágonos', 'Geometría', '#020617', [['gradient', { c1: '#020617', c2: '#0c4a6e', c3: '#020617', angle: 120, blend: 'normal' }], ['grid', { c1: '#38bdf8', shape: 1, size: 90, thick: 2, drift: 25, opacity: 55 }], ['glow', { c1: '#0ea5e9', c2: '#020617', size: 60, opacity: 55 }], ['vignette', { amount: 70 }]]),
      PR('Líneas', 'Geometría', '#09090b', [['grid', { c1: '#e4e4e7', shape: 0, size: 60, thick: 1, drift: 40, opacity: 40 }], ['blobs', { c1: '#6366f1', c2: '#ec4899', count: 3, size: 70, opacity: 45 }], ['vignette', { amount: 65 }]]),
      PR('Ondas', 'Geometría', '#030712', [['waves', { c1: '#60a5fa', c2: '#c084fc', count: 14, amp: 40, freq: 20, thick: 2 }], ['vignette', { amount: 55 }]]),
      PR('Anillo', 'Sonido', '#000208', [['ring', { c1: '#3b82f6', c2: '#1e3a8a', c3: '#ffffff', radius: 22, ticks: 90 }], ['stars', { c1: '#93c5fd', c2: '#ffffff', count: 200, depth: 8, twinkle: 50, opacity: 70 }]]),
      PR('Ecualizador', 'Sonido', '#05010f', [['tubes', { c1: '#a855f7', c2: '#3b82f6', c3: '#ec4899', count: 32, width: 55, flicker: 60, react: true }], ['glow', { c1: '#6d28d9', c2: '#05010f', size: 70, y: 100, opacity: 55 }], ['vignette', { amount: 50 }]]),
      PR('Santo', 'Palabras', '#05060a', [['gradient', { c1: '#05060a', c2: '#1e1b4b', c3: '#05060a', angle: 90, blend: 'normal' }], ['words', { c1: '#ffffff', c2: '#c7d2fe', text: 'SANTO', size: 26, rows: 3, scroll: 20, opacity: 9, blend: 'screen' }], ['glow', { c1: '#6366f1', c2: '#05060a', size: 60, opacity: 50 }], ['vignette', { amount: 70 }]]),
      PR('Aleluya', 'Palabras', '#0a0603', [['blobs', { c1: '#b45309', c2: '#7c2d12', count: 4, size: 70, opacity: 60 }], ['words', { c1: '#fde68a', c2: '#ffffff', text: 'ALELUYA', size: 18, rows: 4, scroll: 25, opacity: 10 }], ['vignette', { amount: 65 }]]),
      // --- estilo worship moderno (escenarios grandes, minimalismo, cálidos) ---
      PR('Escenario azul', 'Escenario', '#01030a', [['haze', { c1: '#1e3a8a', c2: '#0f172a', density: 8, size: 80, opacity: 60 }], ['spot', { c1: '#3b82f6', c2: '#60a5fa', c3: '#e0f2fe', count: 6, width: 22, swing: 35, length: 120, y: 50, opacity: 85, blend: 'add' }], ['particles', { c1: '#bfdbfe', c2: '#ffffff', count: 70, size: 8, soft: 30, dir: 2, opacity: 50 }], ['vignette', { amount: 70 }]]),
      PR('Escenario ámbar', 'Escenario', '#070301', [['haze', { c1: '#78350f', c2: '#1c0a00', density: 8, size: 80, opacity: 60 }], ['spot', { c1: '#f59e0b', c2: '#fbbf24', c3: '#fff7ed', count: 5, width: 28, swing: 25, length: 115, opacity: 85, blend: 'add' }], ['grain', { amount: 18 }], ['vignette', { amount: 70 }]]),
      PR('Escenario al ritmo', 'Escenario', '#020005', [['haze', { c1: '#312e81', c2: '#0c0a1d', density: 7, size: 80, opacity: 55 }], ['spot', { c1: '#818cf8', c2: '#f0abfc', c3: '#ffffff', count: 8, width: 18, swing: 60, length: 125, react: true, opacity: 90, blend: 'add' }], ['sweep', { c1: '#a5b4fc', c2: '#f0abfc', count: 6, thick: 10, soft: 80, dir: 1, react: true, opacity: 25 }], ['vignette', { amount: 65 }]], { bpm: 120 }),
      PR('Contraluz', 'Escenario', '#000000', [['glow', { c1: '#ffffff', c2: '#475569', c3: '#ffffff', size: 75, y: 105, pulse: 15 }], ['spot', { c1: '#e2e8f0', c2: '#cbd5e1', c3: '#ffffff', count: 4, width: 14, swing: 15, length: 130, y: 100, opacity: 45, blend: 'add' }], ['haze', { c1: '#334155', c2: '#0f172a', density: 6, opacity: 50 }], ['grain', { amount: 20 }]]),
      PR('Humo violeta', 'Escenario', '#06020c', [['smoke', { c1: '#7e22ce', c2: '#4338ca', c3: '#c026d3', density: 40, size: 55, rise: 25, opacity: 85 }], ['spot', { c1: '#c084fc', c2: '#e9d5ff', count: 3, width: 30, swing: 30, opacity: 55, blend: 'add' }], ['vignette', { amount: 70 }]]),
      PR('Barras de LED', 'Escenario', '#000000', [['sweep', { c1: '#ffffff', c2: '#93c5fd', count: 10, thick: 12, soft: 60, react: true, opacity: 70 }], ['haze', { c1: '#1e293b', c2: '#020617', opacity: 60 }], ['vignette', { amount: 75 }]], { bpm: 96 }),
      PR('Minimal negro', 'Minimal', '#050505', [['mesh', { c1: '#050505', c2: '#1f1f1f', c3: '#0a0a0a', flow: 25, soft: 85, blend: 'normal' }], ['grain', { amount: 22 }], ['vignette', { amount: 55 }]]),
      PR('Minimal arena', 'Minimal', '#1d140b', [['mesh', { c1: '#291C0E', c2: '#6E473B', c3: '#A78D78', flow: 30, soft: 85, blend: 'normal' }], ['grain', { amount: 20 }], ['vignette', { amount: 45 }]]),
      PR('Minimal bosque', 'Minimal', '#051F20', [['mesh', { c1: '#051F20', c2: '#235347', c3: '#8EB69B', flow: 30, soft: 80, blend: 'normal' }], ['grain', { amount: 18 }], ['vignette', { amount: 50 }]]),
      PR('Minimal océano', 'Minimal', '#021024', [['mesh', { c1: '#021024', c2: '#052659', c3: '#7DA0CA', flow: 30, soft: 80, blend: 'normal' }], ['grain', { amount: 18 }], ['vignette', { amount: 50 }]]),
      PR('Minimal atardecer', 'Minimal', '#1a1f2e', [['mesh', { c1: '#242F49', c2: '#B51A2B', c3: '#FFA586', flow: 30, soft: 80, blend: 'normal' }], ['grain', { amount: 18 }], ['vignette', { amount: 50 }]]),
      PR('Pastel', 'Minimal', '#f3e8ff', [['mesh', { c1: '#fbcfe8', c2: '#c7d2fe', c3: '#bae6fd', flow: 35, soft: 80, blend: 'normal' }], ['grain', { amount: 12 }]]),
      PR('Cruz al amanecer', 'Cruz', '#0a0503', [['gradient', { c1: '#0a0503', c2: '#7c2d12', c3: '#f59e0b', angle: 90, drift: 15, blend: 'normal' }], ['rays', { c1: '#fde68a', c2: '#f59e0b', count: 30, width: 30, spin: 4, y: 45, opacity: 35 }], ['cross', { c1: '#1a0a02', c2: '#fbbf24', size: 55, thick: 7, glow: 60, y: 52, blend: 'normal' }], ['grain', { amount: 15 }]]),
      PR('Cruz de luz', 'Cruz', '#020308', [['haze', { c1: '#1e3a8a', c2: '#0f172a', opacity: 55 }], ['cross', { c1: '#ffffff', c2: '#60a5fa', size: 60, thick: 5, glow: 90, pulse: 30 }], ['particles', { c1: '#bfdbfe', c2: '#ffffff', count: 80, size: 8, dir: 0, opacity: 55 }], ['vignette', { amount: 70 }]]),
      PR('Cruz dorada', 'Cruz', '#050302', [['glow', { c1: '#b45309', c2: '#1c0a00', size: 70, opacity: 70 }], ['cross', { c1: '#fde68a', c2: '#f59e0b', size: 50, thick: 6, glow: 85, pulse: 20 }], ['particles', { c1: '#fcd34d', c2: '#ffffff', count: 120, size: 7, dir: 3, opacity: 60 }], ['vignette', { amount: 70 }]]),
      PR('Destellos cálidos', 'Cálido', '#0b0503', [['leak', { c1: '#f97316', c2: '#facc15', c3: '#ef4444', count: 3, size: 100, drift: 45, blend: 'screen', opacity: 75 }], ['particles', { c1: '#fde68a', c2: '#ffffff', count: 50, size: 70, soft: 90, dir: 2, opacity: 35 }], ['grain', { amount: 20 }], ['vignette', { amount: 55 }]]),
      PR('Sol de la mañana', 'Cálido', '#140a03', [['gradient', { c1: '#1c0d04', c2: '#9a3412', c3: '#fdba74', angle: 75, drift: 20, blend: 'normal' }], ['flare', { c1: '#fed7aa', c2: '#fb923c', c3: '#ffffff', size: 45, rings: 6, x: 25, y: 25, opacity: 85 }], ['grain', { amount: 15 }]]),
      PR('Luz de velas', 'Cálido', '#050201', [['particles', { c1: '#f59e0b', c2: '#fb923c', c3: '#fde68a', count: 35, size: 100, soft: 95, dir: 3, opacity: 70 }], ['glow', { c1: '#9a3412', c2: '#050201', size: 90, y: 90, opacity: 60 }], ['vignette', { amount: 75 }]]),
      PR('Cielo celeste', 'Cielo', '#0c4a6e', [['mesh', { c1: '#0369a1', c2: '#7dd3fc', c3: '#e0f2fe', flow: 25, soft: 85, blend: 'normal' }], ['haze', { c1: '#ffffff', c2: '#e0f2fe', density: 7, size: 70, opacity: 35 }], ['flare', { c1: '#ffffff', c2: '#bae6fd', size: 35, rings: 4, x: 80, y: 15, opacity: 70 }]]),
      PR('Nubes de noche', 'Cielo', '#020617', [['smoke', { c1: '#1e293b', c2: '#334155', c3: '#0f172a', density: 45, size: 70, rise: 8, opacity: 80 }], ['stars', { c1: '#ffffff', c2: '#bfdbfe', count: 300, depth: 0, twinkle: 70, opacity: 70 }], ['glow', { c1: '#e2e8f0', c2: '#020617', size: 25, x: 75, y: 20, opacity: 60 }]]),
      PR('Gloria', 'Palabras', '#030303', [['mesh', { c1: '#030303', c2: '#1f2937', c3: '#030303', flow: 20, blend: 'normal' }], ['words', { c1: '#ffffff', c2: '#e5e7eb', text: 'GLORIA', size: 30, rows: 2, scroll: 12, opacity: 7 }], ['grain', { amount: 20 }], ['vignette', { amount: 60 }]]),
      PR('Digno', 'Palabras', '#04060f', [['spot', { c1: '#60a5fa', c2: '#93c5fd', count: 4, width: 25, swing: 25, opacity: 50, blend: 'add' }], ['words', { c1: '#ffffff', c2: '#bfdbfe', text: 'DIGNO ES EL CORDERO', size: 16, rows: 4, scroll: 18, opacity: 8 }], ['vignette', { amount: 70 }]]),
    ];
    const CATS = ['Todas', ...[...new Set(PRESETS.map(p => p.cat))]];

    // --- dibujo de un cuadro ---
    function frame(c, spec, time, W, H) {
      c.save(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = spec.bg || '#000'; c.fillRect(0, 0, W, H);
      const ctx = { time: time, bpm: spec.bpm || 72 };
      for (const L of spec.layers || []) {
        const T = TYPES[L.type]; if (!T || !L.on || !(L.opacity > 0)) continue;
        c.save(); c.globalCompositeOperation = BLENDS[L.blend] || 'source-over'; c.globalAlpha = Math.min(1, L.opacity / 100);
        const sc = (L.scale ?? 100) / 100, rot = (L.rotate || 0) * Math.PI / 180;
        if (sc !== 1 || rot) { c.translate(W / 2, H / 2); c.rotate(rot); c.scale(sc, sc); c.translate(-W / 2, -H / 2); }
        if (!T.place && (L.x !== 50 || L.y !== 50)) c.translate((L.x - 50) / 100 * W, (L.y - 50) / 100 * H);
        const lt = time * ((L.speed ?? 100) / 100);
        try { T.draw(c, L, lt, W, H, ctx); } catch (e) { }
        c.restore();
      }
      c.restore();
    }
    // Reproduce un fondo en un <canvas>. Devuelve { set(spec), stop() }.
    // Resolución: como máximo 1280×720 (o la que se pida); con thumb dibuja un solo cuadro.
    function play(canvas, spec, opts = {}) {
      const W = opts.w || (opts.thumb ? 384 : 1280), H = opts.h || Math.round(W * 9 / 16);
      canvas.width = W; canvas.height = H; const c = canvas.getContext('2d');
      let cur = spec, raf = 0, stopped = false, last = 0; const t0 = performance.now() - (opts.offset || 0) * 1000;
      const fps = opts.fps || 30;
      const tick = now => {
        if (stopped) return; raf = requestAnimationFrame(tick);
        if (now - last < 1000 / fps - 2) return; last = now;
        if (opts.paused && opts.paused()) return;
        frame(c, cur, ((now - t0) / 1000) * (cur.speed ?? 1), W, H);
      };
      if (opts.thumb) frame(c, cur, opts.at ?? 6, W, H); else raf = requestAnimationFrame(tick);
      return { set(s) { cur = s; if (opts.thumb) frame(c, cur, opts.at ?? 6, W, H); }, stop() { stopped = true; cancelAnimationFrame(raf); }, canvas };
    }
    function thumb(spec, w = 320, at = 6) { const cv = document.createElement('canvas'); play(cv, spec, { thumb: true, w, at }); return cv.toDataURL('image/jpeg', .82); }
    const hash = spec => { const s = JSON.stringify(spec || {}); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
    return { TYPES, COMMON, BLEND_NAMES, PRESETS, CATS, layer, frame, play, thumb, hash, mix };
  })();

  g.CP = { BD, parseSong, rowsHTML, isChord, isChordLine, transposeText, esc, renderMain, renderStage, renderLower, fitText, fmtCountdown, fmtTime, fullTheme, DEFAULT_THEME, STAGE_DEFAULT, LOWER_DEFAULT, ensureFonts, hexA, setMedia, applyFit, chordName };
})(window);
