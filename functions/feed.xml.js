import { getPosts, postImages } from "../lib/store.js";

export async function onRequest({ env }) {
  const posts = await getPosts(env);

  const items = posts.map(post => {
    const imgs = postImages(post);
    const first = imgs[0];
    const ext = first.split(".").pop().toLowerCase();
    const mime = ext === "webp" ? "image/webp" : ext === "png" ? "image/png" : "image/jpeg";
    const location = post.location ? " \u2014 \ud83d\udccd " + post.location : "";
    const htmlImgs = imgs.map(src =>
      '<p><img src="https://onlyclauds.com/' + src + '" alt=""></p>'
    ).join("");
    const desc = post.caption + location + htmlImgs;
    return [
      "    <item>",
      "      <title>" + escapeXml(post.caption) + "</title>",
      "      <link>https://onlyclauds.com/</link>",
      "      <guid>https://onlyclauds.com/#" + post.date + "</guid>",
      "      <pubDate>" + new Date(post.date).toUTCString() + "</pubDate>",
      "      <description><![CDATA[" + desc + "]]></description>",
      "      <enclosure url=\"https://onlyclauds.com/" + first + "\" type=\"" + mime + "\" />",
      "    </item>"
    ].join("\n");
  }).join("");

  const xml = [
    "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>",
    "<rss version=\"2.0\">",
    "  <channel>",
    "    <title>OnlyClauds</title>",
    "    <link>https://onlyclauds.com/</link>",
    "    <description>Daily crap and whatever else is going on.</description>",
    items,
    "  </channel>",
    "</rss>"
  ].join("\n");

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" }
  });
}

function escapeXml(str) {
  const map = {
    "&": String.fromCharCode(38, 97, 109, 112, 59),
    "<": String.fromCharCode(38, 108, 116, 59),
    ">": String.fromCharCode(38, 103, 116, 59),
    "'": String.fromCharCode(38, 97, 112, 111, 115, 59),
    '"': String.fromCharCode(38, 113, 117, 111, 116, 59)
  };
  return str.replace(/[&<>'"]/g, function(c) { return map[c] || c; });
}
