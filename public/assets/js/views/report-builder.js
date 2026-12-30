import { get, post, put, state, esc, icon, money, fmtDate, monthLabel, toast, modal, formData, empty } from '../core.js';
import { barChart, lineChart, donutBlock, stackedArea, treemap, PALETTE } from '../charts.js';
import { findings, findingsHTML } from './report-insights.js';
import { downloadPdf } from './schedules.js';

const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const RANGES = [['month', 'Este mes'], ['last_month', 'Mes pasado'], ['quarter', 'Este trimestre'], ['ytd', 'Este año'], ['last3', 'Últimos 3 meses'], ['last6', 'Últimos 6 meses'], ['last12', 'Últimos 12 meses'], ['last_year', 'Año pasado'], ['all', 'Todo'], ['custom', 'Personalizado']];
function rangeDates(k) {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  return { month: [iso(new Date(y, m, 1)), iso(n)], last_month: [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))], quarter: [iso(new Date(y, Math.floor(m / 3) * 3, 1)), iso(n)], ytd: [`${y}-01-01`, iso(n)], last3: [iso(new Date(y, m - 2, 1)), iso(n)], last6: [iso(new Date(y, m - 5, 1)), iso(n)], last12: [iso(new Date(y, m - 11, 1)), iso(n)], last_year: [`${y - 1}-01-01`, `${y - 1}-12-31`], all: ['2000-01-01', iso(n)] }[k];
}
const GROUPS = [['category', 'Categoría'], ['subcategory', 'Subcategoría'], ['payee', 'Beneficiario / comercio'], ['account', 'Cuenta'], ['tag', 'Etiqueta'], ['month', 'Mes'], ['quarter', 'Trimestre'], ['year', 'Año']];
const CHARTS = [['bars', 'Barras', 'bar-chart-3'], ['columns', 'Columnas', 'bar-chart-3'], ['line', 'Línea', 'trending-up'], ['stacked', 'Área apilada', 'activity'], ['donut', 'Dona', 'pie-chart'], ['treemap', 'Mapa', 'layout-dashboard'], ['table', 'Tabla', 'file-text']];
const METRICS = [['sum', 'Total en dólares'], ['count', 'Número de transacciones'], ['avg', 'Promedio por transacción']];
const PRESETS = [
  { n: 'Gasto por categoría', c: { flow: 'expense', group: 'category', range: 'last12', chart: 'bars', cmp: 'none' } },
  { n: 'Gasto: este mes vs. mes pasado', c: { flow: 'expense', group: 'category', range: 'month', chart: 'columns', cmp: 'prev' } },
  { n: 'Gasto vs. mismo período del año pasado', c: { flow: 'expense', group: 'category', range: 'ytd', chart: 'columns', cmp: 'year' } },
  { n: 'Comercios donde más gastas', c: { flow: 'expense', group: 'payee', range: 'last12', chart: 'bars', top: 15, cmp: 'none' } },
  { n: 'Evolución mensual por categoría', c: { flow: 'expense', group: 'category', range: 'last12', chart: 'stacked', top: 6, cmp: 'none' } },
  { n: 'Ingresos por fuente', c: { flow: 'income', group: 'category', range: 'last12', chart: 'donut', cmp: 'none' } },
  { n: 'Neto mensual (ingresos − gastos)', c: { flow: 'both', group: 'month', range: 'last12', chart: 'columns', cmp: 'none' } },
  { n: 'Gasto por cuenta', c: { flow: 'expense', group: 'account', range: 'last6', chart: 'donut', cmp: 'none' } },
];
const defCfg = () => ({ metric: 'sum', flow: 'expense', group: 'category', range: 'last12', from: '', to: '', chart: 'bars', top: 10, sort: 'value', cmp: 'none', cfrom: '', cto: '', account_ids: [], category_ids: [], text: '', tags: '', min: '', max: '', include_transfers: false });
const TIME = ['month', 'quarter', 'year'];

export async function renderBuilder(el, cfg, saved) {
  const f = { ...defCfg(), ...(cfg || {}) }; let name = saved?.name || '', id = saved?.id || null, r = null, seq = 0, timer = null;
  if (f.range !== 'custom') [f.from, f.to] = rangeDates(f.range) || rangeDates('last12');
  const cats = state.categories.filter((c) => !c.parent_id), accts = state.accounts.filter((a) => !a.closed);
  const mname = () => ({ sum: f.flow === 'income' ? 'Ingresos' : f.flow === 'both' ? 'Neto' : 'Gastos', count: 'Transacciones', avg: 'Promedio por transacción' }[f.metric]);
  const fmtV = (v, o) => (f.metric === 'count' ? String(v) : money(v, o ?? { round: Math.abs(v) >= 10000 }));
  const payload = () => ({ metric: f.metric, flow: f.flow, group: f.group, from: f.from, to: f.to, detail: 0, account_ids: f.account_ids, category_ids: f.category_ids, text: f.text, tags: String(f.tags || '').split(',').map((x) => x.trim()).filter(Boolean), min: f.min === '' ? '' : Math.round(parseFloat(f.min) * 100), max: f.max === '' ? '' : Math.round(parseFloat(f.max) * 100), include_transfers: f.include_transfers, ...(f.cmp !== 'none' ? { compare: true, compare_mode: f.cmp, compare_from: f.cfrom, compare_to: f.cto } : {}) });
  const sel = (key, opts, extra = '') => `<select class="input" data-k="${key}" ${extra}>${opts.map(([v, l]) => `<option value="${v}" ${String(f[key]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const frame = () => {
    el.innerHTML = `<div class="page-head"><div style="display:flex;gap:12px;align-items:center"><a class="btn icon-only" href="#/reports" title="Volver">${icon('chevron-left')}</a><div><h1>${esc(name || 'Constructor de informes')}</h1><p>Elige qué medir, cómo agrupar y comparar. La vista previa se actualiza sola.</p></div></div>
      <div class="actions"><button class="btn" id="pdf">${icon('file-text', 'sm')} PDF</button><button class="btn" id="csv">${icon('download', 'sm')} CSV</button><button class="btn" id="prt">${icon('printer', 'sm')} Imprimir</button><button class="btn primary" id="sv">${icon('check', 'sm')} ${id ? 'Guardar cambios' : 'Guardar plantilla'}</button></div></div>
    <div class="rb"><aside class="rb-cfg"><details class="rb-m" open><summary class="btn rb-tg">${icon('settings', 'sm')} Configuración</summary><div class="card pad rb-pan">
      <div class="rb-sec"><div class="label">Plantillas rápidas</div><select class="input" id="pre"><option value="">Elegir una plantilla…</option>${PRESETS.map((p, i) => `<option value="${i}">${p.n}</option>`).join('')}</select></div>
      <div class="rb-sec"><div class="label">Qué medir</div><div class="tabs" id="flow">${[['expense', 'Gastos'], ['income', 'Ingresos'], ['both', 'Neto']].map(([k, l]) => `<button type="button" data-flow="${k}" class="${f.flow === k ? 'active' : ''}">${l}</button>`).join('')}</div><div style="margin-top:8px">${sel('metric', METRICS)}</div></div>
      <div class="rb-sec"><div class="label">Agrupar por</div>${sel('group', GROUPS)}</div>
      <div class="rb-sec"><div class="label">Período</div>${sel('range', RANGES)}<div class="actions" style="gap:6px;margin-top:8px;${f.range === 'custom' ? '' : 'display:none'}" id="cust"><input class="input" type="date" data-k="from" value="${f.from}"><input class="input" type="date" data-k="to" value="${f.to}"></div></div>
      <div class="rb-sec"><div class="label">Comparar con</div>${sel('cmp', [['none', 'Sin comparación'], ['prev', 'Período anterior (misma duración)'], ['year', 'Mismo período del año pasado'], ['custom', 'Otro rango…']])}<div class="actions" style="gap:6px;margin-top:8px;${f.cmp === 'custom' ? '' : 'display:none'}" id="ccust"><input class="input" type="date" data-k="cfrom" value="${f.cfrom}"><input class="input" type="date" data-k="cto" value="${f.cto}"></div></div>
      <div class="rb-sec"><div class="label">Gráfico</div><div class="rb-ch">${CHARTS.map(([k, l, ic]) => `<button type="button" data-chart="${k}" class="${f.chart === k ? 'on' : ''}" title="${l}">${icon(ic, 'sm')}<span>${l}</span></button>`).join('')}</div>
        <div class="row c2" style="margin-top:8px"><label class="field" style="margin:0"><span>Mostrar</span>${sel('top', [[5, 'Top 5'], [8, 'Top 8'], [10, 'Top 10'], [15, 'Top 15'], [25, 'Top 25'], [999, 'Todos']])}</label><label class="field" style="margin:0"><span>Ordenar</span>${sel('sort', [['value', 'Por valor'], ['name', 'Por nombre'], ['change', 'Por cambio']])}</label></div></div>
      <details class="rb-sec"><summary class="label" style="cursor:pointer">Filtros ${filterCount() ? `<span class="chip">${filterCount()}</span>` : ''}</summary><div style="margin-top:8px">
        <label class="field"><span>Beneficiario o nota contiene</span><input class="input" data-k="text" value="${esc(f.text)}" placeholder="Separa con | para varios"></label><label class="field"><span>Etiquetas</span><input class="input" data-k="tags" value="${esc(f.tags)}"></label>
        <div class="row c2"><label class="field"><span>Mínimo $</span><input class="input num" data-k="min" value="${f.min}"></label><label class="field"><span>Máximo $</span><input class="input num" data-k="max" value="${f.max}"></label></div>
        <div class="label">Cuentas</div><div class="rb-lst">${accts.map((a) => `<label><input type="checkbox" data-acc="${a.id}" ${f.account_ids.includes(a.id) ? 'checked' : ''}> ${esc(a.name)}</label>`).join('')}</div>
        <div class="label" style="margin-top:8px">Categorías</div><div class="rb-lst">${cats.map((c) => `<label><input type="checkbox" data-cat="${c.id}" ${f.category_ids.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>
        <label style="display:flex;gap:6px;margin-top:8px"><input type="checkbox" data-k="include_transfers" ${f.include_transfers ? 'checked' : ''}> Incluir transferencias</label></div></details>
    </div></details></aside><section class="rb-out" id="out"><div class="loading"><div class="spinner"></div></div></section></div>`;
    bind();
  };
  const filterCount = () => (f.account_ids.length ? 1 : 0) + (f.category_ids.length ? 1 : 0) + (f.text ? 1 : 0) + (f.tags ? 1 : 0) + (f.min !== '' ? 1 : 0) + (f.max !== '' ? 1 : 0) + (f.include_transfers ? 1 : 0);
  const later = () => { clearTimeout(timer); timer = setTimeout(load, 220); };
  const bind = () => {
    el.querySelectorAll('[data-k]').forEach((i) => {
      const k = i.dataset.k; i.onchange = () => {
        f[k] = i.type === 'checkbox' ? i.checked : i.value; if (['top'].includes(k)) f[k] = +i.value;
        if (k === 'range') { if (f.range !== 'custom') [f.from, f.to] = rangeDates(f.range); el.querySelector('#cust').style.display = f.range === 'custom' ? 'flex' : 'none'; el.querySelectorAll('#cust input').forEach((x, n) => (x.value = n ? f.to : f.from)); }
        if (k === 'from' || k === 'to') { f.range = 'custom'; el.querySelector('[data-k=range]').value = 'custom'; }
        if (k === 'cmp') el.querySelector('#ccust').style.display = f.cmp === 'custom' ? 'flex' : 'none';
        if ((k === 'cmp' && f.cmp === 'custom' && !f.cfrom) ) { const d = new Date(f.from + 'T00:00'), e = new Date(f.to + 'T00:00'), span = e - d + 864e5; f.cto = iso(new Date(d - 864e5)); f.cfrom = iso(new Date(d - span)); el.querySelectorAll('#ccust input').forEach((x, n) => (x.value = n ? f.cto : f.cfrom)); }
        if (k === 'group' && TIME.includes(f.group) && ['stacked', 'donut'].includes(f.chart)) { f.chart = 'columns'; paintCharts(); }
        if (k === 'group' && TIME.includes(f.group)) f.sort = 'name';
        later();
      };
    });
    el.querySelectorAll('[data-flow]').forEach((b) => (b.onclick = () => { f.flow = b.dataset.flow; el.querySelectorAll('[data-flow]').forEach((x) => x.classList.toggle('active', x === b)); later(); }));
    el.querySelectorAll('[data-chart]').forEach((b) => (b.onclick = () => { f.chart = b.dataset.chart; paintCharts(); draw(); }));
    el.querySelectorAll('[data-acc]').forEach((c) => (c.onchange = () => { const v = +c.dataset.acc; f.account_ids = c.checked ? [...f.account_ids, v] : f.account_ids.filter((x) => x !== v); later(); }));
    el.querySelectorAll('[data-cat]').forEach((c) => (c.onchange = () => { const v = +c.dataset.cat; f.category_ids = c.checked ? [...f.category_ids, v] : f.category_ids.filter((x) => x !== v); later(); }));
    el.querySelector('#pre').onchange = (e) => { if (e.target.value === '') return; Object.assign(f, defCfg(), PRESETS[+e.target.value].c); [f.from, f.to] = rangeDates(f.range); name = name || ''; frame(); load(); };
    el.querySelector('#pdf').onclick = (e) => downloadPdf({ kind: 'builder', cfg: f, title: name }, e.currentTarget); el.querySelector('#csv').onclick = csv; el.querySelector('#prt').onclick = () => print(); el.querySelector('#sv').onclick = save;
  };
  const paintCharts = () => el.querySelectorAll('[data-chart]').forEach((b) => b.classList.toggle('on', b.dataset.chart === f.chart));
  const csv = () => { if (!r) return; const T = table(); const rows = [T.head, ...T.rows.map((x) => x.csv)]; const blob = new Blob(['\ufeff' + rows.map((x) => x.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'finplanner-informe.csv'; a.click(); };
  const save = () => {
    const m = modal({ title: id ? 'Guardar cambios' : 'Guardar plantilla', body: `<form id="sf"><label class="field"><span>Nombre del informe</span><input class="input" name="name" value="${esc(name)}" placeholder="Ej.: Gasto por categoría vs. año pasado" required></label><p class="hint">Se guarda toda la configuración. Al abrirla siempre se calcula con tus datos más recientes.</p></form>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ok">Guardar</button>' });
    m.$('#ok').onclick = async () => { const n = formData(m.$('#sf')).name?.trim(); if (!n) return; const body = { name: n, config: JSON.stringify({ builder: 1, cfg: f }) }; try { if (id) await put('/saved-reports/' + id, body); else { const x = await post('/saved-reports', body); id = x.id; } name = n; m.close(); toast('Informe guardado'); el.querySelector('h1').textContent = n; el.querySelector('#sv').lastChild.textContent = ' Guardar cambios'; } catch (e) { toast(e.message, 'error'); } };
  };
  /* ---------- datos para mostrar ---------- */
  const items = () => {
    const prevBy = Object.fromEntries((r.prev?.rows || []).map((x) => [x.key, x])), seen = new Set(); let list = r.rows.filter((x) => x.value !== 0 || prevBy[x.key]).map((x, i) => { seen.add(x.key); const p = prevBy[x.key]; return { key: x.key, label: x.label, color: x.color, value: x.value, count: x.count, prev: p ? p.value : r.prev ? 0 : null }; });
    if (r.prev) for (const p of r.prev.rows) if (!seen.has(p.key) && p.value) list.push({ key: p.key, label: p.label, color: p.color, value: 0, count: 0, prev: p.value });
    const time = TIME.includes(f.group); const abs = (x) => Math.abs(x.value);
    if (f.sort === 'name' || time) list.sort((a, b) => String(a.key).localeCompare(String(b.key), 'es')); else if (f.sort === 'change' && r.prev) list.sort((a, b) => Math.abs(b.value - (b.prev || 0)) - Math.abs(a.value - (a.prev || 0))); else list.sort((a, b) => abs(b) - abs(a));
    list.forEach((x, i) => { if (!x.color || /^#9(4a3b8|ca3af)$/i.test(x.color)) x.color = PALETTE[i % PALETTE.length]; });
    return list;
  };
  const shown = (all) => { if (TIME.includes(f.group) || f.top >= all.length) return all; const top = all.slice(0, f.top), rest = all.slice(f.top); if (f.metric !== 'sum') return top; const o = { key: '__o', label: `Otros (${rest.length})`, color: '#94a3b8', value: rest.reduce((s, x) => s + x.value, 0), count: rest.reduce((s, x) => s + x.count, 0), prev: r.prev ? rest.reduce((s, x) => s + (x.prev || 0), 0) : null }; return [...top, o]; };
  const delta = (a, b, inv) => { if (b === null || b === undefined) return ''; const d = a - b, p = b ? Math.round((d / Math.abs(b)) * 100) : null; if (!d) return '<span class="muted">=</span>'; const bad = (d > 0) !== (f.flow === 'income' || f.flow === 'both') ? !inv : !!inv; return `<span class="chip ${bad ? 'neg' : 'pos'}">${d > 0 ? '▲' : '▼'} ${p === null ? 'nuevo' : Math.abs(p) + '%'}</span>`; };
  const table = () => {
    const L = items(), tot = L.reduce((s, x) => s + x.value, 0) || 1; const grp = GROUPS.find((g) => g[0] === f.group)[1], cmp = !!r.prev;
    return { head: [grp, 'Transacciones', mname(), '%', ...(cmp ? ['Comparación', 'Diferencia', 'Variación %'] : [])],
      rows: L.map((x) => ({ x, csv: [x.label, x.count, f.metric === 'count' ? x.value : x.value / 100, f.metric === 'sum' ? Math.round((x.value / tot) * 1000) / 10 : '', ...(cmp ? [f.metric === 'count' ? x.prev : x.prev / 100, f.metric === 'count' ? x.value - x.prev : (x.value - x.prev) / 100, x.prev ? Math.round(((x.value - x.prev) / Math.abs(x.prev)) * 100) : ''] : [])] })), tot, cmp, grp };
  };
  const monthsLabels = () => r.months.map((m) => monthLabel(m));
  const chartHTML = (all) => {
    const L = shown(all), cmp = !!r.prev, color = f.flow === 'income' ? '#12935b' : f.flow === 'both' ? '#4f46e5' : '#6366f1';
    if (!L.length) return empty('bar-chart-3', 'Sin datos', 'No hay transacciones con esta configuración. Cambia el período o limpia los filtros.');
    const prevLabel = r.prev ? `${fmtDate(r.prev.from, { month: 'short', year: 'numeric' })} – ${fmtDate(r.prev.to, { month: 'short', year: 'numeric' })}` : '';
    const legend = cmp ? `<div class="legend" style="margin-bottom:8px"><span><i class="dot" style="background:${color}"></i> ${fmtDate(f.from, { month: 'short', year: 'numeric' })} – ${fmtDate(f.to, { month: 'short', year: 'numeric' })}</span> <span><i class="dot" style="background:#cbd5e1"></i> ${prevLabel}</span></div>` : '';
    if (f.chart === 'table') return '';
    if (f.chart === 'bars') { const mx = Math.max(1, ...L.map((x) => Math.max(Math.abs(x.value), Math.abs(x.prev || 0)))); return legend + L.map((x) => `<div class="rb-bar"><span class="ellipsis" title="${esc(x.label)}">${esc(x.label)}</span><div>${`<div class="rb-b" style="width:${(Math.abs(x.value) / mx) * 100}%;background:${x.color}"></div>`}${cmp ? `<div class="rb-b" style="width:${(Math.abs(x.prev || 0) / mx) * 100}%;background:#cbd5e1;height:6px;margin-top:3px"></div>` : ''}</div><b class="num">${fmtV(x.value)}</b></div>`).join(''); }
    if (f.chart === 'columns') return legend + barChart({ labels: L.map((x) => (x.label.length > 12 && L.length > 7 ? x.label.slice(0, 11) + '…' : x.label)), series: [{ name: cmp ? 'Actual' : mname(), color, values: L.map((x) => Math.max(0, x.value)) }, ...(cmp ? [{ name: 'Comparación', color: '#cbd5e1', values: L.map((x) => Math.max(0, x.prev || 0)) }] : [])], height: 280, tipFmt: (v) => fmtV(v, { round: false }), axisFmt: f.metric === 'count' ? (v) => String(Math.round(v)) : null });
    if (f.chart === 'line') { const key = f.flow === 'income' ? 'income' : f.flow === 'both' ? 'net' : 'expense', val = (t) => (key === 'net' ? t.income - t.expense : t[key]), cur = r.timeline.map(val); const ser = [{ name: 'Actual', color, values: cur }]; if (cmp && r.prev.timeline) { const pv = r.prev.timeline.map(val); ser.push({ name: 'Comparación', color: '#94a3b8', values: cur.map((_, i) => pv[i] ?? 0) }); }
      return legend + (cur.length > 1 ? lineChart({ labels: monthsLabels(), series: ser, height: 280, area: true }) : '<div class="sub">Elige un período de al menos 2 meses para ver la evolución.</div>') + (f.metric !== 'sum' ? '<div class="hint">La línea muestra el total en dólares por mes.</div>' : ''); }
    if (f.chart === 'stacked') { if (TIME.includes(f.group) || !r.matrix.length) return '<div class="sub">El área apilada necesita agrupar por categoría, comercio, cuenta o etiqueta.</div>'; const top = r.matrix.slice(0, Math.min(f.top, 10)), rest = r.matrix.slice(Math.min(f.top, 10));
      const ser = top.map((m, i) => ({ name: m.label, color: m.color || PALETTE[i % PALETTE.length], values: m.values.map((v) => Math.max(0, v)) })); if (rest.length) ser.push({ name: 'Otros', color: '#94a3b8', values: r.months.map((_, i) => rest.reduce((s, m) => s + Math.max(0, m.values[i]), 0)) });
      return stackedArea({ labels: monthsLabels(), series: ser, height: 300 }) + `<div class="legend" style="margin-top:8px">${ser.map((s) => `<span><i class="dot" style="background:${s.color}"></i> ${esc(s.name)}</span>`).join(' ')}</div>`; }
    if (f.chart === 'donut') return donutBlock(L.filter((x) => x.value > 0).map((x) => ({ name: x.label, value: x.value, color: x.color })), [mname(), fmtV(L.reduce((s, x) => s + Math.max(0, x.value), 0), { compact: true, round: true })], 12);
    if (f.chart === 'treemap') return treemap({ items: L.filter((x) => x.value > 0).map((x) => ({ name: x.label, value: x.value, color: x.color })) });
    return '';
  };
  const draw = () => {
    if (!r) return; const out = el.querySelector('#out'); const all = items(), T = table(), total = r.metric_total, cmp = !!r.prev, ptot = cmp ? r.prev.metric_total : null;
    const months = Math.max(1, r.months.length), top = all.find((x) => x.value) || null;
    const kpi = (l, v, s = '') => `<div class="card pad stat"><div class="label">${l}</div><div class="value num">${v}</div>${s ? `<div class="delta">${s}</div>` : ''}</div>`;
    const fi = f.metric === 'sum' ? findingsHTML(findings('breakdown', r, f, monthLabel)) : '';
    out.innerHTML = `<div class="grid g4 keep2" style="margin-bottom:16px">${kpi(mname(), fmtV(total), cmp ? `${delta(total, ptot, f.flow === 'expense')} vs. ${fmtV(ptot)}` : '')}${kpi('Transacciones', String(r.totals.count), cmp ? `${delta(r.totals.count, r.prev.totals.count, true)} vs. ${r.prev.totals.count}` : '')}${kpi(f.metric === 'sum' ? 'Promedio mensual' : 'Total en dólares', f.metric === 'sum' ? money(Math.round(total / months), { round: true }) : money(r.flow_total ?? (f.flow === 'income' ? r.totals.income : f.flow === 'both' ? r.totals.net : r.totals.expense), { round: true }))}${kpi('Mayor grupo', top ? esc(top.label) : '—', top ? fmtV(top.value) : '')}</div>${fi}
      ${f.chart === 'table' ? '' : `<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>${esc(mname())} por ${esc(T.grp.toLowerCase())}</h2><span class="muted" style="font-size:12.5px">${fmtDate(f.from)} – ${fmtDate(f.to)}</span></div><div class="card-body">${chartHTML(all)}</div></div>`}
      <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>${esc(T.grp)}</th><th class="r">Transacc.</th><th class="r">${esc(mname())}</th><th class="r">%</th>${cmp ? '<th class="r">Comparación</th><th class="r">Diferencia</th><th class="r">Var.</th>' : ''}</tr></thead><tbody>${T.rows.map(({ x }) => `<tr><td><i class="dot" style="background:${x.color}"></i> ${esc(x.label)}</td><td class="r">${x.count}</td><td class="r num">${fmtV(x.value, { round: false })}</td><td class="r muted">${f.metric === 'sum' ? ((x.value / T.tot) * 100).toFixed(1) + '%' : ''}</td>${cmp ? `<td class="r num muted">${fmtV(x.prev, { round: false })}</td><td class="r num">${x.value - x.prev >= 0 ? '+' : '−'}${fmtV(Math.abs(x.value - x.prev), { round: false })}</td><td class="r">${delta(x.value, x.prev, f.flow === 'expense')}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;
  };
  const load = async () => {
    const my = ++seq; const out = el.querySelector('#out'); if (out && !r) out.innerHTML = '<div class="loading"><div class="spinner"></div></div>'; else out?.classList.add('rb-busy');
    try { const x = await post('/reports/run', payload()); if (my !== seq) return; r = x; draw(); } catch (e) { if (my === seq && out) out.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; } finally { el.querySelector('#out')?.classList.remove('rb-busy'); }
  };
  frame(); await load();
}
