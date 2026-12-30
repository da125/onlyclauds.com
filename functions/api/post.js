// Receives a photo from the iOS Shortcut and queues it for publishing.
// The original is held briefly in KV under a random id. A GitHub Actions
// workflow (.github/workflows/publish-post.yml) fetches it, converts it to
// WebP and commits the image together with the updated posts.json.

const PREFIX = "upload:";
const MAX_BYTES = 24 * 1024 * 1024; // KV values are capped at 25 MiB
const TTL_SECONDS = 3600;

function reply(message, status = 200) {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

function detectImage(bytes) {
  const ascii = (s, e) => String.fromCharCode(...bytes.slice(s, e));
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpeg";
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|heif|avif|avis)$/.test(brand)) return "heif";
  }
  return null;
}

// The site inserts these fields as raw HTML, so swap out characters that break it.
function clean(value, max) {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .slice(0, max)
    .replace(/</g, "‹")
    .replace(/>/g, "›")
    .replace(/"/g, "”");
}

function localTimestamp(timeZone) {
  const parts = {};
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date()).forEach(p => { parts[p.type] = p.value; });
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

function uploadKey(request) {
  const id = new URL(request.url).searchParams.get("id") || "";
  return /^[0-9a-f]{64}$/.test(id) ? PREFIX + id : null;
}

export async function onRequestGet({ request, env }) {
  const key = uploadKey(request);
  if (!key) return reply("Not found", 404);
  const data = await env.REACTIONS.get(key, "arrayBuffer");
  if (!data) return reply("Not found", 404);
  return new Response(data, {
    headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" },
  });
}

export async function onRequestDelete({ request, env }) {
  const key = uploadKey(request);
  if (!key) return reply("Not found", 404);
  await env.REACTIONS.delete(key);
  return reply("Deleted");
}

export async function onRequestPost({ request, env }) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!env.POST_SECRET || !(await sameSecret(token, env.POST_SECRET.trim()))) {
    return reply("Unauthorized: the token in the Shortcut does not match POST_SECRET.", 401);
  }

  // Errors after this point use status 200 so the Shortcut displays the reason.
  const fail = msg => reply("Not posted: " + msg);

  try {
    if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO) {
      return fail("GITHUB_TOKEN, GITHUB_OWNER or GITHUB_REPO is missing in Cloudflare.");
    }

    let form;
    try {
      form = await request.formData();
    } catch {
      return fail("the request body must be a Form.");
    }

    const file = form.getAll("image").find(v => typeof v !== "string" && v.size > 0);
    if (!file) return fail("no photo received. Set the 'image' field to type File with value Shortcut Input, and start the Shortcut from the Share menu in Photos.");
    if (file.size > MAX_BYTES) return fail("the photo is larger than 24 MB.");

    const caption = clean(form.get("caption"), 1000);
    const tagsRaw = clean(form.get("tags"), 300);
    const location = clean(form.get("location"), 200);

    if (!caption) return fail("the caption is empty.");
    if ([caption, tagsRaw, location].some(v => /ask for input/i.test(v))) {
      return fail("a form field contains typed text instead of a variable. Replace it with the 'Provided Input' variable from the matching Ask for Input action.");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!detectImage(bytes)) return fail("unsupported image format. Use a HEIC, JPEG, PNG or WebP photo.");

    const tags = [...new Set(
      tagsRaw.split(",").map(t => t.replace(/[\[\]\\]/g, "").trim().replace(/^#+/, "").trim().toLowerCase()).filter(Boolean)
    )].slice(0, 10);

    const id = [...crypto.getRandomValues(new Uint8Array(32))]
      .map(b => b.toString(16).padStart(2, "0")).join("");
    const key = PREFIX + id;
    await env.REACTIONS.put(key, bytes, { expirationTtl: TTL_SECONDS });

    const payload = {
      id,
      origin: new URL(request.url).origin,
      post: JSON.stringify({
        date: localTimestamp(env.TIME_ZONE || "Europe/Prague"),
        caption,
        tags,
        location,
      }),
    };

    const res = await fetch(
      `https://api.github.com/repos/${env.GITHUB_OWNER.trim()}/${env.GITHUB_REPO.trim()}/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN.trim()}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "onlyclauds-post-bot",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ event_type: "new-post", client_payload: payload }),
      }
    );

    if (!res.ok) {
      await env.REACTIONS.delete(key);
      const detail = (await res.text()).slice(0, 200);
      return fail(`GitHub rejected the request (${res.status}). Check GITHUB_TOKEN, GITHUB_OWNER and GITHUB_REPO. ${detail}`);
    }

    return reply("Photo received. It should appear on onlyclauds.com in about 2 minutes.");
  } catch (err) {
    return fail(err.message);
  }
}
