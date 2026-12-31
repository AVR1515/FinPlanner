import { get, post, $, esc, icon } from './core.js';

const shell = (inner) => `<div class="auth"><div class="auth-hero"><div class="brand" style="padding:0;color:#fff"><span class="brand-mark" style="background:#fff;color:#4338ca">${icon('trending-up')}</span>FinPlanner</div><div><h2>Recupera el acceso a tu cuenta.</h2><ul><li>${icon('check')} Te enviamos un enlace por correo</li><li>${icon('check')} El enlace vale 1 hora y se usa una sola vez</li><li>${icon('check')} Al cambiarla, se cierran tus otras sesiones</li></ul></div><div></div></div><div class="auth-form">${inner}</div></div>`;

/** Pantalla "Olvidé mi contraseña": pide el correo y manda el enlace. */
export function renderForgot(back) {
  $('#root').innerHTML = shell(`<form class="auth-card" id="fgf"><h1>Olvidé mi contraseña</h1><p class="sub">Escribe tu correo y te enviaremos un enlace para crear una nueva.</p>
    <label class="field"><span>Correo electrónico</span><input class="input" type="email" name="email" autocomplete="email" required autofocus></label>
    <div id="fgmsg" class="alert" style="display:none"></div>
    <button class="btn primary" style="width:100%;padding:10px" type="submit">Enviarme el enlace</button>
    <p class="sub" style="margin-top:18px;text-align:center"><a href="#" id="fgb">Volver a iniciar sesión</a></p></form>`);
  $('#fgb').onclick = (e) => { e.preventDefault(); back(); };
  $('#fgf').onsubmit = async (e) => {
    e.preventDefault(); const b = $('#fgmsg'), btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try { const r = await post('/auth/forgot', { email: new FormData(e.target).get('email') }); b.className = 'alert success'; b.textContent = r.message; b.style.display = 'flex'; }
    catch (err) { b.className = 'alert danger'; b.textContent = err.message; b.style.display = 'flex'; btn.disabled = false; }
  };
}

/** Pantalla que abre el enlace del correo: elige la contraseña nueva. */
export async function renderReset(token, back) {
  let ok = false; try { ok = (await get('/auth/reset-check?token=' + encodeURIComponent(token))).valid; } catch {}
  if (!ok) { $('#root').innerHTML = shell(`<div class="auth-card"><h1>Enlace no válido</h1><p class="sub">Este enlace ya se usó o venció. Pide uno nuevo.</p><button class="btn primary" style="width:100%;padding:10px" id="rsn">Pedir un enlace nuevo</button></div>`); $('#rsn').onclick = () => { location.hash = ''; renderForgot(back); }; return; }
  $('#root').innerHTML = shell(`<form class="auth-card" id="rsf"><h1>Nueva contraseña</h1><p class="sub">Elige una contraseña de al menos 8 caracteres.</p>
    <label class="field"><span>Nueva contraseña</span><input class="input" type="password" name="password" minlength="8" autocomplete="new-password" required autofocus></label>
    <label class="field"><span>Repítela</span><input class="input" type="password" name="again" minlength="8" autocomplete="new-password" required></label>
    <div id="rsmsg" class="alert danger" style="display:none"></div>
    <button class="btn primary" style="width:100%;padding:10px" type="submit">Cambiar contraseña</button></form>`);
  $('#rsf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), b = $('#rsmsg');
    if (f.password !== f.again) { b.textContent = 'Las contraseñas no coinciden'; b.style.display = 'flex'; return; }
    try { await post('/auth/reset', { token, password: f.password }); $('#root').innerHTML = shell(`<div class="auth-card"><h1>Listo</h1><p class="sub">Tu contraseña se cambió. Ya puedes iniciar sesión con la nueva.</p><button class="btn primary" style="width:100%;padding:10px" id="rsd">Ir a iniciar sesión</button></div>`); $('#rsd').onclick = () => { location.hash = ''; back(); }; }
    catch (err) { b.textContent = err.message; b.style.display = 'flex'; }
  };
}
