import { beforeEach, describe, expect, it, vi } from 'vitest';
import { desktopCapturer, dialog, session } from 'electron';
import { installBrowserPreview } from '@main/services/browser-preview.service';

vi.mock('electron', () => ({
  desktopCapturer: { getSources: vi.fn() },
  dialog: { showMessageBox: vi.fn() },
  session: { defaultSession: { setDisplayMediaRequestHandler: vi.fn() } }
}));

describe('Live browser window preview', () => {
  const frame = {};
  const win = {
    isDestroyed: () => false,
    getMediaSourceId: () => 'window:own',
    webContents: { mainFrame: frame }
  };
  const request = { frame, userGesture: true, videoRequested: true, audioRequested: false };
  beforeEach(() => {
    vi.resetAllMocks();
    installBrowserPreview(() => win as unknown as Electron.BrowserWindow, 'darwin');
  });
  function handler() {
    return vi.mocked(session.defaultSession.setDisplayMediaRequestHandler).mock.calls[0][0]!;
  }
  it('requires an explicit click from the app main frame and rejects audio', () => {
    const callback = vi.fn();
    for (const change of [
      { userGesture: false },
      { frame: {} },
      { audioRequested: true },
      { videoRequested: false }
    ]) {
      handler()(
        { ...request, ...change } as Electron.DisplayMediaRequestHandlerHandlerRequest,
        callback
      );
    }
    expect(callback).toHaveBeenCalledTimes(4);
    expect(callback).toHaveBeenCalledWith({});
    expect(desktopCapturer.getSources).not.toHaveBeenCalled();
  });
  it('shares only the window the user chose', async () => {
    const own = { id: 'window:own', name: 'CineVault' };
    const browser = { id: 'window:browser', name: 'Firefox' };
    vi.mocked(desktopCapturer.getSources).mockResolvedValue([
      own,
      browser
    ] as Electron.DesktopCapturerSource[]);
    vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 1, checkboxChecked: false });
    const callback = vi.fn();
    handler()(request as Electron.DisplayMediaRequestHandlerHandlerRequest, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalledWith({ video: browser }));
    expect(dialog.showMessageBox).toHaveBeenCalledWith(
      win,
      expect.objectContaining({ buttons: ['Cancel', 'Firefox'], cancelId: 0 })
    );
    expect(desktopCapturer.getSources).toHaveBeenCalledWith(
      expect.objectContaining({ types: ['window'] })
    );
  });
  it('does not share a window if the user cancels or enumeration fails', async () => {
    vi.mocked(desktopCapturer.getSources)
      .mockResolvedValueOnce([
        { id: 'window:browser', name: 'Firefox' }
      ] as Electron.DesktopCapturerSource[])
      .mockRejectedValueOnce(new Error('unavailable'));
    vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 0, checkboxChecked: false });
    const callback = vi.fn();
    handler()(request as Electron.DisplayMediaRequestHandlerHandlerRequest, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
    expect(callback).toHaveBeenLastCalledWith({});
    handler()(request as Electron.DisplayMediaRequestHandlerHandlerRequest, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalledTimes(2));
    expect(callback).toHaveBeenLastCalledWith({});
  });
  it('leaves Linux capture to the desktop screen-sharing picker', () => {
    vi.mocked(session.defaultSession.setDisplayMediaRequestHandler).mockClear();
    installBrowserPreview(() => win as unknown as Electron.BrowserWindow, 'linux');
    expect(session.defaultSession.setDisplayMediaRequestHandler).not.toHaveBeenCalled();
  });
});

it('rejects a second request while a user is choosing a window', async () => {
  const frame = {};
  const win = {
    isDestroyed: () => false,
    getMediaSourceId: () => 'window:own',
    webContents: { mainFrame: frame }
  };
  installBrowserPreview(() => win as unknown as Electron.BrowserWindow, 'darwin');
  const handler = vi
    .mocked(session.defaultSession.setDisplayMediaRequestHandler)
    .mock.calls.at(-1)![0]!;
  let finish!: (sources: Electron.DesktopCapturerSource[]) => void;
  vi.mocked(desktopCapturer.getSources).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  const request = {
    frame,
    userGesture: true,
    videoRequested: true,
    audioRequested: false
  } as Electron.DisplayMediaRequestHandlerHandlerRequest;
  const first = vi.fn();
  const second = vi.fn();
  handler(request, first);
  handler(request, second);
  expect(second).toHaveBeenCalledExactlyOnceWith({});
  finish([]);
  await vi.waitFor(() => expect(first).toHaveBeenCalledExactlyOnceWith({}));
});
