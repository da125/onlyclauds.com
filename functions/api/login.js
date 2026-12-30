// Called by the admin Shortcut. Returns a short-lived sign-in link.
import { LOGIN_TTL, hasSecret, makeToken } from '../../lib/auth.js';

export async function onRequestPost({ request, env }) {
  const { origin } = new URL(request.url);
  const link = (await hasSecret(request, env))
    ? `${origin}/admin?t=${await makeToken(env, 'login', LOGIN_TTL)}`
    : `${origin}/admin?e=denied`;
  return new Response(link, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
