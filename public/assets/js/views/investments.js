import { get, post, put, del, state, esc, icon, money, moneyCls, toCents, toDollars, fmtDate, today, modal, toast, confirmBox, formData, empty, accountOptions, refreshState } from '../core.js';
import { donutBlock, lineChart, PALETTE } from '../charts.js';
const ACTIONS = { buy: 'Compra', sell: 'Venta', div: 'Dividendo', reinvest: 'Reinversión', add: 'Acciones recibidas', remove: 'Acciones entregadas', split: 'Split' };
const TYPES = { stock: 'Acciones', etf: 'ETF', fund: 'Fondo mutuo', bond: 'Bonos', crypto: 'Cripto', cash: 'Efectivo', other: 'Otro' };
const RANGES = [['1W', '1S'], ['1M', '1M'], ['3M', '3M'], ['6M', '6M'], ['YTD', 'YTD'], ['1Y', '1A'], ['5Y', '5A']];
const TABS = [['portfolio', 'Portafolio'], ['balances', 'Saldos'], ['performance', 'Rendimiento'], ['transactions', 'Transacciones']];
const pct = (v, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d) + '%';
const chip = (v, d = 2) => `<span class="chip ${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${v < 0 ? '↘' : v > 0 ? '↗' : '–'} ${Math.abs(v).toFixed(d)}%</span>`;
const COL = ['#38bdf8', '#22c55e', '#6366f1', '#f59e0b', '#ec4899', '#14b8a6'];
const shortLbl = (d) => fmtDate(d, { month: 'short', day: 'numeric' });
export async function render(el, { sub }) {
  let tab = TABS.some(([k]) => k === sub[0]) ? sub[0] : 'portfolio', acct = '', range = '1M', q = '', mode = localStorage.fp_perf || 'twr';
  const draw = async () => {
    const d = await get('/investments'); const accts = d.accounts; const aname = (id) => accts.find((a) => a.id == id)?.name || '';
    const sel = accts.filter((a) => !acct || a.id == acct); const selIds = new Set(sel.map((a) => a.id));
    const pos = d.positions.filter((p) => selIds.has(p.account_id));
    if (!accts.length) { el.innerHTML = `<div class="page-head"><h1>Inversiones</h1></div>${empty('candlestick-chart', 'Sin cuentas de inversión', 'Crea una cuenta de tipo Inversión o Jubilación para empezar.', '<a class="btn primary" href="#/accounts">Ir a cuentas</a>')}`; return; }
    const acctSel = `<select class="input" id="asel" style="width:auto"><option value="">Todas las cuentas</option>${accts.map((a) => `<option value="${a.id}" ${acct == a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`;
    const rangeBar = `<div class="tabs" style="margin:0">${RANGES.map(([k, l]) => `<button data-r="${k}" class="${range === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
    const head = `<div class="page-head"><div><h1>Inversiones</h1></div><div class="actions"><button class="btn" id="auto">${icon('refresh-cw', 'sm')} Cotizaciones</button><button class="btn" id="prices">Precios manuales</button><button class="btn primary" id="new">${icon('plus', 'sm')} Operación</button></div></div>
      <div class="tabs" style="margin-bottom:16px">${TABS.map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
    let body = '';
    if (tab === 'portfolio') {
      const mv = pos.reduce((s, p) => s + p.value, 0), cost = pos.reduce((s, p) => s + p.cost, 0), gain = mv - cost;
      const day = pos.reduce((s, p) => s + (p.prev_price ? p.quantity * (p.price - p.prev_price) : 0), 0), prevMv = mv - day;
      const list = pos.filter((p) => !q || (p.symbol + ' ' + p.name).toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.value - a.value);
      const alloc = {}; for (const p of pos) alloc[p.type] = (alloc[p.type] || 0) + p.value;
      body = `<div class="card pad" style="margin-bottom:18px"><div class="actions" style="justify-content:space-between;margin-bottom:12px">${acctSel}<span class="muted">${pos.length ? 'Precios al ' + fmtDate(pos.map((p) => p.price_date).filter(Boolean).sort().pop()) : ''}</span></div>
        <div class="grid g3"><div class="stat"><div class="label">Valor de mercado</div><div class="value num">${money(mv)}</div></div>
        <div class="stat"><div class="label">Ganancia total</div><div class="value num ${moneyCls(gain)}">${money(gain)} ${cost ? chip((gain / cost) * 100) : ''}</div></div>
        <div class="stat"><div class="label">Cambio de hoy</div><div class="value num ${moneyCls(day)}">${money(day)} ${prevMv > 0 ? chip((day / prevMv) * 100) : ''}</div></div></div></div>
        <div class="grid g-main" style="margin-bottom:18px;align-items:start"><div class="card"><div class="card-head"><h2>Posiciones</h2><div class="actions"><input class="input" id="hq" placeholder="Buscar posiciones" value="${esc(q)}" style="width:190px"></div></div>
        ${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Símbolo</th><th class="hide-m">Nombre</th><th class="r">Cantidad</th><th class="r">Precio</th><th class="r">Gan. %</th><th class="r">Valor</th><th class="r hide-m">Costo total</th><th class="r hide-m">Gan. $</th><th class="r">Día %</th></tr></thead><tbody>${list.map((p) => {
          const g = p.value - p.cost, gp = p.cost ? (g / p.cost) * 100 : 0, dp = p.prev_price ? ((p.price - p.prev_price) / p.prev_price) * 100 : 0;
          return `<tr><td><b>${esc(p.symbol)}</b><div class="cell-sub">${esc(aname(p.account_id))}</div></td><td class="hide-m sub nm">${esc(p.name || "")}</td></tr>`;
        }).join('')}</tbody></table></div>` : `<div class="card-body">${empty('candlestick-chart', 'Sin posiciones', 'Registra una compra para verla aquí.')}</div>`}</div>
        <div class="card"><div class="card-head"><h2>Asignación</h2></div><div class="card-body">${Object.keys(alloc).length ? donutBlock(Object.entries(alloc).map(([k, v], i) => ({ name: TYPES[k] || k, value: v, color: PALETTE[i % PALETTE.length] })), ['Total', money(mv, { round: true })]) : '<p class="muted">Sin datos</p>'}</div></div></div>
        <div class="card"><div class="card-head"><h2>Ingresos por dividendos</h2><b class="num pos">${money(d.income)}</b></div></div>`;
    } else if (tab === 'balances' || tab === 'performance') {
      const ids = sel.map((a) => a.id);
      const irr = tab === 'performance' ? await get(`/investments/irr?range=${range}${acct ? '&account_id=' + acct : ''}`) : null;
      const [tot, ...per] = await Promise.all([get(`/investments/history?range=${range}${acct ? '&account_id=' + acct : ''}`), ...ids.map((id) => get(`/investments/history?range=${range}&account_id=${id}`))]);
      const S = tot.series, last = (a) => (a.length ? a[a.length - 1] : null);
      const bal = sel.reduce((s, a) => s + a.balance, 0);
      const bar = `<div class="card pad" style="margin-bottom:18px"><div class="actions" style="gap:12px">${acctSel}${rangeBar}</div></div>`;
      if (tab === 'balances') {
        const ch = S.length > 1 ? last(S).value - S[0].value : 0, cp = S.length > 1 && S[0].value ? (ch / S[0].value) * 100 : 0;
        const rows = sel.map((a, i) => { const s = per[i].series, l = last(s), p = s[s.length - 2], f = s[0]; const d1 = l && p ? l.value - p.value : 0, dm = l && f ? l.value - f.value : 0;
          return `<tr><td><span style="border-left:3px solid ${COL[i % 6]};padding-left:8px"><b>${esc(a.name)}</b></span></td><td class="r num ${moneyCls(d1)}">${money(d1)}</td><td class="r">${p && p.value ? chip((d1 / p.value) * 100) : '–'}</td><td class="r num ${moneyCls(dm)}">${money(dm)}</td><td class="r">${f && f.value ? chip((dm / f.value) * 100) : '–'}</td><td class="r num"><b>${money(a.balance)}</b></td></tr>`; }).join('');
        body = bar + `<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="muted">Saldo actual</div><b class="num" style="font-size:26px">${money(bal)}</b></div><div><div class="muted">Cambio del periodo</div><b class="num ${moneyCls(ch)}" style="font-size:22px">${money(ch)}</b> ${chip(cp)}</div></div><div class="card-body">${S.length > 1 ? lineChart({ labels: S.map((x) => shortLbl(x.date)), series: [{ name: 'Total', color: '#4f46e5', values: S.map((x) => x.value) }], height: 280, width: 900, zoom: true, fmt: (v) => '$' + Math.round(v / 100).toLocaleString('en-US') }) : '<p class="muted">Sin historial de precios en este periodo.</p>'}</div></div>
          <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Cuentas</th><th class="r">Día $</th><th class="r">Día %</th><th class="r">Periodo $</th><th class="r">Periodo %</th><th class="r">Saldo actual</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
      } else {
        const withData = per.map((p, i) => ({ a: sel[i], s: p.series })).filter((x) => x.s.length > 1);
        const ref = (withData.length ? withData : [{ s: S }])[0].s; const lbls = ref.map((x) => shortLbl(x.date));
        const series = (withData.length ? withData : [{ a: { name: 'Total' }, s: S }]).map((x, i) => ({ name: x.a.name, color: COL[i % 6], values: lbls.map((_, k) => x.s[Math.min(k, x.s.length - 1)].twr) }));
        const today = last(S) ? last(S).r * 100 : 0, per1 = mode === 'irr' ? (irr.total ? irr.total.period : 0) : (last(S) ? last(S).twr : 0);
        const rows = sel.map((a, i) => { const s = per[i].series, l = last(s); return `<tr><td><span style="border-left:3px solid ${COL[i % 6]};padding-left:8px"><b>${esc(a.name)}</b></span> ${s.length < 2 ? '<span class="chip warn">Datos insuficientes</span>' : ''}</td><td class="r num">${l ? pct(l.r * 100) : '–'}</td><td class="r num ${l ? moneyCls(mode === 'irr' ? (irr.accounts[a.id]?.period || 0) : l.twr) : ''}">${l && s.length > 1 ? (mode === 'irr' ? (irr.accounts[a.id] ? pct(irr.accounts[a.id].period) : '–') : pct(l.twr)) : '–'}</td><td class="r num">${money(a.balance)}</td></tr>`; }).join('');
        body = bar + `<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="muted">Rendimiento de hoy</div><b class="num" style="font-size:24px">${today.toFixed(2)}%</b></div><div><div class="muted">Cambio del periodo (${mode.toUpperCase()})</div><b class="num ${moneyCls(per1)}" style="font-size:24px">${pct(per1)}</b></div><span class="tabs" style="margin:0"><button data-mode="twr" class="${mode === 'twr' ? 'active' : ''}" title="Rendimiento ponderado por tiempo: elimina el efecto de tus aportes y retiros">TWR</button><button data-mode="irr" class="${mode === 'irr' ? 'active' : ''}" title="Tasa interna de retorno: considera cuándo y cuánto aportaste o retiraste">IRR</button></span></span></div><div class="card-body">${S.length > 1 ? lineChart({ labels: lbls, series, height: 280, width: 900, area: false, fmt: (v) => v.toFixed(1) + '%' }) : '<p class="muted">Sin historial de precios en este periodo.</p>'}</div></div>
          <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Cuentas</th><th class="r">Día %</th><th class="r">Periodo %</th><th class="r">Saldo hoy</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
      }
    } else {
      const txs = d.transactions.filter((t) => (!acct || t.account_id == acct) && (!q || ((t.symbol || '') + ' ' + (t.memo || '') + ' ' + (ACTIONS[t.action] || t.action)).toLowerCase().includes(q.toLowerCase())));
      const groups = {}; for (const t of txs) (groups[t.date.slice(0, 7)] ||= []).push(t);
      body = `<div class="card pad" style="margin-bottom:18px"><div class="actions" style="gap:12px;justify-content:space-between">${acctSel}<input class="input" id="hq" placeholder="Buscar transacciones" value="${esc(q)}" style="width:240px"></div></div>
        <div class="card">${txs.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Fecha</th><th>Cuenta</th><th>Acción</th><th>Valor</th><th>Descripción</th><th class="r">Cant.</th><th class="r">Monto</th><th></th></tr></thead><tbody>${Object.keys(groups).sort().reverse().map((m) => `<tr><td colspan="8" style="background:var(--surface-2);font-weight:650">${new Date(m + '-02').toLocaleDateString('es-US', { month: 'long', year: 'numeric' })}</td></tr>` + groups[m].map((t) => `<tr><td>${fmtDate(t.date)}</td><td class="sub">${esc(aname(t.account_id))}</td><td>${ACTIONS[t.action] || t.action}</td><td><b>${esc(t.symbol || '')}</b></td><td class="sub">${esc(t.memo || '')}</td><td class="r num">${+t.quantity ? (+t.quantity).toLocaleString('en-US', { maximumFractionDigits: 4 }) : '0'}</td><td class="r num ${['div', 'sell'].includes(t.action) ? 'pos' : ''}">${money(Math.abs(t.amount))}</td><td class="r"><button class="btn ghost icon-only sm" data-del="${t.id}">${icon('trash-2', 'sm')}</button></td></tr>`).join('')).join('')}</tbody></table></div>` : `<div class="card-body">${empty('arrow-left-right', 'Sin transacciones', 'Registra tu primera operación.')}</div>`}</div>`;
    }
    el.innerHTML = head + body;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; q = ''; history.replaceState(null, '', '#/investments/' + tab); draw(); }));
    el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { mode = b.dataset.mode; localStorage.fp_perf = mode; draw(); }));
    el.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { range = b.dataset.r; draw(); }));
    el.querySelector('#asel')?.addEventListener('change', (e) => { acct = e.target.value; draw(); });
    const hq = el.querySelector('#hq'); if (hq) hq.oninput = () => { q = hq.value; clearTimeout(hq._t); hq._t = setTimeout(async () => { await draw(); const n = el.querySelector('#hq'); n.focus(); n.setSelectionRange(q.length, q.length); }, 250); };
    el.querySelector('#new').onclick = () => form();
    el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (await confirmBox('¿Eliminar esta operación?')) { await del('/investments/tx/' + b.dataset.del); draw(); } }));
    el.querySelector('#auto').onclick = async (e) => { e.currentTarget.disabled = true; try { const r = await post('/quotes/refresh'); const bad = Object.keys(r.errors); toast(`${r.updated} precios actualizados${bad.length ? ' · sin datos: ' + bad.slice(0, 4).join(', ') : ''}`, r.updated ? '' : 'error'); } catch (err) { toast(err.message, 'error'); } draw(); };
    el.querySelector('#prices').onclick = () => priceForm(d.securities);
    function form() {
      const m = modal({ title: 'Nueva operación', body: `<form id="if"><div class="row c2"><label class="field"><span>Cuenta</span><select class="input" name="account_id">${accountOptions('', { filter: (a) => ['investment', 'retirement'].includes(a.type) })}</select></label><label class="field"><span>Acción</span><select class="input" name="action">${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
        <div class="row c3"><label class="field"><span>Símbolo</span><input class="input" name="symbol" list="syms" required style="text-transform:uppercase"><datalist id="syms">${d.securities.map((s) => `<option value="${esc(s.symbol)}">${esc(s.name || '')}`).join('')}</datalist></label><label class="field"><span>Fecha</span><input class="input" type="date" name="date" value="${today()}"></label><label class="field"><span>Tipo de valor</span><select class="input" name="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
        <div class="row c3"><label class="field"><span>Cantidad</span><input class="input num" name="quantity" placeholder="0"></label><label class="field"><span>Precio por unidad</span><input class="input num" name="price" placeholder="0.00"></label><label class="field"><span>Comisión</span><input class="input num" name="fees" placeholder="0.00"></label></div><div class="hint">Para dividendos indica solo el símbolo y el importe en "Precio" con cantidad 1.</div></form>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="save">Guardar</button>' });
      m.$('#save').onclick = async () => { const f = formData(m.$('#if')); const qty = parseFloat(f.quantity) || 0; const price = toCents(f.price); try { await post('/investments/tx', { account_id: +f.account_id, action: f.action, symbol: f.symbol, date: f.date, type: f.type, quantity: qty, price: f.action === 'div' ? 0 : price, fees: toCents(f.fees), amount: f.action === 'div' ? price * (qty || 1) : Math.round(qty * price) }); m.close(); toast('Operación registrada'); await refreshState(); draw(); } catch (e) { toast(e.message, 'error'); } };
    }
    function priceForm(secs) {
      const m = modal({ title: 'Actualizar precios', body: `<p class="sub" style="margin-bottom:12px">Ingresa los precios actuales. (Un proveedor de cotizaciones automáticas se conectará en una fase posterior.)</p>${secs.map((s) => `<div class="list-item"><b style="width:70px">${esc(s.symbol)}</b><span class="grow sub ellipsis">${esc(s.name || '')}</span><input class="input sm num" style="width:110px" data-s="${s.id}" value="${toDollars(s.price)}"></div>`).join('')}`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ok">Guardar</button>' });
      m.$('#ok').onclick = async () => { for (const i of m.$$('[data-s]')) { const s = secs.find((x) => x.id == i.dataset.s); const c = toCents(i.value); if (c !== +s.price) await put('/securities/' + s.id, { price: c, price_date: today() }); } m.close(); toast('Precios actualizados'); draw(); };
    }
  };
  await draw();
}
