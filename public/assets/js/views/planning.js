import { get, post, state, esc, icon, money, toCents, toDollars, formData, fmtDate, today, modal } from '../core.js';
import { lineChart, barChart, scoreGauge } from '../charts.js';
import { renderWhatIf } from './whatif.js';
import { renderAfford } from './afford.js';
import { renderPanorama } from './decisions.js';

const TABS = [['panorama', 'Panorama'], ['retire', 'Jubilación'], ['credit', 'Puntaje de crédito'], ['debt', 'Pago de deudas'], ['afford', '¿Puedo permitírmelo?'], ['whatif', '¿Qué pasa si…?'], ['loan', 'Préstamo / hipoteca'], ['grow', 'Ahorro e interés compuesto'], ['fire', 'Independencia financiera']];
const store = (k, d) => ({ ...d, ...(JSON.parse(localStorage.getItem('fp_plan_' + k) || '{}')) });
const save = (k, v) => localStorage.setItem('fp_plan_' + k, JSON.stringify(v));
const num = (v) => parseFloat(v) || 0;
const field = (label, name, v, hint = '', step = 'any') => `<label class="field"><span>${label}</span><input class="input num" name="${name}" value="${v}" inputmode="decimal">${hint ? `<div class="hint">${hint}</div>` : ''}</label>`;
const stat = (l, v, c = '', d = '') => `<div class="card pad stat"><div class="label">${l}</div><div class="value num ${c}">${v}</div>${d ? `<div class="delta">${d}</div>` : ''}</div>`;

export async function render(el, { sub }) {
  let tab = sub[0] || 'panorama'; const nw = await get('/networth'); const inv = nw.accounts.filter((a) => ['investment', 'retirement'].includes(a.type)).reduce((s, a) => s + a.balance, 0);
  const debts = nw.accounts.filter((a) => ['credit', 'loan', 'mortgage'].includes(a.type) && a.balance < 0);
  const draw = () => {
    el.innerHTML = `<div class="page-head"><div><h1>Herramientas de planificación</h1><p>Proyecta tu futuro con escenarios "¿qué pasaría si…?"</p></div></div><div class="tabs" style="margin-bottom:18px">${TABS.map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'active' : ''}">${l}</button>`).join('')}</div><div id="tool"></div>`;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; history.replaceState(null, '', '#/planning/' + tab); draw(); }));
    tab === 'panorama' ? renderPanorama(el.querySelector('#tool')) : tab === 'afford' ? renderAfford(el.querySelector('#tool')) : tab === 'whatif' ? renderWhatIf(el.querySelector('#tool')) : ({ retire, credit, debt, loan, grow, fire })[tab](el.querySelector('#tool'));
  };

  function layout(t, formHtml, key, compute) {
    t.innerHTML = `<div class="grid" style="grid-template-columns:320px 1fr;align-items:start"><form class="card pad" id="pf"><h2 style="margin-bottom:14px">Supuestos</h2>${formHtml}<button class="btn" type="button" id="rst">Restablecer</button></form><div id="out"></div></div>`;
    const f = t.querySelector('#pf'); const run = () => { const v = Object.fromEntries(new FormData(f)); save(key, v); compute(t.querySelector('#out'), v); };
    f.addEventListener('input', run); t.querySelector('#rst').onclick = () => { localStorage.removeItem('fp_plan_' + key); draw(); }; run();
    if (innerWidth < 1000) t.firstElementChild.style.gridTemplateColumns = '1fr';
  }

  function retire(t) {
    const mode = localStorage.getItem('fp_plan_retmode') || 'basic'; const adv = mode === 'advanced';
    const d = store('retire2', { age: 35, taxable: Math.round(inv / 100), deferred: 0, ctax: 4800, cdef: 0, incr: 0, retire: 65, life: 90, spend: 30000, ss: 0, ret: 6.5, infl: 2.5, real: '' });
    const tog = `<div class="tabs" style="margin-bottom:14px"><button type="button" data-mode="basic" class="${adv ? '' : 'active'}">Básico</button><button type="button" data-mode="advanced" class="${adv ? 'active' : ''}">Avanzado</button></div>`;
    const form = tog + `<h3 style="margin:6px 0 8px">Datos actuales</h3>` + field('Edad', 'age', d.age) + field(adv ? 'Saldo ya gravado ($)' : 'Saldo de inversiones ($)', 'taxable', d.taxable, 'Inicia con tus cuentas de inversión y jubilación.') + (adv ? field('Saldo con impuestos diferidos ($)', 'deferred', d.deferred) : '')
      + `<h3 style="margin:12px 0 8px">Aportes</h3>` + field(adv ? 'Aportes anuales gravables ($)' : 'Aporte anual ($)', 'ctax', d.ctax) + (adv ? field('Aportes anuales con impuestos diferidos ($)', 'cdef', d.cdef) + field('Aumento anual esperado de aportes (%)', 'incr', d.incr) : '')
      + `<h3 style="margin:12px 0 8px">Jubilación</h3>` + field('Edad de jubilación', 'retire', d.retire) + field('Esperanza de vida', 'life', d.life) + field('Gastos anuales de vida ($ de hoy)', 'spend', d.spend) + (adv ? field('Seguro Social / pensión anual ($ de hoy)', 'ss', d.ss) + field('Rendimiento esperado anual (%)', 'ret', d.ret) + field('Inflación (%)', 'infl', d.infl) : '')
      + `<label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" name="real" ${d.real ? 'checked' : ''}> Mostrar en dólares ajustados por inflación</label>`;
    layout(t, form, 'retire2', (out, v) => {
      const age = num(v.age), ret = num(v.retire), life = Math.max(num(v.life), ret + 1), infl = num(v.infl ?? 2.5) / 100, rr = (adv ? num(v.ret) : 6.5) / 100, inflX = adv ? infl : 0.025;
      const run = (rate) => { let bal = num(v.taxable) + (adv ? num(v.deferred) : 0), c = num(v.ctax) + (adv ? num(v.cdef) : 0); const out = []; for (let a = age; a <= life; a++) { const n = a - age; out.push(v.real ? bal / Math.pow(1 + inflX, n) : bal); if (a < ret) { bal = bal * (1 + rate) + c; c *= 1 + (adv ? num(v.incr) : 0) / 100; } else { const need = Math.max(0, num(v.spend) * Math.pow(1 + inflX, a - age) - (adv ? num(v.ss) * Math.pow(1 + inflX, a - age) : 0)); bal = Math.max(0, bal * (1 + rate) - need); } } return out; };
      const mid = run(rr), hi = run(rr + 0.02), lo = run(Math.max(0, rr - 0.02)); const ages = mid.map((_, i) => age + i);
      const atRet = mid[Math.min(ret - age, mid.length - 1)], runout = mid.findIndex((x, i) => age + i > ret && x <= 0); const ok = runout < 0;
      const W = 900, H = 360, L = 62, R = 14, T = 16, B = 34, mx = Math.max(1, ...hi) * 1.05; const X = (a) => L + ((a - age) / (life - age)) * (W - L - R), Y = (v) => T + (H - T - B) * (1 - v / mx);
      const path = (arr) => arr.map((v, i) => (i ? 'L' : 'M') + X(age + i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ');
      const sh = (v) => (v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v));
      let g = ''; for (let i = 0; i <= 4; i++) { const v = (mx * i) / 4; g += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${sh(v)}</text>`; }
      const st = Math.max(5, Math.ceil((life - age) / 8 / 5) * 5); for (let a = Math.ceil(age / 5) * 5; a <= life; a += st) g += `<text x="${X(a)}" y="${H - 12}" text-anchor="middle">${a}</text>`;
      g += `<path d="${path(hi)} L${X(life)} ${Y(0)} L${X(age)} ${Y(0)} Z" fill="#6366f1" opacity=".12"/><path d="${path(mid)} L${X(life)} ${Y(0)} L${X(age)} ${Y(0)} Z" fill="#6366f1" opacity=".25"/>`
        + `<path d="${path(hi)}" fill="none" stroke="#6366f1" stroke-width="2" stroke-dasharray="6 5"/><path d="${path(lo)}" fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 5"/><path d="${path(mid)}" fill="none" stroke="#4f46e5" stroke-width="2.6"/>`
        + `<line x1="${X(ret)}" x2="${X(ret)}" y1="${T}" y2="${H - B}" stroke="#22c55e" stroke-width="2.5"/><text x="${X(ret)}" y="${T + 12}" text-anchor="middle" style="fill:#22c55e;font-weight:700">Año de jubilación (${ret})</text>`;
      out.innerHTML = `<div class="grid g3" style="margin-bottom:18px">${stat('Saldo al jubilarte', money(Math.round(atRet * 100), { round: true }), '', `a los ${ret} años${v.real ? ' · $ de hoy' : ''}`)}${stat('Estimado alto / bajo', money(Math.round(hi[Math.min(ret - age, hi.length - 1)] * 100), { round: true }), '', 'bajo: ' + money(Math.round(lo[Math.min(ret - age, lo.length - 1)] * 100), { round: true }))}${stat('Estado', ok ? 'En camino ✓' : 'Déficit', ok ? 'pos' : 'neg', ok ? `Alcanza hasta los ${life}` : `Se agota a los ${age + runout}`)}</div>
        <div class="card"><div class="card-head"><h2>Proyecciones de jubilación</h2><span class="muted">${icon('info', 'sm')} <span style="color:#4f46e5">■</span> Esperado · <span style="color:#6366f1">╌</span> Alto (+2%) · <span style="color:#94a3b8">╌</span> Bajo (−2%)</span></div><div class="card-body"><svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg><p class="muted" style="margin-top:8px">Herramienta de estimación aproximada; no debe usarse como única base para decisiones de jubilación. Los impuestos no se modelan.</p></div></div>`;
    });
    t.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { localStorage.setItem('fp_plan_retmode', b.dataset.mode); draw(); }));
  }
  async function credit(t) {
    let list = await get('/credit-scores'), cur; list.sort((a, b) => a.date.localeCompare(b.date)); cur = list[list.length - 1]; let view = 'score';
    const tier = (s) => (s >= 781 ? ['Excelente', 'pos', 'Vas en la cima. ¡Sigue así!', 'Tu deuda total es baja comparada con tu crédito disponible.', 'Tu historial de pagos es consistente.'] : s >= 661 ? ['Bueno', 'pos', 'Buen puntaje: pequeños ajustes pueden llevarlo a excelente.', 'Mantén el uso de tus tarjetas por debajo del 30% del límite.', 'Paga siempre a tiempo para seguir mejorando.'] : s >= 601 ? ['Regular', '', 'Hay margen de mejora con hábitos constantes.', 'Reduce saldos de tarjetas para mejorar tu uso del crédito.', 'Evita pagos atrasados: son lo que más pesa.'] : ['Deficiente', 'neg', 'Tu puntaje necesita atención.', 'Baja tus saldos y evita nuevas deudas.', 'Ponte al día con pagos atrasados.']);
    const ing = [['Historial de pagos', '35%', 'Pagar a tiempo es lo más importante.'], ['Uso del crédito', '30%', 'Saldo vs. límite. Idealmente por debajo del 30%.'], ['Antigüedad crediticia', '15%', 'Cuanto más antiguas tus cuentas, mejor.'], ['Mezcla de crédito', '10%', 'Tarjetas, préstamos e hipotecas.'], ['Consultas nuevas', '10%', 'Muchas solicitudes seguidas bajan el puntaje.']];
    const show = () => {
      const T = cur ? tier(cur.score) : null; const rec = list.map((x) => x);
      t.innerHTML = `<div class="card pad" style="margin-bottom:18px"><div class="actions" style="justify-content:space-between"><div class="tabs" style="margin:0"><button data-cv="score" class="${view === 'score' ? 'active' : ''}">Puntaje</button><button data-cv="hist" class="${view === 'hist' ? 'active' : ''}">Historial</button></div><button class="btn primary" id="addcs">${icon('plus', 'sm')} Registrar puntaje</button></div>
        ${view === 'hist' ? (list.length > 1 ? lineChart({ labels: list.map((x) => x.date.slice(5)), series: [{ name: 'Puntaje', color: '#6366f1', values: list.map((x) => x.score) }], height: 260, width: 900, zoom: true, fmt: (v) => Math.round(v) }) : '<p class="muted" style="padding:30px;text-align:center">Registra al menos dos puntajes para ver el historial.</p>')
        : cur ? `<div style="text-align:center;padding:10px 0">${scoreGauge({ value: cur.score, min: 350, max: 850, size: 380 })}<div style="margin-top:-6px"><span class="chip ${T[1]}" style="font-size:15px;padding:4px 14px">${T[0]}</span></div><p class="muted" style="margin-top:8px">Actualizado el ${fmtDate(cur.date)}${cur.source ? ' · ' + esc(cur.source) : ''}</p></div>
          <div class="grid g3" style="margin-top:14px"><div class="card pad"><b>Sobre tu puntaje</b><p class="sub" style="margin-top:6px">${T[2]}</p></div><div class="card pad"><b>Uso del crédito</b><p class="sub" style="margin-top:6px">${T[3]}</p></div><div class="card pad"><b>Historial de pagos</b><p class="sub" style="margin-top:6px">${T[4]}</p></div></div>`
        : `<div style="text-align:center;padding:40px 10px"><p class="sub">Aún no has registrado tu puntaje. Consúltalo con tu banco o con un buró de crédito y regístralo aquí para seguir su evolución.</p></div>`}</div>
        <h2 style="margin:6px 0 12px">Ingredientes del puntaje</h2><div class="grid g3">${ing.map(([n, p, x]) => `<div class="card pad"><div class="actions" style="justify-content:space-between"><b>${n}</b><span class="chip">${p}</span></div><p class="sub" style="margin-top:6px">${x}</p></div>`).join('')}</div>`;
      t.querySelectorAll('[data-cv]').forEach((b) => (b.onclick = () => { view = b.dataset.cv; show(); }));
      t.querySelector('#addcs').onclick = () => { const m = modal({ title: 'Registrar puntaje', body: `<form id="csf"><div class="row c2"><label class="field"><span>Puntaje (300–850)</span><input class="input num" name="score" type="number" min="300" max="850" required></label><label class="field"><span>Fecha</span><input class="input" type="date" name="date" value="${today()}"></label></div><label class="field"><span>Fuente</span><input class="input" name="source" placeholder="Equifax / VantageScore, banco…"></label></form>`, foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="save">Guardar</button>` }); m.$('#save').onclick = async () => { const f = formData(m.$('#csf')); if (!f.score) return; await post('/credit-scores', { score: +f.score, date: f.date, source: f.source }); m.close(); list = await get('/credit-scores'); list.sort((a, b) => a.date.localeCompare(b.date)); cur = list[list.length - 1]; show(); }; };
    };
    show();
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
    t.innerHTML = `<div class="grid" style="grid-template-columns:420px 1fr;align-items:start"><div class="card pad"><h2 style="margin-bottom:14px">Tus deudas</h2>${debts.map((a) => `<div style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--border)"><div style="display:flex;justify-content:space-between"><b>${esc(a.name)}</b><b class="num neg">${money(a.balance, { round: true })}</b></div><div class="row c2" style="margin-top:8px"><label class="field" style="margin:0"><span>APR %</span><input class="input sm num" data-apr="${a.id}" value="${apr[a.id]?.apr ?? (a.apr ? a.apr / 100 : a.type === 'credit' ? 22 : a.type === 'mortgage' ? 6.5 : 7)}"></label><label class="field" style="margin:0"><span>Pago mínimo $</span><input class="input sm num" data-min="${a.id}" value="${apr[a.id]?.min ?? defMin(a)}"></label></div></div>`).join('')}${field('Pago extra mensual ($)', 'extra', d.extra, 'Dinero adicional por encima de los mínimos.')}</div><div id="out"></div></div>`;
    const run = () => {
      const inputs = {}; const list = debts.map((a) => { const ap = num(t.querySelector(`[data-apr="${a.id}"]`).value), mn = num(t.querySelector(`[data-min="${a.id}"]`).value); inputs[a.id] = { apr: ap, min: mn }; return { name: a.name, bal: Math.abs(a.balance) / 100, apr: ap, min: mn }; });
      save('debtapr', inputs); const extra = num(t.querySelector('[name=extra]').value); save('debt', { extra });
      const av = simulate(list, extra, 'avalanche'), sn = simulate(list, extra, 'snowball'), base = simulate(list, 0, 'avalanche');
      const when = (m) => (m >= 600 ? '' : new Date(new Date().getFullYear(), new Date().getMonth() + m, 1).toLocaleDateString('es-US', { month: 'short', year: 'numeric' }) + ' · '); const fmtM = (m) => (m >= 600 ? '+50 años' : `${Math.floor(m / 12)} a ${m % 12} m`); const n = Math.max(av.hist.length, sn.hist.length, base.hist.length); const pad = (h) => Array.from({ length: n }, (_, i) => Math.round((h[i] ?? 0) * 100)); const step = Math.ceil(n / 24);
      const idx = Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0);
      t.querySelector('#out').innerHTML = `<div class="grid g3" style="margin-bottom:18px">${stat('Avalancha (mayor APR primero)', fmtM(av.months), 'pos', `${when(av.months)}Intereses: ${money(Math.round(av.interest * 100), { round: true })}`)}${stat('Bola de nieve (menor saldo primero)', fmtM(sn.months), '', `${when(sn.months)}Intereses: ${money(Math.round(sn.interest * 100), { round: true })}`)}${stat('Solo pagos mínimos', fmtM(base.months), 'neg', `${when(base.months)}Intereses: ${money(Math.round(base.interest * 100), { round: true })}`)}</div>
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
