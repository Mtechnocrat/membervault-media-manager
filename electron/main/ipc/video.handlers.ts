import { ipcMain, safeStorage, shell } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import {
  createVideoSchema,
  nonEmptyIdSchema,
  updateVideoSchema,
  videoFiltersSchema
} from '@shared/schemas';
import { isSafeYouTubeUrl } from '@shared/youtube';
import { SETTING_KEYS } from '../database/repositories/settings.repository';
import { fetchPublicYouTubeMetadata } from '../services/youtube-metadata.service';
import { fail, handleUnexpectedError, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

export function readStoredApiKey(ctx: AppContext): string | null {
  const encoded = ctx.settingsRepo.getRaw(SETTING_KEYS.YOUTUBE_API_KEY);
  if (!encoded) return null;
  const mode = ctx.settingsRepo.getRaw(SETTING_KEYS.YOUTUBE_API_KEY_ENCODING);
  try {
    const buf = Buffer.from(encoded, 'base64');
    if (mode === 'safeStorage' && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf);
    }
    if (mode === 'plain') {
      return buf.toString('utf-8');
    }
    return null;
  } catch {
    return null;
  }
}

export function registerVideoHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC_CHANNELS.DASHBOARD_GET, async () => {
    try {
      ctx.mediaImportService.verifyAllMediaFiles();
      return ok(ctx.videoRepo.getDashboardStats());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'DASHBOARD_GET', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.VIDEOS_LIST, async (_event, filters: unknown) => {
    try {
      const parsed = validateInput(videoFiltersSchema, filters);
      if (!parsed.ok) return parsed;
      return ok(ctx.videoRepo.list(parsed.data, false));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'VIDEOS_LIST', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.VIDEOS_GET, async (_event, id: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      const video = ctx.videoRepo.getById(parsedId.data);
      if (!video) return fail('NOT_FOUND', 'Video record not found.', true);
      return ok(video);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'VIDEOS_GET', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.VIDEOS_CREATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(createVideoSchema, input);
      if (!parsed.ok) return parsed;
      const created = ctx.videoRepo.create(parsed.data);
      return ok(created);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'VIDEOS_CREATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.VIDEOS_UPDATE, async (_event, id: unknown, input: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      const parsedInput = validateInput(updateVideoSchema, input);
      if (!parsedInput.ok) return parsedInput;
      const updated = ctx.videoRepo.update(parsedId.data, parsedInput.data);
      if (!updated) return fail('NOT_FOUND', 'Video record not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'VIDEOS_UPDATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.VIDEOS_REMOVE, async (_event, id: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      // Removing a video record never deletes external or managed files automatically.
      const removed = ctx.videoRepo.remove(parsedId.data);
      if (!removed) return fail('NOT_FOUND', 'Video record not found.', true);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'VIDEOS_REMOVE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.VIDEOS_OPEN_ONLINE, async (_event, id: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      const video = ctx.videoRepo.getById(parsedId.data);
      if (!video || !video.canonicalUrl) {
        return fail('NO_URL', 'This record does not have a valid online YouTube URL.', true);
      }
      if (!isSafeYouTubeUrl(video.canonicalUrl)) {
        return fail('BLOCKED_URL', 'Blocked non-YouTube or unsafe URL.', true);
      }
      await shell.openExternal(video.canonicalUrl);
      ctx.videoRepo.markOpened(video.id);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'VIDEOS_OPEN_ONLINE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.VIDEOS_REFRESH_METADATA, async (_event, id: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      const video = ctx.videoRepo.getById(parsedId.data);
      if (!video || !video.youtubeVideoId) {
        return fail(
          'NO_YOUTUBE_ID',
          'Only YouTube video records can refresh public metadata.',
          true
        );
      }
      const apiKey = readStoredApiKey(ctx);
      if (!apiKey) {
        return fail(
          'NO_API_KEY',
          'Configure a YouTube Data API v3 key in Settings to refresh public metadata.',
          true
        );
      }
      const meta = await fetchPublicYouTubeMetadata(video.youtubeVideoId, apiKey);
      const updated = ctx.videoRepo.update(video.id, {
        title: meta.title || video.title,
        channelName: meta.channelName || video.channelName,
        description: meta.description || video.description,
        durationSeconds: meta.durationSeconds ?? video.durationSeconds,
        thumbnailUrl: meta.thumbnailUrl ?? video.thumbnailUrl
      });
      if (!updated) return fail('NOT_FOUND', 'Video record not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'VIDEOS_REFRESH_METADATA', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.TAGS_LIST, async () => {
    try {
      return ok(ctx.videoRepo.listTags());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'TAGS_LIST', err);
    }
  });
}
