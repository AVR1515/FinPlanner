import { state, get, post, put, qs, esc, icon, money, moneyCls, fmtDate, catOptions, empty, toast, confirmBox, debounce, download, today, loading, monthLabel, typeLabel } from '../core.js';
import { openTxForm } from './txform.js';
import { accountsPanelHTML, bindAccountsPanel } from './acctpanel.js';

export async function render(el, { query }) {
  const f = { q: query.q || '', account_id: query.account_id || '', category_id: query.category_id || '', type: query.type || '', range: query.range || 'all', unreviewed: query.unreviewed || '', uncategorized: query.uncategorized || '', large: query.large || '', from: query.from || '', to: query.to || '', sort: 'date', dir: 'desc', offset: 0, limit: 60 };
  const sel = new Set(); let rows = [], total = 0, sums = {};
  const rangeDates = () => {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), p = (n) => String(n).padStart(2, '0'), iso = (dt) => `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    switch (f.range) { case 'month': return [`${y}-${p(m + 1)}-01`, '']; case 'last': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))]; case '90': return [iso(new Date(Date.now() - 90 * 864e5)), '']; case 'year': return [`${y}-01-01`, '']; case 'custom': return [f.from, f.to]; default: return ['', '']; }
  };
  el.innerHTML = `<div class="with-panel"><div id="panel"></div><div style="min-width:0">
    <div class="page-head" style="margin-bottom:14px"><h1>Transacciones</h1><div class="actions"><button class="btn" id="exp">${icon('download', 'sm')} CSV</button><a class="btn" href="#/settings/import">${icon('upload', 'sm')} Importar</a></div></div>
    <div class="tabs" id="tabs" style="margin-bottom:14px"><button data-t="">Todas</button><button data-t="expense">Gastos</button><button data-t="income">Ingresos</button><button data-t="transfer">Transferencias</button></div>
    <div class="card pad" id="hdr" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px"></div>
    <div class="card" id="remwrap" style="margin-bottom:14px;display:none"><div class="card-head"><h2>Recordatorios</h2><button class="btn ghost icon-only sm" id="remtoggle">${icon('chevron-down', 'sm')}</button></div><div class="card-body"><div class="reminders" id="rem"></div></div></div>
    <div class="card"><div class="card-head" style="padding-bottom:12px"><div><h2>Transacciones</h2><div class="muted" id="sumline" style="font-size:12.5px">&nbsp;</div></div><div class="actions"><button class="btn primary sm" id="new">${icon('plus', 'sm')} Nueva</button></div></div>
      <div style="padding:0 20px"><div class="toolbar" style="margin-bottom:10px"><span class="muted">Filtros rápidos</span><button class="chip-btn" data-q="range">Este mes</button><button class="chip-btn" data-q="uncategorized">Sin categoría</button><button class="chip-btn" data-q="unreviewed">Sin revisar</button><button class="chip-btn" data-q="large">Montos grandes</button></div>
      <div class="toolbar"><div class="search" style="width:230px">${icon('search', 'sm')}<input class="input sm" id="q" placeholder="Buscar…" value="${esc(f.q)}"></div><select class="input sm" id="cat">${catOptions(f.category_id, { blank: 'Todas las categorías' })}</select>
        <select class="input sm" id="range">${[['all', 'Todo el tiempo'], ['month', 'Este mes'], ['last', 'Mes pasado'], ['90', 'Últimos 90 días'], ['year', 'Este año'], ['custom', 'Personalizado…']].map(([v, l]) => `<option value="${v}" ${f.range === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <span id="customdates" style="display:${f.range === 'custom' ? 'flex' : 'none'};gap:6px"><input class="input sm" type="date" id="from" value="${f.from}"><input class="input sm" type="date" id="to" value="${f.to}"></span></div></div>
      <div id="bulk" style="display:none;align-items:center;gap:10px;padding:10px 20px;background:var(--accent-soft);flex-wrap:wrap"><b id="bulkn"></b><select class="input sm" id="bulkcat" style="width:190px">${catOptions('', { blank: 'Asignar categoría…' })}</select><button class="btn sm" id="bulkrev">${icon('check', 'sm')} Marcar revisadas</button><button class="btn sm" id="bulkex">Excluir de informes</button><button class="btn sm danger" id="bulkdel">${icon('trash-2', 'sm')} Eliminar</button><button class="btn sm ghost" id="bulkclr">Quitar selección</button></div>
      <div class="table-wrap"><table class="t"><thead><tr><th style="width:30px"><input type="checkbox" id="all"></th><th style="width:36px" title="Revisada">${icon('check', 'sm')}</th><th class="sortable" data-sort="date">Fecha</th><th class="hide-m">Cuenta</th><th class="sortable" data-sort="payee">Beneficiario</th><th class="hide-m">Categoría</th><th class="hide-m" title="Excluir de informes y planes">Excluir</th><th class="r sortable" data-sort="amount">Importe</th></tr></thead><tbody id="tb"></tbody></table></div><div id="more" style="padding:14px;text-align:center"></div></div></div></div>`;
  const $ = (s) => el.querySelector(s);
  const drawPanel = () => { $('#panel').innerHTML = accountsPanelHTML(f.account_id); };
  const drawHeader = () => {
    const a = state.accounts.find((x) => x.id == f.account_id); const open = state.accounts.filter((x) => !x.closed);
    $('#hdr').innerHTML = `<div><h2 style="font-size:20px">${a ? esc(a.name) : 'Todas las cuentas'}</h2><div class="muted">${a ? typeLabel(a.type) + (a.institution ? ' · ' + esc(a.institution) : '') : open.length + ' cuentas'}</div></div><div style="text-align:right"><div class="num" style="font-size:22px;font-weight:700">${money(a ? a.balance : state.networth?.net ?? 0)}</div><div class="muted">${a ? 'Saldo' : 'Patrimonio neto'}</div></div>`;
    $$tabs();
  };
  const $$tabs = () => el.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.t === f.type));
  const chips = () => { el.querySelectorAll('[data-q]').forEach((b) => { const k = b.dataset.q; b.classList.toggle('on', k === 'range' ? f.range === 'month' : !!f[k]); }); };
  const load = async (append = false) => {
    const [from, to] = rangeDates(); if (!append) { f.offset = 0; rows = []; $('#tb').innerHTML = `<tr><td colspan="8">${loading()}</td></tr>`; }
    const r = await get('/transactions' + qs({ q: f.q, account_id: f.account_id, category_id: f.category_id, type: f.type, from, to, uncategorized: f.uncategorized, unreviewed: f.unreviewed, large: f.large, sort: f.sort, dir: f.dir, limit: f.limit, offset: f.offset }));
    rows = rows.concat(r.rows); total = r.count; sums = r;
    $('#sumline').innerHTML = `${r.count.toLocaleString()} transacciones · ingresos <b class="pos">${money(r.income)}</b> · gastos <b class="neg">${money(r.expense)}</b>`;
    chips(); drawHeader(); draw();
  };
  const row = (t) => `<tr data-id="${t.id}" class="${t.excluded ? 'excl-row' : ''}" style="cursor:pointer"><td><input type="checkbox" data-sel="${t.id}" ${sel.has(t.id) ? 'checked' : ''}></td><td><button class="rev-btn ${t.reviewed ? 'on' : ''}" data-rev="${t.id}" title="${t.reviewed ? 'Revisada' : 'Marcar como revisada'}">${icon('check')}</button></td>
    <td class="num" style="white-space:nowrap">${fmtDate(t.date, { month: 'short', day: 'numeric', year: 'numeric' })}</td><td class="hide-m sub">${esc(t.account_name)}</td>
    <td><div class="cell-main"><span>${esc(t.payee || '—')}${t.status === 'pending' ? ' <span class="chip warn">Pendiente</span>' : ''}</span>${t.memo || t.tags ? `<span class="cell-sub">${esc(t.memo || '')}${t.tags ? ' ' + t.tags.split(',').map((x) => `<span class="chip">${esc(x)}</span>`).join(' ') : ''}</span>` : ''}</div></td>
    <td class="hide-m">${t.transfer_id ? `<span class="chip info">${icon('repeat', 'sm')} ${esc(t.transfer_account || 'Transferencia')}</span>` : t.is_split ? '<span class="chip accent">Dividida</span>' : t.category_name ? `<span class="chip"><i class="dot" style="background:${t.category_color || '#94a3b8'}"></i>${esc(t.category_name)}</span>` : '<span class="chip warn">Sin categoría</span>'}</td>
    <td class="hide-m"><input type="checkbox" data-excl="${t.id}" ${t.excluded ? 'checked' : ''} title="Excluir de informes y planes"></td><td class="r num ${moneyCls(t.amount)}" style="font-weight:600">${money(t.amount, { sign: t.amount > 0 })}</td></tr>`;
  const draw = () => {
    const tb = $('#tb');
    if (!rows.length) { tb.innerHTML = `<tr><td colspan="8">${empty('arrow-left-right', 'Sin transacciones', 'Ajusta los filtros o añade una nueva transacción.')}</td></tr>`; $('#more').innerHTML = ''; return; }
    let html = '';
    if (f.sort === 'date') {
      const pend = rows.filter((t) => t.status === 'pending'); const rest = rows.filter((t) => t.status !== 'pending');
      if (pend.length) html += `<tr class="group"><td colspan="8">Pendientes · ${pend.length}</td></tr>` + pend.map(row).join('');
      let cur = ''; for (const t of rest) { const m = t.date.slice(0, 7); if (m !== cur) { cur = m; html += `<tr class="group"><td colspan="8" class="cap">${monthLabel(m, true)}</td></tr>`; } html += row(t); }
    } else html = rows.map(row).join('');
    tb.innerHTML = html;
    $('#more').innerHTML = rows.length < total ? `<button class="btn" id="loadmore">Cargar más (${rows.length} de ${total.toLocaleString()})</button>` : `<span class="muted">${total.toLocaleString()} transacciones</span>`;
    $('#loadmore')?.addEventListener('click', () => { f.offset = rows.length; load(true); });
    bulk();
  };
  const bulk = () => { $('#bulk').style.display = sel.size ? 'flex' : 'none'; $('#bulkn').textContent = sel.size + ' seleccionadas'; };
  const patch = async (id, body) => { await put('/transactions/' + id, body); const t = rows.find((x) => x.id == id); if (t) Object.assign(t, body); };
  el.addEventListener('click', async (e) => {
    const rv = e.target.closest('[data-rev]'); if (rv) { const t = rows.find((x) => x.id == rv.dataset.rev); await patch(t.id, { reviewed: t.reviewed ? 0 : 1 }); draw(); return; }
    const cb = e.target.closest('[data-sel]'); if (cb) { cb.checked ? sel.add(+cb.dataset.sel) : sel.delete(+cb.dataset.sel); bulk(); return; }
    const ex = e.target.closest('[data-excl]'); if (ex) { await patch(+ex.dataset.excl, { excluded: ex.checked ? 1 : 0 }); draw(); toast(ex.checked ? 'Excluida de informes y planes' : 'Incluida de nuevo'); return; }
    const th = e.target.closest('[data-sort]'); if (th) { f.dir = f.sort === th.dataset.sort && f.dir === 'desc' ? 'asc' : 'desc'; f.sort = th.dataset.sort; load(); return; }
    const tb = e.target.closest('#tabs button'); if (tb) { f.type = tb.dataset.t; load(); return; }
    const qc = e.target.closest('[data-q]'); if (qc) { const k = qc.dataset.q; if (k === 'range') { f.range = f.range === 'month' ? 'all' : 'month'; $('#range').value = f.range; } else f[k] = f[k] ? '' : '1'; load(); return; }
    const tr = e.target.closest('tr[data-id]'); if (tr && !e.target.closest('input,button')) openTxForm({ id: tr.dataset.id, onSaved: async () => { const { refreshState } = await import('../core.js'); await refreshState(); drawPanel(); load(); } });
  });
  $('#all').onchange = (e) => { rows.forEach((t) => (e.target.checked ? sel.add(t.id) : sel.delete(t.id))); draw(); };
  const bulkDo = async (b, msg) => { await post('/transactions/bulk', { ids: [...sel], ...b }); toast(msg); sel.clear(); load(); };
  $('#bulkclr').onclick = () => { sel.clear(); draw(); };
  $('#bulkcat').onchange = (e) => e.target.value && bulkDo({ action: 'category', category_id: e.target.value }, 'Categoría asignada');
  $('#bulkrev').onclick = () => bulkDo({ action: 'reviewed', value: 1 }, 'Marcadas como revisadas');
  $('#bulkex').onclick = () => bulkDo({ action: 'excluded', value: 1 }, 'Excluidas de informes');
  $('#bulkdel').onclick = async () => { if (await confirmBox(`¿Eliminar ${sel.size} transacciones?`)) bulkDo({ action: 'delete' }, 'Eliminadas'); };
  $('#new').onclick = () => openTxForm({ account_id: f.account_id, onSaved: async () => { const { refreshState } = await import('../core.js'); await refreshState(); drawPanel(); load(); } });
  $('#exp').onclick = () => download('/export/csv' + qs({ account_id: f.account_id }));
  $('#cat').onchange = (e) => { f.category_id = e.target.value; load(); };
  $('#range').onchange = (e) => { f.range = e.target.value; $('#customdates').style.display = f.range === 'custom' ? 'flex' : 'none'; load(); };
  $('#from').onchange = (e) => { f.from = e.target.value; load(); }; $('#to').onchange = (e) => { f.to = e.target.value; load(); };
  $('#q').addEventListener('input', debounce((e) => { f.q = e.target.value; load(); }, 300));
  drawPanel(); bindAccountsPanel(el, (id) => { f.account_id = id; drawPanel(); load(); });
  // Reminders: overdue + upcoming recurring items
  try {
    const [rec, up] = await Promise.all([get('/recurring'), get('/upcoming?days=14')]); const td = today();
    const items = [...rec.filter((r) => r.active && r.next_date < td).map((r) => ({ name: r.name, amount: r.amount, date: r.next_date, kind: r.kind, account_id: r.account_id, late: true })), ...up.filter((u) => u.first)];
    if (items.length) { $('#remwrap').style.display = ''; $('#rem').innerHTML = items.slice(0, 12).map((u) => { const days = Math.round((new Date(u.date) - new Date(td)) / 864e5); return `<a class="tile" href="#/bills"><div class="t-sub">${u.late ? `<span class="chip neg">Vencida</span>` : days === 0 ? 'Hoy' : `En ${days} días`} · ${fmtDate(u.date, { month: 'short', day: 'numeric' })}</div><div class="t-title ellipsis">${esc(u.name)}</div><b class="num ${u.kind === 'income' ? 'pos' : ''}">${money(u.amount)}</b><div class="cell-sub">${esc(state.accounts.find((a) => a.id == u.account_id)?.name || '')}</div></a>`; }).join(''); $('#remtoggle').onclick = () => { const b = $('#remwrap .card-body'); b.style.display = b.style.display === 'none' ? '' : 'none'; }; }
  } catch {}
  await load();
}
