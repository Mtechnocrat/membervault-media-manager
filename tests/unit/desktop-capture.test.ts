import { ExtensionPresence } from '@main/services/download/extension-presence';
import { it, expect, vi } from 'vitest';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BrowserHandoffService } from '@main/services/download/browser-handoff';
import { DownloadCaptureService } from '@main/services/download/download-capture.service';
import type { AppContext } from '@main/ipc/context';
import type { Logger } from '@main/services/logger.service';

// Exercise the HTTP handler without opening a listening socket.
function fixture(downloadable: boolean) {
  const handoff = new BrowserHandoffService(vi.fn());
  const enqueue = vi.fn(async () => ({ id: 'download-1', fileName: 'film.mp4' }));
  const win = { isDestroyed: () => false, isMinimized: () => false, show: vi.fn(), focus: vi.fn() };
  const context = {
    getMainWindow: () => win,
    extensionPresence: new ExtensionPresence(),
    handoff,
    requestDownloadsCenter: vi.fn(),
    downloadManager: {
      enqueue,
      probeUrl: vi.fn(async () => ({ downloadable, fileName: 'film.mp4', mimeType: 'video/mp4' }))
    }
  };
  const service = new DownloadCaptureService(
    context as unknown as AppContext,
    { warn: vi.fn() } as unknown as Logger
  );
  async function post(url: string, body: unknown, origin = 'chrome-extension://demo') {
    const request = Object.assign(
      Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]),
      {
        method: 'POST',
        url,
        headers: { origin }
      }
    );
    let status = 0;
    let payload: { watchId?: string; downloadId?: string; requestId?: string } = {};
    const response = {
      setHeader: vi.fn(),
      writeHead(code: number) {
        status = code;
        return this;
      },
      end(text?: string) {
        if (text) payload = JSON.parse(text);
      }
    };
    await service['handleRequest'](
      request as unknown as IncomingMessage,
      response as unknown as ServerResponse
    );
    return { status, payload };
  }
  handoff.start('Catalog', false);
  return { context, enqueue, post, handoff, service };
}
const transfer = { url: 'https://example.org/film.mp4', zip: false };
it.each(['chrome-extension://demo', 'moz-extension://9e0f0c82-a083-42ee-a688-c3af8c604a35'])(
  'queues accepted transfers from %s and sends the Download Center event',
  async (origin) => {
    const { post, enqueue, handoff, context } = fixture(true);
    expect((await post('/capture', transfer, 'https://example.org')).status).toBe(403);
    expect(enqueue).not.toHaveBeenCalled();
    const result = await post('/capture', transfer, origin);
    expect(result.status).toBe(202);
    expect(result.payload.downloadId).toBe('download-1');
    expect(context.requestDownloadsCenter).toHaveBeenCalledTimes(1);
    expect(handoff.current).toBeNull();
  }
);
it('tracks failed probes in the browser and accepts only the original extension receipt once', async () => {
  const { post, enqueue, handoff } = fixture(false);
  const response = await post('/capture', transfer);
  expect(response.status).toBe(422);
  const payload = { watchId: response.payload.watchId, state: 'complete' };
  expect(payload.watchId).toBeTruthy();
  expect((await post('/finished', payload, 'chrome-extension://different')).status).toBe(403);
  expect((await post('/finished', payload)).status).toBe(204);
  expect(handoff.current?.phase).toBe('complete');
  expect((await post('/finished', payload)).status).toBe(403);
  expect(enqueue).not.toHaveBeenCalled();
});

it('isolates browser status and rejects non-extension check-ins', async () => {
  const { post, context } = fixture(false);
  const bridge = context.extensionPresence;
  bridge.listening = true;
  expect((await post('/hello', { version: '1.3.0' }, 'http://example.org')).status).toBe(403);
  expect((await post('/hello', { version: 'bad' }, 'moz-extension://abc')).status).toBe(400);
  expect((await post('/hello', { version: '1.3.0' }, 'moz-extension://abc')).status).toBe(204);
  expect(bridge.status('chrome').lastSeen).toBeNull();
  expect(bridge.status('brave').lastSeen).toBeNull();
  expect((await post('/hello', { version: '1.6.2', browser: 'firefox' })).status).toBe(400);
  expect(
    (await post('/hello', { version: '1.6.2', browser: 'brave', providerAccess: true })).status
  ).toBe(204);
  expect(bridge.status('brave')).toMatchObject({
    version: '1.6.2',
    providerAccess: true,
    lastSeen: expect.any(Number)
  });
  expect(bridge.status('chrome').lastSeen).toBeNull();
  expect(bridge.status('firefox')).toMatchObject({
    listening: true,
    version: '1.3.0',
    lastSeen: expect.any(Number)
  });
  expect(context.downloadManager.probeUrl).not.toHaveBeenCalled();
});

it('accepts one matching catalog report, focuses the desktop and keeps download tracking armed', async () => {
  const { context, handoff, post, enqueue } = fixture(true);
  expect((await post('/catalog', undefined)).status).toBe(204);
  handoff.start('MoviesMod', false, 'https://moviesmod.ceo/search/dune', 'hollywood');
  expect((await post('/catalog', undefined, 'https://moviesmod.ceo')).status).toBe(403);
  const ticket = await post('/catalog', undefined);
  expect(ticket.status).toBe(200);
  expect(JSON.stringify(ticket.payload)).not.toContain('dune');
  const body = {
    requestId: ticket.payload.requestId,
    links: [{ title: 'Dune', url: 'https://moviesmod.ceo/download-dune/' }]
  };
  expect((await post('/catalog', body)).status).toBe(202);
  expect(context.getMainWindow().focus).toHaveBeenCalledOnce();
  expect(enqueue).not.toHaveBeenCalled();
  expect((await post('/catalog', body)).status).toBe(409);
  expect((await post('/capture', transfer)).status).toBe(202);
  expect(enqueue).toHaveBeenCalledOnce();
});

it('serves a one-use local provider launch, binds reports to an extension and stops on dismiss', async () => {
  const { handoff, post, service } = fixture(true);
  handoff.start('MoviesMod', false, undefined, undefined, {
    url: 'https://files.example/start?x=1&y=2',
    quality: '1080p',
    route: 'cloud'
  });
  const path = new URL(handoff.providerLaunchUrl!).pathname;
  const id = path.split('/').pop();
  const request = { method: 'GET', url: path, headers: { host: '127.0.0.1:43197' } };
  const response = { writeHead: vi.fn().mockReturnThis(), end: vi.fn() };
  const open = () =>
    service['handleRequest'](request as IncomingMessage, response as unknown as ServerResponse);
  await open();
  expect(response.writeHead).toHaveBeenCalledWith(
    200,
    expect.objectContaining({ 'Referrer-Policy': 'no-referrer' })
  );
  expect(response.end.mock.calls[0][0]).toContain('https://files.example/start?x=1&amp;y=2');
  await open();
  expect(response.writeHead).toHaveBeenLastCalledWith(404);
  const payload = { id, action: 'status' };
  expect((await post('/provider', payload, 'https://files.example')).status).toBe(403);
  expect((await post('/provider', payload)).status).toBe(200);
  expect((await post('/provider', payload, 'moz-extension://other')).status).toBe(409);
  handoff.clear();
  expect((await post('/provider', payload)).status).toBe(409);
});

it('accepts local browser snapshots only for the current provider session and extension', async () => {
  const { handoff, post } = fixture(true);
  handoff.start('Catalog', false, undefined, undefined, {
    url: 'https://example.org/go',
    quality: '720p',
    route: 'cloud',
    title: 'Example'
  });
  const id = handoff.providerLaunchUrl!.split('/').pop()!;
  handoff.launchProvider(id);
  expect((await post('/provider', { id, action: 'status' })).status).toBe(200);
  const image = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 217]).toString('base64');
  expect((await post('/preview', { id, image }, 'http://example.org')).status).toBe(403);
  expect((await post('/preview', { id, image }, 'moz-extension://other')).status).toBe(409);
  expect((await post('/preview', { id, image: 'data:image/jpeg;base64,AAAA' })).status).toBe(409);
  expect((await post('/preview', { id: 'not-current', image })).status).toBe(409);
  expect((await post('/preview', { id, image })).status).toBe(204);
  expect(handoff.current?.preview?.image).toBe(image);
  expect((await post('/preview', { id, image })).status).toBe(409);
  handoff.clear();
  expect((await post('/preview', { id, image })).status).toBe(409);
});
