import { get, post, money, esc, icon, toast, empty } from '../core.js';

const ign = () => JSON.parse(localStorage.fp_merch_ignore || '[]');
const M = (c) => money(c, { round: true });

/** Settings → Comercios: sugerencias de fusión y fusión manual. */
export async function render(p, onChange) {
  p.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  let sug = (await get('/merchants/suggest')).filter((g) => !ign().includes(g.key)), last = null;
  const draw = async () => {
    p.innerHTML = `<div class="card pad" style="margin-bottom:16px"><h2>Comercios</h2><p class="sub" style="margin-top:4px">Los bancos escriben el mismo lugar de varias formas («STARBUCKS #1234», «Starbucks Store 98»). Únelos bajo un solo nombre para que informes, reglas y suscripciones los cuenten juntos. El nombre original se conserva y puedes deshacerlo.</p>
      ${last ? `<div class="alert info" style="margin-top:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">${icon('check', 'sm')}<span class="grow">Se unieron <b>${last.updated}</b> movimientos en «${esc(last.name)}»${last.rule ? ' y se creó una regla para los próximos.' : '.'}</span><button class="btn sm" id="undo">Deshacer</button></div>` : ''}</div>
    <div class="card" style="margin-bottom:16px"><div class="card-head"><div><h2>Sugerencias</h2><div class="muted" style="font-size:12.5px">${sug.length ? `${sug.length} grupos que parecen el mismo comercio` : 'Nada por unir por ahora'}</div></div></div><div class="card-body" id="sugs">${sug.length ? sug.map((g, i) => `<div class="mg" data-i="${i}"><div class="mg-head"><input class="input mg-name" value="${esc(g.name)}" aria-label="Nombre final"><span class="muted">${g.count} mov. · ${M(g.total)}</span></div>
        ${g.variants.map((v, j) => `<label class="mg-v"><input type="checkbox" data-j="${j}" checked><span class="grow ellipsis">${esc(v.payee)}</span><span class="muted">${v.count}×</span><b class="num">${M(v.total)}</b></label>`).join('')}
        <div class="mg-foot"><label class="mg-rule"><input type="checkbox" class="mg-r" checked> Recordar para futuras importaciones</label><span class="grow"></span><button class="btn ghost sm mg-ig">Ignorar</button><button class="btn primary sm mg-ok">Unir</button></div></div>`).join('') : empty('check', 'Tus comercios están ordenados', 'Cuando lleguen nombres parecidos te los sugeriré aquí.')}</div></div>
    <div class="card"><div class="card-head"><div><h2>Unir a mano</h2><div class="muted" style="font-size:12.5px">Busca comercios, marca los que son el mismo y ponles un nombre</div></div></div><div class="card-body"><input class="input" id="msq" placeholder="Buscar comercio…" style="margin-bottom:10px"><div id="mlist" class="mg"></div>
      <div class="mg-foot" style="margin-top:10px"><input class="input" id="mname" placeholder="Nombre final" style="max-width:260px"><span class="muted" id="mcount">0 elegidos</span><span class="grow"></span><button class="btn primary sm" id="mgo" disabled>Unir elegidos</button></div></div></div>`;
    p.querySelector('#undo')?.addEventListener('click', async () => { const r = await post('/merchants/undo', { items: last.undo, rule_id: last.rule?.id }); toast(`Se restauraron ${r.restored} movimientos`); last = null; sug = (await get('/merchants/suggest')).filter((g) => !ign().includes(g.key)); onChange?.(); draw(); });
    p.querySelectorAll('#sugs .mg').forEach((box) => { const g = sug[+box.dataset.i];
      box.querySelector('.mg-ig').onclick = () => { localStorage.fp_merch_ignore = JSON.stringify([...ign(), g.key]); sug = sug.filter((x) => x !== g); draw(); };
      box.querySelector('.mg-ok').onclick = async (e) => { const picked = [...box.querySelectorAll('[data-j]')].filter((c) => c.checked).map((c) => g.variants[+c.dataset.j].payee), name = box.querySelector('.mg-name').value; if (!picked.length) return toast('Marca al menos un nombre', 'error'); e.target.disabled = true;
        try { const r = await post('/merchants/merge', { name, payees: picked, pattern: box.querySelector('.mg-r').checked ? g.key : '' }); last = { ...r, name }; sug = (await get('/merchants/suggest')).filter((x) => !ign().includes(x.key)); onChange?.(); draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (x) { toast(x.message, 'error'); e.target.disabled = false; } }; });
    const sel = new Set(); const list = async (q) => { const rows = await get('/merchants?q=' + encodeURIComponent(q || '')); p.querySelector('#mlist').innerHTML = rows.length ? rows.map((v) => `<label class="mg-v"><input type="checkbox" data-p="${esc(v.payee)}" ${sel.has(v.payee) ? 'checked' : ''}><span class="grow ellipsis">${esc(v.payee)}</span><span class="muted">${v.c}×</span><b class="num">${M(+v.total)}</b></label>`).join('') : '<div class="muted" style="padding:8px">Sin resultados</div>'; upd(); };
    const upd = () => { p.querySelector('#mcount').textContent = sel.size + ' elegidos'; p.querySelector('#mgo').disabled = sel.size < 1; };
    p.querySelector('#mlist').addEventListener('change', (e) => { const c = e.target.closest('[data-p]'); if (!c) return; c.checked ? sel.add(c.dataset.p) : sel.delete(c.dataset.p); upd(); });
    let tm; p.querySelector('#msq').addEventListener('input', (e) => { clearTimeout(tm); tm = setTimeout(() => list(e.target.value), 250); });
    p.querySelector('#mgo').onclick = async (e) => { const name = p.querySelector('#mname').value.trim(); if (!name) return toast('Escribe el nombre final', 'error'); e.target.disabled = true; try { const r = await post('/merchants/merge', { name, payees: [...sel] }); last = { ...r, name }; sug = (await get('/merchants/suggest')).filter((x) => !ign().includes(x.key)); onChange?.(); draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (x) { toast(x.message, 'error'); e.target.disabled = false; } };
    list('');
  };
  draw();
}
