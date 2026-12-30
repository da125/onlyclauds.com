export async function onRequest() {
  const postsRes = await fetch('https://onlyclauds.com/posts.json');
  const posts = await postsRes.json();

  const items = posts.map(post => {
    const ext = post.image.split('.').pop().toLowerCase();
    const mime = ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'image/jpeg';
    return `
    <item>
      <title>${escapeXml(post.caption)}</title>
      <link>https://onlyclauds.com/</link>
      <guid>https://onlyclauds.com/#${post.date}</guid>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <description><![CDATA[${post.caption}]]></description>
      <enclosure url="https://onlyclauds.com/${post.image}" type="${mime}" />
    </item>`;
  }).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>OnlyClauds</title>
    <link>https://onlyclauds.com/</link>
    <description>Daily crap and whatever else is going on.</description>
    ${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' }
  });
}

function escapeXml(str) {
  return str.replace(/[<>&'"]/g, c => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  }[c]));
}
