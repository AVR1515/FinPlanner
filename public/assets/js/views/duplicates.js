import { get, post, money, esc, fmtDate, modal, toast, icon } from '../core.js';

/** Revisa posibles transacciones duplicadas (misma cuenta y monto, fechas a ±1 día, comercio parecido). */
export async function openDuplicates(onChange) {
  const m = modal({ title: 'Posibles duplicados', wide: true, body: '<div id="dp"></div>', foot: '<button class="btn" data-close>Cerrar</button>' });
  return renderDuplicates(m.$('#dp'), onChange);
}

export async function renderDuplicates(box, onChange) {
  box.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  let d = await get('/duplicates');
  const score = (t) => (t.reviewed ? 2 : 0) + (t.category_id ? 2 : 0) + (t.memo ? 1 : 0) + (t.tags ? 1 : 0) + (t.external_id ? 1 : 0);
  const draw = () => {
    const gs = d.groups.slice(0, 25);
    if (!gs.length) { box.innerHTML = '<div class="empty" style="padding:30px;text-align:center"><h3>Sin duplicados pendientes ✓</h3><p class="sub">Todo lo sospechoso ya se revisó.</p></div>'; return; }
    box.innerHTML = `<p class="sub" style="margin-bottom:12px">${d.count} grupo${d.count > 1 ? 's' : ''} sospechoso${d.count > 1 ? 's' : ''}. Elige cuál conservar: se le copian la categoría, nota y etiquetas que falten, y se mueven sus adjuntos. Dos compras iguales el mismo día pueden ser reales: en ese caso pulsa «No son duplicados».</p>${gs.map((g, gi) => { const best = [...g.rows].sort((a, b) => score(b) - score(a))[0].id;
      return `<div class="card pad" style="margin-bottom:12px;box-shadow:none" data-g="${gi}"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>${money(g.rows[0].amount)} · ${esc(g.rows[0].account_name)}</b>${g.same_day ? '<span class="chip warn">Mismo día</span>' : '<span class="chip">Días consecutivos</span>'}</div>
      ${g.rows.map((t) => `<label class="list-item" style="cursor:pointer;gap:10px"><input type="radio" name="k${gi}" value="${t.id}" ${t.id === best ? 'checked' : ''}><div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(t.payee || '—')}</b><div class="cell-sub">${fmtDate(t.date)} · ${t.category_name ? esc(t.category_name) : 'Sin categoría'}${t.reviewed ? ' · revisada' : ''}${t.memo ? ' · ' + esc(t.memo) : ''}</div></div><span class="sub">#${t.id}</span></label>`).join('')}
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary sm" data-merge="${gi}">${icon('check', 'sm')} Conservar la elegida y eliminar ${g.rows.length - 1}</button><button class="btn sm" data-no="${gi}">No son duplicados</button></div></div>`; }).join('')}${d.count > 25 ? `<div class="sub">Mostrando 25 de ${d.count}.</div>` : ''}`;
    box.querySelectorAll('[data-merge]').forEach((b) => (b.onclick = async () => { const g = gs[+b.dataset.merge], keep = +box.querySelector(`input[name=k${b.dataset.merge}]:checked`).value; b.disabled = true; const r = await post('/duplicates/merge', { keep, remove: g.rows.map((x) => x.id).filter((x) => x !== keep) }); toast(`${r.removed} duplicada${r.removed === 1 ? '' : 's'} eliminada${r.removed === 1 ? '' : 's'}`); d = await get('/duplicates'); onChange?.(d.count); draw(); }));
    box.querySelectorAll('[data-no]').forEach((b) => (b.onclick = async () => { await post('/duplicates/dismiss', { key: gs[+b.dataset.no].key }); d = await get('/duplicates'); onChange?.(d.count); draw(); }));
  };
  draw();
}
