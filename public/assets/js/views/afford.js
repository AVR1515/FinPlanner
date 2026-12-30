import { get, money, esc, icon } from '../core.js';
import { lineChart } from '../charts.js';

const num = (v) => parseFloat(v) || 0;
const M = (c, o) => money(Math.round(c), { round: true, ...o });
const store = () => ({ name: '', price: 1200, type: 'once', down: 200, apr: 9.9, months: 12, day: 7, ...JSON.parse(localStorage.fp_afford || '{}') });

/** ¿Puedo permitírmelo? Mira los próximos 90 días de tu efectivo, tu colchón y tus metas con una compra al contado o a cuotas. */
export async function renderAfford(t) {
  const b = await get('/afford/base'), s = store(), cash0 = b.cash;
  const f = (l, k, h = '') => `<label class="field"><span>${l}</span><input class="input num" data-k="${k}" value="${s[k]}" inputmode="decimal">${h ? `<div class="hint">${h}</div>` : ''}</label>`;
  t.innerHTML = `<div class="grid" style="grid-template-columns:360px minmax(0,1fr);align-items:start"><div class="card pad"><h2 style="margin-bottom:12px">La compra</h2>
    <label class="field"><span>¿Qué quieres comprar?</span><input class="input" data-k="name" value="${esc(s.name)}" placeholder="Ej.: laptop, viaje, sofá"></label>${f('Precio ($)', 'price')}
    <div class="field"><span style="display:block;margin-bottom:6px">Cómo la pagarías</span><div class="tabs"><button type="button" data-ty="once" class="${s.type === 'once' ? 'active' : ''}">Al contado</button><button type="button" data-ty="fin" class="${s.type === 'fin' ? 'active' : ''}">A cuotas</button></div></div>
    <div id="finf" style="${s.type === 'fin' ? '' : 'display:none'}">${f('Pago inicial ($)', 'down')}<div class="row c2">${f('Interés anual %', 'apr')}${f('Meses', 'months')}</div></div>
    ${f('¿En cuántos días la pagarías?', 'day', 'La primera salida de dinero (0 = hoy).')}
    <div class="sub" style="margin-top:8px">Tu punto de partida: efectivo ${M(b.cash)}, ingresos ${M(b.avg_income)}/mes y gastos ${M(b.avg_expense)}/mes (promedio de ${b.months} meses).</div></div><div id="aout"></div></div>`;
  const run = () => {
    t.querySelectorAll('[data-k]').forEach((i) => (s[i.dataset.k] = i.dataset.k === 'name' ? i.value : num(i.value))); localStorage.fp_afford = JSON.stringify(s);
    t.querySelector('#finf').style.display = s.type === 'fin' ? '' : 'none'; t.querySelectorAll('[data-ty]').forEach((x) => x.classList.toggle('active', x.dataset.ty === s.type));
    const price = Math.max(0, s.price) * 100, fin = s.type === 'fin', down = fin ? Math.min(price, Math.max(0, s.down) * 100) : price, L = price - down, n = Math.max(1, Math.round(s.months)), r = s.apr / 1200;
    const pay = fin && L > 0 ? (r ? (L * r) / (1 - Math.pow(1 + r, -n)) : L / n) : 0, totalPaid = down + pay * (fin ? n : 0), interest = fin ? Math.max(0, totalPaid - price) : 0, day = Math.max(0, Math.min(89, Math.round(s.day)));
    // Efectivo con y sin la compra (90 días)
    const base = b.expected, withB = base.map((v, i) => v - (i >= day ? down : 0) - (fin ? pay * Math.max(0, Math.floor((i - day) / 30)) : 0));
    const minB = Math.min(...base), minW = Math.min(...withB), minAt = withB.indexOf(minW), neg = withB.findIndex((v) => v < 0), negBase = base.findIndex((v) => v < 0);
    const surplus = b.avg_income - b.avg_expense, surplusW = surplus - pay, em = (c) => (b.avg_expense > 0 ? Math.max(0, c) / b.avg_expense : 0), emB = em(cash0 + b.savings), emW = em(cash0 + b.savings - down), payPct = b.avg_income > 0 ? (pay / b.avg_income) * 100 : 0, upPct = b.avg_income > 0 ? (down / b.avg_income) * 100 : 0;
    // Veredicto
    const why = []; let lvl = 0; const bump = (l, msg) => { lvl = Math.max(lvl, l); why.push([l, msg]); };
    if (neg >= 0 && negBase < 0) bump(2, `Tu efectivo ya iba a quedar negativo en ${negBase} días; esta compra lo empeora.`); else if (neg >= 0) bump(2, `Tu efectivo quedaría en negativo en ${neg} días (mínimo ${M(minW)}).`);
    if (surplusW < 0) bump(2, `Tu mes quedaría en rojo: gastarías ${M(-surplusW)} más de lo que ingresas.`);
    if (emW < 1) bump(2, `Te quedarías con menos de 1 mes de gastos de colchón.`); else if (emW < 3) bump(1, `Tu colchón bajaría de ${emB.toFixed(1)} a ${emW.toFixed(1)} meses (lo recomendado son 3 a 6).`);
    if (payPct > 15) bump(2, `La cuota sería el ${payPct.toFixed(0)}% de tus ingresos (conviene menos del 15%).`); else if (payPct > 8) bump(1, `La cuota sería el ${payPct.toFixed(0)}% de tus ingresos.`);
    if (!fin && upPct > 40) bump(1, `Es el ${upPct.toFixed(0)}% de lo que ingresas en un mes.`);
    if (b.avg_income > 0 && surplusW >= 0 && surplusW < b.avg_income * 0.05 && surplus >= 0) bump(1, `Te dejaría ahorrando menos del 5% de tus ingresos.`);
    if (!why.length) why.push([0, 'Tu efectivo se mantiene positivo, tu colchón sigue sano y tu mes sigue en verde.']);
    const V = [['Sí, puedes permitírtelo', 'pos', 'check', 'var(--pos)'], ['Se puede, pero queda ajustado', 'warn', 'alert-triangle', '#d97706'], ['Ahora mismo no es buena idea', 'neg', 'alert-triangle', 'var(--neg)']][lvl];
    // Metas
    const goals = b.goals.filter((g) => g.monthly > 0 && fin && pay > 0 || (!fin && down > 0 && g.monthly > 0)).map((g) => { const left = g.target - g.current, m0 = Math.ceil(left / g.monthly), cut = fin ? pay : down / 12, m1 = g.monthly - cut > 0 ? Math.ceil(left / (g.monthly - cut)) : null; return { g, m0, m1 }; }).filter((x) => x.m1 === null || x.m1 > x.m0);
    const idx = Array.from({ length: base.length }, (_, i) => i).filter((i) => i % 3 === 0 || i === base.length - 1), kpi = (l, v, sub, c = '') => `<div class="card pad stat"><div class="label">${l}</div><div class="value num ${c}">${v}</div><div class="delta">${sub}</div></div>`;
    t.querySelector('#aout').innerHTML = `<div class="card pad" style="margin-bottom:14px;border-left:5px solid ${V[3]}"><div class="actions" style="gap:12px;align-items:flex-start"><span style="color:${V[3]};flex:none;margin-top:2px">${icon(V[2])}</span><div><div style="font-size:19px;font-weight:700;color:${V[3]}">${V[0]}</div><div class="sub" style="margin:2px 0 10px">${s.name ? esc(s.name) + ' · ' : ''}${M(price)} ${fin ? `a ${n} cuotas de ${M(pay)}` : 'al contado'}</div>${why.map(([l, m]) => `<div class="br-line" style="padding:3px 0"><span class="br-ic" style="color:${['var(--pos)', '#d97706', 'var(--neg)'][l]}">${icon(l ? 'alert-triangle' : 'check', 'sm')}</span><span>${m}</span></div>`).join('')}</div></div></div>
      <div class="grid g4 keep2" style="margin-bottom:14px">${kpi('Salida inicial', M(down), day ? `en ${day} días` : 'hoy')}${kpi(fin ? 'Cuota mensual' : 'Efectivo mínimo', fin ? M(pay) : M(minW), fin ? `${payPct.toFixed(1)}% de tus ingresos` : `sin la compra: ${M(minB)}`, !fin && minW < 0 ? 'neg' : '')}${kpi('Colchón (meses de gastos)', emW.toFixed(1), `hoy: ${emB.toFixed(1)}`, emW < 3 ? 'neg' : 'pos')}${kpi('Ahorro mensual', M(surplusW), `hoy: ${M(surplus)}`, surplusW < 0 ? 'neg' : '')}</div>
      <div class="card" style="margin-bottom:14px"><div class="card-head"><div><h2>Tu efectivo en los próximos 90 días</h2><div class="muted" style="font-size:12.5px">Cuentas corrientes y efectivo, con tus facturas e ingresos programados</div></div></div><div class="card-body">${lineChart({ labels: idx.map((i) => (i === 0 ? 'Hoy' : '+' + i + 'd')), series: [{ name: 'Con la compra', color: lvl === 2 ? '#e11d48' : '#4f46e5', values: idx.map((i) => withB[i]) }, { name: 'Sin la compra', color: '#94a3b8', values: idx.map((i) => base[i]) }], height: 250, area: true, zoom: true })}<div class="legend" style="margin-top:6px"><span><i class="dot" style="background:${lvl === 2 ? '#e11d48' : '#4f46e5'}"></i> Con la compra</span> <span><i class="dot" style="background:#94a3b8"></i> Sin la compra</span></div></div></div>
      ${fin ? `<div class="card pad" style="margin-bottom:14px"><h3 style="margin-bottom:6px">Costo real</h3><div class="list-item"><span class="grow">Precio</span><b class="num">${M(price)}</b></div><div class="list-item"><span class="grow">Intereses totales</span><b class="num neg">${M(interest)}</b></div><div class="list-item"><span class="grow">Pagarías en total</span><b class="num">${M(totalPaid)}</b></div></div>` : ''}
      ${goals.length ? `<div class="card pad"><h3 style="margin-bottom:6px">Efecto en tus metas</h3>${goals.map((x) => `<div class="list-item"><span class="grow">${esc(x.g.name)}</span><span class="num muted">${x.m0} meses</span><span>→</span><b class="num neg">${x.m1 === null ? 'no se alcanza' : x.m1 + ' meses'}</b></div>`).join('')}<div class="hint">Estimado si descuentas esta compra de lo que aportas a cada meta.</div></div>` : ''}<p class="hint" style="margin-top:10px">Es una estimación con tu promedio reciente; no es asesoría financiera.</p>`;
  };
  t.addEventListener('input', run); t.addEventListener('change', run); t.querySelectorAll('[data-ty]').forEach((x) => (x.onclick = () => { s.type = x.dataset.ty; run(); })); run();
}
