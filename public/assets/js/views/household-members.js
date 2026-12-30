import { get, post, put, del, esc, icon, toast, modal, confirmBox, state } from '../core.js';

const ROLE = { admin: 'Administrador', editor: 'Editor', viewer: 'Solo ver' };
const ROLE_D = { editor: 'Puede ver todo y registrar o editar transacciones, categorías, metas, etc. No toca conexiones bancarias, respaldos ni accesos.', viewer: 'Puede ver todo (incluidas las transacciones) pero no cambiar nada.' };
const link = (t) => `${location.origin}/#/join/${t}`;
const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast('Enlace copiado'); } catch { prompt('Copia el enlace:', t); } };

function inviteModal(done) {
  const m = modal({ title: 'Invitar a alguien con su propio acceso', body: `<p class="sub" style="margin-bottom:12px">La persona crea su usuario y contraseña con un enlace de un solo uso. Verá tus mismos datos del hogar.</p>
    <label class="field"><span>Nombre (para reconocer la invitación)</span><input class="input" id="il" placeholder="Ej.: Esposa" maxlength="120"></label>
    <div class="field"><span>Permiso</span>${['editor', 'viewer'].map((r, i) => `<label style="display:flex;gap:10px;align-items:flex-start;margin-top:8px;font-weight:500"><input type="radio" name="rl" value="${r}" ${i ? 'checked' : ''} style="margin-top:3px"><span><b>${ROLE[r]}</b><br><span class="cell-sub">${ROLE_D[r]}</span></span></label>`).join('')}</div>
    <label class="field"><span>La invitación vence en</span><select class="input" id="ie"><option value="3">3 días</option><option value="7" selected>7 días</option><option value="30">30 días</option></select></label>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ig">Crear invitación</button>' });
  m.$('#ig').onclick = async () => {
    try { const r = await post('/household/invites', { role: m.el.querySelector('[name=rl]:checked').value, label: m.$('#il').value, expires_days: +m.$('#ie').value }); m.close(); await done(); showInvite(r.token); } catch (e) { toast(e.message, 'error'); }
  };
}
function showInvite(tok) {
  const m = modal({ title: 'Invitación lista', body: `<p class="sub" style="margin-bottom:10px">Envía este enlace a la persona (WhatsApp, mensaje…). Solo sirve una vez.</p><input class="input" readonly id="iu" value="${esc(link(tok))}" style="font-family:monospace;font-size:13px">`, foot: '<button class="btn" data-close>Cerrar</button><button class="btn primary" id="ic">Copiar enlace</button>' });
  m.$('#ic').onclick = () => copy(link(tok)); m.$('#iu').onfocus = (e) => e.target.select();
}

export async function renderMembers(box) {
  const d = await get('/household');
  box.innerHTML = `<div class="card"><div class="card-head"><div><h2>${icon('users', 'sm')} Personas con acceso propio</h2><p class="sub" style="margin-top:2px">Cada persona entra con su usuario y contraseña (y su propio 2FA o passkey). Todos ven y trabajan sobre las mismas cuentas del hogar.</p></div><button class="btn primary sm" id="inv">${icon('plus', 'sm')} Invitar</button></div><div class="card-body">
    <div class="list-item"><div class="avatar">${esc(d.owner.name[0] || '?').toUpperCase()}</div><div class="grow"><b>${esc(d.owner.name)}</b> <span class="cell-sub" style="display:inline">(tú)</span><div class="cell-sub">${esc(d.owner.email)}</div></div><span class="chip">${ROLE.admin}</span></div>
    ${d.members.map((m) => `<div class="list-item" style="flex-wrap:wrap;gap:10px"><div class="avatar">${esc(m.name[0] || '?').toUpperCase()}</div><div class="grow" style="min-width:160px"><b>${esc(m.name)}</b><div class="cell-sub">${esc(m.email)}</div></div><select class="input" data-rl="${m.id}" style="width:auto"><option value="editor" ${m.role === 'editor' ? 'selected' : ''}>Editor</option><option value="viewer" ${m.role === 'viewer' ? 'selected' : ''}>Solo ver</option></select><button class="btn sm danger" data-rm="${m.id}">Quitar</button></div>`).join('')}
    ${d.invites.length ? `<div class="label" style="margin:16px 0 4px">Invitaciones pendientes</div>${d.invites.map((i) => `<div class="list-item" style="flex-wrap:wrap;gap:10px"><div class="ico-badge">${icon('link')}</div><div class="grow"><b>${esc(i.label || 'Invitación')}</b> <span class="chip">${ROLE[i.role]}</span><div class="cell-sub">${i.expired ? 'Venció' : 'Vence ' + i.expires_at.slice(0, 10)}</div></div>${i.expired ? '' : `<button class="btn sm" data-ci="${i.token}">Copiar enlace</button>`}<button class="btn sm danger" data-di="${i.id}">Cancelar</button></div>`).join('')}` : ''}</div></div>`;
  const refresh = () => renderMembers(box);
  box.querySelector('#inv').onclick = () => inviteModal(refresh);
  box.querySelectorAll('[data-ci]').forEach((b) => (b.onclick = () => copy(link(b.dataset.ci))));
  box.querySelectorAll('[data-di]').forEach((b) => (b.onclick = async () => { await del('/household/invites/' + b.dataset.di); refresh(); }));
  box.querySelectorAll('[data-rl]').forEach((s) => (s.onchange = async () => { await put('/household/members/' + s.dataset.rl, { role: s.value }); toast('Permiso actualizado'); }));
  box.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => { if (await confirmBox('Se elimina su usuario y pierde el acceso al instante. Los datos del hogar no se tocan.', 'Quitar')) { await del('/household/members/' + b.dataset.rm); toast('Acceso eliminado'); refresh(); } }));
}
