import { state, get, post, qs, esc, icon, money, moneyCls, fmtDate, catOptions, accountOptions, empty, toast, confirmBox, debounce, download, today, loading } from '../core.js';
import { openTxForm } from './txform.js';

export async function render(el, { query }) {
  const f = { q: query.q || '', account_id: query.account_id || '', category_id: query.category_id || '', type: query.type || '', range: query.range || 'all', status: '', uncategorized: query.uncategorized || '', from: query.from || '', to: query.to || '', sort: 'date', dir: 'desc', offset: 0, limit: 50 };
  const sel = new Set();
  const rangeDates = () => {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), p = (n) => String(n).padStart(2, '0'), iso = (dt) => `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    switch (f.range) { case 'month': return [`${y}-${p(m + 1)}-01`, '']; case 'last': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))]; case '90': return [iso(new Date(Date.now() - 90 * 864e5)), '']; case 'year': return [`${y}-01-01`, '']; case 'custom': return [f.from, f.to]; default: return ['', '']; }
  };
  el.innerHTML = `<div class="page-head"><div><h1>Transacciones</h1><p id="sumline" class="muted">&nbsp;</p></div><div class="actions"><button class="btn" id="exp">${icon('download', 'sm')} Exportar CSV</button><a class="btn" href="#/settings/import">${icon('upload', 'sm')} Importar</a><button class="btn primary" id="new">${icon('plus', 'sm')} Nueva</button></div></div>
    <div class="toolbar"><div class="search" style="width:240px">${icon('search', 'sm')}<input class="input" id="q" placeholder="Buscar beneficiario, nota…" value="${esc(f.q)}"></div>
      <select class="input" id="account">${accountOptions(f.account_id, { blank: 'Todas las cuentas' })}</select>
      <select class="input" id="cat">${catOptions(f.category_id, { blank: 'Todas las categorías' })}</select>
      <select class="input" id="type">${[['', 'Todos los tipos'], ['expense', 'Gastos'], ['income', 'Ingresos'], ['transfer', 'Transferencias']].map(([v, l]) => `<option value="${v}" ${f.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select class="input" id="range">${[['all', 'Todo el tiempo'], ['month', 'Este mes'], ['last', 'Mes pasado'], ['90', 'Últimos 90 días'], ['year', 'Este año'], ['custom', 'Personalizado…']].map(([v, l]) => `<option value="${v}" ${f.range === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span id="customdates" style="display:${f.range === 'custom' ? 'flex' : 'none'};gap:6px"><input class="input" type="date" id="from" value="${f.from}"><input class="input" type="date" id="to" value="${f.to}"></span>
      <label style="display:flex;gap:6px;align-items:center;color:var(--text-2)"><input type="checkbox" id="uncat" ${f.uncategorized ? 'checked' : ''}> Sin categoría</label></div>
    <div id="bulk" class="card pad" style="display:none;margin-bottom:12px;align-items:center;gap:10px"><b id="bulkn"></b><select class="input sm" id="bulkcat" style="width:200px">${catOptions('', { blank: 'Asignar categoría…' })}</select><button class="btn sm danger" id="bulkdel">${icon('trash-2', 'sm')} Eliminar</button><button class="btn sm ghost" id="bulkclr">Quitar selección</button></div>
    <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th style="width:34px"><input type="checkbox" id="all"></th><th class="sortable" data-sort="date">Fecha</th><th class="sortable" data-sort="payee">Beneficiario</th><th class="hide-m">Categoría</th><th class="hide-m">Cuenta</th><th class="r sortable" data-sort="amount">Importe</th></tr></thead><tbody id="tb"></tbody></table></div><div id="more" style="padding:14px;text-align:center"></div></div>`;
  const $ = (s) => el.querySelector(s); let rows = [], total = 0;
  const load = async (append = false) => {
    const [from, to] = rangeDates(); if (!append) { f.offset = 0; rows = []; $('#tb').innerHTML = `<tr><td colspan="6">${loading()}</td></tr>`; }
    const r = await get('/transactions' + qs({ q: f.q, account_id: f.account_id, category_id: f.category_id, type: f.type, from, to, uncategorized: f.uncategorized, sort: f.sort, dir: f.dir, limit: f.limit, offset: f.offset }));
    rows = rows.concat(r.rows); total = r.count;
    $('#sumline').innerHTML = `${r.count.toLocaleString()} transacciones · ingresos <b class="pos">${money(r.income)}</b> · gastos <b class="neg">${money(r.expense)}</b>`;
    draw();
  };
  const draw = () => {
    const tb = $('#tb');
    if (!rows.length) { tb.innerHTML = `<tr><td colspan="6">${empty('arrow-left-right', 'Sin transacciones', 'Ajusta los filtros o añade una nueva transacción.')}</td></tr>`; $('#more').innerHTML = ''; return; }
    tb.innerHTML = rows.map((t) => `<tr data-id="${t.id}" style="cursor:pointer"><td><input type="checkbox" data-sel="${t.id}" ${sel.has(t.id) ? 'checked' : ''}></td><td class="num" style="white-space:nowrap">${fmtDate(t.date, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
      <td><div class="cell-main"><span>${esc(t.payee || '—')}${t.status === 'pending' ? ' <span class="chip warn">Pendiente</span>' : ''}</span>${t.memo || t.tags ? `<span class="cell-sub">${esc(t.memo || '')}${t.tags ? ' ' + t.tags.split(',').map((x) => `<span class="chip">${esc(x)}</span>`).join(' ') : ''}</span>` : ''}</div></td>
      <td class="hide-m">${t.transfer_id ? `<span class="chip info">${icon('repeat', 'sm')} ${esc(t.transfer_account || 'Transferencia')}</span>` : t.is_split ? '<span class="chip accent">Dividida</span>' : t.category_name ? `<span class="chip"><i class="dot" style="background:${t.category_color || '#94a3b8'}"></i>${esc(t.category_name)}</span>` : '<span class="muted">Sin categoría</span>'}</td>
      <td class="hide-m sub">${esc(t.account_name)}</td><td class="r num ${moneyCls(t.amount)}" style="font-weight:600">${money(t.amount, { sign: t.amount > 0 })}</td></tr>`).join('');
    $('#more').innerHTML = rows.length < total ? `<button class="btn" id="loadmore">Cargar más (${rows.length} de ${total.toLocaleString()})</button>` : `<span class="muted">${total.toLocaleString()} transacciones</span>`;
    $('#loadmore')?.addEventListener('click', () => { f.offset = rows.length; load(true); });
    bulk();
  };
  const bulk = () => { $('#bulk').style.display = sel.size ? 'flex' : 'none'; $('#bulkn').textContent = sel.size + ' seleccionadas'; };
  el.addEventListener('click', (e) => {
    const cb = e.target.closest('[data-sel]'); if (cb) { cb.checked ? sel.add(+cb.dataset.sel) : sel.delete(+cb.dataset.sel); bulk(); return; }
    const th = e.target.closest('[data-sort]'); if (th) { f.dir = f.sort === th.dataset.sort && f.dir === 'desc' ? 'asc' : 'desc'; f.sort = th.dataset.sort; load(); return; }
    const tr = e.target.closest('tr[data-id]'); if (tr && !e.target.closest('input')) openTxForm({ id: tr.dataset.id, onSaved: () => load() });
  });
  $('#all').onchange = (e) => { rows.forEach((t) => (e.target.checked ? sel.add(t.id) : sel.delete(t.id))); draw(); };
  $('#bulkclr').onclick = () => { sel.clear(); draw(); };
  $('#bulkcat').onchange = async (e) => { if (!e.target.value) return; await post('/transactions/bulk', { action: 'category', ids: [...sel], category_id: e.target.value }); toast('Categoría asignada'); sel.clear(); load(); };
  $('#bulkdel').onclick = async () => { if (await confirmBox(`¿Eliminar ${sel.size} transacciones?`)) { await post('/transactions/bulk', { action: 'delete', ids: [...sel] }); toast('Eliminadas'); sel.clear(); load(); } };
  $('#new').onclick = () => openTxForm({ account_id: f.account_id, onSaved: () => load() });
  $('#exp').onclick = () => download('/export/csv' + qs({ account_id: f.account_id }));
  const bind = (id, key, ev = 'change') => $(id).addEventListener(ev, (e) => { f[key] = e.target.type === 'checkbox' ? (e.target.checked ? '1' : '') : e.target.value; if (key === 'range') $('#customdates').style.display = f.range === 'custom' ? 'flex' : 'none'; load(); });
  bind('#account', 'account_id'); bind('#cat', 'category_id'); bind('#type', 'type'); bind('#range', 'range'); bind('#uncat', 'uncategorized'); bind('#from', 'from'); bind('#to', 'to');
  $('#q').addEventListener('input', debounce((e) => { f.q = e.target.value; load(); }, 300));
  await load();
}
