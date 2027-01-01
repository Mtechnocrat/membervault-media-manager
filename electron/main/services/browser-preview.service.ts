import { desktopCapturer, dialog, session, type BrowserWindow } from 'electron';

// The renderer must ask from a user gesture. A native dialog lets the user
// choose the window each time, and no screen or audio is selected implicitly.
export function installBrowserPreview(getMainWindow: () => BrowserWindow | null) {
  let choosing = false;
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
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
      callback({});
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
          callback({});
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
          callback({});
        else callback({ video: selected });
      } catch {
        callback({});
      } finally {
        choosing = false;
      }
    })();
  });
}
