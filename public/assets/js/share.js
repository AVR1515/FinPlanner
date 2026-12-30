// Vista pública de solo lectura: resúmenes de las finanzas del hogar. No usa sesión ni cookies.
import { money, esc, icon } from './core.js';
import { lineChart, barChart } from './charts.js';
import { initFx } from './fx.js';

const token = location.pathname.split('/').filter(Boolean)[1] || '', root = document.getElementById('root');
const M = (v) => money(v, { round: true }), MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const mLabel = (m) => MES[+m.slice(5, 7) - 1] + (m.slice(5, 7) === '01' ? ' ' + m.slice(2, 4) : '');
const fmtD = (d) => new Date(d + 'T00:00:00').toLocaleDateString('es-US', { day: 'numeric', month: 'short' });
const bar = (p, color) => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, p))}%;${color ? 'background:' + color : ''}"></i></div>`;
const shell = (inner, title = '') => `<div class="sh-wrap"><header class="sh-head"><div class="brand"><span class="brand-mark">${icon('trending-up')}</span><div><b>${esc(title || 'Finanzas')}</b></div></div></header>${inner}</div>`;

function msg(title, text, icn = 'lock') { root.innerHTML = shell(`<div class="card pad sh-msg">${icon(icn)}<h2>${esc(title)}</h2><p class="sub">${esc(text)}</p></div>`); }
function pinForm(label, err) {
  root.innerHTML = shell(`<form class="card pad sh-msg" id="pf">${icon('lock')}<h2>Introduce el PIN</h2><p class="sub">Este panel está protegido.</p>${err ? `<div class="alert danger" style="margin-bottom:10px">${esc(err)}</div>` : ''}<input class="input" id="pin" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="PIN" autofocus style="text-align:center;font-size:20px;letter-spacing:.3em"><button class="btn primary" style="width:100%;margin-top:12px" type="submit">Ver panel</button></form>`, label);
  document.getElementById('pf').onsubmit = (e) => { e.preventDefault(); sessionStorage.fp_share_pin = document.getElementById('pin').value.trim(); load(); };
}

function draw(d) {
  const S = d.sections, parts = [];
  if (S.networth) { const n = S.networth, h = n.history, first = h.length ? h[0].net : n.net, ch = n.net - first;
    parts.push(`<section class="card sh-hero"><div class="card-body"><div class="label">Patrimonio neto</div><div class="sh-big num count-up">${M(n.net)}</div><div class="sub">${h.length > 1 ? `<span class="chip ${ch >= 0 ? 'pos' : 'neg'}">${ch >= 0 ? '▲' : '▼'} ${M(Math.abs(ch))}</span> en los últimos ${h.length - 1} meses · ` : ''}Activos ${M(n.assets)} · Deudas ${M(n.liabilities)}</div>${h.length > 1 ? lineChart({ labels: h.map((p) => mLabel(p.date.slice(0, 7))), series: [{ name: 'Patrimonio', color: '#4f46e5', values: h.map((p) => p.net) }], height: 220, zoom: true }) : ''}</div></section>`); }
  if (S.groups) { const mx = Math.max(1, ...S.groups.map((g) => Math.abs(g.total)));
    parts.push(`<section class="card"><div class="card-head"><h2>Cuentas</h2></div><div class="card-body">${S.groups.map((g) => `<div style="margin-bottom:12px"><div class="actions" style="justify-content:space-between"><span>${esc(g.name)}</span><b class="num ${g.total < 0 ? 'neg' : ''}">${M(g.total)}</b></div>${bar((Math.abs(g.total) / mx) * 100, g.total < 0 ? 'var(--neg)' : '')}</div>`).join('')}</div></section>`); }
  if (S.accounts) parts.push(`<section class="card"><div class="card-head"><h2>Saldos por cuenta</h2></div><div class="card-body">${S.accounts.map((a) => `<div class="list-item"><div class="grow ellipsis">${esc(a.name)}</div><b class="num ${a.balance < 0 ? 'neg' : ''}">${M(a.balance)}</b></div>`).join('')}</div></section>`);
  if (S.budget) { const b = S.budget, p = b.budget ? (b.spent / b.budget) * 100 : 0, pace = (b.day / b.days) * 100;
    parts.push(`<section class="card"><div class="card-head"><div><h2>Plan de gastos del mes</h2><div class="sub">Gastado ${M(b.spent)} de ${M(b.budget)} · día ${b.day} de ${b.days}</div></div><span class="chip ${p > 100 ? 'neg' : p > pace ? 'warn' : 'pos'}">${Math.round(p)}%</span></div><div class="card-body"><div style="position:relative">${bar(p, p > 100 ? 'var(--neg)' : p > pace ? '#f59e0b' : 'var(--pos)')}<i style="position:absolute;left:${pace}%;top:-3px;width:2px;height:14px;background:var(--text-3)" title="Dónde deberías ir hoy"></i></div><div class="sub" style="margin:6px 0 14px">${p > pace + 3 ? 'Se está gastando más rápido de lo planeado' : 'Va dentro del ritmo del mes'} · la marca gris es el avance esperado hoy</div>${b.categories.map((c) => { const q = c.budget ? (c.spent / c.budget) * 100 : 0; return `<div style="margin-bottom:10px"><div class="actions" style="justify-content:space-between;font-size:13px"><span>${esc(c.name)}</span><span class="num ${q > 100 ? 'neg' : 'muted'}">${M(c.spent)} / ${M(c.budget)}</span></div>${bar(q, q > 100 ? 'var(--neg)' : c.color)}</div>`; }).join('')}</div></section>`); }
  if (S.goals && S.goals.length) parts.push(`<section class="card"><div class="card-head"><h2>Metas</h2></div><div class="card-body">${S.goals.map((g) => { const p = g.target ? (g.current / g.target) * 100 : 0; return `<div style="margin-bottom:14px"><div class="actions" style="justify-content:space-between"><b>${esc(g.name)}</b><span class="num">${Math.round(p)}%</span></div>${bar(p, g.color || 'var(--accent)')}<div class="cell-sub" style="margin-top:3px">${M(g.current)} de ${M(g.target)}${g.target_date ? ' · meta ' + fmtD(g.target_date) : ''}</div></div>`; }).join('')}</div></section>`);
  if (S.cashflow && S.cashflow.length) { const c = S.cashflow;
    parts.push(`<section class="card"><div class="card-head"><div><h2>Ingresos y gastos</h2><div class="sub">Últimos ${c.length} meses</div></div></div><div class="card-body">${barChart({ labels: c.map((m) => mLabel(m.month)), series: [{ name: 'Ingresos', color: '#16a34a', values: c.map((m) => m.income) }, { name: 'Gastos', color: '#e11d48', values: c.map((m) => m.expense) }], height: 220 })}<div class="legend" style="margin-top:6px"><span><i class="dot" style="background:#16a34a"></i> Ingresos</span> <span><i class="dot" style="background:#e11d48"></i> Gastos</span></div></div></section>`); }
  if (S.bills && S.bills.length) parts.push(`<section class="card"><div class="card-head"><h2>Próximos pagos e ingresos</h2></div><div class="card-body">${S.bills.map((e) => `<div class="list-item"><div class="grow ellipsis"><b>${esc(e.name)}</b><div class="cell-sub">${fmtD(e.date)}</div></div><b class="num ${e.kind === 'income' ? 'pos' : ''}">${e.kind === 'income' ? '+' : ''}${M(e.amount)}</b></div>`).join('')}</div></section>`);
  root.innerHTML = shell(`<div class="sh-grid">${parts.join('')}</div><footer class="sh-foot">${icon('eye', 'sm')} Vista de solo lectura · actualizada ${new Date(d.updated).toLocaleString('es-US', { dateStyle: 'medium', timeStyle: 'short' })}</footer>`, d.label);
  document.title = d.label;
}

async function load() {
  const pin = sessionStorage.fp_share_pin || '';
  try {
    const res = await fetch('/api/shared/' + encodeURIComponent(token), { headers: pin ? { 'X-Share-Pin': pin } : {}, credentials: 'omit', cache: 'no-store' }), data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.pin_required) { if (data.error) sessionStorage.removeItem('fp_share_pin'); return pinForm(data.label, data.error); }
    if (!res.ok) return msg(res.status === 410 ? 'Enlace vencido' : 'Enlace no disponible', data.error || 'Pide uno nuevo a quien te lo compartió.', 'alert-triangle');
    draw(data);
  } catch { msg('Sin conexión', 'No se pudo cargar. Revisa tu internet e inténtalo de nuevo.', 'wifi-off'); }
}
initFx(); load();
document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.getElementById('pf')) load(); });
