import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { BrowserHandoffService } from '@main/services/download/browser-handoff';

it.each(['chrome', 'firefox'] as const)(
  '%s sends snapshots only from the active tracked tab and stops after the session ends',
  async (browser) => {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('Catalog', false, undefined, undefined, {
      url: 'https://example.org/provider',
      quality: '720p',
      route: 'cloud'
    });
    const id = handoff.providerLaunchUrl!.split('/').pop()!;
    handoff.launchProvider(id);
    const origin = browser + '-extension://demo';
    const storage: Record<string, unknown> = {
      'provider:9': { id, expiresAt: handoff.current!.expiresAt, depth: 0 }
    };
    const updated = { addListener: vi.fn() },
      event = { addListener: vi.fn() };
    const target = {
      id: 9,
      windowId: 3,
      active: true,
      incognito: false,
      url: 'https://provider.example/file',
      status: 'complete'
    };
    let active = { ...target };
    const image = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 217]).toString('base64');
    const capture = vi.fn(async () => image);
    const timers: Array<() => void> = [];
    const api = {
      storage: {
        session: {
          get: async () => storage,
          set: async (x: object) => Object.assign(storage, x),
          remove: async () => {}
        }
      },
      permissions: { contains: async () => true },
      runtime: { id: 'extension', onMessage: event },
      contextMenus: { onClicked: event },
      tabs: {
        onCreated: event,
        onRemoved: event,
        onUpdated: updated,
        onActivated: event,
        get: async () => target,
        query: async () => [active],
        captureVisibleTab: capture
      },
      scripting: { executeScript: vi.fn(async () => {}) }
    };
    const fetch = vi.fn(async (url: string, options: { body: string }) => {
      const body = JSON.parse(options.body);
      if (url.endsWith('/preview'))
        return { status: handoff.receivePreview(body, origin) ? 204 : 409 };
      const ticket = handoff.providerEvent(body, origin);
      return { status: ticket ? 200 : 409, json: async () => ticket };
    });
    runInNewContext(readFileSync('browser-extension/' + browser + '/provider.js', 'utf8'), {
      [browser === 'firefox' ? 'browser' : 'chrome']: api,
      fetch,
      URL,
      AbortSignal,
      setTimeout: (callback: () => void) => {
        timers.push(callback);
        return timers.length;
      },
      clearTimeout: () => {}
    });
    updated.addListener.mock.calls[0][0](target.id, { status: 'complete' }, target);
    await vi.waitFor(() => expect(handoff.current?.preview?.image).toBe(image));
    expect(capture).toHaveBeenCalledOnce();
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/preview'))).toHaveLength(1);
    active = { ...target, id: 10, url: 'https://other.example/' };
    expect(timers).toHaveLength(1);
    timers.shift()!();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(capture).toHaveBeenCalledOnce();
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/preview'))).toHaveLength(1);
    handoff.clear();
  }
);
