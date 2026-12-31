import { openQuick } from './quick.js';
import { loginWithPasskey, passkeysSupported } from './passkeys.js';
import { renderForgot, renderReset } from './auth-reset.js';
import { modal, state, get, post, $, $$, esc, icon, refreshState, applyTheme, toast, loading, api } from './core.js';
import { openTxForm } from './views/txform.js';
import { initFx } from './fx.js';
import { initOffline } from './offline.js';
import { initExcelButtons } from './xl-ui.js';
import { initPalette } from './palette.js';
import { startTour } from './tour.js';
import { loadAlerts, announce, openAlerts, openAlertPrefs } from './alerts-ui.js';

const NAV = [
  ['dashboard', 'Dashboard', 'layout-dashboard'], ['transactions', 'Transacciones', 'arrow-left-right'], ['accounts', 'Cuentas', 'landmark'], ['networth', 'Patrimonio', 'trending-up'],
  ['budget', 'Plan de gastos', 'piggy-bank'], ['goals', 'Metas', 'target'], ['bills', 'Facturas e ingresos', 'calendar-clock'], ['planning', 'Planificación', 'calculator'],
  ['investments', 'Inversiones', 'candlestick-chart'], ['watchlist', 'Lista de seguimiento', 'eye'], ['spending', 'Gastos', 'circle-dollar-sign'], ['splits', 'Gastos compartidos', 'users'], ['health', 'Salud financiera', 'heart-pulse'], ['ai', 'Asistente IA', 'sparkles'], ['analysis', 'Análisis', 'activity'], ['reports', 'Informes', 'bar-chart-3'], ['settings', 'Ajustes', 'settings'],
];
const GROUPS = { dashboard: 'General', budget: 'Planificar', investments: 'Invertir', spending: 'Analizar' };
const views = {};
for (const [k] of NAV) views[k] = () => import(`./views/${k}.js`);

async function boot() {
  const me = await get('/auth/me'); state.csrf = me.csrf; state.user = me.user; state.household = me.household;
  const jm = /^#\/join\/([\w-]+)/.exec(location.hash);
  if (!me.user && jm) { try { const info = await get('/household/invite/' + jm[1]); if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); return renderAuth(true, { token: jm[1], ...info }); } catch (e) { return renderAuth(false, { error: e.message }); } }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const rm = /^#\/reset\/([a-f0-9]{64})$/.exec(location.hash); if (!me.user && rm) return renderReset(rm[1], () => renderAuth(me.registration));
  if (!me.user) return renderAuth(me.registration);
  state.settings = me.user.settings || {}; document.body.dataset.role = me.household?.role || 'admin';
  if (state.settings.theme) { localStorage.setItem('fp_theme', state.settings.theme); applyTheme(state.settings.theme); }
  await refreshState(); renderShell(); route();
  if (me.household && me.household.role !== 'admin') { const b = document.createElement('div'); b.className = 'role-bar'; b.innerHTML = `${icon('eye', 'sm')} Hogar de ${esc(me.household.owner_name)} · ${me.household.role === 'viewer' ? 'acceso de solo lectura' : 'acceso de editor'}`; document.body.prepend(b); }
  if (sessionStorage.fp_nd) { sessionStorage.removeItem('fp_nd'); toast('Inicio de sesión desde un dispositivo nuevo. Revísalo en Ajustes → General → Sesiones.', 'error'); }
}

function ask2fa() {
  $('#root').innerHTML = `<div class="auth"><div class="auth-hero"><div class="brand" style="padding:0;color:#fff"><span class="brand-mark" style="background:#fff;color:#4338ca">${icon('trending-up')}</span>FinPlanner</div><div><h2>Verificación en dos pasos</h2></div><span></span></div>
    <div class="auth-form"><form class="auth-card" id="f2"><h1>Verifica tu identidad</h1><p class="sub">Ingresa el código de 6 dígitos de tu app autenticadora, o un código de recuperación.</p>
    <label class="field"><span>Código</span><input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" autofocus required></label><div id="autherr" class="alert danger" style="display:none"></div>
    <button class="btn primary" style="width:100%;padding:10px" type="submit">Verificar</button><p class="sub" style="margin-top:18px;text-align:center"><a href="#" id="back2">Volver</a></p></form></div></div>`;
  $('#back2').onclick = (e) => { e.preventDefault(); location.reload(); };
  $('#f2').addEventListener('submit', async (e) => { e.preventDefault(); try { const r = await post('/auth/2fa', { code: new FormData(e.target).get('code') }); state.csrf = r.csrf; location.hash = '#/dashboard'; location.reload(); } catch (err) { const b = $('#autherr'); b.textContent = err.message; b.style.display = 'flex'; } });
}
function renderAuth(canRegister, invite) {
  let mode = canRegister ? 'register' : 'login'; const ROLE = { viewer: 'solo ver', editor: 'ver y editar' };
  const draw = () => {
    $('#root').innerHTML = `<div class="auth"><div class="auth-hero"><div class="brand" style="padding:0;color:#fff"><span class="brand-mark" style="background:#fff;color:#4338ca">${icon('trending-up')}</span>FinPlanner</div>
      <div><h2>Todo tu dinero, claro y bajo control.</h2><ul><li>${icon('check')} Cuentas, presupuesto y metas en un solo lugar</li><li>${icon('check')} Importa tu historial de Quicken (QIF, QFX, CSV)</li><li>${icon('check')} Conexión bancaria con SimpleFIN</li><li>${icon('check')} Funciona como app en tu móvil y escritorio</li></ul></div><span style="opacity:.7;font-size:12px">© FinPlanner</span></div>
      <div class="auth-form"><form class="auth-card" id="authf"><h1>${mode === 'login' ? 'Iniciar sesión' : invite?.token ? 'Unirte al hogar' : 'Crear cuenta'}</h1>${invite?.error ? `<div class="alert danger" style="margin-bottom:10px">${esc(invite.error)}</div>` : ''}<p class="sub">${mode === 'login' ? 'Bienvenido de nuevo.' : invite?.token ? `${esc(invite.owner_name)} te invitó a ${ROLE[invite.role]} sus finanzas${invite.label ? ' (' + esc(invite.label) + ')' : ''}. Crea tu acceso personal.` : 'Crea tu cuenta personal. Solo se puede hacer una vez.'}</p>
      ${mode === 'register' ? '<label class="field"><span>Nombre</span><input class="input" name="name" autocomplete="name" required></label>' : ''}
      <label class="field"><span>Correo electrónico</span><input class="input" type="email" name="email" autocomplete="email" required></label>
      <label class="field"><span>Contraseña</span><input class="input" type="password" name="password" minlength="8" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required>${mode === 'register' ? '<div class="hint">Mínimo 8 caracteres.</div>' : ''}</label>
      <div id="autherr" class="alert danger" style="display:none"></div>
      <button class="btn primary" style="width:100%;padding:10px" type="submit">${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
      ${mode === 'login' ? '<p class="sub" style="margin:12px 0 0;text-align:center"><a href="#" id="fgt">¿Olvidaste tu contraseña?</a></p>' : ''}
      ${mode === 'login' && passkeysSupported() ? `<button class="btn" style="width:100%;padding:10px;margin-top:10px" type="button" id="pkl">${icon('shield-check', 'sm')} Entrar con passkey</button>` : ''}
      ${canRegister && !invite?.token ? `<p class="sub" style="margin-top:18px;text-align:center">${mode === 'login' ? '<a href="#" id="sw">Crear la cuenta</a>' : '<a href="#" id="sw">Ya tengo cuenta</a>'}</p>` : ''}</form></div></div>`;
    $('#fgt')?.addEventListener('click', (e) => { e.preventDefault(); renderForgot(() => renderAuth(canRegister, invite)); });
    $('#sw')?.addEventListener('click', (e) => { e.preventDefault(); mode = mode === 'login' ? 'register' : 'login'; draw(); });
    $('#pkl')?.addEventListener('click', async () => { try { const r = await loginWithPasskey(); state.csrf = r.csrf; if (r.new_device) sessionStorage.fp_nd = 1; location.hash = '#/dashboard'; location.reload(); } catch (err) { const b = $('#autherr'); b.textContent = err.name === 'NotAllowedError' ? 'Cancelado' : err.name === 'SecurityError' ? 'Las passkeys requieren abrir la app con un dominio, no una IP' : err.message; b.style.display = 'flex'; } });
    $('#authf').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); if (invite?.token && mode === 'register') f.invite = invite.token;
      try { const r = await post('/auth/' + mode, f); state.csrf = r.csrf; if (r.new_device) sessionStorage.fp_nd = 1; if (r.need_2fa) return ask2fa(); location.hash = '#/dashboard'; location.reload(); }
      catch (err) { const b = $('#autherr'); b.textContent = err.message; b.style.display = 'flex'; }
    });
  };
  draw();
}

function renderShell() {
  let nav = '';
  for (const [k, label, ic] of NAV) { if (GROUPS[k]) nav += `<div class="nav-label">${GROUPS[k]}</div>`; nav += `<a href="#/${k}" data-nav="${k}" title="${label}">${icon(ic)}<span>${label}</span></a>`; }
  $('#root').innerHTML = `<div class="app ${localStorage.getItem('fp_rail') === '1' ? 'collapsed' : ''}"><aside class="sidebar" id="sidebar"><div class="brand"><span class="brand-mark">${icon('trending-up')}</span><span class="brand-text">FinPlanner</span></div><nav class="nav">${nav}</nav>
    <div class="sidebar-foot"><button class="btn ghost sm" id="rail" title="Contraer menú" aria-label="Contraer menú">${icon('chevron-left', 'sm')}<span class="rail-text">Contraer</span></button></div></aside>
    <div class="main"><header class="topbar"><button class="btn ghost icon-only menu-btn" id="menu" aria-label="Menú">${icon('menu')}</button>
      <div class="search">${icon('search', 'sm')}<input class="input" id="gsearch" placeholder="Buscar…  (Ctrl K)" aria-label="Buscar"></div><div class="spacer"></div>
      <button class="btn ghost icon-only bell" id="bell" title="Notificaciones" aria-label="Notificaciones">${icon('bell')}</button><button class="btn primary icon-only" id="addmenu" title="Crear" aria-label="Crear">${icon('plus')}</button><button class="avatar avatar-btn" id="avatar" title="Mi cuenta" aria-label="Mi cuenta">${esc((state.user.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</button>
      <span hidden><button id="refresh" aria-label="Actualizar"></button><button id="quick"></button><button id="theme"></button><button id="addtx"></button></span></header>
      <main class="content" id="view"></main></div><a class="fab-ai" href="#/ai" title="Preguntar a la IA" aria-label="Preguntar a la IA">${icon('sparkles')}</a></div>`;
  const logout = async () => { await post('/auth/logout'); navigator.serviceWorker?.controller?.postMessage('clear-api'); location.hash = ''; location.reload(); };
  const setRail = (c) => { $('.app').classList.toggle('collapsed', c); localStorage.setItem('fp_rail', c ? '1' : '0'); $('#rail').innerHTML = `${icon(c ? 'chevron-right' : 'chevron-left', 'sm')}<span class="rail-text">Contraer</span>`; $('#rail').title = c ? 'Expandir menú' : 'Contraer menú'; };
  $('#rail').onclick = () => setRail(!$('.app').classList.contains('collapsed')); setRail($('.app').classList.contains('collapsed'));
  const help = () => modal({ title: 'Ayuda', body: `<div class="help">
    <h3>Primeros pasos</h3><ol><li><b>Importa tu historial</b>: Ajustes → Importar (QIF, QFX/OFX o CSV de Quicken).</li><li><b>Conecta tu banco</b> con SimpleFIN Bridge: Ajustes → Conexiones bancarias.</li><li><b>Define tu plan de gastos</b> y tus metas.</li><li>Opcional: activa la <b>IA</b> con tu propia clave en Ajustes → Inteligencia artificial.</li></ol>
    <h3>Atajos de teclado</h3><div class="keys"><span><kbd>/</kbd> Buscar transacciones</span><span><kbd>n</kbd> Nueva transacción</span><span><kbd>q</kbd> Entrada rápida</span><span><kbd>g</kbd> luego <kbd>d</kbd> Dashboard</span><span><kbd>g</kbd> luego <kbd>t</kbd> Transacciones</span><span><kbd>g</kbd> luego <kbd>p</kbd> Plan de gastos</span><span><kbd>g</kbd> luego <kbd>a</kbd> Asistente IA</span><span><kbd>[</kbd> Contraer/expandir menú</span><span><kbd>?</kbd> Esta ayuda</span></div>
    <h3>Conceptos</h3><ul><li><b>Revisada</b>: marca las transacciones que ya verificaste.</li><li><b>Excluir</b>: la transacción no cuenta en informes ni en el plan.</li><li><b>Salud financiera</b>: combina Control, Crecimiento y Resiliencia.</li></ul></div>`, foot: '<button class="btn primary" data-close>Entendido</button>' });
  
  const goKeys = { d: 'dashboard', t: 'transactions', p: 'budget', a: 'ai', n: 'networth', s: 'spending', i: 'investments' }; let gWait = 0;
  document.onkeydown = (e) => { if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.querySelector('.modal-backdrop, .modal')) return;
    if (gWait && goKeys[e.key]) { location.hash = '#/' + goKeys[e.key]; gWait = 0; return; } gWait = 0;
    if (e.key === '/') { e.preventDefault(); $('#gsearch').focus(); } else if (e.key === 'n') openTxForm({ onSaved: () => route() }); else if (e.key === 'q') { e.preventDefault(); openQuick(() => route()); } else if (e.key === 'g') { gWait = 1; setTimeout(() => (gWait = 0), 1200); } else if (e.key === '[') $('#rail').click(); else if (e.key === '?') help(); };
  $('#avatar').onclick = (e) => { document.querySelector('.fp-menu')?.remove(); const m = document.createElement('div'); m.className = 'fp-menu card'; const r = e.currentTarget.getBoundingClientRect(); m.style.top = r.bottom + 8 + 'px'; m.style.right = innerWidth - r.right + 'px';
    m.innerHTML = `<div class="who"><div class="avatar" style="width:40px;height:40px">${e.currentTarget.textContent}</div><div style="min-width:0"><b class="ellipsis" style="display:block">${esc(state.user.name)}</b><span class="muted ellipsis" style="display:block;font-size:12.5px">${esc(state.user.email)}</span></div></div><a href="#/settings/general">${icon('settings', 'sm')} Ajustes</a><button id="mtheme">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon', 'sm')} ${document.documentElement.dataset.theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</button><button id="mrefresh">${icon('refresh-cw', 'sm')} Actualizar cuentas conectadas</button><hr><a href="#/settings/ai">${icon('sparkles', 'sm')} Inteligencia artificial</a><a href="#/settings/data">${icon('shield-check', 'sm')} Datos y respaldo</a><button id="mtour">${icon('compass', 'sm')} Recorrido guiado</button><button id="mhelp">${icon('help-circle', 'sm')} Ayuda y atajos</button><button id="mlogout" class="danger-t">${icon('log-out', 'sm')} Cerrar sesión</button>`;
    document.body.append(m); const off = (ev) => { if (!m.contains(ev.target) && ev.target !== e.currentTarget) { m.remove(); document.removeEventListener('mousedown', off); } }; setTimeout(() => document.addEventListener('mousedown', off), 0);
    m.addEventListener('click', (ev) => { const t = ev.target.closest('a,button'); if (!t) return; m.remove(); if (t.id === 'mlogout') logout(); if (t.id === 'mhelp') help(); if (t.id === 'mtour') startTour(); if (t.id === 'mtheme') $('#theme').click(); if (t.id === 'mrefresh') $('#refresh').click(); }); };
  $('#addmenu').onclick = (e) => { document.querySelector('.fp-menu')?.remove(); const m = document.createElement('div'); m.className = 'fp-menu card'; m.style.width = '240px'; const r = e.currentTarget.getBoundingClientRect(); m.style.top = r.bottom + 8 + 'px'; m.style.right = innerWidth - r.right + 'px';
    m.innerHTML = `<button data-a="tx">${icon('plus', 'sm')} Nueva transacción <kbd class="kb">N</kbd></button><button data-a="quick">${icon('zap', 'sm')} Entrada rápida <kbd class="kb">Q</kbd></button><a href="#/settings/import">${icon('upload', 'sm')} Importar archivo</a><a href="#/ai">${icon('sparkles', 'sm')} Preguntar a la IA</a>`;
    document.body.append(m); const off = (ev) => { if (!m.contains(ev.target) && ev.target !== e.currentTarget) { m.remove(); document.removeEventListener('mousedown', off); } }; setTimeout(() => document.addEventListener('mousedown', off), 0);
    m.addEventListener('click', (ev) => { const t = ev.target.closest('a,button'); if (!t) return; m.remove(); if (t.dataset.a === 'tx') $('#addtx').click(); if (t.dataset.a === 'quick') $('#quick').click(); }); };
  $('#menu').onclick = () => $('#sidebar').classList.toggle('open');
  $('#sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) $('#sidebar').classList.remove('open'); });
  $('#addtx').onclick = () => openTxForm({ onSaved: () => route() });
  $('#quick').onclick = () => openQuick(() => route());
  const ago = (iso) => { if (!iso) return 'nunca'; const s = (Date.now() - new Date(iso.replace(' ', 'T') + (iso.includes('Z') || iso.includes('+') ? '' : 'Z')).getTime()) / 1000; return s < 90 ? 'hace un momento' : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} d`; };
  const doSync = async (auto) => {
    const b = $('#refresh'); if (!b || b.disabled) return; if (!navigator.onLine) { if (!auto) toast('Sin conexión: no se pueden actualizar las cuentas ahora', 'error'); return; } b.disabled = true; b.classList.add('spinning'); $('#avatar')?.classList.add('syncing'); if (auto) localStorage.fp_auto_sync = String(Date.now());
    try {
      const r = await post('/sync/all', { auto: auto ? 1 : 0 });
      if (r.errors.length && !auto) toast(r.errors[0], 'error'); else if (!auto) toast(r.connections ? (r.transactions_new ? `Actualizado: +${r.transactions_new} transacciones nuevas` : 'Todo al día, sin movimientos nuevos') : 'Vista actualizada. Conecta tu banco en Ajustes → Conexiones bancarias para traer movimientos automáticamente.');
      if (r.transactions_new || r.accounts_new || r.quotes_updated || !auto) { await refreshState(); route(); }
      b.title = `Actualizar cuentas conectadas · última: ${ago(r.last_sync)}`;
    } catch (e) { if (!auto) toast(e.message, 'error'); }
    b.disabled = false; b.classList.remove('spinning'); $('#avatar')?.classList.remove('syncing');
  };
  const autoSync = () => { if (state.household && state.household.role !== 'admin') return; if (Date.now() - Number(localStorage.fp_auto_sync || 0) < 900000) return; doSync(true); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(); });
  $('#refresh').onclick = () => doSync(false);
  if (!state.household || state.household.role === 'admin') { const td = new Date().toISOString().slice(0, 10); if (localStorage.fp_rs_run !== td) { localStorage.fp_rs_run = td; post('/report-schedules/run-due').catch(() => {}); } }
  if (!state.household || state.household.role === 'admin') get('/sync/status').then((s) => { $('#refresh').title = `Actualizar cuentas conectadas · última: ${ago(s.last_sync)}`; autoSync(); }).catch(() => {});
  $('#gsearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') location.hash = '#/transactions?q=' + encodeURIComponent(e.target.value); });
  const setIcon = () => { $('#theme').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); }; setIcon();
  $('#theme').onclick = async () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('fp_theme', next); applyTheme(next); setIcon(); state.settings.theme = next; api('PUT', '/settings', { theme: next }).catch(() => {});
  };
  if (!state.settings.tour_done && !localStorage.fp_tour_done) setTimeout(() => { if (!document.querySelector('.modal-backdrop, .modal')) startTour(); }, 1200);
  initOffline(); initExcelButtons();
  loadAlerts().then((a) => setTimeout(() => announce(a), 1200)).catch(() => {});
  $('#bell').onclick = openAlerts;
  initPalette({ tour: () => startTour(), newTx: () => openTxForm({ onSaved: () => route() }), quick: () => openQuick(() => route()), refresh: () => $('#refresh')?.click(), theme: () => $('#theme').click(), alerts: openAlerts, alertPrefs: openAlertPrefs, sidebar: () => $('#rail')?.click() });
  window.addEventListener('hashchange', route);
  window.addEventListener('keydown', (e) => { if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); $('#gsearch').focus(); } });
}

let seq = 0;
async function route() {
  if (!$('#view')) return;
  const [path, query] = (location.hash.slice(2) || 'dashboard').split('?'); const key = path.split('/')[0];
  const loader = views[key] || views.dashboard; const my = ++seq;
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
  const el = $('#view'); el.innerHTML = loading();
  try {
    const mod = await loader(); await refreshState();
    if (my !== seq) return;
    el.innerHTML = ''; await mod.render(el, { sub: path.split('/').slice(1), query: Object.fromEntries(new URLSearchParams(query || '')) });
    window.scrollTo(0, 0);
  } catch (e) { console.error(e); el.innerHTML = `<div class="empty">${icon('alert-triangle')}<h3>No se pudo cargar</h3><p>${esc(e.message)}</p></div>`; }
}
window.fpReload = route; initFx();
boot().catch((e) => { $('#root').innerHTML = `<div class="empty"><h3>Error de conexión</h3><p>${esc(e.message)}</p></div>`; });
