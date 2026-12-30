import { money, esc, fmtDate } from '../core.js';

const GRAD = ['#4f46e5,#7c3aed', '#0891b2,#38bdf8', '#059669,#34d399', '#ea580c,#fb923c', '#ca8a04,#facc15', '#db2777,#f472b6', '#475569,#94a3b8'];
export const utilLabel = (p) => (p < 10 ? ['Bajo', 'pos'] : p < 30 ? ['Saludable', 'pos'] : p < 50 ? ['Alto', 'warn'] : ['Muy alto', 'neg']);

/** Resumen de tarjetas de crédito: límite, crédito disponible, uso, tasa y próximos pagos. */
export function cardsSummary(cards, ins) {
  if (!cards.length) return '';
  const owed = (a) => Math.max(0, -a.balance), withLim = cards.filter((a) => a.credit_limit > 0), lim = withLim.reduce((t, a) => t + a.credit_limit, 0), used = withLim.reduce((t, a) => t + owed(a), 0), bal = cards.reduce((t, a) => t + a.balance, 0);
  const pct = lim ? (used / lim) * 100 : null, [pl, pc] = pct == null ? ['', ''] : utilLabel(pct);
  const stat = (t, v, extra = '') => `<div class="card pad" style="box-shadow:none"><div class="muted" style="font-size:12.5px">${t}</div><div class="num" style="font-size:22px;font-weight:700;margin-top:2px">${v}</div>${extra}</div>`;
  const tile = (a, i) => { const u = ins[a.id]?.utilization ?? (a.credit_limit > 0 ? Math.round((owed(a) / a.credit_limit) * 1000) / 10 : null), [l, c] = u == null ? ['', ''] : utilLabel(u), g = GRAD[i % GRAD.length];
    return `<a href="#/transactions?account_id=${a.id}" style="min-width:250px;flex:1;max-width:330px;border-radius:14px;padding:16px;color:#fff;text-decoration:none;background:linear-gradient(135deg,${g});display:flex;flex-direction:column;gap:12px;box-shadow:var(--shadow)">
      <div style="font-weight:700;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.name)}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b class="num" style="font-size:20px;white-space:nowrap">${money(a.balance)}</b>${u == null ? '<span style="font-size:11.5px;opacity:.9">Sin límite</span>' : `<span style="background:rgba(255,255,255,.22);border-radius:6px;padding:2px 8px;font-size:12px;font-weight:600;white-space:nowrap">${Math.round(u)}% · ${l}</span>`}</div>
      <div style="height:6px;border-radius:3px;background:rgba(255,255,255,.28);overflow:hidden"><i style="display:block;height:100%;width:${Math.min(100, u || 0)}%;background:#fff"></i></div>
      <div style="display:flex;justify-content:space-between;font-size:12px;opacity:.95"><span>${a.credit_limit ? '/ ' + money(a.credit_limit, { round: true }) + ' límite' : 'Edita la cuenta para añadir el límite'}</span><span>${a.apr ? (a.apr / 100).toFixed(2) + '% APR' : '– % APR'}</span></div></a>`; };
  const due = cards.map((a) => ({ a, d: ins[a.id]?.next_due })).filter((x) => x.d && owed(x.a) > 0).sort((x, y) => x.d.localeCompare(y.d)), dueTot = due.reduce((t, x) => t + owed(x.a), 0), td = new Date().toISOString().slice(0, 10);
  const days = (d) => Math.round((new Date(d) - new Date(td)) / 864e5);
  return `<div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Resumen de tarjetas</h2><div class="sub">${cards.length} tarjeta${cards.length > 1 ? 's' : ''} de crédito</div></div></div><div class="card-body">
    <div class="grid g4" style="margin-bottom:14px">${stat('Saldo total', `<span class="${bal < 0 ? 'neg' : ''}">${money(bal)}</span>`)}${stat('Límite total', lim ? money(lim) : '–')}${stat('Crédito disponible', lim ? money(lim - used) : '–')}${stat('Crédito usado', pct == null ? '–' : Math.round(pct) + '%', pct == null ? '' : `<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><div style="flex:1;height:6px;border-radius:3px;background:var(--surface-3);overflow:hidden"><i style="display:block;height:100%;width:${Math.min(100, pct)}%;background:var(--${pc === 'pos' ? 'pos' : pc === 'warn' ? 'warn' : 'neg'}, #4f46e5)"></i></div><span class="chip ${pc}">${pl}</span></div>`)}</div>
    <div style="display:flex;gap:14px;overflow-x:auto;padding-bottom:6px">${cards.map(tile).join('')}</div>
    <h3 style="margin:18px 0 8px">Pagos próximos</h3>${due.length ? `<div class="sub" style="margin-bottom:6px">Total por pagar: <b class="num">${money(dueTot)}</b> (saldo completo de cada tarjeta)</div>` + due.map(({ a, d }) => `<div class="list-item"><div class="grow"><b>${esc(a.name)}</b><div class="cell-sub">${fmtDate(d)} · ${days(d) === 0 ? 'hoy' : days(d) === 1 ? 'mañana' : 'en ' + days(d) + ' días'}</div></div><b class="num neg">${money(owed(a))}</b></div>`).join('') : '<div class="sub">Indica el día de pago de cada tarjeta (editar cuenta → «Día de pago») para ver aquí los vencimientos.</div>'}</div></div>`;
}
