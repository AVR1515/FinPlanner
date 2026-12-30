import { get, post, put, del, state, esc, icon, money, moneyCls, fmtDate, monthLabel, empty, today, modal, toast, confirmBox, formData } from '../core.js';
import { renderAnnual } from './annual.js';
import { renderHousehold } from './household.js';
import { findings, findingsHTML } from './report-insights.js';
import { renderBuilder } from './report-builder.js';
import { render as renderSchedules } from './schedules.js';
import { renderTaxTags } from './taxtags.js';
import { renderMonthPdf } from './monthpdf.js';
import { donutBlock, barChart, lineChart, PALETTE } from '../charts.js';

/* ---------- Informes fijos: siempre disponibles y siempre actualizados ---------- */
const PRESETS = [
  { slug: 'spending', title: 'Gastos', desc: 'Dónde se va tu dinero', icon: 'wallet', color: '#6366f1', view: 'breakdown', cfg: { flow: 'expense', group: 'category', range: 'month', compare: true } },
  { slug: 'spending-summary', title: 'Resumen de gastos', desc: 'Tus gastos a lo largo del tiempo', icon: 'wallet', color: '#8b5cf6', view: 'matrix', cfg: { flow: 'expense', group: 'category', range: 'last12' } },
  { slug: 'income', title: 'Ingresos', desc: 'Rastrea tus fuentes de ingreso', icon: 'banknote', color: '#16a34a', view: 'breakdown', cfg: { flow: 'income', group: 'category', range: 'ytd', compare: true } },
  { slug: 'income-summary', title: 'Resumen de ingresos', desc: 'Tus ingresos a lo largo del tiempo', icon: 'banknote', color: '#22c55e', view: 'matrix', cfg: { flow: 'income', group: 'category', range: 'last12' } },
  { slug: 'income-expense', title: 'Ingresos y gastos', desc: 'Compara ingresos y gastos', icon: 'arrow-left-right', color: '#0ea5e9', view: 'incexp', cfg: { flow: 'both', group: 'month', range: 'last12' } },
  { slug: 'networth', title: 'Patrimonio', desc: 'Tu patrimonio neto en el tiempo', icon: 'landmark', color: '#a855f7', view: 'networth', cfg: { range: 'last12' } },
  { slug: 'month-pdf', title: 'Reporte mensual (PDF)', desc: 'Una página para guardar o imprimir', icon: 'file-text', color: '#ec4899', view: 'monthpdf', cfg: {} },
  { slug: 'schedules', title: 'Informes programados', desc: 'Recíbelos por correo con PDF', icon: 'mail', color: '#8b5cf6', view: 'schedules', cfg: {} },
  { slug: 'share', title: 'Compartir con la familia', desc: 'Enlace de solo lectura y accesos', icon: 'link', color: '#0ea5e9', view: 'share', cfg: {} },
  { slug: 'annual', title: 'Resumen anual', desc: 'Tu año completo y vs. el anterior', icon: 'calendar', color: '#f59e0b', view: 'annual', cfg: {} },
  { slug: 'tax-tags', title: 'Impuestos por etiquetas', desc: 'Deducciones marcadas y exportación', icon: 'tag', color: '#14b8a6', view: 'taxtags', cfg: {} },
  { slug: 'taxes', title: 'Impuestos', desc: 'Ingresos gravables y deducciones', icon: 'calculator', color: '#0d9488', view: 'taxes', cfg: { range: 'last_year' } },
  { slug: 'savings', title: 'Ahorros', desc: 'Tu progreso de ahorro en el tiempo', icon: 'piggy-bank', color: '#ef4444', view: 'savings', cfg: { flow: 'both', group: 'month', range: 'last12' } },
];
const SNAP = { slug: 'monthly', title: 'Resumen mensual', desc: 'Una instantánea de tus ingresos, gastos y metas del mes.', icon: 'calendar-clock', color: '#f97316', view: 'monthly', cfg: { range: 'month' } };
const RANGES = [['month', 'Este mes'], ['last_month', 'Mes pasado'], ['quarter', 'Este trimestre'], ['ytd', 'Este año'], ['last12', 'Últimos 12 meses'], ['last_year', 'Año pasado'], ['all', 'Todo'], ['custom', 'Personalizado']];
const GROUPS = [['category', 'Categoría'], ['subcategory', 'Subcategoría'], ['payee', 'Beneficiario'], ['tag', 'Etiqueta'], ['account', 'Cuenta'], ['month', 'Mes'], ['quarter', 'Trimestre'], ['year', 'Año'], ['none', 'Sin agrupar']];
const VIEWS = [['breakdown', 'Desglose (barras, dona, tabla)'], ['matrix', 'Resumen por mes (matriz)'], ['incexp', 'Ingresos vs. gastos'], ['savings', 'Ahorro']];
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
function rangeDates(k) {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  switch (k) {
    case 'month': return [iso(new Date(y, m, 1)), iso(n)];
    case 'last_month': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case 'quarter': return [iso(new Date(y, Math.floor(m / 3) * 3, 1)), iso(n)];
    case 'ytd': return [`${y}-01-01`, iso(n)];
    case 'last12': return [iso(new Date(y, m - 11, 1)), iso(n)];
    case 'last_year': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    case 'all': return ['2000-01-01', iso(n)];
  }
  return [`${y}-01-01`, iso(n)];
}
const defCfg = () => ({ flow: 'expense', group: 'category', range: 'ytd', from: '', to: '', account_ids: [], category_ids: [], tags: '', text: '', min: '', max: '', include_transfers: false, include_excluded: false, compare: false, chart: 'bars' });
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const diff = (a, b) => (b && a !== b ? `<span class="chip ${a > b ? 'neg' : 'pos'}">${a > b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))}%</span>` : '');
const kpi = (l, v, c = '', s = '') => `<div class="card pad stat"><div class="label">${l}</div><div class="value num ${c}">${v}</div>${s ? `<div class="delta">${s}</div>` : ''}</div>`;
const csvOut = (rows, name) => { const blob = new Blob(['\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.csv'; a.click(); };

export async function render(el, { sub }) {
  const [a, b] = [sub[0], sub[1]];
  if (!a) return home(el);
  if (a === 'month-pdf') return renderMonthPdf(el, b || '');
  if (a === 'schedules') return renderSchedules(el);
  if (a === 'builder') return renderBuilder(el, null, null);
  if (a === 'share') return renderHousehold(el);
  if (a === 'annual') return renderAnnual(el, b ? +b : new Date().getFullYear());
  if (a === 'tax-tags') return renderTaxTags(el, b ? +b : 0);
  if (a === 'new') return report(el, { title: 'Informe nuevo', view: 'breakdown', cfg: {}, custom: true, isNew: true });
  if (a === 'saved') { const list = await get('/saved-reports'); const s = list.find((x) => x.id == b); if (!s) return home(el); const c = JSON.parse(s.config || '{}'); if (c.builder) return renderBuilder(el, c.cfg, s); return report(el, { title: s.name, view: c.view || 'breakdown', cfg: c.cfg || {}, custom: true, id: s.id }); }
  const p = [...PRESETS, SNAP].find((x) => x.slug === a); if (!p) return home(el);
  return report(el, { title: p.title, view: p.view, cfg: p.cfg, desc: p.desc, preset: p });
}

async function home(el) {
  const saved = await get('/saved-reports');
  const card = (p) => `<a class="card pad" href="#/reports/${p.slug}" style="display:block;text-decoration:none;color:inherit"><span style="width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:${p.color}22;color:${p.color};margin-bottom:14px">${icon(p.icon)}</span><b>${p.title}</b><div class="sub" style="margin-top:2px">${p.desc}</div></a>`;
  el.innerHTML = `<div class="page-head"><div><h1>Informes</h1><p>Informes listos para usar, siempre actualizados con tus datos. Crea los tuyos con todos los filtros que necesites.</p></div><div class="actions"><a class="btn primary" href="#/reports/builder">${icon('plus', 'sm')} Crear informe</a></div></div>
    <div class="grid" style="grid-template-columns:1fr 300px;align-items:start"><div><h2 style="margin-bottom:12px">Informes estándar</h2><div class="grid g4 keep2" style="margin-bottom:18px">${PRESETS.filter((p) => p.slug !== 'share' || !state.household || state.household.role === 'admin').map(card).join('')}</div>
    <a class="card pad" href="#/reports/monthly" style="display:flex;gap:14px;align-items:center;text-decoration:none;color:inherit"><span style="width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:${SNAP.color}22;color:${SNAP.color}">${icon(SNAP.icon)}</span><div class="grow"><b>${SNAP.title}</b><div class="sub">${SNAP.desc}</div></div><span class="chip">Instantánea</span></a></div>
    <div class="card"><div class="card-head"><h2>Mis informes</h2></div><div class="card-body" style="padding-top:0">${saved.length ? saved.map((s) => `<div class="list-item"><a class="grow" href="#/reports/saved/${s.id}"><b>${esc(s.name)}</b><div class="cell-sub">${esc(((JSON.parse(s.config || '{}').cfg) || {}).range === 'custom' ? 'Rango personalizado' : (RANGES.find((r) => r[0] === (JSON.parse(s.config || '{}').cfg || {}).range) || ['', 'Personalizado'])[1])}</div></a><button class="btn ghost icon-only sm" data-del="${s.id}" title="Eliminar">${icon('trash-2', 'sm')}</button></div>`).join('') : '<p class="muted" style="padding:6px 0">Aún no has guardado informes propios. Usa “Crear informe” o guarda cualquier informe estándar con tus filtros.</p>'}</div></div></div>`;
  el.querySelectorAll('[data-del]').forEach((x) => (x.onclick = async () => { if (await confirmBox('¿Eliminar este informe guardado?')) { await del('/saved-reports/' + x.dataset.del); home(el); } }));
}

async function report(el, spec) {
  const f = { ...defCfg(), ...spec.cfg }; let view = spec.view, title = spec.title, id = spec.id, panel = !!spec.isNew, csvRows = [];
  if (f.range !== 'custom') [f.from, f.to] = rangeDates(f.range);
  if (spec.cfg.tags && Array.isArray(spec.cfg.tags)) f.tags = spec.cfg.tags.join(',');
  const cats = state.categories.filter((c) => !c.parent_id); const accts = state.accounts.filter((x) => !x.closed);
  const payload = () => ({ ...f, tags: String(f.tags || '').split(',').map((x) => x.trim()).filter(Boolean), min: f.min === '' ? '' : Math.round(parseFloat(f.min) * 100), max: f.max === '' ? '' : Math.round(parseFloat(f.max) * 100) });
  let lastR = null, lastN = null; const run = (extra = {}) => post('/reports/run', { ...payload(), ...extra }).then((r) => (lastR = r));
  const fixedFlow = !spec.custom && spec.preset && ['income-expense', 'savings'].includes(spec.preset.slug);
  const frame = () => {
    el.innerHTML = `<div class="page-head"><div style="display:flex;gap:12px;align-items:center"><a class="btn icon-only" href="#/reports" title="Volver">${icon('chevron-left')}</a><div><h1>${esc(title)}</h1>${spec.desc ? `<p>${spec.desc}</p>` : ''}</div></div><div class="actions"><button class="btn" id="csv">${icon('download', 'sm')} CSV</button><button class="btn" id="print">${icon('printer', 'sm')} Imprimir</button><button class="btn primary" id="save">${icon('check', 'sm')} ${id ? 'Guardar cambios' : 'Guardar informe'}</button></div></div>
      <div class="card pad" style="margin-bottom:16px;${view === 'monthly' ? 'display:none' : ''}"><div class="actions" style="gap:10px;flex-wrap:wrap">
        ${view !== 'monthly' && view !== 'networth' ? '' : ''}
        <select class="input" id="range" style="width:auto">${RANGES.map(([k, l]) => `<option value="${k}" ${f.range === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <input class="input" type="date" id="from" value="${f.from}" style="width:auto"><span class="muted">–</span><input class="input" type="date" id="to" value="${f.to}" style="width:auto">
        ${spec.custom && !['networth', 'taxes', 'monthly'].includes(view) ? `<select class="input" id="flow" style="width:auto">${[['expense', 'Gastos'], ['income', 'Ingresos'], ['both', 'Ingresos y gastos']].map(([k, l]) => `<option value="${k}" ${f.flow === k ? 'selected' : ''}>${l}</option>`).join('')}</select><select class="input" id="group" style="width:auto">${GROUPS.map(([k, l]) => `<option value="${k}" ${f.group === k ? 'selected' : ''}>Agrupar por ${l.toLowerCase()}</option>`).join('')}</select><select class="input" id="viewsel" style="width:auto">${VIEWS.map(([k, l]) => `<option value="${k}" ${view === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : view === 'breakdown' ? `<select class="input" id="group" style="width:auto">${GROUPS.filter((g) => !['none'].includes(g[0])).map(([k, l]) => `<option value="${k}" ${f.group === k ? 'selected' : ''}>Agrupar por ${l.toLowerCase()}</option>`).join('')}</select>` : ''}
        ${view === 'networth' || view === 'monthly' ? '' : `<button class="btn" id="fbtn">${icon('filter', 'sm')} Filtros${filterCount() ? ` <span class="chip">${filterCount()}</span>` : ''}</button>`}
      </div>
      <div id="fpanel" style="display:${panel ? 'block' : 'none'};margin-top:14px;border-top:1px solid var(--border);padding-top:14px">
        <div class="grid g3" style="align-items:start"><div><b>Cuentas</b><div style="max-height:150px;overflow:auto;margin-top:6px">${accts.map((x) => `<label style="display:flex;gap:6px;padding:2px 0"><input type="checkbox" data-acc="${x.id}" ${f.account_ids.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</div><div class="hint">Vacío = todas.</div></div>
        <div><b>Categorías</b><div style="max-height:150px;overflow:auto;margin-top:6px">${cats.map((x) => `<label style="display:flex;gap:6px;padding:2px 0"><input type="checkbox" data-cat="${x.id}" ${f.category_ids.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</div><div class="hint">Incluye sus subcategorías.</div></div>
        <div><label class="field"><span>Beneficiario o nota contiene</span><input class="input" id="text" value="${esc(f.text)}"></label><label class="field"><span>Etiquetas (separadas por coma)</span><input class="input" id="tags" value="${esc(f.tags)}"></label><div class="row c2"><label class="field"><span>Monto mín. ($)</span><input class="input num" id="min" value="${esc(f.min)}"></label><label class="field"><span>Monto máx. ($)</span><input class="input num" id="max" value="${esc(f.max)}"></label></div></div></div>
        <div class="actions" style="gap:18px;margin-top:6px"><label style="display:flex;gap:6px"><input type="checkbox" id="cmp" ${f.compare ? 'checked' : ''}> Comparar con el periodo anterior</label><label style="display:flex;gap:6px"><input type="checkbox" id="trf" ${f.include_transfers ? 'checked' : ''}> Incluir transferencias</label><label style="display:flex;gap:6px"><input type="checkbox" id="exc" ${f.include_excluded ? 'checked' : ''}> Incluir excluidas</label><button class="btn ghost sm" id="clear">Limpiar filtros</button></div></div></div><div id="body"></div>`;
    bind();
  };
  const filterCount = () => (f.account_ids.length ? 1 : 0) + (f.category_ids.length ? 1 : 0) + (f.text ? 1 : 0) + (f.tags ? 1 : 0) + (f.min !== '' ? 1 : 0) + (f.max !== '' ? 1 : 0) + (f.include_transfers ? 1 : 0) + (f.include_excluded ? 1 : 0);
  const bind = () => {
    const q = (s) => el.querySelector(s); const reload = () => load();
    q('#range').onchange = (e) => { f.range = e.target.value; if (f.range !== 'custom') { [f.from, f.to] = rangeDates(f.range); q('#from').value = f.from; q('#to').value = f.to; } reload(); };
    q('#from').onchange = (e) => { f.from = e.target.value; f.range = 'custom'; q('#range').value = 'custom'; reload(); }; q('#to').onchange = (e) => { f.to = e.target.value; f.range = 'custom'; q('#range').value = 'custom'; reload(); };
    q('#flow')?.addEventListener('change', (e) => { f.flow = e.target.value; reload(); }); q('#group')?.addEventListener('change', (e) => { f.group = e.target.value; reload(); });
    q('#viewsel')?.addEventListener('change', (e) => { view = e.target.value; if (view === 'incexp' || view === 'savings') { f.flow = 'both'; f.group = 'month'; } frame(); load(); });
    q('#fbtn')?.addEventListener('click', () => { const p = q('#fpanel'); panel = p.style.display === 'none'; p.style.display = panel ? 'block' : 'none'; });
    el.querySelectorAll('[data-acc]').forEach((c) => (c.onchange = () => { const v = +c.dataset.acc; f.account_ids = c.checked ? [...f.account_ids, v] : f.account_ids.filter((x) => x !== v); reload(); }));
    el.querySelectorAll('[data-cat]').forEach((c) => (c.onchange = () => { const v = +c.dataset.cat; f.category_ids = c.checked ? [...f.category_ids, v] : f.category_ids.filter((x) => x !== v); reload(); }));
    const txt = (id, k) => { const i = q(id); if (i) i.onchange = () => { f[k] = i.value; reload(); }; }; txt('#text', 'text'); txt('#tags', 'tags'); txt('#min', 'min'); txt('#max', 'max');
    q('#cmp').onchange = (e) => { f.compare = e.target.checked; reload(); }; q('#trf').onchange = (e) => { f.include_transfers = e.target.checked; reload(); }; q('#exc').onchange = (e) => { f.include_excluded = e.target.checked; reload(); };
    q('#clear').onclick = () => { Object.assign(f, { account_ids: [], category_ids: [], tags: '', text: '', min: '', max: '', include_transfers: false, include_excluded: false }); panel = true; frame(); load(); };
    q('#csv').onclick = () => csvOut(csvRows, 'finplanner-' + (spec.preset?.slug || 'informe')); q('#print').onclick = () => print();
    q('#save').onclick = () => {
      const m = modal({ title: id ? 'Guardar cambios' : 'Guardar informe', body: `<form id="sf"><label class="field"><span>Nombre del informe</span><input class="input" name="name" value="${esc(id || spec.isNew ? (title === 'Informe nuevo' ? '' : title) : title + ' (personalizado)')}" required autofocus></label><p class="hint">Se guardan el tipo de informe, los filtros y el rango. Los datos siempre se calculan al abrirlo.</p></form>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ok">Guardar</button>' });
      m.$('#ok').onclick = async () => { const name = formData(m.$('#sf')).name?.trim(); if (!name) return; const cfg = { view, cfg: { ...f } }; try { if (id) await put('/saved-reports/' + id, { name, config: JSON.stringify(cfg) }); else { const r = await post('/saved-reports', { name, config: JSON.stringify(cfg) }); id = r.id; } title = name; m.close(); toast('Informe guardado'); el.querySelector('h1').textContent = name; el.querySelector('#save').lastChild.textContent = ' Guardar cambios'; history.replaceState(null, '', '#/reports/saved/' + id); } catch (e) { toast(e.message, 'error'); } };
    };
  };
  const $b = () => el.querySelector('#body');
  const fm = (v, o) => money(v, o);
  /* ----- vistas ----- */
  const V = {
    async breakdown() {
      const r = await run({ detail: 1 }); const metricName = f.flow === 'income' ? 'Ingresos' : f.flow === 'both' ? 'Neto' : 'Gastos'; const rows = r.rows.filter((x) => x.value !== 0); const total = f.flow === 'income' ? r.totals.income : f.flow === 'both' ? r.totals.net : r.totals.expense; const prevTotal = r.prev ? (f.flow === 'income' ? r.prev.totals.income : f.flow === 'both' ? r.prev.totals.net : r.prev.totals.expense) : 0;
      const months = Math.max(1, r.months.length); const max = Math.max(1, ...rows.map((x) => Math.abs(x.value)));
      csvRows = [[GROUPS.find((g) => g[0] === f.group)?.[1] || 'Grupo', 'Transacciones', metricName, ...(r.prev ? ['Periodo anterior'] : [])], ...rows.map((x, i) => [x.label, x.count, x.value / 100, ...(r.prev ? [(r.prev.values[x.key] || 0) / 100] : [])])];
      if (!rows.length) return ($b().innerHTML = `<div class="card">${empty('bar-chart-3', 'Sin datos', 'No hay transacciones con estos filtros. Cambia el rango o limpia los filtros.')}</div>`);
      const chart = f.chart === 'donut' ? `<div class="donut-wrap">${donutBlock(rows.slice(0, 30).map((x, i) => ({ name: x.label, value: Math.abs(x.value), color: x.color || PALETTE[i % 10] })), [metricName, fm(total, { compact: true })])}</div>`
        : f.chart === 'line' ? lineChart({ labels: r.timeline.map((t) => monthLabel(t.period)), series: [{ name: metricName, color: '#4f46e5', values: r.timeline.map((t) => (f.flow === 'income' ? t.income : f.flow === 'both' ? Math.max(0, t.income - t.expense) : t.expense)) }], height: 260, width: 900 })
        : f.chart === 'table' ? '' : rows.slice(0, 25).map((x, i) => `<div style="display:grid;grid-template-columns:170px 1fr 100px;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)"><span class="ellipsis" style="font-weight:600">${esc(x.label)}</span><div style="display:flex;align-items:center;gap:8px"><div class="hbar" style="width:${(Math.abs(x.value) / max) * 100}%;background:${x.color || PALETTE[i % 10]}"></div></div><span class="num r">${fm(x.value)}</span></div>`).join('');
      $b().innerHTML = `<div class="grid g4 keep2" style="margin-bottom:16px">${kpi('Total ' + metricName.toLowerCase(), fm(total, { round: true }), f.flow === 'income' ? 'pos' : '', r.prev ? `${diff(total, prevTotal)} vs. ${fm(prevTotal, { round: true })} antes` : '')}${kpi('Transacciones', r.totals.count)}${kpi('Promedio mensual', fm(Math.round(total / months), { round: true }))}${kpi('Mayor grupo', esc(rows[0].label), '', fm(rows[0].value, { round: true }))}</div>
        <div class="card" style="margin-bottom:16px"><div class="card-head"><div class="tabs">${[['bars', 'Barras'], ['donut', 'Dona'], ['line', 'Evolución'], ['table', 'Solo tabla']].map(([k, l]) => `<button data-ch="${k}" class="${f.chart === k ? 'active' : ''}">${l}</button>`).join('')}</div><span class="muted">${fmtDate(f.from)} – ${fmtDate(f.to)}</span></div>${chart ? `<div class="card-body">${chart}</div>` : ''}</div>
        <div class="card" style="margin-bottom:16px"><div class="table-wrap"><table class="t"><thead><tr><th>${GROUPS.find((g) => g[0] === f.group)?.[1] || ''}</th><th class="r">Transacc.</th><th class="r">${metricName}</th><th class="r">%</th>${r.prev ? '<th class="r">Anterior</th><th class="r">Cambio</th>' : ''}</tr></thead><tbody>${rows.map((x) => `<tr><td>${x.color ? `<span class="dot" style="background:${x.color}"></span> ` : ''}${esc(x.label)}</td><td class="r num">${x.count}</td><td class="r num">${fm(x.value)}</td><td class="r num muted">${pct(Math.abs(x.value), Math.abs(total))}%</td>${r.prev ? `<td class="r num muted">${fm(r.prev.values[x.key] || 0)}</td><td class="r">${diff(Math.abs(x.value), Math.abs(r.prev.values[x.key] || 0))}</td>` : ''}</tr>`).join('')}</tbody><tfoot><tr><th>Total</th><th class="r num">${r.totals.count}</th><th class="r num">${fm(total)}</th><th></th>${r.prev ? `<th class="r num">${fm(prevTotal)}</th><th></th>` : ''}</tr></tfoot></table></div></div>
        <details class="card"><summary class="card-head" style="cursor:pointer"><h2>Transacciones incluidas (${Math.min(300, r.totals.count)} de ${r.totals.count})</h2></summary><div class="table-wrap"><table class="t"><thead><tr><th>Fecha</th><th>Cuenta</th><th>Beneficiario</th><th>Categoría</th><th class="r">Monto</th></tr></thead><tbody>${r.detail.map((t) => `<tr><td>${fmtDate(t.date)}</td><td class="sub">${esc(t.account)}</td><td>${esc(t.payee || '')}</td><td class="sub">${esc(t.category)}</td><td class="r num ${moneyCls(t.amount)}">${fm(t.amount)}</td></tr>`).join('')}</tbody></table></div></details>`;
      $b().querySelectorAll('[data-ch]').forEach((x) => (x.onclick = () => { f.chart = x.dataset.ch; V.breakdown(); }));
    },
    async matrix() {
      const r = await run(); const flowName = f.flow === 'income' ? 'Ingresos' : 'Gastos'; const tl = r.timeline;
      csvRows = [['', ...r.months, 'Total'], ...r.matrix.map((x) => [x.label, ...x.values.map((v) => v / 100), x.values.reduce((s, v) => s + v, 0) / 100])];
      if (!r.matrix.length) return ($b().innerHTML = `<div class="card">${empty('bar-chart-3', 'Sin datos', 'No hay transacciones con estos filtros.')}</div>`);
      const tot = f.flow === 'income' ? r.totals.income : r.totals.expense;
      $b().innerHTML = `<div class="grid g3" style="margin-bottom:16px">${kpi('Total ' + flowName.toLowerCase(), fm(tot, { round: true }))}${kpi('Promedio mensual', fm(Math.round(tot / Math.max(1, r.months.length)), { round: true }))}${kpi('Transacciones', r.totals.count)}</div>
        <div class="card" style="margin-bottom:16px"><div class="card-body">${barChart({ labels: tl.map((t) => monthLabel(t.period)), series: [{ name: flowName, color: f.flow === 'income' ? '#12935b' : '#6366f1', values: tl.map((t) => (f.flow === 'income' ? t.income : t.expense)) }], height: 240, width: 900 })}</div></div>
        <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>${GROUPS.find((g) => g[0] === f.group)?.[1] || ''}</th>${r.months.map((m) => `<th class="r">${monthLabel(m)}</th>`).join('')}<th class="r">Total</th></tr></thead><tbody>${r.matrix.map((x) => `<tr><td style="white-space:nowrap">${x.color ? `<span class="dot" style="background:${x.color}"></span> ` : ''}${esc(x.label)}</td>${x.values.map((v) => `<td class="r num ${v ? '' : 'muted'}">${v ? fm(v, { round: true }) : '–'}</td>`).join('')}<td class="r num"><b>${fm(x.values.reduce((s, v) => s + v, 0), { round: true })}</b></td></tr>`).join('')}</tbody><tfoot><tr><th>Total</th>${tl.map((t) => `<th class="r num">${fm(f.flow === 'income' ? t.income : t.expense, { round: true })}</th>`).join('')}<th class="r num">${fm(tot, { round: true })}</th></tr></tfoot></table></div></div>`;
    },
    async incexp() {
      const r = await run({ flow: 'both', group: 'month' }); const t = r.timeline; const rate = r.totals.income ? Math.round((r.totals.net / r.totals.income) * 100) : 0;
      csvRows = [['Mes', 'Ingresos', 'Gastos', 'Neto', 'Tasa de ahorro %'], ...t.map((x) => [x.period, x.income / 100, x.expense / 100, (x.income - x.expense) / 100, x.income ? Math.round(((x.income - x.expense) / x.income) * 100) : 0])];
      $b().innerHTML = `<div class="grid g4 keep2" style="margin-bottom:16px">${kpi('Ingresos', fm(r.totals.income, { round: true }), 'pos')}${kpi('Gastos', fm(r.totals.expense, { round: true }))}${kpi('Neto', fm(r.totals.net, { round: true }), moneyCls(r.totals.net))}${kpi('Tasa de ahorro', rate + '%', rate >= 15 ? 'pos' : rate < 0 ? 'neg' : '')}</div>
        <div class="card" style="margin-bottom:16px"><div class="card-body">${barChart({ labels: t.map((x) => monthLabel(x.period)), series: [{ name: 'Ingresos', color: '#12935b', values: t.map((x) => x.income) }, { name: 'Gastos', color: '#e5484d', values: t.map((x) => x.expense) }], height: 260, width: 900 })}</div></div>
        <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Mes</th><th class="r">Ingresos</th><th class="r">Gastos</th><th class="r">Neto</th><th class="r">Ahorro</th></tr></thead><tbody>${t.map((x) => `<tr><td class="cap">${monthLabel(x.period)}</td><td class="r num pos">${fm(x.income)}</td><td class="r num">${fm(x.expense)}</td><td class="r num ${moneyCls(x.income - x.expense)}">${fm(x.income - x.expense)}</td><td class="r num muted">${x.income ? Math.round(((x.income - x.expense) / x.income) * 100) + '%' : '–'}</td></tr>`).join('')}</tbody></table></div></div>`;
    },
    async savings() {
      const r = await run({ flow: 'both', group: 'month' }); const t = r.timeline; let cum = 0; const cumS = t.map((x) => (cum += x.income - x.expense));
      csvRows = [['Mes', 'Ahorro', 'Acumulado'], ...t.map((x, i) => [x.period, (x.income - x.expense) / 100, cumS[i] / 100])]; const rate = r.totals.income ? Math.round((r.totals.net / r.totals.income) * 100) : 0;
      $b().innerHTML = `<div class="grid g4 keep2" style="margin-bottom:16px">${kpi('Ahorro del periodo', fm(r.totals.net, { round: true }), moneyCls(r.totals.net))}${kpi('Tasa de ahorro', rate + '%', rate >= 15 ? 'pos' : rate < 0 ? 'neg' : '', 'Meta sugerida: 15–20%')}${kpi('Promedio mensual', fm(Math.round(r.totals.net / Math.max(1, t.length)), { round: true }))}${kpi('Mejor mes', t.length ? monthLabel([...t].sort((a, b) => b.income - b.expense - (a.income - a.expense))[0].period) : '–')}</div>
        <div class="grid g2" style="margin-bottom:16px"><div class="card"><div class="card-head"><h2>Ahorro mensual</h2></div><div class="card-body">${barChart({ labels: t.map((x) => monthLabel(x.period)), series: [{ name: 'Ahorro', color: '#12935b', values: t.map((x) => Math.max(0, x.income - x.expense)) }], height: 220, width: 560 })}</div></div>
        <div class="card"><div class="card-head"><h2>Ahorro acumulado</h2></div><div class="card-body">${lineChart({ labels: t.map((x) => monthLabel(x.period)), series: [{ name: 'Acumulado', color: '#4f46e5', values: cumS }], height: 220, width: 560 })}</div></div></div>
        <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Mes</th><th class="r">Ingresos</th><th class="r">Gastos</th><th class="r">Ahorro</th><th class="r">Tasa</th></tr></thead><tbody>${t.map((x) => `<tr><td class="cap">${monthLabel(x.period)}</td><td class="r num">${fm(x.income)}</td><td class="r num">${fm(x.expense)}</td><td class="r num ${moneyCls(x.income - x.expense)}">${fm(x.income - x.expense)}</td><td class="r num muted">${x.income ? Math.round(((x.income - x.expense) / x.income) * 100) + '%' : '–'}</td></tr>`).join('')}</tbody></table></div></div>`;
    },
    async networth() {
      const d = lastN = await get('/networth'); const h = d.history.filter((x) => x.date >= f.from && x.date <= f.to); const rowsA = d.accounts.filter((x) => !x.closed);
      csvRows = [['Fecha', 'Activos', 'Pasivos', 'Neto'], ...h.map((x) => [x.date, x.assets / 100, x.liabilities / 100, (x.assets - x.liabilities) / 100])];
      const last = h[h.length - 1], first = h[0]; const net = last ? last.assets - last.liabilities : d.current.net; const ch = last && first ? net - (first.assets - first.liabilities) : 0;
      $b().innerHTML = `<div class="grid g4 keep2" style="margin-bottom:16px">${kpi('Patrimonio neto', fm(net, { round: true }))}${kpi('Cambio en el periodo', fm(ch, { round: true }), moneyCls(ch))}${kpi('Activos', fm(last?.assets || 0, { round: true }), 'pos')}${kpi('Pasivos', fm(last?.liabilities || 0, { round: true }), 'neg')}</div>
        <div class="card" style="margin-bottom:16px"><div class="card-body">${h.length > 1 ? lineChart({ labels: h.map((x) => fmtDate(x.date, { month: 'short', year: '2-digit' })), series: [{ name: 'Neto', color: '#4f46e5', values: h.map((x) => x.assets - x.liabilities) }, { name: 'Activos', color: '#12935b', values: h.map((x) => x.assets) }, { name: 'Pasivos', color: '#e5484d', values: h.map((x) => x.liabilities) }], height: 280, width: 900 }) : '<p class="muted">Sin historial en este rango.</p>'}</div></div>
        <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Cuenta</th><th>Tipo</th><th class="r">Saldo</th></tr></thead><tbody>${rowsA.map((x) => `<tr><td>${esc(x.name)}</td><td class="sub">${esc(x.type)}</td><td class="r num ${moneyCls(x.balance)}">${fm(x.balance)}</td></tr>`).join('')}</tbody></table></div></div>`;
    },
    async taxes() {
      const saved = JSON.parse(localStorage.getItem('fp_tax_cats') || 'null'); const guess = cats.filter((c) => /tax|impuesto|irs|hacienda|contribuci/i.test(c.name)).map((c) => c.id); const sel = saved || guess;
      const [inc, tx] = await Promise.all([run({ flow: 'income', group: 'category', category_ids: [] }), sel.length ? run({ flow: 'expense', group: 'category', category_ids: sel }) : Promise.resolve({ rows: [], totals: { expense: 0 } })]);
      const taxPaid = tx.totals.expense, income = inc.totals.income; const eff = income ? ((taxPaid / income) * 100).toFixed(1) : '0.0';
      csvRows = [['Concepto', 'Importe'], ['Ingresos totales', income / 100], ['Impuestos y deducciones', taxPaid / 100], ...inc.rows.map((x) => ['Ingreso: ' + x.label, x.value / 100]), ...tx.rows.map((x) => ['Impuesto/deducción: ' + x.label, x.value / 100])];
      $b().innerHTML = `<div class="grid g3" style="margin-bottom:16px">${kpi('Ingresos del periodo', fm(income, { round: true }), 'pos')}${kpi('Impuestos y deducciones', fm(taxPaid, { round: true }))}${kpi('Tasa efectiva', eff + '%')}</div>
        <div class="grid g2" style="align-items:start"><div class="card"><div class="card-head"><h2>Ingresos por categoría</h2></div><div class="table-wrap"><table class="t"><tbody>${inc.rows.map((x) => `<tr><td>${esc(x.label)}</td><td class="r num">${fm(x.value)}</td></tr>`).join('') || '<tr><td class="muted">Sin ingresos</td></tr>'}</tbody></table></div></div>
        <div class="card"><div class="card-head"><h2>Impuestos y deducciones</h2></div><div class="card-body"><p class="hint" style="margin-bottom:8px">Marca las categorías que cuentan como impuestos o deducciones. Se guardan en este navegador.</p><div style="max-height:200px;overflow:auto">${cats.map((c) => `<label style="display:flex;gap:6px;padding:2px 0"><input type="checkbox" data-tx="${c.id}" ${sel.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div></div><div class="table-wrap"><table class="t"><tbody>${tx.rows.map((x) => `<tr><td>${esc(x.label)}</td><td class="r num">${fm(x.value)}</td></tr>`).join('') || '<tr><td class="muted">Sin categorías seleccionadas</td></tr>'}</tbody></table></div></div></div>
        <p class="hint" style="margin-top:12px">Informe orientativo: no sustituye una declaración de impuestos.</p>`;
      $b().querySelectorAll('[data-tx]').forEach((c) => (c.onchange = () => { const v = +c.dataset.tx; const cur = new Set(JSON.parse(localStorage.getItem('fp_tax_cats') || 'null') || guess); c.checked ? cur.add(v) : cur.delete(v); localStorage.setItem('fp_tax_cats', JSON.stringify([...cur])); V.taxes(); }));
    },
    async monthly() {
      const m = f.month || today().slice(0, 7); const ms = new Date(m + '-02'); const pm = iso(new Date(ms.getFullYear(), ms.getMonth() - 1, 2)).slice(0, 7); const last = (x) => iso(new Date(+x.slice(0, 4), +x.slice(5, 7), 0));
      const base = { include_transfers: false };
      const [cur, prev, exp, goals] = await Promise.all([post('/reports/run', { ...base, flow: 'both', group: 'none', from: m + '-01', to: last(m) }), post('/reports/run', { ...base, flow: 'both', group: 'none', from: pm + '-01', to: last(pm) }), post('/reports/run', { ...base, flow: 'expense', group: 'category', from: m + '-01', to: last(m), compare: true }), get('/goals')]);
      const rate = cur.totals.income ? Math.round((cur.totals.net / cur.totals.income) * 100) : 0; const top = exp.rows.slice(0, 6); const mx = Math.max(1, ...top.map((x) => x.value));
      csvRows = [['Concepto', 'Este mes', 'Mes anterior'], ['Ingresos', cur.totals.income / 100, prev.totals.income / 100], ['Gastos', cur.totals.expense / 100, prev.totals.expense / 100], ['Neto', cur.totals.net / 100, prev.totals.net / 100]];
      $b().innerHTML = `<div class="actions" style="justify-content:center;margin-bottom:16px"><button class="btn icon-only" id="mp">${icon('chevron-left')}</button><b class="cap" style="min-width:170px;text-align:center">${ms.toLocaleDateString('es-US', { month: 'long', year: 'numeric' })}</b><button class="btn icon-only" id="mn" ${m >= today().slice(0, 7) ? 'disabled' : ''}>${icon('chevron-right')}</button></div>
        <div class="grid g4 keep2" style="margin-bottom:16px">${kpi('Ingresos', fm(cur.totals.income, { round: true }), 'pos', diff(cur.totals.income, prev.totals.income) + ' vs. mes anterior')}${kpi('Gastos', fm(cur.totals.expense, { round: true }), '', diff(cur.totals.expense, prev.totals.expense) + ' vs. mes anterior')}${kpi('Neto', fm(cur.totals.net, { round: true }), moneyCls(cur.totals.net))}${kpi('Tasa de ahorro', rate + '%', rate >= 15 ? 'pos' : rate < 0 ? 'neg' : '')}</div>
        <div class="grid g2" style="align-items:start"><div class="card"><div class="card-head"><h2>Principales gastos</h2></div><div class="card-body">${top.map((x, i) => `<div style="display:grid;grid-template-columns:130px 1fr 90px;gap:10px;align-items:center;padding:7px 0"><span class="ellipsis">${esc(x.label)}</span><div class="hbar" style="width:${(x.value / mx) * 100}%;background:${x.color || PALETTE[i % 10]}"></div><span class="num r">${fm(x.value, { round: true })}</span></div>`).join('') || '<p class="muted">Sin gastos este mes.</p>'}</div></div>
        <div class="card"><div class="card-head"><h2>Metas</h2><a href="#/goals">Ver</a></div><div class="card-body">${goals.length ? goals.slice(0, 5).map((g) => { const p = g.target ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0; return `<div style="padding:7px 0"><div class="actions" style="justify-content:space-between"><b>${esc(g.name)}</b><span class="muted">${p}%</span></div><div style="height:6px;background:var(--surface-3);border-radius:4px;margin-top:4px"><div style="height:100%;width:${p}%;background:var(--primary,#4f46e5);border-radius:4px"></div></div></div>`; }).join('') : '<p class="muted">Aún no tienes metas.</p>'}</div></div></div>`;
      $b().querySelector('#mp').onclick = () => { f.month = pm; V.monthly(); }; $b().querySelector('#mn').onclick = () => { f.month = iso(new Date(ms.getFullYear(), ms.getMonth() + 1, 2)).slice(0, 7); V.monthly(); };
    },
  };
  const load = async () => { $b().innerHTML = '<div class="muted" style="padding:30px;text-align:center">Calculando…</div>'; try { lastR = lastN = null; await V[view === 'incexp' ? 'incexp' : view](); { const fi = findingsHTML(findings(view, lastR, f, monthLabel, lastN)); if (fi && $b().firstElementChild) $b().firstElementChild.insertAdjacentHTML('beforebegin', fi); } } catch (e) { $b().innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; } };
  frame(); await load();
}
