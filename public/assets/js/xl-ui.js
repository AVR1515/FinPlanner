// Exportar a Excel: transacciones con los filtros actuales + botón automático en cualquier tabla de la app.
import { get, qs, toast, state, esc, icon } from './core.js';
import { saveXlsx } from './xlsx.js';

const stamp = () => new Date().toISOString().slice(0, 10);

/** Exporta TODAS las transacciones que cumplen los filtros (no solo las cargadas en pantalla). */
export async function exportTransactions(prm, label = 'transacciones') {
  const rows = []; toast('Preparando Excel…');
  for (let off = 0; off < 100000; off += 500) { const r = await get('/transactions' + qs({ ...prm, limit: 500, offset: off, sort: 'date', dir: 'desc' })); rows.push(...r.rows); if (r.rows.length < 500) break; }
  if (!rows.length) return toast('No hay transacciones con esos filtros', 'error');
  const catName = (t) => (t.transfer_id ? 'Transferencia' : t.is_split ? '(dividida)' : t.category_name || 'Sin categoría');
  const main = { name: 'Transacciones', columns: [{ header: 'Fecha', type: 'date', width: 12 }, { header: 'Cuenta', width: 26 }, { header: 'Beneficiario', width: 34 }, { header: 'Categoría', width: 24 }, { header: 'Etiquetas', width: 18 }, { header: 'Memo', width: 30 }, { header: 'Estado', width: 11 }, { header: 'Monto', type: 'money', width: 14 }],
    rows: rows.map((t) => [t.date, t.account_name, t.payee, catName(t), t.tags || '', t.memo || '', t.status === 'pending' ? 'Pendiente' : 'Confirmada', t.amount / 100]), total: { label: 'Total (filtrado)', cols: [7] } };
  const by = new Map(); rows.filter((t) => !t.transfer_id).forEach((t) => { const k = catName(t), o = by.get(k) || { n: 0, inc: 0, exp: 0 }; o.n++; if (t.amount >= 0) o.inc += t.amount / 100; else o.exp += t.amount / 100; by.set(k, o); });
  const cats = { name: 'Por categoría', columns: [{ header: 'Categoría', width: 28 }, { header: 'Transacciones', type: 'int' }, { header: 'Ingresos', type: 'money' }, { header: 'Gastos', type: 'money' }, { header: 'Neto', type: 'money' }], rows: [...by].sort((a, b) => a[1].exp - b[1].exp).map(([k, o]) => [k, o.n, o.inc, o.exp, o.inc + o.exp]), total: { label: 'Total', cols: [1, 2, 3, 4] } };
  const bm = new Map(); rows.filter((t) => !t.transfer_id).forEach((t) => { const k = t.date.slice(0, 7), o = bm.get(k) || { n: 0, inc: 0, exp: 0 }; o.n++; if (t.amount >= 0) o.inc += t.amount / 100; else o.exp += t.amount / 100; bm.set(k, o); });
  const months = { name: 'Por mes', columns: [{ header: 'Mes', width: 12 }, { header: 'Transacciones', type: 'int' }, { header: 'Ingresos', type: 'money' }, { header: 'Gastos', type: 'money' }, { header: 'Neto', type: 'money' }], rows: [...bm].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, o]) => [k, o.n, o.inc, o.exp, o.inc + o.exp]), total: { label: 'Total', cols: [1, 2, 3, 4] } };
  saveXlsx(`FinPlanner-${label}-${stamp()}`, [main, cats, months]); toast(`Excel listo: ${rows.length.toLocaleString('en-US')} transacciones`);
}

// ---- Exportar cualquier tabla visible ----
const NUM = /^([−-]?)\s*\$?\s*([\d,]*\d(?:\.\d+)?)\s*(%?)$/;
const cellText = (td) => { const k = [...td.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean); return k.length > 1 ? k.join(' · ') : td.textContent; };
function cell(txt) {
  const t = txt.replace(/\s+/g, ' ').trim(); if (!t) return { v: '', type: 'text' };
  const lead = /^([−-]?)\$\s*([\d,]*\d(?:\.\d+)?)(?=\s|$|[▲▼↑↓/])/.exec(t); if (lead) return { v: parseFloat(lead[2].replace(/,/g, '')) * (lead[1] ? -1 : 1), type: 'money' };
  const m = NUM.exec(t.replace(/[+]/g, '')); if (m && /[\d]/.test(m[2])) { const n = parseFloat(m[2].replace(/,/g, '')) * (m[1] ? -1 : 1); if (m[3]) return { v: n / 100, type: 'percent' }; if (t.includes('$')) return { v: n, type: 'money' }; return { v: n, type: Number.isInteger(n) ? 'int' : 'money' }; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return { v: t, type: 'date' };
  return { v: t, type: 'text' };
}
export function tableToSheet(table, name) {
  const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.replace(/\s+/g, ' ').trim()), body = [...table.querySelectorAll('tbody tr')].filter((tr) => !tr.querySelector('.loading,.empty,td[colspan]'));
  const data = body.map((tr) => [...tr.children].map((td) => cell(cellText(td)))); const n = Math.max(heads.length, ...data.map((r) => r.length), 0); if (!data.length) return null;
  const columns = Array.from({ length: n }, (_, i) => { const types = data.map((r) => r[i]?.type).filter((t) => t); const num = types.filter((t) => t !== 'text' && t !== 'date'), type = !types.length ? 'text' : types.every((t) => t === types[0]) ? types[0] : num.length === types.length ? (num.includes('money') ? 'money' : num[0]) : 'text'; return { header: heads[i] || 'Columna ' + (i + 1), type, width: type === 'text' ? 28 : 15 }; });
  const rows = data.map((r) => columns.map((c, i) => { const x = r[i]; if (!x) return ''; return c.type === 'text' ? (typeof x.v === 'string' ? x.v : String(x.v)) : x.v; }));
  return { name, columns, rows };
}

function attach(card) {
  if (card.dataset.xl || !card.matches('.card')) return; const table = card.querySelector('table.t'); if (!table) return; card.dataset.xl = '1';
  const head = card.querySelector(':scope > .card-head'); if (!head) return;
  let box = head.querySelector('.actions'); if (!box) { box = document.createElement('div'); box.className = 'actions'; head.append(box); }
  const b = document.createElement('button'); b.className = 'btn sm xl-btn no-print'; b.title = 'Descargar esta tabla en Excel'; b.innerHTML = `${icon('download', 'sm')} Excel`; box.prepend(b);
  b.onclick = () => { const title = head.querySelector('h2,h3')?.textContent.trim() || 'Datos', sh = tableToSheet(table, title); if (!sh) return toast('La tabla está vacía', 'error'); saveXlsx(`FinPlanner-${title.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40)}-${stamp()}`, [sh]); toast('Excel descargado'); };
}
export function initExcelButtons() {
  const scan = (root) => { if (root.nodeType !== 1) return; (root.matches('.card') ? [root] : []).concat([...root.querySelectorAll('.card')]).forEach(attach); };
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document.getElementById('view') || document.body, { childList: true, subtree: true }); scan(document.body);
}
