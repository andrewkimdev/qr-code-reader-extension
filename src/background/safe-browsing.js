/**
 * Google Safe Browsing API v4 integration.
 * Checks URLs against known phishing/malware databases.
 */

const SAFE_BROWSING_URL = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';

const THREAT_TYPES = [
  'MALWARE',
  'SOCIAL_ENGINEERING',
  'UNWANTED_SOFTWARE',
  'POTENTIALLY_HARMFUL_APPLICATION',
];

/**
 * Check a URL against Google Safe Browsing.
 * @param {string} url - The URL to check
 * @param {string} apiKey - Google Safe Browsing API key
 * @returns {Promise<{safe: boolean, threats: string[]}>}
 */
export async function checkUrl(url, apiKey) {
  if (!apiKey) {
    return { safe: null, threats: [], noApiKey: true };
  }

  try {
    const response = await fetch(`${SAFE_BROWSING_URL}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client: {
          clientId: 'qr-code-detector-extension',
          clientVersion: '1.0.0',
        },
        threatInfo: {
          threatTypes: THREAT_TYPES,
          platformTypes: ['ANY_PLATFORM'],
          threatEntryTypes: ['URL'],
          threatEntries: [{ url }],
        },
      }),
    });

    if (!response.ok) {
      console.error('[QR Detector] Safe Browsing API error:', response.status);
      return { safe: null, threats: [], error: `API returned ${response.status}` };
    }

    const data = await response.json();

    if (data.matches && data.matches.length > 0) {
      const threats = data.matches.map(m => m.threatType);
      return { safe: false, threats };
    }

    return { safe: true, threats: [] };
  } catch (err) {
    console.error('[QR Detector] Safe Browsing check failed:', err);
    return { safe: null, threats: [], error: err.message };
  }
}

/**
 * Analyze a URL for suspicious patterns (no API needed).
 * Returns an array of warning strings.
 * @param {string} url
 * @returns {string[]}
 */
export function analyzeUrlPatterns(url) {
  const warnings = [];

  try {
    const parsed = new URL(url);

    // IP address URL
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(parsed.hostname)) {
      warnings.push('URL uses an IP address instead of a domain name');
    }

    // Excessive subdomains (more than 3 levels)
    const parts = parsed.hostname.split('.');
    if (parts.length > 4) {
      warnings.push('URL has an unusually high number of subdomains');
    }

    // Homoglyph detection (basic — Cyrillic characters that look Latin)
    if (/[а-яёА-ЯЁ]/.test(parsed.hostname)) {
      warnings.push('URL contains non-Latin characters that may be deceptive');
    }

    // Punycode (internationalized domain names)
    if (parsed.hostname.includes('xn--')) {
      warnings.push('URL uses an internationalized domain name (Punycode)');
    }

    // Known URL shorteners
    const shorteners = [
      'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly',
      'is.gd', 'buff.ly', 'rebrand.ly', 'short.io', 'cutt.ly',
      'tiny.cc', 'rb.gy', 'qr.codes',
    ];
    if (shorteners.some(s => parsed.hostname === s || parsed.hostname.endsWith('.' + s))) {
      warnings.push('This is a shortened URL. Destination unknown until visited.');
    }

    // Non-standard ports
    if (parsed.port && !['80', '443', ''].includes(parsed.port)) {
      warnings.push(`URL uses non-standard port ${parsed.port}`);
    }

    // Data URLs
    if (parsed.protocol === 'data:') {
      warnings.push('This is a data URL — may contain embedded content');
    }

    // JavaScript URLs
    if (parsed.protocol === 'javascript:') {
      warnings.push('This is a JavaScript URL — potentially dangerous');
    }
  } catch {
    warnings.push('URL format is invalid or unusual');
  }

  return warnings;
}

/**
 * Determine the trust level for a URL.
 * @param {string} url
 * @param {string} apiKey
 * @returns {Promise<{level: 'green'|'yellow'|'red'|'unknown', warnings: string[], threats: string[]}>}
 */
export async function getTrustLevel(url, apiKey) {
  const warnings = analyzeUrlPatterns(url);
  const result = await checkUrl(url, apiKey);

  if (result.safe === false) {
    return { level: 'red', warnings, threats: result.threats };
  }

  if (result.noApiKey || result.error) {
    // Can't verify — use pattern analysis only
    if (warnings.length > 0) {
      return { level: 'yellow', warnings, threats: [], noApiKey: result.noApiKey };
    }
    return { level: 'unknown', warnings: [], threats: [], noApiKey: result.noApiKey };
  }

  if (warnings.length > 0) {
    return { level: 'yellow', warnings, threats: [] };
  }

  return { level: 'green', warnings: [], threats: [] };
}
