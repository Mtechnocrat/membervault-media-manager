import { app, BrowserWindow, session } from 'electron';
import { DatabaseManager } from './database/connection';
import { initAppPaths } from './utils/paths';
import { Logger } from './services/logger.service';
import {
  attachMediaProtocolHandler,
  registerMediaProtocolScheme
} from './services/media-protocol.service';
import { AppContext } from './ipc/context';
import { registerAllIpcHandlers } from './ipc/register-handlers';
import { createMainWindow } from './windows/create-main-window';
import { installBrowserPreview } from './services/browser-preview.service';
import { DownloadCaptureService } from './services/download/download-capture.service';

// Must be called before app 'ready'
registerMediaProtocolScheme();

// Electron's Linux build needs the PipeWire capturer enabled for Wayland's
// XDG desktop portal to provide getDisplayMedia streams.
if (
  process.platform === 'linux' &&
  (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY))
) {
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
}

let mainWindow: BrowserWindow | null = null;
let dbManager: DatabaseManager | null = null;
let logger: Logger | null = null;
let appCtx: AppContext | null = null;
let pendingCapturedUrl: string | null = null;
let downloadCaptureService: DownloadCaptureService | null = null;

function getCapturedMediaUrl(args: string[]): string | null {
  for (const arg of args) {
    try {
      const protocolUrl = new URL(arg);
      if (
        protocolUrl.protocol !== 'membervault:' ||
        protocolUrl.hostname !== 'download' ||
        protocolUrl.pathname !== ''
      ) {
        continue;
      }
      const sourceUrl = protocolUrl.searchParams.get('url');
      if (sourceUrl) return sourceUrl;
    } catch {
      // Ignore ordinary command-line arguments such as the Electron dev entry point.
    }
  }
  return null;
}

function receiveCapturedMediaUrl(sourceUrl: string): void {
  if (!appCtx) {
    pendingCapturedUrl = sourceUrl;
    return;
  }

  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();

  void (async () => {
    try {
      const probe = await appCtx!.downloadManager.probeUrl(sourceUrl);
      if (!probe.downloadable) {
        logger?.warn(
          `Ignored captured URL that is not a direct supported media file: ${probe.reason}`
        );
        appCtx!.requestDownloadsCenter(
          `Link was not queued: ${probe.reason ?? 'not a supported direct media file.'}`
        );
        return;
      }
      const item = await appCtx!.downloadManager.enqueue({
        sourceUrl,
        title: probe.fileName?.replace(/\.[^.]+$/, '')
      });
      logger?.info(`Queued captured direct media link: ${item.id}`);
      appCtx!.requestDownloadsCenter(
        `Added “${item.fileName ?? item.videoTitle}” to Download Center.`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      logger?.warn(`Could not queue captured media link: ${message}`);
      appCtx!.requestDownloadsCenter(`Could not queue captured link: ${message}`);
    }
  })();
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const capturedUrl = getCapturedMediaUrl(commandLine);
    if (capturedUrl) receiveCapturedMediaUrl(capturedUrl);
    else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  const capturedUrl = getCapturedMediaUrl([url]);
  if (capturedUrl) receiveCapturedMediaUrl(capturedUrl);
});

function applyContentSecurityPolicy(): void {
  const isDev = Boolean(process.env['ELECTRON_RENDERER_URL']);
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = isDev
      ? [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: https:",
          "media-src 'self' mv-media: blob:",
          "font-src 'self' data:",
          "connect-src 'self' ws: http://localhost:*"
        ].join('; ')
      : [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: https:",
          "media-src 'self' mv-media: blob:",
          "font-src 'self' data:",
          "connect-src 'self'"
        ].join('; ');

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    });
  });
}

function bootstrap(): void {
  app.setName('MemberVault');
  let protocolRegistered = false;
  if (app.isPackaged) {
    protocolRegistered = app.setAsDefaultProtocolClient('membervault');
  } else {
    protocolRegistered = app.setAsDefaultProtocolClient('membervault', process.execPath, [
      process.argv[1] ?? ''
    ]);
  }
  const paths = initAppPaths(app.getPath('userData'));
  logger = new Logger(paths.logsDir);
  logger.info(`Starting MemberVault v${app.getVersion()}`);
  logger.info(`Custom link handler registration: ${protocolRegistered ? 'succeeded' : 'failed'}`);

  dbManager = new DatabaseManager(paths.databaseFile);
  const ctx = new AppContext(dbManager, paths, logger, () => mainWindow);
  appCtx = ctx;
  downloadCaptureService = new DownloadCaptureService(ctx, logger);
  downloadCaptureService.start();

  attachMediaProtocolHandler(ctx.mediaRepo, logger);
  registerAllIpcHandlers(ctx);
  applyContentSecurityPolicy();
  installBrowserPreview(() => mainWindow);

  // Verify local media availability and recover interrupted downloads on startup
  ctx.mediaImportService.verifyAllMediaFiles();
  ctx.downloadManager.recoverOnStartup();

  mainWindow = createMainWindow();
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });

  const initialCapturedUrl = pendingCapturedUrl ?? getCapturedMediaUrl(process.argv);
  pendingCapturedUrl = null;
  if (initialCapturedUrl) receiveCapturedMediaUrl(initialCapturedUrl);
}

if (hasSingleInstanceLock) {
  app
    .whenReady()
    .then(bootstrap)
    .catch((err) => {
      logger?.error(`Bootstrap failure: ${err instanceof Error ? err.message : 'Unknown error'}`);
      app.quit();
    });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

let isQuitting = false;
let shutdownCompleted = false;

app.on('before-quit', (event) => {
  if (shutdownCompleted) return;
  event.preventDefault();
  if (isQuitting) return;
  isQuitting = true;

  logger?.info('Shutting down MemberVault');
  void (async () => {
    try {
      await downloadCaptureService?.stop();
      await appCtx?.downloadManager.shutdownAsync();
    } catch (err) {
      logger?.error(`Shutdown error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      dbManager?.close();
      shutdownCompleted = true;
      app.quit();
    }
  })();
});
