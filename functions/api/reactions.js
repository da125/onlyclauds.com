export async function onRequestGet({ env }) {
  const list = await env.REACTIONS.list();
  const counts = {};

  await Promise.all(
    // Keys starting with "upload:" are temporary photos from /api/post.
    list.keys.filter((key) => !key.name.startsWith("upload:")).map(async (key) => {
      const value = await env.REACTIONS.get(key.name);
      counts[key.name] = parseInt(value || "0", 10);
    })
  );

  return Response.json(counts);
}

export async function onRequestPost({ request, env }) {
  try {
    const { postDate, emoji } = await request.json();

    if (!postDate || !emoji) {
      return new Response(JSON.stringify({ error: "postDate and emoji required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const key = `${postDate}:${emoji}`;
    const current = parseInt((await env.REACTIONS.get(key)) || "0", 10);
    const next = current + 1;

    await env.REACTIONS.put(key, next.toString());

    return Response.json({ count: next });
  } catch (err) {
    return new Response(JSON.stringify({ error: "Invalid request" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
}
