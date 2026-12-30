import { get, qs, money, esc, fmtDate } from '../core.js';
import { barChart, donutBlock, PALETTE } from '../charts.js';
const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/** Análisis de las transacciones que coinciden con los filtros actuales (sin transferencias ni excluidas). */
export async function renderInsights(host, params) {
  host.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  const d = await get('/transactions/insights' + qs(params)); if (!d.count) { host.innerHTML = '<div class="sub" style="padding:14px">Sin datos para analizar con estos filtros.</div>'; return; }
  const net = d.income - d.expense, M = d.months.slice(-12), lbl = (m) => MES[+m.slice(5) - 1] + ('');
  const maxP = Math.max(1, ...d.payees.map((x) => x.total)), kpi = (t, v, sub, c = '') => `<div class="card stat pad"><div class="label">${t}</div><div class="value num ${c}">${v}</div><div class="delta">${sub}</div></div>`;
  host.innerHTML = `
    <div class="grid g4" style="margin-bottom:14px">${kpi('Ingresos', money(d.income, { round: true }), d.months.length + ' meses', 'pos')}${kpi('Gastos', money(d.expense, { round: true }), 'promedio ' + money(d.avg_expense) + ' por compra')}${kpi('Neto', money(net, { round: true, sign: true }), d.income ? 'ahorro ' + ((net / d.income) * 100).toFixed(0) + '%' : '', net >= 0 ? 'pos' : 'neg')}${kpi('Transacciones', d.count.toLocaleString(), 'por mes ' + Math.round(d.count / Math.max(1, d.months.length)))}</div>
    <div class="grid g2" style="margin-bottom:14px">
      <div class="card"><div class="card-head"><h2>Ingresos y gastos por mes</h2></div><div class="card-body">${M.length > 1 ? barChart({ labels: M.map((m) => lbl(m.month)), series: [{ name: 'Ingresos', color: '#16a34a', values: M.map((m) => m.income) }, { name: 'Gastos', color: '#dc2626', values: M.map((m) => m.expense) }], height: 230, width: 520 }) : '<div class="sub">Se necesitan al menos 2 meses.</div>'}</div></div>
      <div class="card"><div class="card-head"><h2>Gasto por categoría</h2></div><div class="card-body">${donutBlock(d.categories.map((c, i) => ({ name: c.name, value: c.total, color: !c.color || c.color === '#94a3b8' ? PALETTE[i % 10] : c.color })), ['Gastos', money(d.expense, { round: true })])}</div></div>
    </div>
    <div class="grid g2" style="margin-bottom:14px;grid-template-columns:repeat(2,minmax(0,1fr))">
      <div class="card"><div class="card-head"><h2>Principales comercios</h2></div><div class="card-body">${d.payees.slice(0, 8).map((p) => `<div style="margin-bottom:9px"><div style="display:flex;justify-content:space-between;gap:8px"><span class="ellipsis" style="min-width:0">${esc(p.name)} <span class="sub">×${p.n}</span></span><b class="num">${money(p.total, { round: true })}</b></div><div class="bar-track" style="height:5px;background:var(--surface-3);border-radius:3px"><i style="display:block;height:5px;border-radius:3px;background:var(--accent);width:${(p.total / maxP) * 100}%"></i></div></div>`).join('')}</div></div>
      <div class="card"><div class="card-head"><h2>Compras más grandes</h2></div><div class="card-body">${d.biggest.map((b) => `<div class="list-item"><div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(b.payee || '—')}</b><div class="cell-sub">${fmtDate(b.date)}</div></div><b class="num neg">${money(b.amount)}</b></div>`).join('')}</div></div>
      </div>
    <div class="card" style="margin-bottom:14px"><div class="card-head"><h2>Gasto por día de la semana</h2></div><div class="card-body">${barChart({ labels: DIA, series: [{ name: 'Gasto', color: '#6366f1', values: d.dow }], height: 190, width: 1000 })}</div></div>
    ${d.duplicates.length ? `<div class="card" style="margin-bottom:14px"><div class="card-head"><div><h2>Posibles duplicados</h2><div class="sub">Misma fecha, comercio, monto y cuenta</div></div></div><div class="card-body">${d.duplicates.map((x) => `<div class="list-item"><div class="grow"><b>${esc(x.payee)}</b><div class="cell-sub">${fmtDate(x.date)} · ${x.count} veces</div></div><b class="num neg">${money(x.amount)}</b></div>`).join('')}</div></div>` : ''}`;
}
