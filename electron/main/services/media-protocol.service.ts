import fs from 'fs';
import { Readable } from 'stream';
import { protocol } from 'electron';
import type { MediaRepository } from '../database/repositories/media.repository';
import { getMimeTypeForFile } from '../utils/paths';
import { readSubtitleAsVtt } from '../utils/subtitles';
import type { Logger } from './logger.service';

export const MEDIA_PROTOCOL_SCHEME = 'mv-media';

/**
 * Registers the scheme as privileged before Electron emits 'ready'.
 */
export function registerMediaProtocolScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_PROTOCOL_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true
      }
    }
  ]);
}

/**
 * Handles mv-media://media/<mediaId> and mv-media://subtitle/<mediaId>.
 * Resolves IDs via the database only; never accepts raw renderer paths.
 */
export function attachMediaProtocolHandler(
  mediaRepo: MediaRepository,
  logger: Logger
): void {
  protocol.handle(MEDIA_PROTOCOL_SCHEME, async (request) => {
    try {
      const url = new URL(request.url);
      const resourceType = url.hostname;
      const mediaId = decodeURIComponent(url.pathname.replace(/^\/+/, ''));

      if (!mediaId || !/^[A-Za-z0-9_-]+$/.test(mediaId)) {
        return new Response('Invalid media identifier', { status: 400 });
      }

      const record = mediaRepo.getById(mediaId);
      if (!record) {
        return new Response('Media record not found', { status: 404 });
      }

      if (resourceType === 'subtitle') {
        if (!record.subtitlePath || !fs.existsSync(record.subtitlePath)) {
          return new Response('Subtitle not found', { status: 404 });
        }
        const vtt = await readSubtitleAsVtt(record.subtitlePath);
        return new Response(vtt, {
          status: 200,
          headers: {
            'Content-Type': 'text/vtt; charset=utf-8',
            'Cache-Control': 'no-store'
          }
        });
      }

      if (resourceType !== 'media') {
        return new Response('Unsupported media resource', { status: 404 });
      }

      const filePath = record.filePath;
      if (!fs.existsSync(filePath)) {
        mediaRepo.updateAvailability(record.id, 'missing');
        return new Response('Media file missing', { status: 404 });
      }

      const stat = await fs.promises.stat(filePath);
      const fileSize = stat.size;
      const mimeType = record.mimeType || getMimeTypeForFile(filePath);
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (!match) {
          return new Response('Invalid Range header', {
            status: 416,
            headers: { 'Content-Range': `bytes */${fileSize}` }
          });
        }

        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;

        if (isNaN(start) || isNaN(end) || start > end || start >= fileSize) {
          return new Response('Requested range not satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${fileSize}` }
          });
        }

        const chunkSize = end - start + 1;
        const nodeStream = fs.createReadStream(filePath, { start, end });
        const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

        return new Response(webStream, {
          status: 206,
          headers: {
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(chunkSize),
            'Content-Type': mimeType,
            'Cache-Control': 'no-store'
          }
        });
      }

      const nodeStream = fs.createReadStream(filePath);
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
      return new Response(webStream, {
        status: 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(fileSize),
          'Content-Type': mimeType,
          'Cache-Control': 'no-store'
        }
      });
    } catch (err) {
      logger.error(
        `Media protocol error: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
      return new Response('Failed to serve local media', { status: 500 });
    }
  });
}

export function buildMediaPlaybackUrl(mediaId: string): string {
  return `${MEDIA_PROTOCOL_SCHEME}://media/${encodeURIComponent(mediaId)}`;
}

export function buildSubtitleUrl(mediaId: string): string {
  return `${MEDIA_PROTOCOL_SCHEME}://subtitle/${encodeURIComponent(mediaId)}`;
}
