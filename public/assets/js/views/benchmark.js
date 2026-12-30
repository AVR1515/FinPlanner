import { get, esc, icon } from '../core.js';
import { lineChart } from '../charts.js';

const INDEXES = [['SPY', 'S&P 500 (SPY)'], ['QQQ', 'Nasdaq 100 (QQQ)'], ['VTI', 'Mercado total EE. UU. (VTI)'], ['VT', 'Mercado mundial (VT)'], ['AGG', 'Bonos (AGG)']];

/** Tu rendimiento (ponderado por tiempo) contra un índice de referencia, en las mismas fechas. */
export async function renderBenchmark(host, range, acct) {
  let sym = localStorage.fp_bm || 'SPY';
  const draw = async () => {
    host.innerHTML = '<div class="card pad"><div class="loading"><div class="spinner"></div></div></div>';
    let d; try { d = await get(`/investments/benchmark?symbol=${sym}&range=${range}${acct ? '&account_id=' + acct : ''}`); } catch (e) { host.innerHTML = `<div class="card pad"><h2>Tú vs. el índice</h2><div class="alert warn" style="margin-top:10px">${esc(e.message)}</div></div>`; return; }
    const sel = `<select class="input sm" id="bms" style="width:auto">${INDEXES.map(([k, l]) => `<option value="${k}" ${k === sym ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    if (!d.dates.length) { host.innerHTML = `<div class="card pad"><div class="card-head"><h2>Tú vs. el índice</h2>${sel}</div><div class="sub" style="margin-top:8px">Hace falta más historial de tu portafolio en este periodo para comparar.</div></div>`; host.querySelector('#bms').onchange = (e) => { sym = e.target.value; localStorage.fp_bm = sym; draw(); }; return; }
    const step = Math.max(1, Math.ceil(d.dates.length / 40)), ix = d.dates.map((_, i) => i).filter((i) => i % step === 0 || i === d.dates.length - 1), win = d.diff >= 0, f = (v) => (v >= 0 ? '+' : '') + v.toFixed(2) + ' %';
    host.innerHTML = `<div class="card"><div class="card-head"><div><h2>Tú vs. el índice</h2><div class="sub">Mismo periodo y mismas fechas · rendimiento ponderado por tiempo</div></div>${sel}</div><div class="card-body">
      <div class="grid g3" style="margin-bottom:12px"><div class="card stat pad" style="box-shadow:none"><div class="label">Tu portafolio</div><div class="value num ${d.portfolio_return >= 0 ? 'pos' : 'neg'}">${f(d.portfolio_return)}</div></div><div class="card stat pad" style="box-shadow:none"><div class="label">${esc(d.symbol)}</div><div class="value num ${d.index_return >= 0 ? 'pos' : 'neg'}">${f(d.index_return)}</div></div><div class="card stat pad" style="box-shadow:none"><div class="label">Diferencia</div><div class="value num ${win ? 'pos' : 'neg'}">${f(d.diff)}</div><div class="delta">${win ? 'Vas por encima del índice' : 'Vas por debajo del índice'}</div></div></div>
      ${lineChart({ labels: ix.map((i) => d.dates[i].slice(5)), series: [{ name: 'Tu portafolio', color: '#4f46e5', values: ix.map((i) => d.portfolio[i]) }, { name: d.symbol, color: '#f59e0b', values: ix.map((i) => d.index[i]) }], height: 260, width: 900, area: false, zoom: true, fmt: (v) => v.toFixed(1) + '%' })}
      <div class="legend" style="margin-top:6px"><span><i style="background:#4f46e5"></i>Tu portafolio</span><span><i style="background:#f59e0b"></i>${esc(d.symbol)}</span></div>${d.note ? `<div class="hint" style="margin-top:8px">${esc(d.note)}</div>` : ''}</div></div>`;
    host.querySelector('#bms').onchange = (e) => { sym = e.target.value; localStorage.fp_bm = sym; draw(); };
  };
  draw();
}
