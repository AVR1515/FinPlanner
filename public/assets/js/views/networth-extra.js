import { esc, money, fmtDate } from '../core.js';
import { lineChart, stackedArea, PALETTE } from '../charts.js';
import { typeLabel } from '../core.js';

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ASSET_T = ['checking', 'cash', 'savings', 'investment', 'retirement', 'asset'], DEBT_T = ['credit', 'loan', 'mortgage', 'liability'];

/** Serie mensual: último punto de cada mes. */
function monthly(h) { const m = new Map(); for (const x of h) m.set(x.date.slice(0, 7), x); return [...m.values()]; }
function regress(ys) { const n = ys.length, xs = ys.map((_, i) => i), mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n; let num = 0, den = 0, ss = 0; ys.forEach((y, i) => { num += (i - mx) * (y - my); den += (i - mx) ** 2; }); const b = den ? num / den : 0, a = my - b * mx; ys.forEach((y, i) => (ss += (y - (a + b * i)) ** 2)); return { a, b, sd: Math.sqrt(ss / Math.max(1, n - 2)) }; }

export function renderExtra(host, d) {
  const M = monthly(d.history); if (M.length < 3) { host.innerHTML = ''; return; }
  const lbl = (x) => MES[+x.date.slice(5, 7) - 1] + ' ' + x.date.slice(2, 4), net = (x) => x.assets - x.liabilities, last = M[M.length - 1];
  const at = (k) => M[Math.max(0, M.length - 1 - k)], chg = (k) => net(last) - net(at(k));
  const kpi = (t, v, sub, cls = '') => `<div class="card stat pad"><div class="label">${t}</div><div class="value num ${cls}">${v}</div><div class="delta">${sub}</div></div>`;
  const deltas = M.slice(1).map((x, i) => ({ m: x.date.slice(0, 7), v: net(x) - net(M[i]) })), best = deltas.reduce((a, b) => (b.v > a.v ? b : a)), worst = deltas.reduce((a, b) => (b.v < a.v ? b : a));
  const mlabel = (m) => MES[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
  // composición
  const used = (types) => types.filter((t) => M.some((x) => (x.parts?.[t] || 0) > 0)), aT = used(ASSET_T), dT = used(DEBT_T);
  const col = (t, i) => PALETTE[i % PALETTE.length];
  const aSeries = aT.map((t, i) => ({ name: typeLabel(t), color: col(t, i), values: M.map((x) => Math.max(0, x.parts?.[t] || 0)) })), dSeries = dT.map((t, i) => ({ name: typeLabel(t), color: PALETTE[(i + 4) % 10], values: M.map((x) => Math.max(0, x.parts?.[t] || 0)) }));
  const legend = (S) => `<div class="legend" style="margin-top:8px">${S.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
  // proyección con los últimos 12 meses
  const win = M.slice(-13), ys = win.map(net), r = regress(ys), H = 12, proj = [], hi = [], lo = [];
  for (let i = 0; i <= H; i++) { const k = win.length - 1 + i, v = r.a + r.b * k; proj.push(i === 0 ? ys[ys.length - 1] : v + (ys[ys.length - 1] - (r.a + r.b * (win.length - 1)))); const band = r.sd * Math.sqrt(1 + i / 6) * 1.2; hi.push(proj[i] + (i ? band : 0)); lo.push(proj[i] - (i ? band : 0)); }
  const futureLabels = Array.from({ length: H + 1 }, (_, i) => { const dt = new Date(+last.date.slice(0, 4), +last.date.slice(5, 7) - 1 + i, 1); return MES[dt.getMonth()] + ' ' + String(dt.getFullYear()).slice(2); });
  // hitos
  const marks = [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000].map((t) => t * 100), mil = marks.map((t) => { const x = M.find((p) => net(p) >= t); return x ? { t, date: x.date } : null; }).filter(Boolean);
  const nextM = marks.find((t) => t > net(last)), monthsTo = nextM && r.b > 0 ? Math.ceil((nextM - net(last)) / r.b) : null;
  const ydebt = M.slice(-13)[0].liabilities - last.liabilities;
  host.innerHTML = `
    <div class="grid g4" style="margin:18px 0">${kpi('Cambio en 1 mes', money(chg(1), { round: true, sign: true }), 'vs. mes anterior', chg(1) >= 0 ? 'pos' : 'neg')}${kpi('Cambio en 3 meses', money(chg(3), { round: true, sign: true }), (net(at(3)) ? (chg(3) / Math.abs(net(at(3)))) * 100 : 0).toFixed(1) + '%', chg(3) >= 0 ? 'pos' : 'neg')}${kpi('Cambio en 12 meses', money(chg(12), { round: true, sign: true }), (net(at(12)) ? (chg(12) / Math.abs(net(at(12)))) * 100 : 0).toFixed(1) + '%', chg(12) >= 0 ? 'pos' : 'neg')}${kpi('Deuda en 12 meses', money(-ydebt, { round: true, sign: true }), ydebt > 0 ? 'Estás reduciendo tu deuda' : 'La deuda subió', ydebt > 0 ? 'pos' : 'neg')}</div>
    <div class="grid g2" style="margin-bottom:18px">
      <div class="card"><div class="card-head"><div><h2>Composición de tus activos</h2><div class="sub">Cómo se reparten con el tiempo</div></div></div><div class="card-body">${aSeries.length ? stackedArea({ labels: M.map(lbl), series: aSeries, height: 260, width: 640 }) + legend(aSeries) : '<div class="sub">Sin activos.</div>'}</div></div>
      <div class="card"><div class="card-head"><div><h2>Composición de tu deuda</h2><div class="sub">Cuánto debes y en qué</div></div></div><div class="card-body">${dSeries.length ? stackedArea({ labels: M.map(lbl), series: dSeries, height: 260, width: 640 }) + legend(dSeries) : '<div class="sub">Sin deudas. 🎉</div>'}</div></div>
    </div>
    <div class="grid g2" style="margin-bottom:18px">
      <div class="card"><div class="card-head"><div><h2>Activos vs. deuda</h2><div class="sub">Dos líneas: la brecha es tu patrimonio neto</div></div></div><div class="card-body">${lineChart({ labels: M.map(lbl), series: [{ name: 'Activos', color: '#16a34a', values: M.map((x) => x.assets) }, { name: 'Deuda', color: '#dc2626', values: M.map((x) => x.liabilities) }], height: 260, width: 640, area: false })}<div class="legend" style="margin-top:8px"><span><i style="background:#16a34a"></i>Activos</span><span><i style="background:#dc2626"></i>Deuda</span></div></div></div>
      <div class="card"><div class="card-head"><div><h2>Proyección a 12 meses</h2><div class="sub">Si sigues al ritmo de los últimos 12 meses</div></div></div><div class="card-body"><div style="display:flex;gap:26px;flex-wrap:wrap;margin-bottom:10px"><div><div class="muted">Dentro de 12 meses</div><b class="num" style="font-size:22px">${money(proj[H], { round: true })}</b></div><div><div class="muted">Rango probable</div><b class="num">${money(lo[H], { round: true })} – ${money(hi[H], { round: true })}</b></div><div><div class="muted">Ritmo mensual</div><b class="num ${r.b >= 0 ? 'pos' : 'neg'}">${money(r.b, { round: true, sign: true })}</b></div></div>${lineChart({ labels: futureLabels, series: [{ name: 'Alto', color: '#c7d2fe', values: hi }, { name: 'Proyección', color: '#4f46e5', values: proj }, { name: 'Bajo', color: '#c7d2fe', values: lo }], height: 200, width: 640, area: false, zoom: true })}<p class="sub" style="margin-top:6px">Estimación lineal; no garantiza resultados.</p></div></div>
    </div>
    <div class="grid g2" style="margin-bottom:18px">
      <div class="card"><div class="card-head"><h2>Mejores y peores meses</h2></div><div class="card-body"><div class="list-item"><div class="grow"><b>Mejor mes</b><div class="cell-sub">${mlabel(best.m)}</div></div><b class="num pos">${money(best.v, { round: true, sign: true })}</b></div><div class="list-item"><div class="grow"><b>Peor mes</b><div class="cell-sub">${mlabel(worst.m)}</div></div><b class="num neg">${money(worst.v, { round: true, sign: true })}</b></div><div class="list-item"><div class="grow"><b>Cambio promedio mensual</b><div class="cell-sub">${deltas.length} meses analizados</div></div><b class="num ${r.b >= 0 ? 'pos' : 'neg'}">${money(deltas.reduce((s, x) => s + x.v, 0) / deltas.length, { round: true, sign: true })}</b></div></div></div>
      <div class="card"><div class="card-head"><h2>Hitos de patrimonio</h2></div><div class="card-body">${mil.length ? mil.map((x) => `<div class="list-item"><span class="chip pos">✓</span><div class="grow"><b>${money(x.t, { round: true })}</b></div><span class="sub">${fmtDate(x.date)}</span></div>`).join('') : '<div class="sub">Aún no alcanzas el primer hito ($1,000).</div>'}${nextM ? `<div class="list-item"><span class="chip">→</span><div class="grow"><b>Próximo: ${money(nextM, { round: true })}</b></div><span class="sub">${monthsTo ? 'en ~' + monthsTo + ' meses al ritmo actual' : 'sin ritmo positivo'}</span></div>` : ''}</div></div>
    </div>`;
}
