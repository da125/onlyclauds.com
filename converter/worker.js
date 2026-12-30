// onlyclauds-converter: converts an uploaded photo to WebP.
// Only reachable from the Pages project through a service binding.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== "converter.internal" || request.method !== "POST") {
      return new Response("Not found", { status: 404 });
    }
    const images = env.IMAGES || Object.values(env).find(b => b && typeof b.input === "function");
    if (!images) return new Response("The IMAGES binding is missing on the Worker.", { status: 500 });

    try {
      const result = await images
        .input(request.body)
        .transform({ width: Number(url.searchParams.get("width")) || 1600, fit: "scale-down" })
        .output({ format: "image/webp", quality: Number(url.searchParams.get("quality")) || 80 });
      return result.response();
    } catch (err) {
      return new Response(err.message, { status: 422 });
    }
  },
};
