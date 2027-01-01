import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserHandoffService } from '@main/services/download/browser-handoff';
import { cinemaFiles, searchCinema } from '@main/services/cinema.service';
import type { CinemaPage } from '@shared/cinema';

afterEach(() => vi.useRealTimers());
describe('Browser handoff', () => {
  it('claims a single matching ZIP and clears the banner when the queue accepts it', () => {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('Catalog', true);
    expect(handoff.canCaptureZip).toBe(true);
    expect(handoff.claim(false, 'chrome')).toBeNull();
    const id = handoff.claim(true, 'chrome')!;
    expect(id).toBeTruthy();
    expect(handoff.current?.phase).toBe('checking');
    expect(handoff.canCaptureZip).toBe(false);
    expect(handoff.claim(true, 'chrome')).toBeNull();
    handoff.queued(id);
    expect(handoff.current).toBeNull();
  });
  it.each(['complete', 'interrupted'] as const)(
    'tracks browser %s only with the right receipt and origin',
    (state) => {
      const handoff = new BrowserHandoffService(vi.fn());
      handoff.start('Catalog', false);
      const id = handoff.claim(false, 'chrome')!;
      expect(handoff.fallback(id)).toBe(true);
      expect(handoff.current?.phase).toBe('browser');
      expect(handoff.finish(id, 'another', state)).toBe(false);
      expect(handoff.finish('stale', 'chrome', state)).toBe(false);
      expect(handoff.finish(id, 'chrome', state)).toBe(true);
      expect(handoff.current?.phase).toBe(state);
      expect(handoff.finish(id, 'chrome', state)).toBe(false);
    }
  );
  it('disarms on timeout or dismissal and ignores late events after a new selection', () => {
    vi.useFakeTimers();
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('Catalog', true);
    vi.advanceTimersByTime(180001);
    expect(handoff.current?.phase).toBe('expired');
    expect(handoff.canCaptureZip).toBe(false);
    handoff.start('Catalog', false);
    const receipt = handoff.claim(false, 'chrome')!;
    handoff.start('Other', true);
    expect(handoff.fallback(receipt)).toBe(false);
    handoff.clear();
    expect(handoff.canCaptureZip).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
describe('Internet Archive', () => {
  const licenseurl = 'https://creativecommons.org/publicdomain/zero/1.0/';
  const identifier = 'short-1';
  const page: CinemaPage = {
    industry: 'archive',
    url: 'https://archive.org/details/' + identifier
  };
  const doc = { identifier, title: 'Short', year: 1930, licenseurl };
  it('isolates searches and checks uploader labels and identifiers', async () => {
    const read = vi.fn(async ({ url }: CinemaPage) => ({
      url,
      html: JSON.stringify({
        response: {
          docs: [
            doc,
            { ...doc, identifier: '../private' },
            { ...doc, licenseurl: 'https://example.org/' }
          ]
        }
      })
    }));
    const results = await searchCinema({ industry: 'archive', query: 'Short' }, read);
    expect(read).toHaveBeenCalledTimes(1);
    const url = new URL(read.mock.calls[0][0].url);
    expect(url.origin + url.pathname).toBe('https://archive.org/advancedsearch.php');
    expect(url.searchParams.get('q')).toContain('title:"Short"');
    expect(results.items).toEqual([{ title: 'Short (1930)', url: page.url }]);
  });
  it('offers only publicly listed videos and rechecks the license', async () => {
    const read =
      (license: string) =>
      async ({ url }: CinemaPage) => ({
        url,
        html: JSON.stringify({
          metadata: { identifier, licenseurl: license, mediatype: 'movies' },
          files: [
            { name: 'short clip.mp4', height: '720' },
            { name: 'missing.webm', private: true },
            { name: '../test.mp4' },
            { name: 'install.exe' }
          ]
        })
      });
    expect(await cinemaFiles(page, read(licenseurl))).toEqual([
      {
        title: '720p · short clip.mp4',
        url: 'https://archive.org/download/short-1/short%20clip.mp4'
      }
    ]);
    await expect(cinemaFiles(page, read('unrecognized'))).rejects.toThrow('restricted');
  });
});

it('records actual provider checkpoints and queue progress without including page contents', () => {
  const handoff = new BrowserHandoffService(vi.fn());
  handoff.start('Catalog', false, undefined, undefined, {
    url: 'https://example.org/private',
    quality: '1080p',
    route: 'cloud',
    title: 'Example'
  });
  const id = handoff.providerLaunchUrl!.split('/').pop()!;
  handoff.launchProvider(id);
  const send = (payload: object) =>
    handoff.providerEvent({ id, ...payload }, 'chrome-extension://demo');
  expect(send({ action: 'fast' })).toBeTruthy();
  expect(send({ action: 'manual' })).toBeTruthy();
  expect(send({ action: 'checkpoint', checkpoint: 'continue' })).toBeTruthy();
  expect(send({ action: 'checkpoint', checkpoint: 'unrecognized' })).toBeNull();
  expect(send({ action: 'resume', file: 'a'.repeat(64) })).toBeTruthy();
  expect(send({ action: 'generating', file: 'a'.repeat(64) })).toBeTruthy();
  expect(send({ action: 'progress', progress: 8 })).toBeTruthy();
  expect(handoff.current?.preparationPercent).toBe(8);
  expect(send({ action: 'progress', progress: 101 })).toBeNull();
  const events = handoff.current?.events ?? [];
  expect(events.map((event) => event.text)).toContain('Continuing through the provider page');
  expect(JSON.stringify(events)).not.toContain('example.org');
  const receipt = handoff.claim(false, 'chrome-extension://demo');
  expect(receipt).toBeTruthy();
  expect(handoff.current?.events?.at(-1)?.text).toContain('Browser download detected');
  handoff.clear();
});
