import { get, put, money, esc, icon, toast } from '../core.js';
import { barChart, lineChart, sparkline } from '../charts.js';
const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** Análisis histórico del plan de gastos: plan vs. real, cumplimiento y sugerencias por categoría. */
export async function renderExtra(host, onChange) {
  host.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  const d = await get('/budget/history?months=12'), M = d.months, lbl = (m) => MES[+m.slice(5) - 1];
  const withPlan = M.filter((m) => m.budget > 0), hit = withPlan.filter((m) => m.spent <= m.budget).length, sumB = withPlan.reduce((s, m) => s + m.budget, 0), sumS = withPlan.reduce((s, m) => s + m.spent, 0);
  const cats = d.categories.filter((c) => c.avg6 > 0 || c.budget > 0);
  const status = (c) => (!c.budget ? ['Sin plan', ''] : c.months_over >= 4 ? ['Se pasa seguido', 'neg'] : c.months_over >= 2 ? ['A veces se pasa', 'warn'] : c.avg6 < c.budget * 0.6 ? ['Holgado', 'pos'] : ['En control', 'pos']);
  host.innerHTML = `
    <div class="grid g4" style="margin:18px 0">
      <div class="card stat pad"><div class="label">Meses dentro del plan</div><div class="value num ${withPlan.length && hit / withPlan.length >= 0.6 ? 'pos' : 'neg'}">${hit} de ${withPlan.length}</div><div class="delta">últimos 12 meses con plan</div></div>
      <div class="card stat pad"><div class="label">Plan acumulado</div><div class="value num">${money(sumB, { round: true })}</div><div class="delta">suma de tus topes mensuales</div></div>
      <div class="card stat pad"><div class="label">Gasto real en esas categorías</div><div class="value num ${sumS > sumB ? 'neg' : 'pos'}">${money(sumS, { round: true })}</div><div class="delta">${sumB ? ((sumS / sumB) * 100).toFixed(0) : 0}% del plan</div></div>
      <div class="card stat pad"><div class="label">Gasto total promedio</div><div class="value num">${money(M.reduce((s, m) => s + m.total_spent, 0) / Math.max(1, M.length), { round: true })}</div><div class="delta">por mes (todas las categorías)</div></div>
    </div>
    <div class="grid g2" style="margin-bottom:18px">
      <div class="card"><div class="card-head"><div><h2>Plan vs. real</h2><div class="sub">Por mes, sobre las categorías con plan</div></div></div><div class="card-body">${barChart({ labels: M.map((m) => lbl(m.month)), series: [{ name: 'Plan', color: '#cbd5e1', values: M.map((m) => m.budget) }, { name: 'Real', values: M.map((m) => m.spent), colors: M.map((m) => (m.budget && m.spent > m.budget ? '#dc2626' : '#4f46e5')) }], height: 260, width: 640 })}<div class="legend" style="margin-top:6px"><span><i style="background:#cbd5e1"></i>Plan</span><span><i style="background:#4f46e5"></i>Dentro del plan</span><span><i style="background:#dc2626"></i>Excedido</span></div></div></div>
      <div class="card"><div class="card-head"><div><h2>Ingresos vs. gasto total</h2><div class="sub">La diferencia es lo que ahorras (o te falta)</div></div></div><div class="card-body">${lineChart({ labels: M.map((m) => lbl(m.month)), series: [{ name: 'Ingresos', color: '#16a34a', values: M.map((m) => m.income) }, { name: 'Gasto', color: '#dc2626', values: M.map((m) => m.total_spent) }], height: 260, width: 640, area: false })}<div class="legend" style="margin-top:6px"><span><i style="background:#16a34a"></i>Ingresos</span><span><i style="background:#dc2626"></i>Gasto</span></div></div></div>
    </div>
    <div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Categorías: plan, promedio y sugerencia</h2><div class="sub">El promedio usa los últimos 6 meses; la sugerencia añade 5 % de margen</div></div></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>Categoría</th><th>12 meses</th><th class="r">Plan</th><th class="r">Promedio</th><th class="r hide-m">Sugerido</th><th>Estado</th><th></th></tr></thead><tbody>${cats.map((c) => { const st = status(c), diff = c.budget ? c.avg6 - c.budget : 0; return `<tr><td><span class="dot" style="background:${c.color || '#94a3b8'};display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px"></span><b>${esc(c.name)}</b></td><td>${sparkline(c.spent, c.months_over >= 3 ? '#dc2626' : '#6366f1', 110, 26)}</td><td class="r num">${c.budget ? money(c.budget, { round: true }) : '–'}</td><td class="r num">${money(c.avg6, { round: true })}${c.budget ? `<div class="cell-sub ${diff > 0 ? 'neg' : 'pos'}">${diff > 0 ? '+' : '−'}${money(Math.abs(diff), { round: true })}</div>` : ''}</td><td class="r num hide-m">${money(c.suggested, { round: true })}</td><td><span class="chip ${st[1]}">${st[0]}</span></td><td>${c.suggested !== c.budget ? `<button class="btn sm" data-sug="${c.id}" data-amt="${c.suggested}">Aplicar</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  host.querySelectorAll('[data-sug]').forEach((b) => (b.onclick = async () => { await put('/budget', { category_id: +b.dataset.sug, month: 'default', amount: +b.dataset.amt }); toast('Plan actualizado'); onChange?.(); }));
}
