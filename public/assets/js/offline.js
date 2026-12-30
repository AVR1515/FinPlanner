// Modo sin conexión: cola de transacciones pendientes (en este dispositivo) que se envían solas al volver la red.
import { state, esc, icon, money, toast, modal, fmtDate } from './core.js';

const key = () => 'fp_outbox_' + (state.user?.id || 0);
const read = () => { try { return JSON.parse(localStorage.getItem(key()) || '[]'); } catch { return []; } };
const write = (l) => { localStorage.setItem(key(), JSON.stringify(l)); window.dispatchEvent(new Event('fp-outbox')); };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

export const pending = () => read();
export const isNetworkError = (e) => e instanceof TypeError || e?.offline === true;
/** Guarda una transacción nueva para enviarla después. Devuelve el item en cola. */
export function enqueue(body) { const it = { cid: uuid(), body: { ...body }, at: new Date().toISOString(), tries: 0, error: null }; write([...read(), it]); return it; }
export function removeItem(cid) { write(read().filter((i) => i.cid !== cid)); }

let flushing = false;
/** Envía la cola en orden. Se detiene si no hay red; los rechazados por el servidor quedan marcados para revisarlos. */
export async function flush({ quiet = false } = {}) {
  if (flushing || !navigator.onLine) return { sent: 0 }; const list = read().filter((i) => !i.error); if (!list.length) return { sent: 0 };
  flushing = true; let sent = 0, failed = 0;
  try {
    for (const it of list) {
      let res; try { res = await fetch('/api/transactions', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrf }, body: JSON.stringify({ ...it.body, client_id: it.cid }) }); } catch { break; }
      if (res.status === 401) { break; } // sesión vencida: se conservan para cuando vuelva a entrar
      if (res.ok) { removeItem(it.cid); sent++; continue; }
      let msg = 'Error ' + res.status; try { msg = (await res.json()).error || msg; } catch {}
      if (res.status >= 500) break; // fallo temporal del servidor: reintentar luego
      write(read().map((x) => (x.cid === it.cid ? { ...x, error: msg } : x))); failed++;
    }
  } finally { flushing = false; }
  if (sent && !quiet) toast(`Se enviaron ${sent} transacción${sent === 1 ? '' : 'es'} guardadas sin conexión`);
  if (failed) toast(`${failed} transacción${failed === 1 ? '' : 'es'} pendiente${failed === 1 ? '' : 's'} fue rechazada: revisa «Pendientes»`, 'error');
  if (sent) { try { const { refreshState } = await import('./core.js'); await refreshState(); window.fpReload?.(); } catch {} }
  return { sent, failed };
}

const label = (it) => { const a = state.accounts.find((x) => x.id == it.body.account_id); return { acc: a ? a.name : 'Cuenta', payee: it.body.payee || '(sin descripción)' }; };
export function openPending() {
  const body = () => { const l = read(); return l.length ? l.map((it) => { const { acc, payee } = label(it); return `<div class="list-item" style="gap:12px"><div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(payee)}</b><div class="cell-sub">${fmtDate(it.body.date)} · ${esc(acc)}${it.error ? ` · <span class="neg">${esc(it.error)}</span>` : ''}</div></div><b class="num ${it.body.amount < 0 ? 'neg' : 'pos'}">${money(it.body.amount)}</b><button class="btn ghost icon-only sm" data-rm="${it.cid}" title="Descartar" aria-label="Descartar">${icon('trash-2', 'sm')}</button></div>`; }).join('') : '<div class="sub" style="padding:8px 0">No hay transacciones pendientes. ✓</div>'; };
  const m = modal({ title: 'Transacciones pendientes de enviar', body: `<p class="sub" style="margin-bottom:8px">Se guardaron en este dispositivo y se enviarán solas cuando haya conexión.</p><div id="pl">${body()}</div>`, foot: '<button class="btn" data-close>Cerrar</button><button class="btn primary" id="pn">Enviar ahora</button>' });
  const wire = () => m.el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { removeItem(b.dataset.rm); m.$('#pl').innerHTML = body(); wire(); }));
  wire(); m.$('#pn').onclick = async () => { if (!navigator.onLine) return toast('Sigues sin conexión', 'error'); write(read().map((i) => ({ ...i, error: null }))); await flush(); m.$('#pl').innerHTML = body(); wire(); };
}

/** Barra de estado y envío automático. */
export function initOffline() {
  let bar = document.getElementById('offbar'); if (!bar) { document.body.insertAdjacentHTML('beforeend', '<div id="offbar" class="offbar" hidden></div>'); bar = document.getElementById('offbar'); }
  const draw = () => {
    const n = read().length, off = !navigator.onLine; document.documentElement.classList.toggle('is-offline', off);
    bar.hidden = !off && !n; if (bar.hidden) return;
    bar.className = 'offbar ' + (off ? 'off' : 'sync');
    bar.innerHTML = off ? `${icon('wifi-off', 'sm')}<span>Sin conexión · estás viendo los últimos datos guardados${n ? ` · <b>${n}</b> pendiente${n === 1 ? '' : 's'} de enviar` : ''}</span>${n ? '<button class="btn sm" id="ob">Ver pendientes</button>' : ''}` : `${icon('refresh-cw', 'sm')}<span>Enviando <b>${n}</b> transacción${n === 1 ? '' : 'es'} pendiente${n === 1 ? '' : 's'}…</span><button class="btn sm" id="ob">Ver</button>`;
    bar.querySelector('#ob')?.addEventListener('click', openPending);
  };
  window.addEventListener('offline', () => { draw(); toast('Sin conexión: puedes seguir consultando y capturando transacciones'); });
  window.addEventListener('online', async () => { draw(); toast('Conexión restablecida'); await flush(); draw(); });
  window.addEventListener('fp-outbox', draw); draw();
  setInterval(() => { if (navigator.onLine && read().some((i) => !i.error)) flush({ quiet: false }).then(draw); }, 30000);
  flush().then(draw);
}
/** Tarjeta para mostrar arriba de la lista de transacciones. */
export function pendingCard() {
  const l = read(); if (!l.length) return '';
  return `<div class="card pad off-card" style="margin-bottom:14px"><div class="actions" style="justify-content:space-between;width:100%"><div><b>${icon('clock', 'sm')} ${l.length} pendiente${l.length === 1 ? '' : 's'} de enviar</b><div class="sub">${l.slice(0, 3).map((it) => `${esc(label(it).payee)} ${money(it.body.amount)}`).join(' · ')}${l.length > 3 ? '…' : ''}</div></div><button class="btn sm" id="pcb">Ver pendientes</button></div></div>`;
}
