// Signed tokens for the admin page. Changing POST_SECRET signs everyone out.

const enc = new TextEncoder();
const COOKIE = 'oc_admin';
export const LOGIN_TTL = 120;
export const SESSION_TTL = 90 * 24 * 3600;

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

async function equal(a, b) {
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(v))));
  return hex(x) === hex(y);
}

async function sign(env, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.POST_SECRET.trim()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export async function hasSecret(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  return Boolean(env.POST_SECRET) && equal(token, env.POST_SECRET.trim());
}

export async function makeToken(env, kind, ttl) {
  const body = `${Math.floor(Date.now() / 1000) + ttl}.${crypto.randomUUID().replace(/-/g, '')}`;
  return `${body}.${await sign(env, kind + ':' + body)}`;
}

export async function checkToken(env, kind, token) {
  if (!env.POST_SECRET || typeof token !== 'string') return null;
  const [exp, nonce, sig] = token.split('.');
  if (!sig || !(Number(exp) > Date.now() / 1000)) return null;
  return (await equal(sig, await sign(env, `${kind}:${exp}.${nonce}`))) ? nonce : null;
}

export function isAdmin(request, env) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return checkToken(env, 'session', m && m[1]);
}

export const sessionCookie = (value, ttl) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${ttl}; HttpOnly; Secure; SameSite=Lax`;
