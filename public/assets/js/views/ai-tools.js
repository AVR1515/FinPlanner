import { get, post, modal, esc, money, toCents, toDollars, catOptions, accountOptions, today, toast, icon, refreshState } from '../core.js';

const toB64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
/** Reduce la foto (lado mayor 1600 px, JPEG) para que pese poco y se lea bien. */
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

/** Foto de un recibo → la IA propone la transacción → tú la revisas y la guardas con el recibo adjunto. */
export function openReceipt(onSaved) {
  const m = modal({ title: 'Leer recibo con IA', body: `<p class="sub" style="margin-bottom:10px">Toma o sube una foto del recibo. La imagen se envía a tu proveedor de IA solo para leerla; tú revisas todo antes de guardar.</p><input type="file" id="rf" accept="image/jpeg,image/png,image/webp" capture="environment" class="input"><div id="rp" style="margin-top:14px"></div>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="rs" disabled>Guardar transacción</button>' });
  let blob = null;
  m.$('#rf').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; const box = m.$('#rp'); box.innerHTML = '<div class="loading"><div class="spinner"></div><div class="sub" style="margin-top:8px">Leyendo el recibo…</div></div>'; m.$('#rs').disabled = true;
    try {
      blob = await shrink(f); const r = await post('/ai/receipt', { mime: 'image/jpeg', image: await toB64(blob) }), conf = Math.round((r.confidence || 0) * 100);
      box.innerHTML = `<div style="display:grid;grid-template-columns:150px minmax(0,1fr);gap:16px"><img src="${URL.createObjectURL(blob)}" alt="Recibo" style="width:150px;border-radius:8px;border:1px solid var(--border);object-fit:cover;max-height:260px"><div>${r.summary ? `<div class="sub" style="margin-bottom:8px">${esc(r.summary)} ${conf ? `<span class="chip ${conf >= 75 ? 'pos' : 'warn'}">Confianza ${conf} %</span>` : ''}</div>` : ''}
        <div class="row c2"><label class="field"><span>Comercio</span><input class="input sm" id="rpay" value="${esc(r.payee || '')}"></label><label class="field"><span>Total</span><input class="input sm num" id="ramt" value="${r.amount ? toDollars(r.amount) : ''}" inputmode="decimal"></label></div>
        <div class="row c2"><label class="field"><span>Fecha</span><input class="input sm" type="date" id="rdate" value="${r.date || today()}"></label><label class="field"><span>Cuenta</span><select class="input sm" id="racc">${accountOptions('')}</select></label></div>
        <label class="field"><span>Categoría</span><select class="input sm" id="rcat">${catOptions(r.category_id || '')}</select></label><label class="field"><span>Nota</span><input class="input sm" id="rmemo" value="${esc(r.summary || '')}"></label>${r.date ? '' : '<div class="hint">No se pudo leer la fecha; se usó la de hoy.</div>'}</div></div>`;
      m.$('#rs').disabled = false;
    } catch (er) { box.innerHTML = `<div class="alert danger">${esc(er.message)}</div>`; }
  };
  m.$('#rs').onclick = async () => {
    const amt = Math.abs(toCents(m.$('#ramt').value)); if (!amt || !m.$('#racc').value) return toast('Indica el total y la cuenta', 'error');
    try { const t = await post('/transactions', { account_id: +m.$('#racc').value, date: m.$('#rdate').value, amount: -amt, payee: m.$('#rpay').value, category_id: m.$('#rcat').value || null, memo: m.$('#rmemo').value, status: 'cleared' });
      await post('/transactions/' + t.id + '/files', { name: 'recibo.jpg', mime: 'image/jpeg', data: await toB64(blob) }); m.close(); toast('Transacción guardada con su recibo'); await refreshState(); onSaved?.(); } catch (e) { toast(e.message, 'error'); }
  };
}

/** La IA sugiere categoría (con motivo) para las transacciones sin categoría; tú eliges cuáles aplicar. */
export function openAiCategorize(onDone) {
  const m = modal({ title: 'Categorizar con IA', wide: true, body: '<div id="cb"><div class="loading"><div class="spinner"></div><div class="sub" style="margin-top:8px">Analizando transacciones sin categoría…</div></div></div>', foot: '<button class="btn" data-close>Cerrar</button><button class="btn primary" id="ca" disabled>Aplicar seleccionadas</button>' });
  (async () => {
    const box = m.$('#cb');
    try {
      const r = await post('/ai/categorize'); if (!r.items.length) { box.innerHTML = '<div class="sub" style="padding:14px">No hay sugerencias: no quedan transacciones sin categoría, o la IA no estuvo segura.</div>'; return; }
      box.innerHTML = `<p class="sub" style="margin-bottom:10px">${r.items.length} sugerencias de ${r.total} transacciones sin categoría. Desmarca las que no quieras; nada cambia hasta que apliques.</p>${r.items.map((i) => `<label class="list-item" style="cursor:pointer;gap:10px"><input type="checkbox" ${i.confidence >= 0.6 ? 'checked' : ''} data-id="${i.id}" data-c="${i.category_id}"><div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(i.payee || '—')} <span class="sub">${money(i.amount)} · ${i.date}</span></b><div class="cell-sub">${esc(i.reason || '')}</div></div><span class="chip">${esc(i.category)}</span><span class="chip ${i.confidence >= 0.75 ? 'pos' : 'warn'}">${Math.round(i.confidence * 100)}%</span></label>`).join('')}`;
      m.$('#ca').disabled = false;
      m.$('#ca').onclick = async () => { const items = [...box.querySelectorAll('input:checked')].map((x) => ({ id: +x.dataset.id, category_id: +x.dataset.c })); if (!items.length) return; const a = await post('/ai/categorize/apply', { items }); toast(`${a.applied} transacciones categorizadas`); m.close(); onDone?.(); };
    } catch (e) { box.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  })();
}
