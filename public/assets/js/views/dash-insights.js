import { esc, icon, money, fmtDate } from '../core.js';
import { lineChart, sparkline, progress } from '../charts.js';

const M = (v, o) => money(v, { round: true, ...o });
const arrow = (p, inv) => (p === null || p === undefined ? '' : `<span class="chip ${(p > 0) !== !!inv ? 'pos' : p === 0 ? '' : 'neg'}">${p > 0 ? '▲' : p < 0 ? '▼' : '='} ${Math.abs(p)}%</span>`);
const TONE = { pos: 'var(--pos)', neg: 'var(--neg)', warn: '#d97706', info: 'var(--accent)' };

/** Franja superior: cuánto puedes gastar hoy, cómo va el mes y lo que requiere atención. */
export function briefingHTML(H) {
  const a = H.allowance, p = H.pace, hour = new Date().getHours(), hi = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const big = a.daily === null ? `<div class="label">Gasto promedio diario</div><div class="num br-big">${M(Math.round((p.avg3 || 0) / 30))}</div><div class="cell-sub">Aún no tienes un plan de gastos. <a href="#/budget">Créalo</a> para ver cuánto puedes gastar hoy.</div>`
    : a.over ? `<div class="label">Plan del mes</div><div class="num br-big neg">Excedido</div><div class="cell-sub">Gastaste ${M(a.spent - a.planned)} más de lo planeado</div>`
    : `<div class="label">Puedes gastar hoy</div><div class="num br-big">${M(a.daily)}</div><div class="cell-sub">${M(a.left)} libres de ${M(a.planned)} · quedan ${H.days_left} día${H.days_left === 1 ? '' : 's'}</div>`;
  const planPct = p.plan_pct ?? 0, mp = p.month_pct;
  const gauge = a.planned ? `<div class="br-pace"><div class="actions" style="justify-content:space-between;font-size:12px"><span class="muted">Plan usado <b>${planPct}%</b></span><span class="muted">Mes transcurrido <b>${mp}%</b></span></div><div style="position:relative">${progress(planPct, planPct > 100 ? 'var(--neg)' : planPct > mp + 5 ? '#f59e0b' : 'var(--pos)')}<i class="br-mark" style="left:${Math.min(100, mp)}%"></i></div></div>` : '';
  const lines = H.lines.slice(0, 4).map((l) => `<${l.link ? 'a href="' + l.link + '"' : 'div'} class="br-line"><span class="br-ic" style="color:${TONE[l.tone] || 'var(--accent)'}">${icon(l.icon, 'sm')}</span><span>${esc(l.text)}</span></${l.link ? 'a' : 'div'}>`).join('');
  const since = H.since && H.since.count ? `<div class="chip" style="margin-top:8px">${icon('clock', 'sm')} Desde tu última visita: ${H.since.count} movimiento${H.since.count === 1 ? '' : 's'} · ${M(H.since.spent)} gastados</div>` : '';
  return `<div class="card br"><div class="br-l"><div class="cell-sub" style="margin-bottom:6px">${hi}, así va tu día</div>${big}${gauge}${since}</div><div class="br-r">${lines || '<div class="sub">Todo en orden por ahora. 👌</div>'}</div></div>`;
}

/** Cuatro cifras con tendencia y comparación (mes pasado y mismo mes del año anterior). */
export function kpisHTML(H) {
  const k = H.kpis, mp = k.spent.prev;
  const card = (label, val, cls, sub, spark, color) => `<div class="card kp"><div class="actions" style="justify-content:space-between;align-items:flex-start"><div class="label">${label}</div>${spark ? `<div class="kp-sp">${sparkline(spark, color)}</div>` : ''}</div><div class="num kp-v ${cls || ''}">${val}</div><div class="kp-s">${sub}</div></div>`;
  const cmp = (pct, prev, year, pctY, inv) => `${arrow(pct, inv)} <span class="muted">vs. ${M(prev)} (mes pasado)</span>${pctY !== null && pctY !== undefined ? `<div class="muted" style="margin-top:2px">${arrow(pctY, inv)} vs. mismo período del año pasado</div>` : ''}`;
  return `<div class="kp-grid">${card('Gastado este mes', M(k.spent.now), '', cmp(k.spent.pct, mp, k.spent.year, k.spent.pct_year, true), k.spent.spark, 'var(--neg)')}
    ${card('Ingresos del mes', M(k.income.now), 'pos', cmp(k.income.pct, k.income.prev, k.income.year, k.income.pct_year, false), k.income.spark, 'var(--pos)')}
    ${card('Ahorro del mes', M(k.saved.now), k.saved.now >= 0 ? 'pos' : 'neg', `${k.saved.rate !== null ? `<span class="chip ${k.saved.rate >= 15 ? 'pos' : k.saved.rate < 0 ? 'neg' : ''}">${k.saved.rate}% de tus ingresos</span>` : ''} <span class="muted">mes pasado: ${M(k.saved.prev)}</span>`)}
    ${card('Patrimonio (30 días)', `${k.networth.diff >= 0 ? '+' : '−'}${M(Math.abs(k.networth.diff))}`, k.networth.diff >= 0 ? 'pos' : 'neg', `<span class="muted">Total ${M(k.networth.now)}</span>`, k.networth.spark, 'var(--accent)')}</div>`;
}

/** Saldo proyectado en efectivo: 60 días con escenario prudente y optimista. */
export function projHTML(H) {
  const P = H.projection, labels = P.dates.map((d) => fmtDate(d, { month: 'short', day: 'numeric' }));
  const low = P.lowest, warn = P.first_below;
  const note = warn ? `<div class="alert danger" style="margin-bottom:10px">${icon('alert-triangle', 'sm')}<span>Tu efectivo podría quedar en negativo el <b>${fmtDate(warn.date)}</b>. Revisa tus facturas próximas o pasa dinero de ahorros.</span></div>`
    : low ? `<div class="cell-sub" style="margin-bottom:8px">Punto más bajo esperado: <b>${M(low.balance)}</b> el ${fmtDate(low.date, { month: 'short', day: 'numeric' })}</div>` : '';
  const ev = P.events.slice(0, 6).map((e) => `<span class="chip" title="${esc(e.name)}">${fmtDate(e.date, { month: 'short', day: 'numeric' })} · ${esc(e.name)} <b class="${e.amount >= 0 ? 'pos' : ''}">${e.amount >= 0 ? '+' : '−'}${M(Math.abs(e.amount))}</b></span>`).join(' ');
  return `<div class="card"><div class="card-head"><div><h2>Flujo de efectivo proyectado</h2><div class="muted" style="font-size:12.5px">Próximos 60 días · cuentas corrientes y efectivo</div></div><a href="#/planning/forecast">Pronóstico completo</a></div><div class="card-body">${note}
    ${lineChart({ labels, series: [{ name: 'Esperado', color: '#4f46e5', values: P.expected }, { name: 'Prudente', color: '#f59e0b', values: P.cautious }, { name: 'Optimista', color: '#16a34a', values: P.optimistic }], height: 230, area: true, zoom: true })}
    <div class="legend" style="margin:6px 0 10px"><span><i class="dot" style="background:#4f46e5"></i> Esperado</span> <span><i class="dot" style="background:#f59e0b"></i> Prudente (+25% de gasto)</span> <span><i class="dot" style="background:#16a34a"></i> Optimista (−20%)</span></div>${ev ? `<div class="chips-wrap">${ev}</div>` : ''}</div></div>`;
}

/** Qué cambió respecto al mismo tramo del mes pasado, comercios nuevos y compras grandes. */
export function changesHTML(H) {
  const c = H.changes, row = (x, up) => `<div class="list-item" style="padding:7px 0"><i class="dot" style="background:${x.color || '#94a3b8'}"></i><div class="grow ellipsis">${esc(x.name)}<div class="cell-sub">${M(x.prev)} → ${M(x.cur)}</div></div><b class="num ${up ? 'neg' : 'pos'}">${up ? '+' : '−'}${M(Math.abs(x.diff))}</b>${x.pct !== null ? `<span class="chip ${up ? 'neg' : 'pos'}">${x.pct > 0 ? '+' : ''}${x.pct}%</span>` : '<span class="chip">nuevo</span>'}</div>`;
  const sect = (t, ic, body) => (body ? `<div class="label" style="margin:12px 0 2px">${icon(ic, 'sm')} ${t}</div>${body}` : '');
  const body = sect('Gastas más en', 'trending-up', c.up.map((x) => row(x, true)).join('')) + sect('Gastas menos en', 'trending-down', c.down.map((x) => row(x, false)).join(''))
    + sect('Comercios nuevos (30 días)', 'sparkles', c.new_merchants.map((m) => `<div class="list-item" style="padding:6px 0"><div class="grow ellipsis">${esc(m.payee)}<div class="cell-sub">${m.count} cargo${m.count === 1 ? '' : 's'} · desde ${fmtDate(m.first, { month: 'short', day: 'numeric' })}</div></div><b class="num">${M(m.total)}</b></div>`).join(''))
    + sect('Compras más grandes del mes', 'circle-dollar-sign', c.big.map((m) => `<div class="list-item" style="padding:6px 0"><div class="grow ellipsis">${esc(m.payee || 'Sin comercio')}<div class="cell-sub">${fmtDate(m.date, { month: 'short', day: 'numeric' })}</div></div><b class="num">${M(m.amount)}</b></div>`).join(''));
  return `<div class="card"><div class="card-head"><div><h2>Qué cambió</h2><div class="muted" style="font-size:12.5px">Este mes comparado con el mismo tramo del mes pasado</div></div></div><div class="card-body" style="padding-top:0">${body || '<div class="sub" style="padding-top:12px">Aún no hay suficiente historial para comparar.</div>'}</div></div>`;
}

/** Cuántos meses de gastos cubres con tu efectivo y ahorros. */
export function emergencyHTML(H) {
  const e = H.emergency, m = e.months, goal = 6, pct = m === null ? 0 : Math.min(100, (m / goal) * 100), tone = m === null ? '' : m < 1 ? 'neg' : m < 3 ? 'warn' : 'pos', col = { neg: 'var(--neg)', warn: '#f59e0b', pos: 'var(--pos)', '': 'var(--text-3)' }[tone];
  const msg = m === null ? 'Aún no hay suficiente historial de gastos.' : m < 1 ? 'Muy poco colchón: menos de un mes de gastos.' : m < 3 ? 'Vas construyendo el colchón. La meta mínima es de 3 meses.' : m < 6 ? 'Buen colchón. La meta ideal son 6 meses.' : 'Colchón completo. Tienes 6 meses o más cubiertos.';
  return `<div class="card"><div class="card-head"><div><h2>Fondo de emergencia</h2><div class="muted" style="font-size:12.5px">Efectivo y ahorros vs. tus gastos mensuales</div></div><a href="#/goals">Metas</a></div><div class="card-body"><div class="actions" style="gap:10px;align-items:baseline"><b class="num" style="font-size:34px;color:${col}">${m === null ? '—' : m.toFixed(1)}</b><span class="sub">meses cubiertos</span></div>
    <div style="position:relative;margin:10px 0 4px"><div class="bar"><i style="width:${pct}%;background:${col}"></i></div><i class="br-mark" style="left:50%"></i></div><div class="actions" style="justify-content:space-between;font-size:11.5px" ><span class="muted">0</span><span class="muted">3 meses</span><span class="muted">6 meses</span></div>
    <p class="sub" style="margin:10px 0 8px">${msg}</p>${e.avg_expense ? `<div class="list-item"><span class="grow">Tienes en efectivo y ahorros</span><b class="num">${M(e.liquid)}</b></div><div class="list-item"><span class="grow">Gastas al mes (promedio)</span><b class="num">${M(e.avg_expense)}</b></div>${e.need3 ? `<div class="list-item"><span class="grow">Te faltan para 3 meses</span><b class="num neg">${M(e.need3)}</b></div>` : ''}${e.need6 ? `<div class="list-item"><span class="grow">Te faltan para 6 meses</span><b class="num">${M(e.need6)}</b></div>` : ''}` : ''}</div></div>`;
}
