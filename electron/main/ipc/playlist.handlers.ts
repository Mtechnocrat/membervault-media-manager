import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import {
  createPlaylistSchema,
  nonEmptyIdSchema,
  playlistVideoSchema,
  reorderIdsSchema,
  reorderPlaylistVideosSchema,
  updatePlaylistSchema
} from '@shared/schemas';
import { fail, handleUnexpectedError, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

export function registerPlaylistHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_LIST, async () => {
    try {
      return ok(ctx.playlistRepo.list());
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_LIST', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_GET, async (_event, id: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      const detail = ctx.playlistRepo.getById(parsedId.data);
      if (!detail) return fail('NOT_FOUND', 'Playlist not found.', true);
      return ok(detail);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_GET', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_CREATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(createPlaylistSchema, input);
      if (!parsed.ok) return parsed;
      return ok(ctx.playlistRepo.create(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_CREATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_UPDATE, async (_event, id: unknown, input: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      const parsedInput = validateInput(updatePlaylistSchema, input);
      if (!parsedInput.ok) return parsedInput;
      const updated = ctx.playlistRepo.update(parsedId.data, parsedInput.data);
      if (!updated) return fail('NOT_FOUND', 'Playlist not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_UPDATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_REMOVE, async (_event, id: unknown) => {
    try {
      const parsedId = validateInput(nonEmptyIdSchema, id);
      if (!parsedId.ok) return parsedId;
      const removed = ctx.playlistRepo.remove(parsedId.data);
      if (!removed) return fail('NOT_FOUND', 'Playlist not found.', true);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_REMOVE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_REORDER_ALL, async (_event, orderedIds: unknown) => {
    try {
      const parsed = validateInput(reorderIdsSchema, orderedIds);
      if (!parsed.ok) return parsed;
      ctx.playlistRepo.reorderPlaylists(parsed.data);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_REORDER_ALL', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_ADD_VIDEO, async (_event, payload: unknown) => {
    try {
      const parsed = validateInput(playlistVideoSchema, payload);
      if (!parsed.ok) return parsed;
      const added = ctx.playlistRepo.addVideo(parsed.data.playlistId, parsed.data.videoId);
      return ok(added);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_ADD_VIDEO', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_REMOVE_VIDEO, async (_event, payload: unknown) => {
    try {
      const parsed = validateInput(playlistVideoSchema, payload);
      if (!parsed.ok) return parsed;
      const removed = ctx.playlistRepo.removeVideo(parsed.data.playlistId, parsed.data.videoId);
      return ok(removed);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_REMOVE_VIDEO', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.PLAYLISTS_REORDER, async (_event, payload: unknown) => {
    try {
      const parsed = validateInput(reorderPlaylistVideosSchema, payload);
      if (!parsed.ok) return parsed;
      ctx.playlistRepo.reorderVideos(parsed.data.playlistId, parsed.data.orderedVideoIds);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'PLAYLISTS_REORDER', err);
    }
  });
}
