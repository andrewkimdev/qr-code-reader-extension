/**
 * Full content display page for long QR code text.
 */

const contentEl = document.getElementById('content');
const copyBtnEl = document.getElementById('copy-btn');

const params = new URLSearchParams(window.location.search);
const text = params.get('text') || '(No content)';

contentEl.textContent = text;

copyBtnEl.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(text);
    copyBtnEl.textContent = 'Copied!';
    setTimeout(() => { copyBtnEl.textContent = 'Copy to Clipboard'; }, 2000);
  } catch {
    copyBtnEl.textContent = 'Failed to copy';
  }
});
