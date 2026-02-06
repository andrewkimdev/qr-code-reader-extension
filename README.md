# QR Code Detector — Chrome Extension

A Chrome browser extension (Manifest V3) that detects QR codes in images on any webpage, decodes them, and presents the content safely to the user. Includes URL security checking via Google Safe Browsing API.

## Features

- **Auto-scan pages** for QR codes in `<img>`, `<canvas>`, and CSS `background-image` elements
- **Smart detection**: MutationObserver for dynamic content, IntersectionObserver for viewport-based scanning, lazy-load attribute watching
- **URL safety checking** via Google Safe Browsing API with color-coded trust indicators (green/yellow/red)
- **Suspicious pattern detection**: warns about IP-address URLs, excessive subdomains, URL shorteners, homoglyph characters, non-standard ports
- **Inline decode cards** with Shadow DOM isolation — no style conflicts with host pages
- **Right-click context menu**: "Decode QR Code" on any image, "Scan Page for QR Codes" on any page
- **Popup with manual decode tool**: paste from clipboard, drag-and-drop, or upload image files
- **Structured data parsing**: WiFi networks (copy password), vCards (download .vcf), calendar events
- **Decode history**: searchable log of last 50 decoded QR codes
- **Keyboard shortcut**: `Alt+Q` to scan the current page
- **Performance guardrails**: batch scanning, configurable limits, large-page detection

## Installation

### Load as Unpacked Extension

1. Clone or download this repository to your local machine:
   ```bash
   git clone https://github.com/YOUR_USERNAME/qr-code-reader-extension.git
   ```

2. Open Chrome and navigate to `chrome://extensions/`

3. Enable **Developer mode** (toggle in the top-right corner)

4. Click **Load unpacked** and select the repository root folder

5. The extension icon (teal QR code) should appear in your toolbar

### After Code Changes

Click the refresh icon (↻) on the extension card at `chrome://extensions/` to reload.

## Google Safe Browsing API Key Setup

URL safety checking requires a (free) Google Safe Browsing API key. Without it, the extension still works but shows a warning that safety checks are disabled.

### Steps to Get an API Key

1. Go to the [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project (or select an existing one)
3. Navigate to **APIs & Services** → **Library**
4. Search for **Safe Browsing API** and enable it
5. Go to **APIs & Services** → **Credentials**
6. Click **Create Credentials** → **API Key**
7. Copy the API key

### Configure in the Extension

1. Click the extension icon → **Settings** (or right-click icon → **Options**)
2. Paste your API key in the **Google Safe Browsing API Key** field
3. Click **Save Settings**

The free tier allows 10,000 requests per day, which is more than sufficient for personal use.

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Alt+Q` | Scan current page for QR codes |

To customize: navigate to `chrome://extensions/shortcuts`

## Development

### Prerequisites

- Node.js 18+
- npm

### Setup

```bash
npm install
```

### Commands

```bash
npm test              # Run unit tests
npm run lint          # Run ESLint
npm run validate-manifest  # Check manifest.json structure
npm run generate-icons     # Regenerate extension icons
```

### Dev Workflow (GitHub Codespaces)

Since Chrome extensions must be loaded from a local filesystem:

1. **Write and test** in Codespaces (`npm test`, `npm run lint`)
2. **Push** to your branch
3. **Pull** locally: `cd ~/qr-extension && git pull`
4. **Reload** the extension in Chrome (`chrome://extensions/` → refresh icon)
5. **Test** on web pages

For serving test pages with QR codes:
```bash
npm run serve-test    # Starts HTTP server on port 3000 (port-forwarded by Codespaces)
```

### Project Structure

```
├── manifest.json              # Extension manifest (MV3)
├── icons/                     # Extension icons (16/32/48/128px)
├── src/
│   ├── background/
│   │   ├── service-worker.js  # Context menus, CORS fetch, badge, history
│   │   └── safe-browsing.js   # Google Safe Browsing API client
│   ├── content/
│   │   ├── scanner.js         # DOM scanning, observers, orchestration
│   │   ├── decoder.js         # QR decoding, canvas ops, content parsing
│   │   └── overlay.js         # Shadow DOM badges and inline cards
│   ├── popup/                 # Extension popup (manual decode + results)
│   ├── history/               # Decode history page
│   ├── options/               # Settings page
│   ├── display/               # Full-content display for long text
│   └── lib/                   # Vendored qr-scanner library
└── tests/                     # Unit tests (vitest)
```

## Known Limitations

- **Cross-origin images**: Some images from third-party CDNs with strict CORS policies may not be decodable even via the service worker fallback. The extension shows a clear message when this happens.
- **SVG QR codes**: Inline SVGs are not scanned (only `<img>` elements with SVG sources).
- **Extension pages**: The content script does not run on `chrome://` pages, extension pages, or the Chrome Web Store.
- **Large pages**: On pages with 500+ images, auto-scan is limited to prevent performance impact. Use manual scan or right-click individual images.
- **Service worker lifecycle**: Chrome may suspend the service worker after inactivity. This is normal MV3 behavior and the worker restarts on the next event.

## Privacy

- All decoded data is stored **locally only** in `chrome.storage.local`
- **No external servers** are contacted except Google Safe Browsing (for URL checks, opt-in via API key)
- The extension has `<all_urls>` host permission solely for fetching cross-origin images that can't be read from the page's canvas context
- No analytics, telemetry, or tracking of any kind
- History can be cleared at any time from the history page

## License

See [LICENSE](LICENSE) file.
