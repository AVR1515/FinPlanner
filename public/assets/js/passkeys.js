import { post } from './core.js';

const enc = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
export const passkeysSupported = () => !!window.PublicKeyCredential && !!navigator.credentials;

/** Crea una passkey nueva en este dispositivo y la registra (requiere sesión iniciada). */
export async function registerPasskey(name) {
  const o = await post('/auth/passkey/register/options');
  const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: dec(o.challenge), user: { ...o.user, id: dec(o.user.id) }, excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: dec(c.id) })) } });
  return post('/auth/passkey/register/verify', { name, clientDataJSON: enc(cred.response.clientDataJSON), attestationObject: enc(cred.response.attestationObject) });
}

/** Inicia sesión con una passkey guardada (sin escribir correo ni contraseña). */
export async function loginWithPasskey() {
  const o = await post('/auth/passkey/login/options');
  const cred = await navigator.credentials.get({ publicKey: { challenge: dec(o.challenge), rpId: o.rpId, userVerification: o.userVerification, timeout: o.timeout } });
  return post('/auth/passkey/login/verify', { id: enc(cred.rawId), clientDataJSON: enc(cred.response.clientDataJSON), authenticatorData: enc(cred.response.authenticatorData), signature: enc(cred.response.signature) });
}
