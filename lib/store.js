// Posts and their images live in the POSTS KV namespace:
//   "posts"        -> JSON array of posts, newest first
//   "image:<file>" -> WebP bytes
// Reaction counts live in the REACTIONS KV namespace under one key, "counts".


// A post may have images[] (new) or image (old). Always return a list.
export function postImages(post) {
  if (Array.isArray(post.images) && post.images.length) return post.images;
  if (post.image) return [post.image];
  return [];
}

export const EMOJIS = ['❤️', '🔥', '😂', '🚗'];

const imageKey = path => 'image:' + path.replace(/^images\//, '');

// Fails instead of returning an empty list, so a missing key can't wipe the posts.
export async function getPosts(env) {
  if (!env.POSTS) throw new Error('The POSTS binding is missing in the Pages project settings.');
  const posts = await env.POSTS.get('posts', 'json');
  if (!posts) throw new Error('No posts found in KV.');
  return posts;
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

export const getReactions = async env => (await env.REACTIONS.get('counts', 'json')) || {};

export const saveReactions = (env, counts) => putJson(env.REACTIONS, 'counts', counts);
