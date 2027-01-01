import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import type { ProbeUrlResult } from '@shared/types';
import { isSafeYouTubeUrl, sanitizeFilename } from '@shared/youtube';
import { getMimeTypeForFile, SUPPORTED_VIDEO_EXTENSIONS } from '../../../utils/paths';
import {
  DownloadError,
  isSyntaxAllowedUrl,
  parseContentRangeHeader,
  validateAndResolveUrl,
  type DnsLookupFn,
  type ResolvedAddress
} from '../url-security';
import type {
  DownloadProvider,
  ProviderDownloadRequest,
  ProviderDownloadResult
} from './download-provider';

const MIME_TO_EXT: Record<string, string> = {
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/ogg': '.ogg',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'application/octet-stream': '.mp4'
};

export interface AuthorizedHttpProviderOptions {
  /**
   * Strictly false in production. Enabled only for local loopback HTTP test servers.
   */
  allowLoopbackHttpForTesting?: boolean;
  /**
   * Optional DNS lookup override for deterministic security/rebinding tests.
   */
  dnsLookup?: DnsLookupFn;
}

function responseType(name: string, mime: string) {
  if (
    /\.zip$/i.test(name) &&
    ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'].includes(mime)
  )
    return 'application/zip';
  return mime === 'application/octet-stream' ? getMimeTypeForFile(name) : mime;
}

function getHeaderString(headers: http.IncomingHttpHeaders, name: string): string | null {
  const val = headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] ?? null;
  return typeof val === 'string' ? val : null;
}

function isResumableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function parseContentLength(headers: http.IncomingHttpHeaders): number | null {
  const value = getHeaderString(headers, 'content-length');
  if (!value || !/^\d+$/.test(value)) return null;
  const length = Number(value);
  return Number.isSafeInteger(length) ? length : null;
}

export class AuthorizedHttpProvider implements DownloadProvider {
  public readonly id = 'authorized_http' as const;
  public readonly displayName = 'Authorized HTTPS Media';
  private readonly allowLoopbackHttpForTesting: boolean;
  private readonly dnsLookup?: DnsLookupFn;

  constructor(options: AuthorizedHttpProviderOptions = {}) {
    this.allowLoopbackHttpForTesting = Boolean(options.allowLoopbackHttpForTesting);
    this.dnsLookup = options.dnsLookup;
  }

  public canHandle(url: string): boolean {
    return isSyntaxAllowedUrl(url, this.allowLoopbackHttpForTesting);
  }

  private extractFileName(
    urlStr: string,
    contentDisposition: string | null,
    mimeType: string
  ): string {
    if (contentDisposition) {
      const utf8Match = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
      if (utf8Match?.[1]) {
        try {
          return sanitizeFilename(decodeURIComponent(utf8Match[1]));
        } catch {
          // Fall through
        }
      }
      const basicMatch = contentDisposition.match(/filename\s*=\s*"?([^";\r\n]+)"?/i);
      if (basicMatch?.[1]) {
        return sanitizeFilename(basicMatch[1]);
      }
    }

    try {
      const parsed = new URL(urlStr);
      const base = path.basename(decodeURIComponent(parsed.pathname));
      if (base && base !== '/' && base.includes('.')) {
        return sanitizeFilename(base);
      }
    } catch {
      // Fall through
    }

    const ext = MIME_TO_EXT[mimeType.toLowerCase()] ?? '.mp4';
    return `authorized-media${ext}`;
  }

  private isSupportedMedia(fileName: string, mimeType: string): boolean {
    const lowerMime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
    // Recheck both fields on GET, even if HEAD reported a safe video.
    const ext = path.extname(fileName).toLowerCase();
    if (ext === '.zip') return lowerMime === 'application/zip';
    return (
      ext in SUPPORTED_VIDEO_EXTENSIONS &&
      (lowerMime.startsWith('video/') || lowerMime === 'application/octet-stream')
    );
  }

  /**
   * Opens an HTTP(S) request pinned to the already-validated DNS address to prevent
   * DNS rebinding (TOCTOU) between validation and socket connect.
   */
  private sendPinnedRequest(
    targetUrl: URL,
    pinned: ResolvedAddress,
    method: 'HEAD' | 'GET',
    headers: Record<string, string>,
    signal?: AbortSignal
  ): Promise<http.IncomingMessage> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Download aborted', 'AbortError'));
        return;
      }

      const isHttps = targetUrl.protocol === 'https:';
      const transport = isHttps ? https : http;
      const port = targetUrl.port ? Number(targetUrl.port) : isHttps ? 443 : 80;

      const pinnedLookup: http.RequestOptions['lookup'] = (_host, opts, callback) => {
        if (typeof opts === 'object' && opts !== null && opts.all) {
          callback(null, [{ address: pinned.address, family: pinned.family }]);
          return;
        }
        callback(null, pinned.address, pinned.family);
      };

      const reqOptions: https.RequestOptions = {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method,
        headers: {
          Host: targetUrl.host,
          ...headers
        },
        lookup: pinnedLookup,
        signal,
        timeout: 30000
      };

      if (isHttps) {
        reqOptions.servername = targetUrl.hostname;
        reqOptions.rejectUnauthorized = true;
      }

      const req = transport.request(reqOptions, (res) => {
        resolve(res);
      });

      req.on('timeout', () => {
        req.destroy(new DownloadError('NETWORK_TIMEOUT', 'Connection timed out.', true));
      });

      req.on('error', (err) => {
        if (signal?.aborted || err.name === 'AbortError') {
          reject(new DOMException('Download aborted', 'AbortError'));
          return;
        }
        if (err instanceof DownloadError) {
          reject(err);
          return;
        }
        reject(
          new DownloadError('NETWORK_ERROR', err.message || 'Network connection error.', true)
        );
      });

      req.end();
    });
  }

  private async requestWithSafeRedirects(
    initialUrl: string,
    method: 'HEAD' | 'GET',
    headers: Record<string, string>,
    signal?: AbortSignal,
    maxRedirects = 5
  ): Promise<{ response: http.IncomingMessage; finalUrl: string }> {
    let currentUrl = initialUrl;

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      let validated;
      try {
        validated = await validateAndResolveUrl(currentUrl, {
          allowLoopbackHttpForTesting: this.allowLoopbackHttpForTesting,
          dnsLookup: this.dnsLookup
        });
      } catch (err) {
        if (hop > 0 && err instanceof DownloadError) {
          throw new DownloadError(
            'BLOCKED_REDIRECT',
            `Blocked unsafe redirect target: ${err.message}`,
            false
          );
        }
        throw err;
      }

      const response = await this.sendPinnedRequest(
        validated.url,
        validated.pinnedAddress,
        method,
        headers,
        signal
      );

      const status = response.statusCode ?? 0;
      const isRedirect =
        status === 301 || status === 302 || status === 303 || status === 307 || status === 308;

      if (!isRedirect) {
        return { response, finalUrl: validated.url.toString() };
      }

      const location = getHeaderString(response.headers, 'location');
      response.resume();
      response.destroy();

      if (!location) {
        throw new DownloadError(
          'INVALID_REDIRECT',
          `HTTP ${status} redirect missing Location header.`,
          false
        );
      }

      let nextUrl: string;
      try {
        nextUrl = new URL(location, validated.url).toString();
      } catch {
        throw new DownloadError('INVALID_REDIRECT', 'Blocked malformed redirect URL.', false);
      }

      if (isSafeYouTubeUrl(nextUrl)) {
        throw new DownloadError(
          'BLOCKED_REDIRECT',
          'Blocked redirect to YouTube. YouTube links are online-only.',
          false
        );
      }

      // Next loop iteration validates scheme, private IP, and DNS on nextUrl
      currentUrl = nextUrl;
    }

    throw new DownloadError(
      'TOO_MANY_REDIRECTS',
      `Too many redirects (exceeded ${maxRedirects} hops).`,
      false
    );
  }

  public async probe(url: string): Promise<ProbeUrlResult> {
    if (!this.canHandle(url)) {
      return {
        provider: this.id,
        downloadable: false,
        fileName: null,
        mimeType: null,
        totalBytes: null,
        supportsRange: false,
        reason:
          'Only direct HTTPS media URLs to public destinations (no localhost, private IPs, or credentials) are supported.'
      };
    }

    try {
      let { response, finalUrl } = await this.requestWithSafeRedirects(url, 'HEAD', {});
      let status = response.statusCode ?? 0;
      response.resume();

      if (status === 405 || status === 403 || status === 501) {
        const retried = await this.requestWithSafeRedirects(finalUrl, 'GET', {
          Range: 'bytes=0-0'
        });
        response = retried.response;
        finalUrl = retried.finalUrl;
        status = response.statusCode ?? 0;
        response.resume();
        response.destroy();
      }

      if ((status < 200 || status >= 300) && status !== 206) {
        return {
          provider: this.id,
          downloadable: false,
          fileName: null,
          mimeType: null,
          totalBytes: null,
          supportsRange: false,
          reason: `Server responded with HTTP ${status}.`
        };
      }

      const rawMime =
        getHeaderString(response.headers, 'content-type') ?? 'application/octet-stream';
      const mimeBase = rawMime.split(';')[0]?.trim().toLowerCase() || 'application/octet-stream';
      const fileName = this.extractFileName(
        finalUrl,
        getHeaderString(response.headers, 'content-disposition'),
        mimeBase
      );

      let totalBytes: number | null = null;
      const parsedRange = parseContentRangeHeader(
        getHeaderString(response.headers, 'content-range')
      );
      if (parsedRange?.total !== null && parsedRange?.total !== undefined) {
        totalBytes = parsedRange.total;
      } else {
        const len = getHeaderString(response.headers, 'content-length');
        if (len && /^\d+$/.test(len)) {
          totalBytes = parseInt(len, 10);
        }
      }

      const acceptRanges = (getHeaderString(response.headers, 'accept-ranges') ?? '').toLowerCase();
      const supportsRange = acceptRanges.includes('bytes') || status === 206;
      const resolvedMime = responseType(fileName, mimeBase);

      if (!this.isSupportedMedia(fileName, resolvedMime)) {
        return {
          provider: this.id,
          downloadable: false,
          fileName,
          mimeType: resolvedMime,
          totalBytes,
          supportsRange,
          reason: `Unsupported media type (${resolvedMime}). Provide a direct MP4, WebM, MOV, MKV, OGG or ZIP URL.`
        };
      }

      return {
        provider: this.id,
        downloadable: true,
        fileName,
        mimeType: resolvedMime,
        totalBytes,
        supportsRange
      };
    } catch (err) {
      return {
        provider: this.id,
        downloadable: false,
        fileName: null,
        mimeType: null,
        totalBytes: null,
        supportsRange: false,
        reason: err instanceof Error ? err.message : 'Unable to reach the media URL.'
      };
    }
  }

  public async download(request: ProviderDownloadRequest): Promise<ProviderDownloadResult> {
    let resumeOffset = request.resumeFromBytes > 0 ? request.resumeFromBytes : 0;
    const rangeHeaders: Record<string, string> = {};

    if (resumeOffset > 0) {
      rangeHeaders['Range'] = `bytes=${resumeOffset}-`;
      if (request.expectedEtag) {
        rangeHeaders['If-Range'] = request.expectedEtag;
      }
    }

    let { response, finalUrl } = await this.requestWithSafeRedirects(
      request.url,
      'GET',
      rangeHeaders,
      request.signal
    );
    let status = response.statusCode ?? 0;
    let isResuming = false;
    let parsedRange = parseContentRangeHeader(getHeaderString(response.headers, 'content-range'));

    if (resumeOffset > 0) {
      if (status === 206) {
        const contentLength = parseContentLength(response.headers);
        const rangeMatchesOffset =
          parsedRange !== null &&
          parsedRange.start === resumeOffset &&
          (request.expectedTotalBytes == null ||
            parsedRange.total === request.expectedTotalBytes) &&
          (parsedRange.total === null || parsedRange.end === parsedRange.total - 1);
        const rangeLengthMatches =
          parsedRange !== null &&
          (contentLength === null || contentLength === parsedRange.end - parsedRange.start + 1);

        if (rangeMatchesOffset && rangeLengthMatches) {
          isResuming = true;
        } else {
          // Server sent invalid or mismatched Content-Range — restart safely from byte 0
          response.resume();
          response.destroy();
          resumeOffset = 0;
          const fresh = await this.requestWithSafeRedirects(request.url, 'GET', {}, request.signal);
          response = fresh.response;
          finalUrl = fresh.finalUrl;
          status = response.statusCode ?? 0;
          parsedRange = parseContentRangeHeader(getHeaderString(response.headers, 'content-range'));
        }
      } else if (status === 416) {
        // Requested range invalid for current resource — restart cleanly from byte 0
        response.resume();
        response.destroy();
        resumeOffset = 0;
        const fresh = await this.requestWithSafeRedirects(request.url, 'GET', {}, request.signal);
        response = fresh.response;
        finalUrl = fresh.finalUrl;
        status = response.statusCode ?? 0;
        parsedRange = parseContentRangeHeader(getHeaderString(response.headers, 'content-range'));
      } else if (status === 200) {
        // Server ignored Range and returned full content — overwrite from byte 0
        resumeOffset = 0;
      }
    }

    if (status !== 200 && status !== 206) {
      response.resume();
      response.destroy();
      throw new DownloadError(
        `HTTP_${status}`,
        `HTTP ${status}: Failed to download authorized media.`,
        isResumableHttpStatus(status)
      );
    }

    // If a non-resume request somehow got 206 with non-zero start, fail safely
    if (
      status === 206 &&
      (!parsedRange ||
        parsedRange.start !== 0 ||
        parsedRange.total === null ||
        parsedRange.end !== parsedRange.total - 1)
    ) {
      response.resume();
      response.destroy();
      throw new DownloadError(
        'INVALID_CONTENT_RANGE',
        'Server returned an invalid partial response starting offset.',
        false
      );
    }

    const rawMime = getHeaderString(response.headers, 'content-type') ?? 'application/octet-stream';
    const mimeBase = rawMime.split(';')[0]?.trim().toLowerCase() || 'application/octet-stream';
    const fileName = this.extractFileName(
      finalUrl,
      getHeaderString(response.headers, 'content-disposition'),
      mimeBase
    );
    const resolvedMime = responseType(fileName, mimeBase);

    if (!this.isSupportedMedia(fileName, resolvedMime)) {
      response.resume();
      response.destroy();
      throw new DownloadError(
        'UNSUPPORTED_MEDIA',
        `Unsupported media content type (${resolvedMime}). Choose a supported video or ZIP archive.`,
        false
      );
    }

    const acceptRanges = (getHeaderString(response.headers, 'accept-ranges') ?? '').toLowerCase();
    const supportsRange = acceptRanges.includes('bytes') || status === 206;
    const etag = getHeaderString(response.headers, 'etag');

    let totalBytes: number | null = null;
    if (status === 206 && parsedRange?.total !== null && parsedRange?.total !== undefined) {
      totalBytes = parsedRange.total;
    } else {
      const contentLength = parseContentLength(response.headers);
      if (contentLength !== null) totalBytes = contentLength + (isResuming ? resumeOffset : 0);
    }

    const remainingBytes = totalBytes !== null ? Math.max(0, totalBytes - resumeOffset) : 0;
    if (remainingBytes > 0) {
      await request.onDiskSpaceCheck(remainingBytes);
    }

    await fs.promises.mkdir(path.dirname(request.tempPath), { recursive: true });
    const writeStream = fs.createWriteStream(request.tempPath, {
      flags: isResuming ? 'a' : 'w'
    });

    let downloadedBytes = resumeOffset;
    const expectedResponseBytes =
      status === 206 && parsedRange ? parsedRange.end - parsedRange.start + 1 : null;
    let receivedResponseBytes = 0;
    const startedAt = Date.now();
    let lastEmitAt = 0;

    const emitSnapshot = (force = false) => {
      const now = Date.now();
      if (!force && now - lastEmitAt < 200) return;
      lastEmitAt = now;
      const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
      const sessionBytes = downloadedBytes - resumeOffset;
      const speedBytesPerSec = sessionBytes / elapsedSec;
      const remaining = totalBytes !== null ? Math.max(0, totalBytes - downloadedBytes) : null;
      const etaSeconds =
        remaining !== null && speedBytesPerSec > 0 ? remaining / speedBytesPerSec : null;
      const progressPercent =
        totalBytes && totalBytes > 0
          ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 1000) / 10)
          : 0;

      request.onProgress({
        downloadedBytes,
        totalBytes,
        progressPercent,
        speedBytesPerSec,
        etaSeconds,
        supportsRange,
        etag,
        mimeType: resolvedMime,
        fileName
      });
    };

    try {
      for await (const chunk of response) {
        if (request.signal.aborted) {
          throw new DOMException('Download aborted', 'AbortError');
        }
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
        if (buf.byteLength > 0) {
          await new Promise<void>((resolve, reject) => {
            const canContinue = writeStream.write(buf, (err) => {
              if (err) reject(err);
              else if (canContinue) resolve();
            });
            if (!canContinue) {
              writeStream.once('drain', resolve);
            }
          });
          downloadedBytes += buf.byteLength;
          receivedResponseBytes += buf.byteLength;
          emitSnapshot(false);
        }
      }

      await new Promise<void>((resolve, reject) => {
        writeStream.end((err?: Error | null) => {
          if (err) reject(err);
          else resolve();
        });
      });
    } catch (err) {
      response.destroy();
      await new Promise<void>((resolve) => writeStream.end(() => resolve()));
      if (request.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw new DOMException('Download aborted', 'AbortError');
      }
      if (err instanceof DownloadError) {
        throw err;
      }
      throw new DownloadError(
        'STREAM_INTERRUPTED',
        err instanceof Error ? err.message : 'Download stream interrupted.',
        supportsRange
      );
    }

    if (expectedResponseBytes !== null && receivedResponseBytes !== expectedResponseBytes) {
      throw new DownloadError(
        'INVALID_CONTENT_RANGE',
        `Partial response body length did not match Content-Range (${receivedResponseBytes} of ${expectedResponseBytes} bytes).`,
        false
      );
    }

    if (totalBytes !== null && downloadedBytes !== totalBytes) {
      throw new DownloadError(
        'INCOMPLETE_DOWNLOAD',
        `Incomplete download: received ${downloadedBytes} of ${totalBytes} expected bytes.`,
        supportsRange
      );
    }

    emitSnapshot(true);
    return {
      downloadedBytes,
      totalBytes: totalBytes ?? downloadedBytes,
      mimeType: resolvedMime,
      fileName,
      supportsRange,
      etag
    };
  }
}
