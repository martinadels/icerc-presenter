// ---------- Asistente IA (panel lateral) ----------
// Se le pide en castellano ("armá el culto del domingo con…") y la IA usa herramientas que hacen lo mismo que los botones.
/* global db, S, save, getSet, findSong, findAnn, uid, esc, toast, goLive, addToSet, renderSetlist, renderSetSelect, renderTab,
   primaryBible, parseRef, bnav, bibleItem, itemTitle, exitPresentation, live, push, curSet, openSettings, $ */
(function () {
  const AI = { msgs: [], busy: false };
  const API = { chat: req => window.api.aiChat(req) }; // se puede reemplazar en las pruebas
  const conf = () => ({ provider: 'gemini', key: '', model: '', ...(S().ai || {}) });

  // ---- herramientas que puede usar la IA ----
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function findSongs(q, n = 8) {
    const k = norm(q); if (!k) return [];
    const words = k.split(' ');
    return db.songs.map(s => {
      const t = norm(s.title), tx = norm(s.text).slice(0, 4000);
      let sc = t === k ? 100 : t.startsWith(k) ? 60 : t.includes(k) ? 40 : 0;
      sc += words.filter(w => w.length > 2 && t.includes(w)).length * 8 + words.filter(w => w.length > 3 && tx.includes(w)).length * 2;
      return { s, sc };
    }).filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, n).map(x => ({ id: x.s.id, title: x.s.title, author: x.s.author || '', tono: x.s.key || '' }));
  }
  async function bibleRef(ref) {
    const b = await primaryBible(); if (!b) throw new Error('No hay ninguna Biblia cargada');
    const r = parseRef(ref, b); if (!r) throw new Error('No entendí la cita: ' + ref);
    const book = b.books[r.book]; const ch = Math.min(r.chapter, book.chapters.length - 1);
    const m = String(ref).match(/[:.,]\s*\d+\s*[-–]\s*(\d+)/);
    const item = { type: 'bible', bookNum: book.num || r.book + 1, book: r.book, bookName: book.name, chapter: ch };
    if (r.verse != null) { item.from = r.verse; item.to = m ? Math.max(r.verse, +m[1] - 1) : r.verse; }
    const verses = book.chapters[ch] || [];
    const text = verses.slice(item.from ?? 0, (item.to ?? Math.min(2, verses.length - 1)) + 1).join(' ');
    return { item, text };
  }
  const setOrNew = () => { let set = getSet(); if (!set) { set = { id: uid(), name: 'Culto ' + new Date().toLocaleDateString('es-AR'), items: [] }; db.setlists.push(set); curSet = set.id; } return set; };
  const pushItem = it => { const set = setOrNew(); set.items.push(it); save('setlists'); renderSetSelect(); renderSetlist(); };

  const TOOLS = [
    { name: 'buscar_canciones', description: 'Busca canciones en la biblioteca por título, parte de la letra o tema. Devuelve id, título, autor y tono.', input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
      run: ({ texto }) => { const r = findSongs(texto); return r.length ? r : 'No hay canciones que coincidan con “' + texto + '” en la biblioteca.'; } },
    { name: 'ver_culto', description: 'Muestra el culto (orden del servicio) seleccionado con sus elementos en orden.', input_schema: { type: 'object', properties: {} },
      run: () => { const s = getSet(); return s ? { nombre: s.name, elementos: s.items.map((it, i) => ({ n: i + 1, tipo: it.type, titulo: itemTitle(it) })) } : 'No hay ningún culto seleccionado.'; } },
    { name: 'nuevo_culto', description: 'Crea un culto nuevo vacío y lo deja seleccionado.', input_schema: { type: 'object', properties: { nombre: { type: 'string' } }, required: ['nombre'] },
      run: ({ nombre }) => { const s = { id: uid(), name: nombre, items: [] }; db.setlists.push(s); curSet = s.id; save('setlists'); renderSetSelect(); renderSetlist(); return 'Culto creado: ' + nombre; } },
    { name: 'agregar_seccion', description: 'Agrega un título de sección al culto (por ejemplo Pre-culto, Alabanza, Palabra, Ofrenda, Cierre).', input_schema: { type: 'object', properties: { titulo: { type: 'string' } }, required: ['titulo'] },
      run: ({ titulo }) => { pushItem({ type: 'section', title: titulo }); return 'Sección agregada: ' + titulo; } },
    { name: 'agregar_cancion', description: 'Agrega al culto una canción de la biblioteca (usá antes buscar_canciones para tener el id).', input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      run: ({ id }) => { const s = findSong(id); if (!s) return 'No existe una canción con ese id.'; pushItem({ type: 'song', id }); return 'Agregada: ' + s.title; } },
    { name: 'agregar_versiculo', description: 'Agrega un pasaje bíblico al culto. Cita en castellano, por ejemplo "Juan 3:16", "Salmos 23", "Romanos 8:28-30".', input_schema: { type: 'object', properties: { cita: { type: 'string' } }, required: ['cita'] },
      run: async ({ cita }) => { const { item, text } = await bibleRef(cita); pushItem(item); return { agregado: itemTitle(item), texto: text.slice(0, 300) }; } },
    { name: 'agregar_texto', description: 'Agrega al culto una diapositiva de texto (bienvenida, puntos del sermón, etc.). Separá diapositivas con una línea vacía.', input_schema: { type: 'object', properties: { titulo: { type: 'string' }, texto: { type: 'string' } }, required: ['titulo', 'texto'] },
      run: ({ titulo, texto }) => { pushItem({ type: 'text', title: titulo, text: texto }); return 'Texto agregado: ' + titulo; } },
    { name: 'agregar_contador', description: 'Agrega una cuenta regresiva al culto.', input_schema: { type: 'object', properties: { minutos: { type: 'number' }, titulo: { type: 'string' } }, required: ['minutos'] },
      run: ({ minutos, titulo }) => { pushItem({ type: 'countdown', minutes: +minutos || 5, title: titulo || 'Comenzamos en' }); return 'Contador de ' + minutos + ' min agregado'; } },
    { name: 'crear_cancion', description: 'Crea una canción nueva en la biblioteca con la letra que el usuario te pasó (nunca inventes ni copies letras protegidas que no te dieron). Marcá las partes con [Verso 1], [Coro], [Puente], etc., y separá diapositivas con una línea vacía.', input_schema: { type: 'object', properties: { titulo: { type: 'string' }, autor: { type: 'string' }, letra: { type: 'string' } }, required: ['titulo', 'letra'] },
      run: ({ titulo, autor, letra }) => { const s = { id: uid(), title: titulo, author: autor || '', text: letra }; db.songs.push(s); save('songs'); renderTab(); return { creada: titulo, id: s.id }; } },
    { name: 'crear_anuncio', description: 'Crea un anuncio de texto (título y detalle) en la sección Anuncios.', input_schema: { type: 'object', properties: { titulo: { type: 'string' }, texto: { type: 'string' }, agregar_al_culto: { type: 'boolean' } }, required: ['titulo'] },
      run: ({ titulo, texto, agregar_al_culto }) => { const a = { id: uid(), title: titulo, body: texto || '' }; db.announcements.push(a); save('announcements'); renderTab(); if (agregar_al_culto) pushItem({ type: 'announcement', id: a.id }); return 'Anuncio creado: ' + titulo; } },
    { name: 'mostrar_versiculo', description: 'Manda AL AIRE un pasaje bíblico ahora mismo. Solo si el usuario pide mostrarlo/proyectarlo ya.', input_schema: { type: 'object', properties: { cita: { type: 'string' } }, required: ['cita'] },
      run: async ({ cita }) => { const { item } = await bibleRef(cita); await goLive(item, 0, -1); return 'Al aire: ' + itemTitle(item); } },
    { name: 'mostrar_cancion', description: 'Manda AL AIRE una canción de la biblioteca ahora mismo (primera diapositiva o la indicada).', input_schema: { type: 'object', properties: { id: { type: 'string' }, diapositiva: { type: 'number' } }, required: ['id'] },
      run: async ({ id, diapositiva }) => { if (!findSong(id)) return 'No existe esa canción.'; await goLive({ type: 'song', id }, Math.max(0, (+diapositiva || 1) - 1), -1); return 'Al aire: ' + findSong(id).title; } },
    { name: 'mensaje_retorno', description: 'Muestra un mensaje en la pantalla de retorno (la que ven los músicos y el predicador). Texto vacío lo saca.', input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
      run: ({ texto }) => { const el = document.getElementById('stageMsg'); if (el) el.value = texto || ''; live.stageMsg = texto || ''; document.getElementById('btnMsgShow')?.classList.toggle('on', !!texto); push(); return texto ? 'Mensaje en el retorno' : 'Mensaje quitado'; } },
    { name: 'limpiar_todo', description: 'Saca todo lo que está al aire y deja el fondo del tema.', input_schema: { type: 'object', properties: {} },
      run: () => { document.getElementById('clrAll')?.click(); return 'Listo, se limpió la pantalla'; } },
  ];

  const SYSTEM = () => `Sos el asistente de ICERC Presenter, el programa de proyección de una iglesia evangélica en Argentina. Respondé en castellano rioplatense (voseo), breve y claro.
Usá las herramientas para hacer lo que te piden: armar el culto, buscar y agregar canciones, pasajes bíblicos (versión de la iglesia: la Biblia cargada en el programa), textos, contadores, anuncios y mensajes al retorno.
Reglas: antes de agregar una canción buscala con buscar_canciones; si no está en la biblioteca decilo y ofrecé crearla si te pasan la letra. No inventes ni escribas letras de canciones con derechos ni versículos de memoria: los versículos salen siempre de la herramienta. Solo mandá algo al aire si lo piden explícitamente.
Hoy es ${new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. Culto seleccionado: ${getSet()?.name || 'ninguno'}. Canciones en la biblioteca: ${db.songs.length}.`;

  // ---- panel ----
  function ensurePanel() {
    let p = document.getElementById('aiPanel'); if (p) return p;
    p = document.createElement('div'); p.id = 'aiPanel'; p.className = 'hidden';
    p.innerHTML = `<div class="ai-head"><b>✨ Asistente</b><span class="ai-prov" id="aiProv"></span><span class="grow"></span><button id="aiNew" title="Empezar de nuevo">↺</button><button id="aiCfg" title="Configurar la IA">⚙</button><button id="aiX" title="Cerrar (Esc)">✕</button></div>
      <div class="ai-log" id="aiLog"></div>
      <div class="ai-sug" id="aiSug"></div>
      <form class="ai-in" id="aiForm"><textarea id="aiQ" rows="2" placeholder="Pedile algo… ej.: armá el culto del domingo con Grande es tu fidelidad y Juan 3:16"></textarea><button class="primary" id="aiGo" title="Enviar (Enter)">↑</button></form>`;
    document.body.appendChild(p);
    const sug = ['Armá el culto de este domingo: pre-culto con contador de 5 min, 3 canciones de alabanza y Salmos 23', 'Agregá Juan 3:16-17 al culto', 'Mostrá Romanos 8:28 ahora', '¿Qué hay en el culto?', 'Poné en el retorno: “Último coro”'];
    $('#aiSug').innerHTML = sug.map(t => `<button type="button">${esc(t)}</button>`).join('');
    $('#aiSug').querySelectorAll('button').forEach(b => b.onclick = () => { $('#aiQ').value = b.textContent; send(); });
    $('#aiX').onclick = () => toggleAssistant(false);
    $('#aiNew').onclick = () => { AI.msgs = []; draw(); };
    $('#aiCfg').onclick = () => openSettings('ai');
    $('#aiForm').onsubmit = e => { e.preventDefault(); send(); };
    $('#aiQ').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } if (e.key === 'Escape') toggleAssistant(false); e.stopPropagation(); });
    return p;
  }
  function draw() {
    const log = $('#aiLog'); if (!log) return;
    const c = conf();
    $('#aiProv').textContent = c.key ? (c.provider === 'gemini' ? 'Gemini' : 'Claude') : '';
    if (!c.key) { log.innerHTML = `<div class="ai-empty"><b>Conectá una IA para usar el asistente</b><p>Puede ser <b>Gemini</b> de Google (tiene uso gratis con límites) o <b>Claude</b> de Anthropic (pago por uso).</p><button class="primary" id="aiSet">Configurar</button></div>`; $('#aiSet').onclick = () => openSettings('ai'); $('#aiSug').style.display = 'none'; return; }
    $('#aiSug').style.display = AI.msgs.length ? 'none' : '';
    log.innerHTML = AI.msgs.length ? '' : `<div class="ai-empty"><b>¿Qué preparamos?</b><p>Pedí en tus palabras: armar el culto, buscar canciones, agregar o mostrar versículos, crear anuncios o mandar un mensaje al retorno.</p></div>`;
    for (const m of AI.msgs) {
      if (m.role === 'user') log.insertAdjacentHTML('beforeend', `<div class="ai-msg me">${esc(m.text)}</div>`);
      else if (m.role === 'assistant') { if (m.text) log.insertAdjacentHTML('beforeend', `<div class="ai-msg">${esc(m.text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</div>`); for (const k of m.calls || []) log.insertAdjacentHTML('beforeend', `<div class="ai-act">${esc(k.label || k.name.replace(/_/g, ' '))}</div>`); }
      else if (m.role === 'error') log.insertAdjacentHTML('beforeend', `<div class="ai-msg err">${esc(m.text)}</div>`);
    }
    if (AI.busy) log.insertAdjacentHTML('beforeend', '<div class="ai-typing"><i></i><i></i><i></i></div>');
    log.scrollTop = log.scrollHeight;
  }
  const label = (k, out) => typeof out === 'string' ? out : (out && (out.agregado || out.creada) ? (out.agregado ? 'Agregado: ' + out.agregado : 'Canción creada: ' + out.creada) : k.name.replace(/_/g, ' '));
  async function send() {
    const q = $('#aiQ').value.trim(); if (!q || AI.busy) return;
    const c = conf(); if (!c.key) return draw();
    $('#aiQ').value = '';
    AI.msgs.push({ role: 'user', text: q }); AI.busy = true; draw();
    try {
      for (let step = 0; step < 12; step++) {
        const wire = AI.msgs.filter(m => m.role !== 'error').map(m => m.role === 'assistant' ? { role: 'assistant', text: m.text, calls: (m.calls || []).map(({ id, name, input, sig }) => ({ id, name, input, sig })) } : m);
        const r = await API.chat({ provider: c.provider, key: c.key, model: c.model, system: SYSTEM(), messages: wire, tools: TOOLS.map(({ run, ...t }) => t) });
        if (!r.ok) throw new Error(r.error);
        const msg = { role: 'assistant', text: r.text, calls: r.calls || [] };
        AI.msgs.push(msg);
        if (!msg.calls.length) break;
        const results = [];
        for (const k of msg.calls) {
          const t = TOOLS.find(x => x.name === k.name);
          let out; try { out = t ? await t.run(k.input || {}) : 'Herramienta desconocida'; } catch (e) { out = 'Error: ' + e.message; }
          k.label = label(k, out); results.push({ id: k.id, name: k.name, output: out });
          draw();
        }
        AI.msgs.push({ role: 'tool', results });
      }
    } catch (e) { AI.msgs.push({ role: 'error', text: 'No se pudo: ' + e.message }); }
    AI.busy = false; draw();
  }
  function toggleAssistant(on) {
    const p = ensurePanel(); const show = on ?? p.classList.contains('hidden');
    p.classList.toggle('hidden', !show); document.getElementById('btnAI')?.classList.toggle('on', show);
    if (show) { draw(); setTimeout(() => $('#aiQ')?.focus(), 50); }
  }
  window.ICERC_AI = { api: API, toggle: toggleAssistant, tools: TOOLS, send, msgs: AI.msgs, state: AI, findSongs, bibleRef };
  document.getElementById('btnAI')?.addEventListener('click', () => toggleAssistant());
})();
