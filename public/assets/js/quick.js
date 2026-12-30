import { state, get, post, modal, esc, money, toCents, toDollars, catOptions, accountOptions, today, toast, icon, refreshState } from './core.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const FILL = new Set(['con', 'en', 'de', 'del', 'la', 'el', 'los', 'las', 'a', 'un', 'una', 'por', 'para', 'fui', 'gaste', 'gasté', 'compre', 'compré', 'pague', 'pagué', 'cobre', 'cobré', 'recibi', 'recibí', 'tarjeta', 'cuenta', 'card', 'account', 'usd', 'dolares', 'dólares', 'hoy', 'ayer', 'anteayer', 'antier', 'ingreso', 'deposito', 'depósito', 'y']);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Interpreta texto libre como «gasolina 35 ayer con Discover». */
export function parseQuick(text, accounts = state.accounts.filter((a) => !a.closed)) {
  let t = ' ' + plain(text) + ' ', date = today(); const now = new Date(); now.setHours(12, 0, 0, 0);
  const take = (re, fn) => { const m = t.match(re); if (m) { t = t.replace(m[0], ' '); fn(m); return true; } return false; };
  const back = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); date = iso(d); };
  take(/\banteayer\b|\bantier\b/, () => back(2)) || take(/\bayer\b/, () => back(1)) || take(/\bhoy\b/, () => back(0)) || take(/\bhace (\d+) dias?\b/, (m) => back(+m[1]))
    || take(/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => (date = m[0].trim())) || take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => { const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : now.getFullYear(); date = iso(new Date(y, +m[1] - 1, +m[2])); })
    || take(new RegExp(`\\b(\\d{1,2}) de (${MESES.join('|')})(?: de (\\d{4}))?\\b`), (m) => { let y = m[3] ? +m[3] : now.getFullYear(); let d = new Date(y, MESES.indexOf(m[2]), +m[1]); if (!m[3] && d > now) d = new Date(y - 1, d.getMonth(), d.getDate()); date = iso(d); })
    || take(new RegExp(`\\b(?:el )?(${DIAS.join('|')})\\b`), (m) => { let n = (now.getDay() - DIAS.indexOf(m[1]) + 7) % 7; back(n || 7); });
  let amount = 0; take(/\$\s*(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\b/, (m) => (amount = Math.round(parseFloat((m[1] || m[2]).replace(/,/g, '')) * 100)));
  const income = /\b(cobre|ingreso|ingrese|deposito|nomina|salario|sueldo|recibi|reembolso|devolucion)\b/.test(t);
  let acct = null, best = 0; for (const a of accounts) { const words = plain(a.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !['card', 'account', 'cuenta'].includes(w)); const hit = words.filter((w) => t.includes(w)); if (hit.length > best) { best = hit.length; acct = a; } }
  if (acct) for (const w of plain(acct.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4)) t = t.replace(new RegExp(`\\b${w}\\b`, 'g'), ' ');
  const words = t.split(/\s+/).filter((w) => w && !FILL.has(w) && !/^(cobre|ingrese|recibi)$/.test(w)); const orig = text.split(/\s+/); const payee = words.map((w) => orig.find((o) => plain(o).replace(/[^a-z0-9]/g, '') === w) || w).join(' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
  return { amount, date, income, account_id: acct?.id || '', payee };
}

/** Diálogo de entrada rápida (atajo: Q). */
export function openQuick(onSaved) {
  const m = modal({ title: 'Entrada rápida', body: `<p class="sub" style="margin-bottom:10px">Escribe como hablas: <i>gasolina 35 ayer con Discover</i>, <i>cobré nómina 1500 el viernes</i>, <i>Walmart 82.40 12/28</i>.</p><input class="input" id="qt" placeholder="Describe la transacción…" autocomplete="off"><div id="qp" style="margin-top:14px"></div>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="qs" disabled>Guardar</button>' });
  let p = null, seq = 0;
  const show = async () => {
    const my = ++seq; p = parseQuick(m.$('#qt').value); if (!p.amount) { m.$('#qp').innerHTML = '<div class="sub">Falta el monto.</div>'; m.$('#qs').disabled = true; return; }
    let cat = ''; if (p.payee) { try { const r = await get('/transactions?limit=1&q=' + encodeURIComponent(p.payee)); cat = r.rows.find((x) => x.category_id)?.category_id || ''; } catch {} } if (my !== seq) return;
    m.$('#qp').innerHTML = `<div class="card pad" style="box-shadow:none"><div class="row c2"><label class="field"><span>Beneficiario</span><input class="input sm" id="qpay" value="${esc(p.payee)}"></label><label class="field"><span>Importe</span><input class="input sm num" id="qamt" value="${toDollars(p.amount)}"></label></div><div class="row c3"><label class="field"><span>Fecha</span><input class="input sm" type="date" id="qdate" value="${p.date}"></label><label class="field"><span>Cuenta</span><select class="input sm" id="qacc">${accountOptions(p.account_id)}</select></label><label class="field"><span>Tipo</span><select class="input sm" id="qkind"><option value="expense" ${p.income ? '' : 'selected'}>Gasto</option><option value="income" ${p.income ? 'selected' : ''}>Ingreso</option></select></label></div><label class="field"><span>Categoría</span><select class="input sm" id="qcat">${catOptions(cat)}</select>${cat ? '<div class="hint">Sugerida por tus transacciones anteriores con este beneficiario.</div>' : ''}</label></div>`;
    m.$('#qs').disabled = false;
  };
  let tm; m.$('#qt').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(show, 250); });
  m.$('#qt').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !m.$('#qs').disabled) { e.preventDefault(); m.$('#qs').click(); } });
  m.$('#qs').onclick = async () => { const amt = Math.abs(toCents(m.$('#qamt').value)); if (!amt || !m.$('#qacc').value) return toast('Elige una cuenta', 'error'); try { const rr = await post('/transactions', { account_id: +m.$('#qacc').value, date: m.$('#qdate').value, amount: m.$('#qkind').value === 'income' ? amt : -amt, payee: m.$('#qpay').value, category_id: m.$('#qcat').value || null, status: 'cleared' }); m.close(); toast(rr?.queued ? 'Sin conexión: guardada en el dispositivo, se enviará al volver la red' : 'Transacción añadida'); await refreshState(); onSaved?.(); } catch (e) { toast(e.message, 'error'); } };
}
