# CLAUDE.md — QR Code Detector Chrome Extension

This file is the source of truth for AI assistants working on this codebase.
Read this before making any changes.

---

## Project Overview

A Chrome browser extension (Manifest V3) that detects QR codes in images on any webpage, decodes them, and presents the content safely. Includes a standalone QR decoder via paste/upload in the popup.

**Key design goals**: Security-first (URL safety checking via Google Safe Browsing), non-blocking (Web Worker decoding), minimal permissions, no build step.

---

## Architecture

### Component Map

```
┌─────────────────────────────────────────────────────┐
│  Chrome Browser                                     │
│                                                     │
│  ┌──────────────┐    messages     ┌──────────────┐  │
│  │Content Script │◄──────────────►│Service Worker │  │
│  │  scanner.js   │                │  (background) │  │
│  │  decoder.js   │                │  - context    │  │
│  │  overlay.js   │                │    menus      │  │
│  └──────────────┘                │  - CORS fetch  │  │
│        │                         │  - Safe Browse │  │
│        │ Shadow DOM              │  - badge mgmt  │  │
│        ▼                         └──────────────┘  │
│  ┌──────────────┐                       ▲           │
│  │ Badge + Card  │                       │           │
│  │ (injected UI) │               ┌──────────────┐  │
│  └──────────────┘                │   Popup /     │  │
│                                  │   Options /   │  │
│                                  │   History     │  │
│                                  └──────────────┘  │
└─────────────────────────────────────────────────────┘
```

### Message Protocol

All cross-component communication uses `chrome.runtime.sendMessage` / `chrome.runtime.onMessage`. Messages follow the shape:

```js
{ action: "string", ...payload }
```

**Actions**:
| Action | Direction | Purpose |
|---|---|---|
| `fetch-image` | content → background | Fetch cross-origin image, returns data URL |
| `check-url` | content/popup → background | Check URL against Safe Browsing API |
| `scan-results` | content → background | Report QR codes found (for badge count) |
| `get-scan-results` | popup → content | Request current page scan results |
| `trigger-scan` | background → content | Trigger manual scan (from context menu / shortcut) |
| `decode-image` | background → content | Decode specific image (from context menu) |
| `save-history` | any → background | Save decoded QR to history |
| `get-settings` | any → background | Get extension settings |

### Data Flow: QR Detection

1. Content script `scanner.js` finds `<img>`, `<canvas>`, `background-image` elements
2. `IntersectionObserver` filters to visible elements; skip if < 50×50px
3. `decoder.js` draws image to offscreen canvas → extracts `ImageData`
4. For cross-origin images that taint canvas: sends URL to service worker for fetch
5. `ImageData` sent to Web Worker (qr-scanner-worker) for decoding
6. On success: `overlay.js` creates Shadow DOM badge on the image
7. Badge click → inline decode card with URL safety info or text content

### Module System

- **Service worker**: ES modules (`"type": "module"` in manifest)
- **Content scripts**: Classic scripts (no ES module support in content scripts)
- **Popup/Options/History pages**: ES modules via `<script type="module">`
- **Web Worker**: Classic script (qr-scanner-worker.min.js)

---

## File Structure

```
├── CLAUDE.md              ← You are here
├── PLAN.md                ← Product requirements
├── README.md              ← User-facing docs
├── manifest.json          ← Extension manifest (MV3)
├── package.json           ← Dev dependencies only (tests, linting)
├── icons/
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
├── src/
│   ├── background/
│   │   ├── service-worker.js   ← Entry point, imports safe-browsing.js
│   │   └── safe-browsing.js    ← Safe Browsing API client
│   ├── content/
│   │   ├── scanner.js          ← DOM observation + image discovery
│   │   ├── decoder.js          ← Canvas + QR decode via worker
│   │   ├── overlay.js          ← Shadow DOM badges + inline cards
│   │   └── content.css         ← Styles (injected into Shadow DOM)
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.js
│   │   └── popup.css
│   ├── history/
│   │   ├── history.html
│   │   ├── history.js
│   │   └── history.css
│   ├── options/
│   │   ├── options.html
│   │   ├── options.js
│   │   └── options.css
│   ├── display/
│   │   ├── display.html
│   │   └── display.js
│   └── lib/
│       ├── qr-scanner.min.js          ← Vendored from npm
│       └── qr-scanner-worker.min.js   ← Vendored from npm
└── tests/
    ├── setup.js             ← Chrome API mocks
    ├── decoder.test.js
    ├── safe-browsing.test.js
    └── scanner.test.js
```

---

## Development Workflow (GitHub Codespaces)

### The Challenge

Chrome extensions must be loaded from a **local filesystem** into Chrome.
Codespaces is a remote environment. Here's how to bridge the gap.

### Write & Validate (in Codespaces)

```bash
# Install dev dependencies (once)
npm install

# Run linting
npm run lint

# Run unit tests
npm test

# Validate manifest.json
npm run validate-manifest
```

### Load in Chrome (local machine)

**Option A — Git (recommended for ongoing dev):**
```bash
# On local machine:
git clone <repo-url> ~/qr-extension   # first time only
cd ~/qr-extension && git pull          # after each push from Codespaces
# Then: Chrome → chrome://extensions → Load Unpacked → select ~/qr-extension
# After code changes: click the refresh ↻ icon on the extension card
```

**Option B — gh CLI download:**
```bash
# On local machine:
gh codespace cp -e 'remote:/workspaces/qr-code-reader-extension' ./qr-ext
# Then load ./qr-ext as unpacked extension
```

**Option C — VS Code download:**
Right-click the project root in VS Code Explorer → Download → unzip → load in Chrome.

### Test with Port-Forwarded Pages

```bash
# In Codespaces: serve test pages with QR code images
npx serve test-pages --port 3000
# Codespaces auto-forwards port 3000
# Navigate to the forwarded URL in local Chrome (with extension loaded)
```

### Reload Cycle

1. Edit code in Codespaces
2. Run `npm test` and `npm run lint`
3. `git add . && git commit && git push`
4. Local machine: `git pull`
5. Chrome → extension card → click ↻ refresh
6. Reload test page → verify behavior

---

## Coding Conventions

### General

- **Vanilla JavaScript only** — no TypeScript, no JSX, no framework
- **No bundler** — files are loaded directly by the browser
- **ES2020+** target — modern Chrome supports everything we need
- **Semicolons**: yes, always
- **Quotes**: double quotes for HTML attributes, single quotes for JS strings
- **Indentation**: 2 spaces
- **Max line length**: 100 characters (soft limit)
- **Trailing commas**: yes, in multiline arrays/objects

### Naming

- Files: `kebab-case.js`
- Variables/functions: `camelCase`
- Constants: `UPPER_SNAKE_CASE`
- DOM element references: suffix with `El` (e.g., `containerEl`, `badgeEl`)
- Event handlers: prefix with `handle` (e.g., `handleBadgeClick`)

### Chrome APIs

- Always use promise-based APIs (MV3 supports this natively)
- Never use callbacks for `chrome.storage`, `chrome.runtime.sendMessage`, etc.
- Wrap in try/catch — never let Chrome API errors go unhandled

```js
// Good
try {
  const { autoScan } = await chrome.storage.local.get('autoScan');
} catch (err) {
  console.error('[QR Detector] Storage read failed:', err);
}

// Bad
chrome.storage.local.get('autoScan', (result) => { ... });
```

### Error Handling & Logging

- All console output prefixed with `[QR Detector]`
- Never silently swallow errors — log them at minimum
- User-facing errors displayed in the UI, not just console

### Shadow DOM

All injected UI (badges, cards) MUST use Shadow DOM to isolate styles:

```js
const host = document.createElement('div');
host.id = 'qr-detector-badge-<unique>';
const shadow = host.attachShadow({ mode: 'closed' });
// All UI goes inside shadow
```

### Storage Keys

All `chrome.storage.local` keys:
| Key | Type | Default | Description |
|---|---|---|---|
| `autoScan` | boolean | `true` | Auto-scan pages on load |
| `safeBrowsingApiKey` | string | `''` | Google Safe Browsing API key |
| `maxImagesPerScan` | number | `20` | Max images to scan per cycle |
| `historyLimit` | number | `50` | Max history entries to keep |
| `history` | array | `[]` | Decoded QR history entries |

### History Entry Shape

```js
{
  id: crypto.randomUUID(),
  content: 'https://example.com',
  contentType: 'url', // 'url' | 'text' | 'wifi' | 'vcard' | 'calendar'
  sourceUrl: 'https://page-where-found.com',
  sourceTitle: 'Page Title',
  timestamp: Date.now(),
  thumbnail: 'data:image/png;base64,...', // small, ≤ 5KB
}
```

---

## Common Patterns

### Sending Messages

```js
// From content script to background
const response = await chrome.runtime.sendMessage({
  action: 'fetch-image',
  url: imageUrl,
});

// From popup to content script of active tab
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const response = await chrome.tabs.sendMessage(tab.id, {
  action: 'get-scan-results',
});
```

### Creating Shadow DOM UI

```js
function createBadge(targetEl) {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = BADGE_STYLES; // CSS string constant

  const badge = document.createElement('div');
  badge.className = 'qr-badge';
  // ... build UI ...

  shadow.appendChild(style);
  shadow.appendChild(badge);
  document.body.appendChild(host);

  // Position relative to targetEl
  positionBadge(host, targetEl);
  return host;
}
```

---

## Testing

### Running Tests

```bash
npm test              # Run all tests
npm test -- --watch   # Watch mode
```

### Test Strategy

- **Unit tests**: decoder logic, Safe Browsing API parsing, URL analysis, content parsing
- **Chrome API mocks**: Provided in `tests/setup.js` — mocks `chrome.runtime`, `chrome.storage`, `chrome.tabs`, etc.
- **No E2E tests in Codespaces**: Manual testing via Chrome on local machine
- **Manifest validation**: Script checks manifest.json structure and required fields

### What to Test

- QR decoding from ImageData (mock canvas)
- URL safety classification (safe/unknown/dangerous patterns)
- Safe Browsing API request/response handling
- Content type detection (URL vs text vs WiFi vs vCard)
- History storage CRUD operations
- Settings defaults and persistence

---

## Security Considerations

- NEVER auto-navigate to decoded URLs — always show the decode card first
- ALL decoded URLs must go through the safety check before showing "Open" button
- Red-flagged URLs: block the "Open" button, require explicit "Open anyway" click
- No API key → skip safety check but show persistent warning
- Store Safe Browsing API key in `chrome.storage.local` (never hardcoded)
- CSP: popup and extension pages must not use inline scripts (use separate .js files)
- Sanitize all decoded text before inserting into DOM (use `textContent`, never `innerHTML`)

---

## Troubleshooting

### "Service worker registration failed"
- Check `manifest.json` → `background.service_worker` path is correct
- Check for syntax errors in service-worker.js (no top-level await in non-module workers)

### "Content script not running"
- Verify `content_scripts` in manifest has correct `matches` pattern
- Check that the page URL matches the pattern
- Reload the extension after changes

### "Cannot read properties of undefined (reading 'sendMessage')"
- Chrome APIs are only available in extension context
- In tests, ensure mocks are set up before importing modules

### Cross-origin image errors
- Expected for many images — the fallback via service worker fetch should handle this
- Check that `host_permissions` includes `<all_urls>` or the specific origin
