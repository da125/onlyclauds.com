import { EMOJIS, getPosts, getReactions, saveReactions } from '../../lib/store.js';

const fail = (error, status = 400) => Response.json({ error }, { status });

export async function onRequestGet({ env }) {
  try {
    return Response.json(await getReactions(env), { headers: { 'Cache-Control': 'no-cache' } });
  } catch {
    return Response.json({});
  }
}

export async function onRequestPost({ request, env }) {
  let postDate, emoji;
  try {
    ({ postDate, emoji } = await request.json());
  } catch {
    return fail('Invalid request');
  }
  if (!EMOJIS.includes(emoji)) return fail('Unknown reaction');

  const posts = await getPosts(env, new URL(request.url).origin);
  if (!posts.some(p => p.date === postDate)) return fail('Unknown post', 404);

  const counts = await getReactions(env);
  const key = `${postDate}:${emoji}`;
  counts[key] = (counts[key] || 0) + 1;
  await saveReactions(env, counts);
  return Response.json({ count: counts[key] });
}
