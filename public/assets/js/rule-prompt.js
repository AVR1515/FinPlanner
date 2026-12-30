import { get, post, modal, esc, toast, state, catById } from './core.js';

/** Tras corregir la categoría de una transacción, ofrece recordar la corrección como regla. */
export async function offerRule(txId, onDone) {
  if (localStorage.fp_no_rule_prompt === '1') return;
  let p; try { p = await get('/rules/preview?transaction_id=' + txId); } catch { return; }
  if (!p.offer) return;
  const cat = p.category_id ? catById(p.category_id) : null, others = Math.max(0, p.matches - 1);
  const opts = [['', 'Solo para las transacciones nuevas']];
  if (p.uncategorized > 0) opts.push(['uncategorized', `También a las <b>${p.uncategorized}</b> que no tienen categoría`]);
  if (p.different > 0 && cat) opts.push(['all', `Y recategorizar las <b>${p.different}</b> que tienen otra categoría`]);
  const def = p.uncategorized > 0 ? 'uncategorized' : '';
  const m = modal({ title: 'Recordar esta corrección', body: `
    <p style="margin-bottom:12px">Cuando el beneficiario contenga <b>“${esc(p.pattern)}”</b>${p.rename_to ? `, renombrarlo a <b>“${esc(p.rename_to)}”</b>` : ''}${cat ? `, asignar la categoría <b>${esc(cat.name)}</b>` : ''}.</p>
    <div class="sub" style="margin-bottom:8px">${others ? `Hay ${others} transacciones más con ese beneficiario.` : 'Es la única transacción con ese beneficiario por ahora.'}</div>
    ${opts.map(([v, l]) => `<label class="field" style="display:flex;flex-direction:row;gap:10px;align-items:center;font-weight:500"><input type="radio" name="ap" value="${v}" ${v === def ? 'checked' : ''}><span>${l}</span></label>`).join('')}
    <label class="field" style="display:flex;flex-direction:row;gap:10px;align-items:center;font-weight:500;margin-top:10px"><input type="checkbox" id="nomore"><span class="muted">No volver a preguntar</span></label>`,
    foot: '<button class="btn" id="no">Ahora no</button><button class="btn primary" id="yes">Crear regla</button>' });
  const done = () => { if (m.$('#nomore').checked) localStorage.fp_no_rule_prompt = '1'; m.close(); };
  m.$('#no').onclick = done;
  m.$('#yes').onclick = async () => {
    const ap = m.el.querySelector('input[name=ap]:checked')?.value || '';
    try { const r = await post('/rules/from-tx', { transaction_id: txId, apply: ap }); done(); toast(`Regla ${r.updated_rule ? 'actualizada' : 'creada'}${r.applied ? ` · ${r.applied} transacciones actualizadas` : ''}${r.shadowed_by ? ` · ojo: la regla anterior “${r.shadowed_by}” puede tener prioridad` : ''}`); onDone?.(); } catch (e) { toast(e.message, 'error'); }
  };
}
