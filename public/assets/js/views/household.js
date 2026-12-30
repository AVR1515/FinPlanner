import { get, post, put, del, esc, icon, toast, modal, confirmBox, loading, state } from '../core.js';

const SECTIONS = [['networth', 'Patrimonio neto y su tendencia', 1], ['groups', 'Cuentas agrupadas por tipo (sin nombres)', 1], ['budget', 'Avance del plan de gastos del mes', 1], ['goals', 'Metas de ahorro', 1], ['cashflow', 'Ingresos y gastos de los últimos 6 meses', 1], ['bills', 'Próximos pagos e ingresos', 1], ['accounts', 'Saldo de cada cuenta por nombre', 0]];
const EXP = [['0', 'No vence'], ['30', '30 días'], ['90', '90 días'], ['365', '1 año']];
const url = (t) => `${location.origin}/s/${t}`;
const ago = (iso) => { if (!iso) return 'Nunca abierto'; const s = (Date.now() - new Date(iso.replace(' ', 'T') + 'Z').getTime()) / 1000; return 'Abierto ' + (s < 90 ? 'hace un momento' : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} d`); };
const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('Enlace copiado'); } catch { prompt('Copia el enlace:', text); } };

function linkForm(l, done) {
  const on = (k, d) => (l ? !!l.sections[k] : !!d);
  const m = modal({ title: l ? 'Editar enlace' : 'Nuevo enlace de solo lectura', body: `
    <label class="field"><span>Nombre del panel</span><input class="input" id="lb" value="${esc(l?.label || 'Finanzas de la familia')}" maxlength="120"></label>
    <div class="field"><span>Qué podrá ver</span>${SECTIONS.map(([k, t, d]) => `<label style="display:flex;gap:10px;align-items:center;font-weight:500;margin-top:6px"><input type="checkbox" data-s="${k}" ${on(k, d) ? 'checked' : ''}> ${t}</label>`).join('')}<div class="hint">Nunca se muestran transacciones individuales ni nombres de comercios.</div></div>
    <div class="grid g2"><label class="field"><span>PIN (4 a 8 dígitos, opcional)</span><input class="input" id="pn" inputmode="numeric" maxlength="8" placeholder="${l?.has_pin ? 'Déjalo vacío para conservar el actual' : 'Sin PIN'}"></label>
    <label class="field"><span>Vence</span><select class="input" id="ex">${EXP.map(([v, t]) => `<option value="${v}">${t}${l && v === '0' ? '' : ''}</option>`).join('')}</select></label></div>
    ${l?.has_pin ? '<label style="display:flex;gap:10px;align-items:center;font-weight:500"><input type="checkbox" id="rp"> Quitar el PIN</label>' : ''}
    ${l ? '<div class="hint">Si cambias «Vence», cuenta desde hoy.</div>' : ''}`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="sv">Guardar</button>' });
  if (l) m.$('#ex').value = '';
  if (l) m.$('#ex').insertAdjacentHTML('afterbegin', `<option value="">${l.expires_at ? 'Sin cambios (vence ' + l.expires_at.slice(0, 10) + ')' : 'Sin cambios (no vence)'}</option>`), (m.$('#ex').value = '');
  m.$('#sv').onclick = async () => {
    const sections = Object.fromEntries([...m.el.querySelectorAll('[data-s]')].map((c) => [c.dataset.s, c.checked ? 1 : 0])); if (!Object.values(sections).some(Boolean)) return toast('Elige al menos una sección', 'error');
    const body = { label: m.$('#lb').value, sections }; const pin = m.$('#pn').value.trim(); if (pin) body.pin = pin; else if (m.$('#rp')?.checked) body.pin = ''; const ex = m.$('#ex').value; if (ex !== '' || !l) body.expires_days = +ex || 0;
    try { const r = l ? await put('/share/' + l.id, body) : await post('/share', body); m.close(); await done(); if (!l) showLink(r); } catch (e) { toast(e.message, 'error'); }
  };
}
function showLink(l) {
  const m = modal({ title: 'Enlace listo', body: `<p class="sub" style="margin-bottom:10px">Envíaselo a quien quieras que vea el panel. Cualquiera que tenga el enlace${l.has_pin ? ' y el PIN' : ''} podrá verlo; puedes revocarlo cuando quieras.</p><input class="input" readonly value="${esc(url(l.token))}" id="lu" style="font-family:monospace;font-size:13px">`, foot: '<button class="btn" data-close>Cerrar</button><a class="btn" id="lo" target="_blank" rel="noopener">Abrir</a><button class="btn primary" id="lc">Copiar enlace</button>' });
  m.$('#lo').href = url(l.token); m.$('#lc').onclick = () => copy(url(l.token)); m.$('#lu').onfocus = (e) => e.target.select();
}

export async function renderShareLinks(box) {
  const list = await get('/share');
  box.innerHTML = `<div class="card"><div class="card-head"><div><h2>${icon('link', 'sm')} Panel por enlace (solo ver)</h2><p class="sub" style="margin-top:2px">Un enlace que abre un resumen de tus finanzas, sin cuenta ni contraseña. Ideal para que tu pareja vea cómo van las cosas.</p></div><button class="btn primary sm" id="nl">${icon('plus', 'sm')} Nuevo enlace</button></div><div class="card-body">${list.length ? list.map((l) => {
    const st = l.revoked ? ['neg', 'Revocado'] : l.expired ? ['neg', 'Vencido'] : ['pos', 'Activo'];
    return `<div class="list-item" style="flex-wrap:wrap;gap:10px"><div class="ico-badge">${icon('link')}</div><div class="grow" style="min-width:200px"><b>${esc(l.label)}</b><div class="cell-sub">${ago(l.last_seen)} · ${l.views} visita${l.views === 1 ? '' : 's'}${l.has_pin ? ' · con PIN' : ''}${l.expires_at ? ' · vence ' + l.expires_at.slice(0, 10) : ''}</div></div><span class="chip ${st[0]}">${st[1]}</span>${!l.revoked && !l.expired ? `<button class="btn sm" data-cp="${l.id}">Copiar</button><a class="btn sm" href="${url(l.token)}" target="_blank" rel="noopener">Ver</a>` : ''}<button class="btn sm" data-ed="${l.id}">Editar</button><button class="btn sm" data-rv="${l.id}">${l.revoked ? 'Reactivar' : 'Revocar'}</button><button class="btn sm danger" data-dl="${l.id}">Eliminar</button></div>`; }).join('') : '<div class="sub">Aún no has creado ningún enlace.</div>'}</div></div>`;
  const refresh = () => renderShareLinks(box), by = (id) => list.find((x) => x.id == id);
  box.querySelector('#nl').onclick = () => linkForm(null, refresh);
  box.querySelectorAll('[data-cp]').forEach((b) => (b.onclick = () => copy(url(by(b.dataset.cp).token))));
  box.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => linkForm(by(b.dataset.ed), refresh)));
  box.querySelectorAll('[data-rv]').forEach((b) => (b.onclick = async () => { const l = by(b.dataset.rv); if (!l.revoked && !(await confirmBox('Quien tenga este enlace dejará de poder verlo de inmediato.', 'Revocar'))) return; await put('/share/' + l.id, { revoked: l.revoked ? 0 : 1 }); toast(l.revoked ? 'Enlace reactivado' : 'Enlace revocado'); refresh(); }));
  box.querySelectorAll('[data-dl]').forEach((b) => (b.onclick = async () => { if (await confirmBox('Se elimina el enlace para siempre.', 'Eliminar')) { await del('/share/' + b.dataset.dl); refresh(); } }));
}

export async function renderHousehold(el) {
  if (state.household && state.household.role !== 'admin') { el.innerHTML = `<div class="page-head"><div><h1>Compartir con la familia</h1></div></div><div class="card pad">Solo el administrador del hogar puede gestionar accesos y enlaces.</div>`; return; }
  el.innerHTML = `<div class="page-head"><div><h1>Compartir con la familia</h1><p>Deja que tu pareja o familia vea —o edite— las finanzas del hogar.</p></div></div><div id="hh-members" style="margin-bottom:18px"></div><div id="hh-links"></div>`;
  const { renderMembers } = await import('./household-members.js').catch(() => ({ renderMembers: null }));
  if (renderMembers) await renderMembers(el.querySelector('#hh-members'));
  await renderShareLinks(el.querySelector('#hh-links'));
}
