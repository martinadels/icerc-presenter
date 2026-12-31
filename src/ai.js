// Asistente IA: habla con Claude (Anthropic) o Gemini (Google) usando la clave que carga cada iglesia.
// Los mensajes viajan en un formato neutro y acá se traducen al de cada proveedor.
//   { role:'user', text } · { role:'assistant', text, calls:[{id,name,input}] } · { role:'tool', results:[{id,name,output}] }

function toAnthropic(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.text });
    else if (m.role === 'assistant') {
      const c = [];
      if (m.text) c.push({ type: 'text', text: m.text });
      for (const k of m.calls || []) c.push({ type: 'tool_use', id: k.id, name: k.name, input: k.input || {} });
      out.push({ role: 'assistant', content: c.length ? c : [{ type: 'text', text: '…' }] });
    } else if (m.role === 'tool') out.push({ role: 'user', content: m.results.map(r => ({ type: 'tool_result', tool_use_id: r.id, content: JSON.stringify(r.output) })) });
  }
  return out;
}
function toGemini(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', parts: [{ text: m.text }] });
    else if (m.role === 'assistant') {
      const parts = [];
      if (m.text) parts.push({ text: m.text });
      for (const k of m.calls || []) parts.push({ functionCall: { name: k.name, args: k.input || {} }, ...(k.sig ? { thoughtSignature: k.sig } : {}) });
      out.push({ role: 'model', parts: parts.length ? parts : [{ text: '…' }] });
    } else if (m.role === 'tool') out.push({ role: 'user', parts: m.results.map(r => ({ functionResponse: { name: r.name, response: { result: r.output } } })) });
  }
  return out;
}

async function chat(net, { provider, key, model, system, messages, tools }) {
  if (!key) throw new Error('Falta la clave de la IA (Configuración → Asistente IA)');
  if (provider === 'gemini') {
    const m = model || 'gemini-flash-latest';
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: toGemini(messages),
    };
    if (tools && tools.length) body.tools = [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: t.input_schema })) }];
    const r = await net.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || ('Gemini respondió ' + r.status));
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    let n = 0;
    return {
      text: parts.filter(p => p.text && !p.thought).map(p => p.text).join('\n').trim(),
      calls: parts.filter(p => p.functionCall).map(p => ({ id: 'g' + (++n) + Date.now(), name: p.functionCall.name, input: p.functionCall.args || {}, sig: p.thoughtSignature })),
    };
  }
  const body = { model: model || 'claude-sonnet-5-5', max_tokens: 2048, system, messages: toAnthropic(messages) };
  if (tools && tools.length) body.tools = tools;
  const r = await net.fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('Claude respondió ' + r.status));
  const c = j.content || [];
  return {
    text: c.filter(b => b.type === 'text').map(b => b.text).join('\n').trim(),
    calls: c.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, name: b.name, input: b.input || {} })),
  };
}

async function models(net, { provider, key }) {
  if (!key) return [];
  try {
    if (provider === 'gemini') {
      const r = await net.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
      const j = await r.json();
      return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/image|tts|audio|live|embed/.test(m.name)).map(m => m.name.replace(/^models\//, ''));
    }
    const r = await net.fetch('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } });
    const j = await r.json();
    return (j.data || []).map(m => m.id);
  } catch { return []; }
}

module.exports = { chat, models, toAnthropic, toGemini };
