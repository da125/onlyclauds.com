# OnlyClauds

A joke OnlyFans-style website

## Structure

```
public/
  index.html    → main page
  admin.html    → admin page for deleting posts
  style.css     → styles
  script.js     → frontend
  images/       → avatar and cover
functions/
  posts.json.js → list of posts
  images/       → serves post images from KV
  feed.xml.js   → RSS feed
  p/            → link previews for shared posts
  api/          → upload, reactions, sign-in and admin endpoints
lib/            → shared storage and auth code
converter/
  worker.js     → WebP converter (separate Cloudflare Worker)
```

## Managing posts

- Add: share a photo from the iOS Photos app to the **Post To OnlyClauds** shortcut.
- Delete: open `/admin`. To sign in, get a code there and send it as the caption
  (`login 123456`) through the post shortcut. Nothing is posted.

Posts and their images are stored in Cloudflare KV, not in this repo. Deleted posts cannot be recovered.

## Cloudflare setup

- `POST_SECRET`: secret shared with the iOS Shortcuts. Changing it signs out all admin sessions.
- `POSTS`: KV namespace for posts and images.
- `REACTIONS`: KV namespace for reaction counts.
- `CONVERTER`: service binding to the converter Worker.

Image quality and size are set at the top of `functions/api/post.js`.

## Notes

- Everything is free / no real paywall.
- The subscribe button is a joke.
- Relative timestamps are calculated on the frontend.
- Works on mobile.
- Deployed on Cloudflare Pages.
