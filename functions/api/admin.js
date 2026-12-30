import { claimPairing, startPairing, LOGIN_TTL, SESSION_TTL, checkToken, isAdmin, makeToken, sessionCookie } from '../../lib/auth.js';
import { deleteImage, getPosts, getReactions, saveReactions, savePosts } from '../../lib/store.js';

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export async function onRequestGet({ request, env }) {
  if (!(await isAdmin(request, env))) return json({ error: 'Not signed in' }, 401);
  if (!env.POSTS) return json({ error: 'The POSTS binding is missing in the Pages project settings.' }, 503);
  return json({ posts: await getPosts(env, new URL(request.url).origin, true) });
}

export async function onRequestPost({ request, env }) {
  const { origin } = new URL(request.url);
  if (request.headers.get('Origin') !== origin) return json({ error: 'Forbidden' }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }

  if (body.action === 'login') {
    const nonce = await checkToken(env, 'login', body.token);
    if (!nonce) return json({ error: 'This sign-in link has expired.' }, 401);
    if (!env.POSTS) return json({ error: 'The POSTS binding is missing in the Pages project settings.' }, 503);
    if (await env.POSTS.get('used:' + nonce)) return json({ error: 'This sign-in link was already used.' }, 401);
    await env.POSTS.put('used:' + nonce, '1', { expirationTtl: LOGIN_TTL + 60 });
    const session = await makeToken(env, 'session', SESSION_TTL);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(session, SESSION_TTL) });
  }

  if (body.action === 'pair' || body.action === 'claim') {
    if (!env.POST_SECRET) return json({ error: 'POST_SECRET is missing in Cloudflare.' }, 503);
    if (!env.POSTS) return json({ error: 'The POSTS binding is missing in the Pages project settings.' }, 503);
    if (body.action === 'pair') return json(await startPairing(env));
    if (!(await claimPairing(env, body.secret))) return json({ pending: true });
    const session = await makeToken(env, 'session', SESSION_TTL);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(session, SESSION_TTL) });
  }

  if (body.action === 'logout') return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });

  if (!(await isAdmin(request, env))) return json({ error: 'Not signed in' }, 401);

  if (body.action === 'delete') {
    const posts = await getPosts(env, origin, true);
    const post = posts.find(p => p.date === body.date);
    if (!post) return json({ error: 'Post not found' }, 404);

    await savePosts(env, posts.filter(p => p !== post));
    await deleteImage(env, post.image);

    const counts = await getReactions(env);
    const keys = Object.keys(counts).filter(k => k.startsWith(post.date + ':'));
    if (keys.length) {
      keys.forEach(k => delete counts[k]);
      await saveReactions(env, counts);
    }
    return json({ ok: true });
  }

  return json({ error: 'Unknown action' }, 400);
}
