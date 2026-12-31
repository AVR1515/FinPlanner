import { get, post, put, del, modal, esc, icon, toast, refreshState, confirmBox } from '../core.js';
import { openLinkModal } from './connections-ui.js';

/** Tarjeta de Plaid: claves (propias) + botón para conectar un banco con Hosted Link. */
export async function plaidCard(host, onChange) {
  const st = await get('/plaid/settings'); const ready = st.has_secret && st.client_id;
  host.innerHTML = `<div class="card pad"><div class="actions" style="justify-content:space-between;align-items:flex-start"><div><h2>Plaid ${ready ? `<span class="chip pos">Claves guardadas · ${st.env === 'production' ? 'Producción' : 'Sandbox'}</span>` : '<span class="chip">Sin configurar</span>'}</h2>
    <p class="sub" style="margin:4px 0 14px;max-width:640px">Miles de bancos y tarjetas de EE. UU. con conexión directa. Usas <b>tus propias claves</b> de Plaid (gratis para empezar en <a href="https://dashboard.plaid.com" target="_blank" rel="noopener">dashboard.plaid.com</a>): FinPlanner no pasa por ningún intermediario y el <i>secret</i> se guarda cifrado. Tu banco se conecta en una página segura de Plaid; aquí nunca se ven tus credenciales bancarias.</p></div>
    ${ready ? `<button class="btn primary" id="pl-go">${icon('link', 'sm')} Conectar un banco</button>` : ''}</div>
    <details ${ready ? '' : 'open'}><summary style="cursor:pointer;font-weight:600;margin-bottom:10px">${ready ? 'Cambiar claves' : 'Configurar mis claves de Plaid'}</summary>
    <form id="pl-f" class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;align-items:end"><label class="field" style="margin:0"><span>client_id</span><input class="input" name="client_id" value="${esc(st.client_id)}" autocomplete="off" required></label>
    <label class="field" style="margin:0"><span>Secret ${st.has_secret ? '(guardado; deja vacío para conservarlo)' : ''}</span><input class="input" type="password" name="secret" autocomplete="off" ${st.has_secret ? '' : 'required'}></label>
    <label class="field" style="margin:0"><span>Entorno</span><select class="input" name="env"><option value="sandbox" ${st.env !== 'production' ? 'selected' : ''}>Sandbox (pruebas, bancos falsos)</option><option value="production" ${st.env === 'production' ? 'selected' : ''}>Producción (bancos reales)</option></select></label>
    <div class="actions"><button class="btn primary" type="submit">Guardar</button>${ready ? '<button class="btn danger" type="button" id="pl-x">Quitar claves</button>' : ''}</div></form>
    <div class="hint" style="margin-top:8px">En el panel de Plaid activa «Hosted Link» y, para bancos reales, solicita acceso a Producción. Con Sandbox puedes probar con el usuario <code>user_good</code> / <code>pass_good</code>.</div></details></div>`;
  host.querySelector('#pl-f').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const b = e.target.querySelector('button[type=submit]'); b.disabled = true; try { await put('/plaid/settings', f); toast('Claves de Plaid guardadas'); onChange(); } catch (err) { toast(err.message, 'error'); b.disabled = false; } };
  host.querySelector('#pl-x')?.addEventListener('click', async () => { if (await confirmBox('Las conexiones existentes dejarán de poder sincronizar hasta que vuelvas a guardar las claves.', 'Quitar claves')) { await del('/plaid/settings'); onChange(); } });
  host.querySelector('#pl-go')?.addEventListener('click', () => connectPlaid(null, onChange));
}

/** Abre Plaid en otra pestaña y espera a que el usuario termine. connId = reconectar una conexión existente. */
export async function connectPlaid(connId, onChange) {
  let s; try { s = await post(connId ? `/connections/${connId}/plaid/start` : '/connections/plaid/start'); } catch (e) { return toast(e.message, 'error'); }
  let stop = false, win = window.open(s.url, '_blank', 'noopener');
  const m = modal({ title: connId ? 'Reconectar con Plaid' : 'Conectar con Plaid', body: `<div style="text-align:center;padding:10px 0"><div class="spinner" style="margin:0 auto 14px"></div><p><b>Esperando a que termines en Plaid…</b></p><p class="sub">Elige tu banco e inicia sesión en la ventana de Plaid. Cuando termines, vuelve aquí: avanzará solo.</p>
    <div class="actions" style="justify-content:center;margin-top:12px"><a class="btn" href="${esc(s.url)}" target="_blank" rel="noopener">${icon('link', 'sm')} Abrir Plaid otra vez</a><button class="btn primary" id="pl-chk">Ya terminé</button></div></div>` });
  const poll = async (manual) => {
    if (stop || !m.el.isConnected) return;
    try {
      const r = await post(`/connections/${s.id}/plaid/finish`);
      if (r.status === 'done') { stop = true; m.close(); await refreshState(); if (r.preview) { onChange(); openLinkModal(r.preview, onChange); } else { toast(`Reconectado: +${r.sync?.transactions_new ?? 0} movimientos`); onChange(); } return; }
      if (manual) toast('Plaid todavía no confirma que hayas terminado');
    } catch (e) { stop = true; m.close(); toast(e.message, 'error'); return; }
    if (!stop) setTimeout(() => poll(false), 3000);
  };
  m.$('#pl-chk').onclick = () => poll(true); setTimeout(() => poll(false), 4000);
  setTimeout(() => { if (!stop && m.el.isConnected) { stop = true; m.close(); toast('Se agotó el tiempo de espera. Puedes intentarlo otra vez.', 'error'); } }, 15 * 60 * 1000);
}
