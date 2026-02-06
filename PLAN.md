# QR Code Detector — Chrome Extension

Build a Chrome browser extension (Manifest V3) that detects QR codes in images on any webpage, decodes them, and presents the content safely to the user. The extension should also work as a standalone QR decoder via paste/upload.

---

## Phase 1: Core QR Decoding Engine

### Image Scanning
- Scan all `<img>`, `<canvas>`, and CSS `background-image` elements for QR codes
- Use the **qr-scanner** library (worker-based, non-blocking) for decoding
- Draw images to an offscreen canvas to extract pixel data for the decoder
- Skip images smaller than 50×50px
- Handle SVG-based QR codes by rasterizing to canvas first

### Detection Triggers
- **Auto-scan on page load** (enabled by default, togglable)
- **MutationObserver** for dynamically added images (SPAs, infinite scroll)
- **Attribute observer** for lazy-loaded images (`src`, `data-src`, `srcset` changes)
- **IntersectionObserver** to only scan images currently in the viewport
- **Right-click context menu** → "Decode QR Code" for any image on the page
- **Keyboard shortcut** `Alt+Q` to trigger manual scan or open the popup

### Performance Guardrails
- Throttle/debounce scanning — max 20 images per scan cycle
- On pages with 500+ images, disable auto-scan and show a notice in the popup: _"Large page detected. Use manual scan or right-click individual images."_
- Show scan progress in the popup: _"Scanned 45 of 200 visible images"_
- All QR decoding runs in a Web Worker to keep the main thread free

### Cross-Origin Image Handling
- For cross-origin images that fail canvas `drawImage` due to taint:
  1. **Primary fallback**: Route the image fetch through the background service worker using `chrome.runtime.sendMessage` — the extension has broader network permissions and can fetch the image, convert to a blob/data URL, and return it to the content script for decoding
  2. **Final fallback**: If still blocked, show a clear message on the overlay: _"This image couldn't be loaded for scanning. Try right-clicking → 'Decode QR Code' to attempt a direct fetch."_
- Never silently fail — always communicate status to the user

---

## Phase 2: Security & Trust Layer

### URL Safety Checking
This is critical. QR codes are a top phishing vector ("quishing"). The extension must not blindly present clickable links.

- Check all decoded URLs against the **Google Safe Browsing API** (Lookup API v4, free tier)
- Display a visual trust indicator on every decoded URL:
  - 🟢 **Green**: Domain is known and not flagged
  - 🟡 **Yellow**: Domain is unknown / not in Safe Browsing database — show caution label
  - 🔴 **Red**: Domain is flagged as malicious — **block one-click navigation**, show a warning interstitial: _"⚠️ This URL has been flagged as potentially dangerous. Proceed at your own risk."_ with a secondary "Open anyway" action
- Always display the **full decoded URL** (not truncated) so users can inspect the domain
- Highlight suspicious patterns: IP-address URLs, excessive subdomains, homoglyph characters, known URL shorteners (show a note: _"This is a shortened URL. Destination unknown until visited."_)

### API Key Management
- The Google Safe Browsing API key should be stored in `chrome.storage.local` and configurable via an options page
- Provide setup instructions in the README for obtaining a free API key
- If no API key is configured, skip the safety check but show a persistent warning in the popup: _"URL safety checking is disabled. Configure your Safe Browsing API key in settings."_

---

## Phase 3: User Interface

### Overlay Badge on Detected QR Images
- Show a **persistent** (not hover-only) small icon badge (≈20×24px) pinned to the top-right corner of each detected QR image
- Style: semi-transparent dark background, white QR icon, subtle rounded corners
- Badge should be **always visible** once detected, not hidden behind hover — this is the primary signal that the extension found something
- All injected UI (badges, popups, cards) must use **Shadow DOM** to prevent style conflicts with host pages

### Inline Decode Card (Consistent UI Pattern)
When the user clicks a badge OR uses the context menu, show a **consistent inline card** anchored near the image. Do NOT use two different interaction models (tooltip vs. new tab). The card should:

- **For URL content**:
  - Display the full decoded URL
  - Show the trust indicator (green/yellow/red) from the safety check
  - "Open in New Tab" button (respects the safety check — blocked if red, warning if yellow)
  - "Copy URL" button
- **For non-URL text content**:
  - Display the decoded text directly in the card (up to ~500 characters)
  - If the text exceeds 500 characters, show a truncated preview + "View Full Content" button that opens a new tab with a clean styled page showing the full text
  - "Copy Text" button
- **For WiFi configs, vCards, calendar events, etc.**:
  - Parse and display the structured data in a human-readable format inside the card
  - Provide relevant actions (e.g., "Copy Password" for WiFi, "Download .vcf" for vCards)
- All "Copy" buttons should show a confirmation: button text changes to "Copied ✓" for 2 seconds

### Toolbar Icon & Badge Count
- Update the extension's **toolbar icon badge** with a count of QR codes found on the current page (e.g., `3`)
- Use `chrome.action.setBadgeText` and `chrome.action.setBadgeBackgroundColor` (use a blue/teal color)
- Clear the badge count when navigating to a new page
- This is the primary at-a-glance indicator that the extension is working — critical for user confidence

### Extension Popup
The popup must provide value even on pages with zero QR codes.

**Top section — Manual Decode Tool:**
- A drop zone / file picker area: _"Drop, paste, or upload a QR code image"_
- Support `Ctrl+V` / `Cmd+V` to paste screenshots directly from clipboard
- Support drag-and-drop of image files
- Support file picker for `.png`, `.jpg`, `.gif`, `.webp`, `.svg`
- Decode the image and show the result inline in the popup with the same card UI (URL with safety check, or text content)

**Middle section — Current Page Results:**
- Toggle switch: "Auto-scan pages" (on/off, persisted in `chrome.storage.local`)
- Status line: _"Found 3 QR codes on this page"_ or _"No QR codes detected"_ or _"Auto-scan disabled"_
- If QR codes found: show a scrollable list of decoded results, each with:
  - Thumbnail of the source image (small, ≈40px)
  - Decoded content (truncated if long)
  - Trust indicator for URLs
  - Copy button
  - "Open" / "View" action button

**Bottom section — History:**
- Link to _"View decode history →"_ that opens an options/history page

### History / Log Page
- Store the last 50 decoded QR codes in `chrome.storage.local`
- Each entry stores: decoded content, content type (URL/text/wifi/vcard), source page URL, page title, timestamp, thumbnail (as small data URL)
- Display as a searchable, chronological list on a dedicated extension page
- Each entry has copy and delete actions
- "Clear All History" button at the top

### Options / Settings Page
- Auto-scan toggle (default: on)
- Google Safe Browsing API key input
- Max images to auto-scan per page (default: 20, range: 10–100)
- History retention: number of entries to keep (default: 50, range: 10–200)
- Keyboard shortcut display and link to `chrome://extensions/shortcuts`

---

## Phase 4: Context Menu Integration

- Register a context menu item: **"Decode QR Code"** that appears on right-click for all images
- When triggered:
  1. Fetch the image via the background service worker (bypasses CORS)
  2. Decode using qr-scanner
  3. Show the result in the inline card anchored near the image, or in a notification if the card can't be positioned
- Also register: **"Scan Page for QR Codes"** as a general page context menu item to trigger a manual full-page scan

---

## Technical Architecture

### Project Structure
```
qr-detector/
├── manifest.json
├── README.md
├── src/
│   ├── background/
│   │   ├── service-worker.js       # Event handling, context menus, cross-origin fetch, Safe Browsing API
│   │   └── safe-browsing.js        # Google Safe Browsing API integration
│   ├── content/
│   │   ├── scanner.js              # Image detection, IntersectionObserver, MutationObserver
│   │   ├── decoder.js              # QR decode logic, canvas operations, worker management
│   │   ├── overlay.js              # Badge + inline card UI (Shadow DOM)
│   │   └── content.css             # Styles injected into Shadow DOM only
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.js                # Manual decode, current page results, history link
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
│   │   ├── display.html            # Full-content display page for long text
│   │   └── display.js
│   └── lib/
│       └── qr-scanner.min.js       # Vendored library + worker
├── icons/
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
└── _locales/                        # Optional: i18n support
```

### Manifest V3 Permissions
```json
{
  "manifest_version": 3,
  "permissions": [
    "activeTab",
    "contextMenus",
    "storage",
    "clipboardRead"
  ],
  "host_permissions": [
    "https://safebrowsing.googleapis.com/*"
  ],
  "commands": {
    "scan-page": {
      "suggested_key": { "default": "Alt+Q" },
      "description": "Scan page for QR codes or open popup"
    }
  }
}
```

### Key Implementation Notes
- **No bundler required** — keep it vanilla JS for simplicity. Use ES modules where supported.
- All communication between content script ↔ background uses `chrome.runtime.sendMessage` / `onMessage`
- The background service worker handles: cross-origin image fetching, Safe Browsing API calls, context menu events, and keyboard shortcut events
- The content script handles: DOM scanning, QR decoding (via worker), and UI rendering (Shadow DOM)
- Store user settings in `chrome.storage.local` with sensible defaults loaded on first install via `chrome.runtime.onInstalled`

---

## README Requirements
- Clear installation instructions for loading as unpacked extension
- How to obtain and configure a Google Safe Browsing API key (step-by-step with screenshots or links)
- Feature overview with screenshots/GIFs
- Keyboard shortcuts reference
- Known limitations section
- Privacy section: explain that decoded data is stored locally only, no external servers are contacted except Google Safe Browsing for URL checks