import { icon, state, esc, api } from './core.js';

/** Recorrido guiado: resalta cada zona de la app con una explicación corta. */
const isMobile = () => innerWidth <= 860;
const STEPS = [
  { t: '¡Bienvenido a FinPlanner!', d: 'Te muestro en un minuto dónde está cada cosa. Puedes salir cuando quieras y repetirlo desde el menú de tu inicial.' },
  { sel: '[data-nav=dashboard]', side: 1, t: 'Dashboard', d: 'Tu panorama de un vistazo: patrimonio, movimientos recientes, cifras del mes y plan de gastos. Puedes ordenarlo a tu gusto con «Personalizar».' },
  { sel: '[data-nav=transactions]', side: 1, t: 'Transacciones y cuentas', d: 'Aquí viven todos tus movimientos. Revísalos, categorízalos, divídelos o adjunta recibos. En «Cuentas» ves el saldo de cada una.' },
  { sel: '[data-nav=budget]', side: 1, t: 'Plan de gastos', d: 'Define cuánto quieres gastar por categoría y mira en tiempo real cuánto te queda. Los montos sin usar pueden pasar al mes siguiente.' },
  { sel: '[data-nav=goals]', side: 1, t: 'Metas y facturas', d: 'Ahorra para lo que importa y no olvides pagos ni ingresos: «Facturas e ingresos» tiene calendario, pronóstico y suscripciones.' },
  { sel: '[data-nav=planning]', side: 1, t: 'Planificación', d: 'Las herramientas para decidir: ¿puedo permitirme esta compra?, pagar deudas, jubilación, «¿qué pasa si…?» y tu fondo de emergencia.' },
  { sel: '[data-nav=reports]', side: 1, t: 'Informes', d: 'Constructor de informes, comparaciones, resumen mensual en PDF y envíos programados a tu correo.' },
  { sel: '#addmenu', t: 'Crear', d: 'Desde el «+» añades una transacción, usas la entrada rápida, importas un archivo de Quicken o le preguntas a la IA.' },
  { sel: '#gsearch', t: 'Buscar y comandos', d: 'Busca transacciones aquí. Con Ctrl K (⌘ K) abres la paleta de comandos para ir a cualquier pantalla al instante.' },
  { sel: '#avatar', t: 'Tu cuenta', d: 'Modo claro/oscuro, actualizar cuentas, respaldo de tus datos, seguridad (2 pasos y passkeys) y ayuda están en este menú.' },
  { t: 'Listo, ¿por dónde sigues?', d: 'Lo más rápido para empezar:', end: 1 },
];

export function startTour(done) {
  document.querySelector('.tour')?.remove();
  const sb = document.getElementById('sidebar'); let i = 0;
  const root = document.createElement('div'); root.className = 'tour'; root.innerHTML = '<div class="tour-hole"></div><div class="tour-card" role="dialog" aria-live="polite"></div>'; document.body.append(root);
  const hole = root.querySelector('.tour-hole'), card = root.querySelector('.tour-card');
  const finish = (go) => { root.remove(); sb?.classList.remove('open'); removeEventListener('resize', place); removeEventListener('keydown', key); state.settings.tour_done = 1; localStorage.fp_tour_done = '1'; api('PUT', '/settings', { tour_done: 1 }).catch(() => {}); if (typeof go === 'string') location.hash = go; done?.(); };
  const key = (e) => { if (e.key === 'Escape') finish(); else if (e.key === 'ArrowRight' || e.key === 'Enter') next(); else if (e.key === 'ArrowLeft') prev(); };
  const next = () => { if (i < STEPS.length - 1) { i++; show(); } else finish(); }, prev = () => { if (i > 0) { i--; show(); } };
  function place() {
    const s = STEPS[i]; const el = s.sel && document.querySelector(s.sel);
    if (!el || !el.offsetParent) { hole.style.cssText = 'left:50%;top:50%;width:0;height:0'; card.style.cssText = 'left:50%;top:50%;transform:translate(-50%,-50%)'; return; }
    const r = el.getBoundingClientRect(), pad = 6; hole.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    const cw = Math.min(340, innerWidth - 24); card.style.transform = 'none'; card.style.width = cw + 'px'; const ch = card.offsetHeight;
    let left = s.side ? r.right + 16 : r.left + r.width / 2 - cw / 2, top = s.side ? r.top + r.height / 2 - ch / 2 : r.bottom + 16;
    if (s.side && left + cw > innerWidth - 12) { left = 12; top = r.bottom + 14; }
    left = Math.max(12, Math.min(left, innerWidth - cw - 12)); top = Math.max(12, Math.min(top, innerHeight - ch - 12)); card.style.left = left + 'px'; card.style.top = top + 'px';
  }
  function show() {
    const s = STEPS[i]; if (isMobile()) sb?.classList.toggle('open', !!s.side);
    const dots = STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    const ends = s.end ? `<div class="tour-go"><a href="#/settings/import" data-go="#/settings/import">${icon('upload', 'sm')} Importar mi historial de Quicken</a><a href="#/accounts" data-go="#/accounts">${icon('landmark', 'sm')} Añadir una cuenta a mano</a><a href="#/settings/connections" data-go="#/settings/connections">${icon('link', 'sm')} Conectar mi banco</a><a href="#/dashboard" data-go="demo">${icon('sparkles', 'sm')} Explorar con datos de ejemplo</a></div>` : '';
    card.innerHTML = `<div class="tour-n">${i + 1} / ${STEPS.length}</div><h3>${esc(s.t)}</h3><p>${esc(s.d)}</p>${ends}<div class="tour-dots">${dots}</div><div class="tour-btns"><button class="btn ghost sm" data-a="skip">${s.end ? 'Cerrar' : 'Omitir'}</button><span class="grow"></span>${i ? '<button class="btn sm" data-a="prev">Atrás</button>' : ''}${s.end ? '' : `<button class="btn primary sm" data-a="next">${i ? 'Siguiente' : 'Empezar'}</button>`}</div>`;
    setTimeout(place, isMobile() ? 260 : 0);
  }
  card.addEventListener('click', async (e) => { const a = e.target.closest('[data-a]')?.dataset.a, g = e.target.closest('[data-go]')?.dataset.go; if (a === 'skip') finish(); else if (a === 'next') next(); else if (a === 'prev') prev();
    else if (g) { e.preventDefault(); if (g === 'demo') { try { await api('POST', '/demo/load'); localStorage.removeItem('fp_skip_welcome'); finish('#/dashboard'); window.fpReload?.(); } catch (x) { finish('#/dashboard'); } } else finish(g); } });
  addEventListener('resize', place); addEventListener('keydown', key); show();
}
