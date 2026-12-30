import { get, post, put, del, state, esc, icon, money, fmtDate, monthLabel, empty, today, modal, toast, confirmBox, formData } from '../core.js';
import { donutBlock, PALETTE } from '../charts.js';

const COLORS = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#f97316'];
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const last = (m) => iso(new Date(+m.slice(0, 4), +m.slice(5, 7), 0));
const cfgOf = (w) => { try { return JSON.parse(w.config || '{}'); } catch { return {}; } };
const payload = (c, o = {}) => ({ flow: 'expense', group: 'month', category_ids: c.category_ids || [], text: c.text || '', tags: String(c.tags || '').split(',').map((x) => x.trim()).filter(Boolean), ...o });
const cats = () => state.categories.filter((c) => !c.parent_id);

export async function render(el, { sub }) {
  const id = sub[0] && sub[0] !== 'stocks' ? +sub[0] : null;
  const list = await get('/spend-watch');
  const tabs = `<div class="tabs" style="margin-bottom:14px"><a class="btn" href="#/watchlist">Seguimiento de gastos</a><a class="btn ghost" href="#/watchlist/stocks">Valores</a></div>`;
  if (id) { const w = list.find((x) => x.id === id); if (w) return detail(el, w); }
  const y = new Date().getFullYear(), m = today().slice(0, 7), dim = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate(), dom = new Date().getDate();
  const stats = await Promise.all(list.map((w) => post('/reports/run', payload(cfgOf(w), { from: iso(new Date(y, new Date().getMonth() - 11, 1)), to: today() })).then((r) => {
    const act = r.timeline.filter((t) => t.expense > 0); const tot12 = r.timeline.reduce((s, t) => s + t.expense, 0); const ytd = r.timeline.filter((t) => t.period.startsWith(String(y))).reduce((s, t) => s + t.expense, 0); const cur = r.timeline.find((t) => t.period === m)?.expense || 0;
    return { months: act.length, avg: act.length ? Math.round(tot12 / act.length) : 0, ytd, cur, proj: cur ? Math.round((cur / dom) * dim) : 0 };
  })));
  const sort = localStorage.fp_wsort || 'alpha'; const order = list.map((w, i) => ({ w, s: stats[i] })).sort((a, b) => (sort === 'spent' ? b.s.cur - a.s.cur : a.w.name.localeCompare(b.w.name)));
  const card = ({ w, s }) => `<a class="card pad" href="#/watchlist/${w.id}" style="display:block;text-decoration:none;color:inherit"><div style="display:flex;align-items:center;gap:10px;margin-bottom:14px"><span style="width:34px;height:34px;border-radius:9px;background:${w.color || COLORS[0]}33;color:${w.color || COLORS[0]};display:grid;place-items:center;font-weight:700">${esc(w.name[0].toUpperCase())}</span><h2 style="font-size:19px">${esc(w.name)}</h2></div>
    <div class="grid g2" style="margin-bottom:12px"><div><div class="muted">${s.months} ${s.months === 1 ? 'mes' : 'meses'}</div><b class="num" style="font-size:19px">${money(s.avg)}</b><div class="cell-sub">Promedio mensual</div></div><div><div class="muted">Año a la fecha</div><b class="num" style="font-size:19px">${money(s.ytd)}</b><div class="cell-sub">Total ${y}</div></div></div>
    <div style="background:var(--surface-2);border-radius:10px;padding:10px;display:grid;grid-template-columns:1fr 1fr;gap:8px"><div><div class="muted">Este mes</div><b class="num">${money(s.cur)}</b><div class="cell-sub">Gastado hasta hoy</div></div><div><div class="muted">&nbsp;</div><b class="num">${money(s.proj)}</b><div class="cell-sub">Proyectado</div></div></div></a>`;
  el.innerHTML = `${tabs}<div class="page-head"><div><h1>Seguimiento de gastos</h1><p>Vigila lo que gastas en categorías, beneficiarios o etiquetas específicos.</p></div><div class="actions"><select class="input" id="sort" style="width:auto"><option value="alpha" ${sort === 'alpha' ? 'selected' : ''}>Alfabético</option><option value="spent" ${sort === 'spent' ? 'selected' : ''}>Más gastado este mes</option></select><button class="btn primary" id="new">${icon('plus', 'sm')} Seguimiento</button></div></div>
    <div class="grid g3" style="align-items:start">${order.map(card).join('')}<button class="card pad" id="new2" style="display:grid;place-items:center;min-height:200px;cursor:pointer;color:var(--primary,#4f46e5);font-weight:650"><span>${icon('plus-circle')}<br>Nuevo seguimiento</span></button></div>`;
  el.querySelector('#sort').onchange = (e) => { localStorage.fp_wsort = e.target.value; render(el, { sub: [] }); };
  el.querySelector('#new').onclick = el.querySelector('#new2').onclick = () => form(null, () => render(el, { sub: [] }));
}

function form(w, done) {
  const c = w ? cfgOf(w) : {}; const sel = new Set(c.category_ids || []);
  const m = modal({ title: w ? 'Editar seguimiento' : 'Nuevo seguimiento', body: `<form id="wf"><label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(w?.name || '')}" required placeholder="Ej.: Suscripciones, Café, Gimnasio"></label>
    <label class="field"><span>Beneficiarios (separados por | )</span><input class="input" name="text" value="${esc(c.text || '')}" placeholder="Netflix|Spotify"></label><label class="field"><span>Etiquetas (separadas por coma)</span><input class="input" name="tags" value="${esc(c.tags || '')}"></label>
    <b>Categorías</b><div style="max-height:170px;overflow:auto;margin:6px 0 10px">${cats().map((x) => `<label style="display:flex;gap:6px;padding:2px 0"><input type="checkbox" data-c="${x.id}" ${sel.has(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</div><p class="hint">Se sumarán las transacciones que cumplan cualquiera de las categorías y los demás criterios indicados.</p></form>`,
    foot: `${w ? '<button class="btn danger" id="del" style="margin-right:auto">Eliminar</button>' : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ok">Guardar</button>` });
  m.$('#ok').onclick = async () => { const f = formData(m.$('#wf')); if (!f.name) return; const category_ids = m.$$('[data-c]').filter((x) => x.checked).map((x) => +x.dataset.c); if (!category_ids.length && !f.text && !f.tags) return toast('Indica al menos una categoría, beneficiario o etiqueta', 'error');
    const body = { name: f.name, config: JSON.stringify({ category_ids, text: f.text, tags: f.tags }), color: w?.color || COLORS[Math.floor(Math.random() * COLORS.length)] }; try { w ? await put('/spend-watch/' + w.id, body) : await post('/spend-watch', body); m.close(); done(); } catch (e) { toast(e.message, 'error'); } };
  m.$('#del')?.addEventListener('click', async () => { if (await confirmBox('¿Eliminar este seguimiento?')) { await del('/spend-watch/' + w.id); m.close(); location.hash = '#/watchlist'; } });
}

async function detail(el, w) {
  const c = cfgOf(w); const y = new Date().getFullYear(); let month = today().slice(0, 7), by = 'category', q = '';
  const draw = async () => {
    const [yr, cur] = await Promise.all([post('/reports/run', payload(c, { from: `${y}-01-01`, to: `${y}-12-31` })), post('/reports/run', payload(c, { from: month + '-01', to: last(month), group: by, detail: 1 }))]);
    const act = yr.timeline.filter((t) => t.expense > 0), tot = yr.timeline.reduce((s, t) => s + t.expense, 0), spent = cur.totals.expense; const dom = month === today().slice(0, 7) ? new Date().getDate() : 0, dim = new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate();
    const mx = Math.max(1, ...yr.timeline.map((t) => t.expense)); const rows = cur.rows.filter((r) => r.expense > 0);
    const tx = cur.detail.filter((t) => !q || (t.payee + ' ' + t.category + ' ' + t.account).toLowerCase().includes(q.toLowerCase()));
    el.innerHTML = `<div class="card pad"><div class="actions" style="justify-content:space-between;margin-bottom:14px"><div style="display:flex;gap:12px;align-items:center"><a class="btn icon-only" href="#/watchlist">${icon('chevron-left')}</a><h1 style="font-size:24px">${esc(w.name)}</h1></div><div class="actions"><button class="btn" id="csvx">${icon('download', 'sm')} CSV</button><button class="btn" id="edit">${icon('pencil', 'sm')} Editar</button></div></div>
      <div class="card pad" style="margin-bottom:18px"><div class="grid g4 keep2"><div class="stat"><div class="label">${act.length} meses</div><div class="value num">${money(act.length ? Math.round(tot / act.length) : 0)}</div><div class="cell-sub">Promedio mensual</div></div><div class="stat"><div class="label">Año a la fecha</div><div class="value num">${money(tot)}</div><div class="cell-sub">Total ${y}</div></div><div class="stat"><div class="label">${monthLabel(month)}</div><div class="value num">${money(spent)}</div><div class="cell-sub">Gastado</div></div><div class="stat"><div class="label">&nbsp;</div><div class="value num">${dom && spent ? money(Math.round((spent / dom) * dim)) : money(spent)}</div><div class="cell-sub">Proyectado</div></div></div></div>
      <h2 style="margin-bottom:8px">A lo largo del tiempo</h2><div style="display:flex;align-items:flex-end;gap:8px;height:190px;margin-bottom:6px">${yr.timeline.map((t) => `<button data-m="${t.period}" title="${monthLabel(t.period)}: ${money(t.expense)}" style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;background:none;border:0;cursor:pointer;padding:0"><div style="height:${Math.max(2, (t.expense / mx) * 90)}%;background:${t.period === month ? '#8b5cf6' : '#c7d2fe'};border-radius:6px 6px 0 0"></div></button>`).join('')}</div>
      <div style="display:flex;gap:8px;margin-bottom:18px">${yr.timeline.map((t) => `<span class="muted" style="flex:1;text-align:center;font-size:12px">${monthLabel(t.period)}</span>`).join('')}</div>
      <div class="card pad" style="margin-bottom:18px"><div class="actions" style="justify-content:space-between;margin-bottom:10px"><b>Desglose · ${monthLabel(month)}</b><div class="tabs">${[['category', 'Categoría'], ['payee', 'Beneficiario'], ['tag', 'Etiqueta']].map(([k, l]) => `<button data-by="${k}" class="${by === k ? 'active' : ''}">${l}</button>`).join('')}</div></div>${rows.length ? `<div class="donut-wrap">${donutBlock(rows.map((r, i) => ({ name: r.label, value: r.expense, color: r.color || PALETTE[i % 10] })), ['Total', money(spent, { compact: true })])}</div>` : '<p class="muted">Sin gastos este mes.</p>'}</div>
      <div class="actions" style="justify-content:space-between;margin-bottom:8px"><h2>Actividad de transacciones <span class="muted" style="font-size:14px">${monthLabel(month)}</span></h2><input class="input" id="tq" placeholder="Buscar transacciones" value="${esc(q)}" style="width:220px"></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>Fecha</th><th>Cuenta</th><th>Beneficiario</th><th>Categoría</th><th class="r">Monto</th></tr></thead><tbody>${tx.map((t) => `<tr><td>${fmtDate(t.date)}</td><td class="sub">${esc(t.account)}</td><td>${esc(t.payee || '')}</td><td class="sub">${esc(t.category)}</td><td class="r num">${money(Math.abs(t.amount))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin transacciones</td></tr>'}</tbody></table></div></div>`;
    el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { month = b.dataset.m; draw(); })); el.querySelectorAll('[data-by]').forEach((b) => (b.onclick = () => { by = b.dataset.by; draw(); }));
    el.querySelector('#csvx').onclick = () => { const rows = [['Fecha', 'Cuenta', 'Beneficiario', 'Categoría', 'Monto'], ...tx.map((t) => [t.date, t.account, t.payee || '', t.category, Math.abs(t.amount) / 100])]; const blob = new Blob(['\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `seguimiento-${w.name}-${month}.csv`; a.click(); };
    el.querySelector('#edit').onclick = () => form(w, () => render(el, { sub: [String(w.id)] }));
    const tq = el.querySelector('#tq'); tq.oninput = () => { q = tq.value; clearTimeout(tq._t); tq._t = setTimeout(async () => { await draw(); const n = el.querySelector('#tq'); n.focus(); n.setSelectionRange(q.length, q.length); }, 250); };
  };
  await draw();
}
