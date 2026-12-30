# OnlyClauds

A joke OnlyFans-style website

## Structure

```
public/
  index.html    → main page
  style.css     → styles
  images/       → photos
functions/
  feed.xml.js   → RSS feed (Pages Function)
  api/post.js   → iOS Shortcut photo upload endpoint
converter/
  worker.js     → WebP converter (separate Cloudflare Worker)
```

## How to add a new post

Share a photo from the iOS Photos app to the **Post To OnlyClauds** shortcut.

Or add it manually:

1. Add webp version of a photo to `images/` (`cwebp -q 80 -resize 1600 0 ~/big-photo.jpg -o images/new-post.webp`).
2. Add an entry at the top of `public/posts.json`:

```json
{
  "date": "2026-12-30T20:00:00",
  "caption": "Caption here",
  "image": "images/new-post.webp",
  "tags": ["iom", "landscape"]
}
```

3. Commit and push

## Notes

- Everything is free / no real paywall.
- The subscribe button is a joke.
- Relative timestamps are calculated on the frontend.
- Works on mobile.
- Deployed on Cloudflare Pages.
