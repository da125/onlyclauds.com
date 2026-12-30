// Catches near-miss spellings of /api/login, such as "/api/Login" or a trailing space.
import { onRequest as login } from './login.js';

export async function onRequest(context) {
  let path = (context.params.path || []).join('/');
  try { path = decodeURIComponent(path); } catch {}
  if (path.toLowerCase().replace(/[^a-z]/g, '') === 'login') return login(context);
  return new Response('Unknown address: /api/' + path, {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
