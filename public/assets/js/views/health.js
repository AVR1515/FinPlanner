import { get, esc, icon } from '../core.js';
import { gaugeArcs } from '../charts.js';

const PILLARS = [
  ['control', 'Control', '#38bdf8', 'Qué tan bien manejas el día a día.', ['Cumplir el plan de gastos por categoría', 'Mantener tus transacciones categorizadas', 'No tener facturas vencidas']],
  ['growth', 'Crecimiento', '#a78bfa', 'Si tu dinero está creciendo.', ['Tasa de ahorro de los últimos 3 meses (meta: 20%)', 'Tendencia de tu patrimonio neto']],
  ['resilience', 'Resiliencia', '#3b82f6', 'Qué tan preparado estás para imprevistos.', ['Fondo de emergencia en efectivo (meta: 6 meses de gastos)', 'Nivel de deuda frente a tus activos']],
];
export async function render(el) {
  const h = await get('/health'); const col = h.score >= 80 ? 'var(--pos)' : h.score >= 60 ? 'var(--accent)' : 'var(--warn, #f59e0b)';
  el.innerHTML = `<div class="page-head"><div><h1>Salud financiera</h1><p>Tu puntaje combina tres áreas. Se calcula en tiempo real con tus propios datos.</p></div></div>
    <div class="grid" style="grid-template-columns:340px minmax(0,1fr);align-items:start" id="hg"><div class="card pad gauge-wrap"><h2 style="text-align:left">Tu puntaje</h2>${gaugeArcs({ rings: PILLARS.map(([k, n, c]) => ({ value: h[k], color: c, name: n })), score: h.score, label: 'Puntaje de salud', size: 280 })}<div><span class="chip ${h.score >= 60 ? 'pos' : 'warn'}" style="font-size:14px">${h.label}</span></div>
      <div class="muted" style="margin-top:14px;font-size:13px">Ahorras <b>${h.savings_rate}%</b> de tus ingresos<br>Fondo de emergencia: <b>${h.emergency_months}</b> meses</div></div>
    <div style="display:grid;gap:14px">${PILLARS.map(([k, n, c, d, items]) => `<div class="card pad"><div style="display:flex;justify-content:space-between;align-items:center"><div><h2><i class="dot" style="background:${c}"></i> ${n}</h2><div class="muted">${d}</div></div><b class="num" style="font-size:28px">${h[k]}</b></div><div class="hbar" style="width:${Math.max(2, h[k])}%;background:${c};margin:12px 0"></div><ul class="sub" style="margin:0;padding-left:18px">${items.map((i) => `<li>${i}</li>`).join('')}</ul></div>`).join('')}
      <div class="card pad"><h2>${icon('lightbulb')} Cómo mejorar</h2>${h.tips.length ? h.tips.map((t) => `<div class="alert info" style="margin-top:10px">${icon('sparkles', 'sm')}<span>${esc(t)}</span></div>`).join('') : '<p class="sub" style="margin-top:8px">¡Vas muy bien! Mantén tus hábitos actuales.</p>'}<a class="btn" style="margin-top:12px" href="#/ai">✨ Pedir recomendaciones a la IA</a></div></div></div>`;
  if (innerWidth < 900) el.querySelector('#hg').style.gridTemplateColumns = '1fr';
}
