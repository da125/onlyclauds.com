import { getPosts } from '../lib/store.js';

export async function onRequestGet({ env }) {
  try {
    return Response.json(await getPosts(env), { headers: { 'Cache-Control': 'no-cache' } });
  } catch {
    return Response.json({ error: 'Posts unavailable' }, { status: 503 });
  }
}
