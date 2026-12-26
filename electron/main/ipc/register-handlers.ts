import type { AppContext } from './context';
import { registerVideoHandlers } from './video.handlers';
import { registerPlaylistHandlers } from './playlist.handlers';
import { registerLearningHandlers } from './learning.handlers';
import { registerMediaHandlers } from './media.handlers';
import { registerBackupHandlers } from './backup.handlers';
import { registerSettingsHandlers } from './settings.handlers';
import { registerDownloadHandlers } from './download.handlers';

export function registerAllIpcHandlers(ctx: AppContext): void {
  registerVideoHandlers(ctx);
  registerPlaylistHandlers(ctx);
  registerLearningHandlers(ctx);
  registerMediaHandlers(ctx);
  registerBackupHandlers(ctx);
  registerSettingsHandlers(ctx);
  registerDownloadHandlers(ctx);
}
