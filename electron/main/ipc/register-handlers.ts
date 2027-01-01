import { registerCinemaHandlers } from './cinema.handlers';
import type { AppContext } from './context';
import { registerVideoHandlers } from './video.handlers';
import { registerMediaHandlers } from './media.handlers';
import { registerBackupHandlers } from './backup.handlers';
import { registerSettingsHandlers } from './settings.handlers';
import { registerDownloadHandlers } from './download.handlers';

export function registerAllIpcHandlers(ctx: AppContext): void {
  registerVideoHandlers(ctx);
  registerCinemaHandlers(ctx);
  registerMediaHandlers(ctx);
  registerBackupHandlers(ctx);
  registerSettingsHandlers(ctx);
  registerDownloadHandlers(ctx);
}
