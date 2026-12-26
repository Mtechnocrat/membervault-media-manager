import dns from 'dns';
import net from 'net';
import { isSafeYouTubeUrl } from '@shared/youtube';

export interface ResolvedAddress {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<ResolvedAddress[]>;

export interface UrlSecurityOptions {
  allowLoopbackHttpForTesting?: boolean;
  dnsLookup?: DnsLookupFn;
}

export interface ValidatedUrlTarget {
  url: URL;
  pinnedAddress: ResolvedAddress;
}

export interface ParsedContentRange {
  start: number;
  end: number;
  total: number | null;
}

/**
 * Typed error carrying whether a partial .part file can safely be retained for retry/resume.
 */
export class DownloadError extends Error {
  public readonly code: string;
  public readonly resumable: boolean;

  constructor(code: string, message: string, resumable = false) {
    super(message);
    this.name = 'DownloadError';
    this.code = code;
    this.resumable = resumable;
  }
}

export function defaultDnsLookup(hostname: string): Promise<ResolvedAddress[]> {
  return dns.promises.lookup(hostname, { all: true, verbatim: true });
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;

  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast

  return false;
}

function isLoopbackIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? '';
  if (ip === '::1') return true;
  if (ip.startsWith('127.')) return true;
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) return mapped.startsWith('127.');
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const high = parseInt(hexMatch[1], 16);
      return ((high >> 8) & 0xff) === 127;
    }
  }
  return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? '';
  const version = net.isIP(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('ff')) return true; // ff00::/8 multicast
    if (ip.startsWith('2001:db8:') || ip.startsWith('2001:0db8:')) return true; // documentation

    // IPv4-mapped IPv6: ::ffff:127.0.0.1 or ::ffff:7f00:1
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (net.isIPv4(mapped)) {
        return isBlockedIpv4(mapped);
      }
      const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexMatch) {
        const high = parseInt(hexMatch[1], 16);
        const low = parseInt(hexMatch[2], 16);
        const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
        return isBlockedIpv4(ipv4);
      }
      return true;
    }
    return false;
  }
  return true;
}

export function isBlockedHostname(
  rawHostname: string,
  allowLoopbackHttpForTesting = false
): boolean {
  const cleaned = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!cleaned) return true;

  if (allowLoopbackHttpForTesting && (cleaned === 'localhost' || cleaned === '127.0.0.1' || cleaned === '::1')) {
    return false;
  }

  if (
    cleaned === 'localhost' ||
    cleaned.endsWith('.localhost') ||
    cleaned.endsWith('.local') ||
    cleaned.endsWith('.internal') ||
    cleaned.endsWith('.home.arpa') ||
    cleaned === 'metadata.google.internal'
  ) {
    return true;
  }

  if (net.isIP(cleaned) !== 0) {
    return isBlockedIpAddress(cleaned);
  }

  return false;
}

/**
 * Performs syntactic URL validation (no DNS I/O).
 */
export function isSyntaxAllowedUrl(
  rawUrl: string,
  allowLoopbackHttpForTesting = false
): boolean {
  if (isSafeYouTubeUrl(rawUrl)) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;

  const isHttps = parsed.protocol === 'https:';
  const isAllowedTestHttp =
    allowLoopbackHttpForTesting &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]');

  if (!isHttps && !isAllowedTestHttp) return false;
  if (isBlockedHostname(parsed.hostname, allowLoopbackHttpForTesting)) return false;

  return true;
}

/**
 * Validates scheme, credentials, YouTube exclusion, hostname, and resolves DNS,
 * returning a pinned IP address to prevent DNS rebinding (TOCTOU).
 */
export async function validateAndResolveUrl(
  rawUrl: string,
  options: UrlSecurityOptions = {}
): Promise<ValidatedUrlTarget> {
  const allowLoopback = Boolean(options.allowLoopbackHttpForTesting);
  const dnsLookup = options.dnsLookup ?? defaultDnsLookup;

  if (isSafeYouTubeUrl(rawUrl)) {
    throw new DownloadError(
      'YOUTUBE_URL',
      'YouTube links are online-only and cannot be downloaded directly.',
      false
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new DownloadError('INVALID_URL', 'Invalid URL format.', false);
  }

  if (parsed.username || parsed.password) {
    throw new DownloadError('UNSAFE_URL', 'URLs with embedded credentials are not allowed.', false);
  }

  const isHttps = parsed.protocol === 'https:';
  const isAllowedTestHttp =
    allowLoopback &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]');

  if (!isHttps && !isAllowedTestHttp) {
    throw new DownloadError(
      'UNSAFE_SCHEME',
      'Only HTTPS media URLs are allowed.',
      false
    );
  }

  const rawHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (isBlockedHostname(rawHost, allowLoopback)) {
    throw new DownloadError(
      'BLOCKED_HOST',
      `Blocked unsafe or private network destination (${rawHost}).`,
      false
    );
  }

  // IP literal — no DNS lookup required
  const ipVersion = net.isIP(rawHost);
  if (ipVersion !== 0) {
    if (isBlockedIpAddress(rawHost) && !(allowLoopback && isLoopbackIp(rawHost))) {
      throw new DownloadError(
        'BLOCKED_IP',
        `Blocked private or reserved IP address (${rawHost}).`,
        false
      );
    }
    return {
      url: parsed,
      pinnedAddress: { address: rawHost, family: ipVersion }
    };
  }

  // Hostname — resolve all records and verify every single IP is safe
  let records: ResolvedAddress[];
  try {
    records = await dnsLookup(rawHost);
  } catch (err) {
    throw new DownloadError(
      'DNS_ERROR',
      `Failed to resolve hostname "${rawHost}": ${err instanceof Error ? err.message : 'DNS lookup error'}`,
      true
    );
  }

  if (!records || records.length === 0) {
    throw new DownloadError('DNS_ERROR', `Hostname "${rawHost}" did not resolve to any IP address.`, true);
  }

  for (const rec of records) {
    if (isBlockedIpAddress(rec.address) && !(allowLoopback && isLoopbackIp(rec.address))) {
      throw new DownloadError(
        'BLOCKED_DNS_IP',
        `Blocked destination: "${rawHost}" resolved to a private or reserved IP (${rec.address}).`,
        false
      );
    }
  }

  return {
    url: parsed,
    pinnedAddress: records[0]
  };
}

/**
 * Strictly parses an HTTP Content-Range header of the form: bytes <start>-<end>/<total|*>
 */
export function parseContentRangeHeader(header: string | null): ParsedContentRange | null {
  if (!header) return null;
  const trimmed = header.trim();
  const match = trimmed.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!match) return null;

  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = match[3] === '*' ? null : Number(match[3]);

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) {
    return null;
  }
  if (total !== null) {
    if (!Number.isSafeInteger(total) || total <= 0 || end >= total || start >= total) {
      return null;
    }
  }

  return { start, end, total };
}
