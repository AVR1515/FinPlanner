import { get, post, state, esc, icon, money, moneyCls, fmtDate, monthLabel, pct, catOptions, empty, toast, typeIcon, typeLabel } from '../core.js';
import { barChart, lineChart, donutBlock, progress } from '../charts.js';

export async function render(el) {
  if (!state.accounts.length) {
    el.innerHTML = `<div class="page-head"><div><h1>¡Bienvenido a FinPlanner!</h1><p>Empecemos: elige cómo quieres cargar tus finanzas.</p></div></div>
      <div class="grid g3"><div class="card pad"><div class="ico-badge">${icon('upload')}</div><h2 style="margin:12px 0 4px">Importar desde Quicken</h2><p class="sub">Sube tus archivos QIF, QFX/OFX o CSV y conserva todo tu historial.</p><a class="btn primary" style="margin-top:14px" href="#/settings/import">Importar datos</a></div>
      <div class="card pad"><div class="ico-badge">${icon('link')}</div><h2 style="margin:12px 0 4px">Conectar tu banco</h2><p class="sub">Sincroniza saldos y transacciones automáticamente con SimpleFIN Bridge.</p><a class="btn" style="margin-top:14px" href="#/settings/connections">Conectar banco</a></div>
      <div class="card pad"><div class="ico-badge">${icon('sparkles')}</div><h2 style="margin:12px 0 4px">Explorar con datos de ejemplo</h2><p class="sub">Carga un año de datos ficticios para probar todas las funciones.</p><button class="btn" id="demo" style="margin-top:14px">Cargar ejemplo</button></div></div>
      <div style="margin-top:18px"><a href="#/accounts">O añade tu primera cuenta manualmente →</a></div>`;
    el.querySelector('#demo').onclick = async () => { try { await post('/demo/load'); toast('Datos de ejemplo cargados'); window.fpReload(); } catch (e) { toast(e.message, 'error'); } };
    return;
  }
  const d = await get('/dashboard'); const nw = d.networth; const net = d.income - d.expense; const rate = d.income > 0 ? Math.round((net / d.income) * 100) : 0;
  const hist = d.networth_history; const first = hist[0] ? hist[0].assets - hist[0].liabilities : nw.net; const ch = nw.net - first;
  const months = d.monthly; const lbl = months.map((m) => monthLabel(m.month));
  const stat = (label, ic, value, delta, cls = '') => `<div class="card pad stat"><div class="label">${icon(ic, 'sm')} ${label}</div><div class="value num ${cls}">${value}</div><div class="delta">${delta}</div></div>`;
  const bTot = d.budget_total, bPct = pct(d.budget_spent, bTot);
  el.innerHTML = `<div class="page-head"><div><h1>Hola, ${esc(state.user.name.split(' ')[0])}</h1><p>Resumen de ${monthLabel(d.month, true)}</p></div></div>
  <div class="grid g4 keep2" style="margin-bottom:18px">
    ${stat('Patrimonio neto', 'landmark', money(nw.net, { round: true }), `<span class="${moneyCls(ch)}">${money(ch, { sign: true, round: true })}</span> en 12 meses`)}
    ${stat('Ingresos del mes', 'arrow-down-right', money(d.income, { round: true }), 'Sin transferencias', 'pos')}
    ${stat('Gastos del mes', 'arrow-up-right', money(d.expense, { round: true }), bTot ? `${bPct}% del plan (${money(bTot, { round: true })})` : 'Sin presupuesto')}
    ${stat('Ahorro del mes', 'piggy-bank', money(net, { round: true, sign: true }), `Tasa de ahorro <b>${rate}%</b>`, moneyCls(net))}
  </div>
  <div class="grid g-main" style="margin-bottom:18px">
    <div class="card"><div class="card-head"><h2>Ingresos vs. gastos</h2><div class="legend"><span><i class="dot" style="background:var(--pos)"></i>Ingresos</span><span><i class="dot" style="background:var(--accent)"></i>Gastos</span></div></div><div class="card-body">${barChart({ labels: lbl, series: [{ name: 'Ingresos', color: '#12935b', values: months.map((m) => m.income) }, { name: 'Gastos', color: '#6366f1', values: months.map((m) => m.expense) }], height: 330 })}</div></div>
    <div class="card"><div class="card-head"><h2>Gastos por categoría</h2><a href="#/reports">Ver informe</a></div><div class="card-body">${d.top_categories.length ? donutBlock(d.top_categories.map((c) => ({ name: c.name, value: c.amount, color: c.color })), ['Total mes', money(d.expense, { round: true })], 6) : empty('bar-chart-3', 'Sin gastos este mes', 'Cuando registres gastos aparecerán aquí.')}</div></div>
  </div>
  <div class="grid g-main" style="margin-bottom:18px">
    <div class="card"><div class="card-head"><h2>Evolución del patrimonio</h2><a href="#/networth">Detalle</a></div><div class="card-body">${hist.length > 1 ? lineChart({ labels: hist.map((h) => fmtDate(h.date, { month: 'short', year: '2-digit' })), series: [{ name: 'Patrimonio neto', color: '#4f46e5', values: hist.map((h) => h.assets - h.liabilities) }], height: 220 }) : empty('trending-up', 'Aún sin historial', 'El gráfico se llenará con el tiempo.')}</div></div>
    <div class="card"><div class="card-head"><h2>Alertas e ideas</h2></div><div class="card-body">${[...d.alerts.map((a) => `<div class="alert ${a.level}">${icon(a.level === 'info' ? 'info' : 'alert-triangle', 'sm')}<span>${esc(a.text)}</span></div>`), ...d.insights.map((i) => `<div class="alert info">${icon('sparkles', 'sm')}<span>${esc(i.text)}</span></div>`)].join('') || `<div class="sub">Todo en orden por ahora ✓</div>`}</div></div>
  </div>
  <div class="grid g3" style="margin-bottom:18px">
    <div class="card"><div class="card-head"><h2>Plan de gastos</h2><a href="#/budget">Abrir</a></div><div class="card-body">${bTot ? `<div style="display:flex;justify-content:space-between;margin-bottom:8px"><b class="num">${money(d.budget_spent, { round: true })}</b><span class="muted num">de ${money(bTot, { round: true })}</span></div>${progress(bPct, bPct > 100 ? 'var(--neg)' : bPct > 85 ? 'var(--warn)' : 'var(--pos)')}<div class="hint">${bPct <= 100 ? `Te quedan ${money(bTot - d.budget_spent, { round: true })}` : `Excedido por ${money(d.budget_spent - bTot, { round: true })}`}</div>` : '<div class="sub">Define montos por categoría en el Plan de gastos.</div>'}</div></div>
    <div class="card"><div class="card-head"><h2>Próximos 14 días</h2><a href="#/bills">Ver todo</a></div><div class="card-body">${d.upcoming.length ? d.upcoming.slice(0, 5).map((u) => `<div class="list-item"><div class="ico-badge" style="width:32px;height:32px">${icon(u.kind === 'income' ? 'arrow-down-right' : 'calendar-clock', 'sm')}</div><div class="grow"><div class="ellipsis">${esc(u.name)}</div><div class="cell-sub">${fmtDate(u.date, { month: 'short', day: 'numeric' })}</div></div><b class="num ${u.kind === 'income' ? 'pos' : ''}">${money(u.amount)}</b></div>`).join('') : '<div class="sub">Sin facturas próximas.</div>'}</div></div>
    <div class="card"><div class="card-head"><h2>Metas</h2><a href="#/goals">Ver todas</a></div><div class="card-body">${d.goals.length ? d.goals.slice(0, 4).map((g) => { const p = pct(g.current, g.target); return `<div style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;margin-bottom:5px"><span class="ellipsis">${esc(g.name)}</span><b class="num">${Math.min(p, 100)}%</b></div>${progress(p, g.color)}</div>`; }).join('') : '<div class="sub">Crea tu primera meta de ahorro.</div>'}</div></div>
  </div>
  <div class="grid g-main">
    <div class="card"><div class="card-head"><h2>Transacciones recientes</h2><a href="#/transactions">Ver todas</a></div><div class="card-body" style="padding-top:8px">${d.recent.map((t) => `<div class="list-item"><span class="dot" style="background:${t.category_color || '#94a3b8'}"></span><div class="grow"><div class="ellipsis">${esc(t.payee || '—')}</div><div class="cell-sub">${fmtDate(t.date, { month: 'short', day: 'numeric' })} · ${esc(t.transfer_account ? 'Transferencia' : t.category_name || 'Sin categoría')} · ${esc(t.account_name)}</div></div><b class="num ${moneyCls(t.amount)}">${money(t.amount, { sign: true })}</b></div>`).join('')}</div></div>
    <div class="card"><div class="card-head"><h2>Cuentas</h2><a href="#/accounts">Gestionar</a></div><div class="card-body" style="padding-top:8px">${d.accounts.filter((a) => !a.closed).slice(0, 8).map((a) => `<div class="list-item"><div class="ico-badge" style="width:32px;height:32px">${icon(typeIcon(a.type), 'sm')}</div><div class="grow"><div class="ellipsis">${esc(a.name)}</div><div class="cell-sub">${typeLabel(a.type)}</div></div><b class="num ${a.balance < 0 ? 'neg' : ''}">${money(a.balance, { round: true })}</b></div>`).join('')}</div></div>
  </div>`;
}
