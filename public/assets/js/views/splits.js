import { get, post, put, del, state, esc, icon, money, toCents, toDollars, modal, toast, confirmBox, fmtDate, formData } from '../core.js';
import { barChart } from '../charts.js';

const M = (v) => money(v), MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const COLORS = ['#4f46e5', '#0ea5e9', '#f59e0b', '#16a34a', '#e11d48', '#a855f7'];
const canEdit = () => !state.household || state.household.role !== 'viewer';
const ini = (n) => esc((n || '?')[0].toUpperCase());

function expenseForm(S, e, done) {
  const P = S.people, ed = !!e; let mode = 'equal';
  const m = modal({ title: ed ? 'Editar gasto compartido' : 'Nuevo gasto compartido', body: `<form id="sf">
    <label class="field"><span>Descripción</span><input class="input" name="description" value="${esc(e?.description || '')}" placeholder="Ej.: Supermercado, luz, cena…" required></label>
    <div class="row c3"><label class="field"><span>Monto</span><input class="input num" name="amount" inputmode="decimal" value="${e ? toDollars(e.amount) : ''}" required></label>
    <label class="field"><span>Fecha</span><input class="input" type="date" name="date" value="${e?.date || new Date().toISOString().slice(0, 10)}"></label>
    <label class="field"><span>Pagó</span><select class="input" name="paid_by">${P.map((p) => `<option value="${p.id}" ${(e ? e.paid_by : S.me) === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
    <div class="field"><span>Cómo se reparte</span><div class="tabs" id="md"><button type="button" data-m="equal" class="active">Partes iguales</button><button type="button" data-m="percent">Porcentajes</button><button type="button" data-m="amounts">Montos exactos</button></div>
    <div id="sp" style="margin-top:10px"></div><div class="hint" id="sph"></div></div>
    <label class="field"><span>Nota (opcional)</span><input class="input" name="note" value="${esc(e?.note || '')}"></label></form>`,
    foot: `${ed ? `<button class="btn danger" id="dl" style="margin-right:auto">${icon('trash-2', 'sm')} Eliminar</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="sv">Guardar</button>` });
  const f = m.$('#sf'), on = {}; P.forEach((p) => (on[p.id] = e ? p.id in e.shares : true));
  const draw = () => {
    m.$('#sp').innerHTML = P.map((p) => `<div class="list-item" style="padding:6px 0;gap:10px"><label style="display:flex;gap:8px;align-items:center;flex:1;font-weight:500"><input type="checkbox" data-p="${p.id}" ${on[p.id] ? 'checked' : ''}> ${esc(p.name)}</label>${mode === 'equal' ? `<span class="num muted" data-eq="${p.id}"></span>` : `<input class="input num" style="width:110px" data-v="${p.id}" ${on[p.id] ? '' : 'disabled'} placeholder="${mode === 'percent' ? '%' : '$'}" value="${vals[p.id] ?? ''}">`}</div>`).join('');
    m.el.querySelectorAll('[data-p]').forEach((c) => (c.onchange = () => { on[c.dataset.p] = c.checked; draw(); })); m.el.querySelectorAll('[data-v]').forEach((i) => (i.oninput = () => { vals[i.dataset.v] = i.value; hint(); })); hint();
  };
  const vals = {}; if (e) for (const [k, v] of Object.entries(e.shares)) vals[k] = toDollars(v);
  const total = () => toCents(f.amount.value || '0');
  const hint = () => {
    const sel = P.filter((p) => on[p.id]), t = total();
    if (mode === 'equal') { sel.forEach((p, i) => { const b = Math.floor(t / sel.length), r = t - b * sel.length; const el = m.$(`[data-eq="${p.id}"]`); if (el) el.textContent = M(b + (i < r ? 1 : 0)); }); m.$('#sph').textContent = sel.length ? '' : 'Elige al menos una persona.'; }
    else if (mode === 'percent') { const s = sel.reduce((a, p) => a + (parseFloat(vals[p.id]) || 0), 0); m.$('#sph').innerHTML = `Suma: <b class="${Math.abs(s - 100) < 0.01 ? 'pos' : 'neg'}">${s}%</b> (debe ser 100%)`; }
    else { const s = sel.reduce((a, p) => a + toCents(vals[p.id] || '0'), 0); m.$('#sph').innerHTML = `Suma: <b class="${s === t ? 'pos' : 'neg'}">${M(s)}</b> de ${M(t)}`; }
  };
  m.el.querySelectorAll('#md [data-m]').forEach((b) => (b.onclick = () => { mode = b.dataset.m; m.el.querySelectorAll('#md [data-m]').forEach((x) => x.classList.toggle("active", x === b)); if (mode === 'percent' && !Object.keys(vals).length) { const n = P.filter((p) => on[p.id]).length; P.forEach((p) => on[p.id] && (vals[p.id] = +(100 / n).toFixed(2))); } draw(); }));
  f.amount.oninput = hint; draw();
  if (ed) { const g = m.$('#dl'); g.onclick = async () => { if (await confirmBox('¿Eliminar este gasto? Los saldos se recalculan.', 'Eliminar')) { await del('/splits/' + e.id); m.close(); done(); } }; }
  m.$('#sv').onclick = async () => {
    const d = formData(f), split = {}; P.filter((p) => on[p.id]).forEach((p) => (split[p.id] = mode === 'equal' ? 1 : mode === 'percent' ? parseFloat(vals[p.id]) || 0 : toCents(vals[p.id] || '0')));
    try { const body = { description: d.description, amount: toCents(d.amount), date: d.date, paid_by: +d.paid_by, mode, split, note: d.note }; ed ? await put('/splits/' + e.id, body) : await post('/splits', body); m.close(); toast('Gasto guardado'); done(); } catch (x) { toast(x.message, 'error'); }
  };
}

function settleForm(S, pre, done) {
  const P = S.people, s = pre || {};
  const m = modal({ title: 'Registrar un pago entre personas', body: `<form id="pf"><div class="row c2"><label class="field"><span>Quién paga</span><select class="input" name="from">${P.map((p) => `<option value="${p.id}" ${s.from === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Quién recibe</span><select class="input" name="to">${P.map((p) => `<option value="${p.id}" ${(s.to ? s.to === p.id : p.id !== (s.from || P[0].id) && p === P.find((q) => q.id !== (s.from || P[0].id))) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
    <div class="row c2"><label class="field"><span>Monto</span><input class="input num" name="amount" inputmode="decimal" value="${s.amount ? toDollars(s.amount) : ''}" required></label><label class="field"><span>Fecha</span><input class="input" type="date" name="date" value="${new Date().toISOString().slice(0, 10)}"></label></div>
    <label class="field"><span>Nota (opcional)</span><input class="input" name="note" placeholder="Zelle, efectivo…"></label></form>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="sv">Registrar pago</button>' });
  m.$('#sv').onclick = async () => { const d = formData(m.$('#pf')); try { await post('/splits/settle', { from: +d.from, to: +d.to, amount: toCents(d.amount), date: d.date, note: d.note }); m.close(); toast('Pago registrado'); done(); } catch (x) { toast(x.message, 'error'); } };
}

export async function render(el) {
  el.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  const S = await get('/splits'), again = () => render(el), name = (id) => (S.people.find((p) => p.id === id) || { name: 'Ex-miembro' }).name;
  const solo = S.people.length < 2, ed = canEdit();
  const col = (id) => COLORS[Math.max(0, S.people.findIndex((p) => p.id === id)) % COLORS.length];
  const settled = S.balances.every((b) => b.net === 0);
  const timeline = [...S.expenses.map((e) => ({ t: 'e', d: e.date, id: e.id, e })), ...S.settlements.map((s) => ({ t: 's', d: s.date, id: s.id, s }))].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.id - a.id));
  el.innerHTML = `<div class="page-head"><div><h1>Gastos compartidos</h1><p>Lo que se paga entre varios: quién puso el dinero, cuánto le toca a cada quien y quién le debe a quién.</p></div>${ed ? `<div class="actions"><button class="btn" id="st">${icon('wallet', 'sm')} Registrar pago</button><button class="btn primary" id="ne">${icon('plus', 'sm')} Nuevo gasto</button></div>` : ''}</div>
  ${solo ? `<div class="card pad" style="margin-bottom:16px">${icon('users')} <b>Aún estás solo en el hogar.</b> <span class="sub">Invita a tu pareja o familia desde <a href="#/reports/share">Informes → Compartir con la familia</a> para repartir gastos entre ustedes.</span></div>` : ''}
  <div class="grid g3" style="margin-bottom:16px;align-items:stretch">${S.balances.map((b) => `<div class="card pad" style="border-top:3px solid ${col(b.id)}"><div class="actions" style="gap:10px"><div class="avatar" style="background:${col(b.id)}22;color:${col(b.id)}">${ini(b.name)}</div><div><b>${esc(b.name)}</b>${b.id === S.me ? ' <span class="cell-sub" style="display:inline">(tú)</span>' : ''}<div class="cell-sub">Pagó ${M(b.paid)} · le tocaba ${M(b.share)}</div></div></div><div style="margin-top:12px"><div class="label">${b.net > 0 ? 'Le deben' : b.net < 0 ? 'Debe' : 'Al día'}</div><div class="num" style="font-size:26px;font-weight:700;color:${b.net > 0 ? 'var(--pos)' : b.net < 0 ? 'var(--neg)' : 'var(--text-3)'}">${M(Math.abs(b.net))}</div></div></div>`).join('')}</div>
  <div class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);align-items:start;gap:16px" id="sg">
   <div class="card"><div class="card-head"><h2>Movimientos</h2></div><div class="card-body">${timeline.length ? timeline.map((x) => x.t === 'e' ? `<div class="list-item" ${ed ? `data-ed="${x.id}" style="cursor:pointer"` : ''}><div class="ico-badge" style="background:${col(x.e.paid_by)}22;color:${col(x.e.paid_by)}">${icon('circle-dollar-sign')}</div><div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(x.e.description)}</b><div class="cell-sub">${fmtDate(x.e.date)} · pagó ${esc(x.e.paid_name)} · entre ${Object.keys(x.e.shares).map((k) => esc(name(+k))).join(', ')}</div></div><b class="num">${M(x.e.amount)}</b></div>`
     : `<div class="list-item"><div class="ico-badge" style="background:var(--pos-soft,#dcfce7);color:var(--pos)">${icon('wallet')}</div><div class="grow"><b>${esc(x.s.from_name)} → ${esc(x.s.to_name)}</b><div class="cell-sub">${fmtDate(x.s.date)} · pago${x.s.note ? ' · ' + esc(x.s.note) : ''}</div></div><b class="num pos">${M(x.s.amount)}</b>${ed ? `<button class="btn ghost sm icon-only" data-ds="${x.id}" aria-label="Eliminar pago">${icon('trash-2', 'sm')}</button>` : ''}</div>`).join('') : '<div class="sub">Aún no hay gastos compartidos. Registra el primero con «Nuevo gasto».</div>'}</div></div>
   <div style="display:grid;gap:16px"><div class="card"><div class="card-head"><h2>Para quedar a mano</h2></div><div class="card-body">${settled ? `<div class="sub">${S.expenses.length ? '🎉 Todos están al día.' : 'Nada pendiente.'}</div>` : S.suggestions.map((g) => `<div class="list-item" style="gap:10px"><div class="grow"><b>${esc(g.from_name)}</b> le paga a <b>${esc(g.to_name)}</b></div><b class="num">${M(g.amount)}</b>${ed ? `<button class="btn sm" data-sg='${JSON.stringify({ from: g.from, to: g.to, amount: g.amount })}'>Registrar</button>` : ''}</div>`).join('')}</div></div>
   ${S.monthly.length > 1 ? `<div class="card"><div class="card-head"><h2>Gasto compartido por mes</h2></div><div class="card-body">${barChart({ labels: S.monthly.slice(-8).map((x) => MES[+x.month.slice(5, 7) - 1]), series: [{ name: 'Total', color: '#4f46e5', values: S.monthly.slice(-8).map((x) => x.total) }], height: 190 })}</div></div>` : ''}</div></div>`;
  el.querySelector('#ne')?.addEventListener('click', () => expenseForm(S, null, again)); el.querySelector('#st')?.addEventListener('click', () => settleForm(S, null, again));
  el.querySelectorAll('[data-ed]').forEach((r) => (r.onclick = () => expenseForm(S, S.expenses.find((e) => e.id == r.dataset.ed), again)));
  el.querySelectorAll('[data-sg]').forEach((b) => (b.onclick = () => settleForm(S, JSON.parse(b.dataset.sg), again)));
  el.querySelectorAll('[data-ds]').forEach((b) => (b.onclick = async (ev) => { ev.stopPropagation(); if (await confirmBox('¿Eliminar este pago registrado?', 'Eliminar')) { await del('/splits/settlements/' + b.dataset.ds); again(); } }));
}
