import { state, get, post, put, del, modal, esc, icon, catOptions, accountOptions, toCents, toDollars, today, toast, confirmBox } from '../core.js';
import { offerRule } from '../rule-prompt.js';

/** Opens the create/edit transaction dialog. */
const FREQ = { weekly: 'Semanal', biweekly: 'Quincenal (14 días)', semimonthly: 'Dos veces al mes', monthly: 'Mensual', quarterly: 'Trimestral', yearly: 'Anual' };
const fileSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const toB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });

/** Edita o crea una transacción. `ids` (opcional) habilita las flechas anterior/siguiente. */
export async function openTxForm({ id, account_id, date, onSaved, ids } = {}) {
  let tx = null, payees = [];
  try { payees = await get('/payees'); } catch {}
  let files = [];
  if (id) { tx = await get('/transactions/' + id); try { files = await get('/transactions/' + id + '/files'); } catch {} }
  let flagged = tx?.flagged ? 1 : 0, excluded = tx?.excluded ? 1 : 0, reviewed = tx ? (tx.reviewed ? 1 : 0) : 1, refund = (tx?.tags || '').split(',').map((x) => x.trim()).includes('reembolso');
  const acctName = (aid) => state.accounts.find((a) => a.id == aid)?.name || '';
  const isTransfer = !!(tx && tx.transfer_id);
  let kind = tx ? (isTransfer ? 'transfer' : tx.amount > 0 ? 'income' : 'expense') : 'expense';
  let splits = tx?.splits?.map((s) => ({ ...s })) || [];
  const accts = state.accounts.filter((a) => !a.closed || (tx && a.id == tx.account_id));
  if (!accts.length) { toast('Primero crea una cuenta', 'error'); location.hash = '#/accounts'; return; }
  const m = modal({
    title: id ? 'Editar transacción' : 'Nueva transacción', wide: true,
    body: `<form id="txf">${tx?.original_payee ? `<div class="hint" style="margin:-4px 0 12px;font-size:12.5px">Aparece en el estado de cuenta de <b>${esc(acctName(tx.account_id))}</b> como <b>${esc(tx.original_payee)}</b> el ${esc(tx.date)}.</div>` : ''}
      <div class="tx-tools" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"><button type="button" class="btn sm" id="tflag" title="Marcar para revisar después">${icon('flag', 'sm')} <span></span></button><button type="button" class="btn sm" id="texcl" title="No cuenta en informes, plan ni patrimonio de gastos">${icon('eye-off', 'sm')} <span></span></button><span style="flex:1"></span><button type="button" class="btn sm" id="trev">${icon('check', 'sm')} <span></span></button></div>
      <div class="tabs" id="kinds" style="margin-bottom:16px"><button type="button" data-k="expense">Gasto</button><button type="button" data-k="income">Ingreso</button><button type="button" data-k="transfer">Transferencia</button></div>
      <div class="row c2"><label class="field"><span id="acl">Cuenta</span><select class="input" name="account_id">${accountOptions(tx?.account_id || account_id)}</select></label>
      <label class="field" id="toacct" style="display:none"><span>Hacia la cuenta</span><select class="input" name="transfer_account_id">${accountOptions(tx?.transfer_account_id)}</select></label></div>
      <div class="row c3"><label class="field"><span>Fecha</span><input class="input" type="date" name="date" value="${tx?.date || date || today()}" required></label>
      <label class="field"><span>Importe</span><input class="input num" name="amount" inputmode="decimal" placeholder="0.00" value="${tx ? toDollars(Math.abs(tx.amount)) : ''}" required></label>
      <label class="field"><span>Estado</span><select class="input" name="status">${['cleared:Confirmada', 'pending:Pendiente', 'reconciled:Reconciliada'].map((o) => { const [v, l] = o.split(':'); return `<option value="${v}" ${(tx?.status || 'cleared') === v ? 'selected' : ''}>${l}</option>`; }).join('')}</select></label></div>
      <div class="row c2"><label class="field"><span>Beneficiario</span><input class="input" name="payee" list="payees" value="${esc(tx?.payee || '')}" autocomplete="off"><datalist id="payees">${payees.map((p) => `<option value="${esc(p)}">`).join('')}</datalist></label>
      <label class="field" id="catf"><span>Categoría</span><select class="input" name="category_id">${catOptions(tx?.category_id)}</select></label></div>
      <div id="splitbox" style="display:none"></div>
      <div class="row c2"><label class="field"><span>Etiquetas</span><input class="input" name="tags" placeholder="viaje, trabajo" value="${esc(tx?.tags || '')}"><div class="hint">Separadas por comas</div></label>
      <label class="field"><span>Nº de cheque</span><input class="input" name="check_no" maxlength="20" value="${esc(tx?.check_no || '')}"></label></div>
      <label class="field"><span>Etiqueta fiscal</span><select class="input" name="tax_tag"><option value="">Ninguna</option>${[['taxable_income', 'Ingreso gravable'], ['business', 'Gasto de negocio'], ['medical', 'Salud y médicos'], ['charity', 'Donaciones'], ['education', 'Educación'], ['mortgage', 'Hipoteca y propiedad'], ['childcare', 'Cuidado de hijos'], ['other', 'Otra deducción']].map(([k, l]) => `<option value="${k}" ${tx?.tax_tag === k ? 'selected' : ''}>${l}</option>`).join('')}</select><div class="hint">Para el informe de impuestos del año.</div></label>
      <label class="field"><span>Nota</span><textarea class="input" name="memo" rows="2" maxlength="500" placeholder="Añade una nota…">${esc(tx?.memo || '')}</textarea></label>
      <div class="actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px"><button class="btn sm" type="button" id="splitbtn" ${isTransfer ? 'style="display:none"' : ''}>${icon('tag', 'sm')} Dividir en categorías</button>${id ? `<button class="btn sm" type="button" id="recbtn">${icon('repeat', 'sm')} Marcar como recurrente</button><button class="btn sm" type="button" id="refbtn">${icon('rotate-ccw', 'sm')} <span></span></button>` : ''}</div>
      ${id ? `<div class="card pad" style="margin-top:12px;box-shadow:none"><div style="display:flex;justify-content:space-between;align-items:center"><b>Archivos adjuntos</b><label class="btn sm" style="cursor:pointer">${icon('upload', 'sm')} Subir<input type="file" id="fup" accept="image/*,application/pdf" multiple hidden></label></div><div id="flist" style="margin-top:8px"></div><div class="hint">Recibos o facturas (imagen o PDF, máx. 3 MB).</div></div>` : ''}</form>`,
    foot: `${id ? `<button class="btn danger" id="deltx">${icon('trash-2', 'sm')} Eliminar</button>` : ''}${id ? `<button class="btn ghost" id="rulebtn" style="margin-right:auto">${icon('filter', 'sm')} Crear regla</button>` : '<span style="flex:1"></span>'}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="savetx">Guardar</button>`,
  });
  const f = m.$('#txf');

  // ---- navegación anterior / siguiente ----
  if (id && ids?.length > 1) {
    const i = ids.findIndex((x) => x == id), head = m.el.querySelector('.modal-head'), close = head.querySelector('[data-close]'), nav = document.createElement('div'); nav.style.cssText = 'display:flex;gap:4px;margin-left:auto;margin-right:6px';
    nav.innerHTML = `<button class="btn ghost icon-only sm" id="tprev" aria-label="Anterior" ${i <= 0 ? 'disabled' : ''}>${icon('chevron-left')}</button><span class="sub" style="align-self:center;font-size:12px">${i + 1}/${ids.length}</span><button class="btn ghost icon-only sm" id="tnext" aria-label="Siguiente" ${i >= ids.length - 1 ? 'disabled' : ''}>${icon('chevron-right')}</button>`; head.insertBefore(nav, close);
    const go = (k) => { m.close(); openTxForm({ id: ids[i + k], onSaved, ids }); };
    nav.querySelector('#tprev').onclick = () => go(-1); nav.querySelector('#tnext').onclick = () => go(1);
  }
  // ---- interruptores ----
  const paint = () => {
    const t = (sel, on, a, b) => { const el = m.$(sel); if (!el) return; el.style.background = on ? 'var(--accent-soft)' : ''; el.style.color = on ? 'var(--accent)' : ''; el.style.borderColor = on ? 'var(--accent)' : ''; el.querySelector('span').textContent = on ? a : b; };
    t('#tflag', flagged, 'Marcada', 'Marcar'); t('#texcl', excluded, 'Excluida de informes', 'Excluir de informes'); t('#trev', reviewed, 'Revisada', 'Marcar como revisada'); t('#refbtn', refund, 'Reembolso pendiente · quitar', 'Seguir reembolso');
  };
  m.$('#tflag').onclick = () => { flagged = flagged ? 0 : 1; paint(); }; m.$('#texcl').onclick = () => { excluded = excluded ? 0 : 1; paint(); }; m.$('#trev').onclick = () => { reviewed = reviewed ? 0 : 1; paint(); };
  m.$('#refbtn')?.addEventListener('click', () => { refund = !refund; const cur = f.tags.value.split(',').map((x) => x.trim()).filter(Boolean).filter((x) => x !== 'reembolso'); if (refund) cur.push('reembolso'); f.tags.value = cur.join(', '); paint(); });
  paint();
  // ---- adjuntos ----
  const drawFiles = () => { const box = m.$('#flist'); if (!box) return; box.innerHTML = files.length ? files.map((x) => `<div class="list-item" style="padding:6px 0"><a href="/api/files/${x.id}" target="_blank" rel="noopener" class="grow ellipsis">${icon(x.mime === 'application/pdf' ? 'file-text' : 'image', 'sm')} ${esc(x.name)}</a><span class="sub">${fileSize(x.size)}</span><button type="button" class="btn ghost icon-only sm" data-fdel="${x.id}" aria-label="Quitar">${icon('x', 'sm')}</button></div>`).join('') : '<div class="sub">Sin archivos.</div>'; box.querySelectorAll('[data-fdel]').forEach((b) => (b.onclick = async () => { await del('/files/' + b.dataset.fdel); files = files.filter((x) => x.id != b.dataset.fdel); drawFiles(); })); };
  drawFiles();
  m.$('#fup')?.addEventListener('change', async (e) => { for (const file of e.target.files) { try { await post('/transactions/' + id + '/files', { name: file.name, mime: file.type, data: await toB64(file) }); } catch (er) { toast(er.message, 'error'); } } files = await get('/transactions/' + id + '/files'); drawFiles(); e.target.value = ''; });
  // ---- recurrente ----
  m.$('#recbtn')?.addEventListener('click', () => {
    const cur = +toCents(f.amount.value) || Math.abs(tx.amount), inc = kind === 'income', sub = modal({ title: 'Marcar como recurrente', body: `<form id="rcf"><label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(f.payee.value || tx.payee || '')}" required></label><div class="row c2"><label class="field"><span>Tipo</span><select class="input" name="kind">${[['bill', 'Factura'], ['subscription', 'Suscripción'], ['income', 'Ingreso']].map(([v, l]) => `<option value="${v}" ${(inc ? 'income' : 'bill') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="field"><span>Frecuencia</span><select class="input" name="frequency">${Object.entries(FREQ).map(([k, v]) => `<option value="${k}" ${k === 'monthly' ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div><label class="field"><span>Próxima fecha</span><input class="input" type="date" name="next_date" value="${(() => { const d = new Date(f.date.value + 'T00:00:00'); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 10); })()}"></label></form>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="rcok">Crear</button>' });
    sub.$('#rcok').onclick = async () => { const d = Object.fromEntries(new FormData(sub.$('#rcf'))); try { await post('/recurring', { kind: d.kind, name: d.name, amount: cur, frequency: d.frequency, next_date: d.next_date, account_id: +f.account_id.value, category_id: f.category_id.value ? +f.category_id.value : null, active: 1, autopay: 0 }); sub.close(); toast('Añadida a Facturas e ingresos'); } catch (er) { toast(er.message, 'error'); } };
  });
  // ---- crear regla ----
  m.$('#rulebtn')?.addEventListener('click', () => {
    const pat = (tx.original_payee || f.payee.value || '').trim(), sub = modal({ title: 'Crear regla', body: `<form id="rlf"><div class="row c2"><label class="field"><span>Si el beneficiario…</span><select class="input" name="match_type"><option value="contains">contiene</option><option value="equals">es igual a</option><option value="starts">empieza con</option></select></label><label class="field"><span>Texto</span><input class="input" name="pattern" value="${esc(pat)}" required></label></div><label class="field"><span>Renombrar a</span><input class="input" name="rename_to" value="${esc(f.payee.value)}"></label><label class="field"><span>Categoría</span><select class="input" name="category_id">${catOptions(f.category_id.value)}</select></label><label class="field" style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="apply" checked> <span style="margin:0">Aplicarla también a las transacciones existentes</span></label></form>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="rlok">Guardar regla</button>' });
    sub.$('#rlok').onclick = async () => { const d = Object.fromEntries(new FormData(sub.$('#rlf'))); try { await post('/rules', { match_type: d.match_type, pattern: d.pattern, rename_to: d.rename_to, category_id: d.category_id ? +d.category_id : null, tags: '' }); if (d.apply) await post('/rules/apply', {}); sub.close(); toast('Regla creada'); } catch (er) { toast(er.message, 'error'); } };
  });
  const setKind = (k) => {
    kind = k; m.$$('#kinds button').forEach((b) => b.classList.toggle('active', b.dataset.k === k));
    m.$('#toacct').style.display = k === 'transfer' ? '' : 'none'; m.$('#catf').style.display = k === 'transfer' || splits.length ? 'none' : '';
    m.$('#acl').textContent = k === 'transfer' ? 'Desde la cuenta' : 'Cuenta';
    if (isTransfer) m.$('#toacct').style.display = '';
  };
  m.$$('#kinds button').forEach((b) => (b.onclick = () => { if (!isTransfer) setKind(b.dataset.k); }));
  const drawSplits = () => {
    const box = m.$('#splitbox'); box.style.display = splits.length ? '' : 'none'; m.$('#catf').style.display = splits.length || kind === 'transfer' ? 'none' : '';
    if (!splits.length) return;
    box.innerHTML = `<div class="card pad" style="margin-bottom:14px"><h3 style="margin-bottom:10px">Divisiones</h3>${splits.map((s, i) => `<div class="row" style="grid-template-columns:2fr 1fr 1.4fr auto;margin-bottom:8px"><select class="input sm" data-i="${i}" data-f="category_id">${catOptions(s.category_id)}</select><input class="input sm num" data-i="${i}" data-f="amount" placeholder="0.00" value="${s.amount ? toDollars(Math.abs(s.amount)) : ''}"><input class="input sm" data-i="${i}" data-f="memo" placeholder="Nota" value="${esc(s.memo || '')}"><button type="button" class="btn ghost icon-only sm" data-rm="${i}">${icon('x', 'sm')}</button></div>`).join('')}
      <div class="actions"><button type="button" class="btn sm" id="addsplit">${icon('plus', 'sm')} Añadir</button><span class="muted" id="splitsum"></span></div></div>`;
    const sum = () => { const t = splits.reduce((a, s) => a + Math.abs(s.amount || 0), 0), tot = toCents(f.amount.value); m.$('#splitsum').textContent = `Dividido: ${(t / 100).toFixed(2)} de ${(tot / 100).toFixed(2)}`; };
    box.querySelectorAll('[data-f]').forEach((el) => (el.oninput = () => { const s = splits[el.dataset.i]; s[el.dataset.f] = el.dataset.f === 'amount' ? toCents(el.value) : el.value; sum(); }));
    box.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { splits.splice(b.dataset.rm, 1); drawSplits(); }));
    m.$('#addsplit').onclick = () => { splits.push({ category_id: '', amount: 0 }); drawSplits(); }; sum();
  };
  m.$('#splitbtn').onclick = () => { if (!splits.length) splits = [{ category_id: '', amount: 0 }, { category_id: '', amount: 0 }]; drawSplits(); };
  setKind(kind); drawSplits();
  m.$('#savetx').onclick = async () => {
    const d = Object.fromEntries(new FormData(f)); const abs = Math.abs(toCents(d.amount)); if (!abs) return toast('Ingresa un importe', 'error');
    const sign = isTransfer ? Math.sign(tx.amount) : kind === 'income' ? 1 : -1;
    const body = { account_id: +d.account_id, date: d.date, amount: sign * abs, payee: d.payee, memo: d.memo, status: d.status, tags: d.tags, check_no: d.check_no, tax_tag: d.tax_tag || null, flagged, excluded, reviewed };
    if (kind === 'transfer') { if (d.account_id === d.transfer_account_id) return toast('Elige cuentas distintas', 'error'); body.transfer_account_id = +d.transfer_account_id; }
    else if (splits.length) body.splits = splits.map((s) => ({ category_id: s.category_id || null, amount: sign * Math.abs(s.amount || 0), memo: s.memo })); else { body.category_id = d.category_id || null; if (id) body.splits = []; }
    if (splits.length && Math.abs(splits.reduce((a, s) => a + Math.abs(s.amount || 0), 0) - abs) > 0) return toast('Las divisiones deben sumar el importe total', 'error');
    try { const rr = id ? await put('/transactions/' + id, body) : await post('/transactions', body); m.close(); toast(rr?.queued ? 'Sin conexión: guardada en el dispositivo, se enviará al volver la red' : 'Transacción guardada'); onSaved?.(); if (id && body.category_id && String(body.category_id) !== String(tx.category_id || '')) offerRule(id, onSaved); } catch (e) { toast(e.message, 'error'); }
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); m.$('#savetx').click(); });
  m.$('#deltx')?.addEventListener('click', async () => { if (await confirmBox('¿Eliminar esta transacción?')) { await del('/transactions/' + id); m.close(); toast('Eliminada'); onSaved?.(); } });
}
