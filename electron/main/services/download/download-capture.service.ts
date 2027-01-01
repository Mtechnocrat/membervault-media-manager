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
    this.server.on('listening', () => {
      this.ctx.extensionPresence.listening = true;
    });
    this.server.on('close', () => {
      this.ctx.extensionPresence.listening = false;
    });
    this.server.on('error', (err) => {
      this.ctx.extensionPresence.listening = false;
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
    // A one-use local launch page identifies the chosen tab before any
    // redirects. Never include the session id in the external URL or referrer.
    if (
      request.method === 'GET' &&
      request.headers.host === '127.0.0.1:43197' &&
      /^\/launch\/[a-f0-9-]{36}$/.test(request.url ?? '')
    ) {
      const target = this.ctx.handoff.launchProvider(request.url!.slice('/launch/'.length));
      if (!target) {
        response.writeHead(404).end();
        return;
      }
      const safe = new URL(target).href
        .replaceAll('&', '&amp;')
        .replaceAll('"', '&quot;')
        .replaceAll('<', '&lt;');
      response
        .writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-store'
        })
        .end(
          `<!doctype html><meta http-equiv="refresh" content="1;url=${safe}"><title>MemberVault</title>Opening the selected provider…`
        );
      return;
    }
    const origin = request.headers.origin;
    if (!this.isExtensionOrigin(origin)) {
      response.writeHead(403).end();
      return;
    }

    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.setHeader('Vary', 'Origin');

    if (
      request.method === 'OPTIONS' &&
      (request.url === '/preview' ||
        request.url === '/provider' ||
        request.url === '/catalog' ||
        request.url === '/hello' ||
        request.url === '/capture' ||
        request.url === '/zip' ||
        request.url === '/finished')
    ) {
      response.writeHead(204).end();
      return;
    }
    if (request.method === 'POST' && request.url === '/zip') {
      response
        .writeHead(this.ctx.handoff.canCaptureZip ? 200 : 403, {
          'Cache-Control': 'no-store'
        })
        .end();
      return;
    }
    if (
      request.method !== 'POST' ||
      (request.url !== '/preview' &&
        request.url !== '/provider' &&
        request.url !== '/catalog' &&
        request.url !== '/hello' &&
        request.url !== '/capture' &&
        request.url !== '/finished')
    ) {
      response.writeHead(404).end();
      return;
    }

    const handoff = this.ctx.handoff;
    let receipt: string | null = null;
    const resumeBrowser = (message: string) => {
      const watchId = receipt && handoff.fallback(receipt) ? receipt : undefined;
      if (!response.headersSent)
        response
          .writeHead(422, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ error: message, watchId }));
      if (!watchId && !receipt) this.ctx.requestDownloadsCenter('Link was not queued. ' + message);
    };
    try {
      const chunks: Buffer[] = [];
      let bodyBytes = 0;
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
        bodyBytes += buffer.byteLength;
        if (
          bodyBytes >
          (request.url === '/preview'
            ? 910000
            : request.url === '/catalog'
              ? 256 * 1024
              : MAX_BODY_BYTES)
        ) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(buffer);
      }

      const body = Buffer.concat(chunks).toString('utf8');
      if (request.url === '/preview') {
        const accepted = handoff.receivePreview(JSON.parse(body), origin);
        response.writeHead(accepted ? 204 : 409, { 'Cache-Control': 'no-store' }).end();
        return;
      }
      if (request.url === '/provider') {
        const ticket = handoff.providerEvent(JSON.parse(body), origin);
        if (!ticket) response.writeHead(409).end();
        else
          response
            .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
            .end(JSON.stringify(ticket));
        return;
      }
      if (request.url === '/catalog') {
        response.setHeader('Cache-Control', 'no-store');
        if (!body) {
          const ticket = handoff.catalogTicket;
          if (!ticket) response.writeHead(204).end();
          else
            response
              .writeHead(200, { 'Content-Type': 'application/json' })
              .end(JSON.stringify(ticket));
          return;
        }
        let data: unknown;
        try {
          data = JSON.parse(body);
        } catch {
          response.writeHead(400).end();
          return;
        }
        const accepted = handoff.receiveCatalog(data);
        response.writeHead(accepted ? 202 : 409).end();
        if (accepted) {
          const win = this.ctx.getMainWindow();
          if (win && !win.isDestroyed()) {
            if (win.isMinimized()) win.restore();
            win.show();
            win.focus();
          }
        }
        return;
      }
      const payload = JSON.parse(body) as {
        version?: unknown;
        browser?: unknown;
        providerAccess?: boolean;
        url?: unknown;
        zip?: boolean;
        manual?: boolean;
        watchId?: unknown;
        state?: unknown;
      };
      if (request.url === '/hello') {
        const valid = this.ctx.extensionPresence.seen(
          origin,
          payload.version,
          payload.providerAccess === true,
          payload.browser
        );
        response.writeHead(valid ? 204 : 400).end();
        return;
      }
      if (request.url === '/finished') {
        const valid =
          typeof payload.watchId === 'string' &&
          (payload.state === 'complete' || payload.state === 'interrupted') &&
          handoff.finish(payload.watchId, origin, payload.state);
        response.writeHead(valid ? 204 : 403).end();
        return;
      }
      if (typeof payload.url !== 'string' || payload.url.length > 8192) {
        response.writeHead(400).end(JSON.stringify({ error: 'Invalid media URL.' }));
        return;
      }

      receipt = payload.manual ? null : handoff.claim(payload.zip === true, origin);
      if (payload.zip && !receipt) {
        response.writeHead(403).end();
        return;
      }
      const probe = await this.ctx.downloadManager.probeUrl(payload.url);
      if (response.destroyed || (receipt && !handoff.owns(receipt))) {
        if (!response.destroyed) response.writeHead(409).end();
        return;
      }
      if (
        !probe.downloadable ||
        (!payload.manual && (payload.zip === true) !== (probe.mimeType === 'application/zip'))
      ) {
        resumeBrowser(probe.reason ?? 'The file type did not match the browser download.');
        return;
      }
      const item = await this.ctx.downloadManager.enqueue({
        sourceUrl: payload.url,
        title: probe.fileName?.replace(/\.[^.]+$/, '')
      });
      if (receipt) handoff.queued(receipt);
      this.ctx.requestDownloadsCenter(
        `Added “${item.fileName ?? item.videoTitle}” to Download Center.`
      );
      response.writeHead(202, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ accepted: true, downloadId: item.id }));
    } catch (err) {
      if (request.url === '/catalog' || request.url === '/provider' || request.url === '/preview') {
        if (!response.headersSent) response.writeHead(400).end();
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to queue direct media URL.';
      this.logger.warn(`Could not capture direct media URL: ${message}`);
      resumeBrowser(message);
    }
  }
}
