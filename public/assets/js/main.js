import { modal, state, get, post, $, $$, esc, icon, refreshState, applyTheme, toast, loading, api } from './core.js';
import { openTxForm } from './views/txform.js';

const NAV = [
  ['dashboard', 'Dashboard', 'layout-dashboard'], ['transactions', 'Transacciones', 'arrow-left-right'], ['accounts', 'Cuentas', 'landmark'], ['networth', 'Patrimonio', 'trending-up'],
  ['budget', 'Plan de gastos', 'piggy-bank'], ['goals', 'Metas', 'target'], ['bills', 'Facturas e ingresos', 'calendar-clock'], ['planning', 'Planificación', 'calculator'],
  ['investments', 'Inversiones', 'candlestick-chart'], ['watchlist', 'Lista de seguimiento', 'eye'], ['spending', 'Gastos', 'circle-dollar-sign'], ['health', 'Salud financiera', 'heart-pulse'], ['ai', 'Asistente IA', 'sparkles'], ['reports', 'Informes', 'bar-chart-3'], ['settings', 'Ajustes', 'settings'],
];
const GROUPS = { dashboard: 'General', budget: 'Planificar', investments: 'Invertir', spending: 'Analizar' };
const views = {};
for (const [k] of NAV) views[k] = () => import(`./views/${k}.js`);

async function boot() {
  const me = await get('/auth/me'); state.csrf = me.csrf; state.user = me.user;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (!me.user) return renderAuth(me.registration);
  state.settings = me.user.settings || {};
  if (state.settings.theme) { localStorage.setItem('fp_theme', state.settings.theme); applyTheme(state.settings.theme); }
  await refreshState(); renderShell(); route();
}

function renderAuth(canRegister) {
  let mode = 'login';
  const draw = () => {
    $('#root').innerHTML = `<div class="auth"><div class="auth-hero"><div class="brand" style="padding:0;color:#fff"><span class="brand-mark" style="background:#fff;color:#4338ca">${icon('trending-up')}</span>FinPlanner</div>
      <div><h2>Todo tu dinero, claro y bajo control.</h2><ul><li>${icon('check')} Cuentas, presupuesto y metas en un solo lugar</li><li>${icon('check')} Importa tu historial de Quicken (QIF, QFX, CSV)</li><li>${icon('check')} Conexión bancaria con SimpleFIN</li><li>${icon('check')} Funciona como app en tu móvil y escritorio</li></ul></div><span style="opacity:.7;font-size:12px">© FinPlanner</span></div>
      <div class="auth-form"><form class="auth-card" id="authf"><h1>${mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</h1><p class="sub">${mode === 'login' ? 'Bienvenido de nuevo.' : 'Empieza a planificar tus finanzas.'}</p>
      ${mode === 'register' ? '<label class="field"><span>Nombre</span><input class="input" name="name" autocomplete="name" required></label>' : ''}
      <label class="field"><span>Correo electrónico</span><input class="input" type="email" name="email" autocomplete="email" required></label>
      <label class="field"><span>Contraseña</span><input class="input" type="password" name="password" minlength="8" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required>${mode === 'register' ? '<div class="hint">Mínimo 8 caracteres.</div>' : ''}</label>
      <div id="autherr" class="alert danger" style="display:none"></div>
      <button class="btn primary" style="width:100%;padding:10px" type="submit">${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
      ${canRegister ? `<p class="sub" style="margin-top:18px;text-align:center">${mode === 'login' ? '¿No tienes cuenta? <a href="#" id="sw">Regístrate</a>' : '¿Ya tienes cuenta? <a href="#" id="sw">Inicia sesión</a>'}</p>` : ''}</form></div></div>`;
    $('#sw')?.addEventListener('click', (e) => { e.preventDefault(); mode = mode === 'login' ? 'register' : 'login'; draw(); });
    $('#authf').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
      try { const r = await post('/auth/' + mode, f); state.csrf = r.csrf; location.hash = '#/dashboard'; location.reload(); }
      catch (err) { const b = $('#autherr'); b.textContent = err.message; b.style.display = 'flex'; }
    });
  };
  draw();
}

function renderShell() {
  let nav = '';
  for (const [k, label, ic] of NAV) { if (GROUPS[k]) nav += `<div class="nav-label">${GROUPS[k]}</div>`; nav += `<a href="#/${k}" data-nav="${k}">${icon(ic)}<span>${label}</span></a>`; }
  $('#root').innerHTML = `<div class="app"><aside class="sidebar" id="sidebar"><div class="brand"><span class="brand-mark">${icon('trending-up')}</span>FinPlanner</div><nav class="nav">${nav}</nav>
    <div class="sidebar-foot"><div class="avatar">${esc((state.user.name || '?')[0].toUpperCase())}</div><div class="grow ellipsis" style="flex:1;min-width:0"><div style="font-weight:600" class="ellipsis">${esc(state.user.name)}</div><div class="muted ellipsis" style="font-size:12px">${esc(state.user.email)}</div></div>
    <button class="btn ghost icon-only sm" id="logout" title="Cerrar sesión" aria-label="Cerrar sesión">${icon('log-out')}</button></div></aside>
    <div class="main"><header class="topbar"><button class="btn ghost icon-only menu-btn" id="menu" aria-label="Menú">${icon('menu')}</button>
      <div class="search">${icon('search', 'sm')}<input class="input" id="gsearch" placeholder="Buscar transacciones…" aria-label="Buscar"></div><div class="spacer"></div>
      <a class="btn ask-ai" href="#/ai">${icon('sparkles', 'sm')}<span class="hide-m">Preguntar a la IA</span></a><button class="btn ghost icon-only bell" id="bell" title="Notificaciones" aria-label="Notificaciones">${icon('bell')}</button><button class="btn ghost icon-only" id="theme" title="Cambiar tema" aria-label="Cambiar tema">${icon('moon')}</button>
      <button class="btn primary" id="addtx">${icon('plus', 'sm')}<span class="hide-m">Nueva transacción</span></button></header>
      <main class="content" id="view"></main></div><a class="fab-ai" href="#/ai" title="Preguntar a la IA" aria-label="Preguntar a la IA">${icon('sparkles')}</a></div>`;
  $('#logout').onclick = async () => { await post('/auth/logout'); location.hash = ''; location.reload(); };
  $('#menu').onclick = () => $('#sidebar').classList.toggle('open');
  $('#sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) $('#sidebar').classList.remove('open'); });
  $('#addtx').onclick = () => openTxForm({ onSaved: () => route() });
  $('#gsearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') location.hash = '#/transactions?q=' + encodeURIComponent(e.target.value); });
  const setIcon = () => { $('#theme').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); }; setIcon();
  $('#theme').onclick = async () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('fp_theme', next); applyTheme(next); setIcon(); state.settings.theme = next; api('PUT', '/settings', { theme: next }).catch(() => {});
  };
  get('/alerts').then((a) => { if (a.length) $('#bell').insertAdjacentHTML('beforeend', `<span class="badge">${a.length}</span>`); state.alerts = a; }).catch(() => {});
  $('#bell').onclick = () => modal({ title: 'Notificaciones', body: (state.alerts || []).map((a) => `<div class="alert ${a.level}">${icon(a.level === 'info' ? 'info' : 'alert-triangle', 'sm')}<span>${esc(a.text)}</span></div>`).join('') || '<div class="sub">No tienes notificaciones. ✓</div>' });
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
window.fpReload = route;
boot().catch((e) => { $('#root').innerHTML = `<div class="empty"><h3>Error de conexión</h3><p>${esc(e.message)}</p></div>`; });
