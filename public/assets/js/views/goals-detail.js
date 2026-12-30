import { get, post, del, money, toCents, toDollars, esc, fmtDate, modal, toast, today, icon } from '../core.js';
import { lineChart, progress } from '../charts.js';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const monthsTo = (d) => { if (!d) return null; const t = new Date(d + 'T00:00:00'), n = new Date(); return Math.max(1, (t.getFullYear() - n.getFullYear()) * 12 + t.getMonth() - n.getMonth()); };
/** Estado de una meta: lograda / en camino / atrasada / sin fecha. */
export function goalStatus(g) {
  const left = Math.max(0, g.target - g.current); if (g.target > 0 && left === 0) return ['Lograda', 'pos'];
  const mo = monthsTo(g.target_date); if (!mo) return g.monthly > 0 ? ['Con aporte', 'info'] : ['Sin fecha', ''];
  const need = Math.ceil(left / mo); return g.monthly >= need || g.account_id ? (g.monthly >= need ? ['En camino', 'pos'] : ['Seguimiento', 'info']) : ['Atrasada', 'neg'];
}

/** Detalle de una meta: proyección, hitos y aportes. */
export async function openGoalDetail(g, onChange) {
  let list = await get('/goals/' + g.id + '/contributions');
  const m = modal({ title: g.name, wide: true, body: '<div id="gd"></div>', foot: '<button class="btn" data-close>Cerrar</button>' });
  const draw = () => {
    const left = Math.max(0, g.target - g.current), mo = monthsTo(g.target_date), need = mo ? Math.ceil(left / mo) : null, pace = g.monthly || (list.length > 1 ? Math.round(list.filter((x) => x.amount > 0).reduce((s, x) => s + x.amount, 0) / Math.max(1, Math.ceil((Date.now() - new Date(list[list.length - 1].date)) / (30.4 * 864e5)))) : 0);
    const n = Math.min(60, Math.max(mo || 0, pace > 0 ? Math.ceil(left / pace) : 0, 6)), d0 = new Date(), labels = [], proj = [], req = [];
    for (let i = 0; i <= n; i++) { const d = new Date(d0.getFullYear(), d0.getMonth() + i, 1); labels.push(MES[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2)); proj.push(Math.min(g.target, g.current + pace * i)); req.push(need ? Math.min(g.target, g.current + need * i) : g.current); }
    const p = g.target ? Math.round((g.current / g.target) * 100) : 0, miles = [25, 50, 75, 100], [sl, sc] = goalStatus(g), etaM = pace > 0 && left > 0 ? Math.ceil(left / pace) : null;
    const eta = etaM ? new Date(d0.getFullYear(), d0.getMonth() + etaM, 1).toLocaleDateString('es-US', { month: 'long', year: 'numeric' }) : null;
    m.$('#gd').innerHTML = `<div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><b class="num" style="font-size:26px">${money(g.current, { round: true })}</b><span class="muted">de ${money(g.target, { round: true })} · ${p}%</span><span class="chip ${sc}">${sl}</span></div>${progress(Math.min(100, p), g.color)}
      <div style="display:flex;gap:6px;margin:10px 0 16px;flex-wrap:wrap">${miles.map((x) => `<span class="chip ${p >= x ? 'pos' : ''}">${p >= x ? '✓ ' : ''}${x}%</span>`).join('')}</div>
      <div class="grid g3" style="margin-bottom:14px"><div class="card pad" style="box-shadow:none"><div class="muted">Falta</div><b class="num" style="font-size:18px">${money(left, { round: true })}</b></div><div class="card pad" style="box-shadow:none"><div class="muted">Ritmo ${g.monthly ? 'planeado' : 'observado'}</div><b class="num" style="font-size:18px">${money(pace, { round: true })}/mes</b></div><div class="card pad" style="box-shadow:none"><div class="muted">${need ? 'Necesario para la fecha' : 'Fecha estimada'}</div><b class="num" style="font-size:18px">${need ? money(need, { round: true }) + '/mes' : eta || '–'}</b></div></div>
      ${left > 0 && (pace > 0 || need) ? lineChart({ labels, series: [{ name: 'Necesario', color: '#f59e0b', values: req }, { name: 'Proyección', color: g.color || '#4f46e5', values: proj }], height: 190, width: 700, area: false }) + `<div class="legend" style="margin:4px 0 12px"><span><i style="background:${g.color || '#4f46e5'}"></i>Proyección a tu ritmo${eta ? ' → ' + eta : ''}</span>${need ? '<span><i style="background:#f59e0b"></i>Ritmo necesario</span>' : ''}</div>` : ''}
      ${g.account_id ? '<div class="hint">Esta meta sigue el saldo de una cuenta vinculada; los aportes manuales no aplican.</div>' : `<h3 style="margin:8px 0">Aportes</h3><form id="gcf" style="display:grid;grid-template-columns:130px 140px 1fr auto;gap:8px;margin-bottom:10px"><input class="input sm num" name="amount" placeholder="Monto (− retiro)" required><input class="input sm" type="date" name="date" value="${today()}"><input class="input sm" name="note" placeholder="Nota"><button class="btn primary sm">Añadir</button></form>
      ${list.length ? list.slice(0, 20).map((x) => `<div class="list-item"><div class="grow"><b>${fmtDate(x.date)}</b>${x.note ? `<div class="cell-sub">${esc(x.note)}</div>` : ''}</div><b class="num ${x.amount < 0 ? 'neg' : 'pos'}">${money(x.amount, { sign: true })}</b><button class="btn ghost icon-only sm" data-rm="${x.id}" aria-label="Quitar">${icon('x', 'sm')}</button></div>`).join('') : '<div class="sub">Aún no hay aportes registrados.</div>'}`}`;
    m.$('#gcf')?.addEventListener('submit', async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const a = toCents(f.amount); if (!a) return; await post('/goals/' + g.id + '/contributions', { amount: a, date: f.date, note: f.note }); g.current += a; list = await get('/goals/' + g.id + '/contributions'); toast('Aporte añadido'); onChange?.(); draw(); });
    m.el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => { const x = list.find((y) => y.id == b.dataset.rm); await del('/goal-contributions/' + x.id); g.current -= x.amount; list = list.filter((y) => y.id != x.id); onChange?.(); draw(); }));
  };
  draw();
}
