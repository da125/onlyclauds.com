// Posts and their images live in the POSTS KV namespace:
//   "posts"        -> JSON array of posts, newest first
//   "image:<file>" -> WebP bytes
// Reaction counts live in the REACTIONS KV namespace under one key, "counts".

export const EMOJIS = ['❤️', '🔥', '😂', '🚗'];

const imageKey = path => 'image:' + path.replace(/^images\//, '');

async function staticAsset(env, origin, path) {
  const res = await env.ASSETS.fetch(new URL('/' + path, origin));
  const type = res.headers.get('Content-Type') || '';
  return res.ok && !type.includes('text/html') ? res : null;
}

async function staticPosts(env, origin) {
  const res = await staticAsset(env, origin, 'posts.json');
  return res ? res.json() : null;
}

export const isMigrated = async env => Boolean(env.POSTS) && (await env.POSTS.get('posts')) !== null;

// Visitors only read. The copy into KV happens on the first admin action,
// so a stale public read can never overwrite newer posts.
export async function getPosts(env, origin, migrate = false) {
  if (env.POSTS) {
    const stored = await env.POSTS.get('posts', 'json');
    if (stored) return stored;
  }
  const legacy = await staticPosts(env, origin);
  if (!legacy) throw new Error('No posts found in KV.');
  if (!env.POSTS || !migrate) return legacy;

  await Promise.all(legacy.map(async post => {
    const res = await staticAsset(env, origin, post.image);
    if (!res) throw new Error('Missing image ' + post.image);
    await env.POSTS.put(imageKey(post.image), await res.arrayBuffer());
  }));
  await savePosts(env, legacy);
  return legacy;
}

// KV allows one write per second to the same key, so retry once.
async function putJson(kv, key, value) {
  const body = JSON.stringify(value);
  try {
    await kv.put(key, body);
  } catch {
    await new Promise(r => setTimeout(r, 1100));
    await kv.put(key, body);
  }
}

export const savePosts = (env, posts) => putJson(env.POSTS, 'posts', posts);
export const putImage = (env, path, bytes) => env.POSTS.put(imageKey(path), bytes);
export const getImage = (env, path) => env.POSTS.get(imageKey(path), { type: 'stream', cacheTtl: 300 });
export const deleteImage = (env, path) => env.POSTS.delete(imageKey(path));

export async function getReactions(env) {
  const stored = await env.REACTIONS.get('counts', 'json');
  if (stored) return stored;

  // First run: merge the old one-key-per-reaction layout into a single key.
  const counts = {};
  const old = [];
  let cursor;
  do {
    const page = await env.REACTIONS.list({ cursor });
    for (const { name } of page.keys) {
      if (!/^\d{4}-\d\d-\d\dT/.test(name)) continue;
      const n = parseInt((await env.REACTIONS.get(name)) || '0', 10);
      if (n > 0) counts[name] = n;
      old.push(name);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  await saveReactions(env, counts);
  await Promise.all(old.map(name => env.REACTIONS.delete(name)));
  return counts;
}

export const saveReactions = (env, counts) => putJson(env.REACTIONS, 'counts', counts);
