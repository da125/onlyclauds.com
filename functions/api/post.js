export async function onRequestPost(context) {
  const { request, env } = context;

  // Secret token check
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!env.POST_SECRET || token !== env.POST_SECRET) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const form = await request.formData();
    const file = form.get("image");
    const caption = (form.get("caption") || "").toString().trim();
    const tagsRaw = (form.get("tags") || "").toString();
    const location = (form.get("location") || "").toString().trim();

    if (!file || typeof file === "string" || !caption) {
      return new Response(JSON.stringify({ error: "image and caption are required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const tags = tagsRaw
      .split(",")
      .map(t => t.trim())
      .filter(Boolean);

    // Convert to WebP at quality 100 via Cloudflare Image Resizing (or fallback)
    // We first upload the original temporarily or use a conversion approach.
    // For reliability on Pages Functions we convert via images.weserv.nl proxy
    // which supports quality=100 WebP conversion from a data URL or we store then convert.
    // Practical approach: upload original, then we rely on client or use fetch conversion.

    const arrayBuffer = await file.arrayBuffer();
    const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));

    // Use images.weserv.nl for high-quality WebP conversion (quality=100)
    const convertUrl = `https://images.weserv.nl/?url=data:image/jpeg;base64,${base64}&output=webp&q=100`;
    const convertRes = await fetch(convertUrl);
    if (!convertRes.ok) {
      throw new Error("Image conversion failed");
    }
    const webpBuffer = await convertRes.arrayBuffer();
    const webpBase64 = btoa(String.fromCharCode(...new Uint8Array(webpBuffer)));

    // Generate filename
    const now = new Date();
    const dateStr = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const filename = `post_${dateStr}.webp`;
    const imagePath = `public/images/${filename}`;

    // Update posts.json
    const postsRes = await fetch(
      `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/public/posts.json`,
      {
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "onlyclauds-post-bot",
        },
      }
    );
    if (!postsRes.ok) throw new Error("Failed to fetch posts.json");
    const postsData = await postsRes.json();
    const posts = JSON.parse(atob(postsData.content.replace(/\n/g, "")));

    const newPost = {
      date: now.toISOString().slice(0, 19),
      caption,
      image: `images/${filename}`,
      tags,
    };
    if (location) newPost.location = location;

    posts.unshift(newPost);

    // Commit both files via GitHub API (two sequential commits for simplicity)
    // 1. Upload image
    await fetch(
      `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${imagePath}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "onlyclauds-post-bot",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: `Add image ${filename}`,
          content: webpBase64,
          branch: "main",
        }),
      }
    );

    // 2. Update posts.json
    const newPostsContent = btoa(JSON.stringify(posts, null, 2));
    const updateRes = await fetch(
      `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/public/posts.json`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "onlyclauds-post-bot",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: `Add post: ${caption.slice(0, 50)}`,
          content: newPostsContent,
          sha: postsData.sha,
          branch: "main",
        }),
      }
    );

    if (!updateRes.ok) {
      const err = await updateRes.text();
      throw new Error("Failed to update posts.json: " + err);
    }

    return new Response(
      JSON.stringify({
        success: true,
        image: `images/${filename}`,
        date: newPost.date,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
