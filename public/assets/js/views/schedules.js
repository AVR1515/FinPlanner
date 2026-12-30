import { get, post, put, del, state, esc, icon, toast, modal, confirmBox, formData, empty } from '../core.js';

const DOW = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const fdate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('es-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Descarga un PDF generado por el servidor (POST /reports/pdf). */
export async function downloadPdf(body, btn) {
  const old = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = 'Generando…'; }
  try {
    const res = await fetch('/api/reports/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrf }, credentials: 'same-origin', body: JSON.stringify(body) });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'No se pudo generar el PDF'); }
    const cd = res.headers.get('Content-Disposition') || '', fn = (/filename="([^"]+)"/.exec(cd) || [])[1] || 'informe.pdf';
    const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = fn; document.body.appendChild(a); a.click(); a.remove(); toast('PDF descargado');
  } catch (e) { toast(e.message, 'error'); } finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}

function form(D, s, done) {
  const e = s || { source: 'summary', frequency: 'monthly', dow: 1, dom: 1, recipients: '', attach_pdf: 1, name: '' };
  const m = modal({ title: s ? 'Editar envío' : 'Nuevo informe programado', body: `<form id="sf">
    <label class="field"><span>Qué enviar</span><select class="input" name="source" id="src"><option value="summary" ${e.source === 'summary' ? 'selected' : ''}>Resumen del mes (ingresos, gastos, plan, metas, próximos pagos)</option>${D.saved.length ? `<option value="saved" ${e.source === 'saved' ? 'selected' : ''}>Uno de mis informes guardados…</option>` : ''}</select></label>
    <label class="field" id="sv" style="${e.source === 'saved' ? '' : 'display:none'}"><span>Informe guardado</span><select class="input" name="saved_id">${D.saved.map((x) => `<option value="${x.id}" ${e.saved_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Nombre (aparece en el asunto)</span><input class="input" name="name" value="${esc(e.name)}" placeholder="Resumen mensual"></label>
    <div class="row c2"><label class="field"><span>Frecuencia</span><select class="input" name="frequency" id="fq"><option value="monthly" ${e.frequency === 'monthly' ? 'selected' : ''}>Cada mes</option><option value="weekly" ${e.frequency === 'weekly' ? 'selected' : ''}>Cada semana</option></select></label>
      <label class="field" id="dm" style="${e.frequency === 'monthly' ? '' : 'display:none'}"><span>Día del mes</span><select class="input" name="dom">${Array.from({ length: 28 }, (_, i) => `<option value="${i + 1}" ${e.dom === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
      <label class="field" id="dw" style="${e.frequency === 'weekly' ? '' : 'display:none'}"><span>Día de la semana</span><select class="input" name="dow">${DOW.slice(1).map((d, i) => `<option value="${i + 1}" ${e.dow === i + 1 ? 'selected' : ''}>${d[0].toUpperCase() + d.slice(1)}</option>`).join('')}</select></label></div>
    <label class="field"><span>Enviar a (separa con comas, máx. 5)</span><input class="input" name="recipients" value="${esc(e.recipients || D.email)}" placeholder="${esc(D.email)}"></label>
    <label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="attach_pdf" ${e.attach_pdf ? 'checked' : ''}> Adjuntar el informe en PDF</label>
    <p class="hint" style="margin-top:8px">El resumen mensual cubre el mes anterior completo; el semanal, el mes en curso.</p></form>`, foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ok">Guardar</button>' });
  const sync = () => { const f = m.$('#sf'); m.$('#sv').style.display = f.source.value === 'saved' ? '' : 'none'; m.$('#dm').style.display = f.frequency.value === 'monthly' ? '' : 'none'; m.$('#dw').style.display = f.frequency.value === 'weekly' ? '' : 'none'; };
  m.$('#src').onchange = sync; m.$('#fq').onchange = sync;
  m.$('#ok').onclick = async () => { const d = formData(m.$('#sf')); const body = { source: d.source, saved_id: d.source === 'saved' ? +d.saved_id : null, name: d.name, frequency: d.frequency, dom: +d.dom, dow: +d.dow, recipients: d.recipients, attach_pdf: !!d.attach_pdf };
    try { s ? await put('/report-schedules/' + s.id, body) : await post('/report-schedules', body); m.close(); toast('Guardado'); done(); } catch (x) { toast(x.message, 'error'); } };
}

export async function render(el) {
  el.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  const D = await get('/report-schedules'), again = () => render(el), isAdmin = !state.household || state.household.role === 'admin';
  const month = new Date().toISOString().slice(0, 7);
  el.innerHTML = `<div class="page-head"><div style="display:flex;gap:12px;align-items:center"><a class="btn icon-only" href="#/reports" title="Volver">${icon('chevron-left')}</a><div><h1>Informes programados</h1><p>Recibe tus informes en el correo, solos, con el PDF adjunto.</p></div></div>
    <div class="actions"><button class="btn" id="dl">${icon('download', 'sm')} Resumen de este mes (PDF)</button>${isAdmin ? `<button class="btn primary" id="nw">${icon('plus', 'sm')} Nuevo envío</button>` : ''}</div></div>
  <div class="card"><div class="card-body">${D.schedules.length ? D.schedules.map((s) => `<div class="list-item" style="flex-wrap:wrap;gap:10px"><div class="ico-badge">${icon(s.source === 'summary' ? 'calendar-clock' : 'bar-chart-3')}</div><div class="grow" style="min-width:220px"><b>${esc(s.name)}</b> ${s.active ? '' : '<span class="chip">Pausado</span>'}<div class="cell-sub">${s.frequency === 'monthly' ? `Cada mes, el día ${s.dom}` : 'Cada ' + DOW[s.dow]} · a ${esc(s.recipients || D.email)}${s.attach_pdf ? ' · con PDF' : ''}</div>
      <div class="cell-sub">${s.active ? 'Próximo envío: ' + fdate(s.next) : ''}${s.last_status ? ` · <span class="${s.last_status.startsWith('✓') ? 'pos' : 'neg'}">${esc(s.last_status)}</span>` : ''}</div></div>
      <a class="btn sm" href="/api/report-schedules/${s.id}/pdf" download>${icon('download', 'sm')} PDF</a><button class="btn sm" data-send="${s.id}">${icon('mail', 'sm')} Enviar ahora</button><button class="btn sm" data-ed="${s.id}">Editar</button><button class="btn sm" data-pa="${s.id}">${s.active ? 'Pausar' : 'Activar'}</button><button class="btn sm danger" data-del="${s.id}">Eliminar</button></div>`).join('') : empty('mail', 'Aún no tienes envíos programados', 'Programa el resumen mensual o cualquiera de tus informes guardados y llegará a tu correo.')}</div></div>
  <div class="card pad" style="margin-top:16px"><b>${icon('info', 'sm')} Cómo se envían</b><p class="sub" style="margin-top:6px">Los correos salen con el servicio de correo de tu hosting. Para que lleguen aunque no abras la app, programa en tu servidor una tarea diaria (cron): <code>php api/cron/reports.php</code>. Si no la configuras, los envíos pendientes se mandan la próxima vez que abras FinPlanner. Prueba con «Enviar ahora»: si el servidor no puede enviar correo, te lo dirá aquí.</p></div>`;
  el.querySelector('#dl').onclick = (e) => downloadPdf({ kind: 'summary', month }, e.currentTarget);
  el.querySelector('#nw')?.addEventListener('click', () => form(D, null, again));
  el.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => form(D, D.schedules.find((x) => x.id == b.dataset.ed), again)));
  el.querySelectorAll('[data-pa]').forEach((b) => (b.onclick = async () => { const s = D.schedules.find((x) => x.id == b.dataset.pa); await put('/report-schedules/' + s.id, { active: s.active ? 0 : 1 }); again(); }));
  el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (await confirmBox('Se elimina este envío programado.', 'Eliminar')) { await del('/report-schedules/' + b.dataset.del); again(); } }));
  el.querySelectorAll('[data-send]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { const r = await post('/report-schedules/' + b.dataset.send + '/send'); toast(r.message, r.ok ? 'success' : 'error'); } catch (e) { toast(e.message, 'error'); } again(); }));
}
