import { get, post, del, esc, icon, fmtDate, toast, confirmBox, refreshState } from '../core.js';
import { registerPasskey, passkeysSupported } from '../passkeys.js';

const field = (id, label, type = 'password') => `<label class="field"><span>${label}</span><input class="input" type="${type}" id="${id}" autocomplete="off"></label>`;

/** Respaldo cifrado con contraseña + estado de los respaldos automáticos. */
export async function backupPanel(host) {
  const s = await get('/backup/status');
  host.innerHTML = `<div class="card pad" style="margin-bottom:18px"><h2>Respaldo cifrado</h2><p class="sub" style="margin:4px 0 14px">Un archivo <b>.fpbak</b> con todos tus datos, cifrado con una contraseña que solo tú conoces (AES-256). Sin la contraseña nadie puede leerlo, ni tú: guárdala bien.</p>
    <div class="row c2">${field('bk-pw', 'Contraseña del respaldo')}${field('bk-pw2', 'Repite la contraseña')}</div><div class="actions"><button class="btn primary" id="bk-dl">${icon('download', 'sm')} Descargar respaldo cifrado</button><input type="file" id="bk-file" accept=".fpbak,application/json" style="display:none"><button class="btn" id="bk-rs">${icon('upload', 'sm')} Restaurar desde un .fpbak</button></div>
    <h3 style="margin:18px 0 6px">Respaldo automático</h3>${s.configured ? `<p class="sub">Activo. Se guarda en la carpeta <code>${esc(s.dir)}</code> del servidor, cifrado, conservando los últimos 14.</p>` : `<p class="sub">Para respaldar automáticamente cada día, agrega en el cron de tu servidor (una línea):</p><pre style="background:var(--surface-2);padding:10px;border-radius:8px;overflow:auto;font-size:12px">FP_BACKUP_PASSWORD='tu-contraseña' php api/cron/backup.php</pre><p class="sub">Opcionales: <code>FP_BACKUP_DIR</code> (carpeta destino, p. ej. un disco montado) y <code>FP_BACKUP_KEEP</code> (cuántos conservar).</p>`}
    ${s.files.length ? `<div style="margin-top:8px">${s.files.map((f) => `<div class="list-item"><span class="grow">${esc(f.name)}</span><span class="sub">${f.at} · ${(f.size / 1024).toFixed(0)} KB</span></div>`).join('')}</div>` : ''}</div>`;
  host.querySelector('#bk-dl').onclick = async () => {
    const a = host.querySelector('#bk-pw').value; if (a !== host.querySelector('#bk-pw2').value) return toast('Las contraseñas no coinciden', 'error');
    try { const r = await post('/backup/encrypted', { password: a }); const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([r.content], { type: 'application/octet-stream' })); l.download = r.filename; l.click(); URL.revokeObjectURL(l.href); toast('Respaldo cifrado descargado'); } catch (e) { toast(e.message, 'error'); }
  };
  host.querySelector('#bk-rs').onclick = () => host.querySelector('#bk-file').click();
  host.querySelector('#bk-file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; const pw = host.querySelector('#bk-pw').value; if (!pw) return toast('Escribe la contraseña del respaldo arriba', 'error');
    try { const d = await post('/backup/decrypt', { content: await f.text(), password: pw }); if (!(await confirmBox(`Se reemplazarán TODOS tus datos por el respaldo (${(d.accounts || []).length} cuentas, ${(d.transactions || []).length} transacciones). ¿Continuar?`, 'Restaurar'))) return; await post('/data/restore', d); toast('Respaldo restaurado'); await refreshState(); location.hash = '#/dashboard'; location.reload(); } catch (er) { toast(er.message, 'error'); }
  };
}

/** Historial de cambios en transacciones con opción de deshacer (30 días). */
export async function changesPanel(host) {
  const draw = async () => {
    const L = await get('/changes'), ic = { create: 'plus', update: 'pencil', delete: 'trash-2' }, nm = { create: 'Creada', update: 'Editada', delete: 'Eliminada' };
    host.innerHTML = `<div class="card pad" style="margin-bottom:18px"><h2>Historial de cambios</h2><p class="sub" style="margin:4px 0 12px">Las ediciones, altas y eliminaciones de transacciones de los últimos 30 días. Puedes deshacer cualquiera.</p>${L.length ? `<div style="max-height:360px;overflow:auto">${L.map((x) => `<div class="list-item" style="gap:10px;${x.undone ? 'opacity:.5' : ''}"><span class="chip">${icon(ic[x.action], 'sm')} ${nm[x.action]}</span><div class="grow" style="min-width:0"><div class="ellipsis">${esc(x.label)}</div><div class="cell-sub">${esc(x.at.replace('T', ' ').slice(0, 16))}${x.by ? ' · por ' + esc(x.by) : ''}</div></div>${x.undone ? '<span class="sub">Deshecho</span>' : `<button class="btn sm" data-u="${x.id}">${icon('rotate-ccw', 'sm')} Deshacer</button>`}</div>`).join('')}</div>` : '<div class="sub">Aún no hay cambios registrados.</div>'}</div>`;
    host.querySelectorAll('[data-u]').forEach((b) => (b.onclick = async () => { try { await post('/changes/' + b.dataset.u + '/undo'); toast('Cambio deshecho'); await refreshState(); draw(); } catch (e) { toast(e.message, 'error'); } }));
  };
  await draw();
}

/** Passkeys: huella, rostro o llave de seguridad como forma de entrar. */
export async function passkeysPanel(host) {
  const draw = async () => {
    const L = await get('/auth/passkeys');
    host.innerHTML = `<div class="card pad" style="max-width:560px;margin-top:18px"><h2>Passkeys</h2><p class="sub" style="margin:4px 0 12px">Entra con tu huella, rostro, PIN del dispositivo o una llave de seguridad, sin escribir contraseña. Es más seguro que una contraseña y no se puede suplantar.</p>${L.map((x) => `<div class="list-item"><span class="grow"><b>${esc(x.name)}</b><div class="cell-sub">Creada ${fmtDate(x.created_at.slice(0, 10))}${x.last_used ? ' · usada ' + fmtDate(x.last_used.slice(0, 10)) : ''}</div></span><button class="btn sm danger" data-d="${x.id}">Quitar</button></div>`).join('') || '<div class="sub" style="margin-bottom:8px">No tienes passkeys.</div>'}
      ${passkeysSupported() ? `<div class="actions" style="margin-top:10px"><input class="input sm" id="pk-n" placeholder="Nombre (p. ej. iPhone, Laptop)" style="max-width:240px"><button class="btn primary" id="pk-add">${icon('shield-check', 'sm')} Añadir passkey</button></div>` : '<div class="sub">Este navegador no admite passkeys.</div>'}</div>`;
    host.querySelector('#pk-add')?.addEventListener('click', async () => { try { await registerPasskey(host.querySelector('#pk-n').value.trim() || 'Passkey'); toast('Passkey añadida'); draw(); } catch (e) { toast(e.name === 'NotAllowedError' ? 'Cancelado' : e.name === 'SecurityError' ? 'Las passkeys requieren abrir la app con un dominio (https://tudominio.com), no con una dirección IP' : e.message, 'error'); } });
    host.querySelectorAll('[data-d]').forEach((b) => (b.onclick = async () => { if (await confirmBox('¿Quitar esta passkey?', 'Quitar')) { await del('/auth/passkeys/' + b.dataset.d); draw(); } }));
  };
  await draw();
}
