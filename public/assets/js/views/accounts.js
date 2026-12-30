import { openReconcile } from './reconcile.js';
import { state, get, post, put, del, esc, icon, money, modal, toast, toCents, toDollars, typeIcon, typeLabel, ACCOUNT_TYPES, confirmBox, empty, fmtDate, formData, refreshState } from '../core.js';

export async function render(el) {
  const draw = () => {
    const accts = state.accounts; const open = accts.filter((a) => !a.closed); const assets = open.filter((a) => a.is_asset), liabs = open.filter((a) => !a.is_asset);
    const sum = (l) => l.reduce((s, a) => s + Math.abs(a.balance), 0);
    const group = (title, list, total) => `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>${title}</h2><b class="num">${money(total)}</b></div><div class="card-body" style="padding-top:6px">${list.length ? list.map(row).join('') : '<div class="sub" style="padding:12px 0">Sin cuentas</div>'}</div></div>`;
    const row = (a) => `<div class="list-item"><div class="ico-badge">${icon(typeIcon(a.type))}</div><div class="grow"><a href="#/transactions?account_id=${a.id}" style="color:var(--text);font-weight:600" class="ellipsis">${esc(a.name)}</a><div class="cell-sub">${typeLabel(a.type)}${a.institution ? ' · ' + esc(a.institution) : ''}${a.last_synced ? ' · sincronizada ' + fmtDate(a.last_synced.slice(0, 10), { month: 'short', day: 'numeric' }) : ''}${a.tx_count ? ' · ' + a.tx_count + ' transacciones' : ''}</div></div>
      <b class="num ${a.balance < 0 ? 'neg' : ''}" style="font-size:15px">${money(a.balance)}</b>${a.tx_count ? `<button class="btn ghost icon-only sm" data-rec="${a.id}" title="Reconciliar" aria-label="Reconciliar">${icon('check', 'sm')}</button>` : ''}<button class="btn ghost icon-only sm" data-edit="${a.id}" aria-label="Editar">${icon('pencil', 'sm')}</button></div>`;
    const closed = accts.filter((a) => a.closed);
    el.innerHTML = `<div class="page-head"><div><h1>Cuentas</h1><p>Todas tus cuentas con su saldo actual.</p></div><div class="actions"><a class="btn" href="#/settings/import">${icon('upload', 'sm')} Importar</a><a class="btn" href="#/settings/connections">${icon('link', 'sm')} Conectar banco</a><button class="btn primary" id="add">${icon('plus', 'sm')} Nueva cuenta</button></div></div>
      <div class="grid g3" style="margin-bottom:18px"><div class="card pad stat"><div class="label">Activos</div><div class="value num pos">${money(sum(assets), { round: true })}</div></div><div class="card pad stat"><div class="label">Pasivos</div><div class="value num neg">${money(sum(liabs), { round: true })}</div></div><div class="card pad stat"><div class="label">Patrimonio neto</div><div class="value num">${money(sum(assets) - sum(liabs), { round: true })}</div></div></div>
      ${accts.length ? `<div class="grid g2" style="align-items:start"><div>${group('Activos', assets, sum(assets))}</div><div>${group('Pasivos', liabs, sum(liabs))}${closed.length ? `<div class="card"><div class="card-head"><h2>Cerradas</h2></div><div class="card-body" style="padding-top:6px">${closed.map(row).join('')}</div></div>` : ''}</div></div>` : empty('landmark', 'Aún no tienes cuentas', 'Añade tu primera cuenta o importa datos desde Quicken.', '<button class="btn primary" id="add2">Nueva cuenta</button>')}`;
    el.querySelector('#add')?.addEventListener('click', () => form()); el.querySelector('#add2')?.addEventListener('click', () => form());
    el.querySelectorAll('[data-rec]').forEach((b) => (b.onclick = () => openReconcile(b.dataset.rec, reload)));
    el.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => form(state.accounts.find((a) => a.id == b.dataset.edit))));
  };
  const reload = async () => { await refreshState(); draw(); };
  const form = (a) => {
    const m = modal({ title: a ? 'Editar cuenta' : 'Nueva cuenta', body: `<form id="af"><label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(a?.name || '')}" required></label>
      <div class="row c2"><label class="field"><span>Tipo</span><select class="input" name="type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}" ${a?.type === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label><label class="field"><span>Institución</span><input class="input" name="institution" value="${esc(a?.institution || '')}"></label></div>
      ${a ? `<label class="field"><span>Saldo actual</span><input class="input num" name="set_balance" value="${toDollars(a.balance)}"><div class="hint">Ajusta el saldo inicial para que coincida con tu banco. Para pasivos usa un número negativo.</div></label>` : `<label class="field"><span>Saldo inicial</span><input class="input num" name="opening" value="0.00"><div class="hint">Para tarjetas y préstamos usa un número negativo (lo que debes).</div></label>`}
      ${a ? `<label class="field" style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="closed" ${a.closed ? 'checked' : ''}> <span style="margin:0">Cuenta cerrada</span></label>` : ''}</form>`,
      foot: `${a ? `<button class="btn danger" id="del" style="margin-right:auto">${icon('trash-2', 'sm')} Eliminar</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="save">Guardar</button>` });
    m.$('#save').onclick = async () => {
      const d = formData(m.$('#af')); try {
        if (a) await put('/accounts/' + a.id, { name: d.name, type: d.type, institution: d.institution, closed: d.closed ? 1 : 0, set_balance: toCents(d.set_balance) });
        else await post('/accounts', { name: d.name, type: d.type, institution: d.institution, opening_balance: toCents(d.opening) });
        m.close(); toast('Cuenta guardada'); reload();
      } catch (e) { toast(e.message, 'error'); }
    };
    m.$('#af').addEventListener('submit', (e) => { e.preventDefault(); m.$('#save').click(); });
    m.$('#del')?.addEventListener('click', async () => { if (await confirmBox(`¿Eliminar "${a.name}" y todas sus ${a.tx_count} transacciones? No se puede deshacer.`)) { await del('/accounts/' + a.id); m.close(); toast('Cuenta eliminada'); reload(); } });
  };
  draw();
}
