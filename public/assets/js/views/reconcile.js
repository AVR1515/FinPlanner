import { get, post, esc, money, moneyCls, fmtDate, modal, toast, toCents, today } from '../core.js';

/** Guided reconciliation of an account against a bank statement. */
export async function openReconcile(accountId, onDone) {
  const d = await get('/reconcile/' + accountId);
  const m = modal({ title: 'Reconciliar · ' + d.account.name, wide: true, body: `<div class="row c3" style="margin-bottom:14px"><label class="field"><span>Fecha del estado de cuenta</span><input class="input" type="date" id="sdate" value="${today()}"></label>
    <label class="field"><span>Saldo final del estado de cuenta</span><input class="input num" id="send" placeholder="0.00" inputmode="decimal"><div class="hint">Para tarjetas y préstamos usa negativo.</div></label>
    <div class="field"><span>Saldo reconciliado anterior</span><div class="num" style="padding:8px 0;font-weight:600">${money(d.reconciled_balance)}</div></div></div>
    <div class="card" style="margin-bottom:14px"><div class="table-wrap" style="max-height:340px;overflow:auto"><table class="t"><thead><tr><th style="width:34px"><input type="checkbox" id="all"></th><th>Fecha</th><th>Beneficiario</th><th class="r">Importe</th></tr></thead><tbody>${d.transactions.length ? d.transactions.map((t) => `<tr><td><input type="checkbox" data-id="${t.id}" data-d="${t.date}" data-a="${t.amount}"></td><td class="num">${fmtDate(t.date)}</td><td>${esc(t.payee || '—')}${t.status === 'pending' ? ' <span class="chip warn">Pendiente</span>' : ''}</td><td class="r num ${moneyCls(t.amount)}">${money(t.amount, { sign: t.amount > 0 })}</td></tr>`).join('') : '<tr><td colspan="4" class="muted" style="padding:20px">Todas las transacciones ya están reconciliadas.</td></tr>'}</tbody></table></div></div>
    <div class="grid g3 keep2"><div><div class="muted">Marcadas</div><b id="cnt">0</b></div><div><div class="muted">Saldo reconciliado resultante</div><b class="num" id="cal">${money(d.reconciled_balance)}</b></div><div><div class="muted">Diferencia</div><b class="num" id="diff">—</b></div></div>
    ${d.history.length ? `<details style="margin-top:14px" class="sub"><summary style="cursor:pointer;font-weight:600">Reconciliaciones anteriores</summary>${d.history.map((h) => `<div class="list-item"><div class="grow">${fmtDate(h.statement_date)}</div><span class="num">${money(+h.ending_balance)}</span><span class="muted">${h.tx_count} tx${+h.adjustment ? ' · ajuste ' + money(+h.adjustment) : ''}</span></div>`).join('')}</details>` : ''}`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn" id="aibtn" style="display:none" title="Analiza los movimientos pendientes con tu IA">✨ Analizar con IA</button><button class="btn" id="adj" title="Crea una transacción de ajuste por la diferencia">Finalizar con ajuste</button><button class="btn primary" id="fin" disabled>Finalizar</button>` });
  const boxes = () => m.$$('[data-id]');
  const calc = () => {
    const sel = boxes().filter((b) => b.checked); const sum = sel.reduce((s, b) => s + +b.dataset.a, 0); const cal = d.reconciled_balance + sum; const endV = m.$('#send').value.trim();
    m.$('#cnt').textContent = sel.length; m.$('#cal').textContent = money(cal);
    const dEl = m.$('#diff'); const df = toCents(endV) - cal; const ok = endV !== '' && df === 0;
    if (endV === '') { dEl.textContent = '—'; dEl.className = 'num'; } else { dEl.textContent = money(df); dEl.className = 'num ' + (df === 0 ? 'pos' : 'neg'); }
    m.$('#fin').disabled = !ok; m.$('#adj').disabled = endV === '' || ok;
  };
  m.el.addEventListener('input', calc); m.el.addEventListener('change', calc);
  m.$('#all').onchange = (e) => { const sd = m.$('#sdate').value; boxes().forEach((b) => (b.checked = e.target.checked && b.dataset.d <= sd)); calc(); };
  get('/ai/settings').then((a) => { if (a.enabled) m.$('#aibtn').style.display = ''; }).catch(() => {});
  m.$('#aibtn').onclick = async (e) => {
    const sb = m.$('#send').value.trim(); if (sb === '') return toast('Escribe primero el saldo final del estado de cuenta', 'error');
    e.target.disabled = true; e.target.textContent = 'Analizando…';
    try { const r = await post('/ai/reconcile', { account_id: accountId, statement_balance: toCents(sb) }); const box = m.$('#aires') || m.$('#cnt').closest('.grid').insertAdjacentElement('afterend', Object.assign(document.createElement('div'), { id: 'aires' }));
      box.innerHTML = `<div class="alert info" style="margin-top:12px;display:block"><b>✨ Análisis de IA</b><p>${esc(r.summary || 'Sin hallazgos.')}</p>${r.findings.map((f) => `<div style="margin-top:6px">• ${esc(f.reason)} <span class="muted">(${f.ids.map((i) => '#' + i).join(', ')})</span>${f.action ? ` — <i>${esc(f.action)}</i>` : ''}</div>`).join('')}</div>`; }
    catch (err) { toast(err.message, 'error'); } e.target.disabled = false; e.target.textContent = '✨ Analizar con IA';
  };
  const submit = async (adjust) => {
    try { const r = await post('/reconcile/' + accountId, { statement_date: m.$('#sdate').value, ending_balance: toCents(m.$('#send').value), ids: boxes().filter((b) => b.checked).map((b) => +b.dataset.id), adjust }); m.close(); toast(r.adjustment ? `Reconciliada con ajuste de ${money(r.adjustment)}` : 'Cuenta reconciliada'); onDone?.(); }
    catch (e) { toast(e.message, 'error'); }
  };
  m.$('#fin').onclick = () => submit(false); m.$('#adj').onclick = () => submit(true); calc();
}
