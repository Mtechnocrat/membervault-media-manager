import { desktopCapturer, dialog, session, type BrowserWindow } from 'electron';

// The renderer must ask from a user gesture. A native dialog lets the user
// choose the window each time, and no screen or audio is selected implicitly.
export function installBrowserPreview(
  getMainWindow: () => BrowserWindow | null,
  platform = process.platform
) {
  // Linux desktops use the PipeWire/desktop portal picker. Enumerating sources
  // here and then opening our own dialog can create a second portal session.
  if (platform === 'linux') return;

  let choosing = false;
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    let answered = false;
    const respond = (source: Parameters<typeof callback>[0]) => {
      if (answered) return;
      answered = true;
      callback(source);
    };
    const window = getMainWindow();
    if (
      !window ||
      window.isDestroyed() ||
      request.frame !== window.webContents.mainFrame ||
      !request.userGesture ||
      !request.videoRequested ||
      request.audioRequested ||
      choosing
    ) {
      respond({});
      return;
    }
    choosing = true;
    void (async () => {
      try {
        const ownId = window.getMediaSourceId();
        const sources = (
          await desktopCapturer.getSources({
            types: ['window'],
            thumbnailSize: { width: 0, height: 0 },
            fetchWindowIcons: false
          })
        )
          .filter((source) => source.id !== ownId && source.name.trim())
          .sort(
            (a, b) =>
              Number(/firefox|chrome|chromium|brave|edge/i.test(b.name)) -
              Number(/firefox|chrome|chromium|brave|edge/i.test(a.name))
          )
          .slice(0, 12);
        if (!sources.length || window.isDestroyed()) {
          respond({});
          return;
        }
        const choices = sources.map((source) =>
          source.name.replace(/\s+/g, ' ').trim().slice(0, 70)
        );
        const response = await dialog.showMessageBox(window, {
          type: 'question',
          title: 'Choose a browser window',
          message: 'Choose the browser window to show in CineVault',
          detail: 'Only the window you select is shared. You can stop sharing at any time.',
          buttons: ['Cancel', ...choices],
          defaultId: 0,
          cancelId: 0,
          noLink: true
        });
        const selected = sources[response.response - 1];
        if (!selected || window.isDestroyed() || request.frame !== window.webContents.mainFrame)
          respond({});
        else respond({ video: selected });
      } catch {
        respond({});
      } finally {
        choosing = false;
      }
    })();
  });
}
