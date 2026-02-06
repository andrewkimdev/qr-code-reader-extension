/**
 * Options page — extension settings.
 */

const formEl = document.getElementById('settings-form');
const autoScanEl = document.getElementById('auto-scan');
const apiKeyEl = document.getElementById('api-key');
const maxImagesEl = document.getElementById('max-images');
const maxImagesValueEl = document.getElementById('max-images-value');
const historyLimitEl = document.getElementById('history-limit');
const historyLimitValueEl = document.getElementById('history-limit-value');
const saveStatusEl = document.getElementById('save-status');

async function init() {
  // Load current settings
  const settings = await chrome.runtime.sendMessage({ action: 'get-settings' });

  autoScanEl.checked = settings.autoScan !== false;
  apiKeyEl.value = settings.safeBrowsingApiKey || '';
  maxImagesEl.value = settings.maxImagesPerScan || 20;
  maxImagesValueEl.textContent = maxImagesEl.value;
  historyLimitEl.value = settings.historyLimit || 50;
  historyLimitValueEl.textContent = historyLimitEl.value;

  // Range value displays
  maxImagesEl.addEventListener('input', () => {
    maxImagesValueEl.textContent = maxImagesEl.value;
  });

  historyLimitEl.addEventListener('input', () => {
    historyLimitValueEl.textContent = historyLimitEl.value;
  });

  // Save
  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveSettings();
  });
}

async function saveSettings() {
  const settings = {
    autoScan: autoScanEl.checked,
    safeBrowsingApiKey: apiKeyEl.value.trim(),
    maxImagesPerScan: parseInt(maxImagesEl.value, 10),
    historyLimit: parseInt(historyLimitEl.value, 10),
  };

  try {
    await chrome.runtime.sendMessage({ action: 'save-settings', settings });
    saveStatusEl.textContent = 'Settings saved!';
    setTimeout(() => { saveStatusEl.textContent = ''; }, 3000);
  } catch (err) {
    saveStatusEl.textContent = 'Failed to save.';
    saveStatusEl.style.color = '#ef4444';
    console.error('[QR Detector] Save settings error:', err);
  }
}

init().catch(console.error);
