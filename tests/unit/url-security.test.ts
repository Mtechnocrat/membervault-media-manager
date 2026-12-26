import { describe, expect, it } from 'vitest';
import {
  isBlockedHostname,
  isBlockedIpAddress,
  parseContentRangeHeader,
  validateAndResolveUrl
} from '@main/services/download/url-security';

describe('URL Security & Content-Range Validation', () => {
  it('blocks loopback, private, link-local, CGNAT, multicast, and mapped IPv6 addresses', () => {
    const blocked = [
      '0.0.0.0',
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '10.255.255.255',
      '100.64.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.0.1',
      '192.168.1.254',
      '224.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:192.168.1.1',
      '::ffff:169.254.169.254',
      '::ffff:7f00:1'
    ];
    for (const ip of blocked) {
      expect(isBlockedIpAddress(ip), `expected ${ip} to be blocked`).toBe(true);
    }
  });

  it('allows public IPv4 and IPv6 addresses', () => {
    expect(isBlockedIpAddress('93.184.216.34')).toBe(false);
    expect(isBlockedIpAddress('8.8.8.8')).toBe(false);
    expect(isBlockedIpAddress('172.15.255.255')).toBe(false);
    expect(isBlockedIpAddress('172.32.0.1')).toBe(false);
    expect(isBlockedIpAddress('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  it('blocks localhost and private hostnames', () => {
    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('localhost.')).toBe(true);
    expect(isBlockedHostname('api.localhost')).toBe(true);
    expect(isBlockedHostname('nas.local')).toBe(true);
    expect(isBlockedHostname('metadata.google.internal')).toBe(true);
    expect(isBlockedHostname('127.0.0.1')).toBe(true);
    expect(isBlockedHostname('[::1]')).toBe(true);
    expect(isBlockedHostname('cdn.example.com')).toBe(false);
  });

  it('blocks hostnames whose DNS resolves to private/loopback IPs (including mixed records)', async () => {
    await expect(
      validateAndResolveUrl('https://evil.example.com/video.mp4', {
        dnsLookup: async () => [{ address: '127.0.0.1', family: 4 }]
      })
    ).rejects.toThrow(/private or reserved IP/i);

    await expect(
      validateAndResolveUrl('https://rebind.example.com/video.mp4', {
        dnsLookup: async () => [
          { address: '93.184.216.34', family: 4 },
          { address: '10.0.0.5', family: 4 }
        ]
      })
    ).rejects.toThrow(/private or reserved IP/i);

    // Public DNS result succeeds and returns pinned address
    const resolved = await validateAndResolveUrl('https://cdn.example.com/video.mp4', {
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }]
    });
    expect(resolved.pinnedAddress).toEqual({ address: '93.184.216.34', family: 4 });
  });

  it('parses valid Content-Range headers and rejects malformed/invalid ones', () => {
    expect(parseContentRangeHeader('bytes 100-199/500')).toEqual({
      start: 100,
      end: 199,
      total: 500
    });
    expect(parseContentRangeHeader('bytes 0-99/*')).toEqual({
      start: 0,
      end: 99,
      total: null
    });
    expect(parseContentRangeHeader(null)).toBeNull();
    expect(parseContentRangeHeader('items 0-10/100')).toBeNull();
    expect(parseContentRangeHeader('bytes 200-100/500')).toBeNull();
    expect(parseContentRangeHeader('bytes 0-500/500')).toBeNull();
    expect(parseContentRangeHeader('bytes */500')).toBeNull();
  });
});
