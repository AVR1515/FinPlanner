import { openReconcile } from './reconcile.js';
import { cardsSummary } from './cards-summary.js';
import { sparkline, donutBlock, barChart, PALETTE } from '../charts.js';
import { state, get, post, put, del, esc, icon, money, modal, toast, toCents, toDollars, typeIcon, typeLabel, ACCOUNT_TYPES, confirmBox, empty, fmtDate, formData, refreshState, splitTabs } from '../core.js';

export async function render(el) {
  let ins = {};
  const loadIns = async () => { try { const r = await get('/accounts/insights'); ins = Object.fromEntries(r.accounts.map((x) => [x.id, x])); } catch { ins = {}; } };
  await loadIns();
  const draw = () => {
    const accts = state.accounts; const open = accts.filter((a) => !a.closed); const assets = open.filter((a) => a.is_asset), liabs = open.filter((a) => !a.is_asset);
    const sum = (l) => l.reduce((s, a) => s + Math.abs(a.balance), 0);
    const group = (title, list, total) => `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>${title}</h2><b class="num">${money(total)}</b></div><div class="card-body" style="padding-top:6px">${list.length ? list.map(row).join('') : '<div class="sub" style="padding:12px 0">Sin cuentas</div>'}</div></div>`;
    const extra = (a) => { const i = ins[a.id]; if (!i) return ''; const ch = i.change_12m; return `<div class="hide-m" style="text-align:right;min-width:150px">${sparkline(i.series, ch >= 0 ? '#16a34a' : '#dc2626', 90, 26)}<div class="cell-sub">${ch >= 0 ? '▲' : '▼'} ${money(Math.abs(ch), { round: true })} en 12 m</div></div>`; };
    const badges = (a) => { const i = ins[a.id]; if (!i) return ''; return (i.stale ? ` <span class="chip warn" title="Último movimiento: ${i.last}">Sin movimientos 45+ días</span>` : '') + (i.utilization != null ? ` <span class="chip ${i.utilization > 70 ? 'neg' : i.utilization > 30 ? 'warn' : 'pos'}">Uso ${i.utilization}%</span>` : '') + (i.monthly_interest ? ` <span class="chip" title="Interés mensual estimado">Interés ~${money(i.monthly_interest)}/mes</span>` : ''); };
    const row = (a) => `<div class="list-item"><div class="ico-badge">${icon(typeIcon(a.type))}</div><div class="grow" style="min-width:0"><a href="#/transactions?account_id=${a.id}" style="color:var(--text);font-weight:600" class="ellipsis">${esc(a.name)}</a><div class="cell-sub">${typeLabel(a.type)}${a.institution ? ' · ' + esc(a.institution) : ''}${a.last_synced ? ' · sincronizada ' + fmtDate(a.last_synced.slice(0, 10), { month: 'short', day: 'numeric' }) : ''}${a.tx_count ? ' · ' + a.tx_count + ' transacciones' : ''}${badges(a)}</div></div>
      ${extra(a)}<b class="num ${a.balance < 0 ? 'neg' : ''}" style="font-size:15px">${money(a.balance)}</b>${a.tx_count ? `<button class="btn ghost icon-only sm" data-rec="${a.id}" title="Reconciliar" aria-label="Reconciliar">${icon('check', 'sm')}</button>` : ''}<button class="btn ghost icon-only sm" data-edit="${a.id}" aria-label="Editar">${icon('pencil', 'sm')}</button></div>`;
    const overview = (A, L) => { if (!A.length && !L.length) return ''; const byType = {}; A.forEach((a) => { if (a.balance > 0) byType[typeLabel(a.type)] = (byType[typeLabel(a.type)] || 0) + a.balance; });
      const items = Object.entries(byType).map(([name, value], i) => ({ name, value, color: PALETTE[i % 10] })); const debts = L.filter((a) => a.balance < 0).sort((a, b) => a.balance - b.balance).slice(0, 8);
      const cc = L.filter((a) => ins[a.id]?.utilization != null), lim = cc.reduce((t, a) => t + (a.credit_limit || 0), 0), used = cc.reduce((t, a) => t - a.balance, 0), intr = L.reduce((t, a) => t + (ins[a.id]?.monthly_interest || 0), 0);
      return `<div class="grid g2" style="margin-bottom:18px;grid-template-columns:repeat(2,minmax(0,1fr))"><div class="card"><div class="card-head"><h2>Dónde está tu dinero</h2></div><div class="card-body">${items.length ? donutBlock(items, ['Activos', money(items.reduce((t, x) => t + x.value, 0), { round: true })]) : '<div class="sub">Sin saldos positivos.</div>'}</div></div>
        <div class="card"><div class="card-head"><div><h2>Tus deudas</h2><div class="sub">${cc.length ? `Uso de crédito global ${lim ? Math.round((used / lim) * 100) : 0}% de ${money(lim, { round: true })}` : 'Añade el límite de tus tarjetas (editar cuenta) para ver el uso de crédito'}${intr ? ` · interés estimado ~${money(intr)}/mes` : ''}</div></div></div><div class="card-body">${debts.length ? barChart({ labels: debts.map((a) => a.name.slice(0, 12)), series: [{ name: 'Deuda', color: '#dc2626', values: debts.map((a) => -a.balance) }], height: 230, width: 520 }) : '<div class="sub">Sin deudas. 🎉</div>'}</div></div></div>`; };
    const closed = accts.filter((a) => a.closed);
    el.innerHTML = `<div class="page-head"><div><h1>Cuentas</h1><p>Todas tus cuentas con su saldo actual.</p></div><div class="actions"><a class="btn" href="#/settings/import">${icon('upload', 'sm')} Importar</a><a class="btn" href="#/settings/connections">${icon('link', 'sm')} Conectar banco</a><button class="btn primary" id="add">${icon('plus', 'sm')} Nueva cuenta</button></div></div>
      <div class="grid g3" style="margin-bottom:18px"><div class="card pad stat"><div class="label">Activos</div><div class="value num pos">${money(sum(assets), { round: true })}</div></div><div class="card pad stat"><div class="label">Pasivos</div><div class="value num neg">${money(sum(liabs), { round: true })}</div></div><div class="card pad stat"><div class="label">Patrimonio neto</div><div class="value num">${money(sum(assets) - sum(liabs), { round: true })}</div></div></div>
      ${accts.length ? cardsSummary(open.filter((a) => a.type === 'credit'), ins) + overview(assets, liabs) + `<div class="grid g2" style="align-items:start;grid-template-columns:repeat(2,minmax(0,1fr))"><div>${group('Activos', assets, sum(assets))}</div><div>${group('Pasivos', liabs, sum(liabs))}${closed.length ? `<div class="card"><div class="card-head"><h2>Cerradas</h2></div><div class="card-body" style="padding-top:6px">${closed.map(row).join('')}</div></div>` : ''}</div></div>` : empty('landmark', 'Aún no tienes cuentas', 'Añade tu primera cuenta o importa datos desde Quicken.', '<button class="btn primary" id="add2">Nueva cuenta</button>')}`;
    { const c = [...el.children]; splitTabs(el, 'accounts', [['Resumen', [c[1], c[3]]], ['Tarjetas de crédito', [c[2]]], ['Todas las cuentas', [c[4]]]]); }
    el.querySelector('#add')?.addEventListener('click', () => form()); el.querySelector('#add2')?.addEventListener('click', () => form());
    el.querySelectorAll('[data-rec]').forEach((b) => (b.onclick = () => openReconcile(b.dataset.rec, reload)));
    el.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => form(state.accounts.find((a) => a.id == b.dataset.edit))));
  };
  const reload = async () => { await refreshState(); await loadIns(); draw(); };
  const form = (a) => {
    const m = modal({ title: a ? 'Editar cuenta' : 'Nueva cuenta', body: `<form id="af"><label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(a?.name || '')}" required></label>
      <div class="row c2"><label class="field"><span>Tipo</span><select class="input" name="type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}" ${a?.type === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label><label class="field"><span>Institución</span><input class="input" name="institution" value="${esc(a?.institution || '')}"></label></div>
      ${a ? `<label class="field"><span>Saldo actual</span><input class="input num" name="set_balance" value="${toDollars(a.balance)}"><div class="hint">Ajusta el saldo inicial para que coincida con tu banco. Para pasivos usa un número negativo.</div></label>` : `<label class="field"><span>Saldo inicial</span><input class="input num" name="opening" value="0.00"><div class="hint">Para tarjetas y préstamos usa un número negativo (lo que debes).</div></label>`}
      <div class="row c3"><label class="field"><span>Límite de crédito</span><input class="input num" name="credit_limit" value="${a?.credit_limit ? toDollars(a.credit_limit) : ''}" placeholder="Solo tarjetas"></label><label class="field"><span>Tasa anual (APR %)</span><input class="input num" name="apr" value="${a?.apr ? (a.apr / 100).toFixed(2) : ''}" placeholder="Ej. 24.99"></label><label class="field"><span>Día de pago</span><input class="input num" name="due_day" type="number" min="0" max="31" value="${a?.due_day || ''}" placeholder="1-31"></label></div>
      ${a ? `<label class="field" style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="closed" ${a.closed ? 'checked' : ''}> <span style="margin:0">Cuenta cerrada</span></label>` : ''}</form>`,
      foot: `${a ? `<button class="btn danger" id="del" style="margin-right:auto">${icon('trash-2', 'sm')} Eliminar</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="save">Guardar</button>` });
    m.$('#save').onclick = async () => {
      const d = formData(m.$('#af')); try {
        if (a) await put('/accounts/' + a.id, { name: d.name, type: d.type, institution: d.institution, closed: d.closed ? 1 : 0, set_balance: toCents(d.set_balance), credit_limit: toCents(d.credit_limit || '0'), apr: Math.round(parseFloat(d.apr || '0') * 100) || 0, due_day: Math.min(31, Math.max(0, parseInt(d.due_day || '0', 10) || 0)) });
        else await post('/accounts', { name: d.name, type: d.type, institution: d.institution, opening_balance: toCents(d.opening), credit_limit: toCents(d.credit_limit || '0'), apr: Math.round(parseFloat(d.apr || '0') * 100) || 0, due_day: Math.min(31, Math.max(0, parseInt(d.due_day || '0', 10) || 0)) });
        m.close(); toast('Cuenta guardada'); reload();
      } catch (e) { toast(e.message, 'error'); }
    };
    m.$('#af').addEventListener('submit', (e) => { e.preventDefault(); m.$('#save').click(); });
    m.$('#del')?.addEventListener('click', async () => { if (await confirmBox(`¿Eliminar "${a.name}" y todas sus ${a.tx_count} transacciones? No se puede deshacer.`)) { await del('/accounts/' + a.id); m.close(); toast('Cuenta eliminada'); reload(); } });
  };
  draw();
}
