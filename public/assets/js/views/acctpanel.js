import { state, esc, icon, money } from '../core.js';

const GROUPS = [
  { key: 'bank', name: 'Bancos', subs: [['Efectivo y cuentas corrientes', ['checking', 'cash']], ['Crédito', ['credit']], ['Ahorros', ['savings']]] },
  { key: 'inv', name: 'Inversiones', subs: [['Corretaje', ['investment']], ['Jubilación', ['retirement']]] },
  { key: 'asset', name: 'Activos', subs: [['Propiedades y otros', ['asset']]] },
  { key: 'liab', name: 'Pasivos', subs: [['Préstamos e hipotecas', ['loan', 'mortgage', 'liability']]] },
];
const closed = () => JSON.parse(localStorage.getItem('fp_ap_closed') || '[]');
const setClosed = (a) => localStorage.setItem('fp_ap_closed', JSON.stringify(a));

/** Grouped accounts tree (Banking / Investments / Assets / Liabilities) with subtotals. */
export function accountsPanelHTML(selected = '') {
  const open = state.accounts.filter((a) => !a.closed && !a.hidden); const cl = closed(); const sum = (l) => l.reduce((s, a) => s + a.balance, 0);
  const total = sum(open.filter((a) => a.is_asset)) + sum(open.filter((a) => !a.is_asset));
  let h = `<div class="card acct-panel"><div class="ap-head"><h2>Cuentas</h2><a href="#/accounts" class="btn ghost sm">${icon('plus', 'sm')} Gestionar</a></div><div class="ap-all ${selected === '' ? 'sel' : ''}" data-ap="">Todas las cuentas<b class="num">${money(total)}</b></div>`;
  for (const g of GROUPS) {
    const subs = g.subs.map(([n, types]) => [n, open.filter((a) => types.includes(a.type))]).filter(([, l]) => l.length); if (!subs.length) continue;
    const all = subs.flatMap(([, l]) => l);
    h += `<div class="ap-group ${cl.includes(g.key) ? 'closed' : ''}" data-g="${g.key}"><div class="ap-row" data-toggle="${g.key}"><span>${icon('chevron-down', 'caret')} ${g.name}</span><b class="num ${sum(all) < 0 ? 'neg' : ''}">${money(sum(all))}</b></div><div class="ap-body">`;
    for (const [n, l] of subs) { const k = g.key + ':' + n; h += `<div class="ap-sub ${cl.includes(k) ? 'closed' : ''}"><div class="ap-row" data-toggle="${esc(k)}"><span>${icon('chevron-down', 'caret')} ${n}</span><span class="num">${money(sum(l))}</span></div><div class="ap-body">${l.map((a) => `<div class="ap-acct ${String(a.id) === String(selected) ? 'sel' : ''}" data-ap="${a.id}"><span>${esc(a.name)}</span><span class="num ${a.balance < 0 ? 'neg' : ''}">${money(a.balance)}</span></div>`).join('')}</div></div>`; }
    h += '</div></div>';
  }
  return h + '</div>';
}
/** Wires up collapse + selection. onSelect(accountId|'') */
export function bindAccountsPanel(root, onSelect) {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]'); if (t) { const k = t.dataset.toggle; t.parentElement.classList.toggle('closed'); const c = closed(); const i = c.indexOf(k); i >= 0 ? c.splice(i, 1) : c.push(k); setClosed(c); return; }
    const a = e.target.closest('[data-ap]'); if (a) onSelect(a.dataset.ap);
  });
}
