import { state, get, post, put, qs, esc, icon, money, moneyCls, fmtDate, catOptions, accountOptions, empty, toast, confirmBox, debounce, download, today, loading, monthLabel, typeLabel } from '../core.js';
import { openTxForm } from './txform.js';
import { pendingCard, openPending } from '../offline.js';
import { exportTransactions } from '../xl-ui.js';
import { renderInsights } from './transactions-insights.js';
import { renderReview } from './review.js';
import { openReceipt, openAiCategorize } from './ai-tools.js';
import { accountsPanelHTML, bindAccountsPanel } from './acctpanel.js';

export async function render(el, { query }) {
  const f = { status: '', excluded: '', min: '', max: '', q: query.q || '', account_id: query.account_id || '', category_id: query.category_id || '', type: query.type || '', range: query.range || 'all', unreviewed: query.unreviewed || '', uncategorized: query.uncategorized || '', large: query.large || '', from: query.from || '', to: query.to || '', sort: 'date', dir: 'desc', offset: 0, limit: 60 };
  const sel = new Set(); let rows = [], total = 0, sums = {};
  const rangeDates = () => {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), p = (n) => String(n).padStart(2, '0'), iso = (dt) => `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    switch (f.range) { case 'month': return [`${y}-${p(m + 1)}-01`, '']; case 'last': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))]; case '90': return [iso(new Date(Date.now() - 90 * 864e5)), '']; case 'year': return [`${y}-01-01`, '']; case 'custom': return [f.from, f.to]; default: return ['', '']; }
  };
  el.innerHTML = `<div class="with-panel"><div id="panel"></div><div style="min-width:0">${pendingCard()}
    <div class="page-head" style="margin-bottom:14px"><h1>Transacciones</h1><div class="actions"><button class="btn" id="rcb" title="Leer un recibo con IA">${icon('image', 'sm')} Recibo</button><button class="btn" id="aib" title="Categorizar con IA">${icon('sparkles', 'sm')} Categorizar</button><button class="btn" id="insb">${icon('bar-chart-3', 'sm')} Análisis</button><button class="btn" id="exp">${icon('download', 'sm')} CSV</button><button class="btn" id="xlsb" title="Descargar en Excel con los filtros actuales">${icon('download', 'sm')} Excel</button><a class="btn" href="#/settings/import">${icon('upload', 'sm')} Importar</a></div></div>
    <div class="tabs" id="tabs" style="margin-bottom:14px"><button data-t="">Todas</button><button data-t="expense">Gastos</button><button data-t="income">Ingresos</button><button data-t="transfer">Transferencias</button><button data-t="review" id="rvtab">${icon('shield-check', 'sm')} Revisión <span class="chip warn" id="rvn" style="display:none"></span></button></div>
    <div id="rv" style="display:none"></div>
    <div id="ins" style="display:none;margin-bottom:14px"></div>
    <div id="tx-main"><div class="card pad" id="hdr" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px"></div>
    <div class="card" id="remwrap" style="margin-bottom:14px;display:none"><div class="card-head"><h2>Recordatorios</h2><button class="btn ghost icon-only sm" id="remtoggle">${icon('chevron-down', 'sm')}</button></div><div class="card-body"><div class="reminders" id="rem"></div></div></div>
    <div class="card"><div class="card-head" style="padding-bottom:12px"><div><h2>Transacciones</h2><div class="muted" id="sumline" style="font-size:12.5px">&nbsp;</div></div><div class="actions"><button class="btn primary sm" id="new">${icon('plus', 'sm')} Nueva</button></div></div>
      <div style="padding:0 20px"><div class="toolbar" style="margin-bottom:10px"><span class="muted">Filtros rápidos</span><button class="chip-btn" data-q="range">Este mes</button><button class="chip-btn" data-q="uncategorized">Sin categoría</button><button class="chip-btn" data-q="unreviewed">Sin revisar</button><button class="chip-btn" data-q="large">Montos grandes</button></div>
      <div class="toolbar"><div class="search" style="width:240px">${icon('search', 'sm')}<input class="input sm" id="q" placeholder="Buscar…" value="${esc(f.q)}"></div><span style="flex:1"></span>
        <button class="btn sm" id="bdate">${icon('calendar-clock', 'sm')} <span id="bdatel">Fecha</span></button><button class="btn sm" id="bfilt">${icon('filter', 'sm')} Filtro <span class="chip accent" id="bfn" style="display:none"></span></button><button class="btn sm icon-only" id="bcols" title="Columnas" aria-label="Columnas">${icon('settings', 'sm')}</button><button class="btn sm icon-only" id="bmenu" title="Más opciones" aria-label="Más opciones">⋮</button></div>
      <div id="bulk" style="display:none;align-items:center;gap:10px;padding:10px 20px;background:var(--accent-soft);flex-wrap:wrap"><b id="bulkn"></b><select class="input sm" id="bulkcat" style="width:190px">${catOptions('', { blank: 'Asignar categoría…' })}</select><button class="btn sm" id="bulkrev">${icon('check', 'sm')} Marcar revisadas</button><button class="btn sm" id="bulkex">Excluir de informes</button><button class="btn sm danger" id="bulkdel">${icon('trash-2', 'sm')} Eliminar</button><button class="btn sm ghost" id="bulkclr">Quitar selección</button></div>
      <div class="table-wrap"><table class="t" id="ttable"><thead><tr><th style="width:30px"><input type="checkbox" id="all"></th><th style="width:36px" title="Revisada">${icon('check', 'sm')}</th><th class="sortable" data-sort="date">Fecha</th><th class="hide-m c-account">Cuenta</th><th class="sortable" data-sort="payee">Beneficiario</th><th class="hide-m c-category">Categoría</th><th class="hide-m c-excl" title="Excluir de informes y planes">Excluir</th><th class="r sortable" data-sort="amount">Importe</th></tr></thead><tbody id="tb"></tbody></table></div><div id="more" style="padding:14px;text-align:center"></div></div></div></div></div>`;
  const $ = (s) => el.querySelector(s);
  $('#pcb')?.addEventListener('click', openPending);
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
    const prm = { q: f.q, account_id: f.account_id, category_id: f.category_id, type: f.type, from, to, uncategorized: f.uncategorized, unreviewed: f.unreviewed, large: f.large, excluded: f.excluded, status: f.status, min: f.min, max: f.max }; f.prm = prm; if (f.insOpen) renderInsights($('#ins'), prm);
    const r = await get('/transactions' + qs({ q: f.q, account_id: f.account_id, category_id: f.category_id, type: f.type, from, to, uncategorized: f.uncategorized, unreviewed: f.unreviewed, large: f.large, excluded: f.excluded, status: f.status, min: f.min, max: f.max, sort: f.sort, dir: f.dir, limit: f.limit, offset: f.offset }));
    rows = rows.concat(r.rows); total = r.count; sums = r;
    $('#sumline').innerHTML = `${r.count.toLocaleString()} transacciones · ingresos <b class="pos">${money(r.income)}</b> · gastos <b class="neg">${money(r.expense)}</b>`;
    chips(); labels(); drawHeader(); draw();
  };
  const row = (t) => `<tr data-id="${t.id}" class="${t.excluded ? 'excl-row' : ''}" style="cursor:pointer"><td><input type="checkbox" data-sel="${t.id}" ${sel.has(t.id) ? 'checked' : ''}></td><td><button class="rev-btn ${t.reviewed ? 'on' : ''}" data-rev="${t.id}" title="${t.reviewed ? 'Revisada' : 'Marcar como revisada'}">${icon('check')}</button></td>
    <td class="num" style="white-space:nowrap">${fmtDate(t.date, { month: 'short', day: 'numeric', year: 'numeric' })}</td><td class="hide-m sub c-account">${esc(t.account_name)}</td>
    <td><div class="cell-main"><span>${esc(t.payee || '—')}${t.status === 'pending' ? ' <span class="chip warn">Pendiente</span>' : ''}</span>${t.memo || t.tags ? `<span class="cell-sub">${esc(t.memo || '')}${t.tags ? ' ' + t.tags.split(',').map((x) => `<span class="chip">${esc(x)}</span>`).join(' ') : ''}</span>` : ''}</div></td>
    <td class="hide-m c-category">${t.transfer_id ? `<span class="chip info">${icon('repeat', 'sm')} ${esc(t.transfer_account || 'Transferencia')}</span>` : t.is_split ? '<span class="chip accent">Dividida</span>' : t.category_name ? `<span class="chip"><i class="dot" style="background:${t.category_color || '#94a3b8'}"></i>${esc(t.category_name)}</span>` : '<span class="chip warn">Sin categoría</span>'}</td>
    <td class="hide-m c-excl"><input type="checkbox" data-excl="${t.id}" ${t.excluded ? 'checked' : ''} title="Excluir de informes y planes"></td><td class="r num ${moneyCls(t.amount)}" style="font-weight:600">${money(t.amount, { sign: t.amount > 0 })}</td></tr>`;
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
    const tb = e.target.closest('#tabs button'); if (tb) { if (tb.dataset.t === 'review') { f.type = 'review'; $$tabs(); showReview(true); return; } const was = f.type === 'review'; f.type = tb.dataset.t; if (was) showReview(false); load(); return; }
    const qc = e.target.closest('[data-q]'); if (qc) { const k = qc.dataset.q; if (k === 'range') { f.range = f.range === 'month' ? 'all' : 'month'; } else f[k] = f[k] ? '' : '1'; load(); return; }
    const tr = e.target.closest('tr[data-id]'); if (tr && !e.target.closest('input,button')) openTxForm({ id: tr.dataset.id, ids: rows.map((x) => x.id), onSaved: async () => { const { refreshState } = await import('../core.js'); await refreshState(); drawPanel(); load(); } });
  });
  $('#all').onchange = (e) => { rows.forEach((t) => (e.target.checked ? sel.add(t.id) : sel.delete(t.id))); draw(); };
  const bulkDo = async (b, msg) => { await post('/transactions/bulk', { ids: [...sel], ...b }); toast(msg); sel.clear(); load(); };
  $('#bulkclr').onclick = () => { sel.clear(); draw(); };
  $('#bulkcat').onchange = (e) => e.target.value && bulkDo({ action: 'category', category_id: e.target.value }, 'Categoría asignada');
  $('#bulkrev').onclick = () => bulkDo({ action: 'reviewed', value: 1 }, 'Marcadas como revisadas');
  $('#bulkex').onclick = () => bulkDo({ action: 'excluded', value: 1 }, 'Excluidas de informes');
  $('#bulkdel').onclick = async () => { if (await confirmBox(`¿Eliminar ${sel.size} transacciones?`)) bulkDo({ action: 'delete' }, 'Eliminadas'); };
  if (query.review) setTimeout(() => $('#rvtab')?.click(), 0);
  $('#new').onclick = () => openTxForm({ account_id: f.account_id, onSaved: async () => { const { refreshState } = await import('../core.js'); await refreshState(); drawPanel(); load(); } });
  const rvCount = (n) => { const c = $('#rvn'); c.style.display = n ? '' : 'none'; c.textContent = n > 99 ? '99+' : n; };
  get('/review/summary').then((r) => rvCount(r.total)).catch(() => {});
  const showReview = (on) => { $('#rv').style.display = on ? '' : 'none'; $('#tx-main').style.display = on ? 'none' : ''; $('#ins').style.display = 'none'; if (on) renderReview($('#rv'), (n) => { rvCount(n); }); };
  $('#rcb').onclick = () => openReceipt(() => load());
  $('#aib').onclick = () => openAiCategorize(() => load());
  $('#insb').onclick = () => { f.insOpen = !f.insOpen; $('#ins').style.display = f.insOpen ? 'block' : 'none'; $('#insb').classList.toggle('primary', f.insOpen); if (f.insOpen) renderInsights($('#ins'), f.prm || {}); };
  $('#xlsb').onclick = () => exportTransactions(f.prm || {}, f.account_id ? 'cuenta' : 'transacciones');
  $('#exp').onclick = () => download('/export/csv' + qs({ account_id: f.account_id }));
  $('#q').addEventListener('input', debounce((e) => { f.q = e.target.value; load(); }, 300));
  // ---- popovers: date, filter, columns, menu ----
  const pop = (btn, html, mount) => { document.querySelector('.fp-pop')?.remove(); const d = document.createElement('div'); d.className = 'fp-pop card'; d.innerHTML = html; document.body.append(d); const r = btn.getBoundingClientRect(); d.style.top = r.bottom + scrollY + 6 + 'px'; d.style.left = Math.max(8, Math.min(innerWidth - d.offsetWidth - 8, r.right + scrollX - d.offsetWidth)) + 'px';
    const off = (e) => { if (!d.contains(e.target) && !btn.contains(e.target)) { d.remove(); document.removeEventListener('mousedown', off); } }; setTimeout(() => document.addEventListener('mousedown', off), 0); mount(d, () => { d.remove(); document.removeEventListener('mousedown', off); }); };
  const RNG = [['all', 'Todo el tiempo'], ['month', 'Este mes'], ['last', 'Mes pasado'], ['90', 'Últimos 90 días'], ['year', 'Este año'], ['custom', 'Personalizado…']];
  const labels = () => { $('#bdatel').textContent = RNG.find((r) => r[0] === f.range)?.[1].replace('…', '') || 'Fecha'; const n = [f.account_id, f.category_id, f.status, f.excluded, f.uncategorized, f.unreviewed, f.large, f.min, f.max].filter(Boolean).length; const c = $('#bfn'); c.style.display = n ? '' : 'none'; c.textContent = n; };
  $('#bdate').onclick = (e) => pop(e.currentTarget, `<div class="pad" style="width:260px">${RNG.map(([v, l]) => `<label class="list-item" style="cursor:pointer"><input type="radio" name="rg" value="${v}" ${f.range === v ? 'checked' : ''}> ${l}</label>`).join('')}<div id="cd" style="display:${f.range === 'custom' ? 'flex' : 'none'};gap:6px;margin-top:8px"><input class="input sm" type="date" id="pf" value="${f.from}"><input class="input sm" type="date" id="pt" value="${f.to}"></div><button class="btn primary sm" id="ok" style="width:100%;margin-top:10px">Aplicar</button></div>`, (d, close) => {
    d.querySelectorAll('[name=rg]').forEach((r) => (r.onchange = () => (d.querySelector('#cd').style.display = r.value === 'custom' ? 'flex' : 'none'))); d.querySelector('#ok').onclick = () => { f.range = d.querySelector('[name=rg]:checked').value; f.from = d.querySelector('#pf').value; f.to = d.querySelector('#pt').value; close(); load(); }; });
  $('#bfilt').onclick = (e) => pop(e.currentTarget, `<div class="pad" style="width:320px"><label class="field"><span>Cuenta</span><select class="input sm" id="fa">${accountOptions(f.account_id, { blank: 'Todas las cuentas' })}</select></label><label class="field"><span>Categoría</span><select class="input sm" id="fc">${catOptions(f.category_id, { blank: 'Todas las categorías' })}</select></label>
      <label class="field"><span>Estado</span><select class="input sm" id="fs">${[['', 'Todos'], ['pending', 'Pendientes'], ['cleared', 'Compensadas'], ['reconciled', 'Conciliadas']].map(([v, l]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="row c2"><label class="field"><span>Importe mín. ($)</span><input class="input sm num" id="fmin" inputmode="decimal" value="${f.min ? f.min / 100 : ''}"></label><label class="field"><span>Importe máx. ($)</span><input class="input sm num" id="fmax" inputmode="decimal" value="${f.max ? f.max / 100 : ''}"></label></div>
      ${[['uncategorized', 'Sin categoría'], ['unreviewed', 'Sin revisar'], ['large', 'Montos grandes (≥ $500)'], ['excluded', 'Excluidas de informes']].map(([k, l]) => `<label class="list-item" style="cursor:pointer"><input type="checkbox" data-k="${k}" ${f[k] ? 'checked' : ''}> ${l}</label>`).join('')}
      <div class="actions" style="margin-top:12px"><button class="btn sm" id="clr">Limpiar</button><button class="btn primary sm" id="ok" style="flex:1">Aplicar</button></div></div>`, (d, close) => {
    d.querySelector('#clr').onclick = () => { Object.assign(f, { account_id: '', category_id: '', status: '', min: '', max: '', uncategorized: '', unreviewed: '', large: '', excluded: '' }); close(); drawPanel(); load(); };
    d.querySelector('#ok').onclick = () => { f.account_id = d.querySelector('#fa').value; f.category_id = d.querySelector('#fc').value; f.status = d.querySelector('#fs').value; const mn = d.querySelector('#fmin').value.trim(), mx = d.querySelector('#fmax').value.trim(); f.min = mn ? Math.round(parseFloat(mn) * 100) : ''; f.max = mx ? Math.round(parseFloat(mx) * 100) : ''; d.querySelectorAll('[data-k]').forEach((c) => (f[c.dataset.k] = c.checked ? '1' : '')); close(); drawPanel(); load(); }; });
  const COLS = [['account', 'Cuenta'], ['category', 'Categoría'], ['excl', 'Exclusión'], ['memo', 'Notas y etiquetas']]; const hidden = new Set(JSON.parse(localStorage.getItem('fp_tx_hidden') || '[]'));
  const applyCols = () => { const t = $('#ttable'); COLS.forEach(([k]) => t.classList.toggle('hide-' + k, hidden.has(k))); localStorage.setItem('fp_tx_hidden', JSON.stringify([...hidden])); }; applyCols();
  $('#bcols').onclick = (e) => pop(e.currentTarget, `<div class="pad" style="width:230px"><b>Columnas visibles</b>${COLS.map(([k, l]) => `<label class="list-item" style="cursor:pointer"><input type="checkbox" data-c="${k}" ${hidden.has(k) ? '' : 'checked'}> ${l}</label>`).join('')}</div>`, (d) => d.querySelectorAll('[data-c]').forEach((c) => (c.onchange = () => { c.checked ? hidden.delete(c.dataset.c) : hidden.add(c.dataset.c); applyCols(); })));
  $('#bmenu').onclick = (e) => pop(e.currentTarget, `<div class="pad" style="width:240px;display:grid;gap:4px"><button class="btn ghost" data-a="rev">${icon('check', 'sm')} Marcar visibles como revisadas</button><button class="btn ghost" data-a="csv">${icon('download', 'sm')} Exportar a CSV</button><button class="btn ghost" data-a="imp">${icon('upload', 'sm')} Importar</button><button class="btn ghost" data-a="reset">${icon('refresh-cw', 'sm')} Restablecer filtros y columnas</button></div>`, (d, close) => d.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => { const a = b.dataset.a; close();
    if (a === 'csv') download('/export/csv' + qs({ account_id: f.account_id })); else if (a === 'imp') location.hash = '#/settings/import';
    else if (a === 'rev') { const ids = rows.filter((t) => !t.reviewed).map((t) => t.id); if (!ids.length) return toast('No hay transacciones por revisar'); await post('/transactions/bulk', { ids, action: 'reviewed', value: 1 }); toast(ids.length + ' marcadas como revisadas'); load(); }
    else { Object.assign(f, { account_id: '', category_id: '', status: '', min: '', max: '', uncategorized: '', unreviewed: '', large: '', excluded: '', range: 'all', type: '', q: '' }); $('#q').value = ''; hidden.clear(); applyCols(); drawPanel(); load(); } })));
  drawPanel(); bindAccountsPanel(el, (id) => { f.account_id = id; drawPanel(); load(); });
  // Reminders: overdue + upcoming recurring items
  try {
    const [rec, up] = await Promise.all([get('/recurring'), get('/upcoming?days=14')]); const td = today();
    const items = [...rec.filter((r) => r.active && r.next_date < td).map((r) => ({ name: r.name, amount: r.amount, date: r.next_date, kind: r.kind, account_id: r.account_id, late: true })), ...up.filter((u) => u.first)];
    if (items.length) { $('#remwrap').style.display = ''; $('#rem').innerHTML = items.slice(0, 12).map((u) => { const days = Math.round((new Date(u.date) - new Date(td)) / 864e5); return `<a class="tile" href="#/bills"><div class="t-sub">${u.late ? `<span class="chip neg">Vencida</span>` : days === 0 ? 'Hoy' : `En ${days} días`} · ${fmtDate(u.date, { month: 'short', day: 'numeric' })}</div><div class="t-title ellipsis">${esc(u.name)}</div><b class="num ${u.kind === 'income' ? 'pos' : ''}">${money(u.amount)}</b><div class="cell-sub">${esc(state.accounts.find((a) => a.id == u.account_id)?.name || '')}</div></a>`; }).join(''); $('#remtoggle').onclick = () => { const b = $('#remwrap .card-body'); b.style.display = b.style.display === 'none' ? '' : 'none'; }; }
  } catch {}
  await load();
}
