let allPosts = [];
let reactionCounts = {};
// Only post images go in here; the avatar is shown separately.
let postImages = [];
let currentIndex = -1; // -1 when the avatar is open
const searchInput = document.getElementById('search');

function imagesOf(post) {
  if (Array.isArray(post.images) && post.images.length) return post.images;
  if (post.image) return [post.image];
  return [];
}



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
  applySearch();
  updateStats();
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
    feed.innerHTML = '<div class="empty-state">Nothing here. Try a different search.</div>';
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

    const imgs = imagesOf(post);
    let mediaHtml;
    if (imgs.length <= 1) {
      mediaHtml = `<img src="${imgs[0] || ''}" alt="${post.caption}" loading="lazy" class="loading">`;
    } else {
      mediaHtml = `<div class="carousel" data-index="0" data-count="${imgs.length}">
        <button class="carousel-prev" aria-label="Previous photo">‹</button>
        <button class="carousel-next" aria-label="Next photo">›</button>
        <div class="carousel-track">
          ${imgs.map((src, i) => `<img src="${src}" alt="${post.caption}" loading="${i === 0 ? 'eager' : 'lazy'}" class="loading" data-i="${i}">`).join('')}
        </div>
        <div class="carousel-dots">${imgs.map((_, i) => `<span class="${i === 0 ? 'active' : ''}"></span>`).join('')}</div>
      </div>`;
    }

    article.innerHTML = `
      <div class="post-header">
        <div class="avatar small"><img src="images/avatar.webp" alt=""></div>
        <div>
          <strong>Claudiu</strong> <span class="verified">✓</span>
          <span class="time" data-date="${post.date}"></span>
        </div>
      </div>
      <p class="caption">${post.caption}</p>
${mediaHtml}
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

  document.querySelectorAll('#posts .post > img, #posts .carousel img').forEach(img => {
    if (img.complete) {
      img.classList.remove('loading');
    } else {
      img.addEventListener('load', () => img.classList.remove('loading'));
    }
  });
}

function matchesSearch(post, query) {
  const tags = (post.tags || []).map(t => t.toLowerCase());
  const text = [post.caption, post.location || '', ...tags].join(' ').toLowerCase();
  return query.split(/\s+/).every(term => {
    if (term.startsWith('#')) return tags.some(t => t.startsWith(term.slice(1)));
    return text.includes(term);
  });
}

function applySearch() {
  const query = searchInput.value.trim().toLowerCase();
  const posts = query ? allPosts.filter(p => matchesSearch(p, query)) : allPosts;
  renderPosts(posts);
  postImages = posts.flatMap(p => imagesOf(p).map(src => ({ src, alt: p.caption })));
}

function updateStats() {
  const postCount = allPosts.length;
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

  // Tapping a tag searches for it; tapping it again clears the search.
  const tagEl = e.target.closest('.tag');
  if (tagEl) {
    const term = '#' + tagEl.dataset.tag;
    searchInput.value = searchInput.value.trim().toLowerCase() === term.toLowerCase() ? '' : term;
    applySearch();
    return;
  }

  // Carousel arrows step the in-post carousel, not the lightbox.
  const arrow = e.target.closest('.carousel-prev, .carousel-next');
  if (arrow) {
    e.stopPropagation();
    const car = arrow.closest('.carousel');
    const dir = arrow.classList.contains('carousel-next') ? 1 : -1;
    const count = parseInt(car.dataset.count, 10);
    let idx = parseInt(car.dataset.index, 10) + dir;
    idx = Math.max(0, Math.min(count - 1, idx));
    car.dataset.index = idx;
    car.querySelector('.carousel-track').style.transform = `translateX(-${idx * 100}%)`;
    car.querySelectorAll('.carousel-dots span').forEach((d, i) => d.classList.toggle('active', i === idx));
    return;
  }

  // Post images → lightbox. Find the matching entry in the flat list.
  const postImg = e.target.closest('#posts .post > img, #posts .carousel img');
  if (postImg) {
    const src = postImg.getAttribute('src');
    const idx = postImages.findIndex(img => img.src === src);
    if (idx >= 0) openLightbox(idx);
  }
});

// Lightbox
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaption = document.getElementById('lightbox-caption');

function showInLightbox(src, caption, canNavigate) {
  lightboxImg.src = src;
  lightboxImg.alt = caption || '';
  lightboxCaption.textContent = caption || '';
  lightbox.classList.toggle('single', !canNavigate);
  lightbox.classList.add('active');
}

function openLightbox(index) {
  const img = postImages[index];
  if (!img) return;
  currentIndex = index;
  showInLightbox(img.src, img.alt, postImages.length > 1);
}

function openAvatar() {
  currentIndex = -1;
  showInLightbox('images/avatar.webp', 'Claudiu', false);
}

function closeLightbox() {
  currentIndex = -1;
  lightbox.classList.remove('active');
}

function stepLightbox(step) {
  if (currentIndex < 0 || postImages.length < 2) return;
  openLightbox((currentIndex + step + postImages.length) % postImages.length);
}

lightbox.addEventListener('click', (e) => {
  if (e.target === lightbox) closeLightbox();
});
document.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
document.querySelector('.lightbox-prev').addEventListener('click', () => stepLightbox(-1));
document.querySelector('.lightbox-next').addEventListener('click', () => stepLightbox(1));

document.addEventListener('keydown', (e) => {
  if (!lightbox.classList.contains('active')) return;
  if (e.key === 'Escape') closeLightbox();
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
});

let touchStart = null;
lightbox.addEventListener('touchstart', (e) => {
  touchStart = e.touches.length === 1 ? e.touches[0] : null;
}, { passive: true });
lightbox.addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.clientX;
  const dy = e.changedTouches[0].clientY - touchStart.clientY;
  touchStart = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepLightbox(dx < 0 ? 1 : -1);
});


// In-post carousel swipe (Instagram-style)
document.addEventListener('touchstart', (e) => {
  const car = e.target.closest('.carousel');
  if (!car || e.touches.length !== 1) return;
  car._tx = e.touches[0].clientX;
  car._ty = e.touches[0].clientY;
  car._swiped = false;
}, { passive: true });

document.addEventListener('touchend', (e) => {
  const car = e.target.closest('.carousel');
  if (!car || car._tx == null) return;
  const dx = e.changedTouches[0].clientX - car._tx;
  const dy = e.changedTouches[0].clientY - car._ty;
  car._tx = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    car._swiped = true;
    const dir = dx < 0 ? 1 : -1;
    const count = parseInt(car.dataset.count, 10);
    let idx = parseInt(car.dataset.index, 10) + dir;
    idx = Math.max(0, Math.min(count - 1, idx));
    car.dataset.index = idx;
    car.querySelector('.carousel-track').style.transform = `translateX(-${idx * 100}%)`;
    car.querySelectorAll('.carousel-dots span').forEach((d, i) => d.classList.toggle('active', i === idx));
  }
});

// Prevent click from opening lightbox if we just swiped
document.addEventListener('click', (e) => {
  const car = e.target.closest('.carousel');
  if (car && car._swiped) {
    e.stopPropagation();
    car._swiped = false;
  }
}, true);

searchInput.addEventListener('input', applySearch);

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

document.getElementById('avatar-img').addEventListener('click', openAvatar);

loadPosts();
