import { get, money, esc } from '../core.js';
import { lineChart } from '../charts.js';

const num = (v) => parseFloat(v) || 0;
const store = () => ({ H: 36, ret: 5, dInc: 0, dSave: 0, red: 0, extraDebt: 0, buy: 0, price: 25000, month: 3, fin: 1, down: 10, apr: 7.5, term: 60, dep: 15, ...JSON.parse(localStorage.fp_whatif || '{}') });

/** Simula dos trayectorias de patrimonio: la actual y la que resulta de los cambios que tú elijas. */
export async function renderWhatIf(t) {
  const b = await get('/whatif/base'), s = store(), I = b.income / 100, E = b.expense / 100, V0 = b.invested / 100, N0 = b.net / 100, L0 = b.liquid / 100;
  let wApr = b.debts.length ? b.debts.reduce((a, d) => a + d.apr * d.balance, 0) / b.debts.reduce((a, d) => a + d.balance, 0) / 100 : 20;
  if (!(wApr > 0)) wApr = 20;
  const field = (l, k, hint = '') => `<label class="field"><span>${l}</span><input class="input num sm" data-k="${k}" value="${s[k]}" inputmode="decimal">${hint ? `<div class="hint">${hint}</div>` : ''}</label>`;
  t.innerHTML = `<div class="grid" style="grid-template-columns:380px minmax(0,1fr);align-items:start"><div class="card pad"><h2 style="margin-bottom:4px">Tu punto de partida</h2><div class="sub" style="margin-bottom:12px">Promedio de los últimos meses · patrimonio ${money(b.net, { round: true })}</div>
    <div class="list-item"><span class="grow">Ingresos mensuales</span><b class="num">${money(b.income, { round: true })}</b></div><div class="list-item"><span class="grow">Gastos mensuales</span><b class="num">${money(b.expense, { round: true })}</b></div><div class="list-item"><span class="grow">Excedente mensual</span><b class="num ${I - E < 0 ? 'neg' : 'pos'}">${money(b.income - b.expense, { round: true })}</b></div>
    <h3 style="margin:16px 0 8px">Cambios a simular</h3>${field('Horizonte (meses)', 'H')}${field('Rendimiento anual de inversiones %', 'ret', 'Se aplica a tus cuentas de inversión.')}${field('Cambio de ingreso mensual ($)', 'dInc', 'Ej. 300 por un aumento, −500 si bajan tus ingresos.')}${field('Ahorrar $ más cada mes', 'dSave', 'Recortes de gasto constantes.')}${field('Reducir gasto total (%)', 'red')}${field('Pago extra mensual a deudas ($)', 'extraDebt', `Tasa media de tus deudas: ${wApr.toFixed(1)} %.`)}
    <label style="display:flex;gap:8px;align-items:center;margin:14px 0 8px;font-weight:600"><input type="checkbox" data-k="buy" ${s.buy ? 'checked' : ''}> Incluir una compra grande</label><div id="buyf" style="${s.buy ? '' : 'display:none'}">${field('Precio ($)', 'price')}${field('En el mes', 'month')}${field('Pérdida de valor anual % (0 si lo conserva)', 'dep')}<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" data-k="fin" ${s.fin ? 'checked' : ''}> Financiada</label><div id="finf" style="${s.fin ? '' : 'display:none'}">${field('Pago inicial %', 'down')}${field('APR %', 'apr')}${field('Plazo (meses)', 'term')}</div></div></div><div id="wout"></div></div>`;
  const run = () => {
    t.querySelectorAll('[data-k]').forEach((i) => (s[i.dataset.k] = i.type === 'checkbox' ? (i.checked ? 1 : 0) : num(i.value))); localStorage.fp_whatif = JSON.stringify(s);
    t.querySelector('#buyf').style.display = s.buy ? '' : 'none'; t.querySelector('#finf').style.display = s.fin ? '' : 'none';
    const H = Math.max(6, Math.min(120, Math.round(s.H) || 36)), r = s.ret / 1200, base = [N0], sc = [N0]; let cashS = L0, cashB = L0, cumDelta = 0, extraFV = 0, loan = 0, pay = 0, asset = 0, paid = 0;
    const m0 = Math.max(1, Math.round(s.month)), price = s.buy ? s.price : 0, down = s.fin ? price * s.down / 100 : price, L = price - down; const ar = s.apr / 1200; pay = s.fin && L > 0 ? (ar ? L * ar / (1 - Math.pow(1 + ar, -Math.max(1, s.term))) : L / Math.max(1, s.term)) : 0;
    const surplusB = I - E, surplusS = I + s.dInc - (E * (1 - s.red / 100) - s.dSave) ; let invB = V0;
    for (let m = 1; m <= H; m++) {
      invB *= 1 + r; const baseNet = N0 + m * surplusB + (V0 * (Math.pow(1 + r, m) - 1));
      let delta = m * (surplusS - surplusB); extraFV = extraFV * (1 + wApr / 1200) + s.extraDebt; const extraGain = extraFV - s.extraDebt * m;
      let buyEffect = 0;
      if (s.buy && m >= m0) { if (m === m0) { loan = L; asset = price; cumDelta -= down; } else { if (loan > 0.005) { const intr = loan * ar, princ = Math.min(loan, Math.max(0, pay - intr)); loan -= princ; cumDelta -= princ + intr; } asset *= Math.pow(1 - s.dep / 100, 1 / 12); }
        buyEffect = asset - loan; }
      base.push(baseNet); sc.push(baseNet + delta + extraGain + cumDelta + buyEffect);
      cashB = L0 + m * surplusB; cashS = L0 + m * surplusS - s.extraDebt * m + cumDelta;
    }
    const end = H, dN = sc[end] - base[end], step = Math.max(1, Math.ceil(H / 24)), idx = Array.from({ length: H + 1 }, (_, i) => i).filter((i) => i % step === 0 || i === H), expS = E * (1 - s.red / 100) - s.dSave, em = (c, e) => (e > 0 ? Math.max(0, c) / e : 0);
    const kpi = (l, v, sub, c = '') => `<div class="card stat pad"><div class="label">${l}</div><div class="value num ${c}">${v}</div><div class="delta">${sub}</div></div>`, M = (x) => money(Math.round(x * 100), { round: true });
    t.querySelector('#wout').innerHTML = `<div class="grid g4" style="margin-bottom:14px">${kpi('Patrimonio actual → ' + H + ' m (sin cambios)', M(base[end]), 'ritmo actual')}${kpi('Con tus cambios', M(sc[end]), '', sc[end] >= base[end] ? 'pos' : 'neg')}${kpi('Diferencia', (dN >= 0 ? '+' : '−') + M(Math.abs(dN)), dN >= 0 ? 'a tu favor' : 'en contra', dN >= 0 ? 'pos' : 'neg')}${kpi('Fondo de emergencia', em(cashS, expS).toFixed(1) + ' meses', 'actual en ' + H + ' m: ' + em(cashB, E).toFixed(1) + ' meses')}</div>
      <div class="card" style="margin-bottom:14px"><div class="card-head"><h2>Patrimonio proyectado</h2></div><div class="card-body">${lineChart({ labels: idx.map((i) => (i === 0 ? 'Hoy' : i + 'm')), series: [{ name: 'Sin cambios', color: '#94a3b8', values: idx.map((i) => Math.round(base[i] * 100)) }, { name: 'Con cambios', color: '#4f46e5', values: idx.map((i) => Math.round(sc[i] * 100)) }], height: 300, width: 900, area: false, zoom: true })}<div class="legend" style="margin-top:6px"><span><i style="background:#94a3b8"></i>Sin cambios</span><span><i style="background:#4f46e5"></i>Con cambios</span></div></div></div>
      <div class="card pad"><h3 style="margin-bottom:8px">Resumen del escenario</h3><div class="list-item"><span class="grow">Excedente mensual</span><span class="num">${M(surplusB)} → <b>${M(surplusS - s.extraDebt - (s.buy && s.fin ? pay : 0))}</b></span></div>${s.extraDebt ? `<div class="list-item"><span class="grow">Intereses ahorrados por el pago extra</span><b class="num pos">${M(extraFV - s.extraDebt * H)}</b></div>` : ''}${s.buy ? `<div class="list-item"><span class="grow">Efecto de la compra de ${M(price)} (mes ${m0}${s.fin ? `, cuota ${M(pay)}/mes` : ', efectivo'}): intereses y pérdida de valor</span><b class="num">${M(sc[end] - base[end] - (extraFV - s.extraDebt * H) - (surplusS - surplusB) * H)}</b></div>` : ''}<p class="sub" style="margin-top:10px">Proyección simple con promedios; no considera inflación ni impuestos.</p></div>`;
  };
  t.addEventListener('input', run); t.addEventListener('change', run); run();
}
