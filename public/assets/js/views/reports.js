import { get, qs, esc, icon, money, moneyCls, fmtDate, monthLabel, empty, accountOptions, today } from '../core.js';
import { donutBlock, barChart, lineChart } from '../charts.js';

const TABS = [['category', 'Gastos por categoría'], ['income_category', 'Ingresos por categoría'], ['monthly', 'Ingresos vs. gastos'], ['payee', 'Por beneficiario'], ['tag', 'Por etiqueta'], ['networth', 'Patrimonio']];
export async function render(el, { query }) {
  const y = new Date().getFullYear(); const f = { kind: query.kind || 'category', from: query.from || `${y}-01-01`, to: query.to || today(), account_id: '' };
  const presets = { ytd: [`${y}-01-01`, today()], last12: [new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), today()], month: [today().slice(0, 8) + '01', today()], lastyear: [`${y - 1}-01-01`, `${y - 1}-12-31`] };
  const draw = async () => {
    el.innerHTML = `<div class="page-head"><div><h1>Informes</h1><p>Analiza hacia dónde va tu dinero.</p></div><div class="actions"><button class="btn" id="csv">${icon('download', 'sm')} CSV</button><button class="btn" id="print">${icon('file-text', 'sm')} Imprimir / PDF</button></div></div>
      <div class="tabs" style="margin-bottom:14px">${TABS.map(([k, l]) => `<button data-k="${k}" class="${f.kind === k ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="toolbar"><select class="input" id="preset"><option value="">Rango rápido…</option><option value="month">Este mes</option><option value="ytd">Este año</option><option value="last12">Últimos 12 meses</option><option value="lastyear">Año pasado</option></select><input class="input" type="date" id="from" value="${f.from}"><span class="muted">a</span><input class="input" type="date" id="to" value="${f.to}"><select class="input" id="acct">${accountOptions(f.account_id, { blank: 'Todas las cuentas' })}</select></div><div id="rep"><div class="loading"><div class="spinner"></div></div></div>`;
    el.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { f.kind = b.dataset.k; draw(); }));
    el.querySelector('#preset').onchange = (e) => { if (e.target.value) { [f.from, f.to] = presets[e.target.value]; draw(); } };
    el.querySelector('#from').onchange = (e) => { f.from = e.target.value; load(); }; el.querySelector('#to').onchange = (e) => { f.to = e.target.value; load(); }; el.querySelector('#acct').onchange = (e) => { f.account_id = e.target.value; load(); };
    el.querySelector('#print').onclick = () => print();
    await load();
  };
  let csvRows = [];
  const load = async () => {
    const box = el.querySelector('#rep'); const p = qs({ from: f.from, to: f.to, account_id: f.account_id });
    if (f.kind === 'networth') { const d = await get('/networth'); const h = d.history; csvRows = [['Fecha', 'Activos', 'Pasivos', 'Neto'], ...h.map((x) => [x.date, x.assets / 100, x.liabilities / 100, (x.assets - x.liabilities) / 100])]; box.innerHTML = `<div class="card"><div class="card-body">${lineChart({ labels: h.map((x) => fmtDate(x.date, { month: 'short', year: '2-digit' })), series: [{ name: 'Neto', color: '#4f46e5', values: h.map((x) => x.assets - x.liabilities) }], height: 320 })}</div></div>`; return; }
    const r = await get(`/reports/${f.kind}${p}${f.kind === 'monthly' ? '&months=12' : ''}`);
    if (f.kind === 'category' || f.kind === 'income_category') {
      csvRows = [['Categoría', 'Importe'], ...r.rows.map((x) => [x.name, x.amount / 100])];
      box.innerHTML = r.rows.length ? `<div class="grid g2" style="align-items:start"><div class="card"><div class="card-body">${donutBlock(r.rows.map((x) => ({ name: x.name, value: x.amount, color: x.color })), ['Total', money(r.total, { compact: true })], 10)}</div></div><div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Categoría</th><th class="r">Importe</th><th class="r">%</th></tr></thead><tbody>${r.rows.map((x) => `<tr class="group"><td><span class="dot" style="background:${x.color}"></span> ${esc(x.name)}</td><td class="r num">${money(x.amount)}</td><td class="r num">${Math.round((x.amount / r.total) * 100)}%</td></tr>${x.children.length > 1 ? x.children.sort((a, b) => b.amount - a.amount).map((c) => `<tr><td style="padding-left:34px" class="sub">${esc(c.name)}</td><td class="r num sub">${money(c.amount)}</td><td></td></tr>`).join('') : ''}`).join('')}<tr><td><b>Total</b></td><td class="r num"><b>${money(r.total)}</b></td><td></td></tr></tbody></table></div></div></div>` : empty('bar-chart-3', 'Sin datos', 'No hay transacciones en este rango.');
    } else if (f.kind === 'monthly') {
      const rows = r.rows; csvRows = [['Mes', 'Ingresos', 'Gastos', 'Ahorro'], ...rows.map((x) => [x.month, x.income / 100, x.expense / 100, (x.income - x.expense) / 100])];
      box.innerHTML = `<div class="card" style="margin-bottom:18px"><div class="card-body">${barChart({ labels: rows.map((x) => monthLabel(x.month)), series: [{ name: 'Ingresos', color: '#12935b', values: rows.map((x) => x.income) }, { name: 'Gastos', color: '#6366f1', values: rows.map((x) => x.expense) }], height: 300 })}</div></div><div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Mes</th><th class="r">Ingresos</th><th class="r">Gastos</th><th class="r">Ahorro</th></tr></thead><tbody>${rows.map((x) => `<tr><td class="cap">${monthLabel(x.month, true)}</td><td class="r num pos">${money(x.income)}</td><td class="r num">${money(x.expense)}</td><td class="r num ${moneyCls(x.income - x.expense)}">${money(x.income - x.expense, { sign: true })}</td></tr>`).join('')}</tbody></table></div></div>`;
    } else if (f.kind === 'payee') {
      csvRows = [['Beneficiario', 'Transacciones', 'Total'], ...r.rows.map((x) => [x.payee, x.count, x.amount / 100])]; const max = Math.max(1, ...r.rows.map((x) => x.amount));
      box.innerHTML = `<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Beneficiario</th><th class="r">Transacciones</th><th style="width:35%"></th><th class="r">Total</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td>${esc(x.payee)}</td><td class="r num sub">${x.count}</td><td><div class="bar"><i style="width:${(x.amount / max) * 100}%"></i></div></td><td class="r num">${money(x.amount)}</td></tr>`).join('')}</tbody></table></div></div>`;
    } else if (f.kind === 'tag') {
      csvRows = [['Etiqueta', 'Total'], ...r.rows.map((x) => [x.tag, x.amount / 100])];
      box.innerHTML = r.rows.length ? `<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Etiqueta</th><th class="r">Neto</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td><span class="chip">${esc(x.tag)}</span></td><td class="r num ${moneyCls(x.amount)}">${money(x.amount)}</td></tr>`).join('')}</tbody></table></div></div>` : empty('tag', 'Sin etiquetas', 'Etiqueta tus transacciones (ej. "viaje") para verlas aquí.');
    }
  };
  el.querySelector?.('#csv'); await draw();
  el.addEventListener('click', (e) => { if (e.target.closest('#csv')) { const blob = new Blob(['\ufeff' + csvRows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `informe-${f.kind}.csv`; a.click(); } });
}
