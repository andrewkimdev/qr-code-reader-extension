/**
 * Overlay UI module — Shadow DOM badges and inline decode cards.
 * All injected UI uses Shadow DOM to prevent style conflicts.
 */

/* global QRDecoder */

// eslint-disable-next-line no-var
var QROverlay = (function () {
  'use strict';

  // Track badges to avoid duplicates
  const badgeMap = new WeakMap();

  // Track the currently open card (only one at a time)
  let activeCard = null;

  // ── Styles ───────────────────────────────────────────────────────

  const BADGE_STYLES = `
    :host {
      all: initial;
      position: absolute;
      z-index: 2147483647;
      pointer-events: auto;
    }
    .qr-badge {
      width: 24px;
      height: 24px;
      background: rgba(0, 0, 0, 0.7);
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.2s;
      box-shadow: 0 1px 4px rgba(0,0,0,0.3);
    }
    .qr-badge:hover {
      background: rgba(8, 145, 178, 0.9);
    }
    .qr-badge svg {
      width: 16px;
      height: 16px;
    }
  `;

  const CARD_STYLES = `
    :host {
      all: initial;
      position: absolute;
      z-index: 2147483647;
      pointer-events: auto;
    }
    * {
      box-sizing: border-box;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .qr-card {
      background: white;
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.2), 0 0 0 1px rgba(0,0,0,0.05);
      padding: 12px;
      min-width: 280px;
      max-width: 400px;
      font-size: 13px;
      color: #333;
      line-height: 1.4;
    }
    .qr-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .qr-card-type {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #666;
    }
    .qr-card-close {
      width: 20px;
      height: 20px;
      border: none;
      background: none;
      cursor: pointer;
      color: #999;
      font-size: 18px;
      line-height: 1;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 3px;
    }
    .qr-card-close:hover {
      background: #f0f0f0;
      color: #333;
    }
    .qr-card-content {
      word-break: break-all;
      margin-bottom: 10px;
      padding: 8px;
      background: #f7f7f7;
      border-radius: 4px;
      font-family: monospace;
      font-size: 12px;
      max-height: 120px;
      overflow-y: auto;
    }
    .qr-card-url {
      color: #0066cc;
      text-decoration: none;
    }
    .qr-trust {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;
      padding: 6px 8px;
      border-radius: 4px;
      font-size: 12px;
    }
    .qr-trust-green {
      background: #e6f9e6;
      color: #1a7a1a;
    }
    .qr-trust-yellow {
      background: #fff8e6;
      color: #8a6d00;
    }
    .qr-trust-red {
      background: #ffe6e6;
      color: #cc0000;
    }
    .qr-trust-unknown {
      background: #f0f0f0;
      color: #666;
    }
    .qr-trust-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .qr-trust-green .qr-trust-dot { background: #22c55e; }
    .qr-trust-yellow .qr-trust-dot { background: #eab308; }
    .qr-trust-red .qr-trust-dot { background: #ef4444; }
    .qr-trust-unknown .qr-trust-dot { background: #999; }
    .qr-warnings {
      margin-bottom: 8px;
    }
    .qr-warning-item {
      font-size: 11px;
      color: #8a6d00;
      padding: 2px 0;
    }
    .qr-warning-item::before {
      content: '\\26A0  ';
    }
    .qr-card-actions {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .qr-btn {
      padding: 6px 12px;
      border-radius: 4px;
      border: 1px solid #ddd;
      background: white;
      cursor: pointer;
      font-size: 12px;
      font-family: inherit;
      transition: background 0.15s;
    }
    .qr-btn:hover {
      background: #f0f0f0;
    }
    .qr-btn-primary {
      background: #0891b2;
      color: white;
      border-color: #0891b2;
    }
    .qr-btn-primary:hover {
      background: #0e7490;
    }
    .qr-btn-danger {
      background: #ef4444;
      color: white;
      border-color: #ef4444;
    }
    .qr-btn-danger:hover {
      background: #dc2626;
    }
    .qr-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .qr-interstitial {
      background: #fff5f5;
      border: 1px solid #ef4444;
      border-radius: 4px;
      padding: 10px;
      margin-bottom: 8px;
      font-size: 12px;
      color: #cc0000;
    }
    .qr-wifi-table, .qr-vcard-table {
      width: 100%;
      font-size: 12px;
      margin-bottom: 8px;
    }
    .qr-wifi-table td, .qr-vcard-table td {
      padding: 3px 6px;
    }
    .qr-wifi-table td:first-child, .qr-vcard-table td:first-child {
      font-weight: 600;
      color: #666;
      white-space: nowrap;
      width: 80px;
    }
    .qr-no-api-key {
      font-size: 11px;
      color: #8a6d00;
      background: #fff8e6;
      padding: 6px 8px;
      border-radius: 4px;
      margin-bottom: 8px;
    }
  `;

  // ── Badge SVG icon ───────────────────────────────────────────────

  const QR_ICON_SVG = `<svg viewBox="0 0 16 16" fill="white" xmlns="http://www.w3.org/2000/svg">
    <rect x="1" y="1" width="5" height="5" rx="0.5" fill="none" stroke="white" stroke-width="1.2"/>
    <rect x="2.5" y="2.5" width="2" height="2" rx="0.3" fill="white"/>
    <rect x="10" y="1" width="5" height="5" rx="0.5" fill="none" stroke="white" stroke-width="1.2"/>
    <rect x="11.5" y="2.5" width="2" height="2" rx="0.3" fill="white"/>
    <rect x="1" y="10" width="5" height="5" rx="0.5" fill="none" stroke="white" stroke-width="1.2"/>
    <rect x="2.5" y="11.5" width="2" height="2" rx="0.3" fill="white"/>
    <rect x="10" y="10" width="1.5" height="1.5" fill="white" opacity="0.8"/>
    <rect x="12.5" y="12.5" width="1.5" height="1.5" fill="white" opacity="0.8"/>
    <rect x="10" y="13" width="1.5" height="1.5" fill="white" opacity="0.6"/>
  </svg>`;

  // ── Badge Creation ───────────────────────────────────────────────

  /**
   * Create and attach a badge to an image element.
   * @param {HTMLElement} targetEl - The image element
   * @param {object} decodeResult - The decoded QR data
   * @returns {HTMLElement} The badge host element
   */
  function createBadge(targetEl, decodeResult) {
    // Don't create duplicate badges
    if (badgeMap.has(targetEl)) {
      return badgeMap.get(targetEl);
    }

    const host = document.createElement('div');
    host.setAttribute('data-qr-detector-badge', '');
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = BADGE_STYLES;

    const badge = document.createElement('div');
    badge.className = 'qr-badge';
    badge.innerHTML = QR_ICON_SVG;
    badge.title = 'QR Code detected — click to view';

    badge.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      showCard(targetEl, decodeResult);
    });

    shadow.appendChild(style);
    shadow.appendChild(badge);
    document.body.appendChild(host);

    positionBadge(host, targetEl);
    badgeMap.set(targetEl, host);

    // Re-position on scroll/resize
    const reposition = () => positionBadge(host, targetEl);
    window.addEventListener('scroll', reposition, { passive: true });
    window.addEventListener('resize', reposition, { passive: true });

    return host;
  }

  /**
   * Position a badge at the top-right corner of the target element.
   */
  function positionBadge(host, targetEl) {
    const rect = targetEl.getBoundingClientRect();
    host.style.position = 'absolute';
    host.style.top = (window.scrollY + rect.top + 4) + 'px';
    host.style.left = (window.scrollX + rect.right - 28) + 'px';
    host.style.zIndex = '2147483647';
  }

  // ── Card Creation ────────────────────────────────────────────────

  /**
   * Show an inline decode card near the target element.
   * @param {HTMLElement} targetEl
   * @param {object} decodeResult - { text, contentType, parsed }
   */
  async function showCard(targetEl, decodeResult) {
    // Close any existing card
    closeCard();

    const host = document.createElement('div');
    host.setAttribute('data-qr-detector-card', '');
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = CARD_STYLES;

    const card = document.createElement('div');
    card.className = 'qr-card';

    // Header
    const header = document.createElement('div');
    header.className = 'qr-card-header';

    const typeLabel = document.createElement('span');
    typeLabel.className = 'qr-card-type';
    typeLabel.textContent = getTypeLabel(decodeResult.contentType);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'qr-card-close';
    closeBtn.textContent = '\u00D7';
    closeBtn.addEventListener('click', closeCard);

    header.appendChild(typeLabel);
    header.appendChild(closeBtn);
    card.appendChild(header);

    // Build content based on type
    if (decodeResult.contentType === 'url') {
      await buildUrlCard(card, decodeResult);
    } else if (decodeResult.contentType === 'wifi') {
      buildWifiCard(card, decodeResult);
    } else if (decodeResult.contentType === 'vcard') {
      buildVCardCard(card, decodeResult);
    } else {
      buildTextCard(card, decodeResult);
    }

    shadow.appendChild(style);
    shadow.appendChild(card);
    document.body.appendChild(host);

    // Position the card
    positionCard(host, targetEl);
    activeCard = host;

    // Close on outside click
    setTimeout(() => {
      document.addEventListener('click', handleOutsideClick);
    }, 100);
  }

  function handleOutsideClick(e) {
    if (activeCard && !activeCard.contains(e.target)) {
      closeCard();
    }
  }

  function closeCard() {
    if (activeCard) {
      activeCard.remove();
      activeCard = null;
      document.removeEventListener('click', handleOutsideClick);
    }
  }

  function positionCard(host, targetEl) {
    const rect = targetEl.getBoundingClientRect();
    const cardWidth = 320;

    // Try to position below the image, aligned to its right edge
    let top = window.scrollY + rect.bottom + 8;
    let left = window.scrollX + rect.right - cardWidth;

    // Keep within viewport
    if (left < 10) left = 10;
    if (left + cardWidth > window.innerWidth - 10) {
      left = window.innerWidth - cardWidth - 10;
    }

    // If below viewport, show above
    if (top + 200 > window.scrollY + window.innerHeight) {
      top = window.scrollY + rect.top - 208;
    }

    host.style.position = 'absolute';
    host.style.top = top + 'px';
    host.style.left = left + 'px';
    host.style.zIndex = '2147483647';
  }

  function getTypeLabel(contentType) {
    const labels = {
      url: 'URL',
      text: 'Text',
      wifi: 'WiFi Network',
      vcard: 'Contact Card',
      calendar: 'Calendar Event',
    };
    return labels[contentType] || 'QR Code';
  }

  // ── URL Card ─────────────────────────────────────────────────────

  async function buildUrlCard(card, result) {
    // Content
    const content = document.createElement('div');
    content.className = 'qr-card-content';
    content.textContent = result.text;
    card.appendChild(content);

    // Trust check (async)
    const trustContainer = document.createElement('div');
    trustContainer.className = 'qr-trust qr-trust-unknown';
    trustContainer.innerHTML = '<span class="qr-trust-dot"></span> Checking URL safety...';
    card.appendChild(trustContainer);

    // Warnings container
    const warningsContainer = document.createElement('div');
    warningsContainer.className = 'qr-warnings';
    card.appendChild(warningsContainer);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'qr-card-actions';

    const openBtn = document.createElement('button');
    openBtn.className = 'qr-btn qr-btn-primary';
    openBtn.textContent = 'Open in New Tab';
    openBtn.disabled = true; // Disabled until safety check completes

    const copyBtn = createCopyButton(result.text, 'Copy URL');

    actions.appendChild(openBtn);
    actions.appendChild(copyBtn);
    card.appendChild(actions);

    // Perform safety check
    try {
      const trust = await chrome.runtime.sendMessage({
        action: 'check-url',
        url: result.text,
      });

      // Update trust indicator
      trustContainer.className = 'qr-trust qr-trust-' + (trust.level || 'unknown');
      trustContainer.innerHTML = '';

      const dot = document.createElement('span');
      dot.className = 'qr-trust-dot';
      trustContainer.appendChild(dot);

      const label = document.createElement('span');
      label.textContent = getTrustLabel(trust.level);
      trustContainer.appendChild(label);

      // Show no-API-key warning
      if (trust.noApiKey) {
        const noKey = document.createElement('div');
        noKey.className = 'qr-no-api-key';
        noKey.textContent = 'URL safety checking is disabled. Configure your Safe Browsing API key in extension settings.';
        card.insertBefore(noKey, warningsContainer);
      }

      // Show warnings
      if (trust.warnings && trust.warnings.length > 0) {
        for (const w of trust.warnings) {
          const item = document.createElement('div');
          item.className = 'qr-warning-item';
          item.textContent = w;
          warningsContainer.appendChild(item);
        }
      }

      // Update open button based on trust level
      if (trust.level === 'red') {
        openBtn.remove();
        // Show interstitial
        const interstitial = document.createElement('div');
        interstitial.className = 'qr-interstitial';
        interstitial.innerHTML = '';

        const warnText = document.createElement('div');
        warnText.textContent = 'This URL has been flagged as potentially dangerous. Proceed at your own risk.';
        interstitial.appendChild(warnText);

        const openAnyway = document.createElement('button');
        openAnyway.className = 'qr-btn qr-btn-danger';
        openAnyway.textContent = 'Open anyway';
        openAnyway.style.marginTop = '8px';
        openAnyway.addEventListener('click', () => {
          window.open(result.text, '_blank', 'noopener,noreferrer');
        });
        interstitial.appendChild(openAnyway);
        card.insertBefore(interstitial, actions);
      } else {
        openBtn.disabled = false;
        openBtn.addEventListener('click', () => {
          window.open(result.text, '_blank', 'noopener,noreferrer');
        });
      }
    } catch (err) {
      console.error('[QR Detector] Trust check failed:', err);
      trustContainer.className = 'qr-trust qr-trust-unknown';
      trustContainer.innerHTML = '';

      const dot = document.createElement('span');
      dot.className = 'qr-trust-dot';
      trustContainer.appendChild(dot);

      const label = document.createElement('span');
      label.textContent = 'Could not verify URL safety';
      trustContainer.appendChild(label);

      openBtn.disabled = false;
      openBtn.addEventListener('click', () => {
        window.open(result.text, '_blank', 'noopener,noreferrer');
      });
    }

    // Save to history
    saveToHistory(result);
  }

  function getTrustLabel(level) {
    const labels = {
      green: 'URL appears safe',
      yellow: 'URL has suspicious characteristics — use caution',
      red: 'URL flagged as dangerous',
      unknown: 'URL safety could not be verified',
    };
    return labels[level] || labels.unknown;
  }

  // ── WiFi Card ────────────────────────────────────────────────────

  function buildWifiCard(card, result) {
    const wifi = result.parsed || QRDecoder.parseWifiConfig(result.text);

    const table = document.createElement('table');
    table.className = 'qr-wifi-table';
    table.innerHTML = `
      <tr><td>Network</td><td>${escapeHtml(wifi.ssid)}</td></tr>
      <tr><td>Security</td><td>${escapeHtml(wifi.security || 'Open')}</td></tr>
      <tr><td>Password</td><td>${escapeHtml(wifi.password || '(none)')}</td></tr>
      ${wifi.hidden ? '<tr><td>Hidden</td><td>Yes</td></tr>' : ''}
    `;
    card.appendChild(table);

    const actions = document.createElement('div');
    actions.className = 'qr-card-actions';

    if (wifi.password) {
      actions.appendChild(createCopyButton(wifi.password, 'Copy Password'));
    }
    actions.appendChild(createCopyButton(wifi.ssid, 'Copy SSID'));

    card.appendChild(actions);
    saveToHistory(result);
  }

  // ── vCard Card ───────────────────────────────────────────────────

  function buildVCardCard(card, result) {
    const vc = result.parsed || QRDecoder.parseVCard(result.text);

    const table = document.createElement('table');
    table.className = 'qr-vcard-table';

    let html = '';
    if (vc.name) html += `<tr><td>Name</td><td>${escapeHtml(vc.name)}</td></tr>`;
    if (vc.phone) html += `<tr><td>Phone</td><td>${escapeHtml(vc.phone)}</td></tr>`;
    if (vc.email) html += `<tr><td>Email</td><td>${escapeHtml(vc.email)}</td></tr>`;
    if (vc.org) html += `<tr><td>Org</td><td>${escapeHtml(vc.org)}</td></tr>`;
    if (vc.url) html += `<tr><td>URL</td><td>${escapeHtml(vc.url)}</td></tr>`;

    table.innerHTML = html;
    card.appendChild(table);

    const actions = document.createElement('div');
    actions.className = 'qr-card-actions';

    // Download .vcf
    const downloadBtn = document.createElement('button');
    downloadBtn.className = 'qr-btn qr-btn-primary';
    downloadBtn.textContent = 'Download .vcf';
    downloadBtn.addEventListener('click', () => {
      const blob = new Blob([result.text], { type: 'text/vcard' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (vc.name || 'contact') + '.vcf';
      a.click();
      URL.revokeObjectURL(url);
    });

    actions.appendChild(downloadBtn);
    actions.appendChild(createCopyButton(result.text, 'Copy vCard'));
    card.appendChild(actions);
    saveToHistory(result);
  }

  // ── Text Card ────────────────────────────────────────────────────

  function buildTextCard(card, result) {
    const content = document.createElement('div');
    content.className = 'qr-card-content';

    if (result.text.length > 500) {
      content.textContent = result.text.substring(0, 500) + '...';
    } else {
      content.textContent = result.text;
    }
    card.appendChild(content);

    const actions = document.createElement('div');
    actions.className = 'qr-card-actions';

    if (result.text.length > 500) {
      const viewFullBtn = document.createElement('button');
      viewFullBtn.className = 'qr-btn qr-btn-primary';
      viewFullBtn.textContent = 'View Full Content';
      viewFullBtn.addEventListener('click', () => {
        const url = chrome.runtime.getURL('src/display/display.html') +
          '?text=' + encodeURIComponent(result.text);
        window.open(url, '_blank');
      });
      actions.appendChild(viewFullBtn);
    }

    actions.appendChild(createCopyButton(result.text, 'Copy Text'));
    card.appendChild(actions);
    saveToHistory(result);
  }

  // ── Helpers ──────────────────────────────────────────────────────

  function createCopyButton(text, label) {
    const btn = document.createElement('button');
    btn.className = 'qr-btn';
    btn.textContent = label;
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(text);
        const original = btn.textContent;
        btn.textContent = 'Copied \u2713';
        setTimeout(() => { btn.textContent = original; }, 2000);
      } catch {
        // Fallback: textarea copy
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
        const original = btn.textContent;
        btn.textContent = 'Copied \u2713';
        setTimeout(() => { btn.textContent = original; }, 2000);
      }
    });
    return btn;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function saveToHistory(result) {
    chrome.runtime.sendMessage({
      action: 'save-history',
      entry: {
        content: result.text,
        contentType: result.contentType,
        sourceUrl: window.location.href,
        sourceTitle: document.title,
        timestamp: Date.now(),
        thumbnail: null, // Populated by caller if available
      },
    }).catch(() => {
      // History save is best-effort
    });
  }

  /**
   * Show a card directly (for context menu / external triggers).
   * Creates a temporary anchor element at the specified position.
   */
  function showCardAtPosition(result, x, y) {
    closeCard();

    // Create an invisible anchor for positioning
    const anchor = document.createElement('div');
    anchor.style.cssText = `position:absolute;top:${y}px;left:${x}px;width:1px;height:1px;`;
    document.body.appendChild(anchor);

    // Reuse showCard positioning
    showCard(anchor, result).then(() => {
      anchor.remove();
    });
  }

  /**
   * Remove all badges and cards from the page.
   */
  function cleanup() {
    closeCard();
    document.querySelectorAll('[data-qr-detector-badge]').forEach(el => el.remove());
  }

  return {
    createBadge,
    showCard,
    showCardAtPosition,
    closeCard,
    cleanup,
  };
})();
