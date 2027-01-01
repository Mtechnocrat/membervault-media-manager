import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { BrowserHandoffService } from '@main/services/download/browser-handoff';
import { browserSearchUrl, describeFile } from '@shared/cinema';

const search = 'https://moviesmod.ceo/?s=Dune';
const tab = browserSearchUrl({ industry: 'hollywood', query: 'Dune' });
it('uses the browser search path and encodes reserved characters', () => {
  expect(tab).toBe('https://moviesmod.ceo/search/dune');
  expect(browserSearchUrl({ industry: 'hollywood', query: 'A & B' })).toBe(
    'https://moviesmod.ceo/search/a%20%26%20b'
  );
});
const movie = 'https://moviesmod.ceo/download-dune-2021/';
const anchor = (href: string, innerText: string, tagName = 'A') => ({
  href,
  innerText,
  tagName,
  closest: () => null,
  getClientRects: () => [{}]
});

function simulate(
  browser: string,
  handoff: BrowserHandoffService,
  href: string,
  nodes: ReturnType<typeof anchor>[]
) {
  const content = readFileSync('browser-extension/' + browser + '/catalog.js', 'utf8');
  const sendMessage = vi.fn(async (message: { requestId?: string }) => {
    if (!message.requestId) return handoff.catalogTicket;
    return handoff.receiveCatalog(message);
  });
  const timer = vi.fn();
  runInNewContext(content, {
    [browser === 'firefox' ? 'browser' : 'chrome']: { runtime: { sendMessage } },
    crypto: webcrypto,
    TextEncoder,
    URL,
    location: new URL(href),
    document: {
      visibilityState: 'visible',
      querySelector: () => ({ querySelectorAll: () => nodes }),
      addEventListener: vi.fn()
    },
    window: { addEventListener: vi.fn() },
    getComputedStyle: () => ({ visibility: 'visible' }),
    setTimeout: timer,
    clearTimeout: vi.fn()
  });
  return { timer, sendMessage };
}

it.each(['chrome', 'firefox'])(
  '%s automatically returns results when the human check gives way to the requested search',
  async (browser) => {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('MoviesMod', false, search, 'hollywood');
    const nodes = [anchor('https://example.org/login', 'Continue')];
    const { timer, sendMessage } = simulate(browser, handoff, tab, nodes);
    await vi.waitFor(() => expect(timer).toHaveBeenCalledOnce());
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ type: 'mv-catalog' });
    nodes.push(
      anchor('https://moviesmod.ceo/download-another/', 'Another title'),
      anchor(movie, 'Download Dune (2021) 1080p'),
      anchor('https://ads.example/download-fake/', 'Ad')
    );
    await timer.mock.calls[0][0]();
    expect(handoff.current?.catalog).toEqual({
      kind: 'results',
      items: [
        { url: movie, title: 'Dune (2021) 1080p' },
        { url: 'https://moviesmod.ceo/download-another/', title: 'Another title' }
      ]
    });
    expect(handoff.catalogTicket).toBeNull();
    handoff.clear();
  }
);

it.each(['chrome', 'firefox'])(
  '%s returns quality, ZIP and provider choices and drops unsafe links',
  async (browser) => {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('MoviesMod', false, movie + '#:~:text=720p', 'hollywood');
    simulate(browser, handoff, movie, [
      anchor('', 'Season 1 720p', 'H3'),
      anchor('https://files.example/episode.mp4', 'Episode 1'),
      anchor('https://files.example/show.zip', 'Season ZIP'),
      anchor('https://provider.example/go/12', '1080p ZIP Download'),
      anchor('https://files.example/ad.exe', '720p Download'),
      anchor('https://files.example/go/cloud', '720p Resume Cloud'),
      anchor('https://files.example/cloud-resume', '720p Download'),
      anchor('https://files.example/go/telegram', 'Telegram File 720p'),
      anchor('https://127.0.0.1/private.mp4', 'Private'),
      anchor('https://files.example/trailer.mp4', 'Trailer')
    ]);
    await vi.waitFor(() => expect(handoff.current?.catalog?.kind).toBe('files'));
    const files = handoff.current!.catalog!.items.map(describeFile);
    expect(files.map((file) => [file.quality, file.zip, !!file.browserOnly])).toEqual([
      ['720p', false, false],
      ['720p', true, false],
      ['1080p', true, true]
    ]);
    handoff.clear();
  }
);

it('does not send links for unrequested tabs, replaced requests or expired sessions', async () => {
  const handoff = new BrowserHandoffService(vi.fn());
  handoff.start('MoviesMod', false, search, 'hollywood');
  const pending = handoff.catalogTicket!;
  const { sendMessage } = simulate('chrome', handoff, tab + '-other', [anchor(movie, 'Dune')]);
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ type: 'mv-catalog' });
  handoff.start('MoviesMod', false, tab, 'hollywood');
  expect(handoff.catalogTicket?.digest).toBe(pending.digest);
  const links = [{ url: movie, title: 'Dune' }];
  expect(handoff.receiveCatalog({ requestId: pending.requestId, links })).toBe(false);
  const current = handoff.catalogTicket!;
  expect(
    handoff.receiveCatalog({
      requestId: current.requestId,
      links: [{ url: 'https://moviesleech.baby/download-other/', title: 'Other' }]
    })
  ).toBe(false);
  handoff.clear();
  expect(handoff.receiveCatalog({ requestId: current.requestId, links })).toBe(false);
  vi.useFakeTimers();
  try {
    handoff.start('MoviesMod', false, search, 'hollywood');
    const expired = handoff.catalogTicket!;
    vi.advanceTimersByTime(180001);
    expect(handoff.receiveCatalog({ requestId: expired.requestId, links })).toBe(false);
    expect(handoff.catalogTicket).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it.each(['chrome', 'firefox'])(
  '%s associates generic download buttons with the preceding quality text',
  async (browser) => {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('MoviesMod', false, movie, 'hollywood');
    simulate(browser, handoff, movie, [
      anchor('', 'Download Dune (1984) (Hindi-English) 480p [400MB]', 'P'),
      anchor('https://provider.example/480', 'Download Links'),
      anchor('', 'Download Dune (1984) (Hindi-English) 720p [1.2GB]', 'P'),
      anchor('https://provider.example/720', 'Download Links')
    ]);
    await vi.waitFor(() => expect(handoff.current?.catalog?.items).toHaveLength(2));
    expect(
      handoff.current!.catalog!.items.map(describeFile).map((file) => [file.quality, file.url])
    ).toEqual([
      ['480p', 'https://provider.example/480'],
      ['720p', 'https://provider.example/720']
    ]);
    handoff.clear();
  }
);
