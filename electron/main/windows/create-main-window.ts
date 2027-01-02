import path from 'path';
import { app, BrowserWindow, shell } from 'electron';
import { isSafeYouTubeUrl } from '@shared/youtube';

export function createMainWindow(): BrowserWindow {
  const icon = path.join(app.getAppPath(), 'resources', 'icon.png');
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon);
  const mainWindow = new BrowserWindow({
    icon,
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: 'CineVault',
    backgroundColor: '#0b0e14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  // Restrict external window creation and validate allowed URLs
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeYouTubeUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Prevent navigation away from the bundled app UI
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
    const isAllowedDev = Boolean(devServerUrl && targetUrl.startsWith(devServerUrl));
    const isLocalFile = targetUrl.startsWith('file://');
    if (!isAllowedDev && !isLocalFile) {
      event.preventDefault();
    }
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return mainWindow;
}
