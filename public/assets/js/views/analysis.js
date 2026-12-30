import { get, money, esc, icon, fmtDate, empty, loading, splitTabs } from '../core.js';
import { barChart, lineChart, treemap, waterfall, pareto, PALETTE } from '../charts.js';

const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const k = (c) => '$' + (Math.abs(c) >= 100000 ? (c / 100000).toFixed(1).replace('.0', '') + 'k' : Math.round(c / 100).toLocaleString('en-US'));
const tone = { pos: 'var(--pos)', neg: 'var(--neg)', info: 'var(--accent)' };
const tIcon = { pos: 'check', neg: 'alert-triangle', info: 'lightbulb' };

/** Flujo de dinero: ingresos → categorías de gasto + ahorro (estilo Sankey). */
function sankey(f) {
  const W = 1000, rows = [...f.cats.map((c) => ({ ...c })), ...(f.saved > 0 ? [{ name: 'Ahorro', color: '#16a34a', amount: f.saved }] : [])];
  const total = Math.max(f.income, rows.reduce((s, r) => s + r.amount, 0)) || 1, gap = 9, MIN = 28, base = 300;
  rows.forEach((r) => (r.h = Math.max(MIN, (r.amount / total) * base)));
  const H = rows.reduce((s, r) => s + r.h, 0) + gap * (rows.length - 1), lh = Math.min(H * 0.9, base), lTop = (H - lh) / 2, x0 = 170, x1 = 740; let y = 0, ly = 0, g = '';
  rows.forEach((r) => {
    const lhh = (r.amount / total) * lh, y0 = lTop + ly, mx = (x0 + x1) / 2;
    g += `<path d="M${x0} ${y0} C${mx} ${y0},${mx} ${y},${x1} ${y} L${x1} ${y + r.h} C${mx} ${y + r.h},${mx} ${y0 + lhh},${x0} ${y0 + lhh} Z" fill="${r.color}" opacity=".3"><title>${esc(r.name)}: ${money(r.amount)}</title></path>`;
    g += `<rect x="${x1}" y="${y}" width="10" height="${r.h}" rx="3" fill="${r.color}"/><text x="${x1 + 22}" y="${y + r.h / 2 - 2}" class="sk-n">${esc(r.name)}</text><text x="${x1 + 22}" y="${y + r.h / 2 + 15}" class="sk-v">${money(r.amount, { round: true })} · ${((r.amount / total) * 100).toFixed(0)}%</text>`;
    y += r.h + gap; ly += lhh;
  });
  g += `<rect x="${x0 - 12}" y="${lTop}" width="12" height="${lh}" rx="4" fill="var(--accent)"/><text x="${x0 - 24}" y="${lTop + lh / 2 - 2}" text-anchor="end" class="sk-n">Ingresos</text><text x="${x0 - 24}" y="${lTop + lh / 2 + 16}" text-anchor="end" class="sk-v">${money(f.income, { round: true })}</text>`;
  return `<svg class="chart sk" viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
}

/** Calendario de calor de los últimos 12 meses. */
function heatmap(heat) {
  const vals = heat.map((h) => h[1]).filter((v) => v > 0).sort((a, b) => a - b), q = (p) => vals[Math.floor(vals.length * p)] || 1, cuts = [q(0.25), q(0.5), q(0.75), q(0.93)];
  const first = new Date(heat[0][0] + 'T00:00:00'), pad = first.getDay(), cell = 15, gp = 3, weeks = Math.ceil((heat.length + pad) / 7), L = 30, T = 18, W = L + weeks * (cell + gp), H = T + 7 * (cell + gp);
  let g = DOW.map((d, i) => (i % 2 ? `<text x="0" y="${T + i * (cell + gp) + 11}" class="hm-l">${d}</text>` : '')).join(''), lastM = -1;
  heat.forEach(([d, v], i) => {
    const idx = i + pad, w = Math.floor(idx / 7), r = idx % 7, m = +d.slice(5, 7);
    if (r === 0 && m !== lastM && (+d.slice(8) <= 7 || i === 0)) { g += `<text x="${L + w * (cell + gp)}" y="10" class="hm-l">${MES[m - 1]}</text>`; lastM = m; }
    const lvl = v <= 0 ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : v <= cuts[3] ? 4 : 5;
    g += `<rect x="${L + w * (cell + gp)}" y="${T + r * (cell + gp)}" width="${cell}" height="${cell}" rx="3" class="hm hm${lvl}"><title>${fmtDate(d)} · ${money(v)}</title></rect>`;
  });
  return `<div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" width="100%" style="min-width:${Math.min(W, 760)}px;max-height:200px">${g}</svg></div><div class="hm-leg"><span>Menos</span>${[0, 1, 2, 3, 4, 5].map((l) => `<i class="hm hm${l}"></i>`).join('')}<span>Más</span></div>`;
}

const GREY = new Set(['#94a3b8', '#64748b', '#9ca3af', '', null, undefined]);
const colored = (cats) => cats.map((c, i) => ({ ...c, color: GREY.has(c.color) && c.name !== 'Otros' ? PALETTE[i % PALETTE.length] : c.color || '#94a3b8' }));
export async function render(el) {
  let months = +(localStorage.fp_an_m || 6);
  const draw = async () => {
    el.innerHTML = `<div class="page-head"><div><h1>Análisis</h1><p>Patrones, anomalías y proyecciones calculados con tu historial.</p></div><div class="actions"><div class="tabs">${[3, 6, 12].map((m) => `<button data-m="${m}" class="${months === m ? 'active' : ''}">${m} meses</button>`).join('')}</div></div></div><div id="an">${loading()}</div>`;
    el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { months = +b.dataset.m; localStorage.fp_an_m = months; draw(); }));
    const d = await get('/analysis?months=' + months); d.flow.cats = colored(d.flow.cats); const box = el.querySelector('#an');
    if (!d.heat.some((h) => h[1] > 0)) { box.innerHTML = `<div class="card">${empty('activity', 'Aún no hay datos para analizar', 'Importa o registra transacciones y aquí verás patrones, recurrentes y anomalías.')}</div>`; return; }
    const p = d.pace, diff = p.projected - p.avg_total, rates = d.sav.filter((s) => s.rate !== null), avgRate = rates.length ? rates.slice(-6).reduce((s, r) => s + r.rate, 0) / Math.min(6, rates.length) : 0;
    box.innerHTML = `
      <div class="card pad an-ins" style="margin-bottom:18px">${d.insights.map((i) => `<div class="an-i"><span style="background:color-mix(in srgb,${tone[i.tone]} 14%,transparent);color:${tone[i.tone]}">${icon(tIcon[i.tone], 'sm')}</span><div>${esc(i.text)}</div></div>`).join('') || '<div class="sub">Sin observaciones por ahora.</div>'}</div>
      <div class="grid g4" style="margin-bottom:18px">
        <div class="card stat pad"><div class="label">Ahorro (últimos ${months} meses)</div><div class="value num ${d.flow.saved >= 0 ? 'pos' : 'neg'}">${money(d.flow.saved, { round: true })}</div><div class="delta">Tasa ${d.flow.income ? ((d.flow.saved / d.flow.income) * 100).toFixed(1) : 0}% de tus ingresos</div></div>
        <div class="card stat pad"><div class="label">Cierre proyectado del mes</div><div class="value num ${diff > 0 ? 'neg' : 'pos'}">${money(p.projected, { round: true })}</div><div class="delta">${p.avg_total ? (diff > 0 ? '+' : '−') + money(Math.abs(diff), { round: true }) + ' vs. tu promedio' : 'Sin referencia previa'}</div></div>
        <div class="card stat pad"><div class="label">Pagos recurrentes</div><div class="value num">${money(d.subs_total.monthly, { round: true })}<span class="muted" style="font-size:13px;font-weight:500"> /mes</span></div><div class="delta">${d.subs.length} detectados · ${money(d.subs_total.annual, { round: true })} al año</div></div>
        <div class="card stat pad"><div class="label">Gastos inusuales</div><div class="value num ${d.anomalies.length ? 'neg' : 'pos'}">${d.anomalies.length}</div><div class="delta">${d.anomalies.length ? 'Revísalos abajo' : 'Todo dentro de lo normal'}</div></div>
      </div>
      <div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Flujo de dinero</h2><div class="sub">De dónde viene y a dónde va tu dinero · últimos ${months} meses</div></div></div><div class="card-body">${sankey(d.flow)}</div></div>
      <div class="grid g2" style="margin-bottom:18px">
        <div class="card"><div class="card-head"><div><h2>Ritmo de gasto del mes</h2><div class="sub">Acumulado hasta hoy (día ${p.day}) frente al promedio de los 3 meses anteriores · promedio al cierre ${money(p.avg_total, { round: true })}</div></div></div><div class="card-body">${lineChart({ labels: Array.from({ length: p.cur.length }, (_, i) => String(i + 1)), series: [{ name: 'Promedio', color: '#94a3b8', values: p.ref.slice(0, p.cur.length) }, { name: 'Este mes', color: '#4f46e5', values: p.cur }], height: 260, width: 640, area: false, labels2: null })}<div class="legend" style="margin-top:6px"><span><i style="background:#4f46e5"></i>Este mes</span><span><i style="background:#94a3b8"></i>Promedio</span></div></div></div>
        <div class="card"><div class="card-head"><div><h2>Tasa de ahorro mensual</h2><div class="sub">Promedio 12 meses: ${avgRate.toFixed(1)}%</div></div></div><div class="card-body">${barChart({ labels: d.sav.map((s) => MES[+s.month.slice(5) - 1]), series: [{ name: 'Tasa %', values: d.sav.map((s) => Math.max(0, s.rate || 0)), colors: d.sav.map((s) => ((s.rate || 0) >= 20 ? '#16a34a' : (s.rate || 0) >= 10 ? '#f59e0b' : '#dc2626')) }], height: 260, width: 640, tipFmt: (v) => v.toFixed(1) + '%', axisFmt: (v) => Math.round(v) + '%' })}</div></div>
      </div>
      <div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Calendario de gastos</h2><div class="sub">Cada cuadro es un día; más oscuro = más gasto</div></div></div><div class="card-body">${heatmap(d.heat)}</div></div>
      <div class="grid g2" style="margin-bottom:18px">
        <div class="card"><div class="card-head"><div><h2>Gasto por día de la semana</h2><div class="sub">Promedio por día · últimos 12 meses</div></div></div><div class="card-body">${barChart({ labels: DOW, series: [{ name: 'Promedio', values: d.dow.map((x) => x.avg), color: '#6366f1' }], height: 240, width: 640 })}</div></div>
        <div class="card"><div class="card-head"><div><h2>Este año vs. el anterior</h2><div class="sub">Gasto mensual</div></div></div><div class="card-body">${barChart({ labels: MES, series: [{ name: 'Año anterior', values: d.yoy.map((x) => x.prev), color: '#cbd5e1' }, { name: 'Este año', values: d.yoy.map((x) => x.cur || 0), color: '#4f46e5' }], height: 240, width: 640 })}<div class="legend" style="margin-top:6px"><span><i style="background:#4f46e5"></i>Este año</span><span><i style="background:#cbd5e1"></i>Año anterior</span></div></div></div>
      </div>
      <div class="grid g2" style="margin-bottom:18px">
        <div class="card"><div class="card-head"><div><h2>Gastos inusuales</h2><div class="sub">Categorías por encima de lo normal y cobros atípicos</div></div></div><div class="card-body">${d.anomalies.length ? d.anomalies.map((a) => `<div class="list-item"><div class="an-dot" style="background:${a.color || 'var(--neg)'}"></div><div class="grow"><b>${esc(a.name)}</b><div class="cell-sub">${a.type === 'category' ? 'Este mes va a ' + a.ratio + '× su promedio (' + money(a.usual, { round: true }) + ')' : esc(a.category) + ' · ' + fmtDate(a.date) + ' · ' + a.ratio + '× lo habitual'}</div></div><b class="num neg">${money(a.amount)}</b></div>`).join('') : '<div class="sub" style="padding:18px 0">No se detectó nada fuera de lo normal. 👌</div>'}</div></div>
        <div class="card"><div class="card-head"><div><h2>Tendencias por categoría</h2><div class="sub">Últimos 3 meses vs. los 3 anteriores (promedio mensual)</div></div></div><div class="card-body">${d.trend.map((t) => `<div class="list-item"><div class="an-dot" style="background:${t.color}"></div><div class="grow"><b>${esc(t.name)}</b><div class="cell-sub">${money(t.before, { round: true })} → ${money(t.recent, { round: true })}</div></div><span class="chip ${t.delta > 0 ? 'neg' : 'pos'}">${t.change === null ? 'nuevo' : (t.change > 0 ? '+' : '') + t.change + '%'}</span></div>`).join('') || '<div class="sub">Aún no hay suficiente historial.</div>'}</div></div>
      </div>
      <div class="grid g-main" style="margin-bottom:18px;align-items:start">
        <div class="card"><div class="card-head"><div><h2>Pagos recurrentes detectados</h2><div class="sub">Calculados con tu historial de transacciones</div></div></div>${d.subs.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Pago</th><th>Frecuencia</th><th class="r">Monto</th><th class="r">Al año</th><th class="hide-m">Próximo</th></tr></thead><tbody>${d.subs.map((s) => `<tr><td><b>${esc(s.name)}</b><div class="cell-sub">${esc(s.category)} · ${s.count} cobros</div></td><td>${s.period}</td><td class="r num">${money(s.amount)} ${s.change > 3 ? `<span class="chip neg" title="Subió en el último cobro">▲ ${s.change}%</span>` : ''}</td><td class="r num"><b>${money(s.annual, { round: true })}</b></td><td class="hide-m sub">${fmtDate(s.next)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card-body sub">No se detectaron pagos recurrentes todavía.</div>'}</div>
        <div class="card"><div class="card-head"><div><h2>Comercios principales</h2><div class="sub">Últimos ${months} meses</div></div></div><div class="card-body">${d.merchants.map((m) => { const ch = m.prev > 0 ? ((m.total - m.prev) / m.prev) * 100 : null; return `<div class="list-item"><div class="grow"><b class="ellipsis">${esc(m.name)}</b><div class="cell-sub">${m.count} compras · promedio ${money(m.avg, { round: true })}</div></div><div style="text-align:right"><b class="num">${money(m.total, { round: true })}</b>${ch !== null && Math.abs(ch) >= 10 ? `<div class="cell-sub ${ch > 0 ? 'neg' : 'pos'}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(0)}%</div>` : ''}</div></div>`; }).join('')}</div></div>
      </div>
      <div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Mapa de gastos</h2><div class="sub">El tamaño de cada bloque es su peso en tu gasto · últimos ${months} meses</div></div></div><div class="card-body">${treemap({ items: d.flow.cats.map((c) => ({ name: c.name, value: c.amount, color: c.color })), height: 340 })}</div></div>
      <div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Cascada del periodo</h2><div class="sub">Ingresos menos cada categoría principal hasta llegar a lo que ahorraste</div></div></div><div class="card-body">${(() => { const top = d.flow.cats.slice(0, 7), other = d.flow.cats.slice(7).reduce((s, c) => s + c.amount, 0); return waterfall({ steps: [{ label: 'Ingresos', value: d.flow.income, kind: 'total', color: '#6366f1' }, ...top.map((c) => ({ label: c.name, value: -c.amount, kind: 'delta', color: c.color })), ...(other > 0 ? [{ label: 'Otras', value: -other, kind: 'delta', color: '#94a3b8' }] : []), { label: 'Ahorro', value: d.flow.saved, kind: 'total', color: d.flow.saved >= 0 ? '#16a34a' : '#e11d48' }] }); })()}</div></div>
      ${(() => { const pr = pareto({ items: d.flow.cats.map((c) => ({ name: c.name, value: c.amount, color: c.color })) }); return pr ? `<div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Dónde se concentra el gasto (Pareto)</h2><div class="sub">${pr.n80} de ${pr.total} categorías explican el 80% de tu gasto: ahí está tu mayor oportunidad de ahorro</div></div></div><div class="card-body">${pr.svg}</div></div>` : ''; })()}`;
    const c = [...box.children]; splitTabs(box, 'analysis', [['Resumen', [c[0], c[1], c[2], c[3]]], ['Patrones', [c[4], c[5]]], ['Detalle', [c[6], c[7]]], ['Visual', [c[8], c[9], c[10]]]]);
  };
  await draw();
}
