// Load and render posts
async function loadPosts() {
  const res = await fetch('posts.json');
  const posts = await res.json();
  const feed = document.getElementById('posts');

  posts.forEach(post => {
    const article = document.createElement('article');
    article.className = 'post';
    article.innerHTML = `
      <div class="post-header">
        <div class="avatar small">C</div>
        <div>
          <strong>Claudiu</strong> <span class="verified">✓</span>
          <span class="time" data-date="${post.date}"></span>
        </div>
      </div>
      <p class="caption">${post.caption}</p>
      <img src="${post.image}" alt="${post.caption}">
      <div class="actions">
        <button>❤️ ${post.likes || 0}</button>
        <button class="share">🔗</button>
      </div>
    `;
    feed.appendChild(article);
  });

  // Update relative times
  document.querySelectorAll('.time').forEach(el => {
    const date = el.dataset.date;
    if (date) el.textContent = timeAgo(date);
  });

  // Re-bind everything that depends on posts existing
  initAfterPosts();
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

function initAfterPosts() {
  // Collect images for lightbox + photos grid
  const allImages = [];
  document.querySelectorAll('#posts img').forEach(img => {
    allImages.push({ src: img.src, alt: img.alt });
  });

  const photosSection = document.getElementById('photos');
  photosSection.innerHTML = '';
  allImages.forEach((imgData, index) => {
    const img = document.createElement('img');
    img.src = imgData.src;
    img.alt = imgData.alt;
    img.dataset.index = index;
    photosSection.appendChild(img);
  });

  // Lightbox setup (same as before)
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  let currentIndex = 0;

  function isPhotosTabActive() {
    return !document.getElementById('photos').classList.contains('hidden');
  }

  function openLightbox(index) {
    currentIndex = index;
    const img = allImages[currentIndex];
    lightboxImg.src = img.src;
    lightboxImg.alt = img.alt || '';
    lightbox.classList.add('active');
  }

  function closeLightbox() {
    lightbox.classList.remove('active');
  }

  function showNext() {
    if (!isPhotosTabActive()) return;
    currentIndex = (currentIndex + 1) % allImages.length;
    openLightbox(currentIndex);
  }

  function showPrev() {
    if (!isPhotosTabActive()) return;
    currentIndex = (currentIndex - 1 + allImages.length) % allImages.length;
    openLightbox(currentIndex);
  }

  document.querySelectorAll('#posts img').forEach((img, index) => {
    img.addEventListener('click', () => openLightbox(index));
  });

  document.querySelectorAll('#photos img').forEach(img => {
    img.addEventListener('click', () => openLightbox(parseInt(img.dataset.index)));
  });

  lightbox.addEventListener('click', closeLightbox);
  document.querySelector('.lightbox-close').addEventListener('click', closeLightbox);

  document.addEventListener('keydown', (e) => {
    if (!lightbox.classList.contains('active')) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowRight') { e.preventDefault(); showNext(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); showPrev(); }
  });

  // Post count
  const postCount = document.querySelectorAll('.post').length;
  document.querySelector('.stats').innerHTML = `
    <span><strong>${postCount}</strong> posts</span>
    <span><strong>∞</strong> likes</span>
    <span><strong id="sub-count">0</strong> paid subscribers</span>
  `;

  // Restore subscriber count
  const subKey = 'onlyclauds-subs';
  const savedSubs = parseInt(localStorage.getItem(subKey)) || 0;
  document.getElementById('sub-count').textContent = savedSubs;

  // Likes
  document.querySelectorAll('.actions button').forEach((btn, index) => {
    if (!btn.textContent.includes('❤️')) return;
    const key = 'like-' + index;
    let count = parseInt(localStorage.getItem(key)) || parseInt(btn.textContent.match(/\d+/)?.[0] || 0);
    btn.textContent = `❤️ ${count}`;
    btn.addEventListener('click', () => {
      count++;
      localStorage.setItem(key, count);
      btn.textContent = `❤️ ${count}`;
    });
  });

  // Share
  document.querySelectorAll('.share').forEach(btn => {
    btn.addEventListener('click', async () => {
      const url = window.location.href;
      if (navigator.share) {
        try {
          await navigator.share({ title: 'OnlyClauds', text: 'Check this out on OnlyClauds', url });
        } catch (err) {}
      } else {
        await navigator.clipboard.writeText(url);
        const original = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => btn.textContent = original, 1500);
      }
    });
  });
}

// Start
loadPosts();

// Sidebar navigation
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

// Tabs
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');

    document.getElementById('posts').classList.add('hidden');
    document.getElementById('photos').classList.add('hidden');

    document.getElementById(tab.dataset.tab).classList.remove('hidden');
  });
});

// Subscribe button
document.querySelector('.subscribe').addEventListener('click', () => {
  const subKey = 'onlyclauds-subs';
  let subs = parseInt(localStorage.getItem(subKey)) || 0;
  subs++;
  localStorage.setItem(subKey, subs);
  document.getElementById('sub-count').textContent = subs;
  alert("You're subscribed.\nIt's free. Welcome to OnlyClauds.");
});
