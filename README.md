# OnlyClauds

A joke OnlyFans-style website

## Structure

```
index.html    → main page
style.css     → styles
images/       → photos
```

## How to add a new post

1. Add a photo to `images/` (e.g. `images/new-post.jpg`).
2. Duplicate a `<article class="post">` block in `index.html`.
3. Update the caption, time, and change the placeholder to a real image:

```html
<img src="images/new-post.jpg" alt="description" style="width:100%; border-radius:8px; margin-bottom:12px;">
```

4. Commit and push

## Notes

- Everything is free / no real paywall.
- The subscribe button is a joke.
- Dark mode by default (OnlyFans-like).
- Works on mobile.

