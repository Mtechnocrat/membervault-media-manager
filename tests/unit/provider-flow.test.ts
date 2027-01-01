import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { BrowserHandoffService } from '@main/services/download/browser-handoff';

function fixture(browser: 'chrome' | 'firefox', route: 'telegram' | 'cloud' = 'cloud') {
  const handoff = new BrowserHandoffService(vi.fn());
  const choice = { url: 'https://dynamic.example/provider', quality: '1080p', route };
  handoff.start('Catalog', false, 'https://moviesmod.ceo/download-title/', undefined, choice);
  const launch = handoff.providerLaunchUrl!;
  const id = launch.split('/').pop()!;
  const origin = browser + '-extension://demo';
  const storage: Record<string, unknown> = {};
  const onUpdated = { addListener: vi.fn() };
  const onMessage = { addListener: vi.fn() };
  const event = { addListener: vi.fn() };
  const update = vi.fn();
  const executeScript = vi.fn();
  const tabs = new Map<
    number,
    { id: number; url: string; active: boolean; openerTabId?: number; status: string }
  >();
  const api = {
    contextMenus: { onClicked: event },
    runtime: { id: 'test', onMessage },
    tabs: {
      onUpdated,
      onActivated: event,
      onRemoved: event,
      onCreated: event,
      update,
      get: async (id: number) => tabs.get(id)
    },
    storage: {
      session: {
        get: async () => storage,
        set: async (values: object) => Object.assign(storage, values)
      }
    },
    scripting: { executeScript }
  };
  const fetch = vi.fn(async (_url: string, options: { body: string }) => {
    const ticket = handoff.providerEvent(JSON.parse(options.body), origin);
    return { status: ticket ? 200 : 409, json: async () => ticket };
  });
  const key = browser === 'chrome' ? 'chrome' : 'browser';
  runInNewContext(readFileSync('browser-extension/' + browser + '/provider.js', 'utf8'), {
    [key]: api,
    fetch,
    AbortSignal,
    URL,
    setTimeout,
    clearTimeout
  });
  function load(tabId: number, url: string, opener?: number, status = 'complete') {
    const tab = { id: tabId, url, active: true, openerTabId: opener, status };
    tabs.set(tabId, tab);
    onUpdated.addListener.mock.calls[0][0](tabId, { status }, tab);
    return tab;
  }
  async function begin() {
    expect(handoff.launchProvider(id)).toBe(choice.url);
    expect(handoff.launchProvider(id)).toBeNull();
    load(1, launch);
    await vi.waitFor(() => expect(storage['provider:1']).toBeTruthy());
  }
  async function page(
    tabId: number,
    text: string,
    labels: string[],
    opener?: number,
    url = 'https://site' + tabId + '.example/file',
    visibility = 'visible'
  ) {
    executeScript.mockClear();
    const tab = load(tabId, url, opener);
    await vi.waitFor(() => expect(executeScript).toHaveBeenCalledOnce());
    const { func, args } = executeScript.mock.calls[0][0];
    const clicks = vi.fn();
    const scrolled = vi.fn();
    const makeNodes = (names: string[]) =>
      names.map((innerText) => ({
        innerText,
        tagName: 'A',
        href: 'https://example.org/download',
        isConnected: true,
        closest: () => null,
        getClientRects: () => [1],
        scrollIntoView: () => scrolled(innerText),
        click: () => clicks(innerText)
      }));
    const sendMessage = (message: unknown) =>
      new Promise((resolve) => {
        const handled = onMessage.addListener.mock.calls[0][0](
          message,
          { tab, id: 'test', frameId: 0, url: tab.url },
          resolve
        );
        if (!handled) resolve(false);
      });
    const timers: Array<() => void> = [];
    let nodes = makeNodes(labels);
    const body = { innerText: text };
    const window = {};
    Object.assign(window, { top: window });
    runInNewContext('(' + func.toString() + ')(ticket, expectedUrl)', {
      window,
      URL,
      location: { protocol: 'https:', href: tab.url },
      expectedUrl: tab.url,
      ticket: args[0],
      [key]: { runtime: { sendMessage } },
      getComputedStyle: () => ({ visibility: 'visible' }),
      document: {
        visibilityState: visibility,
        body,
        querySelectorAll: () => nodes
      },
      crypto: webcrypto,
      TextEncoder,
      setTimeout: (callback: () => void) => timers.push(callback)
    });
    return Object.assign(clicks, {
      async render(nextText: string, nextLabels: string[]) {
        await vi.waitFor(() => expect(timers.length).toBe(1));
        body.innerText = nextText;
        nodes = makeNodes(nextLabels);
        timers.shift()!();
      },
      timers,
      scrolled
    });
  }
  return { page, begin, load, update, handoff, id, launch, origin, executeScript, fetch };
}

const buttons = [
  '✅ Fast Server (G-Drive)',
  '🚀 Google Drive (Server 2)',
  '📌 Other Download Links'
];
const chooser = 'Please Select a Specific Download Link to Proceed';
const filename = 'Example.2021.1080p.English.mkv';
const details = 'File Information\nName : ' + filename + '\nFormat : mkv\nSize : 3.27GB';
const choices = ['RESUME CLOUD', 'TELEGRAM FILE', 'LOGIN TO DOWNLOAD', 'WORKER DIRECT LINKS'];

it.each(['chrome', 'firefox'] as const)(
  '%s follows related tabs, leaves human checks untouched and matches the final file',
  async (browser) => {
    const { begin, page, load, executeScript, handoff, fetch } = fixture(browser);
    await begin();
    load(89, 'https://unrelated.example/');
    await new Promise((resolve) => setImmediate(resolve));
    expect(executeScript).not.toHaveBeenCalled();
    const fast = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(fast).toHaveBeenCalledExactlyOnceWith(buttons[0]));
    const manual = await page(1, "I'm Not a Robot\nClick here to continue", [
      'Generate link',
      'Go to download',
      ...buttons
    ]);
    expect(manual).not.toHaveBeenCalled();
    const bad = await page(2, details.replace('1080p', '720p'), choices, 1);
    expect(bad).not.toHaveBeenCalled();
    const resume = await page(2, details, choices, 1);
    await vi.waitFor(() => expect(resume).toHaveBeenCalledExactlyOnceWith('RESUME CLOUD'));
    const other = await page(3, 'Different.1080p.mkv [ 3.27GB ]', ['CLOUD RESUME DOWNLOAD'], 2);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(other).not.toHaveBeenCalled();
    const download = await page(
      4,
      filename + ' [ 3.27GB ]',
      ['CLOUD RESUME DOWNLOAD', 'COPY LINK FOR VLC'],
      2
    );
    await vi.waitFor(() =>
      expect(download).toHaveBeenCalledExactlyOnceWith('CLOUD RESUME DOWNLOAD')
    );
    expect(handoff.current?.providerStep).toBe('cloud');
    expect(JSON.stringify(fetch.mock.calls)).not.toContain(filename);
    handoff.clear();
  }
);

it('reopens the server list once after a clear error, selects the backup and stops on a second error', async () => {
  const { begin, page, update, handoff, launch, id } = fixture('chrome');
  await begin();
  await page(1, chooser, buttons);
  await vi.waitFor(() => expect(handoff.current?.providerStep).toBe('fast'));
  await page(2, '502 Bad Gateway', [], 1);
  await vi.waitFor(() => expect(update).toHaveBeenCalledExactlyOnceWith(2, { url: launch }));
  expect(handoff.launchProvider(id)).toBeTruthy();
  const backup = await page(2, chooser, buttons);
  await vi.waitFor(() => expect(backup).toHaveBeenCalledExactlyOnceWith(buttons[1]));
  await page(2, 'Server unavailable', []);
  await vi.waitFor(() => expect(handoff.current?.providerStep).toBe('failed'));
  expect(update).toHaveBeenCalledOnce();
  handoff.clear();
});

it('opens Telegram only when explicitly chosen and rejects duplicate, foreign and stale actions', async () => {
  const { begin, page, handoff, origin, id } = fixture('firefox', 'telegram');
  await begin();
  expect(handoff.providerEvent({ id, action: 'fast' }, 'other')).toBeNull();
  const early = await page(1, details, choices);
  await vi.waitFor(() => expect(handoff.current?.unexpectedPage).toBe(true));
  expect(early).not.toHaveBeenCalled();
  await page(1, chooser, buttons);
  await vi.waitFor(() => expect(handoff.current?.providerStep).toBe('fast'));
  await page(1, 'Human verification', ['Continue']);
  await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
  const telegram = await page(1, details, choices);
  await vi.waitFor(() => expect(telegram).toHaveBeenCalledExactlyOnceWith('TELEGRAM FILE'));
  expect(
    handoff.providerEvent({ id, action: 'telegram', file: '0'.repeat(64) }, origin)
  ).toBeNull();
  handoff.clear();
  expect(handoff.providerEvent({ id, action: 'status' }, origin)).toBeNull();
});

it.each(['chrome', 'firefox'] as const)(
  '%s waits for a manual check and automatically resumes the same page without another navigation',
  async (browser) => {
    const { begin, page, executeScript, handoff, fetch } = fixture(browser);
    await begin();
    const view = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(view).toHaveBeenCalledExactlyOnceWith(buttons[0]));
    const deadline = handoff.current!.expiresAt;
    await view.render("I'm Not a Robot", ['Click here to continue', 'Generate link']);
    await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
    await view.render("I'm Not a Robot\nClick here to continue", ['Click here to continue']);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('Click here to continue'));
    await view.render('Generate link', ['Generate link']);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('Generate link'));
    await view.render('Generating link in 3 seconds', ['Go to download']);
    await view.render('Go to download', ['Generate link', 'Go to download', ...choices]);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('Go to download'));
    expect(view).toHaveBeenCalledTimes(4);
    expect(
      fetch.mock.calls.filter(([, opts]) => JSON.parse(opts.body).action === 'manual')
    ).toHaveLength(1);
    await view.render(details, choices);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('RESUME CLOUD'));
    expect(handoff.current?.waitingForUser).toBe(false);
    await view.render(filename + ' [ 3.27GB ]', ['CLOUD RESUME DOWNLOAD']);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('CLOUD RESUME DOWNLOAD'));
    expect(view).toHaveBeenCalledTimes(6);
    expect(executeScript).toHaveBeenCalledOnce();
    expect(handoff.current!.expiresAt).toBeGreaterThanOrEqual(deadline);
    expect(view.timers).toHaveLength(1);
    handoff.clear();
  }
);

it('never resumes a dismissed request when a delayed file view appears', async () => {
  const { begin, page, handoff } = fixture('firefox');
  await begin();
  await page(1, chooser, buttons);
  await vi.waitFor(() => expect(handoff.current?.providerStep).toBe('fast'));
  const view = await page(1, 'Human verification', ['Continue']);
  await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
  handoff.clear();
  await view.render(details, choices);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(view).not.toHaveBeenCalled();
  expect(handoff.current).toBeNull();
});

it.each(['chrome', 'firefox'] as const)(
  '%s refuses to skip the chooser or the manual step, even on a matching file page',
  async (browser) => {
    const { begin, page, handoff } = fixture(browser);
    await begin();
    const direct = await page(1, details, choices);
    await vi.waitFor(() => expect(handoff.current?.unexpectedPage).toBe(true));
    expect(direct).not.toHaveBeenCalled();
    expect(handoff.current?.providerStep).toBe('server');
    await direct.render(chooser, buttons);
    await vi.waitFor(() => expect(direct).toHaveBeenCalledExactlyOnceWith(buttons[0]));
    expect(handoff.current?.unexpectedPage).toBe(false);
    await direct.render(details, choices);
    await vi.waitFor(() => expect(handoff.current?.unexpectedPage).toBe(true));
    expect(direct).toHaveBeenCalledOnce();
    expect(handoff.current?.providerStep).toBe('fast');
    handoff.clear();
  }
);

it('waits for Fast Server even when the backup renders first', async () => {
  const { begin, page, handoff } = fixture('chrome');
  await begin();
  const view = await page(1, chooser, [buttons[1]]);
  for (let i = 0; i < 6; i++) await view.render(chooser, [buttons[1]]);
  expect(view).not.toHaveBeenCalled();
  await view.render(chooser, buttons);
  await vi.waitFor(() => expect(view).toHaveBeenCalledExactlyOnceWith(buttons[0]));
  handoff.clear();
});

it('checks ordering on the desktop, resets after failover and starts fresh on each download', async () => {
  const { begin, handoff, id, origin } = fixture('chrome');
  await begin();
  const event = (action: string, session = id) =>
    handoff.providerEvent({ id: session, action, file: 'a'.repeat(64) }, origin);
  expect(event('manual')).toBeNull();
  expect(event('resume')).toBeNull();
  expect(event('backup')).toBeNull();
  expect(event('fast')?.step).toBe('fast');
  expect(event('resume')).toBeNull();
  expect(event('manual')?.waitingForUser).toBe(true);
  expect(event('retry')?.step).toBe('retry');
  expect(handoff.launchProvider(id)).toBeTruthy();
  expect(event('backup')?.step).toBe('backup');
  expect(event('resume')).toBeNull();
  expect(event('manual')?.waitingForUser).toBe(true);
  expect(event('resume')?.step).toBe('resume');
  expect(event('download')?.step).toBe('download');
  handoff.start('Catalog', false, 'https://moviesmod.ceo/download-title/', undefined, {
    url: 'https://dynamic.example/provider',
    quality: '1080p',
    route: 'cloud'
  });
  const next = handoff.providerLaunchUrl!.split('/').pop()!;
  expect(next).not.toBe(id);
  expect(handoff.launchProvider(next)).toBeTruthy();
  expect(event('resume', next)).toBeNull();
  expect(event('fast')).toBeNull();
  expect(handoff.current?.providerStep).toBe('server');
  handoff.clear();
});

it.each(['chrome', 'firefox'] as const)(
  '%s selects the bottom download control when earlier buttons remain visible',
  async (browser) => {
    const { begin, page, handoff } = fixture(browser);
    await begin();
    const view = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(view).toHaveBeenCalledExactlyOnceWith(buttons[0]));
    await view.render('Generating link in 3 seconds', ['Generate link', 'Go to download']);
    expect(view).toHaveBeenCalledOnce();
    await view.render('Go to download', ['Generate link', 'Go to download']);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('Go to download'));
    expect(view).toHaveBeenCalledTimes(2);
    expect(view.scrolled).toHaveBeenLastCalledWith('Go to download');
    handoff.clear();
  }
);

it.each(['chrome', 'firefox'] as const)(
  '%s generates a matching cloud link and keeps waiting through an optional queue',
  async (browser) => {
    const { begin, page, handoff, origin, id } = fixture(browser);
    await begin();
    const view = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(view).toHaveBeenCalledExactlyOnceWith(buttons[0]));
    await view.render("I'm Not a Robot", ['Continue']);
    await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
    await view.render(details, choices);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('RESUME CLOUD'));
    const oldDeadline = handoff.current!.expiresAt;
    await view.render(filename + ' [ 3.27GB ]', ['GENERATE CLOUD LINK']);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('GENERATE CLOUD LINK'));
    expect(handoff.current?.providerStep).toBe('generating');
    expect(handoff.current!.expiresAt).toBeGreaterThanOrEqual(oldDeadline);
    await view.render('8%\nIn queue, starting your file...\nPlease keep this page open.', []);
    await vi.waitFor(() => expect(handoff.current?.preparationPercent).toBe(8));
    await view.render('100%\nReady', []);
    await vi.waitFor(() => expect(handoff.current?.preparationPercent).toBe(100));
    expect(view).toHaveBeenCalledTimes(3);
    expect(handoff.current?.phase).toBe('waiting');
    const receipt = handoff.claim(false, origin);
    expect(receipt).toBeTruthy();
    handoff.queued(receipt!);
    expect(handoff.current).toBeNull();
    expect(handoff.providerEvent({ id, action: 'status' }, origin)).toBeNull();
  }
);

it('extends cloud preparation once, rejects stale events, and expires without a download', () => {
  vi.useFakeTimers();
  try {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('Catalog', true, undefined, undefined, {
      url: 'https://example.org/go',
      quality: '1080p',
      route: 'cloud'
    });
    const id = handoff.providerLaunchUrl!.split('/').pop()!;
    handoff.launchProvider(id);
    const event = (action: string, file = 'a'.repeat(64)) =>
      handoff.providerEvent({ id, action, file }, 'chrome-extension://demo');
    expect(event('fast')?.step).toBe('fast');
    expect(event('manual')?.waitingForUser).toBe(true);
    expect(event('resume')?.step).toBe('resume');
    expect(event('generating', 'b'.repeat(64))).toBeNull();
    expect(event('generating')?.step).toBe('generating');
    const deadline = handoff.current!.expiresAt;
    vi.advanceTimersByTime(4 * 60 * 1000);
    expect(handoff.canCaptureZip).toBe(true);
    expect(event('generating')).toBeNull();
    expect(event('status')?.expiresAt).toBe(deadline);
    vi.advanceTimersByTime(11 * 60 * 1000 + 1);
    expect(handoff.current?.phase).toBe('expired');
    expect(handoff.canCaptureZip).toBe(false);
    expect(event('download')).toBeNull();
    handoff.clear();
  } finally {
    vi.useRealTimers();
  }
});

it.each(['chrome', 'firefox'] as const)(
  '%s follows Cloud Resume to Generate Cloud Link in a new tab and then waits for the queue',
  async (browser) => {
    const { begin, page, handoff, origin } = fixture(browser);
    await begin();
    const view = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(view).toHaveBeenCalledWith(buttons[0]));
    await view.render("I'm Not a Robot", ['Continue']);
    await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
    await view.render(details, choices);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('RESUME CLOUD'));
    const cloud = await page(2, filename + ' [ 3.27GB ]', ['CLOUD RESUME DOWNLOAD'], 1);
    await vi.waitFor(() => expect(cloud).toHaveBeenCalledExactlyOnceWith('CLOUD RESUME DOWNLOAD'));
    expect(handoff.current?.providerStep).toBe('cloud');
    const next = await page(3, filename + ' [ 3.27GB ]', ['GENERATE CLOUD LINK'], 2);
    await vi.waitFor(() => expect(next).toHaveBeenCalledExactlyOnceWith('GENERATE CLOUD LINK'));
    expect(handoff.current?.providerStep).toBe('generating');
    await next.render('8%\nIn queue, starting your file...', []);
    expect(next).toHaveBeenCalledTimes(1);
    const receipt = handoff.claim(false, origin);
    expect(receipt).toBeTruthy();
    handoff.queued(receipt!);
    expect(handoff.current).toBeNull();
  }
);

it('enforces the cloud and generation actions once and requires the matching file', () => {
  const { handoff, id, origin } = fixture('chrome');
  handoff.launchProvider(id);
  const event = (action: string, file = 'a'.repeat(64)) =>
    handoff.providerEvent(
      { id, action, file, page: '11111111-1111-4111-8111-111111111111' },
      origin
    );
  expect(event('fast')?.step).toBe('fast');
  expect(event('manual')?.waitingForUser).toBe(true);
  expect(event('resume')?.step).toBe('resume');
  expect(event('cloud', 'b'.repeat(64))).toBeNull();
  expect(event('cloud')?.step).toBe('cloud');
  expect(event('cloud')).toBeNull();
  expect(event('generating')?.step).toBe('generating');
  expect(event('generating')).toBeNull();
  expect(event('cloud')).toBeNull();
  handoff.clear();
});

it.each(['chrome', 'firefox'] as const)(
  '%s follows repeated Cloud Resume pages for the same file before generating',
  async (browser) => {
    const { begin, page, handoff, origin } = fixture(browser);
    await begin();
    const start = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(start).toHaveBeenCalledExactlyOnceWith(buttons[0]));
    await start.render("I'm Not a Robot", ['Continue']);
    await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
    await start.render(details, choices);
    await vi.waitFor(() => expect(start).toHaveBeenLastCalledWith('RESUME CLOUD'));
    const first = await page(2, filename + ' [ 3.44GB ]', ['CLOUD RESUME DOWNLOAD'], 1);
    await vi.waitFor(() => expect(first).toHaveBeenCalledExactlyOnceWith('CLOUD RESUME DOWNLOAD'));
    const second = await page(3, filename + ' [ 3.44GB ]', ['CLOUD RESUME DOWNLOAD'], 2);
    await vi.waitFor(() => expect(second).toHaveBeenCalledExactlyOnceWith('CLOUD RESUME DOWNLOAD'));
    await second.render(filename + ' [ 3.44GB ]', ['CLOUD RESUME DOWNLOAD']);
    expect(second).toHaveBeenCalledOnce();
    const generate = await page(4, filename + ' [ 3.44GB ]', ['GENERATE CLOUD LINK'], 3);
    await vi.waitFor(() => expect(generate).toHaveBeenCalledExactlyOnceWith('GENERATE CLOUD LINK'));
    await generate.render('8%\nIn queue, starting your file...', []);
    const receipt = handoff.claim(false, origin);
    expect(receipt).toBeTruthy();
    handoff.queued(receipt!);
    expect(handoff.current).toBeNull();
  }
);

it('limits repeated Cloud Resume pages and requires the same file on every page', () => {
  const { handoff, id, origin } = fixture('firefox');
  handoff.launchProvider(id);
  const event = (action: string, page: string, file = 'a'.repeat(64)) =>
    handoff.providerEvent({ id, action, file, page }, origin);
  const pages = [
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    '44444444-4444-4444-8444-444444444444'
  ];
  expect(event('fast', pages[0])?.step).toBe('fast');
  expect(event('manual', pages[0])?.waitingForUser).toBe(true);
  expect(event('resume', pages[0])?.step).toBe('resume');
  expect(event('cloud', pages[0])?.step).toBe('cloud');
  expect(event('cloud', pages[0])).toBeNull();
  expect(event('cloud', pages[1], 'b'.repeat(64))).toBeNull();
  expect(event('cloud', pages[1])?.step).toBe('cloud');
  expect(event('cloud', pages[2])?.step).toBe('cloud');
  expect(event('cloud', pages[3])).toBeNull();
  expect(event('generating', pages[3])?.step).toBe('generating');
  handoff.clear();
});

it.each(['chrome', 'firefox'] as const)(
  '%s inspects a tracked active tab before the page finishes loading',
  async (browser) => {
    const { begin, load, executeScript, handoff } = fixture(browser);
    await begin();
    const tab = load(1, 'https://driveseed.org/zfile/example', undefined, 'loading');
    await vi.waitFor(() => expect(executeScript).toHaveBeenCalledOnce());
    expect(executeScript.mock.calls[0][0].args[1]).toBe(tab.url);
    load(1, tab.url, undefined, 'complete');
    handoff.clear();
  }
);

it.each(['chrome', 'firefox'] as const)(
  '%s recognizes a filename displayed beside a document icon',
  async (browser) => {
    const { begin, page, handoff } = fixture(browser);
    await begin();
    const war = 'War.2.2025.1080p.Hindi.WEB-DL.5.1.ESub.x264-TopMovies.mkv';
    const view = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(view).toHaveBeenCalledWith(buttons[0]));
    await view.render("I'm Not a Robot", ['Continue']);
    await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
    await view.render('File Information\nName : ' + war + '\nSize : 3.44GB', choices);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('RESUME CLOUD'));
    const target = await page(
      2,
      'DriveSeed\nLogin\n📄 ' + war + ' [ 3.44GB ]\nCOPY LINK FOR VLC',
      ['↓ CLOUD RESUME DOWNLOAD'],
      1
    );
    await vi.waitFor(() =>
      expect(target).toHaveBeenCalledExactlyOnceWith('↓ CLOUD RESUME DOWNLOAD')
    );
    expect(handoff.current?.providerStep).toBe('cloud');
    handoff.clear();
  }
);

it.each(['chrome', 'firefox'] as const)(
  '%s reconnects an active DriveSeed file tab without an opener and checks its filename',
  async (browser) => {
    const { begin, page, load, executeScript, handoff } = fixture(browser);
    await begin();
    const view = await page(1, chooser, buttons);
    await vi.waitFor(() => expect(view).toHaveBeenCalledWith(buttons[0]));
    await view.render("I'm Not a Robot", ['Continue']);
    await vi.waitFor(() => expect(handoff.current?.waitingForUser).toBe(true));
    await view.render(details, choices);
    await vi.waitFor(() => expect(view).toHaveBeenLastCalledWith('RESUME CLOUD'));
    executeScript.mockClear();
    load(3, 'https://unrelated.example/zfile/example');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(executeScript).not.toHaveBeenCalled();
    const wrong = await page(
      4,
      'Different.1080p.mkv [ 3.44GB ]',
      ['CLOUD RESUME DOWNLOAD'],
      undefined,
      'https://driveseed.org/zfile/different'
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(wrong).not.toHaveBeenCalled();
    const actual = await page(
      5,
      '📄 ' + filename + ' [ 3.44GB ]',
      ['↓ CLOUD RESUME DOWNLOAD'],
      undefined,
      'https://driveseed.org/zfile/correct'
    );
    await vi.waitFor(() =>
      expect(actual).toHaveBeenCalledExactlyOnceWith('↓ CLOUD RESUME DOWNLOAD')
    );
    expect(handoff.current?.providerStep).toBe('cloud');
    handoff.clear();
  }
);

it('keeps the capture window alive after Resume Cloud and rejects expired sessions', () => {
  vi.useFakeTimers();
  try {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('Catalog', true, undefined, undefined, {
      url: 'https://example.org/go',
      quality: '1080p',
      route: 'cloud'
    });
    const id = handoff.providerLaunchUrl!.split('/').pop()!;
    handoff.launchProvider(id);
    const event = (action: string) =>
      handoff.providerEvent({ id, action, file: 'a'.repeat(64) }, 'firefox-extension://demo');
    expect(event('fast')).toBeTruthy();
    expect(event('manual')).toBeTruthy();
    vi.advanceTimersByTime(2 * 60 * 1000 + 50 * 1000);
    expect(event('resume')?.step).toBe('resume');
    vi.advanceTimersByTime(3 * 60 * 1000);
    expect(handoff.canCaptureZip).toBe(true);
    vi.advanceTimersByTime(12 * 60 * 1000 + 1);
    expect(handoff.canCaptureZip).toBe(false);
    expect(event('status')).toBeNull();
    handoff.clear();
  } finally {
    vi.useRealTimers();
  }
});

it('keeps provider tracking active while verification takes more than three minutes', () => {
  vi.useFakeTimers();
  try {
    const handoff = new BrowserHandoffService(vi.fn());
    handoff.start('Catalog', true, undefined, undefined, {
      url: 'https://example.org/go',
      quality: '1080p',
      route: 'cloud'
    });
    const id = handoff.providerLaunchUrl!.split('/').pop()!;
    handoff.launchProvider(id);
    const event = (action: string) =>
      handoff.providerEvent({ id, action, file: 'a'.repeat(64) }, 'chrome-extension://demo');
    expect(event('fast')?.step).toBe('fast');
    expect(event('manual')?.waitingForUser).toBe(true);
    vi.advanceTimersByTime(4 * 60 * 1000);
    expect(handoff.canCaptureZip).toBe(true);
    expect(event('resume')?.step).toBe('resume');
    vi.advanceTimersByTime(15 * 60 * 1000 + 1);
    expect(handoff.current?.phase).toBe('expired');
    expect(handoff.canCaptureZip).toBe(false);
    handoff.clear();
  } finally {
    vi.useRealTimers();
  }
});

it.each(['chrome', 'firefox'] as const)(
  '%s continues in the selected browser tab while CineVault is in front',
  async (browser) => {
    const { begin, page, handoff } = fixture(browser);
    await begin();
    const view = await page(1, chooser, buttons, undefined, undefined, 'hidden');
    await vi.waitFor(() => expect(view).toHaveBeenCalledExactlyOnceWith(buttons[0]));
    expect(handoff.current?.providerStep).toBe('fast');
    handoff.clear();
  }
);
