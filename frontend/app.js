// ── Config ─────────────────────────────────────────────────────────
// In development this points to the local Functions host.
// deploy.sh replaces the placeholder below with the real Function App URL.
const API_BASE = 'http://localhost:7071/api'; // __API_BASE_PLACEHOLDER__

// ── State ──────────────────────────────────────────────────────────
let currentUserId = localStorage.getItem('azfeed_userId') || crypto.randomUUID();
localStorage.setItem('azfeed_userId', currentUserId);

// ── DOM refs ────────────────────────────────────────────────────────
const usernameInput    = document.getElementById('username-input');
const postContent      = document.getElementById('post-content');
const postBtn          = document.getElementById('post-btn');
const charCount        = document.getElementById('char-count');
const feedEl           = document.getElementById('feed');
const connectionStatus = document.getElementById('connection-status');

// Restore saved username
usernameInput.value = localStorage.getItem('azfeed_username') || '';
usernameInput.addEventListener('input', () => {
  localStorage.setItem('azfeed_username', usernameInput.value.trim());
  updatePostBtn();
});

// ── Compose ──────────────────────────────────────────────────────────
postContent.addEventListener('input', () => {
  const remaining = 280 - postContent.value.length;
  charCount.textContent = remaining;
  charCount.className = 'char-count' + (remaining <= 20 ? ' warn' : '') + (remaining <= 0 ? ' limit' : '');
  updatePostBtn();
});

function updatePostBtn() {
  const name = usernameInput.value.trim();
  const text = postContent.value.trim();
  postBtn.disabled = !name || !text || text.length > 280;
}

postBtn.addEventListener('click', async () => {
  const name    = usernameInput.value.trim();
  const content = postContent.value.trim();
  if (!name || !content) return;

  postBtn.disabled = true;
  try {
    await fetch(`${API_BASE}/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authorName: name, content }),
    });
    postContent.value = '';
    charCount.textContent = '280';
    charCount.className = 'char-count';
  } catch (err) {
    console.error('Failed to post:', err);
    alert('Could not post. Is the API running?');
  } finally {
    updatePostBtn();
  }
});

// ── Feed rendering ───────────────────────────────────────────────────
function timeAgo(isoString) {
  const diff = Date.now() - new Date(isoString).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60)   return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60)   return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24)   return `${h}h`;
  return new Date(isoString).toLocaleDateString();
}

function avatarLetter(name) {
  return (name || '?')[0].toUpperCase();
}

function avatarColor(name) {
  const colors = ['#1d9bf0','#7856ff','#00ba7c','#f5a623','#f91880','#e04e39'];
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) & 0xffffffff;
  return colors[Math.abs(hash) % colors.length];
}

function buildPostCard(post) {
  const liked = post.likedBy && post.likedBy.includes(currentUserId);
  const card  = document.createElement('div');
  card.className = 'post-card';
  card.dataset.id = post.id;

  card.innerHTML = `
    <div class="post-header">
      <div class="avatar" style="background:${avatarColor(post.authorName)}">${avatarLetter(post.authorName)}</div>
      <div class="post-meta">
        <div class="post-author">${escapeHtml(post.authorName)}</div>
        <div class="post-time">${timeAgo(post.timestamp)}</div>
      </div>
    </div>
    <div class="post-content">${escapeHtml(post.content)}</div>
    <div class="post-actions">
      <button class="action-btn like-btn ${liked ? 'liked' : ''}" data-id="${post.id}">
        <span class="icon">${liked ? '❤️' : '🤍'}</span>
        <span class="count like-count">${post.likes || 0}</span>
      </button>
      <button class="action-btn comment-toggle-btn" data-id="${post.id}">
        <span class="icon">💬</span>
        <span class="count comment-count">${(post.comments || []).length}</span>
      </button>
    </div>
    <div class="comments-section" id="comments-${post.id}">
      <div class="comments-list">
        ${(post.comments || []).map(renderComment).join('')}
      </div>
      <div class="comment-form">
        <input type="text" class="comment-input" placeholder="Add a comment…" maxlength="200" />
        <button class="btn btn-ghost btn-sm comment-submit-btn" data-id="${post.id}">Reply</button>
      </div>
    </div>
  `;

  // Like button
  card.querySelector('.like-btn').addEventListener('click', () => toggleLike(post.id, card));

  // Toggle comments
  card.querySelector('.comment-toggle-btn').addEventListener('click', () => {
    const section = card.querySelector('.comments-section');
    section.classList.toggle('open');
  });

  // Submit comment
  card.querySelector('.comment-submit-btn').addEventListener('click', () => submitComment(post.id, card));
  card.querySelector('.comment-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitComment(post.id, card);
  });

  return card;
}

function renderComment(comment) {
  return `
    <div class="comment-item" data-comment-id="${comment.id}">
      <span class="comment-author">${escapeHtml(comment.authorName)}</span>
      <span class="comment-time">${timeAgo(comment.timestamp)}</span>
      <div class="comment-text">${escapeHtml(comment.content)}</div>
    </div>`;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function prependPost(post) {
  const empty = feedEl.querySelector('.empty-feed');
  if (empty) empty.remove();
  feedEl.prepend(buildPostCard(post));
}

function loadFeed(posts) {
  feedEl.innerHTML = '';
  if (!posts || posts.length === 0) {
    feedEl.innerHTML = '<div class="empty-feed">No posts yet. Be the first! 🚀</div>';
    return;
  }
  posts.forEach(post => feedEl.appendChild(buildPostCard(post)));
}

// ── Like / unlike ────────────────────────────────────────────────────
async function toggleLike(postId, card) {
  const btn    = card.querySelector('.like-btn');
  const isLiked = btn.classList.contains('liked');
  const action  = isLiked ? 'unlike' : 'like';

  btn.disabled = true;
  try {
    await fetch(`${API_BASE}/posts/${postId}/like`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUserId, action }),
    });
    // UI update comes via SignalR broadcast
  } catch (err) {
    console.error('Like failed:', err);
  } finally {
    btn.disabled = false;
  }
}

// ── Add comment ──────────────────────────────────────────────────────
async function submitComment(postId, card) {
  const name  = usernameInput.value.trim();
  const input = card.querySelector('.comment-input');
  const text  = input.value.trim();

  if (!name) { alert('Please enter your name at the top first.'); return; }
  if (!text)  return;

  input.disabled = true;
  try {
    await fetch(`${API_BASE}/posts/${postId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authorName: name, content: text }),
    });
    input.value = '';
    // Comment appears via SignalR broadcast
  } catch (err) {
    console.error('Comment failed:', err);
  } finally {
    input.disabled = false;
  }
}

// ── SignalR real-time handlers ────────────────────────────────────────
function onNewPost(post) {
  prependPost(post);
}

function onPostLiked({ postId, likes, likedBy }) {
  const card = feedEl.querySelector(`[data-id="${postId}"]`);
  if (!card) return;
  const liked = likedBy && likedBy.includes(currentUserId);
  const btn   = card.querySelector('.like-btn');
  btn.className = `action-btn like-btn ${liked ? 'liked' : ''}`;
  btn.querySelector('.icon').textContent  = liked ? '❤️' : '🤍';
  btn.querySelector('.like-count').textContent = likes;
}

function onCommentAdded({ postId, comment }) {
  const card = feedEl.querySelector(`[data-id="${postId}"]`);
  if (!card) return;
  const list = card.querySelector('.comments-list');
  list.insertAdjacentHTML('beforeend', renderComment(comment));
  const countEl = card.querySelector('.comment-count');
  countEl.textContent = parseInt(countEl.textContent || '0', 10) + 1;
  // Auto-open comments panel
  card.querySelector('.comments-section').classList.add('open');
}

// ── SignalR connection ────────────────────────────────────────────────
function setStatus(state) {
  connectionStatus.className = `status ${state}`;
  const labels = { connected: '● Connected', disconnected: '● Disconnected', connecting: '● Connecting…' };
  connectionStatus.textContent = labels[state] || state;
}

async function startSignalR() {
  setStatus('connecting');

  let endpoint, accessToken;
  try {
    const res  = await fetch(`${API_BASE}/negotiate`);
    const info = await res.json();
    endpoint    = info.url;
    accessToken = info.accessToken;
  } catch (err) {
    console.error('Negotiate failed:', err);
    setStatus('disconnected');
    setTimeout(startSignalR, 5000);
    return;
  }

  const connection = new signalR.HubConnectionBuilder()
    .withUrl(endpoint, { accessTokenFactory: () => accessToken })
    .withAutomaticReconnect()
    .configureLogging(signalR.LogLevel.Warning)
    .build();

  connection.on('newPost',      onNewPost);
  connection.on('postLiked',    onPostLiked);
  connection.on('commentAdded', onCommentAdded);

  connection.onreconnecting(() => setStatus('connecting'));
  connection.onreconnected(()   => setStatus('connected'));
  connection.onclose(()         => { setStatus('disconnected'); setTimeout(startSignalR, 5000); });

  try {
    await connection.start();
    setStatus('connected');
  } catch (err) {
    console.error('SignalR connection failed:', err);
    setStatus('disconnected');
    setTimeout(startSignalR, 5000);
  }
}

// ── Boot ──────────────────────────────────────────────────────────────
(async function init() {
  // Load initial feed
  try {
    const res   = await fetch(`${API_BASE}/feed`);
    const posts = await res.json();
    loadFeed(posts);
  } catch (err) {
    console.warn('Could not load initial feed:', err);
  }

  // Connect SignalR
  await startSignalR();
})();

