import http from 'http';
import type { AppContext } from '../../ipc/context';
import type { Logger } from '../logger.service';

const CAPTURE_PORT = 43197;
const MAX_BODY_BYTES = 16 * 1024;

export class DownloadCaptureService {
  private server: http.Server | null = null;

  constructor(
    private readonly ctx: AppContext,
    private readonly logger: Logger
  ) {}

  public start(): void {
    if (this.server) return;
    this.server = http.createServer((request, response) => {
      void this.handleRequest(request, response);
    });
    this.server.on('error', (err) => {
      this.logger.warn(`Direct-link capture bridge unavailable: ${err.message}`);
    });
    this.server.listen(CAPTURE_PORT, '127.0.0.1');
  }

  public async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server?.listening) return;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private isExtensionOrigin(origin: string | undefined): origin is string {
    return Boolean(origin && /^(?:chrome-extension|moz-extension):\/\/[a-z0-9-]+$/i.test(origin));
  }

  private async handleRequest(
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): Promise<void> {
    const origin = request.headers.origin;
    if (!this.isExtensionOrigin(origin)) {
      response.writeHead(403).end();
      return;
    }

    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.setHeader('Vary', 'Origin');

    if (request.method === 'OPTIONS' && request.url === '/capture') {
      response.writeHead(204).end();
      return;
    }
    if (request.method !== 'POST' || request.url !== '/capture') {
      response.writeHead(404).end();
      return;
    }

    try {
      const chunks: Buffer[] = [];
      let bodyBytes = 0;
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
        bodyBytes += buffer.byteLength;
        if (bodyBytes > MAX_BODY_BYTES) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(buffer);
      }

      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { url?: unknown };
      if (typeof payload.url !== 'string' || payload.url.length > 8192) {
        response.writeHead(400).end(JSON.stringify({ error: 'Invalid media URL.' }));
        return;
      }

      const probe = await this.ctx.downloadManager.probeUrl(payload.url);
      if (!probe.downloadable) {
        response.writeHead(422, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: probe.reason ?? 'Unsupported direct media URL.' }));
        this.ctx.requestDownloadsCenter(
          `Link was not queued: ${probe.reason ?? 'not a supported direct media file.'}`
        );
        return;
      }

      const item = await this.ctx.downloadManager.enqueue({
        sourceUrl: payload.url,
        title: probe.fileName?.replace(/\.[^.]+$/, '')
      });
      this.ctx.requestDownloadsCenter(`Added “${item.fileName ?? item.videoTitle}” to Download Center.`);
      response.writeHead(202, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ accepted: true, downloadId: item.id }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to queue direct media URL.';
      this.logger.warn(`Could not capture direct media URL: ${message}`);
      this.ctx.requestDownloadsCenter(`Could not queue captured link: ${message}`);
      if (!response.headersSent) {
        response.writeHead(400, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: message }));
      }
    }
  }
}
