// Core utilities: API client, state, formatting, modal, toast
export const state = { user: null, csrf: '', accounts: [], categories: [], settings: {} };

export async function api(method, path, body) {
  const opt = { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrf }, credentials: 'same-origin' };
  if (body !== undefined) opt.body = JSON.stringify(body);
  let res; try { res = await fetch('/api' + path, opt); } catch (e) {
    // Sin red: las transacciones nuevas se guardan en el dispositivo y se envían al volver la conexión.
    if (method === 'POST' && path === '/transactions' && body) { const { enqueue } = await import('./offline.js'); enqueue(body); return { queued: true, id: null }; }
    const off = new Error('Sin conexión a internet: esta acción necesita red'); off.offline = true; throw off;
  }
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth')) { location.hash = '#/login'; location.reload(); }
    throw new Error((data && data.error) || 'Error ' + res.status);
  }
  return data;
}
export const get = (p) => api('GET', p);
export const post = (p, b = {}) => api('POST', p, b);
export const put = (p, b = {}) => api('PUT', p, b);
export const del = (p) => api('DELETE', p);
export const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== '' && v != null) p.set(k, v); const s = p.toString(); return s ? '?' + s : ''; };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function icon(name, cls = '') { return `<svg class="icon ${cls}" aria-hidden="true"><use href="/assets/img/icons.svg#i-${name}"/></svg>`; }

// ---- Formatting ----
export function money(cents, opt = {}) {
  const cur = opt.currency || state.settings.currency || 'USD';
  const v = (cents || 0) / 100;
  const f = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, maximumFractionDigits: opt.round ? 0 : 2, minimumFractionDigits: opt.round ? 0 : 2, notation: opt.compact ? 'compact' : 'standard' });
  let s = f.format(Math.abs(v));
  if (opt.sign) return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  return (v < 0 ? '−' : '') + s;
}
export const moneyCls = (c) => (c > 0 ? 'pos' : c < 0 ? 'neg' : '');
export const toCents = (v) => Math.round(parseFloat(String(v).replace(/[^0-9.\-]/g, '')) * 100) || 0;
export const toDollars = (c) => (c / 100).toFixed(2);
export function fmtDate(d, opt = { month: 'short', day: 'numeric', year: 'numeric' }) { if (!d) return ''; const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString('es-US', opt); }
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const monthLabel = (m, long = false) => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm - 1, 1).toLocaleDateString('es-US', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined }); };
export const addMonths = (m, n) => { const [y, mm] = m.split('-').map(Number); return monthKey(new Date(y, mm - 1 + n, 1)); };
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

export const ACCOUNT_TYPES = {
  checking: ['Cuenta corriente', 'landmark'], savings: ['Ahorros', 'piggy-bank'], credit: ['Tarjeta de crédito', 'credit-card'], cash: ['Efectivo', 'banknote'],
  investment: ['Inversión', 'trending-up'], retirement: ['Jubilación', 'shield-check'], asset: ['Activo (casa, auto…)', 'home'], loan: ['Préstamo', 'file-text'], mortgage: ['Hipoteca', 'building-2'], liability: ['Otro pasivo', 'alert-triangle'],
};
export const typeLabel = (t) => (ACCOUNT_TYPES[t] || [t])[0];
export const typeIcon = (t) => (ACCOUNT_TYPES[t] || [, 'wallet'])[1];

// ---- Categories helpers ----
export const catById = (id) => state.categories.find((c) => c.id == id);
export function catName(id) { const c = catById(id); if (!c) return ''; const p = c.parent_id && catById(c.parent_id); return p ? `${p.name} › ${c.name}` : c.name; }
export function catOptions(selected, { kind, blank = 'Sin categoría' } = {}) {
  const roots = state.categories.filter((c) => !c.parent_id && (!kind || c.kind === kind));
  let h = blank !== null ? `<option value="">${esc(blank)}</option>` : '';
  for (const r of roots) {
    h += `<option value="${r.id}" ${r.id == selected ? 'selected' : ''}>${esc(r.name)}</option>`;
    for (const c of state.categories.filter((x) => x.parent_id == r.id)) h += `<option value="${c.id}" ${c.id == selected ? 'selected' : ''}>&nbsp;&nbsp;&nbsp;${esc(c.name)}</option>`;
  }
  return h;
}
export function accountOptions(selected, { blank, filter } = {}) {
  let h = blank ? `<option value="">${esc(blank)}</option>` : '';
  for (const a of state.accounts.filter((a) => !a.closed && (!filter || filter(a)))) h += `<option value="${a.id}" ${a.id == selected ? 'selected' : ''}>${esc(a.name)}</option>`;
  return h;
}
export async function refreshState() {
  const b = await get('/bootstrap'); state.accounts = b.accounts; state.categories = b.categories; state.networth = b.networth;
}

// ---- UI ----
export function toast(msg, type = '') {
  let c = $('.toasts'); if (!c) { c = document.createElement('div'); c.className = 'toasts'; document.body.append(c); }
  const t = document.createElement('div'); t.className = 'toast ' + type; t.innerHTML = (type === 'error' ? icon('alert-triangle') : icon('check')) + `<span>${esc(msg)}</span>`;
  c.append(t); setTimeout(() => t.remove(), type === 'error' ? 5000 : 2800);
}
export function modal({ title, body, foot = '', wide = false, onMount }) {
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="modal-head"><h2>${esc(title)}</h2><button class="btn ghost icon-only sm" data-close aria-label="Cerrar">${icon('x')}</button></div><div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  ov.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', esc_); document.body.append(ov);
  const first = $('input:not([type=hidden]),select', ov); if (first && !onMount?.noFocus) first.focus();
  const api_ = { el: ov, close, $: (s) => $(s, ov), $$: (s) => $$(s, ov) };
  onMount?.(api_); return api_;
}
export function confirmBox(msg, okLabel = 'Eliminar') {
  return new Promise((res) => {
    const m = modal({ title: 'Confirmar', body: `<p>${esc(msg)}</p>`, foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary danger-solid" data-ok style="background:var(--neg);border-color:var(--neg)">${esc(okLabel)}</button>` });
    m.$('[data-ok]').onclick = () => { m.close(); res(true); };
    m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) res(false); });
  });
}
export const formData = (form) => Object.fromEntries(new FormData(form).entries());
export function empty(ic, title, text, action = '') { return `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${action ? `<div style="margin-top:14px">${action}</div>` : ''}</div>`; }
export function loading() { return '<div class="loading"><div class="spinner"></div></div>'; }
export function download(path) { const a = document.createElement('a'); a.href = '/api' + path; a.download = ''; document.body.append(a); a.click(); a.remove(); }
export function debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// Theme
export function applyTheme(pref) {
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b0f19' : '#f5f6fa');
}

// Tooltips (event delegation, [data-tip])
const tip = document.createElement('div'); tip.className = 'tip'; document.body.append(tip);
document.addEventListener('mousemove', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { tip.style.opacity = 0; return; }
  tip.innerHTML = t.dataset.tip; tip.style.opacity = 1;
  const w = tip.offsetWidth; tip.style.left = Math.min(innerWidth - w - 8, e.clientX + 14) + 'px'; tip.style.top = e.clientY + 16 + 'px';
});

/** Divide una pantalla larga en pestañas: groups = [[etiqueta, [nodos…]], …]. Recuerda la pestaña elegida por pantalla. */
export function splitTabs(el, key, groups) {
  groups = groups.map(([l, n]) => [l, n.filter(Boolean)]).filter(([, n]) => n.length); if (groups.length < 2) return;
  const first = groups[0][1][0], saved = sessionStorage.getItem('fp_tab_' + key), bar = document.createElement('div'); bar.className = 'tabs section-tabs';
  const show = (i) => { sessionStorage.setItem('fp_tab_' + key, groups[i][0]); groups.forEach(([, n], j) => n.forEach((x) => (x.style.display = j === i ? '' : 'none'))); bar.querySelectorAll('button').forEach((b, j) => b.classList.toggle('active', j === i)); window.dispatchEvent(new Event('resize')); };
  bar.innerHTML = groups.map(([l], i) => `<button type="button">${l}</button>`).join(''); bar.querySelectorAll('button').forEach((b, i) => (b.onclick = () => show(i)));
  first.parentNode.insertBefore(bar, first); show(Math.max(0, groups.findIndex(([l]) => l === saved)));
}
