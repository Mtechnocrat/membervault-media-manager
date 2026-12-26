import path from 'path';
import { dialog, ipcMain } from 'electron';
import { z } from 'zod';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import { handleUnexpectedError, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

const booleanSchema = z.boolean();

export function registerBackupHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC_CHANNELS.BACKUP_EXPORT_JSON, async () => {
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const defaultPath = path.join(ctx.paths.backupsDir, `membervault-library-${dateStr}.json`);
      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showSaveDialog(win, {
            title: 'Export Library Metadata as JSON',
            defaultPath,
            filters: [{ name: 'JSON File', extensions: ['json'] }]
          })
        : await dialog.showSaveDialog({
            title: 'Export Library Metadata as JSON',
            defaultPath,
            filters: [{ name: 'JSON File', extensions: ['json'] }]
          });

      if (result.canceled || !result.filePath) {
        return ok(null);
      }

      const exported = await ctx.backupService.exportJson(result.filePath);
      return ok(exported);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BACKUP_EXPORT_JSON', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_IMPORT_JSON, async () => {
    try {
      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Import MemberVault JSON Export',
            properties: ['openFile'],
            filters: [{ name: 'JSON File', extensions: ['json'] }]
          })
        : await dialog.showOpenDialog({
            title: 'Import MemberVault JSON Export',
            properties: ['openFile'],
            filters: [{ name: 'JSON File', extensions: ['json'] }]
          });

      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }

      const imported = await ctx.backupService.importJson(result.filePaths[0]);
      return ok(imported);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BACKUP_IMPORT_JSON', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_CREATE, async (_event, includeMedia: unknown) => {
    try {
      const parsed = validateInput(booleanSchema, includeMedia);
      if (!parsed.ok) return parsed;

      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Choose Destination Folder for Backup',
            defaultPath: ctx.paths.backupsDir,
            properties: ['openDirectory', 'createDirectory']
          })
        : await dialog.showOpenDialog({
            title: 'Choose Destination Folder for Backup',
            defaultPath: ctx.paths.backupsDir,
            properties: ['openDirectory', 'createDirectory']
          });

      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }

      const backup = await ctx.backupService.createBackup(result.filePaths[0], parsed.data);
      return ok(backup);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BACKUP_CREATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_RESTORE, async () => {
    try {
      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Select MemberVault Backup Folder',
            defaultPath: ctx.paths.backupsDir,
            properties: ['openDirectory']
          })
        : await dialog.showOpenDialog({
            title: 'Select MemberVault Backup Folder',
            defaultPath: ctx.paths.backupsDir,
            properties: ['openDirectory']
          });

      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }

      const restored = await ctx.backupService.restoreBackup(result.filePaths[0], () => {
        ctx.initRepositories();
      });
      return ok(restored);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BACKUP_RESTORE', err);
    }
  });
}
