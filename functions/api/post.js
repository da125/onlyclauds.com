// Receives a photo from the iOS Shortcut, converts it to WebP through the
// converter Worker (converter/worker.js) and commits the image together
// with the updated posts.json.

const REPO = "da125/onlyclauds.com";
const BRANCH = "main";
const WEBP_QUALITY = 80;
const MAX_WIDTH = 1600;
const TIME_ZONE = "Europe/Prague";
const MAX_BYTES = 20 * 1000 * 1000; // Images binding input limit
const API = `https://api.github.com/repos/${REPO}`;

function reply(message, status = 200) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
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

function toBase64(bytes) {
  if (typeof bytes.toBase64 === "function") return bytes.toBase64();
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

function detectImage(bytes) {
  const ascii = (s, e) => String.fromCharCode(...bytes.subarray(s, e));
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpeg";
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|heif)$/.test(ascii(8, 12))) return "heic";
  return null;
}

// The site inserts these fields as raw HTML, so swap out characters that break it.
function clean(value, max) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max).replace(/</g, "‹").replace(/>/g, "›").replace(/"/g, "”");
}

function localTimestamp() {
  const p = {};
  new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

function dumpPosts(posts) {
  return JSON.stringify(posts, null, 2)
    .replace(/("tags": )\[([^\]]*)\]/g, (_, k, inner) => k + "[" + JSON.parse("[" + inner + "]").map(t => JSON.stringify(t)).join(", ") + "]")
    + "\n";
}

function github(token) {
  return async (path, method = "GET", body) => {
    const res = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "onlyclauds-post-bot",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = new Error(`GitHub rejected the request (${res.status}). Check GITHUB_TOKEN. ${(await res.text()).slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  };
}

async function commitPost(gh, post, webp) {
  const blob = await gh("/git/blobs", "POST", { content: toBase64(webp), encoding: "base64" });
  const message = "Add post: " + post.caption.replace(/\s+/g, " ").slice(0, 50);

  for (let attempt = 1; ; attempt++) {
    const head = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha;
    const [commit, file] = await Promise.all([
      gh(`/git/commits/${head}`),
      gh(`/contents/public/posts.json?ref=${head}`),
    ]);
    const posts = JSON.parse(fromBase64(file.content));
    if (posts.some(p => p.date === post.date)) throw new Error("a post with the same timestamp already exists. Try again.");
    posts.unshift(post);

    const tree = await gh("/git/trees", "POST", {
      base_tree: commit.tree.sha,
      tree: [
        { path: "public/" + post.image, mode: "100644", type: "blob", sha: blob.sha },
        { path: "public/posts.json", mode: "100644", type: "blob", content: dumpPosts(posts) },
      ],
    });
    const next = await gh("/git/commits", "POST", { message, tree: tree.sha, parents: [head] });
    try {
      await gh(`/git/refs/heads/${BRANCH}`, "PATCH", { sha: next.sha, force: false });
      return;
    } catch (err) {
      if (err.status !== 422 || attempt >= 3) throw err;
    }
  }
}

export async function onRequestPost({ request, env }) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!env.POST_SECRET || !(await sameSecret(token, env.POST_SECRET.trim()))) {
    return reply("Unauthorized: the token in the Shortcut does not match POST_SECRET.", 401);
  }

  // Errors after this point use status 200 so the Shortcut displays the reason.
  const fail = msg => reply("Not posted: " + msg);

  try {
    if (!env.GITHUB_TOKEN) return fail("GITHUB_TOKEN is missing in Cloudflare.");
    if (!env.CONVERTER) return fail("the CONVERTER service binding is missing in the Pages project settings.");

    let form;
    try {
      form = await request.formData();
    } catch {
      return fail("the request body must be a Form.");
    }

    const file = form.getAll("image").find(v => typeof v !== "string" && v.size > 0);
    if (!file) return fail("no photo received. Set the 'image' field to type File with value Shortcut Input, and start the Shortcut from the Share menu in Photos.");
    if (file.size > MAX_BYTES) return fail("the photo is larger than 20 MB.");

    const caption = clean(form.get("caption"), 1000);
    const tagsRaw = clean(form.get("tags"), 300);
    const location = clean(form.get("location"), 200);

    if (!caption) return fail(`the caption is empty. Fields received: ${[...form.keys()].join(", ")}.`);
    if ([caption, tagsRaw, location].some(v => /ask for input/i.test(v))) {
      return fail("a form field contains typed text instead of a variable. Replace it with the 'Provided Input' variable from the matching Ask for Input action.");
    }

    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (!detectImage(head)) return fail("unsupported image format. Use a HEIC, JPEG, PNG or WebP photo.");

    const tags = [...new Set(
      tagsRaw.split(",").map(t => t.replace(/[\[\]\\]/g, "").trim().replace(/^#+/, "").trim().toLowerCase()).filter(Boolean)
    )].slice(0, 10);

    const converted = await env.CONVERTER.fetch(
      `https://converter.internal/?width=${MAX_WIDTH}&quality=${WEBP_QUALITY}`,
      { method: "POST", body: await file.arrayBuffer() }
    );
    if (!converted.ok) return fail("image conversion failed. " + (await converted.text()).slice(0, 200));
    const webp = new Uint8Array(await converted.arrayBuffer());
    if (detectImage(webp) !== "webp") return fail("the converter Worker did not return a WebP image. Check that its code was pasted and deployed.");

    const date = localTimestamp();
    const post = { date, caption, image: `images/post_${date.replace(/:/g, "-")}.webp`, tags };
    if (location) post.location = location;

    await commitPost(github(env.GITHUB_TOKEN.trim()), post, webp);
    return reply("Posted! It will appear on onlyclauds.com once the deploy finishes, usually within a minute.");
  } catch (err) {
    return fail(err.message);
  }
}
