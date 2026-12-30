import { get, state, esc, icon, money, toCents, toDollars, formData } from '../core.js';
import { lineChart, barChart } from '../charts.js';

const TABS = [['retire', 'Jubilación'], ['debt', 'Pago de deudas'], ['loan', 'Préstamo / hipoteca'], ['grow', 'Ahorro e interés compuesto'], ['fire', 'Independencia financiera']];
const store = (k, d) => ({ ...d, ...(JSON.parse(localStorage.getItem('fp_plan_' + k) || '{}')) });
const save = (k, v) => localStorage.setItem('fp_plan_' + k, JSON.stringify(v));
const num = (v) => parseFloat(v) || 0;
const field = (label, name, v, hint = '', step = 'any') => `<label class="field"><span>${label}</span><input class="input num" name="${name}" value="${v}" inputmode="decimal">${hint ? `<div class="hint">${hint}</div>` : ''}</label>`;
const stat = (l, v, c = '', d = '') => `<div class="card pad stat"><div class="label">${l}</div><div class="value num ${c}">${v}</div>${d ? `<div class="delta">${d}</div>` : ''}</div>`;

export async function render(el, { sub }) {
  let tab = sub[0] || 'retire'; const nw = await get('/networth'); const inv = nw.accounts.filter((a) => ['investment', 'retirement'].includes(a.type)).reduce((s, a) => s + a.balance, 0);
  const debts = nw.accounts.filter((a) => ['credit', 'loan', 'mortgage'].includes(a.type) && a.balance < 0);
  const draw = () => {
    el.innerHTML = `<div class="page-head"><div><h1>Herramientas de planificación</h1><p>Proyecta tu futuro con escenarios "¿qué pasaría si…?"</p></div></div><div class="tabs" style="margin-bottom:18px">${TABS.map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'active' : ''}">${l}</button>`).join('')}</div><div id="tool"></div>`;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; history.replaceState(null, '', '#/planning/' + tab); draw(); }));
    ({ retire, debt, loan, grow, fire })[tab](el.querySelector('#tool'));
  };

  function layout(t, formHtml, key, compute) {
    t.innerHTML = `<div class="grid" style="grid-template-columns:320px 1fr;align-items:start"><form class="card pad" id="pf"><h2 style="margin-bottom:14px">Supuestos</h2>${formHtml}<button class="btn" type="button" id="rst">Restablecer</button></form><div id="out"></div></div>`;
    const f = t.querySelector('#pf'); const run = () => { const v = Object.fromEntries(new FormData(f)); save(key, v); compute(t.querySelector('#out'), v); };
    f.addEventListener('input', run); t.querySelector('#rst').onclick = () => { localStorage.removeItem('fp_plan_' + key); draw(); }; run();
    if (innerWidth < 1000) t.firstElementChild.style.gridTemplateColumns = '1fr';
  }

  function retire(t) {
    const d = store('retire', { age: 35, retire: 65, life: 90, saved: Math.round(inv / 100), monthly: 1200, ret: 6.5, infl: 2.5, spend: 5000, ss: 2000 });
    layout(t, field('Edad actual', 'age', d.age) + field('Edad de jubilación', 'retire', d.retire) + field('Esperanza de vida', 'life', d.life) + field('Ahorros actuales ($)', 'saved', d.saved, 'Inicia con tus cuentas de inversión y jubilación.') + field('Aporte mensual ($)', 'monthly', d.monthly) + field('Rendimiento anual (%)', 'ret', d.ret) + field('Inflación (%)', 'infl', d.infl) + field('Gasto mensual deseado en jubilación ($ de hoy)', 'spend', d.spend) + field('Seguro Social / pensión mensual ($ de hoy)', 'ss', d.ss), 'retire', (out, v) => {
      const age = num(v.age), ret = num(v.retire), life = num(v.life), r = num(v.ret) / 100, inf = num(v.infl) / 100; const yrsTo = Math.max(0, ret - age); const real = (1 + r) / (1 + inf) - 1;
      let bal = num(v.saved); const labels = [], vals = [], lab0 = []; const mr = Math.pow(1 + real, 1 / 12) - 1;
      for (let y = 0; y <= life - age; y++) { labels.push(age + y); vals.push(Math.round(bal * 100)); if (y < yrsTo) { for (let m = 0; m < 12; m++) bal = bal * (1 + mr) + num(v.monthly); } else { const need = Math.max(0, num(v.spend) - num(v.ss)) * 12; for (let m = 0; m < 12; m++) bal = bal * (1 + mr) - need / 12; } }
      const atRet = vals[Math.min(yrsTo, vals.length - 1)] / 100; const need = Math.max(0, num(v.spend) - num(v.ss)) * 12; const target = need / 0.04; const ok = vals[vals.length - 1] >= 0; const runout = vals.findIndex((x, i) => i > yrsTo && x < 0);
      const gap = Math.max(0, target - atRet); const monthsLeft = yrsTo * 12; const extra = monthsLeft ? gap / (((Math.pow(1 + mr, monthsLeft) - 1) / mr) || monthsLeft) : 0;
      out.innerHTML = `<div class="grid g3" style="margin-bottom:18px">${stat('Ahorro al jubilarte (en $ de hoy)', money(atRet * 100, { round: true }), '', `a los ${ret} años`)}${stat('Necesitas (regla del 4%)', money(target * 100, { round: true }))}${stat('Estado', ok ? 'En camino ✓' : 'Déficit', ok ? 'pos' : 'neg', ok ? `Tu dinero dura hasta los ${life}` : `Se agota a los ${age + runout}`)}</div>
      <div class="card"><div class="card-head"><h2>Proyección de tu patrimonio de jubilación</h2><span class="muted">Valores en dólares de hoy</span></div><div class="card-body">${lineChart({ labels, series: [{ name: 'Saldo', color: '#4f46e5', values: vals }], height: 300 })}</div></div>
      ${gap > 0 ? `<div class="alert warn" style="margin-top:14px">${icon('info', 'sm')}<span>Para alcanzar la meta necesitas ahorrar unos <b>${money(Math.round(extra * 100), { round: true })}</b> más cada mes.</span></div>` : `<div class="alert info" style="margin-top:14px">${icon('check', 'sm')}<span>Con estos supuestos superas la cantidad necesaria.</span></div>`}`;
    });
  }

  function simulate(list, extra, strategy) {
    const ds = list.map((x) => ({ ...x })); let month = 0, interest = 0; const hist = [ds.reduce((s, x) => s + x.bal, 0)]; const order = [];
    while (ds.some((x) => x.bal > 0.005) && month < 600) {
      month++;
      for (const x of ds) if (x.bal > 0.005) { const i = x.bal * (x.apr / 1200); x.bal += i; interest += i; }
      let pool = extra;
      for (const x of ds) { if (x.bal <= 0.005) { pool += x.min; continue; } const p = Math.min(x.min, x.bal); x.bal -= p; pool += x.min - p; }
      const target = ds.filter((x) => x.bal > 0.005).sort((a, b) => (strategy === 'avalanche' ? b.apr - a.apr : a.bal - b.bal));
      for (const x of target) { const p = Math.min(pool, x.bal); x.bal -= p; pool -= p; if (pool <= 0) break; }
      for (const x of ds) if (x.bal <= 0.005 && !order.includes(x.name)) order.push(x.name);
      hist.push(Math.max(0, ds.reduce((s, x) => s + Math.max(0, x.bal), 0)));
    }
    return { months: month, interest, hist, order };
  }
  function defMin(a) { const P = Math.abs(a.balance) / 100; if (a.type === 'credit') return Math.max(25, Math.round(P * 0.03)); const r = (a.type === 'mortgage' ? 6.5 : 7) / 1200, n = a.type === 'mortgage' ? 360 : 60; return Math.round((P * r) / (1 - Math.pow(1 + r, -n))); }
  function debt(t) {
    if (!debts.length) { t.innerHTML = `<div class="empty">${icon('shield-check')}<h3>No tienes deudas registradas</h3><p>Añade tarjetas de crédito o préstamos en Cuentas con saldo negativo.</p></div>`; return; }
    const d = store('debt', { extra: 200 }); const apr = store('debtapr', {});
    t.innerHTML = `<div class="grid" style="grid-template-columns:420px 1fr;align-items:start"><div class="card pad"><h2 style="margin-bottom:14px">Tus deudas</h2>${debts.map((a) => `<div style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--border)"><div style="display:flex;justify-content:space-between"><b>${esc(a.name)}</b><b class="num neg">${money(a.balance, { round: true })}</b></div><div class="row c2" style="margin-top:8px"><label class="field" style="margin:0"><span>APR %</span><input class="input sm num" data-apr="${a.id}" value="${apr[a.id]?.apr ?? (a.type === 'credit' ? 22 : a.type === 'mortgage' ? 6.5 : 7)}"></label><label class="field" style="margin:0"><span>Pago mínimo $</span><input class="input sm num" data-min="${a.id}" value="${apr[a.id]?.min ?? defMin(a)}"></label></div></div>`).join('')}${field('Pago extra mensual ($)', 'extra', d.extra, 'Dinero adicional por encima de los mínimos.')}</div><div id="out"></div></div>`;
    const run = () => {
      const inputs = {}; const list = debts.map((a) => { const ap = num(t.querySelector(`[data-apr="${a.id}"]`).value), mn = num(t.querySelector(`[data-min="${a.id}"]`).value); inputs[a.id] = { apr: ap, min: mn }; return { name: a.name, bal: Math.abs(a.balance) / 100, apr: ap, min: mn }; });
      save('debtapr', inputs); const extra = num(t.querySelector('[name=extra]').value); save('debt', { extra });
      const av = simulate(list, extra, 'avalanche'), sn = simulate(list, extra, 'snowball'), base = simulate(list, 0, 'avalanche');
      const fmtM = (m) => (m >= 600 ? '+50 años' : `${Math.floor(m / 12)} a ${m % 12} m`); const n = Math.max(av.hist.length, sn.hist.length, base.hist.length); const pad = (h) => Array.from({ length: n }, (_, i) => Math.round((h[i] ?? 0) * 100)); const step = Math.ceil(n / 24);
      const idx = Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0);
      t.querySelector('#out').innerHTML = `<div class="grid g3" style="margin-bottom:18px">${stat('Avalancha (mayor APR primero)', fmtM(av.months), 'pos', `Intereses: ${money(Math.round(av.interest * 100), { round: true })}`)}${stat('Bola de nieve (menor saldo primero)', fmtM(sn.months), '', `Intereses: ${money(Math.round(sn.interest * 100), { round: true })}`)}${stat('Solo pagos mínimos', fmtM(base.months), 'neg', `Intereses: ${money(Math.round(base.interest * 100), { round: true })}`)}</div>
        <div class="card"><div class="card-head"><h2>Saldo total de deudas</h2><div class="legend"><span><i class="dot" style="background:#12935b"></i>Avalancha</span><span><i class="dot" style="background:#4f46e5"></i>Bola de nieve</span><span><i class="dot" style="background:#d6334a"></i>Solo mínimos</span></div></div><div class="card-body">${lineChart({ labels: idx.map((i) => `${i}m`), series: [{ name: 'Avalancha', color: '#12935b', values: idx.map((i) => pad(av.hist)[i]) }, { name: 'Bola de nieve', color: '#4f46e5', values: idx.map((i) => pad(sn.hist)[i]), dash: true }, { name: 'Solo mínimos', color: '#d6334a', values: idx.map((i) => pad(base.hist)[i]), dash: true }], height: 280, area: false })}</div></div>
        <div class="alert info" style="margin-top:14px">${icon('sparkles', 'sm')}<span>Con la avalancha ahorras <b>${money(Math.round((base.interest - av.interest) * 100), { round: true })}</b> en intereses frente a pagar solo los mínimos. Orden de liquidación: ${av.order.map(esc).join(' → ')}.</span></div>`;
    };
    t.addEventListener('input', run); run();
  }

  function amort(P, rate, n, extra = 0) {
    const r = rate / 1200; const pmt = r ? (P * r) / (1 - Math.pow(1 + r, -n)) : P / n; let bal = P, tot = 0, m = 0; const rows = []; let yi = 0, yp = 0;
    while (bal > 0.005 && m < n * 2) { m++; const i = bal * r; let p = pmt - i + extra; if (p > bal) p = bal; bal -= p; tot += i; yi += i; yp += p; if (m % 12 === 0 || bal <= 0.005) { rows.push({ year: Math.ceil(m / 12), interest: yi, principal: yp, bal: Math.max(bal, 0) }); yi = 0; yp = 0; } }
    return { pmt, total: tot, months: m, rows };
  }
  function loan(t) {
    const d = store('loan', { amount: 300000, rate: 6.5, years: 30, extra: 0 });
    layout(t, field('Monto del préstamo ($)', 'amount', d.amount) + field('Tasa de interés anual (%)', 'rate', d.rate) + field('Plazo (años)', 'years', d.years) + field('Pago extra mensual ($)', 'extra', d.extra), 'loan', (out, v) => {
      const a = amort(num(v.amount), num(v.rate), num(v.years) * 12, num(v.extra)), b = amort(num(v.amount), num(v.rate), num(v.years) * 12, 0);
      out.innerHTML = `<div class="grid g4 keep2" style="margin-bottom:18px">${stat('Pago mensual', money(Math.round(a.pmt * 100)))}${stat('Intereses totales', money(Math.round(a.total * 100), { round: true }), 'neg')}${stat('Total pagado', money(Math.round((a.total + num(v.amount)) * 100), { round: true }))}${stat('Libre de deuda en', `${Math.floor(a.months / 12)}a ${a.months % 12}m`, 'pos', num(v.extra) ? `Ahorras ${money(Math.round((b.total - a.total) * 100), { round: true })} en intereses` : '')}</div>
      <div class="card" style="margin-bottom:18px"><div class="card-head"><h2>Capital vs. intereses por año</h2><div class="legend"><span><i class="dot" style="background:#4f46e5"></i>Capital</span><span><i class="dot" style="background:#f59e0b"></i>Intereses</span></div></div><div class="card-body">${barChart({ labels: a.rows.map((r) => r.year), series: [{ name: 'Capital', color: '#4f46e5', values: a.rows.map((r) => Math.round(r.principal * 100)) }, { name: 'Intereses', color: '#f59e0b', values: a.rows.map((r) => Math.round(r.interest * 100)) }], height: 240 })}</div></div>
      <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Año</th><th class="r">Capital</th><th class="r">Intereses</th><th class="r">Saldo</th></tr></thead><tbody>${a.rows.map((r) => `<tr><td>${r.year}</td><td class="r num">${money(Math.round(r.principal * 100), { round: true })}</td><td class="r num">${money(Math.round(r.interest * 100), { round: true })}</td><td class="r num">${money(Math.round(r.bal * 100), { round: true })}</td></tr>`).join('')}</tbody></table></div></div>`;
    });
  }
  function grow(t) {
    const d = store('grow', { init: 10000, monthly: 500, rate: 7, years: 20 });
    layout(t, field('Monto inicial ($)', 'init', d.init) + field('Aporte mensual ($)', 'monthly', d.monthly) + field('Rendimiento anual (%)', 'rate', d.rate) + field('Años', 'years', d.years), 'grow', (out, v) => {
      let bal = num(v.init), dep = num(v.init); const mr = num(v.rate) / 1200; const labels = [0], vals = [Math.round(bal * 100)], deps = [Math.round(dep * 100)];
      for (let y = 1; y <= num(v.years); y++) { for (let m = 0; m < 12; m++) { bal = bal * (1 + mr) + num(v.monthly); dep += num(v.monthly); } labels.push(y); vals.push(Math.round(bal * 100)); deps.push(Math.round(dep * 100)); }
      out.innerHTML = `<div class="grid g3" style="margin-bottom:18px">${stat('Valor final', money(Math.round(bal * 100), { round: true }), 'pos')}${stat('Total aportado', money(Math.round(dep * 100), { round: true }))}${stat('Ganancia por intereses', money(Math.round((bal - dep) * 100), { round: true }), 'pos', `${dep ? Math.round(((bal - dep) / dep) * 100) : 0}% sobre lo aportado`)}</div><div class="card"><div class="card-head"><h2>Crecimiento</h2><div class="legend"><span><i class="dot" style="background:#4f46e5"></i>Con intereses</span><span><i class="dot" style="background:#94a3b8"></i>Aportes</span></div></div><div class="card-body">${lineChart({ labels, series: [{ name: 'Con intereses', color: '#4f46e5', values: vals }, { name: 'Aportes', color: '#94a3b8', values: deps, dash: true }], height: 300 })}</div></div>`;
    });
  }
  function fire(t) {
    const d = store('fire', { spend: 48000, wr: 4, saved: Math.round(inv / 100), yearly: 18000, ret: 6, infl: 2.5 });
    layout(t, field('Gasto anual ($)', 'spend', d.spend) + field('Tasa de retiro segura (%)', 'wr', d.wr) + field('Inversiones actuales ($)', 'saved', d.saved) + field('Ahorro anual ($)', 'yearly', d.yearly) + field('Rendimiento nominal (%)', 'ret', d.ret) + field('Inflación (%)', 'infl', d.infl), 'fire', (out, v) => {
      const real = (1 + num(v.ret) / 100) / (1 + num(v.infl) / 100) - 1; const fi = num(v.spend) / (num(v.wr) / 100); let bal = num(v.saved), y = 0; const labels = [0], vals = [Math.round(bal * 100)];
      while (bal < fi && y < 80) { bal = bal * (1 + real) + num(v.yearly); y++; labels.push(y); vals.push(Math.round(bal * 100)); }
      out.innerHTML = `<div class="grid g3" style="margin-bottom:18px">${stat('Tu número FI', money(Math.round(fi * 100), { round: true }), '', `Gasto anual ÷ ${num(v.wr)}%`)}${stat('Progreso', Math.min(100, Math.round((num(v.saved) / fi) * 100)) + '%', 'pos')}${stat('Años para la independencia', y >= 80 ? '80+' : y, y >= 80 ? 'neg' : 'pos', `en dólares de hoy`)}</div><div class="card"><div class="card-head"><h2>Camino hacia tu número FI</h2></div><div class="card-body">${lineChart({ labels, series: [{ name: 'Patrimonio invertido', color: '#4f46e5', values: vals }, { name: 'Número FI', color: '#12935b', values: vals.map(() => Math.round(fi * 100)), dash: true }], height: 300 })}</div></div>`;
    });
  }
  draw();
}
