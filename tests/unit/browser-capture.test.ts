import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

describe.each(['chrome/service-worker.js', 'brave/service-worker.js', 'firefox/background.js'])(
  '%s automatic browser handoff',
  (script) => {
    function harness(armed: boolean, accepted: boolean) {
      const onMessage = { addListener: vi.fn() };
      const event = { addListener: vi.fn() };
      const action = {
        onClicked: { addListener: vi.fn() },
        setBadgeText: vi.fn(),
        setTitle: vi.fn()
      };
      const alarms = { onAlarm: { addListener: vi.fn() }, create: vi.fn() };
      const permissions = { contains: vi.fn(async () => true), request: vi.fn(async () => true) };
      const installed = { addListener: vi.fn() };
      const created = { addListener: vi.fn() };
      const changed = { addListener: vi.fn() };
      const memory: Record<string, string> = {};
      const session = {
        set: async (obj: Record<string, string>) => Object.assign(memory, obj),
        get: async () => memory,
        remove: async (key: string) => {
          delete memory[key];
        }
      };

      const firefox = script.startsWith('firefox');
      const lateFile = (id: number) => ({
        id,
        url: 'https://files.example/signed',
        state: 'in_progress',
        filename: 'video.mkv'
      });
      const downloads = {
        onCreated: created,
        onChanged: changed,
        pause: firefox ? vi.fn(async () => undefined) : vi.fn((_id, callback) => callback()),
        search: firefox
          ? vi.fn(async ({ id }) => [lateFile(id)])
          : vi.fn(({ id }, cb) => cb([lateFile(id)])),
        cancel: vi.fn(async () => undefined),
        resume: vi.fn(async () => undefined)
      };
      const fetch = vi.fn(async (url: string, _opts: { body?: string }) =>
        url.endsWith('/hello')
          ? { status: 204 }
          : url.endsWith('/zip')
            ? { ok: armed }
            : { status: accepted ? 202 : 422, json: async () => ({ watchId: 'opaque-receipt' }) }
      );
      const brave = script.startsWith('brave');
      const source = readFileSync(
        'browser-extension/' + (brave ? 'chrome/service-worker.js' : script),
        'utf8'
      );
      runInNewContext((brave ? "globalThis.MEMBER_VAULT_BROWSER = 'brave';\n" : '') + source, {
        AbortSignal,
        importScripts: vi.fn(),
        [firefox ? 'browser' : 'chrome']: {
          storage: { session },
          action,
          alarms,
          permissions,
          runtime: {
            id: 'extension-id',
            onMessage,
            onInstalled: installed,
            onStartup: event,
            getManifest: () => ({
              version: '1.6.2',
              content_scripts: [{ matches: ['https://moviesmod.ceo/*'] }]
            })
          },
          [firefox ? 'menus' : 'contextMenus']: { onClicked: event },
          downloads
        },
        fetch,
        URL
      });
      const start = (finalUrl: string) =>
        created.addListener.mock.calls[0][0]({
          id: 4,
          url: firefox ? finalUrl : 'https://catalog.example/start',
          ...(firefox ? {} : { finalUrl }),
          state: 'in_progress'
        });
      return {
        onMessage,
        downloads,
        action,
        alarms,
        permissions,
        installed,
        fetch,
        start,
        filename: () =>
          changed.addListener.mock.calls[0][0]({ id: 4, filename: { current: 'video.mkv' } }),
        change: (id: number, state: string) =>
          changed.addListener.mock.calls[0][0]({ id, state: { current: state } })
      };
    }
    it('reports its version on install and checks local connectivity on a toolbar click', async () => {
      const { action, alarms, permissions, installed, fetch } = harness(false, true);
      installed.addListener.mock.calls[1][0]();
      expect(alarms.create).toHaveBeenCalledWith('check-membervault', { periodInMinutes: 1 });
      await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
      expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:43197/hello');
      expect(JSON.parse(fetch.mock.calls[0][1].body!)).toEqual({
        version: '1.6.2',
        providerAccess: true,
        ...(script.startsWith('firefox')
          ? {}
          : { browser: script.startsWith('brave') ? 'brave' : 'chrome' })
      });
      await action.onClicked.addListener.mock.calls[0][0]();
      expect(action.setBadgeText).toHaveBeenCalledWith({ text: 'OK' });
      if (script.startsWith('firefox'))
        expect(permissions.request).toHaveBeenCalledWith({
          origins: ['http://127.0.0.1/*', '<all_urls>']
        });
    });
    it('restricts catalog requests to the expected top frame and only sends choices', async () => {
      const { onMessage, fetch } = harness(false, true);
      const sender = {
        id: 'extension-id',
        url: 'https://moviesmod.ceo/search/dune',
        frameId: 0,
        tab: { incognito: false }
      };
      const msg = { type: 'mv-catalog', requestId: 'request', links: [], extra: 'private' };
      const handler = onMessage.addListener.mock.calls[0][0];
      const reply = vi.fn();
      for (const change of [
        { frameId: 2 },
        { url: 'https://other.example/' },
        { tab: { incognito: true } },
        { id: 'unknown' }
      ])
        expect(handler(msg, { ...sender, ...change }, reply)).toBe(false);
      expect(fetch).not.toHaveBeenCalled();
      expect(handler(msg, sender, reply)).toBe(true);
      await vi.waitFor(() => expect(reply).toHaveBeenCalledWith(true));
      expect(JSON.parse(fetch.mock.calls[0][1].body!)).toEqual({ requestId: 'request', links: [] });
    });
    it('uses the redirected URL, then cancels the accepted browser transfer', async () => {
      const { downloads, fetch, start } = harness(false, true);
      const url = 'https://files.example/film.mp4?token=example';
      start(url);
      await vi.waitFor(() => expect(downloads.cancel).toHaveBeenCalledWith(4));
      expect(JSON.parse(fetch.mock.calls[0][1].body!)).toEqual({ url, zip: false });
      expect(downloads.resume).not.toHaveBeenCalled();
    });
    it('resumes a rejected transfer and leaves other archive links private', async () => {
      const { downloads, fetch, start } = harness(false, false);
      start('https://files.example/episode.mkv');
      await vi.waitFor(() =>
        expect(downloads.resume).toHaveBeenCalledWith(
          4,
          ...(script.startsWith('firefox') ? [] : [expect.any(Function)])
        )
      );
      start('https://files.example/unrelated.zip');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(downloads.pause).toHaveBeenCalledTimes(1);
      expect(fetch.mock.calls[1][0]).toMatch(/\/zip$/);
      expect(fetch.mock.calls[1][1].body).toBeUndefined();
      expect(fetch).toHaveBeenCalledTimes(2);
    });
    it.each(['complete', 'interrupted'])(
      'reports only a tracked browser %s event',
      async (state) => {
        const { start, change, fetch, downloads } = harness(false, false);
        start('https://files.example/private.webm');
        await vi.waitFor(() => expect(downloads.resume).toHaveBeenCalled());
        change(8, state);
        change(4, state);
        await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
        expect(fetch.mock.calls[1][0]).toMatch(/\/finished$/);
        expect(JSON.parse(fetch.mock.calls[1][1].body!)).toEqual({
          watchId: 'opaque-receipt',
          state
        });
      }
    );
    it('handles a delayed filename on a signed link only once', async () => {
      const { downloads, start, filename } = harness(false, true);
      start('https://files.example/signed');
      expect(downloads.pause).not.toHaveBeenCalled();
      filename();
      filename();
      await vi.waitFor(() => expect(downloads.cancel).toHaveBeenCalledTimes(1));
    });
    it('sends the ZIP when the app is waiting for an archive', async () => {
      const { downloads, fetch, start } = harness(true, true);
      const url = 'https://example.org/season.zip';
      start(url);
      await vi.waitFor(() => expect(downloads.cancel).toHaveBeenCalledWith(4));
      expect(JSON.parse(fetch.mock.calls[1][1].body!)).toEqual({ url, zip: true });
    });
  }
);
