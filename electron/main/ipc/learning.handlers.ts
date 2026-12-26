import { ipcMain } from 'electron';
import { z } from 'zod';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import {
  createBookmarkSchema,
  createNoteSchema,
  nonEmptyIdSchema,
  updateNoteSchema
} from '@shared/schemas';
import { fail, handleUnexpectedError, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

const optionalSearchSchema = z.string().max(200).optional();

export function registerLearningHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC_CHANNELS.NOTES_LIST, async (_event, videoId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, videoId);
      if (!parsed.ok) return parsed;
      return ok(ctx.learningRepo.listNotes(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'NOTES_LIST', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.NOTES_LIST_ALL, async (_event, search: unknown) => {
    try {
      const parsed = validateInput(optionalSearchSchema, search);
      if (!parsed.ok) return parsed;
      return ok(ctx.learningRepo.listAllNotes(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'NOTES_LIST_ALL', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.NOTES_CREATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(createNoteSchema, input);
      if (!parsed.ok) return parsed;
      return ok(
        ctx.learningRepo.createNote(
          parsed.data.videoId,
          parsed.data.body,
          parsed.data.timestampSeconds
        )
      );
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'NOTES_CREATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.NOTES_UPDATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(updateNoteSchema, input);
      if (!parsed.ok) return parsed;
      const updated = ctx.learningRepo.updateNote(
        parsed.data.id,
        parsed.data.body,
        parsed.data.timestampSeconds
      );
      if (!updated) return fail('NOT_FOUND', 'Note not found.', true);
      return ok(updated);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'NOTES_UPDATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.NOTES_REMOVE, async (_event, id: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, id);
      if (!parsed.ok) return parsed;
      const removed = ctx.learningRepo.removeNote(parsed.data);
      if (!removed) return fail('NOT_FOUND', 'Note not found.', true);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'NOTES_REMOVE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.BOOKMARKS_LIST, async (_event, videoId: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, videoId);
      if (!parsed.ok) return parsed;
      return ok(ctx.learningRepo.listBookmarks(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BOOKMARKS_LIST', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.BOOKMARKS_LIST_ALL, async (_event, search: unknown) => {
    try {
      const parsed = validateInput(optionalSearchSchema, search);
      if (!parsed.ok) return parsed;
      return ok(ctx.learningRepo.listAllBookmarks(parsed.data));
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BOOKMARKS_LIST_ALL', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.BOOKMARKS_CREATE, async (_event, input: unknown) => {
    try {
      const parsed = validateInput(createBookmarkSchema, input);
      if (!parsed.ok) return parsed;
      return ok(
        ctx.learningRepo.createBookmark(
          parsed.data.videoId,
          parsed.data.title,
          parsed.data.timestampSeconds
        )
      );
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BOOKMARKS_CREATE', err);
    }
  });

  ipcMain.handle(IPC_CHANNELS.BOOKMARKS_REMOVE, async (_event, id: unknown) => {
    try {
      const parsed = validateInput(nonEmptyIdSchema, id);
      if (!parsed.ok) return parsed;
      const removed = ctx.learningRepo.removeBookmark(parsed.data);
      if (!removed) return fail('NOT_FOUND', 'Bookmark not found.', true);
      return ok(true);
    } catch (err) {
      return handleUnexpectedError(ctx.logger, 'BOOKMARKS_REMOVE', err);
    }
  });
}
