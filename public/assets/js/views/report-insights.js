import { esc, icon, money } from '../core.js';

const M = (v) => money(Math.abs(v), { round: true });
const pc = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 100) : null);
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

/** Hallazgos escritos a partir de los mismos datos del informe (sin IA). Devuelve [{tone, icon, text}]. */
export function findings(view, r, f, ml, nw) {
  const out = [], add = (tone, ic, text) => out.push({ tone, ic, text });
  if (view === 'breakdown' && r && r.rows) {
    const income = f.flow === 'income', total = income ? r.totals.income : f.flow === 'both' ? r.totals.net : r.totals.expense;
    const rows = r.rows.filter((x) => x.value !== 0).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)), sum = rows.reduce((s, x) => s + Math.abs(x.value), 0) || 1;
    if (rows.length) {
      const top = rows[0], share = Math.round((Math.abs(top.value) / sum) * 100); add('info', 'target', `${top.label} es lo más grande: ${M(top.value)} (${share}% del total).`);
      let acc = 0, n = 0; for (const x of rows) { acc += Math.abs(x.value); n++; if (acc / sum >= 0.8) break; } if (rows.length >= 5) add('info', 'percent', `${n} de ${rows.length} grupos explican el 80% del total${n <= 3 ? ': muy concentrado' : ''}.`);
      const cnt = rows.reduce((s, x) => s + x.count, 0); if (cnt) add('info', 'hash', `${cnt} transacciones, de ${M(sum / cnt)} en promedio.`);
    }
    if (r.prev && r.prev.values) {
      const d = rows.map((x) => ({ x, p: Math.abs(r.prev.values[x.key] || 0), c: Math.abs(x.value) })).filter((o) => Math.max(o.p, o.c) >= 2500).map((o) => ({ ...o, diff: o.c - o.p })).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0];
      if (d && d.diff) { const p = pc(d.c, d.p); add(d.diff > 0 !== income ? 'warn' : 'pos', d.diff > 0 ? 'trending-up' : 'trending-down', `El mayor cambio frente al periodo anterior: ${d.x.label} ${d.diff > 0 ? 'subió' : 'bajó'} ${M(d.diff)}${p !== null ? ` (${p > 0 ? '+' : ''}${p}%)` : ''}.`); }
    }
    const tl = (r.timeline || []).map((t) => (income ? t.income : t.expense)); if (tl.length >= 4) {
      const last = tl[tl.length - 1], base = avg(tl.slice(0, -1)); const p = pc(last, base);
      if (p !== null && Math.abs(p) >= 15) add(p > 0 !== income ? 'warn' : 'pos', p > 0 ? 'trending-up' : 'trending-down', `El último periodo (${ml(r.timeline[r.timeline.length - 1].period)}) estuvo ${Math.abs(p)}% ${p > 0 ? 'por encima' : 'por debajo'} del promedio anterior.`);
      const mx = tl.indexOf(Math.max(...tl)); add('info', 'calendar', `El pico fue en ${ml(r.timeline[mx].period)} con ${M(tl[mx])}.`);
    }
  } else if (view === 'matrix' && r && r.timeline) {
    const income = f.flow === 'income', tl = r.timeline.map((t) => (income ? t.income : t.expense)); if (tl.length >= 2) {
      const mx = tl.indexOf(Math.max(...tl)), mn = tl.indexOf(Math.min(...tl)); add('info', 'calendar', `Mes más alto: ${ml(r.timeline[mx].period)} (${M(tl[mx])}). Más bajo: ${ml(r.timeline[mn].period)} (${M(tl[mn])}).`);
      if (tl.length >= 6) { const a = avg(tl.slice(-3)), b = avg(tl.slice(-6, -3)), p = pc(a, b); if (p !== null && Math.abs(p) >= 8) add(p > 0 !== income ? 'warn' : 'pos', p > 0 ? 'trending-up' : 'trending-down', `Los últimos 3 meses promedian ${M(a)}, ${Math.abs(p)}% ${p > 0 ? 'más' : 'menos'} que los 3 anteriores.`); }
    }
    const vol = (r.matrix || []).map((x) => { const v = x.values, m = avg(v); return { l: x.label, m, cv: m ? Math.sqrt(avg(v.map((y) => (y - m) ** 2))) / m : 0 }; }).filter((x) => x.m >= 5000).sort((a, b) => b.cv - a.cv)[0];
    if (vol && vol.cv > 0.35) add('warn', 'activity', `${vol.l} es lo más irregular: varía mucho de un mes a otro (promedio ${M(vol.m)}).`);
  } else if ((view === 'incexp' || view === 'savings') && r && r.timeline && r.timeline.length) {
    const t = r.timeline, net = t.map((x) => x.income - x.expense), neg = net.filter((v) => v < 0).length, rate = r.totals.income ? Math.round((r.totals.net / r.totals.income) * 100) : 0;
    add(rate >= 15 ? 'pos' : rate < 0 ? 'neg' : 'warn', 'piggy-bank', rate < 0 ? `Gastaste ${M(r.totals.net)} más de lo que ingresaste en el periodo.` : `Ahorraste el ${rate}% de tus ingresos${rate >= 20 ? ': excelente' : rate >= 10 ? '' : ': por debajo del 10% recomendado'}.`);
    add(neg ? 'warn' : 'pos', 'calendar', neg ? `${neg} de ${t.length} meses cerraron en negativo.` : `Todos los meses (${t.length}) cerraron en positivo.`);
    const b = net.indexOf(Math.max(...net)), w = net.indexOf(Math.min(...net)); if (t.length > 1) add('info', 'target', `Mejor mes: ${ml(t[b].period)} (${net[b] >= 0 ? '+' : '−'}${M(net[b])}). Peor: ${ml(t[w].period)} (${net[w] >= 0 ? '+' : '−'}${M(net[w])}).`);
    if (t.length >= 6) { const a = avg(t.slice(-3).map((x) => x.expense)), c = avg(t.slice(-6, -3).map((x) => x.expense)), p = pc(a, c); if (p !== null && Math.abs(p) >= 8) add(p > 0 ? 'warn' : 'pos', p > 0 ? 'trending-up' : 'trending-down', `Tus gastos de los últimos 3 meses ${p > 0 ? 'subieron' : 'bajaron'} ${Math.abs(p)}% frente a los 3 previos.`); }
  } else if (view === 'networth' && nw) {
    const h = (nw.history || []).filter((x) => x.date >= f.from && x.date <= f.to); if (h.length > 1) {
      const v = (x) => x.assets - x.liabilities, ch = v(h[h.length - 1]) - v(h[0]), p = pc(v(h[h.length - 1]), v(h[0])); add(ch >= 0 ? 'pos' : 'neg', ch >= 0 ? 'trending-up' : 'trending-down', `Tu patrimonio ${ch >= 0 ? 'creció' : 'bajó'} ${M(ch)}${p !== null ? ` (${p > 0 ? '+' : ''}${p}%)` : ''} en el periodo.`);
      const l = h[h.length - 1]; if (l.assets > 0) add(l.liabilities / l.assets > 0.5 ? 'warn' : 'info', 'scale', `Tus deudas son el ${Math.round((l.liabilities / l.assets) * 100)}% de tus activos.`);
    }
    const open = (nw.accounts || []).filter((a) => !a.closed && a.is_asset && a.balance > 0), tot = open.reduce((s, a) => s + a.balance, 0); if (tot) { const b = [...open].sort((a, c) => c.balance - a.balance)[0], sh = Math.round((b.balance / tot) * 100); if (sh >= 50) add('info', 'target', `${b.name} concentra el ${sh}% de tus activos.`); }
  }
  return out.slice(0, 5);
}

export function findingsHTML(items) {
  if (!items.length) return '';
  const C = { pos: 'var(--pos)', neg: 'var(--neg)', warn: '#d97706', info: 'var(--accent)' };
  return `<div class="card ri" style="margin-bottom:16px"><div class="card-head"><h2>${icon('sparkles', 'sm')} Hallazgos</h2><span class="muted" style="font-size:12.5px">Calculados con los datos de este informe</span></div><div class="ri-grid">${items.map((i) => `<div class="ri-it"><span style="color:${C[i.tone]}">${icon(i.ic, 'sm')}</span><span>${esc(i.text)}</span></div>`).join('')}</div></div>`;
}
