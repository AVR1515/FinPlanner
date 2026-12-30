// Capa de movimiento global: números que cuentan, cruz de lectura en gráficos de línea. Respeta «reducir movimiento».
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NUM = /^([−-]?\$?)(\d[\d,]*(?:\.\d+)?)(.*)$/s;

function countUp(el) {
  if (el.dataset.fx) return; el.dataset.fx = '1'; const tn = el.firstChild; if (!tn || tn.nodeType !== 3) return;
  const m = NUM.exec(tn.data.trim()); if (!m) return; const target = parseFloat(m[2].replace(/,/g, '')); if (!isFinite(target) || target === 0) return;
  const dec = (m[2].split('.')[1] || '').length, grp = m[2].includes(','), t0 = performance.now(), dur = Math.min(900, 380 + Math.log10(target + 10) * 110);
  const fmt = (v) => v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: grp });
  const tick = (t) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); tn.data = m[1] + fmt(target * e) + m[3]; if (p < 1 && tn.isConnected) requestAnimationFrame(tick); else tn.data = m[1] + fmt(target) + m[3]; };
  tn.data = m[1] + fmt(0) + m[3]; requestAnimationFrame(tick);
}
function scan(root) { if (root.nodeType !== 1) return; (root.matches?.('.stat .value, .count-up, .num[style*="font-size:2"], .num[style*="font-size:3"], .num[style*="font-size: 2"], .num[style*="font-size: 3"]') ? [root] : []).concat([...root.querySelectorAll('.stat .value, .count-up, .num[style*="font-size:2"], .num[style*="font-size:3"], .num[style*="font-size: 2"], .num[style*="font-size: 3"]')]).forEach(countUp); }

export function initFx() {
  if (!reduce) { new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true }); scan(document.body); }
  // Cruz de lectura en gráficos de línea
  document.addEventListener('pointermove', (e) => {
    const r = e.target.closest?.('rect[data-cx]'); if (!r) return; const svg = r.ownerSVGElement, xh = svg.querySelector('.xh'); if (!xh) return;
    xh.setAttribute('x1', r.dataset.cx); xh.setAttribute('x2', r.dataset.cx); xh.style.opacity = 1;
    const ys = r.dataset.ys.split(','); svg.querySelectorAll('.xd').forEach((d, i) => { d.setAttribute('cx', r.dataset.cx); d.setAttribute('cy', ys[i]); d.style.opacity = 1; });
  });
  document.addEventListener('pointerout', (e) => { const r = e.target.closest?.('rect[data-cx]'); if (!r || r.contains(e.relatedTarget) || e.relatedTarget?.closest?.('rect[data-cx]')) return; const svg = r.ownerSVGElement; svg.querySelectorAll('.xh,.xd').forEach((n) => (n.style.opacity = 0)); });
}
