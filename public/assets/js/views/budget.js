import { get, put, post, esc, icon, money, toCents, toDollars, monthKey, monthLabel, addMonths, pct, toast, empty } from '../core.js';
import { progress } from '../charts.js';

export async function render(el, { query }) {
  let month = query.month || monthKey();
  const draw = async () => {
    const b = await get('/budget?month=' + month); const cats = b.categories;
    const planned = cats.reduce((s, c) => s + c.budget, 0), spent = cats.reduce((s, c) => s + (c.budget ? c.spent : 0), 0), unplanned = cats.reduce((s, c) => s + (c.budget ? 0 : c.spent), 0);
    const income = Math.max(b.income_expected, b.income_actual); const fixed = cats.filter((c) => c.budget_type === 'fixed').reduce((s, c) => s + c.budget, 0); const flex = planned - fixed; const avail = income - planned;
    const row = (c) => { const p = pct(c.spent, c.budget); const col = !c.budget ? 'var(--text-3)' : p > 100 ? 'var(--neg)' : p > 85 ? 'var(--warn)' : 'var(--pos)'; return `<tr><td style="width:30%"><div style="display:flex;align-items:center;gap:8px"><span class="dot" style="background:${c.color}"></span><a href="#/transactions?category_id=${c.category_id}&range=${month === monthKey() ? 'month' : 'all'}" style="color:var(--text);font-weight:550">${esc(c.name)}</a></div></td>
      <td style="width:130px"><input class="input sm num" data-cat="${c.category_id}" value="${c.budget ? toDollars(c.budget) : ''}" placeholder="0.00" style="text-align:right">${c.is_override ? '<div class="cell-sub" style="text-align:right">solo este mes</div>' : ''}</td>
      <td class="r num">${money(c.spent, { round: true })}</td><td style="width:26%">${c.budget ? progress(p, col) : '<span class="muted">Sin plan</span>'}</td><td class="r num ${c.budget && c.budget - c.spent < 0 ? 'neg' : ''}" style="width:110px">${c.budget ? money(c.budget - c.spent, { round: true }) : '—'}</td><td class="r muted num hide-m" style="width:110px">${money(c.prev_spent, { round: true })}</td></tr>`; };
    el.innerHTML = `<div class="page-head"><div><h1>Plan de gastos</h1><p>Planifica cuánto gastar en cada categoría.</p></div><div class="actions"><button class="btn icon-only" id="prev" aria-label="Mes anterior">${icon('chevron-left')}</button><b style="display:inline-block;min-width:130px;text-align:center" class="cap">${monthLabel(month, true)}</b><button class="btn icon-only" id="next" aria-label="Mes siguiente">${icon('chevron-right')}</button><button class="btn" id="copy">Copiar mes anterior</button></div></div>
    <div class="grid g4 keep2" style="margin-bottom:18px"><div class="card pad stat"><div class="label">Ingreso del mes</div><div class="value num pos">${money(income, { round: true })}</div><div class="delta">${b.income_actual ? 'Recibido: ' + money(b.income_actual, { round: true }) : 'Estimado'}</div></div>
    <div class="card pad stat"><div class="label">Gastos fijos</div><div class="value num">${money(fixed, { round: true })}</div></div><div class="card pad stat"><div class="label">Gastos flexibles</div><div class="value num">${money(flex, { round: true })}</div></div>
    <div class="card pad stat"><div class="label">Disponible tras el plan</div><div class="value num ${avail < 0 ? 'neg' : 'pos'}">${money(avail, { round: true })}</div><div class="delta">${avail >= 0 ? 'Puedes ahorrar o gastar libremente' : 'El plan excede tus ingresos'}</div></div></div>
    <div class="card pad" style="margin-bottom:18px"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><b>Gastado del plan</b><span class="num"><b>${money(spent, { round: true })}</b> <span class="muted">de ${money(planned, { round: true })}</span></span></div>${progress(pct(spent, planned), spent > planned ? 'var(--neg)' : undefined)}${unplanned ? `<div class="hint">Además gastaste ${money(unplanned, { round: true })} en categorías sin plan.</div>` : ''}</div>
    <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Categoría</th><th class="r">Plan</th><th class="r">Gastado</th><th>Progreso</th><th class="r">Restante</th><th class="r hide-m">Mes anterior</th></tr></thead><tbody>
      ${['fixed', 'flex'].map((t) => { const l = cats.filter((c) => c.budget_type === t); return l.length ? `<tr class="group"><td colspan="6">${t === 'fixed' ? 'Gastos fijos' : 'Gastos flexibles'}</td></tr>${l.map(row).join('')}` : ''; }).join('')}</tbody></table></div></div>
    <p class="hint" style="margin-top:10px">Edita un monto y presiona Enter o sal del campo. Con Shift+Enter el cambio aplica a todos los meses; con Enter solo a ${monthLabel(month, true)}.</p>`;
    el.querySelector('#prev').onclick = () => { month = addMonths(month, -1); draw(); }; el.querySelector('#next').onclick = () => { month = addMonths(month, 1); draw(); };
    el.querySelector('#copy').onclick = async () => { await post('/budget/copy', { from: addMonths(month, -1), to: month }); toast('Plan copiado'); draw(); };
    el.querySelectorAll('[data-cat]').forEach((i) => {
      const save = async (all) => { const v = i.value.trim(); await put('/budget', { category_id: +i.dataset.cat, month: all ? 'default' : month, amount: v === '' ? null : toCents(v) }); if (all) await put('/budget', { category_id: +i.dataset.cat, month, amount: null }); toast('Plan actualizado'); draw(); };
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { i.dataset.done = 1; save(e.shiftKey); } });
      i.addEventListener('change', () => { if (!i.dataset.done) save(month === monthKey() ? true : false); });
    });
  };
  await draw();
}
