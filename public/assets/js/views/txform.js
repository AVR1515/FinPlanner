import { state, get, post, put, del, modal, esc, icon, catOptions, accountOptions, toCents, toDollars, today, toast, confirmBox } from '../core.js';

/** Opens the create/edit transaction dialog. */
export async function openTxForm({ id, account_id, onSaved } = {}) {
  let tx = null, payees = [];
  try { payees = await get('/payees'); } catch {}
  if (id) tx = await get('/transactions/' + id);
  const isTransfer = !!(tx && tx.transfer_id);
  let kind = tx ? (isTransfer ? 'transfer' : tx.amount > 0 ? 'income' : 'expense') : 'expense';
  let splits = tx?.splits?.map((s) => ({ ...s })) || [];
  const accts = state.accounts.filter((a) => !a.closed || (tx && a.id == tx.account_id));
  if (!accts.length) { toast('Primero crea una cuenta', 'error'); location.hash = '#/accounts'; return; }
  const m = modal({
    title: id ? 'Editar transacción' : 'Nueva transacción', wide: true,
    body: `<form id="txf"><div class="tabs" id="kinds" style="margin-bottom:16px"><button type="button" data-k="expense">Gasto</button><button type="button" data-k="income">Ingreso</button><button type="button" data-k="transfer">Transferencia</button></div>
      <div class="row c2"><label class="field"><span id="acl">Cuenta</span><select class="input" name="account_id">${accountOptions(tx?.account_id || account_id)}</select></label>
      <label class="field" id="toacct" style="display:none"><span>Hacia la cuenta</span><select class="input" name="transfer_account_id">${accountOptions(tx?.transfer_account_id)}</select></label></div>
      <div class="row c3"><label class="field"><span>Fecha</span><input class="input" type="date" name="date" value="${tx?.date || today()}" required></label>
      <label class="field"><span>Importe</span><input class="input num" name="amount" inputmode="decimal" placeholder="0.00" value="${tx ? toDollars(Math.abs(tx.amount)) : ''}" required></label>
      <label class="field"><span>Estado</span><select class="input" name="status">${['cleared:Confirmada', 'pending:Pendiente', 'reconciled:Reconciliada'].map((o) => { const [v, l] = o.split(':'); return `<option value="${v}" ${(tx?.status || 'cleared') === v ? 'selected' : ''}>${l}</option>`; }).join('')}</select></label></div>
      <div class="row c2"><label class="field"><span>Beneficiario</span><input class="input" name="payee" list="payees" value="${esc(tx?.payee || '')}" autocomplete="off"><datalist id="payees">${payees.map((p) => `<option value="${esc(p)}">`).join('')}</datalist></label>
      <label class="field" id="catf"><span>Categoría</span><select class="input" name="category_id">${catOptions(tx?.category_id)}</select></label></div>
      <div id="splitbox" style="display:none"></div>
      <div class="row c2"><label class="field"><span>Etiquetas</span><input class="input" name="tags" placeholder="viaje, trabajo" value="${esc(tx?.tags || '')}"><div class="hint">Separadas por comas</div></label>
      <label class="field"><span>Nota</span><input class="input" name="memo" value="${esc(tx?.memo || '')}"></label></div>
      <button class="btn sm ghost" type="button" id="splitbtn" ${isTransfer ? 'style="display:none"' : ''}>${icon('tag', 'sm')} Dividir en categorías</button></form>`,
    foot: `${id ? `<button class="btn danger" id="deltx" style="margin-right:auto">${icon('trash-2', 'sm')} Eliminar</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="savetx">Guardar</button>`,
  });
  const f = m.$('#txf');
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
    const body = { account_id: +d.account_id, date: d.date, amount: sign * abs, payee: d.payee, memo: d.memo, status: d.status, tags: d.tags };
    if (kind === 'transfer') { if (d.account_id === d.transfer_account_id) return toast('Elige cuentas distintas', 'error'); body.transfer_account_id = +d.transfer_account_id; }
    else if (splits.length) body.splits = splits.map((s) => ({ category_id: s.category_id || null, amount: sign * Math.abs(s.amount || 0), memo: s.memo })); else { body.category_id = d.category_id || null; if (id) body.splits = []; }
    if (splits.length && Math.abs(splits.reduce((a, s) => a + Math.abs(s.amount || 0), 0) - abs) > 0) return toast('Las divisiones deben sumar el importe total', 'error');
    try { id ? await put('/transactions/' + id, body) : await post('/transactions', body); m.close(); toast('Transacción guardada'); onSaved?.(); } catch (e) { toast(e.message, 'error'); }
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); m.$('#savetx').click(); });
  m.$('#deltx')?.addEventListener('click', async () => { if (await confirmBox('¿Eliminar esta transacción?')) { await del('/transactions/' + id); m.close(); toast('Eliminada'); onSaved?.(); } });
}
