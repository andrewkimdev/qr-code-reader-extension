/**
 * History page — displays decoded QR code history.
 */

const historyListEl = document.getElementById('history-list');
const searchInputEl = document.getElementById('search-input');
const clearAllBtnEl = document.getElementById('clear-all-btn');

let allEntries = [];

async function init() {
  await loadHistory();

  searchInputEl.addEventListener('input', () => {
    renderHistory(filterEntries(searchInputEl.value));
  });

  clearAllBtnEl.addEventListener('click', async () => {
    if (confirm('Clear all decode history?')) {
      await chrome.runtime.sendMessage({ action: 'clear-history' });
      allEntries = [];
      renderHistory([]);
    }
  });
}

async function loadHistory() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'get-history' });
    allEntries = response.history || [];
    renderHistory(allEntries);
  } catch (err) {
    historyListEl.innerHTML = '<p class="empty-state">Failed to load history.</p>';
    console.error('[QR Detector] History load error:', err);
  }
}

function filterEntries(query) {
  if (!query) return allEntries;
  const q = query.toLowerCase();
  return allEntries.filter(e =>
    e.content.toLowerCase().includes(q) ||
    (e.sourceTitle || '').toLowerCase().includes(q) ||
    (e.sourceUrl || '').toLowerCase().includes(q)
  );
}

function renderHistory(entries) {
  historyListEl.innerHTML = '';

  if (entries.length === 0) {
    historyListEl.innerHTML = '<p class="empty-state">No history entries found.</p>';
    return;
  }

  for (const entry of entries) {
    historyListEl.appendChild(createEntryEl(entry));
  }
}

function createEntryEl(entry) {
  const el = document.createElement('div');
  el.className = 'history-entry';

  // Thumbnail
  if (entry.thumbnail) {
    const img = document.createElement('img');
    img.src = entry.thumbnail;
    img.className = 'entry-thumb';
    el.appendChild(img);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'entry-thumb';
    el.appendChild(placeholder);
  }

  // Body
  const body = document.createElement('div');
  body.className = 'entry-body';

  // Meta
  const meta = document.createElement('div');
  meta.className = 'entry-meta';

  const typeEl = document.createElement('span');
  typeEl.className = 'entry-type';
  const typeLabels = { url: 'URL', text: 'Text', wifi: 'WiFi', vcard: 'Contact', calendar: 'Event' };
  typeEl.textContent = typeLabels[entry.contentType] || 'QR';
  meta.appendChild(typeEl);

  const timeEl = document.createElement('span');
  timeEl.className = 'entry-time';
  timeEl.textContent = formatTime(entry.timestamp);
  meta.appendChild(timeEl);

  body.appendChild(meta);

  // Content
  const content = document.createElement('div');
  content.className = 'entry-content' + (entry.contentType === 'url' ? ' url' : '');
  content.textContent = entry.content.length > 200
    ? entry.content.substring(0, 200) + '...'
    : entry.content;
  body.appendChild(content);

  // Source
  if (entry.sourceUrl && entry.sourceUrl !== 'popup:manual-decode') {
    const source = document.createElement('div');
    source.className = 'entry-source';
    source.textContent = 'From: ' + (entry.sourceTitle || entry.sourceUrl);
    body.appendChild(source);
  }

  el.appendChild(body);

  // Actions
  const actions = document.createElement('div');
  actions.className = 'entry-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn btn-sm';
  copyBtn.textContent = 'Copy';
  copyBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(entry.content);
    copyBtn.textContent = '\u2713';
    setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
  });
  actions.appendChild(copyBtn);

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'btn btn-sm';
  deleteBtn.textContent = '\u00D7';
  deleteBtn.title = 'Delete';
  deleteBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({
      action: 'delete-history-entry',
      id: entry.id,
    });
    allEntries = allEntries.filter(e => e.id !== entry.id);
    renderHistory(filterEntries(searchInputEl.value));
  });
  actions.appendChild(deleteBtn);

  el.appendChild(actions);
  return el;
}

function formatTime(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMs / 3600000);
  const diffDay = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

init().catch(console.error);
