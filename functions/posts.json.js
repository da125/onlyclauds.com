import { getPosts } from '../lib/store.js';

export async function onRequestGet({ request, env }) {
  try {
    const stored = env.POSTS ? await env.POSTS.get('posts') : null;
    const body = stored ?? JSON.stringify(await getPosts({ ASSETS: env.ASSETS }, new URL(request.url).origin));
    return new Response(body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        'X-Posts-Source': stored ? 'kv' : 'static',
      },
    });
  } catch {
    return Response.json({ error: 'Posts unavailable' }, { status: 503 });
  }
}
