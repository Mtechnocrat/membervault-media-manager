import fs from 'fs';
import { ipcMain, shell } from 'electron';
import { z } from 'zod';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import { isPathInsideDir } from '../utils/paths';
import {
  createDownloadQueueSchema,
  createDownloadSchema,
  downloadUrlSchema,
  moveDownloadQueueSchema,
  nonEmptyIdSchema,
  playlistDownloadEnqueueSchema,
  setDownloadPrioritySchema,
  updateDownloadQueueSchema
} from '@shared/schemas';
import { fail, handleUnexpectedError, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

const optionalQueueFilterSchema = z.string().max(128).optional();

export function registerDownloadHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_CONSUME_OPEN_CENTER, () => {
    return ok(ctx.consumeDownloadsCenterRequest());
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_LIST, async (_event, queueId: unknown) => {
    try {
      const parsed = validateInput(optionalQueueFilterSchema, queueId);
      if (!parsed.ok) return parsed;
      return ok(ctx.downloadManager.listDownloads(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_LIST', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_PROBE_URL, async (_event, url: unknown) => {
    try {
      const parsed = validateInput(downloadUrlSchema, url);
      if (!parsed.ok) return parsed;
      return ok(await ctx.downloadManager.probeUrl(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_PROBE_URL', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_ENQUEUE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(createDownloadSchema, input);
      if (!parsed.ok) return parsed;
      const item = await ctx.downloadManager.enqueue(parsed.data);
      return ok(item);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('DUPLICATE_DOWNLOAD:')) {
        return fail('DUPLICATE_DOWNLOAD', err.message.replace('DUPLICATE_DOWNLOAD: ', ''), true);
      }
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_ENQUEUE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_PAUSE, async (_event, downloadId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, downloadId);
      if (!parsed.ok) return parsed;
      const updated = await ctx.downloadManager.pause(parsed.data);
      if (!updated) return fail('NOT_FOUND', 'Download record not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_PAUSE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_RESUME, async (_event, downloadId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, downloadId);
      if (!parsed.ok) return parsed;
      const updated = ctx.downloadManager.resume(parsed.data);
      if (!updated) return fail('NOT_FOUND', 'Download record not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_RESUME', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_CANCEL, async (_event, downloadId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, downloadId);
      if (!parsed.ok) return parsed;
      const updated = await ctx.downloadManager.cancel(parsed.data);
      if (!updated) return fail('NOT_FOUND', 'Download record not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_CANCEL', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_RETRY, async (_event, downloadId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, downloadId);
      if (!parsed.ok) return parsed;
      const updated = ctx.downloadManager.retry(parsed.data);
      if (!updated) return fail('NOT_FOUND', 'Download record not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_RETRY', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_SET_PRIORITY, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(setDownloadPrioritySchema, input);
      if (!parsed.ok) return parsed;
      const updated = ctx.downloadManager.setPriority(parsed.data.downloadId, parsed.data.priority);
      if (!updated) return fail('NOT_FOUND', 'Download record not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_SET_PRIORITY', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_MOVE_QUEUE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(moveDownloadQueueSchema, input);
      if (!parsed.ok) return parsed;
      const updated = ctx.downloadManager.moveToQueue(parsed.data.downloadId, parsed.data.queueId);
      if (!updated) return fail('NOT_FOUND', 'Download or target queue not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_MOVE_QUEUE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_REMOVE_HISTORY, async (_event, downloadId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, downloadId);
      if (!parsed.ok) return parsed;
      const removed = await ctx.downloadManager.removeHistory(parsed.data);
      if (!removed) return fail('NOT_FOUND', 'Download record not found.', true);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_REMOVE_HISTORY', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_CLEAR_FINISHED, async () => {
    try {
      return ok(ctx.downloadManager.clearFinished());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_CLEAR_FINISHED', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_OPEN_FILE, async (_event, downloadId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, downloadId);
      if (!parsed.ok) return parsed;
      const item = ctx.downloadRepo.getById(parsed.data);
      if (!item || !item.destinationPath) {
        return fail('NOT_FOUND', 'Downloaded file record not found.', true);
      }
      const managedDir = ctx.settingsRepo.getSettings().managedMediaDir;
      if (!isPathInsideDir(item.destinationPath, managedDir) && !isPathInsideDir(item.destinationPath, ctx.paths.mediaDir)) {
        return fail('INVALID_PATH', 'Refusing to open a path outside managed media storage.', true);
      }
      if (!fs.existsSync(item.destinationPath)) {
        return fail('MISSING_FILE', 'The downloaded file is no longer at its recorded location.', true);
      }
      shell.showItemInFolder(item.destinationPath);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_OPEN_FILE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_QUEUES_LIST, async () => {
    try {
      return ok(ctx.downloadManager.listQueues());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_QUEUES_LIST', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_QUEUES_CREATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(createDownloadQueueSchema, input);
      if (!parsed.ok) return parsed;
      return ok(ctx.downloadManager.createQueue(parsed.data.name, parsed.data.maxConcurrency));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_QUEUES_CREATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_QUEUES_UPDATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(updateDownloadQueueSchema, input);
      if (!parsed.ok) return parsed;
      const updated = ctx.downloadManager.updateQueue(parsed.data.id, {
        name: parsed.data.name,
        maxConcurrency: parsed.data.maxConcurrency
      });
      if (!updated) return fail('NOT_FOUND', 'Download queue not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_QUEUES_UPDATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_QUEUES_REMOVE, async (_event, id: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, id);
      if (!parsed.ok) return parsed;
      const removed = ctx.downloadManager.removeQueue(parsed.data);
      if (!removed) return fail('NOT_FOUND', 'Download queue not found.', true);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_QUEUES_REMOVE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_PLAYLIST_ENQUEUE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(playlistDownloadEnqueueSchema, input);
      if (!parsed.ok) return parsed;
      const summary = await ctx.downloadManager.enqueuePlaylistAvailableMedia(
        parsed.data.playlistId,
        parsed.data.queueId
      );
      return ok(summary);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_PLAYLIST_ENQUEUE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOADS_PLAYLIST_PROGRESS, async (_event, playlistId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, playlistId);
      if (!parsed.ok) return parsed;
      return ok(ctx.downloadManager.getPlaylistDownloadProgress(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DOWNLOADS_PLAYLIST_PROGRESS', err);
    }
  });
}
