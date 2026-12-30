import { getImage, isMigrated } from '../../lib/store.js';

const SITE_IMAGES = ['avatar.webp', 'cover.webp'];

export async function onRequest({ request, env, params, next }) {
  const file = params.file;
  if (!env.POSTS || SITE_IMAGES.includes(file)) return next();

  const body = await getImage(env, file);
  if (!body && !(await isMigrated(env))) return next();
  if (!body) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400' },
  });
}
