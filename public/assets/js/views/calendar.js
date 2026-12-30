import { get, state, esc, icon, money, fmtDate, today, toast, loading, qs, refreshState } from '../core.js';
import { openTxForm } from './txform.js';

const KIND = { bill: ['Factura', 'cal-bill', 'calendar-clock'], income: ['Ingreso', 'cal-inc', 'banknote'], goal: ['Meta', 'cal-goal', 'target'], card: ['Tarjeta', 'cal-card', 'credit-card'] };
const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const k = (c) => { const v = Math.abs(c) / 100, s = v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? (v / 1e3).toFixed(0) + 'k' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : v.toFixed(0); return (c < 0 ? '−' : '') + '$' + s.replace('.0', ''); };
const addM = (m, n) => { const [y, mm] = m.split('-').map(Number), d = new Date(y, mm - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const label = (m) => { const [y, mm] = m.split('-').map(Number); const s = new Date(y, mm - 1, 1).toLocaleDateString('es-US', { month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };

export async function renderCalendar(host) {
  const prefs = { bill: 1, income: 1, goal: 1, card: 1, actual: 1, ...JSON.parse(localStorage.fp_cal_f || '{}') }; let month = today().slice(0, 7), sel = today(), data = null;
  const weekMon = state.settings.week_start === 'monday' || state.settings.week_start === 1;
  const load = async () => { host.querySelector('#cal-body')?.insertAdjacentHTML('afterbegin', ''); data = await get('/calendar?month=' + month); draw(); };
  const evOn = (e) => prefs[e.kind] !== 0;

  const draw = () => {
    const d = data, S = d.summary, [y, mm] = month.split('-').map(Number), nd = new Date(y, mm, 0).getDate(); let lead = new Date(y, mm - 1, 1).getDay(); if (weekMon) lead = (lead + 6) % 7;
    const byDay = {}; d.events.filter(evOn).forEach((e) => (byDay[e.date] ||= []).push(e)); const maxSpent = Math.max(1, ...Object.values(d.actual).map((a) => a.spent));
    const heads = (weekMon ? [...DOW.slice(1), DOW[0]] : DOW).map((x) => `<div class="cal2-h">${x}</div>`).join('');
    let cells = '<div class="cal2-e"></div>'.repeat(lead);
    for (let i = 1; i <= nd; i++) {
      const dt = `${month}-${String(i).padStart(2, '0')}`, evs = byDay[dt] || [], a = d.actual[dt], p = d.projected[dt], past = dt < d.today, tight = p && p.expected < d.min;
      const chips = evs.slice(0, 3).map((e) => `<div class="cal2-c ${KIND[e.kind][1]} ${e.overdue ? 'od' : ''}" title="${esc(e.name)}"><span class="cal2-t">${esc(e.name)}</span><b>${e.amount ? k(Math.abs(e.amount)) : ''}</b></div>`).join('') + (evs.length > 3 ? `<div class="cal2-more">+${evs.length - 3} más</div>` : '');
      const dots = evs.map((e) => `<i class="cal2-d ${KIND[e.kind][1]}"></i>`).join('');
      const heat = prefs.actual && a && a.spent ? `style="--heat:${(0.03 + 0.15 * (a.spent / maxSpent)).toFixed(2)}"` : '';
      cells += `<button class="cal2-day ${dt === d.today ? 'today' : ''} ${dt === sel ? 'sel' : ''} ${tight ? 'tight' : ''} ${heat ? 'heat' : ''}" data-d="${dt}" ${heat}><div class="cal2-n">${i}${tight ? `<span class="cal2-w" title="Saldo proyectado bajo">${icon('alert-triangle', 'sm')}</span>` : ''}</div><div class="cal2-ev">${chips}</div><div class="cal2-dots">${dots}</div><div class="cal2-f">${prefs.actual && a && a.spent ? `<span class="neg">−${k(a.spent).slice(1)}</span>` : ''}${!past && p ? `<span class="${p.expected < 0 ? 'neg' : 'muted'}" title="Saldo proyectado">${k(p.expected)}</span>` : ''}</div></button>`;
    }
    const chip = (key, text) => `<label class="chip cal2-f-${key}" style="cursor:pointer"><input type="checkbox" data-f="${key}" ${prefs[key] ? 'checked' : ''}> ${text}</label>`;
    host.innerHTML = `
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card stat pad"><div class="label">Ingresos esperados</div><div class="value num pos">${money(S.income_expected, { round: true })}</div><div class="delta">${d.events.filter((e) => e.kind === 'income').length} pagos programados</div></div>
        <div class="card stat pad"><div class="label">Facturas por vencer</div><div class="value num neg">${money(S.bills_due, { round: true })}</div><div class="delta">${d.events.filter((e) => e.kind === 'bill').length} vencimientos${d.events.some((e) => e.overdue && e.kind === 'bill') ? ` · <span class="neg">${d.events.filter((e) => e.overdue && e.kind === 'bill').length} vencidos</span>` : ''}</div></div>
        <div class="card stat pad"><div class="label">Gasto real del mes</div><div class="value num">${money(S.spent, { round: true })}</div><div class="delta">Ingresos reales ${money(S.earned, { round: true })}</div></div>
        <div class="card stat pad"><div class="label">Saldo proyectado al cierre</div><div class="value num ${S.end_balance !== null && S.end_balance < 0 ? 'neg' : ''}">${S.end_balance === null ? '—' : money(S.end_balance, { round: true })}</div><div class="delta">${S.tight_days.length ? `<span class="neg">${S.tight_days.length} día${S.tight_days.length === 1 ? '' : 's'} por debajo de ${money(d.min, { round: true })}</span>` : S.lowest ? `Mínimo ${money(S.lowest.balance, { round: true })} el ${fmtDate(S.lowest.date)}` : 'Disponible solo para los próximos 6 meses'}</div></div>
      </div>
      <div class="grid g-main" style="align-items:start">
        <div class="card pad">
          <div class="actions" style="justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:10px"><div class="actions"><button class="btn icon-only" id="cp" aria-label="Mes anterior">${icon('chevron-left')}</button><b style="min-width:170px;text-align:center;font-size:17px">${label(month)}</b><button class="btn icon-only" id="cn" aria-label="Mes siguiente">${icon('chevron-right')}</button><button class="btn sm" id="ct">Hoy</button></div><button class="btn sm" id="ics" title="Descarga los próximos 12 meses para Google Calendar, Apple Calendar u Outlook">${icon('download', 'sm')} Calendario (.ics)</button></div>
          <div class="actions" style="gap:8px;margin-bottom:12px;flex-wrap:wrap">${chip('bill', '<i class="cal2-d cal-bill"></i> Facturas')}${chip('income', '<i class="cal2-d cal-inc"></i> Ingresos')}${chip('card', '<i class="cal2-d cal-card"></i> Tarjetas')}${chip('goal', '<i class="cal2-d cal-goal"></i> Metas')}${chip('actual', 'Gasto real')}</div>
          <div class="cal2">${heads}${cells}</div>
          <div class="sub" style="margin-top:10px">Cada día muestra lo programado, el gasto real (rojo) y el saldo proyectado de tus cuentas de efectivo. Los días con borde rojo quedan por debajo de tu mínimo.</div>
        </div>
        <div class="card" id="cal-day"></div>
      </div>`;
    host.querySelector('#cp').onclick = () => { month = addM(month, -1); sel = month + '-01'; load(); };
    host.querySelector('#cn').onclick = () => { month = addM(month, 1); sel = month + '-01'; load(); };
    host.querySelector('#ct').onclick = () => { month = today().slice(0, 7); sel = today(); load(); };
    host.querySelectorAll('[data-f]').forEach((c) => (c.onchange = () => { prefs[c.dataset.f] = c.checked ? 1 : 0; localStorage.fp_cal_f = JSON.stringify(prefs); draw(); }));
    host.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { sel = b.dataset.d; host.querySelectorAll('.cal2-day').forEach((x) => x.classList.toggle('sel', x === b)); drawDay(); }));
    host.querySelector('#ics').onclick = downloadIcs; drawDay();
  };

  const drawDay = async () => {
    const box = host.querySelector('#cal-day'); if (!box) return; const evs = data.events.filter((e) => e.date === sel), p = data.projected[sel], a = data.actual[sel];
    box.innerHTML = `<div class="card-head"><div><h2>${(() => { const s = new Date(sel + 'T00:00:00').toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); })()}</h2><div class="sub">${sel === data.today ? 'Hoy' : sel < data.today ? 'Día pasado' : 'Día futuro'}</div></div><button class="btn primary sm" id="nt">${icon('plus', 'sm')} Transacción</button></div>
      <div class="card-body">${p ? `<div class="list-item"><div class="grow"><b>Saldo proyectado</b><div class="cell-sub">Escenario esperado · prudente ${money(p.cautious, { round: true })}</div></div><b class="num ${p.expected < data.min ? 'neg' : ''}">${money(p.expected, { round: true })}</b></div>` : ''}
      <div class="muted" style="font-weight:650;letter-spacing:.06em;margin:10px 0 4px;font-size:11px">PROGRAMADO</div>
      ${evs.length ? evs.map((e) => `<div class="list-item"><span class="cal2-d ${KIND[e.kind][1]}" style="width:10px;height:10px"></span><div class="grow"><b>${esc(e.name)}</b><div class="cell-sub">${KIND[e.kind][0]}${e.autopay ? ' · pago automático' : ''}${e.overdue ? ' · <span class="neg">vencido</span>' : ''}${e.kind === 'goal' ? ' · falta ' + money(e.amount, { round: true }) : ''}</div></div>${e.kind === 'goal' ? '' : `<b class="num ${e.amount > 0 ? 'pos' : 'neg'}">${e.amount ? money(e.amount) : '—'}</b>`}</div>`).join('') : '<div class="sub">Nada programado.</div>'}
      <div class="muted" style="font-weight:650;letter-spacing:.06em;margin:14px 0 4px;font-size:11px">MOVIMIENTOS REALES</div><div id="cal-tx">${a ? loading() : '<div class="sub">Sin movimientos.</div>'}</div></div>`;
    box.querySelector('#nt').onclick = () => openTxForm({ date: sel, onSaved: async () => { await refreshState(); load(); } });
    if (a) { try { const r = await get('/transactions' + qs({ from: sel, to: sel, limit: 50, sort: 'amount', dir: 'asc' })); if (sel !== box.dataset.sel && false) return; const tx = box.querySelector('#cal-tx'); if (tx) tx.innerHTML = r.rows.map((t) => `<div class="list-item" data-tx="${t.id}" style="cursor:pointer"><div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(t.payee || '—')}</b><div class="cell-sub">${esc(t.transfer_id ? 'Transferencia' : t.category_name || 'Sin categoría')} · ${esc(t.account_name)}</div></div><b class="num ${t.amount < 0 ? 'neg' : 'pos'}">${money(t.amount)}</b></div>`).join('') || '<div class="sub">Sin movimientos.</div>'; box.querySelectorAll('[data-tx]').forEach((r) => (r.onclick = () => openTxForm({ id: r.dataset.tx, onSaved: async () => { await refreshState(); load(); } }))); } catch { /* sin detalle */ } }
  };

  const downloadIcs = async () => {
    const up = await get('/upcoming?days=370'); const esc2 = (s) => String(s).replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'); const stampNow = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const ev = up.filter((e) => e.kind !== 'transfer').map((e) => { const d = e.date.replace(/-/g, ''), nx = new Date(e.date + 'T00:00:00'); nx.setDate(nx.getDate() + 1); const end = nx.toISOString().slice(0, 10).replace(/-/g, ''); const amt = (e.amount / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
      return `BEGIN:VEVENT\r\nUID:fp-${e.id}-${d}@finplanner\r\nDTSTAMP:${stampNow}\r\nDTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${end}\r\nSUMMARY:${esc2((e.kind === 'income' ? 'Ingreso: ' : 'Pagar: ') + e.name + ' (' + amt + ')')}\r\nTRANSP:TRANSPARENT\r\nBEGIN:VALARM\r\nTRIGGER:-P1D\r\nACTION:DISPLAY\r\nDESCRIPTION:${esc2(e.name)}\r\nEND:VALARM\r\nEND:VEVENT`; });
    if (!ev.length) return toast('No hay eventos programados', 'error');
    const blob = new Blob([`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//FinPlanner//ES\r\nCALSCALE:GREGORIAN\r\n${ev.join('\r\n')}\r\nEND:VCALENDAR\r\n`], { type: 'text/calendar' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'finplanner-calendario.ics'; document.body.append(a); a.click(); a.remove(); toast(`Calendario descargado: ${ev.length} eventos`);
  };
  host.innerHTML = loading(); await load();
}
