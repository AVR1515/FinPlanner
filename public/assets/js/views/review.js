import { get, post, put, state, esc, icon, money, fmtDate, catOptions, empty, toast, qs } from '../core.js';
import { renderDuplicates } from './duplicates.js';
import { render as renderMerchants } from './merchants.js';
import { openAiCategorize } from './ai-tools.js';

const SECTIONS = [
  ['unreviewed', 'Por revisar', 'shield-check', 'Marca como revisadas las transacciones que ya verificaste.'],
  ['uncategorized', 'Sin categoría', 'tag', 'Asigna categoría a lo que quedó sin clasificar.'],
  ['large', 'Montos grandes', 'alert-triangle', 'Movimientos de $500 o más que aún no revisas.'],
  ['duplicates', 'Duplicados', 'copy', 'Cargos repetidos que quizá se importaron dos veces.'],
  ['merchants', 'Comercios', 'store', 'Nombres distintos del mismo comercio que conviene unir.'],
  ['rules', 'Reglas sugeridas', 'filter', 'Patrones que repites siempre y se pueden automatizar.'],
];
let current = '';

/** Centro de revisión: todo lo que pide tu atención en un solo lugar. */
export async function renderReview(host, onChange) {
  host.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  let sum = await get('/review/summary'); if (!current || !SECTIONS.some((s) => s[0] === current)) current = (SECTIONS.find((s) => sum[s[0]] > 0) || SECTIONS[0])[0];
  const refresh = async () => { sum = await get('/review/summary'); onChange?.(sum.total); head(); };
  const head = () => { host.querySelector('#rvh').innerHTML = SECTIONS.map(([k, l, ic]) => `<button class="rv-tab ${k === current ? 'on' : ''}" data-s="${k}">${icon(ic, 'sm')}<span>${l}</span><b class="${sum[k] ? 'has' : ''}">${sum[k] ?? 0}</b></button>`).join(''); host.querySelectorAll('.rv-tab').forEach((b) => (b.onclick = () => { current = b.dataset.s; head(); body(); })); };
  host.innerHTML = `<div class="card pad rv-intro"><div><h2>Centro de revisión</h2><p class="sub">${sum.total ? `Tienes <b>${sum.total}</b> cosas pendientes. Empieza por la primera pestaña con número.` : 'Todo al día. No hay nada pendiente de revisar.'}</p></div></div><div class="rv-tabs" id="rvh"></div><div id="rvb"></div>`;
  head();
  const body = () => { const b = host.querySelector('#rvb'), s = SECTIONS.find((x) => x[0] === current); b.innerHTML = `<p class="sub" style="margin:4px 2px 12px">${s[3]}</p><div id="rvs"></div>`; const h = b.querySelector('#rvs');
    if (current === 'duplicates') renderDuplicates(h, () => refresh()); else if (current === 'merchants') renderMerchants(h, refresh); else if (current === 'rules') rulesSection(h, refresh); else txSection(h, current, refresh, onChange); };
  body();
}

async function txSection(h, kind, refresh) {
  const q = { excluded: '0', ...(kind === 'unreviewed' ? { unreviewed: '1' } : kind === 'uncategorized' ? { uncategorized: '1' } : { large: '1', unreviewed: '1' }) }; let rows = [], total = 0;
  const load = async (more) => { const r = await get('/transactions' + qs({ ...q, limit: 40, offset: more ? rows.length : 0 })); rows = more ? rows.concat(r.rows) : r.rows; total = r.count; draw(); };
  const draw = () => {
    if (!rows.length) { h.innerHTML = `<div class="card">${empty('check', 'Nada pendiente aquí', 'Esta lista está limpia.')}</div>`; return; }
    h.innerHTML = `<div class="card"><div class="card-head"><div><h2>${total.toLocaleString()} pendientes</h2><div class="muted" style="font-size:12.5px">Mostrando ${rows.length}</div></div><div class="actions">${kind === 'uncategorized' ? `<button class="btn sm" id="ai">${icon('sparkles', 'sm')} Categorizar con IA</button>` : ''}<button class="btn primary sm" id="allok">${icon('check', 'sm')} Marcar estas ${rows.length} como revisadas</button></div></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>Fecha</th><th>Comercio</th><th class="hide-m">Cuenta</th><th>Categoría</th><th style="text-align:right">Monto</th><th style="width:44px"></th></tr></thead><tbody>${rows.map((t) => `<tr data-id="${t.id}"><td class="nowrap">${fmtDate(t.date, { month: 'short', day: 'numeric' })}</td><td><b class="ellipsis" style="display:block;max-width:260px">${esc(t.payee || '—')}</b></td><td class="hide-m muted">${esc(t.account_name || '')}</td>
        <td>${t.transfer_id ? '<span class="muted">Transferencia</span>' : `<select class="input sm" data-cat="${t.id}" style="min-width:150px">${catOptions(t.category_id, { blank: 'Sin categoría' })}</select>`}</td><td class="num ${t.amount < 0 ? 'neg' : 'pos'}" style="text-align:right">${money(t.amount)}</td><td><button class="btn ghost icon-only sm" data-ok="${t.id}" title="Marcar como revisada">${icon('check', 'sm')}</button></td></tr>`).join('')}</tbody></table></div>
      ${rows.length < total ? '<div style="padding:12px;text-align:center"><button class="btn" id="more">Cargar más</button></div>' : ''}</div>`;
    h.querySelectorAll('[data-cat]').forEach((s) => (s.onchange = async () => { await put('/transactions/' + s.dataset.cat, { category_id: s.value ? +s.value : null, reviewed: 1 }); toast('Categoría guardada'); if (kind === 'uncategorized' && s.value) { rows = rows.filter((x) => x.id != s.dataset.cat); total--; draw(); } refresh(); }));
    h.querySelectorAll('[data-ok]').forEach((b) => (b.onclick = async () => { await post('/transactions/bulk', { action: 'reviewed', value: 1, ids: [+b.dataset.ok] }); rows = rows.filter((x) => x.id != b.dataset.ok); total--; draw(); refresh(); }));
    h.querySelector('#allok').onclick = async (e) => { e.target.disabled = true; await post('/transactions/bulk', { action: 'reviewed', value: 1, ids: rows.map((x) => x.id) }); toast(`${rows.length} marcadas como revisadas`); await load(); refresh(); };
    h.querySelector('#more')?.addEventListener('click', () => load(true)); h.querySelector('#ai')?.addEventListener('click', () => openAiCategorize(() => { load(); refresh(); }));
  };
  h.innerHTML = '<div class="loading"><div class="spinner"></div></div>'; load();
}

async function rulesSection(h, refresh) {
  let sug = await get('/rules/suggest'); const draw = () => {
    if (!sug.length) { h.innerHTML = `<div class="card">${empty('check', 'No hay reglas por sugerir', 'Cuando repitas la misma categoría para un comercio, te la propondré aquí.')}</div>`; return; }
    h.innerHTML = `<div class="card"><div class="card-head"><div><h2>${sug.length} reglas sugeridas</h2><div class="muted" style="font-size:12.5px">Siempre categorizas estos comercios igual</div></div><div class="actions"><a class="btn sm" href="#/settings/rules">Ver todas las reglas</a><button class="btn primary sm" id="all">Crear todas</button></div></div><div class="card-body">${sug.map((x, i) => `<div class="list-item"><div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(x.pattern)}</b><div class="cell-sub">${x.count} movimientos · ${x.consistency}% siempre «${esc(x.category_name)}»${x.uncategorized ? ` · ${x.uncategorized} sin categoría` : ''}</div></div><button class="btn sm" data-mk="${i}">Crear regla</button></div>`).join('')}</div></div>`;
    h.querySelectorAll('[data-mk]').forEach((b) => (b.onclick = async () => { const x = sug[+b.dataset.mk]; b.disabled = true; await post('/rules', { match_type: 'contains', pattern: x.pattern, category_id: x.category_id }); if (x.uncategorized) await post('/rules/apply'); toast('Regla creada'); sug = await get('/rules/suggest'); draw(); refresh(); }));
    h.querySelector('#all').onclick = async (e) => { e.target.disabled = true; for (const x of sug) await post('/rules', { match_type: 'contains', pattern: x.pattern, category_id: x.category_id }); const r = await post('/rules/apply'); toast(`${sug.length} reglas creadas · ${r.updated} movimientos actualizados`); sug = await get('/rules/suggest'); draw(); refresh(); };
  }; draw();
}
