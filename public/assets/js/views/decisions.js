import { get, icon } from '../core.js';
import { briefingHTML, projHTML, changesHTML, emergencyHTML } from './dash-insights.js';

/** Panorama de decisiones: lo que antes vivía en el Dashboard y sirve para decidir, no solo para ver cómo vas. */
export async function renderPanorama(t) {
  t.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  const H = await get('/insights/home?since=').catch(() => null);
  if (!H) { t.innerHTML = '<div class="empty"><h3>Aún no hay datos suficientes</h3></div>'; return; }
  t.innerHTML = `<div style="margin-bottom:14px">${briefingHTML(H)}</div><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(340px,1fr));align-items:start"><div class="stack" style="display:grid;gap:18px">${projHTML(H)}${emergencyHTML(H)}</div><div class="stack" style="display:grid;gap:18px">${changesHTML(H)}
    <div class="card pad"><h2 style="margin-bottom:8px">Más para decidir</h2>${[['#/planning/afford', 'target', '¿Puedo permitirme una compra?'], ['#/planning/debt', 'trending-down', 'Plan para pagar deudas'], ['#/planning/credit', 'shield-check', 'Puntaje de crédito'], ['#/health', 'heart-pulse', 'Salud financiera en detalle'], ['#/transactions?unreviewed=1', 'check', 'Transacciones por revisar'], ['#/analysis', 'activity', 'Análisis y anomalías']].map(([h, ic, l]) => `<a class="list-item" href="${h}"><span class="ico-badge">${icon(ic, 'sm')}</span><span class="grow">${l}</span>${icon('chevron-right', 'sm')}</a>`).join('')}</div></div></div>`;
}
