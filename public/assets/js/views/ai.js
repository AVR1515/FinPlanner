import { get, post, esc, icon, toast, money, loading } from '../core.js';

/** Minimal, safe Markdown → HTML (escape first, then format). */
export function md(t) {
  const lines = esc(t).split('\n'); let h = '', ul = false;
  for (const l of lines) { const b = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>'); const m = b.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (m) { if (!ul) { h += '<ul>'; ul = true; } h += `<li>${m[1]}</li>`; } else { if (ul) { h += '</ul>'; ul = false; } h += /^#{1,4}\s/.test(b) ? `<h3>${b.replace(/^#+\s/, '')}</h3>` : b.trim() ? `<p>${b}</p>` : ''; } }
  return h + (ul ? '</ul>' : '');
}
export async function render(el, { query } = {}) {
  const a = await get('/ai/settings');
  if (!a.enabled) { el.innerHTML = `<div class="page-head"><div><h1>Asistente IA</h1><p>Un analista financiero que conoce tus números.</p></div></div><div class="card pad" style="max-width:680px"><div class="ico-badge">${icon('sparkles')}</div><h2 style="margin:12px 0 4px">La IA está desactivada</h2><p class="sub">Para usarla, agrega tu propia clave API de Claude, ChatGPT, Google Gemini u otro proveedor compatible. Podrás hacer preguntas sobre tus finanzas, obtener resúmenes y recomendaciones, categorizar transacciones automáticamente y recibir ayuda en la conciliación.</p><a class="btn primary" style="margin-top:14px" href="#/settings/ai">Configurar IA</a></div>`; return; }
  const hist = []; 
  el.innerHTML = `<div class="page-head"><div><h1>Asistente IA</h1><p>Pregunta lo que quieras sobre tus finanzas. Usa ${esc(a.providers[a.provider].name)}.</p></div><a class="btn" href="#/settings/ai">${icon('settings', 'sm')} Configurar</a></div>
    <div class="grid" style="grid-template-columns:minmax(0,1fr) 340px;align-items:start" id="aig"><div class="card" style="display:flex;flex-direction:column;min-height:520px"><div id="msgs" style="flex:1;padding:20px;overflow-y:auto;max-height:62vh"><div class="alert info" style="display:block">Hola 👋 Conozco tus cuentas, plan de gastos, metas y facturas. Pregúntame por ejemplo: <i>“¿En qué gasté más este mes?”</i> o <i>“¿Puedo permitirme un viaje de $2,000?”</i></div></div>
      <form id="cf" style="display:flex;gap:8px;padding:14px;border-top:1px solid var(--border)"><input class="input" id="ci" placeholder="Escribe tu pregunta…" autocomplete="off" style="flex:1"><button class="btn primary" type="submit">${icon('send', 'sm')} Enviar</button></form></div>
    <div class="card pad"><h2>Acciones rápidas</h2><div style="display:grid;gap:8px;margin-top:12px">
      <button class="btn" data-t="summary">${icon('file-text', 'sm')} Resumen del mes</button><button class="btn" data-t="advice">${icon('lightbulb', 'sm')} Recomendaciones</button><button class="btn" data-t="forecast">${icon('trending-up', 'sm')} Proyección de cierre de mes</button><button class="btn" data-t="subscriptions">${icon('repeat', 'sm')} Detectar suscripciones</button><button class="btn" id="cat">${icon('tag', 'sm')} Categorizar con IA</button></div>
      <div id="catres" style="margin-top:14px"></div></div></div>`;
  const msgs = el.querySelector('#msgs');
  const add = (role, html) => { const d = document.createElement('div'); d.style.cssText = `margin:12px 0;display:flex;${role === 'user' ? 'justify-content:flex-end' : ''}`; d.innerHTML = `<div style="max-width:86%;padding:10px 14px;border-radius:14px;${role === 'user' ? 'background:var(--accent);color:#fff' : 'background:var(--surface-2)'}" class="ai-msg">${html}</div>`; msgs.append(d); msgs.scrollTop = msgs.scrollHeight; return d; };
  const run = async (promise) => { const w = add('assistant', '<span class="muted">Pensando…</span>'); try { const r = await promise; w.querySelector('.ai-msg').innerHTML = md(r.reply); } catch (e) { w.querySelector('.ai-msg').innerHTML = `<span class="neg">${esc(e.message)}</span>`; } msgs.scrollTop = msgs.scrollHeight; return w; };
  el.querySelector('#cf').onsubmit = async (e) => { e.preventDefault(); const i = el.querySelector('#ci'); const t = i.value.trim(); if (!t) return; i.value = ''; add('user', esc(t)); hist.push({ role: 'user', content: t }); const w = await run(post('/ai/chat', { messages: hist })); hist.push({ role: 'assistant', content: w.querySelector('.ai-msg').textContent }); };
  const names = { summary: 'Resumen del mes', advice: 'Recomendaciones', forecast: 'Proyección de cierre de mes', subscriptions: 'Detectar suscripciones' };
  el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { add('user', names[b.dataset.t]); run(post('/ai/task/' + b.dataset.t)); }));
  el.querySelector('#cat').onclick = async (e) => {
    const box = el.querySelector('#catres'); e.target.disabled = true; box.innerHTML = '<span class="muted">Analizando transacciones sin categoría…</span>';
    try { const r = await post('/ai/categorize'); if (!r.items.length) { box.innerHTML = '<div class="sub">No hay sugerencias (o no hay transacciones sin categoría).</div>'; }
      else { box.innerHTML = `<div class="muted" style="margin-bottom:6px">${r.items.length} sugerencias — desmarca las que no quieras</div>${r.items.map((i) => `<label class="list-item" style="cursor:pointer"><input type="checkbox" checked data-id="${i.id}" data-c="${i.category_id}"><span class="grow ellipsis">${esc(i.payee || '—')}<div class="cell-sub">${money(i.amount)} → <b>${esc(i.category)}</b></div></span></label>`).join('')}<button class="btn primary" id="apply" style="margin-top:10px;width:100%">Aplicar seleccionadas</button>`;
        box.querySelector('#apply').onclick = async () => { const items = [...box.querySelectorAll('input:checked')].map((x) => ({ id: +x.dataset.id, category_id: +x.dataset.c })); const r2 = await post('/ai/categorize/apply', { items }); toast(`${r2.applied} transacciones categorizadas`); box.innerHTML = ''; }; } }
    catch (err) { box.innerHTML = `<span class="neg">${esc(err.message)}</span>`; } e.target.disabled = false;
  };
  if (query?.q) { el.querySelector('#ci').value = query.q; el.querySelector('#cf').requestSubmit(); history.replaceState(null, '', '#/ai'); }
  if (innerWidth < 900) el.querySelector('#aig').style.gridTemplateColumns = '1fr';
}
