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
```

## How to add a new post

1. Add a photo to `images/` (e.g. `images/new-post.jpg`).
2. Add an entry at the top of `public/posts.json`:

```json
{
  "date": "2026-12-30T20:00:00",
  "caption": "Your caption here",
  "image": "images/new-post.jpg",
  "likes": 0
}
```

3. Commit and push

## Notes

- Everything is free / no real paywall.
- The subscribe button is a joke.
- Relative timestamps are calculated on the frontend.
- Works on mobile.
- Deployed on Cloudflare Pages.
