// Receives a photo from the iOS Shortcut, converts it to WebP through the
// converter Worker (converter/worker.js) and stores the post in KV.

import { approvePairing, hasSecret, pairingCode } from "../../lib/auth.js";
import { getPosts, putImage, savePosts } from "../../lib/store.js";

const WEBP_QUALITY = 80;
const MAX_WIDTH = 1600;
const TIME_ZONE = "Europe/Prague";
const MAX_BYTES = 20 * 1000 * 1000; // Images binding input limit

function reply(message, status = 200) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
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

export async function onRequestPost({ request, env }) {
  if (!(await hasSecret(request, env))) {
    return reply("Unauthorized: the token in the Shortcut does not match POST_SECRET.", 401);
  }

  // Errors after this point use status 200 so the Shortcut displays the reason.
  const fail = msg => reply("Not posted: " + msg);

  try {
    if (!env.POSTS) return fail("the POSTS binding is missing in the Pages project settings.");

    const contentType = request.headers.get("content-type") || "";
    let caption, tagsRaw, location, files;

    if (contentType.includes("application/json")) {
      // Multi-photo path. Shortcuts can only put the first file into a Form
      // File field, so a list of photos is sent as base64 inside JSON.
      let body;
      try { body = await request.json(); }
      catch { return fail("the request body was not valid JSON."); }

      caption = body.caption;
      tagsRaw = body.tags;
      location = body.location;
      // Shortcuts joins Repeat Results with newlines and also wraps each
      // base64 string. A "|||" marker (added in the Shortcut) is the only
      // reliable way to split them back into photos.
      let list = body.images;
      if (typeof list === "string") {
        const trimmed = list.trim();
        if (trimmed.startsWith("[")) {
          try { list = JSON.parse(trimmed); } catch { list = [trimmed]; }
        } else if (trimmed.includes("|||")) {
          list = trimmed.split("|||").map(s => s.replace(/\s+/g, "")).filter(Boolean);
        } else {
          // Single photo, possibly line-wrapped.
          list = [trimmed.replace(/\s+/g, "")];
        }
      } else if (Array.isArray(list)) {
        list = list.map(s => typeof s === "string" ? s.replace(/\s+/g, "") : s);
      }
      if (!Array.isArray(list)) list = [];
      if (!list.length) return fail("no photos in the JSON. Put the base64 list under 'images'.");
      if (list.length > 10) return fail("a post can have at most 10 photos.");

      files = [];
      for (const b64 of list) {
        if (typeof b64 !== "string" || !b64) continue;
        const bin = atob(b64.replace(/^data:[^;]+;base64,/, ""));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        if (bytes.byteLength > MAX_BYTES) return fail("one of the photos is larger than 20 MB.");
        files.push(new File([bytes], "photo", { type: "application/octet-stream" }));
      }
      if (!files.length) return fail("the images list was empty after decoding.");
    } else {
      let form;
      try {
        form = await request.formData();
      } catch {
        return fail("the request body must be a Form or JSON.");
      }

      caption = form.get("caption");
      tagsRaw = form.get("tags");
      location = form.get("location");

      // Any File field counts, so image, image2, image3… also work.
      files = [];
      for (const [, value] of form.entries()) {
        if (typeof value !== "string" && value.size > 0) files.push(value);
      }
      if (!files.length) return fail("no photo received. Set the 'image' field to type File with value Shortcut Input, and start the Shortcut from the Share menu in Photos.");
      if (files.length > 10) return fail("a post can have at most 10 photos.");
      if (files.some(f => f.size > MAX_BYTES)) return fail("one of the photos is larger than 20 MB.");
    }

    if (!env.CONVERTER) return fail("the CONVERTER service binding is missing in the Pages project settings.");

    // Sign-in codes work from either path.
    const code = pairingCode(String(caption || ""));
    if (code) {
      return reply((await approvePairing(env, code))
        ? "Approved. You can go back to the admin page."
        : "That sign-in code wasn't found. Get a new one on the admin page.");
    }
    if (/^\s*log\s*-?\s*in[\s:#-]*\d[\d\s]*$/i.test(String(caption || ""))) {
      return reply("The sign-in code should have 6 digits. Nothing was posted.");
    }

    if (!caption) return fail(`the caption is empty. Fields received: ${[...form.keys()].join(", ")}.`);
    if ([caption, tagsRaw, location].some(v => /ask for input/i.test(v))) {
      return fail("a form field contains typed text instead of a variable. Replace it with the 'Provided Input' variable from the matching Ask for Input action.");
    }

    const tags = [...new Set(
      tagsRaw.split(",").map(t => t.replace(/[\[\]\\]/g, "").trim().replace(/^#+/, "").trim().toLowerCase()).filter(Boolean)
    )].slice(0, 10);

    const posts = await getPosts(env);
    const date = localTimestamp();
    if (posts.some(p => p.date === date)) return fail("a post with the same timestamp already exists. Try again.");

    const images = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      if (!detectImage(head)) return fail("unsupported image format. Use HEIC, JPEG, PNG or WebP photos.");

      const converted = await env.CONVERTER.fetch(
        `https://converter.internal/?width=${MAX_WIDTH}&quality=${WEBP_QUALITY}`,
        { method: "POST", body: await file.arrayBuffer() }
      );
      if (!converted.ok) return fail("image conversion failed. " + (await converted.text()).slice(0, 200));
      const webp = new Uint8Array(await converted.arrayBuffer());
      if (detectImage(webp) !== "webp") return fail("the converter Worker did not return a WebP image. Check that its code was pasted and deployed.");

      const path = `images/post_${date.replace(/:/g, "-")}_${i + 1}.webp`;
      await putImage(env, path, webp);
      images.push(path);
    }

    const post = { date, caption, images, image: images[0], tags };
    if (location) post.location = location;

    await savePosts(env, [post, ...posts]);
    // Empty on success, so the Shortcut shows no message.
    return reply("");
  } catch (err) {
    return fail(err.message);
  }
}
