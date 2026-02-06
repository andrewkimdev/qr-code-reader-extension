/**
 * Popup script — manual QR decode tool and page results display.
 */

// ── DOM Elements ─────────────────────────────────────────────────

const dropZoneEl = document.getElementById('drop-zone');
const fileInputEl = document.getElementById('file-input');
const uploadBtnEl = document.getElementById('upload-btn');
const manualResultEl = document.getElementById('manual-result');
const autoScanToggleEl = document.getElementById('auto-scan-toggle');
const pageStatusEl = document.getElementById('page-status');
const pageResultsEl = document.getElementById('page-results');
const historyLinkEl = document.getElementById('history-link');
const optionsLinkEl = document.getElementById('options-link');

// ── Initialization ───────────────────────────────────────────────

async function init() {
  // Load settings
  const settings = await chrome.runtime.sendMessage({ action: 'get-settings' });
  autoScanToggleEl.checked = settings.autoScan !== false;

  // Load current page results
  await loadPageResults();

  // Set up event listeners
  setupDropZone();
  setupToggle();
  setupLinks();
}

// ── Manual Decode (Drop/Paste/Upload) ────────────────────────────

function setupDropZone() {
  // Click to upload
  uploadBtnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInputEl.click();
  });

  dropZoneEl.addEventListener('click', () => {
    fileInputEl.click();
  });

  fileInputEl.addEventListener('change', () => {
    if (fileInputEl.files.length > 0) {
      processFile(fileInputEl.files[0]);
    }
  });

  // Drag and drop
  dropZoneEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZoneEl.classList.add('drag-over');
  });

  dropZoneEl.addEventListener('dragleave', () => {
    dropZoneEl.classList.remove('drag-over');
  });

  dropZoneEl.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZoneEl.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  });

  // Paste from clipboard
  document.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) processFile(file);
        break;
      }
    }
  });
}

async function processFile(file) {
  if (!file.type.startsWith('image/')) {
    showManualError('Please provide an image file.');
    return;
  }

  manualResultEl.hidden = false;
  manualResultEl.innerHTML = '<span class="spinner"></span> Decoding...';

  try {
    const dataUrl = await fileToDataUrl(file);
    const result = await decodeDataUrl(dataUrl);

    if (result) {
      showManualResult(result);
    } else {
      showManualError('No QR code found in this image.');
    }
  } catch (err) {
    showManualError('Failed to decode: ' + err.message);
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

async function decodeDataUrl(dataUrl) {
  // Load the image, draw to canvas, and use QrScanner
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Import QrScanner from the vendored library
        // In popup context, we load it dynamically
        const module = await import(chrome.runtime.getURL('src/lib/qr-scanner.min.js'));
        const QrScanner = module.default;
        QrScanner.WORKER_PATH = chrome.runtime.getURL('src/lib/qr-scanner-worker.min.js');

        const result = await QrScanner.scanImage(canvas, {
          returnDetailedScanResult: true,
        });

        if (result && result.data) {
          const text = result.data;
          const contentType = detectContentType(text);
          resolve({ text, contentType });
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = dataUrl;
  });
}

function detectContentType(text) {
  if (!text) return 'text';
  const trimmed = text.trim();
  try {
    const url = new URL(trimmed);
    if (['http:', 'https:', 'ftp:'].includes(url.protocol)) return 'url';
  } catch { /* not a URL */ }
  if (/^WIFI:/i.test(trimmed)) return 'wifi';
  if (/^BEGIN:VCARD/i.test(trimmed)) return 'vcard';
  if (/^BEGIN:VCALENDAR/i.test(trimmed) || /^BEGIN:VEVENT/i.test(trimmed)) return 'calendar';
  return 'text';
}

async function showManualResult(result) {
  manualResultEl.hidden = false;
  manualResultEl.innerHTML = '';

  const contentEl = document.createElement('div');
  contentEl.className = 'result-content' + (result.contentType === 'url' ? ' url' : '');
  contentEl.textContent = result.text;
  manualResultEl.appendChild(contentEl);

  // Trust check for URLs
  if (result.contentType === 'url') {
    const trustEl = document.createElement('div');
    trustEl.className = 'trust-info unknown';
    trustEl.innerHTML = '<span class="spinner"></span> Checking safety...';
    manualResultEl.appendChild(trustEl);

    try {
      const trust = await chrome.runtime.sendMessage({
        action: 'check-url',
        url: result.text,
      });

      trustEl.className = 'trust-info ' + (trust.level || 'unknown');
      trustEl.innerHTML = '';

      const dot = document.createElement('span');
      dot.className = 'trust-dot trust-' + (trust.level || 'unknown');
      trustEl.appendChild(dot);

      const label = document.createElement('span');
      label.textContent = getTrustLabel(trust.level);
      trustEl.appendChild(label);

      if (trust.noApiKey) {
        const noKeyEl = document.createElement('div');
        noKeyEl.className = 'no-api-key-warning';
        noKeyEl.textContent = 'URL safety checking is disabled. Configure your Safe Browsing API key in settings.';
        manualResultEl.insertBefore(noKeyEl, trustEl.nextSibling);
      }

      // Show warnings
      if (trust.warnings?.length > 0) {
        for (const w of trust.warnings) {
          const warnEl = document.createElement('div');
          warnEl.style.cssText = 'font-size:11px;color:#8a6d00;padding:2px 0;';
          warnEl.textContent = '\u26A0 ' + w;
          manualResultEl.appendChild(warnEl);
        }
      }
    } catch {
      trustEl.className = 'trust-info unknown';
      trustEl.textContent = 'Could not verify URL safety';
    }
  }

  // Actions
  const actionsEl = document.createElement('div');
  actionsEl.className = 'card-actions';

  if (result.contentType === 'url') {
    const openBtn = document.createElement('button');
    openBtn.className = 'btn btn-primary';
    openBtn.textContent = 'Open in New Tab';
    openBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: result.text });
    });
    actionsEl.appendChild(openBtn);
  }

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn';
  copyBtn.textContent = result.contentType === 'url' ? 'Copy URL' : 'Copy Text';
  copyBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(result.text);
    copyBtn.textContent = 'Copied \u2713';
    setTimeout(() => {
      copyBtn.textContent = result.contentType === 'url' ? 'Copy URL' : 'Copy Text';
    }, 2000);
  });
  actionsEl.appendChild(copyBtn);

  manualResultEl.appendChild(actionsEl);

  // Save to history
  chrome.runtime.sendMessage({
    action: 'save-history',
    entry: {
      content: result.text,
      contentType: result.contentType,
      sourceUrl: 'popup:manual-decode',
      sourceTitle: 'Manual Decode',
      timestamp: Date.now(),
    },
  }).catch(() => {});
}

function showManualError(message) {
  manualResultEl.hidden = false;
  manualResultEl.innerHTML = '';
  const errorEl = document.createElement('div');
  errorEl.className = 'error-text';
  errorEl.textContent = message;
  manualResultEl.appendChild(errorEl);
}

function getTrustLabel(level) {
  const labels = {
    green: 'URL appears safe',
    yellow: 'Use caution — suspicious characteristics',
    red: 'URL flagged as dangerous',
    unknown: 'URL safety could not be verified',
  };
  return labels[level] || labels.unknown;
}

// ── Page Results ─────────────────────────────────────────────────

async function loadPageResults() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      pageStatusEl.textContent = 'No active tab.';
      return;
    }

    // Check if we can communicate with the content script
    const response = await chrome.tabs.sendMessage(tab.id, {
      action: 'get-scan-results',
    }).catch(() => null);

    if (!response) {
      pageStatusEl.textContent = 'Scanner not active on this page.';
      return;
    }

    if (response.largePage) {
      pageStatusEl.className = 'status-line warning';
      pageStatusEl.textContent = 'Large page detected. Use manual scan or right-click individual images.';
    } else if (response.totalFound > 0) {
      pageStatusEl.className = 'status-line has-results';
      pageStatusEl.textContent = `Found ${response.totalFound} QR code${response.totalFound > 1 ? 's' : ''} on this page`;
    } else if (!response.autoScanEnabled) {
      pageStatusEl.textContent = 'Auto-scan disabled.';
    } else {
      pageStatusEl.textContent = response.totalScanned > 0
        ? `No QR codes detected (scanned ${response.totalScanned} images)`
        : 'No QR codes detected';
    }

    // Render results
    if (response.results && response.results.length > 0) {
      pageResultsEl.innerHTML = '';
      for (const result of response.results) {
        pageResultsEl.appendChild(createResultItem(result));
      }
    }
  } catch (err) {
    pageStatusEl.textContent = 'Could not connect to page.';
    console.error('[QR Detector] Popup page results error:', err);
  }
}

function createResultItem(result) {
  const item = document.createElement('div');
  item.className = 'result-item';

  // Thumbnail
  const thumb = document.createElement('div');
  thumb.className = 'result-thumb';
  if (result.thumbnail) {
    const img = document.createElement('img');
    img.src = result.thumbnail;
    img.className = 'result-thumb';
    item.appendChild(img);
  } else {
    item.appendChild(thumb);
  }

  // Info
  const info = document.createElement('div');
  info.className = 'result-info';

  const typeEl = document.createElement('div');
  typeEl.className = 'result-type';
  const typeLabels = { url: 'URL', text: 'Text', wifi: 'WiFi', vcard: 'Contact', calendar: 'Event' };
  typeEl.textContent = typeLabels[result.contentType] || 'QR Code';

  const textEl = document.createElement('div');
  textEl.className = 'result-text' + (result.contentType === 'url' ? ' url' : '');
  textEl.textContent = result.text.length > 100 ? result.text.substring(0, 100) + '...' : result.text;

  info.appendChild(typeEl);
  info.appendChild(textEl);
  item.appendChild(info);

  // Actions
  const actions = document.createElement('div');
  actions.className = 'result-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn btn-sm';
  copyBtn.textContent = 'Copy';
  copyBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(result.text);
    copyBtn.textContent = '\u2713';
    setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
  });
  actions.appendChild(copyBtn);

  if (result.contentType === 'url') {
    const openBtn = document.createElement('button');
    openBtn.className = 'btn btn-sm btn-primary';
    openBtn.textContent = 'Open';
    openBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: result.text });
    });
    actions.appendChild(openBtn);
  }

  item.appendChild(actions);
  return item;
}

// ── Auto-Scan Toggle ─────────────────────────────────────────────

function setupToggle() {
  autoScanToggleEl.addEventListener('change', async () => {
    const autoScan = autoScanToggleEl.checked;
    await chrome.runtime.sendMessage({
      action: 'save-settings',
      settings: { autoScan },
    });
  });
}

// ── Links ────────────────────────────────────────────────────────

function setupLinks() {
  historyLinkEl.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL('src/history/history.html') });
  });

  optionsLinkEl.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
}

// ── Start ────────────────────────────────────────────────────────

init().catch(err => {
  console.error('[QR Detector] Popup init error:', err);
});
