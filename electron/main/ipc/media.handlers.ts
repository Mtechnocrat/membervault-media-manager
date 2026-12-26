import fs from 'fs';
import path from 'path';
import { dialog, ipcMain, shell } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import {
  importMediaSchema,
  nonEmptyIdSchema,
  updateProgressSchema
} from '@shared/schemas';
import type { PlaybackInfo } from '@shared/types';
import {
  buildMediaPlaybackUrl,
  buildSubtitleUrl
} from '../services/media-protocol.service';
import { fail, handleUnexpectedError, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

const VIDEO_FILTERS = [
  {
    name: 'Supported Video Files',
    extensions: ['mp4', 'm4v', 'webm', 'ogg', 'ogv', 'mov', 'mkv']
  },
  { name: 'All Files', extensions: ['*'] }
];

export function registerMediaHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC_CHANNELS.MEDIA_LIST, async () => {
    try {
      ctx.mediaImportService.verifyAllMediaFiles();
      return ok(ctx.mediaRepo.listLibraryItems());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_LIST', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_PICK_FILE, async () => {
    try {
      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Select Authorized Local Video File',
            properties: ['openFile'],
            filters: VIDEO_FILTERS
          })
        : await dialog.showOpenDialog({
            title: 'Select Authorized Local Video File',
            properties: ['openFile'],
            filters: VIDEO_FILTERS
          });

      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }

      const inspected = await ctx.mediaImportService.inspectFile(result.filePaths[0]);
      return ok(inspected);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_PICK_FILE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_IMPORT_FILE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(importMediaSchema, input);
      if (!parsed.ok) return parsed;

      let sourcePath = parsed.data.filePath;
      if (!sourcePath) {
        const win = ctx.getMainWindow();
        const result = win
          ? await dialog.showOpenDialog(win, {
              title: 'Select Authorized Local Video File',
              properties: ['openFile'],
              filters: VIDEO_FILTERS
            })
          : await dialog.showOpenDialog({
              title: 'Select Authorized Local Video File',
              properties: ['openFile'],
              filters: VIDEO_FILTERS
            });
        if (result.canceled || result.filePaths.length === 0) {
          return ok(null);
        }
        sourcePath = result.filePaths[0];
      }

      const imported = await ctx.mediaImportService.importMedia(sourcePath, parsed.data);
      const video = ctx.videoRepo.getById(imported.videoId);
      return ok({ mediaFile: imported.mediaFile, video });
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_IMPORT_FILE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_LOCATE_FILE, async (_event, mediaId: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, mediaId);
      if (!parsedId.ok) return parsedId;

      const existing = ctx.mediaRepo.getById(parsedId.data);
      if (!existing) return fail('NOT_FOUND', 'Media record not found.', true);

      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: `Locate "${existing.originalFileName}"`,
            properties: ['openFile'],
            filters: VIDEO_FILTERS
          })
        : await dialog.showOpenDialog({
            title: `Locate "${existing.originalFileName}"`,
            properties: ['openFile'],
            filters: VIDEO_FILTERS
          });

      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }

      const updated = await ctx.mediaImportService.relocateMedia(
        parsedId.data,
        result.filePaths[0],
        existing.storageMode === 'managed_copy'
      );
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_LOCATE_FILE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_PICK_SUBTITLE, async (_event, mediaId: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, mediaId);
      if (!parsedId.ok) return parsedId;

      const win = ctx.getMainWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Select Subtitle File (.srt or .vtt)',
            properties: ['openFile'],
            filters: [{ name: 'Subtitles', extensions: ['srt', 'vtt'] }]
          })
        : await dialog.showOpenDialog({
            title: 'Select Subtitle File (.srt or .vtt)',
            properties: ['openFile'],
            filters: [{ name: 'Subtitles', extensions: ['srt', 'vtt'] }]
          });

      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }

      const updated = await ctx.mediaImportService.attachSubtitle(
        parsedId.data,
        result.filePaths[0]
      );
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_PICK_SUBTITLE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_REMOVE_SUBTITLE, async (_event, mediaId: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, mediaId);
      if (!parsedId.ok) return parsedId;
      const updated = await ctx.mediaImportService.removeSubtitle(parsedId.data);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_REMOVE_SUBTITLE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_GET_PLAYBACK_INFO, async (_event, videoId: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, videoId);
      if (!parsedId.ok) return parsedId;

      const mediaFile = ctx.mediaRepo.getByVideoId(parsedId.data);
      if (!mediaFile) {
        return fail('NO_LOCAL_MEDIA', 'No local media file is attached to this record.', true);
      }

      if (!fs.existsSync(mediaFile.filePath)) {
        ctx.mediaRepo.updateAvailability(mediaFile.id, 'missing');
        return fail(
          'MISSING_FILE',
          'The local media file could not be found at its recorded location.',
          true
        );
      }

      if (mediaFile.availability !== 'available') {
        ctx.mediaRepo.updateAvailability(mediaFile.id, 'available');
        mediaFile.availability = 'available';
      }

      ctx.videoRepo.markOpened(parsedId.data);

      const hasSubtitle = Boolean(mediaFile.subtitlePath && fs.existsSync(mediaFile.subtitlePath));
      const info: PlaybackInfo = {
        mediaFile,
        playbackUrl: buildMediaPlaybackUrl(mediaFile.id),
        subtitleUrl: hasSubtitle ? buildSubtitleUrl(mediaFile.id) : null,
        subtitleFileName:
          hasSubtitle && mediaFile.subtitlePath ? path.basename(mediaFile.subtitlePath) : null,
        progress: ctx.learningRepo.getProgress(parsedId.data)
      };

      return ok(info);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_GET_PLAYBACK_INFO', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_UPDATE_PROGRESS, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(updateProgressSchema, input);
      if (!parsed.ok) return parsed;

      const settings = ctx.settingsRepo.getSettings();
      const progress = ctx.learningRepo.upsertProgress(
        parsed.data.videoId,
        parsed.data.positionSeconds,
        parsed.data.durationSeconds,
        settings.completionThresholdPercent
      );

      if (parsed.data.durationSeconds && parsed.data.durationSeconds > 0) {
        ctx.mediaRepo.updateDuration(parsed.data.videoId, parsed.data.durationSeconds);
      }

      return ok(progress);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_UPDATE_PROGRESS', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_REMOVE_REFERENCE, async (_event, mediaId: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, mediaId);
      if (!parsedId.ok) return parsedId;
      // Never deletes the file on disk.
      const removed = ctx.mediaRepo.remove(parsedId.data);
      if (!removed) return fail('NOT_FOUND', 'Media record not found.', true);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_REMOVE_REFERENCE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_DELETE_MANAGED_COPY, async (_event, mediaId: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, mediaId);
      if (!parsedId.ok) return parsedId;
      const deleted = await ctx.mediaImportService.deleteManagedCopy(parsedId.data);
      return ok(deleted);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_DELETE_MANAGED_COPY', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_STORAGE_STATS, async () => {
    try {
      ctx.mediaImportService.verifyAllMediaFiles();
      return ok(await ctx.mediaImportService.getStorageStats());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_STORAGE_STATS', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_OPEN_LOCATION, async (_event, mediaId: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, mediaId);
      if (!parsedId.ok) return parsedId;
      const mediaFile = ctx.mediaRepo.getById(parsedId.data);
      if (!mediaFile) return fail('NOT_FOUND', 'Media record not found.', true);
      if (!fs.existsSync(mediaFile.filePath)) {
        return fail('MISSING_FILE', 'File does not exist at its recorded location.', true);
      }
      shell.showItemInFolder(mediaFile.filePath);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_OPEN_LOCATION', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_VERIFY_ALL, async () => {
    try {
      return ok(ctx.mediaImportService.verifyAllMediaFiles());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'MEDIA_VERIFY_ALL', err);
    }
  });
}
