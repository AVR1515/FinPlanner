import { get, post, modal, esc, money, toast, icon, refreshState } from '../core.js';

/** Paso de vinculación: decide a qué cuenta tuya corresponde cada cuenta del banco, o si se crea o se ignora. */
export function openLinkModal(pv, onDone) {
  const opt = (a, sel) => `<option value="link:${a.id}" ${sel === 'link:' + a.id ? 'selected' : ''}>Vincular con: ${esc(a.name)}${a.linked ? ' (ya vinculada)' : ''}</option>`;
  const rows = pv.accounts.map((a, i) => { const sel = a.ignored ? 'ignore' : a.linked_account_id ? 'link:' + a.linked_account_id : a.suggested_account_id ? 'link:' + a.suggested_account_id : 'new';
    return `<div class="list-item" style="gap:12px;align-items:flex-start"><div class="grow" style="min-width:0"><b>${esc(a.org ? a.org + ' · ' : '')}${esc(a.name)}</b><div class="cell-sub">Saldo en el banco ${money(a.balance)}${a.suggested_account_id && !a.linked_account_id ? ' · coincidencia sugerida' : ''}</div></div><select class="input sm" data-i="${i}" style="max-width:280px"><option value="new" ${sel === 'new' ? 'selected' : ''}>Crear cuenta nueva</option>${pv.mine.map((m) => opt(m, sel)).join('')}<option value="ignore" ${sel === 'ignore' ? 'selected' : ''}>Ignorar esta cuenta</option></select></div>`; }).join('');
  const m = modal({ title: 'Vincular cuentas del banco', wide: true, body: `<p class="sub" style="margin-bottom:10px">Elige a qué cuenta de FinPlanner corresponde cada cuenta de tu banco. Si ya importaste tu historial (CSV/Quicken), <b>vincúlala</b>: los movimientos repetidos se enlazan en vez de duplicarse y el saldo se ajusta al del banco.</p>${rows || '<div class="sub">El banco no devolvió cuentas.</div>'}${pv.warnings?.length ? `<div class="alert warn" style="margin-top:10px">${esc(pv.warnings.map((w) => (typeof w === 'string' ? w : JSON.stringify(w))).join('; '))}</div>` : ''}`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="lk">Guardar y sincronizar</button>' });
  m.$('#lk').onclick = async () => {
    const used = new Set(), links = [];
    for (const s of m.el.querySelectorAll('select[data-i]')) { const a = pv.accounts[+s.dataset.i], [act, id] = s.value.split(':'); if (act === 'link') { if (used.has(id)) return toast('Dos cuentas del banco no pueden vincularse a la misma cuenta tuya', 'error'); used.add(id); } links.push({ sf_id: a.sf_id, action: act, account_id: id ? +id : null }); }
    const b = m.$('#lk'); b.disabled = true; b.textContent = 'Sincronizando…';
    try { const r = await post(`/connections/${pv.id}/links`, { links }); m.close(); await refreshState(); toast(`Listo: ${r.accounts_new} cuentas nuevas, ${r.transactions_new} movimientos nuevos${r.transactions_linked ? `, ${r.transactions_linked} enlazados con tu historial` : ''}`); onDone?.(); } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Guardar y sincronizar'; }
  };
}

/** Pide un token nuevo cuando el acceso fue revocado o venció. */
export function openReconnect(id, onDone) {
  const m = modal({ title: 'Reconectar SimpleFIN', body: '<p class="sub" style="margin-bottom:10px">Genera un Setup Token nuevo en bridge.simplefin.org y pégalo aquí. Tus cuentas y movimientos se conservan.</p><input class="input" id="rt" placeholder="Setup Token nuevo">', foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="rk">Reconectar</button>' });
  m.$('#rk').onclick = async () => { const b = m.$('#rk'); b.disabled = true; try { const r = await post(`/connections/${id}/reconnect`, { token: m.$('#rt').value }); m.close(); await refreshState(); toast(`Reconectado: +${r.transactions_new} movimientos`); onDone?.(); } catch (e) { toast(e.message, 'error'); b.disabled = false; } };
}
