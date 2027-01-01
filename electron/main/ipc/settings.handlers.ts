import { app, dialog, ipcMain, safeStorage, shell } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import { updateSettingsSchema } from '@shared/schemas';
import type { AppInfo } from '@shared/types';
import { SETTING_KEYS } from '../database/repositories/settings.repository';
import { handleUnexpectedError, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

export function registerSettingsHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, async () => {
    try {
      return ok(ctx.settingsRepo.getSettings());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'SETTINGS_GET', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(updateSettingsSchema, input);
      if (!parsed.ok) return parsed;

      const data = parsed.data;
      if(data.catalogBrowser!==undefined){
        ctx.settingsRepo.setRaw(SETTING_KEYS.CATALOG_BROWSER,data.catalogBrowser);
      }
      if (data.theme !== undefined) {
        ctx.settingsRepo.setRaw(SETTING_KEYS.THEME, data.theme);
      }
      if (data.defaultImportMode !== undefined) {
        ctx.settingsRepo.setRaw(SETTING_KEYS.DEFAULT_IMPORT_MODE, data.defaultImportMode);
      }
      if (data.defaultPlaybackSpeed !== undefined) {
        ctx.settingsRepo.setRaw(
          SETTING_KEYS.DEFAULT_PLAYBACK_SPEED,
          String(data.defaultPlaybackSpeed)
        );
      }
      if (data.completionThresholdPercent !== undefined) {
        ctx.settingsRepo.setRaw(
          SETTING_KEYS.COMPLETION_THRESHOLD,
          String(data.completionThresholdPercent)
        );
      }
      if (data.maxConcurrentDownloads !== undefined) {
        ctx.settingsRepo.setRaw(
          SETTING_KEYS.MAX_CONCURRENT_DOWNLOADS,
          String(data.maxConcurrentDownloads)
        );
        ctx.downloadManager.schedule();
      }
      if (data.youtubeApiKey !== undefined && data.youtubeApiKey.trim().length > 0) {
        const key = data.youtubeApiKey.trim();
        if (safeStorage.isEncryptionAvailable()) {
          const encrypted = safeStorage.encryptString(key).toString('base64');
          ctx.settingsRepo.setRaw(SETTING_KEYS.YOUTUBE_API_KEY, encrypted);
          ctx.settingsRepo.setRaw(SETTING_KEYS.YOUTUBE_API_KEY_ENCODING, 'safeStorage');
        } else {
          ctx.settingsRepo.setRaw(
            SETTING_KEYS.YOUTUBE_API_KEY,
            Buffer.from(key, 'utf-8').toString('base64')
          );
          ctx.settingsRepo.setRaw(SETTING_KEYS.YOUTUBE_API_KEY_ENCODING, 'plain');
        }
      }

      return ok(ctx.settingsRepo.getSettings());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'SETTINGS_UPDATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_CLEAR_API_KEY, async () => {
    try {
      ctx.settingsRepo.removeRaw(SETTING_KEYS.YOUTUBE_API_KEY);
      ctx.settingsRepo.removeRaw(SETTING_KEYS.YOUTUBE_API_KEY_ENCODING);
      return ok(ctx.settingsRepo.getSettings());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'SETTINGS_CLEAR_API_KEY', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_CHOOSE_MEDIA_DIR, async () => {
    try {
      const current = ctx.settingsRepo.getSettings().managedMediaDir;
      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Choose Managed Media Folder',
            defaultPath: current,
            properties: ['openDirectory', 'createDirectory']
          })
        : await dialog.showOpenDialog({
            title: 'Choose Managed Media Folder',
            defaultPath: current,
            properties: ['openDirectory', 'createDirectory']
          });

      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }

      ctx.settingsRepo.setRaw(SETTING_KEYS.MANAGED_MEDIA_DIR, result.filePaths[0]);
      return ok(ctx.settingsRepo.getSettings());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'SETTINGS_CHOOSE_MEDIA_DIR', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, async () => {
    try {
      const info: AppInfo = {
        version: app.getVersion(),
        name: app.getName(),
        platform: process.platform,
        electronVersion: process.versions.electron,
        dataDir: ctx.paths.dataDir,
        logsDir: ctx.paths.logsDir,
        backupsDir: ctx.paths.backupsDir,
        managedMediaDir: ctx.settingsRepo.getSettings().managedMediaDir
      };
      return ok(info);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'APP_GET_INFO', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.APP_OPEN_DATA_DIR, async () => {
    await shell.openPath(ctx.paths.dataDir);
    return ok(true);
  });

  ipcMain.handle(IPC_CHANNELS.APP_OPEN_LOGS_DIR, async () => {
    await shell.openPath(ctx.paths.logsDir);
    return ok(true);
  });

  ipcMain.handle(IPC_CHANNELS.APP_OPEN_MEDIA_DIR, async () => {
    await shell.openPath(ctx.settingsRepo.getSettings().managedMediaDir);
    return ok(true);
  });

  ipcMain.handle(IPC_CHANNELS.APP_OPEN_BACKUPS_DIR, async () => {
    await shell.openPath(ctx.paths.backupsDir);
    return ok(true);
  });
}
