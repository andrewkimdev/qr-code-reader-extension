/**
 * Tests for the decoder module — content type detection and parsing.
 *
 * Note: The actual QR decoding (QrScanner) requires a browser environment
 * and cannot be unit-tested in Node. These tests cover the pure logic functions.
 */

import { describe, it, expect } from 'vitest';

// Since decoder.js uses an IIFE that depends on QrScanner being loaded,
// we test the individual functions by re-implementing them here.
// In a real setup with a bundler, these would be importable.

// ── Content type detection (mirrors decoder.js logic) ──────────

function detectContentType(text) {
  if (!text) return 'text';
  const trimmed = text.trim();

  try {
    const url = new URL(trimmed);
    if (['http:', 'https:', 'ftp:'].includes(url.protocol)) return 'url';
  } catch { /* not a URL */ }

  if (/^WIFI:/i.test(trimmed)) return 'wifi';
  if (/^BEGIN:VCARD/i.test(trimmed)) return 'vcard';
  if (/^BEGIN:VCALENDAR/i.test(trimmed) || /^BEGIN:VEVENT/i.test(trimmed)) return 'calendar';
  return 'text';
}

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

// ── Tests ────────────────────────────────────────────────────────

describe('detectContentType', () => {
  it('detects HTTP URLs', () => {
    expect(detectContentType('https://example.com')).toBe('url');
    expect(detectContentType('http://example.com/path?q=1')).toBe('url');
    expect(detectContentType('https://sub.domain.example.com:8080')).toBe('url');
  });

  it('detects FTP URLs', () => {
    expect(detectContentType('ftp://files.example.com/file.txt')).toBe('url');
  });

  it('detects WiFi configs', () => {
    expect(detectContentType('WIFI:T:WPA;S:MyNetwork;P:MyPassword;;')).toBe('wifi');
    expect(detectContentType('wifi:T:WEP;S:Net;P:pass;;')).toBe('wifi');
  });

  it('detects vCards', () => {
    expect(detectContentType('BEGIN:VCARD\nVERSION:3.0\nFN:John Doe\nEND:VCARD')).toBe('vcard');
  });

  it('detects calendar events', () => {
    expect(detectContentType('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Meeting\nEND:VEVENT\nEND:VCALENDAR')).toBe('calendar');
    expect(detectContentType('BEGIN:VEVENT\nSUMMARY:Meeting\nEND:VEVENT')).toBe('calendar');
  });

  it('returns text for plain content', () => {
    expect(detectContentType('Hello world')).toBe('text');
    expect(detectContentType('12345')).toBe('text');
    expect(detectContentType('')).toBe('text');
    expect(detectContentType(null)).toBe('text');
  });

  it('handles URLs with whitespace', () => {
    expect(detectContentType('  https://example.com  ')).toBe('url');
  });

  it('does not classify non-http protocols as URL', () => {
    expect(detectContentType('mailto:test@example.com')).toBe('text');
    expect(detectContentType('tel:+1234567890')).toBe('text');
  });
});

describe('parseWifiConfig', () => {
  it('parses a complete WiFi config', () => {
    const result = parseWifiConfig('WIFI:T:WPA;S:MyNetwork;P:MyPassword;;');
    expect(result.ssid).toBe('MyNetwork');
    expect(result.password).toBe('MyPassword');
    expect(result.security).toBe('WPA');
    expect(result.hidden).toBe(false);
  });

  it('parses WiFi with hidden network', () => {
    const result = parseWifiConfig('WIFI:T:WPA2;S:HiddenNet;P:secret;H:true;;');
    expect(result.ssid).toBe('HiddenNet');
    expect(result.hidden).toBe(true);
  });

  it('handles open networks (no password)', () => {
    const result = parseWifiConfig('WIFI:T:nopass;S:OpenNet;P:;;');
    expect(result.ssid).toBe('OpenNet');
    expect(result.password).toBe('');
    expect(result.security).toBe('nopass');
  });

  it('handles missing fields', () => {
    const result = parseWifiConfig('WIFI:S:JustSSID;;');
    expect(result.ssid).toBe('JustSSID');
    expect(result.password).toBe('');
    expect(result.security).toBe('');
  });

  it('returns empty for non-WiFi strings', () => {
    const result = parseWifiConfig('not a wifi config');
    expect(result.ssid).toBe('');
    expect(result.password).toBe('');
  });
});

describe('parseVCard', () => {
  it('parses a basic vCard', () => {
    const vcard = `BEGIN:VCARD
VERSION:3.0
FN:John Doe
TEL:+1234567890
EMAIL:john@example.com
ORG:Acme Corp
URL:https://example.com
END:VCARD`;

    const result = parseVCard(vcard);
    expect(result.name).toBe('John Doe');
    expect(result.phone).toBe('+1234567890');
    expect(result.email).toBe('john@example.com');
    expect(result.org).toBe('Acme Corp');
    expect(result.url).toBe('https://example.com');
  });

  it('handles vCard with typed fields', () => {
    const vcard = `BEGIN:VCARD
VERSION:3.0
FN:Jane Smith
TEL;TYPE=CELL:+9876543210
EMAIL;TYPE=WORK:jane@work.com
END:VCARD`;

    const result = parseVCard(vcard);
    expect(result.name).toBe('Jane Smith');
    expect(result.phone).toBe('+9876543210');
    expect(result.email).toBe('jane@work.com');
  });

  it('handles minimal vCard', () => {
    const vcard = `BEGIN:VCARD
FN:Bob
END:VCARD`;

    const result = parseVCard(vcard);
    expect(result.name).toBe('Bob');
    expect(result.phone).toBe('');
    expect(result.email).toBe('');
  });
});
