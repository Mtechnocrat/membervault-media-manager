import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ipcMain } from 'electron';
import { registerCinemaHandlers } from '@main/ipc/cinema.handlers';
import type { AppContext } from '@main/ipc/context';
import { openInBrowser } from '@main/services/catalog-browser';
import { BrowserHandoffService } from '@main/services/download/browser-handoff';
import { IPC_CHANNELS } from '@shared/ipc-channels';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock('@main/services/catalog-browser', () => ({ openInBrowser: vi.fn() }));

const search = { industry: 'hollywood', url: 'https://moviesmod.ceo/?s=example' };
const listing = {
  industry: 'bollywood',
  url: 'https://moviesleech.baby/download-example/#:~:text=720p'
};

function setup(browser = 'firefox') {
  const sender = { mainFrame: {} };
  const event = { sender, senderFrame: sender.mainFrame } as Electron.IpcMainInvokeEvent;
  const handoff = new BrowserHandoffService(vi.fn());
  registerCinemaHandlers({
    getMainWindow: () => ({
      webContents: sender,
      isDestroyed: () => false,
      isMinimized: () => false,
      show: vi.fn(),
      focus: vi.fn()
    }),
    extensionPresence: { listening: true },
    handoff,
    settingsRepo: { getSettings: () => ({ catalogBrowser: browser }) }
  } as unknown as AppContext);
  const handler = vi
    .mocked(ipcMain.handle)
    .mock.calls.find(([channel]) => channel === IPC_CHANNELS.CINEMA_OPEN)![1];
  return { handoff, open: (input: unknown) => handler(event, input) };
}

describe('Discover browser tracking', () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([search, listing])(
    'tracks a video from an existing $industry tab without launching a browser',
    async (page) => {
      const { handoff, open } = setup();
      expect(await open({ ...page, useExistingTab: true })).toMatchObject({ ok: true });
      expect(openInBrowser).not.toHaveBeenCalled();
      expect(handoff.current).toMatchObject({ phase: 'waiting', zip: false, pageUrl: page.url });
      const receipt = handoff.claim(false, 'moz-extension://example')!;
      expect(receipt).toBeTruthy();
      handoff.queued(receipt);
      expect(handoff.current).toBeNull();
    }
  );

  it('arms ZIP tracking on an existing tab and keeps catalog validation in place', async () => {
    const { handoff, open } = setup();
    expect(await open({ ...listing, industry: 'hollywood', useExistingTab: true })).toMatchObject({
      ok: false
    });
    expect(handoff.current).toBeNull();
    await open({ ...listing, captureZip: true, useExistingTab: true });
    expect(handoff.canCaptureZip).toBe(true);
    expect(handoff.claim(true, 'chrome-extension://example')).toBeTruthy();
    expect(handoff.canCaptureZip).toBe(false);
    expect(openInBrowser).not.toHaveBeenCalled();
    handoff.clear();
  });

  it.each(['firefox', 'chrome', 'brave'])(
    'still opens a new %s tab when requested',
    async (browser) => {
      const { handoff, open } = setup(browser);
      vi.mocked(openInBrowser).mockImplementationOnce(async () => {
        expect(handoff.current?.phase).toBe('waiting');
      });
      expect(await open(search)).toMatchObject({ ok: true });
      expect(openInBrowser).toHaveBeenCalledExactlyOnceWith(search.url, browser);
      handoff.clear();
    }
  );

  it('clears tracking on launch failure without cancelling a newer selection', async () => {
    const { handoff, open } = setup();
    vi.mocked(openInBrowser).mockRejectedValueOnce(new Error('Unavailable'));
    expect(await open(search)).toMatchObject({ ok: false });
    expect(handoff.current).toBeNull();
    vi.mocked(openInBrowser).mockImplementationOnce(async () => {
      await open({ ...listing, useExistingTab: true });
      throw new Error('Unavailable');
    });
    expect(await open(search)).toMatchObject({ ok: false });
    expect(handoff.current?.pageUrl).toBe(listing.url);
    handoff.clear();
  });
});

it('opens only a returned provider choice and automatically arms the selected ZIP', async () => {
  vi.resetAllMocks();
  const { handoff, open } = setup();
  await open({ ...listing, useExistingTab: true });
  const choiceUrl = 'https://files.example/go/1';
  expect(
    handoff.receiveCatalog({
      requestId: handoff.catalogTicket?.requestId,
      links: [{ title: '720p ZIP', url: choiceUrl }]
    })
  ).toBe(true);
  expect(await open({ ...listing, choiceUrl: 'https://unrelated.example/' })).toMatchObject({
    ok: false
  });
  expect(openInBrowser).not.toHaveBeenCalled();
  expect(await open({ ...listing, choiceUrl })).toMatchObject({ ok: true });
  expect(openInBrowser).toHaveBeenCalledExactlyOnceWith(choiceUrl, 'firefox');
  expect(handoff.canCaptureZip).toBe(true);
  expect(handoff.catalogTicket).toBeNull();
  handoff.clear();
});

it('routes a validated cloud choice through a temporary local launcher', async () => {
  vi.resetAllMocks();
  const { handoff, open } = setup('chrome');
  await open({ ...listing, useExistingTab: true });
  const choiceUrl = 'https://provider.example/start';
  handoff.receiveCatalog({
    requestId: handoff.catalogTicket?.requestId,
    links: [{ title: '1080p Download', url: choiceUrl }]
  });
  expect(await open({ ...listing, choiceUrl, providerRoute: 'cloud' })).toMatchObject({ ok: true });
  expect(openInBrowser).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^http:\/\/127\.0\.0\.1:43197\/launch\//),
    'chrome'
  );
  expect(handoff.current?.providerStep).toBe('server');
  handoff.clear();
});
