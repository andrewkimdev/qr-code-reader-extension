/**
 * Tests for Safe Browsing module — URL analysis and trust levels.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { analyzeUrlPatterns, checkUrl, getTrustLevel } from '../src/background/safe-browsing.js';

describe('analyzeUrlPatterns', () => {
  it('returns no warnings for normal URLs', () => {
    const warnings = analyzeUrlPatterns('https://www.google.com');
    expect(warnings).toEqual([]);
  });

  it('warns about IP address URLs', () => {
    const warnings = analyzeUrlPatterns('http://192.168.1.1/login');
    expect(warnings.some(w => w.includes('IP address'))).toBe(true);
  });

  it('warns about excessive subdomains', () => {
    const warnings = analyzeUrlPatterns('https://a.b.c.d.example.com');
    expect(warnings.some(w => w.includes('subdomains'))).toBe(true);
  });

  it('warns about URL shorteners', () => {
    const shorteners = ['https://bit.ly/abc', 'https://tinyurl.com/xyz', 'https://t.co/abc'];
    for (const url of shorteners) {
      const warnings = analyzeUrlPatterns(url);
      expect(warnings.some(w => w.includes('shortened'))).toBe(true);
    }
  });

  it('warns about non-standard ports', () => {
    const warnings = analyzeUrlPatterns('https://example.com:8443/page');
    expect(warnings.some(w => w.includes('non-standard port'))).toBe(true);
  });

  it('does not warn about standard ports', () => {
    const warnings443 = analyzeUrlPatterns('https://example.com:443/page');
    const warnings80 = analyzeUrlPatterns('http://example.com:80/page');
    expect(warnings443).toEqual([]);
    expect(warnings80).toEqual([]);
  });

  it('warns about Punycode domains', () => {
    const warnings = analyzeUrlPatterns('https://xn--e1afmapc.xn--p1ai');
    expect(warnings.some(w => w.includes('Punycode'))).toBe(true);
  });

  it('handles invalid URLs', () => {
    const warnings = analyzeUrlPatterns('not-a-url');
    expect(warnings.some(w => w.includes('invalid'))).toBe(true);
  });
});

describe('checkUrl', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns noApiKey when no API key is provided', async () => {
    const result = await checkUrl('https://example.com', '');
    expect(result.noApiKey).toBe(true);
    expect(result.safe).toBeNull();
  });

  it('returns noApiKey when API key is null', async () => {
    const result = await checkUrl('https://example.com', null);
    expect(result.noApiKey).toBe(true);
  });

  it('returns safe=true when API returns no matches', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    const result = await checkUrl('https://example.com', 'test-api-key');
    expect(result.safe).toBe(true);
    expect(result.threats).toEqual([]);
  });

  it('returns safe=false with threats when API finds matches', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        matches: [
          { threatType: 'MALWARE' },
          { threatType: 'SOCIAL_ENGINEERING' },
        ],
      }),
    });

    const result = await checkUrl('https://evil.com', 'test-api-key');
    expect(result.safe).toBe(false);
    expect(result.threats).toContain('MALWARE');
    expect(result.threats).toContain('SOCIAL_ENGINEERING');
  });

  it('handles API errors gracefully', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
    });

    const result = await checkUrl('https://example.com', 'bad-key');
    expect(result.safe).toBeNull();
    expect(result.error).toContain('403');
  });

  it('handles network failures', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    const result = await checkUrl('https://example.com', 'test-key');
    expect(result.safe).toBeNull();
    expect(result.error).toBe('Network error');
  });
});

describe('getTrustLevel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns red for flagged URLs', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        matches: [{ threatType: 'SOCIAL_ENGINEERING' }],
      }),
    });

    const result = await getTrustLevel('https://evil.com', 'api-key');
    expect(result.level).toBe('red');
  });

  it('returns green for safe URLs with no warnings', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    const result = await getTrustLevel('https://google.com', 'api-key');
    expect(result.level).toBe('green');
  });

  it('returns yellow for safe URLs with warnings', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    const result = await getTrustLevel('https://bit.ly/something', 'api-key');
    expect(result.level).toBe('yellow');
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('returns unknown when no API key and no warnings', async () => {
    const result = await getTrustLevel('https://google.com', '');
    expect(result.level).toBe('unknown');
    expect(result.noApiKey).toBe(true);
  });

  it('returns yellow when no API key but has pattern warnings', async () => {
    const result = await getTrustLevel('http://192.168.1.1/phish', '');
    expect(result.level).toBe('yellow');
  });
});
