let allPosts = [];
let currentFilter = null;
let openedFromAvatar = false;
let reactionCounts = {};
let allImages = [];

const tipRejections = [
  "Nope. Still free.",
  "Nice try. It's free.",
  "The tip jar is decorative.",
  "I already have coffee. Thanks though.",
  "This is not a real OnlyFans.",
  "Your money is no good here.",
  "Subscribe for free instead."
];

function showSkeletons() {
  const feed = document.getElementById('posts');
  feed.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const sk = document.createElement('div');
    sk.className = 'skeleton';
    sk.innerHTML = `
      <div class="skeleton-header">
        <div class="skeleton-avatar"></div>
        <div class="skeleton-lines">
          <div class="skeleton-line"></div>
          <div class="skeleton-line short"></div>
        </div>
      </div>
      <div class="skeleton-img"></div>
      <div class="skeleton-line"></div>
    `;
    feed.appendChild(sk);
  }
}

async function loadPosts() {
  showSkeletons();
  try {
    const [postsRes, reactionsRes] = await Promise.all([
      fetch('posts.json'),
      fetch('/api/reactions').catch(() => null)
    ]);
    if (!postsRes.ok) throw new Error('Posts unavailable');
    allPosts = await postsRes.json();
    reactionCounts = reactionsRes && reactionsRes.ok ? await reactionsRes.json().catch(() => ({})) : {};
  } catch (err) {
    console.error('Failed to load posts or reactions', err);
    allPosts = [];
    reactionCounts = {};
  }
  renderPosts(allPosts);
  renderTags();
  initAfterPosts();
  updateLastUpdated();
  checkPaidBadge();
}

function timeAgo(dateStr) {
  const now = new Date();
  const then = new Date(dateStr);
  const seconds = Math.floor((now - then) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + (minutes === 1 ? ' minute ago' : ' minutes ago');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return days + ' days ago';
  return then.toLocaleDateString();
}

function updateLastUpdated() {
  if (allPosts.length === 0) return;
  const latest = allPosts.reduce((a, b) => new Date(a.date) > new Date(b.date) ? a : b);
  const el = document.getElementById('last-updated');
  if (el) el.textContent = 'Last updated ' + timeAgo(latest.date);
}

function checkPaidBadge() {
  const badge = document.getElementById('paid-badge');
  if (localStorage.getItem('onlyclauds-paid') === '1') {
    badge.classList.remove('hidden');
  }
}

function getReactionCount(postDate, emoji) {
  return reactionCounts[`${postDate}:${emoji}`] || 0;
}

function renderPosts(posts) {
  const feed = document.getElementById('posts');
  feed.innerHTML = '';
  if (posts.length === 0) {
    feed.innerHTML = '<div class="empty-state">Nothing here. Try a different search or tag.</div>';
    return;
  }
  posts.forEach((post) => {
    const article = document.createElement('article');
    article.className = 'post';
    const tagsHtml = (post.tags || []).map(t => `<span class="tag" data-tag="${t}">#${t}</span>`).join(' ');
    const locationHtml = post.location ? `<span class="location">📍 ${post.location}</span>` : '';

    const emojis = ['❤️', '🔥', '😂', '🚗'];
    const reactionsHtml = emojis.map(emoji => {
      const count = getReactionCount(post.date, emoji);
      return `<button class="react" data-emoji="${emoji}" data-date="${post.date}">${emoji}${count > 0 ? ' ' + count : ''}</button>`;
    }).join('');

    article.innerHTML = `
      <div class="post-header">
        <div class="avatar small"><img src="images/avatar.webp" alt=""></div>
        <div>
          <strong>Claudiu</strong> <span class="verified">✓</span>
          <span class="time" data-date="${post.date}"></span>
        </div>
      </div>
      <p class="caption">${post.caption}</p>
      <img src="${post.image}" alt="${post.caption}" loading="lazy" class="loading">
      <div class="post-meta">
        <div class="post-tags">${tagsHtml}</div>
        ${locationHtml}
      </div>
      <div class="actions">
        ${reactionsHtml}
        <button class="share">🔗</button>
      </div>
    `;
    feed.appendChild(article);
  });

  document.querySelectorAll('.time').forEach(el => {
    const date = el.dataset.date;
    if (date) el.textContent = timeAgo(date);
  });

  document.querySelectorAll('#posts .post > img').forEach(img => {
    if (img.complete) {
      img.classList.remove('loading');
    } else {
      img.addEventListener('load', () => img.classList.remove('loading'));
    }
  });
}

function renderTags() {
  const allTags = [...new Set(allPosts.flatMap(p => p.tags || []))];
  const bar = document.getElementById('tags-bar');
  bar.innerHTML = allTags.map(t => `<button class="tag-filter" data-tag="${t}">#${t}</button>`).join('');
}

function initAfterPosts() {
  allImages = [];
  document.querySelectorAll('#posts .post > img').forEach(img => {
    allImages.push({ src: img.src, alt: img.alt });
  });

  const photosSection = document.getElementById('photos');
  photosSection.innerHTML = '';
  allImages.forEach((imgData, index) => {
    const img = document.createElement('img');
    img.src = imgData.src;
    img.alt = imgData.alt;
    img.loading = 'lazy';
    img.dataset.index = index;
    photosSection.appendChild(img);
  });

  const postCount = document.querySelectorAll('.post').length;
  const stats = document.querySelector('.stats');
  if (stats) {
    stats.innerHTML = `
      <span><strong>${postCount}</strong> posts</span>
      <span><strong>∞</strong> likes</span>
      <span><strong id="sub-count">0</strong> paid subscribers</span>
    `;
    const subKey = 'onlyclauds-subs';
    const savedSubs = parseInt(localStorage.getItem(subKey)) || 0;
    const subEl = document.getElementById('sub-count');
    if (subEl) subEl.textContent = savedSubs;
  }
}

// Event delegation — attached once
document.addEventListener('click', async (e) => {
  // Reactions
  const reactBtn = e.target.closest('.react');
  if (reactBtn) {
    const emoji = reactBtn.dataset.emoji;
    const postDate = reactBtn.dataset.date;
    if (!emoji || !postDate) return;

    const key = `${postDate}:${emoji}`;
    const current = reactionCounts[key] || 0;
    const next = current + 1;

    reactionCounts[key] = next;
    reactBtn.textContent = `${emoji} ${next}`;

    try {
      const res = await fetch('/api/reactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postDate, emoji })
      });
      if (res.ok) {
        const data = await res.json();
        reactionCounts[key] = data.count;
        reactBtn.textContent = `${emoji} ${data.count}`;
      }
    } catch (err) {
      console.error('Failed to save reaction', err);
    }
    return;
  }

  // Share
  const shareBtn = e.target.closest('.share');
  if (shareBtn) {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'OnlyClauds', text: 'Check this out on OnlyClauds', url });
      } catch (err) {}
    } else {
      await navigator.clipboard.writeText(url);
      const original = shareBtn.textContent;
      shareBtn.textContent = 'Copied!';
      setTimeout(() => shareBtn.textContent = original, 1500);
    }
    return;
  }

  // Tags / filters
  const tagEl = e.target.closest('.tag, .tag-filter');
  if (tagEl) {
    const tag = tagEl.dataset.tag;
    if (currentFilter === tag) {
      currentFilter = null;
      renderPosts(allPosts);
    } else {
      currentFilter = tag;
      renderPosts(allPosts.filter(p => (p.tags || []).includes(tag)));
    }
    initAfterPosts();
    return;
  }

  // Post images → lightbox
  const postImg = e.target.closest('#posts .post > img');
  if (postImg) {
    const imgs = [...document.querySelectorAll('#posts .post > img')];
    const index = imgs.indexOf(postImg);
    openLightbox(index);
    return;
  }

  // Photos grid images
  const photoImg = e.target.closest('#photos img');
  if (photoImg) {
    openLightbox(parseInt(photoImg.dataset.index, 10));
    return;
  }
});

// Lightbox helpers (stable)
function openLightbox(index) {
  openedFromAvatar = false;
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const img = allImages[index];
  if (!img) return;

  lightboxImg.src = img.src;
  lightboxImg.alt = img.alt || '';
  lightboxCaption.textContent = img.alt || '';
  lightbox.classList.add('active');

  const showArrows = !document.getElementById('photos').classList.contains('hidden');
  document.querySelector('.lightbox-prev').style.display = showArrows ? '' : 'none';
  document.querySelector('.lightbox-next').style.display = showArrows ? '' : 'none';

  lightbox.dataset.currentIndex = index;
}

function closeLightbox() {
  openedFromAvatar = false;
  document.getElementById('lightbox').classList.remove('active');
}

function showNext() {
  if (document.getElementById('photos').classList.contains('hidden') || openedFromAvatar) return;
  const lightbox = document.getElementById('lightbox');
  let idx = parseInt(lightbox.dataset.currentIndex || '0', 10);
  idx = (idx + 1) % allImages.length;
  openLightbox(idx);
}

function showPrev() {
  if (document.getElementById('photos').classList.contains('hidden') || openedFromAvatar) return;
  const lightbox = document.getElementById('lightbox');
  let idx = parseInt(lightbox.dataset.currentIndex || '0', 10);
  idx = (idx - 1 + allImages.length) % allImages.length;
  openLightbox(idx);
}

// Lightbox controls (attached once)
document.getElementById('lightbox').addEventListener('click', (e) => {
  if (e.target.id === 'lightbox') closeLightbox();
});
document.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
document.querySelector('.lightbox-prev').addEventListener('click', (e) => { e.stopPropagation(); showPrev(); });
document.querySelector('.lightbox-next').addEventListener('click', (e) => { e.stopPropagation(); showNext(); });

document.addEventListener('keydown', (e) => {
  const lightbox = document.getElementById('lightbox');
  if (!lightbox.classList.contains('active')) return;
  if (e.key === 'Escape') closeLightbox();
  else if (!openedFromAvatar && e.key === 'ArrowRight') { e.preventDefault(); showNext(); }
  else if (!openedFromAvatar && e.key === 'ArrowLeft') { e.preventDefault(); showPrev(); }
});

document.getElementById('search').addEventListener('input', (e) => {
  const q = e.target.value.toLowerCase();
  const filtered = allPosts.filter(p => p.caption.toLowerCase().includes(q));
  renderPosts(filtered);
  initAfterPosts();
});

document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement.tagName !== 'INPUT') {
    e.preventDefault();
    document.getElementById('search').focus();
  }
});

const darkToggle = document.getElementById('dark-toggle');
if (localStorage.getItem('dark') === '1') document.body.classList.add('dark');
darkToggle.addEventListener('click', () => {
  document.body.classList.toggle('dark');
  localStorage.setItem('dark', document.body.classList.contains('dark') ? '1' : '0');
  darkToggle.textContent = document.body.classList.contains('dark') ? '☀️ Light' : '🌙 Dark';
});
darkToggle.textContent = document.body.classList.contains('dark') ? '☀️ Light' : '🌙 Dark';

document.getElementById('mobile-dark').addEventListener('click', () => {
  document.body.classList.toggle('dark');
  localStorage.setItem('dark', document.body.classList.contains('dark') ? '1' : '0');
  darkToggle.textContent = document.body.classList.contains('dark') ? '☀️ Light' : '🌙 Dark';
});

document.getElementById('tip-jar').addEventListener('click', () => {
  const msg = tipRejections[Math.floor(Math.random() * tipRejections.length)];
  alert(msg + "\n\n(But thanks for the thought.)");
});

const backBtn = document.getElementById('back-to-top');
window.addEventListener('scroll', () => {
  backBtn.classList.toggle('visible', window.scrollY > 400);
});
backBtn.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

document.querySelectorAll('.nav-link').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    link.classList.add('active');
    const view = link.dataset.view;
    document.getElementById('home-view').classList.toggle('hidden', view !== 'home');
    document.getElementById('about-view').classList.toggle('hidden', view !== 'about');
  });
});

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('posts').classList.add('hidden');
    document.getElementById('photos').classList.add('hidden');
    document.getElementById(tab.dataset.tab).classList.remove('hidden');
  });
});

document.querySelector('.subscribe').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  btn.classList.add('unlocking');
  setTimeout(() => btn.classList.remove('unlocking'), 600);

  const subKey = 'onlyclauds-subs';
  let subs = parseInt(localStorage.getItem(subKey)) || 0;
  subs++;
  localStorage.setItem(subKey, subs);
  document.getElementById('sub-count').textContent = subs;

  localStorage.setItem('onlyclauds-paid', '1');
  checkPaidBadge();

  alert("You're subscribed.\nIt's free. Welcome to OnlyClauds.");
});

document.getElementById('avatar-img').addEventListener('click', () => {
  openLightboxFromSrc('images/avatar.webp', 'Claudiu');
});

function openLightboxFromSrc(src, alt) {
  openedFromAvatar = true;
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  lightboxImg.src = src;
  lightboxImg.alt = alt || '';
  lightboxCaption.textContent = alt || '';
  lightbox.classList.add('active');
  document.querySelector('.lightbox-prev').style.display = 'none';
  document.querySelector('.lightbox-next').style.display = 'none';
}

loadPosts();
