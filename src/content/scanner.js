/**
 * Content script entry point — image discovery and scan orchestration.
 * Uses IntersectionObserver, MutationObserver, and attribute observers
 * to find and decode QR codes in page images.
 */

/* global QRDecoder, QROverlay */

(function () {
  'use strict';

  // ── State ──────────────────────────────────────────────────────

  const scannedElements = new WeakSet();
  const qrResults = new Map(); // element → decode result
  let isScanning = false;
  let autoScanEnabled = true;
  let maxImagesPerScan = 20;
  let totalScanned = 0;
  let totalFound = 0;

  // ── Settings ───────────────────────────────────────────────────

  async function loadSettings() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'get-settings' });
      autoScanEnabled = response.autoScan !== false;
      maxImagesPerScan = response.maxImagesPerScan || 20;
    } catch {
      // Use defaults
    }
  }

  // ── Image Discovery ────────────────────────────────────────────

  /**
   * Find all potential QR-carrying elements on the page.
   * @returns {HTMLElement[]}
   */
  function discoverImages() {
    const elements = [];

    // <img> elements
    document.querySelectorAll('img').forEach(img => {
      if (!scannedElements.has(img) && img.complete && img.naturalWidth > 0) {
        elements.push(img);
      }
    });

    // <canvas> elements
    document.querySelectorAll('canvas').forEach(canvas => {
      if (!scannedElements.has(canvas) && canvas.width > 0 && canvas.height > 0) {
        elements.push(canvas);
      }
    });

    // Elements with CSS background-image
    document.querySelectorAll('[style*="background-image"]').forEach(el => {
      if (!scannedElements.has(el)) {
        const bg = getComputedStyle(el).backgroundImage;
        if (bg && bg !== 'none' && bg.startsWith('url(')) {
          el._qrBgUrl = bg.slice(5, -2).replace(/["']/g, '');
          elements.push(el);
        }
      }
    });

    return elements;
  }

  // ── Scanning Logic ─────────────────────────────────────────────

  /**
   * Scan a batch of elements for QR codes.
   * @param {HTMLElement[]} elements
   */
  async function scanBatch(elements) {
    if (isScanning) return;
    isScanning = true;

    const largePage = elements.length > 500;
    if (largePage && autoScanEnabled) {
      console.log('[QR Detector] Large page detected (%d images). Limiting scan.', elements.length);
    }

    // Limit batch size
    const batch = elements.slice(0, maxImagesPerScan);

    for (const el of batch) {
      if (scannedElements.has(el)) continue;
      scannedElements.add(el);

      if (!QRDecoder.isLargeEnough(el)) continue;

      totalScanned++;
      let result = null;

      try {
        if (el._qrBgUrl) {
          // Background image — try direct decode, then cross-origin
          result = await QRDecoder.decode(el._qrBgUrl);
          if (!result) {
            result = await QRDecoder.decodeCrossOrigin(el._qrBgUrl);
          }
        } else if (el instanceof HTMLCanvasElement) {
          result = await QRDecoder.decode(el);
        } else if (el instanceof HTMLImageElement) {
          result = await QRDecoder.decode(el);
          if (!result) {
            // Try cross-origin fallback
            result = await QRDecoder.decodeCrossOrigin(el.src);
          }
        }
      } catch (err) {
        console.warn('[QR Detector] Scan error for element:', err);
      }

      if (result) {
        totalFound++;
        qrResults.set(el, result);

        // Add thumbnail to result
        const thumb = QRDecoder.generateThumbnail(el);
        if (thumb) result.thumbnail = thumb;

        // Create badge overlay
        QROverlay.createBadge(el, result);
      }
    }

    // Report results to background for badge count
    try {
      await chrome.runtime.sendMessage({
        action: 'scan-results',
        count: totalFound,
      });
    } catch {
      // Tab might be closing
    }

    isScanning = false;

    // Queue remaining elements for next scan cycle
    const remaining = elements.slice(maxImagesPerScan);
    if (remaining.length > 0) {
      setTimeout(() => scanBatch(remaining), 500);
    }
  }

  /**
   * Trigger a full page scan.
   */
  async function fullScan() {
    totalScanned = 0;
    totalFound = 0;
    const elements = discoverImages();
    await scanBatch(elements);
  }

  // ── IntersectionObserver (viewport-based scanning) ─────────────

  const intersectionObserver = new IntersectionObserver((entries) => {
    if (!autoScanEnabled) return;

    const visible = entries
      .filter(e => e.isIntersecting)
      .map(e => e.target)
      .filter(el => !scannedElements.has(el));

    if (visible.length > 0) {
      scanBatch(visible);
    }
  }, {
    rootMargin: '100px',
    threshold: 0.1,
  });

  /**
   * Start observing an element for visibility.
   */
  function observeElement(el) {
    intersectionObserver.observe(el);
  }

  // ── MutationObserver (dynamic content) ─────────────────────────

  const mutationObserver = new MutationObserver((mutations) => {
    if (!autoScanEnabled) return;

    const newElements = [];

    for (const mutation of mutations) {
      // New nodes added
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;

        if (node.matches && node.matches('img, canvas')) {
          newElements.push(node);
        }

        // Check children
        if (node.querySelectorAll) {
          node.querySelectorAll('img, canvas').forEach(el => newElements.push(el));
        }
      }

      // Attribute changes (lazy-loaded images)
      if (mutation.type === 'attributes' && mutation.target.tagName === 'IMG') {
        const attr = mutation.attributeName;
        if (['src', 'data-src', 'srcset'].includes(attr)) {
          const img = mutation.target;
          if (scannedElements.has(img)) {
            // Re-scan since source changed
            scannedElements.delete(img);
          }
          newElements.push(img);
        }
      }
    }

    // Observe new elements for intersection
    for (const el of newElements) {
      if (!scannedElements.has(el)) {
        observeElement(el);
      }
    }
  });

  // ── Message Handling ───────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'trigger-scan') {
      fullScan().then(() => {
        sendResponse({ count: totalFound, scanned: totalScanned });
      });
      return true;
    }

    if (message.action === 'decode-image') {
      // From context menu — decode a specific image
      QRDecoder.decode(message.dataUrl).then(result => {
        if (result) {
          // Find the image element on the page matching srcUrl
          const imgEl = findImageBySrc(message.srcUrl);
          if (imgEl) {
            totalFound++;
            qrResults.set(imgEl, result);
            result.thumbnail = QRDecoder.generateThumbnail(imgEl);
            QROverlay.createBadge(imgEl, result);
            QROverlay.showCard(imgEl, result);
          } else {
            QROverlay.showCardAtPosition(result, window.innerWidth / 2, window.innerHeight / 3);
          }
          sendResponse({ result });
        } else {
          sendResponse({ error: 'No QR code found in this image.' });
        }
      }).catch(err => {
        sendResponse({ error: err.message });
      });
      return true;
    }

    if (message.action === 'decode-error') {
      console.warn('[QR Detector]', message.error);
      sendResponse({ ok: true });
      return false;
    }

    if (message.action === 'get-scan-results') {
      const results = [];
      for (const [_el, res] of qrResults) {
        results.push({
          text: res.text,
          contentType: res.contentType,
          parsed: res.parsed,
          thumbnail: res.thumbnail || null,
        });
      }
      sendResponse({
        results,
        totalScanned,
        totalFound,
        autoScanEnabled,
        largePage: discoverImages().length + totalScanned > 500,
      });
      return false;
    }
  });

  // ── Helpers ────────────────────────────────────────────────────

  function findImageBySrc(srcUrl) {
    if (!srcUrl) return null;
    const imgs = document.querySelectorAll('img');
    for (const img of imgs) {
      if (img.src === srcUrl || img.currentSrc === srcUrl) {
        return img;
      }
    }
    return null;
  }

  // ── Initialization ─────────────────────────────────────────────

  async function init() {
    await loadSettings();

    if (!autoScanEnabled) {
      console.log('[QR Detector] Auto-scan disabled.');
      return;
    }

    // Start observing DOM for new elements
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'data-src', 'srcset'],
    });

    // Observe existing images for intersection
    const existing = discoverImages();
    for (const el of existing) {
      observeElement(el);
    }

    // Also handle images that load after DOM ready
    window.addEventListener('load', () => {
      const images = discoverImages();
      for (const el of images) {
        if (!scannedElements.has(el)) {
          observeElement(el);
        }
      }
    });

    console.log('[QR Detector] Scanner initialized. Found %d images to observe.', existing.length);
  }

  // Start when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
