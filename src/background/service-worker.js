/**
 * Background service worker for QR Code Detector extension.
 * Handles: context menus, cross-origin fetch, Safe Browsing,
 * keyboard shortcuts, badge management, and history storage.
 */

import { getTrustLevel, analyzeUrlPatterns } from './safe-browsing.js';

// ── Default Settings ──────────────────────────────────────────────

const DEFAULT_SETTINGS = {
  autoScan: true,
  safeBrowsingApiKey: '',
  maxImagesPerScan: 20,
  historyLimit: 50,
};

// ── Installation & Setup ──────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    await chrome.storage.local.set(DEFAULT_SETTINGS);
    console.log('[QR Detector] Extension installed, defaults set.');
  }

  // Create context menu items
  chrome.contextMenus.create({
    id: 'decode-qr-image',
    title: 'Decode QR Code',
    contexts: ['image'],
  });

  chrome.contextMenus.create({
    id: 'scan-page-qr',
    title: 'Scan Page for QR Codes',
    contexts: ['page'],
  });
});

// ── Context Menu Handling ─────────────────────────────────────────

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === 'decode-qr-image') {
    // Fetch the image via service worker (bypasses CORS) then send to content script
    try {
      const dataUrl = await fetchImageAsDataUrl(info.srcUrl);
      await chrome.tabs.sendMessage(tab.id, {
        action: 'decode-image',
        dataUrl,
        srcUrl: info.srcUrl,
      });
    } catch (err) {
      console.error('[QR Detector] Context menu decode failed:', err);
      await chrome.tabs.sendMessage(tab.id, {
        action: 'decode-error',
        error: 'Failed to fetch image for decoding.',
        srcUrl: info.srcUrl,
      });
    }
  }

  if (info.menuItemId === 'scan-page-qr') {
    await chrome.tabs.sendMessage(tab.id, { action: 'trigger-scan' });
  }
});

// ── Keyboard Shortcut ─────────────────────────────────────────────

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'scan-page') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await chrome.tabs.sendMessage(tab.id, { action: 'trigger-scan' });
    }
  }
});

// ── Message Handling ──────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch((err) => {
    console.error('[QR Detector] Message handler error:', err);
    sendResponse({ error: err.message });
  });
  return true; // Keep the message channel open for async response
});

async function handleMessage(message, sender) {
  switch (message.action) {
    case 'fetch-image':
      return { dataUrl: await fetchImageAsDataUrl(message.url) };

    case 'check-url': {
      const { safeBrowsingApiKey } = await chrome.storage.local.get('safeBrowsingApiKey');
      const trust = await getTrustLevel(message.url, safeBrowsingApiKey);
      return trust;
    }

    case 'analyze-url-patterns':
      return { warnings: analyzeUrlPatterns(message.url) };

    case 'scan-results': {
      // Content script reports QR codes found — update badge
      const count = message.count || 0;
      const tabId = sender.tab?.id;
      if (tabId) {
        await updateBadge(tabId, count);
      }
      return { ok: true };
    }

    case 'save-history':
      return await saveHistoryEntry(message.entry);

    case 'get-history':
      return await getHistory();

    case 'clear-history':
      await chrome.storage.local.set({ history: [] });
      return { ok: true };

    case 'delete-history-entry':
      return await deleteHistoryEntry(message.id);

    case 'get-settings': {
      const settings = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
      return { ...DEFAULT_SETTINGS, ...settings };
    }

    case 'save-settings':
      await chrome.storage.local.set(message.settings);
      return { ok: true };

    default:
      console.warn('[QR Detector] Unknown message action:', message.action);
      return { error: 'Unknown action' };
  }
}

// ── Badge Management ──────────────────────────────────────────────

async function updateBadge(tabId, count) {
  try {
    if (count > 0) {
      await chrome.action.setBadgeText({ text: String(count), tabId });
      await chrome.action.setBadgeBackgroundColor({ color: '#0891b2', tabId });
    } else {
      await chrome.action.setBadgeText({ text: '', tabId });
    }
  } catch (err) {
    console.error('[QR Detector] Badge update failed:', err);
  }
}

// Clear badge on navigation
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    chrome.action.setBadgeText({ text: '', tabId }).catch(() => {});
  }
});

// ── Cross-Origin Image Fetch ──────────────────────────────────────

async function fetchImageAsDataUrl(url) {
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Image fetch failed: ${response.status} ${response.statusText}`);
  }
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to convert image to data URL'));
    reader.readAsDataURL(blob);
  });
}

// ── History Storage ───────────────────────────────────────────────

async function saveHistoryEntry(entry) {
  const { history = [], historyLimit = DEFAULT_SETTINGS.historyLimit } =
    await chrome.storage.local.get(['history', 'historyLimit']);

  // Add to front
  history.unshift({
    ...entry,
    id: entry.id || crypto.randomUUID(),
    timestamp: entry.timestamp || Date.now(),
  });

  // Trim to limit
  if (history.length > historyLimit) {
    history.length = historyLimit;
  }

  await chrome.storage.local.set({ history });
  return { ok: true, id: history[0].id };
}

async function getHistory() {
  const { history = [] } = await chrome.storage.local.get('history');
  return { history };
}

async function deleteHistoryEntry(id) {
  const { history = [] } = await chrome.storage.local.get('history');
  const filtered = history.filter(e => e.id !== id);
  await chrome.storage.local.set({ history: filtered });
  return { ok: true };
}
