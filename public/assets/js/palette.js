import { get, esc, icon, state, toast, $ } from './core.js';

const DEST = [
  ['Centro de revisión', 'transactions?review=1', 'revisar duplicados comercios reglas sin categoria pendientes reviewer'], ['Unir comercios', 'transactions?review=1', 'fusionar comercios nombres'],
  ['Dashboard', 'dashboard', 'inicio resumen'], ['Transacciones', 'transactions', 'movimientos gastos'], ['Cuentas', 'accounts', 'bancos saldos'], ['Patrimonio', 'networth', 'net worth activos pasivos'],
  ['Plan de gastos', 'budget', 'presupuesto categorias'], ['Metas', 'goals', 'ahorro objetivos'], ['Facturas e ingresos', 'bills', 'bills pagos'], ['Pronóstico de flujo de efectivo', 'bills/forecast', 'cashflow futuro'],
  ['Calendario financiero', 'bills/calendar', 'calendar vencimientos pagos fechas'], ['Suscripciones', 'bills/subs', 'recurrentes'], ['Reembolsos', 'bills/refunds', ''], ['Planificación', 'planning', 'planes'], ['Pago de deudas', 'planning/debt', 'tarjetas intereses'], ['¿Qué pasa si…? (simulador)', 'planning/whatif', 'simulacion'],
  ['Jubilación', 'planning/retire', 'retiro'], ['Inversiones', 'investments', 'portafolio acciones'], ['Rendimiento de inversiones', 'investments/performance', 'benchmark irr'], ['Lista de seguimiento', 'watchlist', 'cotizaciones'],
  ['Gastos', 'spending', 'analisis'], ['Salud financiera', 'health', 'score'], ['Asistente IA', 'ai', 'preguntar chat'], ['Análisis', 'analysis', 'patrones treemap pareto'],
  ['Informes', 'reports', 'reportes'], ['Informes programados', 'reports/schedules', 'correo pdf enviar automatico mensual semanal'], ['Constructor de informes', 'reports/builder', 'crear informe comparar graficos'], ['Gastos compartidos', 'splits', 'dividir deuda liquidar pareja esposa quien debe splitwise'], ['Compartir con la familia', 'reports/share', 'enlace link pareja esposa miembros invitar acceso'], ['Resumen anual', 'reports/annual', 'año'], ['Impuestos por etiquetas', 'reports/tax-tags', 'taxes deducible'], ['Reporte mensual (PDF)', 'reports/month-pdf', 'imprimir pdf'],
  ['Ajustes', 'settings', 'configuracion'], ['Categorías', 'settings/categories', ''], ['Reglas', 'settings/rules', 'automaticas'], ['Importar datos', 'settings/import', 'csv qif qfx quicken'], ['Centro de migración', 'settings/migrate', 'quicken simplifi'],
  ['Conexiones bancarias', 'settings/connections', 'simplefin banco conectar'], ['Cotizaciones', 'settings/quotes', 'precios'], ['Inteligencia artificial (ajustes)', 'settings/ai', 'api key'], ['Datos y respaldo', 'settings/data', 'backup copia restaurar'],
];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Puntaje de coincidencia: subcadena > palabras sueltas > letras en orden (fuzzy). 0 = sin coincidencia. */
function score(q, text) {
  if (!q) return 1; const t = norm(text), qs = norm(q).trim(); if (t.includes(qs)) return 100 - t.indexOf(qs) + (t.startsWith(qs) ? 30 : 0);
  const ws = qs.split(/\s+/); if (ws.length > 1 && ws.every((w) => t.includes(w))) return 60;
  let i = 0, run = 0, sc = 0; for (const ch of t) { if (ch === qs[i]) { i++; run++; sc += run; if (i === qs.length) return 10 + sc / 4; } else run = 0; } return 0;
}

function actions(ctx) {
  return [
    { g: 'Acciones', t: 'Nueva transacción', k: 'agregar crear gasto', i: 'plus', h: 'N', run: ctx.newTx }, { g: 'Acciones', t: 'Entrada rápida (texto)', k: 'rapida escribir', i: 'zap', h: 'Q', run: ctx.quick },
    { g: 'Acciones', t: 'Recorrido guiado de la app', k: 'tour ayuda tutorial empezar', i: 'compass', run: ctx.tour }, { g: 'Acciones', t: 'Actualizar cuentas conectadas', k: 'sincronizar refrescar reload', i: 'refresh-cw', run: ctx.refresh }, { g: 'Acciones', t: 'Cambiar tema claro / oscuro', k: 'dark light modo', i: 'moon', run: ctx.theme },
    { g: 'Acciones', t: 'Ver alertas', k: 'notificaciones campana', i: 'bell', run: ctx.alerts }, { g: 'Acciones', t: 'Configurar alertas de presupuesto', k: 'umbral aviso', i: 'settings', run: ctx.alertPrefs },
    { g: 'Acciones', t: 'Contraer o expandir menú lateral', k: 'sidebar barra', i: 'menu', run: ctx.sidebar },
  ];
}

export function initPalette(ctx) {
  let open = false;
  const close = () => { document.getElementById('pal')?.remove(); open = false; };
  const show = async () => {
    if (open) return close(); open = true; let sel = 0, items = [], token = 0, remote = [];
    document.body.insertAdjacentHTML('beforeend', `<div class="overlay pal-ov" id="pal"><div class="pal" role="dialog" aria-label="Paleta de comandos"><div class="pal-in">${icon('search', 'sm')}<input id="pq" placeholder="Busca una pantalla, acción, cuenta, categoría o transacción…" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div><div class="pal-list" id="pl"></div><div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navegar</span><span><kbd>↵</kbd> abrir</span><span>Escribe <b>&gt;</b> para solo acciones</span></div></div></div>`);
    const ov = document.getElementById('pal'), inp = document.getElementById('pq'), list = document.getElementById('pl');
    const build = (q) => {
      let acts = actions(ctx), onlyActs = q.startsWith('>'); if (onlyActs) q = q.slice(1).trim(); const out = [];
      acts.forEach((a) => { const s = score(q, a.t + ' ' + a.k); if (s) out.push({ ...a, s: s + 5 }); });
      if (!onlyActs) {
        DEST.forEach(([t, r, k]) => { const s = score(q, t + ' ' + k); if (s) out.push({ g: 'Ir a', t, i: 'arrow-right', run: () => (location.hash = '#/' + r), s }); });
        (state.accounts || []).filter((a) => !a.closed).forEach((a) => { const s = score(q, a.name); if (s && q) out.push({ g: 'Cuentas', t: a.name, i: 'landmark', sub: 'Ver sus transacciones', run: () => (location.hash = '#/transactions?account_id=' + a.id), s }); });
        (state.categories || []).forEach((c) => { const s = score(q, c.name); if (s && q) out.push({ g: 'Categorías', t: c.name, i: 'tag', sub: 'Ver sus transacciones', run: () => (location.hash = '#/transactions?category_id=' + c.id), s: s - 5 }); });
        remote.forEach((t) => out.push({ g: 'Transacciones', t: t.payee || '(sin descripción)', i: 'arrow-left-right', sub: `${t.date} · ${(t.amount / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`, run: () => (location.hash = '#/transactions?q=' + encodeURIComponent(t.payee || '')), s: 1 }));
      }
      const order = ['Acciones', 'Ir a', 'Cuentas', 'Categorías', 'Transacciones']; out.sort((a, b) => (q ? b.s - a.s : order.indexOf(a.g) - order.indexOf(b.g)));
      return out.slice(0, 40);
    };
    const draw = () => {
      let last = ''; list.innerHTML = items.length ? items.map((it, n) => { const hd = it.g !== last ? `<div class="pal-g">${it.g}</div>` : ''; last = it.g; return `${hd}<div class="pal-i ${n === sel ? 'sel' : ''}" data-n="${n}">${icon(it.i, 'sm')}<span class="pal-t">${esc(it.t)}</span>${it.sub ? `<span class="pal-s">${esc(it.sub)}</span>` : ''}${it.h ? `<kbd>${it.h}</kbd>` : ''}</div>`; }).join('') : '<div class="pal-empty">Sin resultados</div>';
      list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
    };
    const refresh = () => { items = build(inp.value); sel = Math.min(sel, Math.max(0, items.length - 1)); draw(); };
    const go = (n) => { const it = items[n]; if (!it) return; close(); it.run(); };
    inp.oninput = () => {
      sel = 0; refresh(); const q = inp.value.trim(), my = ++token;
      if (q.length >= 3 && !q.startsWith('>')) setTimeout(async () => { if (my !== token) return; try { const r = await get('/transactions?limit=5&q=' + encodeURIComponent(q)); if (my !== token) return; remote = (r.rows || []).slice(0, 5); refresh(); } catch { /* sin resultados remotos */ } }, 220); else remote = [];
    };
    inp.onkeydown = (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); draw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); draw(); } else if (e.key === 'Enter') { e.preventDefault(); go(sel); } else if (e.key === 'Escape') close(); };
    list.onclick = (e) => { const r = e.target.closest('[data-n]'); if (r) go(+r.dataset.n); }; list.onmousemove = (e) => { const r = e.target.closest('[data-n]'); if (r && +r.dataset.n !== sel) { sel = +r.dataset.n; list.querySelectorAll('.pal-i').forEach((x) => x.classList.toggle('sel', +x.dataset.n === sel)); } };
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); }); refresh(); inp.focus();
  };
  window.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); show(); } });
  return show;
}
