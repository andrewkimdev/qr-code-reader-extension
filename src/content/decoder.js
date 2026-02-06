/**
 * QR Code decoder module.
 * Handles canvas operations and QR decoding via qr-scanner library.
 * Loaded as a content script (classic, not module).
 *
 * qr-scanner.min.js is loaded before this file (see manifest content_scripts).
 * It exposes the QrScanner class globally.
 */

/* global QrScanner */

// eslint-disable-next-line no-var
var QRDecoder = (function () {
  'use strict';

  const MIN_IMAGE_SIZE = 50;
  const WORKER_PATH = 'src/lib/qr-scanner-worker.min.js';

  // Set the worker path for qr-scanner
  if (typeof QrScanner !== 'undefined') {
    QrScanner.WORKER_PATH = chrome.runtime.getURL(WORKER_PATH);
  }

  /**
   * Determine content type from decoded string.
   * @param {string} text
   * @returns {'url'|'wifi'|'vcard'|'calendar'|'text'}
   */
  function detectContentType(text) {
    if (!text) return 'text';

    const trimmed = text.trim();

    // URL detection
    try {
      const url = new URL(trimmed);
      if (['http:', 'https:', 'ftp:'].includes(url.protocol)) {
        return 'url';
      }
    } catch {
      // Not a URL
    }

    // WiFi config: WIFI:T:WPA;S:MyNetwork;P:MyPassword;;
    if (/^WIFI:/i.test(trimmed)) return 'wifi';

    // vCard
    if (/^BEGIN:VCARD/i.test(trimmed)) return 'vcard';

    // Calendar event
    if (/^BEGIN:VCALENDAR/i.test(trimmed) || /^BEGIN:VEVENT/i.test(trimmed)) {
      return 'calendar';
    }

    return 'text';
  }

  /**
   * Parse WiFi config string.
   * Format: WIFI:T:<auth>;S:<ssid>;P:<password>;H:<hidden>;;
   * @param {string} text
   * @returns {object}
   */
  function parseWifiConfig(text) {
    const result = { ssid: '', password: '', security: '', hidden: false };
    const match = text.match(/^WIFI:(.*?);;?\s*$/i);
    if (!match) return result;

    const fields = match[1];
    const tMatch = fields.match(/T:([^;]*)/);
    const sMatch = fields.match(/S:([^;]*)/);
    const pMatch = fields.match(/P:([^;]*)/);
    const hMatch = fields.match(/H:([^;]*)/);

    if (tMatch) result.security = tMatch[1];
    if (sMatch) result.ssid = sMatch[1];
    if (pMatch) result.password = pMatch[1];
    if (hMatch) result.hidden = hMatch[1].toLowerCase() === 'true';

    return result;
  }

  /**
   * Parse vCard text into a structured object.
   * @param {string} text
   * @returns {object}
   */
  function parseVCard(text) {
    const result = { name: '', phone: '', email: '', org: '', url: '', raw: text };
    const lines = text.split(/\r?\n/);

    for (const line of lines) {
      if (line.startsWith('FN:')) result.name = line.slice(3);
      else if (line.startsWith('TEL') && line.includes(':')) {
        result.phone = line.split(':').pop();
      } else if (line.startsWith('EMAIL') && line.includes(':')) {
        result.email = line.split(':').pop();
      } else if (line.startsWith('ORG:')) result.org = line.slice(4);
      else if (line.startsWith('URL:')) result.url = line.slice(4);
    }

    return result;
  }

  /**
   * Check if an image element is large enough to potentially contain a QR code.
   * @param {HTMLElement} el
   * @returns {boolean}
   */
  function isLargeEnough(el) {
    const rect = el.getBoundingClientRect();
    return rect.width >= MIN_IMAGE_SIZE && rect.height >= MIN_IMAGE_SIZE;
  }

  /**
   * Create an offscreen canvas and draw an image onto it.
   * Returns the canvas or null if the image can't be drawn.
   * @param {HTMLImageElement|HTMLCanvasElement} source
   * @returns {HTMLCanvasElement|null}
   */
  function drawToCanvas(source) {
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      if (source instanceof HTMLCanvasElement) {
        canvas.width = source.width;
        canvas.height = source.height;
        ctx.drawImage(source, 0, 0);
      } else if (source instanceof HTMLImageElement) {
        canvas.width = source.naturalWidth || source.width;
        canvas.height = source.naturalHeight || source.height;
        ctx.drawImage(source, 0, 0);
      } else {
        return null;
      }

      // Test for tainted canvas by trying to read pixels
      ctx.getImageData(0, 0, 1, 1);
      return canvas;
    } catch {
      // Canvas is tainted (cross-origin) — return null
      return null;
    }
  }

  /**
   * Decode a QR code from an image element.
   * @param {HTMLImageElement|HTMLCanvasElement|string} source - Element or data URL
   * @returns {Promise<{text: string, contentType: string, parsed: object}|null>}
   */
  async function decode(source) {
    try {
      let result;

      if (typeof source === 'string') {
        // Data URL or regular URL — let qr-scanner handle it
        result = await QrScanner.scanImage(source, {
          returnDetailedScanResult: true,
        });
      } else {
        // DOM element — try direct scan first
        const canvas = drawToCanvas(source);
        if (canvas) {
          result = await QrScanner.scanImage(canvas, {
            returnDetailedScanResult: true,
          });
        } else {
          // Canvas tainted — need cross-origin fallback
          return null;
        }
      }

      if (result && result.data) {
        const text = result.data;
        const contentType = detectContentType(text);
        let parsed = null;

        if (contentType === 'wifi') parsed = parseWifiConfig(text);
        if (contentType === 'vcard') parsed = parseVCard(text);

        return { text, contentType, parsed };
      }

      return null;
    } catch {
      // QR code not found in this image — this is normal, not an error
      return null;
    }
  }

  /**
   * Attempt to decode a cross-origin image by fetching via the background service worker.
   * @param {string} imageUrl
   * @returns {Promise<{text: string, contentType: string, parsed: object}|null>}
   */
  async function decodeCrossOrigin(imageUrl) {
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'fetch-image',
        url: imageUrl,
      });

      if (response?.error) {
        console.warn('[QR Detector] Cross-origin fetch failed:', response.error);
        return null;
      }

      if (response?.dataUrl) {
        return await decode(response.dataUrl);
      }

      return null;
    } catch (err) {
      console.warn('[QR Detector] Cross-origin decode failed:', err);
      return null;
    }
  }

  /**
   * Generate a small thumbnail data URL from an image element.
   * @param {HTMLImageElement|HTMLCanvasElement} source
   * @param {number} maxSize
   * @returns {string|null}
   */
  function generateThumbnail(source, maxSize = 40) {
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      let sw, sh;
      if (source instanceof HTMLCanvasElement) {
        sw = source.width;
        sh = source.height;
      } else {
        sw = source.naturalWidth || source.width;
        sh = source.naturalHeight || source.height;
      }

      const scale = Math.min(maxSize / sw, maxSize / sh);
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

      return canvas.toDataURL('image/png', 0.7);
    } catch {
      return null;
    }
  }

  return {
    decode,
    decodeCrossOrigin,
    detectContentType,
    parseWifiConfig,
    parseVCard,
    isLargeEnough,
    generateThumbnail,
    MIN_IMAGE_SIZE,
  };
})();
