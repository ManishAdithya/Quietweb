import { describe, expect, it } from 'vitest';
import { checkRestricted, isThirdParty, normalizeHost, parseUserDomain, registrableDomain, sanitizePath, sanitizeUrl } from '../../src/core/domain';

describe('normalizeHost', () => {
  it('lower-cases, strips trailing dot and validates', () => {
    expect(normalizeHost(' WWW.Example.COM. ')).toBe('www.example.com');
    expect(normalizeHost('a..b')).toBeNull();
    expect(normalizeHost('bad host')).toBeNull();
    expect(normalizeHost('')).toBeNull();
    expect(normalizeHost(42)).toBeNull();
    expect(normalizeHost('x'.repeat(300))).toBeNull();
  });
  it('accepts IPs and rejects invalid octets', () => {
    expect(normalizeHost('192.168.0.1')).toBe('192.168.0.1');
    expect(normalizeHost('300.1.1.1')).toBeNull();
    expect(normalizeHost('[::1]')).toBe('[::1]');
  });
});

describe('registrableDomain', () => {
  it('uses the public suffix list', () => {
    expect(registrableDomain('a.b.example.co.uk')).toBe('example.co.uk');
    expect(registrableDomain('ad.doubleclick.net')).toBe('doubleclick.net');
  });
  it('honours private suffixes', () => {
    expect(registrableDomain('alice.github.io')).toBe('alice.github.io');
    expect(isThirdParty('alice.github.io', 'bob.github.io')).toBe(true);
  });
  it('treats *.localhost labels as separate sites', () => {
    expect(registrableDomain('s3.adnet-sim.localhost')).toBe('adnet-sim.localhost');
    expect(isThirdParty('adnet-sim.localhost', 'news.localhost')).toBe(true);
    expect(registrableDomain('localhost')).toBe('localhost');
    expect(registrableDomain('127.0.0.1')).toBe('127.0.0.1');
  });
  it('subdomains of the same site are first-party', () => {
    expect(isThirdParty('cdn.example.com', 'www.example.com')).toBe(false);
  });
});

describe('sanitisation never keeps query strings or identifiers', () => {
  it('drops query, fragment and credentials', () => {
    expect(sanitizeUrl('https://user:pw@example.com/p?a=secret#frag')).toBe('https://example.com/p');
  });
  it('masks identifier-looking path segments', () => {
    expect(sanitizePath('/u/alice@example.com/x')).toBe('/u/:email/x');
    expect(sanitizePath('/order/1234567/a')).toBe('/order/:n/a');
    expect(sanitizePath('/s/0123456789abcdef0123')).toBe('/s/:id');
    expect(sanitizePath('/t/xyzQRS1234567890uvwTUV123456')).toBe('/t/:token');
  });
  it('truncates long paths', () => {
    expect(sanitizePath('/' + 'a'.repeat(400)).length).toBeLessThanOrEqual(121);
  });
  it('handles malformed URLs', () => {
    expect(sanitizeUrl('not a url')).toBe('');
    expect(sanitizePath('/%E0%A4%A')).toBe('/%E0%A4%A');
  });
});

describe('checkRestricted', () => {
  it.each([
    ['chrome://settings', true],
    ['about:blank', true],
    ['chrome-extension://abc/popup.html', true],
    ['https://chromewebstore.google.com/detail/x', true],
    ['data:text/html,hi', true],
    ['file:///C:/x.html', true],
    ['https://example.com', false],
    [undefined, true],
  ])('%s -> restricted=%s', (url, restricted) => {
    expect(checkRestricted(url as string | undefined).restricted).toBe(restricted);
  });
  it('allows file URLs when access is granted', () => {
    expect(checkRestricted('file:///C:/x.html', true).restricted).toBe(false);
  });
});

describe('parseUserDomain', () => {
  it('accepts domains and URLs, rejects junk', () => {
    expect(parseUserDomain('https://Ads.Example.com/path')).toBe('ads.example.com');
    expect(parseUserDomain('tracker.net')).toBe('tracker.net');
    expect(parseUserDomain('  ')).toBeNull();
    expect(parseUserDomain('not a domain')).toBeNull();
  });
});
