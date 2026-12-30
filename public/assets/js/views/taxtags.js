import { get, qs, money, esc, fmtDate, icon } from '../core.js';

const csv = (rows, name) => { const blob = new Blob(['\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href); };

/** Impuestos por etiquetas fiscales: lo que marcas en cada transacción, resumido por tipo y año, con exportación CSV. */
export async function renderTaxTags(el, year) {
  el.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  const y = year || new Date().getFullYear() - 1, d = await get('/tax/summary' + qs({ year: y })), M = (v) => money(v, { round: true }), yrs = [y + 1, y, y - 1, y - 2, y - 3].filter((v) => v <= new Date().getFullYear()); let only = '';
  const draw = () => {
    const rows = d.rows.filter((r) => !only || r.tax_tag === only), lab = Object.fromEntries(d.tags.map((t) => [t.key, t.label]));
    el.innerHTML = `<div class="page-head"><div style="display:flex;gap:12px;align-items:center"><a class="btn icon-only" href="#/reports" title="Volver">${icon('chevron-left')}</a><div><h1>Impuestos ${y}</h1><p>Transacciones que marcaste con una etiqueta fiscal en el editor (campo «Etiqueta fiscal»).</p></div></div><div class="actions"><select class="input" id="yr" style="width:auto">${yrs.map((v) => `<option ${v === y ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn" id="exp">${icon('download', 'sm')} Exportar CSV</button></div></div>
    <div class="grid g3" style="margin-bottom:16px"><div class="card stat pad"><div class="label">Ingreso gravable marcado</div><div class="value num pos">${M(d.income)}</div></div><div class="card stat pad"><div class="label">Deducciones marcadas</div><div class="value num">${M(d.deductions)}</div></div><div class="card stat pad"><div class="label">Transacciones etiquetadas</div><div class="value num">${d.rows.length}</div></div></div>
    <div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Por tipo</h2></div><div class="table-wrap"><table class="t"><thead><tr><th>Etiqueta</th><th class="r">Movimientos</th><th class="r">Total</th></tr></thead><tbody>${d.totals.map((t) => `<tr data-f="${t.tag}" style="cursor:pointer"><td><b>${esc(t.label)}</b></td><td class="r">${t.count}</td><td class="r num ${t.total < 0 ? 'neg' : 'pos'}">${M(Math.abs(t.total))}</td></tr>`).join('') || '<tr><td colspan="3" class="sub" style="padding:18px">Aún no hay transacciones con etiqueta fiscal en ' + y + '. Ábrelas desde Transacciones y elige una «Etiqueta fiscal».</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-head"><h2>Detalle ${only ? '· ' + esc(lab[only] || only) : ''}</h2>${only ? '<button class="btn sm" id="all">Ver todas</button>' : ''}</div><div class="table-wrap"><table class="t"><thead><tr><th>Fecha</th><th>Beneficiario</th><th>Etiqueta</th><th>Cuenta</th><th class="r">Importe</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="num">${fmtDate(r.date)}</td><td>${esc(r.payee || '')}</td><td><span class="chip">${esc(lab[r.tax_tag] || r.tax_tag)}</span></td><td>${esc(r.account_name)}</td><td class="r num ${r.amount < 0 ? 'neg' : 'pos'}">${money(r.amount)}</td></tr>`).join('')}</tbody></table></div></div>`;
    el.querySelector('#yr').onchange = (e) => (location.hash = '#/reports/tax-tags/' + e.target.value);
    el.querySelectorAll('[data-f]').forEach((r) => (r.onclick = () => { only = r.dataset.f; draw(); })); el.querySelector('#all')?.addEventListener('click', () => { only = ''; draw(); });
    el.querySelector('#exp').onclick = () => csv([['Fecha', 'Beneficiario', 'Etiqueta fiscal', 'Cuenta', 'Categoría', 'Importe', 'Nota'], ...d.rows.map((r) => [r.date, r.payee || '', lab[r.tax_tag] || r.tax_tag, r.account_name, r.category_name || '', r.amount / 100, r.memo || ''])], `impuestos-${y}.csv`);
  };
  draw();
}
