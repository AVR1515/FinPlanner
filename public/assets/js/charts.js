// Lightweight SVG charts (no external libraries)
import { money, esc } from './core.js';
export const PALETTE = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#84cc16', '#f97316', '#64748b', '#06b6d4'];
const nice = (max) => { if (max <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(max))); const n = max / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
const short = (c) => { const v = Math.abs(c) / 100; const s = v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k' : v.toFixed(0); return (c < 0 ? '−' : '') + '$' + s.replace('.0', ''); };

/** Grouped bars. series: [{name,color,values[]}], labels[] */
export function barChart({ labels, series, height = 240, tipFmt = money, width = 700, axisFmt = null }) {
  const W = width, H = height, L = 48, R = 8, T = 10, B = 26;
  const max = nice(Math.max(1, ...series.flatMap((s) => s.values))); const iw = W - L - R, ih = H - T - B;
  const gw = iw / labels.length, bw = Math.min(26, (gw * 0.7) / series.length);
  let g = '';
  for (let i = 0; i <= 4; i++) { const y = T + ih - (ih * i) / 4; g += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${axisFmt ? axisFmt((max * i) / 4) : short((max * i) / 4)}</text>`; }
  labels.forEach((lb, i) => {
    const cx = L + gw * i + gw / 2; g += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${esc(lb)}</text>`;
    series.forEach((s, j) => { const h = (s.values[i] / max) * ih; const x = cx - (bw * series.length) / 2 + j * bw + 1; g += `<rect x="${x}" y="${T + ih - h}" width="${bw - 2}" height="${Math.max(h, 0)}" rx="3" fill="${s.colors ? s.colors[i] : s.color}" data-tip="${esc(lb)} · ${esc(s.name)}<br><b>${tipFmt(s.values[i])}</b>"/>`; });
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
}
/** Area/line chart. points: [{label,value}] ; series for multiple lines */
export function lineChart({ labels, series, height = 240, area = true, width = 700, zoom = false, fmt = null }) {
  const W = width, H = height, L = 52, R = 10, T = 12, B = 26; const all = series.flatMap((s) => s.values);
  let min = Math.min(0, ...all), max = Math.max(1, ...all); if (min < 0) min = -nice(-min); max = nice(max); if (min === max) max = min + 1;
  if (zoom) { const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.18 || Math.abs(hi) * 0.01 || 1; min = lo - pad; max = hi + pad; }
  const iw = W - L - R, ih = H - T - B; const n = Math.max(1, labels.length - 1);
  const X = (i) => L + (iw * i) / n, Y = (v) => T + ih - ((v - min) / (max - min)) * ih;
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = min + ((max - min) * i) / 4; const y = Y(v); g += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${fmt ? fmt(v) : short(v)}</text>`; }
  const step = Math.ceil(labels.length / (W < 450 ? 4 : 8)); labels.forEach((lb, i) => { if (i % step === 0 || (i === labels.length - 1 && (i % step) > step * 0.6)) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}">${esc(lb)}</text>`; });
  const id = 'g' + Math.random().toString(36).slice(2, 7);
  series.forEach((s, k) => {
    const pts = s.values.map((v, i) => [X(i), Y(v)]); const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    if (area && k === 0) g += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".28"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${X(s.values.length - 1)} ${T + ih} L${X(0)} ${T + ih} Z" fill="url(#${id})"/>`;
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="6 5"' : ''}/>`;
  });
  labels.forEach((lb, i) => { const tipTxt = esc(lb) + series.map((s) => `<br>${esc(s.name)}: <b>${fmt ? fmt(s.values[i]) : money(s.values[i])}</b>`).join(''); g += `<rect x="${X(i) - iw / n / 2}" y="${T}" width="${iw / n}" height="${ih}" fill="transparent" data-tip="${tipTxt}"/>`; });
  const last = series[0].values.length - 1; g += `<circle cx="${X(last)}" cy="${Y(series[0].values[last])}" r="4" fill="${series[0].color}" stroke="var(--surface)" stroke-width="2"/>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
}
/** Donut. items: [{name,value,color}] */
export function donut({ items, size = 190, center }) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1; const r = 70, c = 2 * Math.PI * r; let off = 0; let g = '';
  if (!items.length || total <= 1) g = `<circle cx="100" cy="100" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="26"/>`;
  items.forEach((it) => { const len = (it.value / total) * c; g += `<circle cx="100" cy="100" r="${r}" fill="none" stroke="${it.color}" stroke-width="26" stroke-dasharray="${Math.max(len - 1.5, 0)} ${c - Math.max(len - 1.5, 0)}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)" data-tip="${esc(it.name)}<br><b>${money(it.value)}</b> · ${Math.round((it.value / total) * 100)}%"/>`; off += len; });
  if (center) g += `<text x="100" y="96" text-anchor="middle" style="font-size:11px;fill:var(--text-3)">${esc(center[0])}</text><text x="100" y="118" text-anchor="middle" style="font-size:19px;font-weight:650;fill:var(--text)">${esc(center[1])}</text>`;
  return `<svg viewBox="0 0 200 200" width="${size}" height="${size}" role="img">${g}</svg>`;
}
export function donutBlock(items, center, limit = 8) {
  items = [...items].sort((a, b) => b.value - a.value); if (items.length > limit) { const rest = items.slice(limit - 1); items = items.slice(0, limit - 1); items.push({ name: 'Otros', value: rest.reduce((a, b) => a + b.value, 0), color: '#94a3b8' }); }
  const total = items.reduce((a, b) => a + b.value, 0) || 1;
  return `<div class="donut-wrap">${donut({ items, center })}<div class="donut-legend">${items.map((i) => `<div class="list-item"><span class="dot" style="background:${i.color}"></span><span class="grow ellipsis">${esc(i.name)}</span><span class="num muted">${Math.round((i.value / total) * 100)}%</span><b class="num">${money(i.value, { round: true })}</b></div>`).join('')}</div></div>`;
}
export function sparkline(values, color = 'var(--accent)', w = 90, h = 28) {
  if (values.length < 2) return ''; const min = Math.min(...values), max = Math.max(...values), r = max - min || 1;
  const d = values.map((v, i) => (i ? 'L' : 'M') + ((i / (values.length - 1)) * w).toFixed(1) + ' ' + (h - 3 - ((v - min) / r) * (h - 6)).toFixed(1)).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
export function progress(p, color) { return `<div class="bar"><i style="width:${Math.min(100, Math.max(0, p))}%;${color ? 'background:' + color : ''}"></i></div>`; }

/** Concentric semi-circle gauge. rings: [{value 0-100,color}] outermost first. */
export function gaugeArcs({ rings, score, label, size = 240 }) {
  const cx = 120, cy = 120; let g = '';
  rings.forEach((r, i) => {
    const rad = 100 - i * 18; const len = Math.PI * rad; const d = `M ${cx - rad} ${cy} A ${rad} ${rad} 0 0 1 ${cx + rad} ${cy}`;
    g += `<path d="${d}" fill="none" stroke="var(--surface-3)" stroke-width="12" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${r.color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(len * Math.max(2, r.value)) / 100} ${len}" data-tip="${esc(r.name || '')}: <b>${r.value}</b>"/>`;
  });
  g += `<text x="${cx}" y="${cy - 8}" text-anchor="middle" style="font-size:34px;font-weight:700;fill:var(--text)">${score}</text>`;
  return `<svg viewBox="0 0 240 135" width="${size}" role="img" aria-label="${esc(label)}">${g}</svg>`;
}
/** Single-arc gauge with colored scale (credit score). */
export function scoreGauge({ value, min = 300, max = 850, size = 220 }) {
  const cx = 110, cy = 105, rad = 85; const f = Math.max(0, Math.min(1, (value - min) / (max - min))); const a = Math.PI * (1 - f);
  const px = cx + rad * Math.cos(a), py = cy - rad * Math.sin(a); const id = 'sg' + Math.random().toString(36).slice(2, 6);
  return `<svg viewBox="0 0 220 125" width="${size}"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="#ef4444"/><stop offset=".5" stop-color="#f59e0b"/><stop offset="1" stop-color="#22c55e"/></linearGradient></defs><path d="M ${cx - rad} ${cy} A ${rad} ${rad} 0 0 1 ${cx + rad} ${cy}" fill="none" stroke="url(#${id})" stroke-width="10" stroke-linecap="round"/><circle cx="${px}" cy="${py}" r="7" fill="var(--text)" stroke="var(--surface)" stroke-width="3"/><text x="${cx}" y="${cy - 2}" text-anchor="middle" style="font-size:30px;font-weight:700;fill:var(--text)">${value}</text></svg>`;
}

/** Áreas apiladas (composición en el tiempo). Todas las series con valores ≥ 0. Pasar el cursor muestra el desglose de esa fecha. */
export function stackedArea({ labels, series, height = 280, width = 1100, fmt = null }) {
  const W = width, H = height, L = 56, R = 10, T = 12, B = 26, n = labels.length, iw = W - L - R, ih = H - T - B, id = 'sa' + Math.random().toString(36).slice(2, 7);
  const totals = labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] || 0), 0)), max = nice(Math.max(1, ...totals)), X = (i) => L + (n > 1 ? (iw * i) / (n - 1) : iw / 2), Y = (v) => T + ih - (v / max) * ih, f = fmt || short;
  let g = ''; for (let i = 0; i <= 4; i++) { const v = (max * i) / 4, y = Y(v); g += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${f(v)}</text>`; }
  const step = Math.max(1, Math.ceil(n / 8)); labels.forEach((lb, i) => { if (i % step === 0) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(lb)}</text>`; });
  const base = new Array(n).fill(0);
  series.forEach((s) => { const top = s.values.map((v, i) => base[i] + (v || 0)), up = top.map((v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`), dn = base.map((v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).reverse(); g += `<path d="M${up.join(' L')} L${dn.join(' L')} Z" fill="${s.color}" opacity=".85"/>`; top.forEach((v, i) => (base[i] = v)); });
  const tips = labels.map((lb, i) => `<g class="sa-col"><rect x="${X(i) - iw / n / 2}" y="${T}" width="${iw / Math.max(1, n)}" height="${ih}" fill="transparent"><title>${esc(lb)}\n${series.filter((s) => (s.values[i] || 0) > 0).map((s) => s.name + ': ' + money(s.values[i])).join('\n')}\nTotal: ${money(totals[i])}</title></rect></g>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}${tips}</svg>`;
}
