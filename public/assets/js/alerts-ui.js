import { get, post, put, modal, esc, icon, toast, state } from './core.js';

const IC = { budget: 'piggy-bank', pace: 'activity', balance: 'landmark', charge: 'credit-card', bill: 'calendar-clock', review: 'tag' };

/** Actualiza la campana con las alertas activas. */
export async function loadAlerts() {
  const a = await get('/alerts'); state.alerts = a; const bell = document.querySelector('#bell'); if (!bell) return a;
  bell.querySelector('.badge')?.remove(); if (a.length) bell.insertAdjacentHTML('beforeend', `<span class="badge">${a.length}</span>`);
  return a;
}
/** Avisa una sola vez por alerta crítica nueva (aviso en pantalla y, si diste permiso, notificación del navegador). */
export function announce(alerts) {
  const seen = new Set(JSON.parse(localStorage.fp_alerts_seen || '[]')); const fresh = alerts.filter((a) => a.level !== 'info' && !seen.has(a.key)); if (!fresh.length) return;
  fresh.forEach((a) => seen.add(a.key)); localStorage.fp_alerts_seen = JSON.stringify([...seen].slice(-200));
  toast(fresh.length === 1 ? fresh[0].text : `${fresh.length} alertas nuevas: ${fresh[0].text}`, fresh.some((a) => a.level === 'danger') ? 'error' : '');
  if ('Notification' in window && Notification.permission === 'granted') fresh.slice(0, 3).forEach((a) => new Notification('FinPlanner', { body: a.text, icon: '/assets/img/icon-192.png', tag: a.key }));
}

export function openAlerts() {
  const body = (list) => list.length ? list.map((a) => `<div class="alert ${a.level}" style="align-items:center;gap:10px">${icon(IC[a.kind] || 'info', 'sm')}<a href="${a.link}" data-go style="flex:1;color:inherit;text-decoration:none">${esc(a.text)}</a><button class="btn ghost icon-only sm" data-x="${esc(a.key)}" title="Descartar" aria-label="Descartar">${icon('x', 'sm')}</button></div>`).join('') : '<div class="sub" style="padding:8px 0">No tienes alertas pendientes. ✓</div>';
  const m = modal({ title: 'Alertas', body: `<div id="al">${body(state.alerts || [])}</div>`, foot: '<button class="btn" id="alp">' + icon('settings', 'sm') + ' Configurar alertas</button><button class="btn" id="alr">Mostrar descartadas</button><button class="btn primary" data-close>Cerrar</button>' });
  const wire = () => {
    m.el.querySelectorAll('[data-go]').forEach((l) => (l.onclick = () => m.close()));
    m.el.querySelectorAll('[data-x]').forEach((b) => (b.onclick = async () => { await post('/alerts/dismiss', { key: b.dataset.x }); const l = await loadAlerts(); m.$('#al').innerHTML = body(l); wire(); }));
  };
  wire(); m.$('#alp').onclick = () => { m.close(); openAlertPrefs(); };
  m.$('#alr').onclick = async () => { await post('/alerts/restore'); const l = await loadAlerts(); m.$('#al').innerHTML = body(l); wire(); toast('Alertas descartadas restauradas'); };
}

export async function openAlertPrefs() {
  const p = await get('/alerts/prefs'), has = (t) => (p.thresholds || []).includes(t);
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const m = modal({ title: 'Configurar alertas', body: `
    <div class="field"><span>Avisarme cuando una categoría llegue a</span><div class="actions">${[50, 75, 80, 90, 100, 120].map((t) => `<label class="chip" style="cursor:pointer"><input type="checkbox" data-th="${t}" ${has(t) ? 'checked' : ''}> ${t}%</label>`).join('')}</div><div class="hint">Cada umbral avisa una vez por categoría y mes.</div></div>
    <label class="field" style="display:flex;flex-direction:row;align-items:flex-start;gap:10px;font-weight:500"><input type="checkbox" id="pc" ${p.pace ? 'checked' : ''}><span>Avisar si, al ritmo actual, voy a superar una categoría</span></label>
    <div class="grid g2"><label class="field"><span>Saldo bajo en cuentas corrientes (USD)</span><input class="input" type="number" min="0" step="10" id="lb" value="${p.low_balance}"></label><label class="field"><span>Cargo grande desde (USD)</span><input class="input" type="number" min="0" step="10" id="bc" value="${p.big_charge}"></label></div>
    <label class="field"><span>Facturas que vencen en los próximos (días, 0 = desactivar)</span><input class="input" type="number" min="0" max="30" id="bd" value="${p.bills_days}"></label>
    <label class="field" style="display:flex;flex-direction:row;align-items:flex-start;gap:10px;font-weight:500"><input type="checkbox" id="un" ${p.uncategorized ? 'checked' : ''}><span>Recordarme las transacciones sin categoría</span></label>
    <label class="field" style="display:flex;flex-direction:row;align-items:flex-start;gap:10px;font-weight:500"><input type="checkbox" id="em" ${p.email ? 'checked' : ''}><span>Enviarme por correo las alertas importantes <span class="muted">(requiere programar <code>api/cron/alerts.php</code> y que el servidor pueda enviar correo)</span></span></label>
    ${perm !== 'unsupported' ? `<div class="field"><span>Notificaciones del navegador</span><div class="actions"><span class="chip ${perm === 'granted' ? 'pos' : ''}">${perm === 'granted' ? 'Activadas' : perm === 'denied' ? 'Bloqueadas en el navegador' : 'Desactivadas'}</span>${perm === 'default' ? '<button class="btn sm" id="np">Activar</button>' : ''}</div></div>` : ''}`,
  foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="sv">Guardar</button>' });
  m.$('#np')?.addEventListener('click', async () => { await Notification.requestPermission(); m.close(); openAlertPrefs(); });
  m.$('#sv').onclick = async () => {
    await put('/alerts/prefs', { thresholds: [...m.el.querySelectorAll('[data-th]:checked')].map((c) => +c.dataset.th), pace: m.$('#pc').checked, low_balance: +m.$('#lb').value || 0, big_charge: +m.$('#bc').value || 0, bills_days: +m.$('#bd').value || 0, uncategorized: m.$('#un').checked, email: m.$('#em').checked });
    m.close(); await loadAlerts(); toast('Preferencias de alertas guardadas');
  };
}
