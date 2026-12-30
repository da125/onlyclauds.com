import { getPosts } from '../../lib/store.js';

export async function onRequest({ request, env, params }) {
  const date = params.path?.[0];
  if (!date) {
    return Response.redirect('https://onlyclauds.com/', 302);
  }

  const posts = await getPosts(env, new URL(request.url).origin);
  const post = posts.find(p => p.date === date);

  if (!post) {
    return Response.redirect('https://onlyclauds.com/', 302);
  }

  const imageUrl = `https://onlyclauds.com/${post.image}`;
  const title = post.caption;
  const description = post.location ? `${post.caption} — 📍 ${post.location}` : post.caption;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} — OnlyClauds</title>
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${imageUrl}">
  <meta property="og:url" content="https://onlyclauds.com/p/${date}">
  <meta property="og:type" content="article">
  <meta name="twitter:card" content="summary_large_image">
  <meta http-equiv="refresh" content="0; url=https://onlyclauds.com/#${date}">
</head>
<body>
  <p>Redirecting to <a href="https://onlyclauds.com/#${date}">OnlyClauds</a>...</p>
</body>
</html>`;

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}
