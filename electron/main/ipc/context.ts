import { ExtensionPresence } from '../services/download/extension-presence';
import { BrowserHandoffService } from '../services/download/browser-handoff';
import type { BrowserWindow } from 'electron';
import type { DatabaseManager } from '../database/connection';
import { VideoRepository } from '../database/repositories/video.repository';
import { PlaylistRepository } from '../database/repositories/playlist.repository';
import { MediaRepository } from '../database/repositories/media.repository';
import { LearningRepository } from '../database/repositories/learning.repository';
import { SettingsRepository } from '../database/repositories/settings.repository';
import { DownloadRepository } from '../database/repositories/download.repository';
import { MediaImportService } from '../services/media-import.service';
import { BackupService } from '../services/backup.service';
import { DownloadStorageService } from '../services/download/download-storage.service';
import { DownloadQueueService } from '../services/download/download-queue.service';
import { DownloadProviderRegistry } from '../services/download/providers/provider-registry';
import { DownloadManagerService } from '../services/download/download-manager.service';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type { Logger } from '../services/logger.service';
import type { AppPaths } from '../utils/paths';

export class AppContext {
  public readonly extensionPresence = new ExtensionPresence();
  public readonly handoff = new BrowserHandoffService((status) => {
    const win = this.getMainWindow();
    if (win && !win.isDestroyed()) win.webContents.send(IPC_CHANNELS.HANDOFF_CHANGED, status);
  });
  private pendingDownloadsCenterNotice: string | null = null;
  public videoRepo!: VideoRepository;
  public playlistRepo!: PlaylistRepository;
  public mediaRepo!: MediaRepository;
  public learningRepo!: LearningRepository;
  public settingsRepo!: SettingsRepository;
  public downloadRepo!: DownloadRepository;
  public mediaImportService!: MediaImportService;
  public backupService!: BackupService;
  public downloadManager!: DownloadManagerService;

  constructor(
    public readonly dbManager: DatabaseManager,
    public readonly paths: AppPaths,
    public readonly logger: Logger,
    public readonly getMainWindow: () => BrowserWindow | null
  ) {
    this.initRepositories();
  }

  public initRepositories(): void {
    const db = this.dbManager.open();
    this.videoRepo = new VideoRepository(db);
    this.playlistRepo = new PlaylistRepository(db, this.videoRepo);
    this.mediaRepo = new MediaRepository(db, this.videoRepo);
    this.learningRepo = new LearningRepository(db, this.videoRepo);
    this.settingsRepo = new SettingsRepository(db, this.paths.mediaDir);
    this.downloadRepo = new DownloadRepository(db);

    const getManagedDir = (): string => this.settingsRepo.getSettings().managedMediaDir;

    this.mediaImportService = new MediaImportService(
      this.mediaRepo,
      this.videoRepo,
      this.paths,
      getManagedDir,
      this.logger
    );

    this.backupService = new BackupService(
      this.dbManager,
      this.videoRepo,
      this.playlistRepo,
      this.paths,
      getManagedDir,
      this.logger
    );

    const storageService = new DownloadStorageService(getManagedDir);
    const queueService = new DownloadQueueService(
      this.downloadRepo,
      () => this.settingsRepo.getSettings().maxConcurrentDownloads
    );
    const providerRegistry = new DownloadProviderRegistry();

    this.downloadManager = new DownloadManagerService(
      this.downloadRepo,
      this.videoRepo,
      this.mediaRepo,
      this.playlistRepo,
      storageService,
      queueService,
      providerRegistry,
      this.logger
    );

    this.downloadManager.setProgressListener((event) => {
      const win = this.getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.DOWNLOADS_PROGRESS_EVENT, event);
      }
    });
  }

  public requestDownloadsCenter(notice: string): void {
    this.pendingDownloadsCenterNotice = notice;
    const win = this.getMainWindow();
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      win.webContents.send(IPC_CHANNELS.DOWNLOADS_OPEN_CENTER_EVENT);
    }
  }

  public consumeDownloadsCenterRequest(): { open: boolean; notice: string | null } {
    const notice = this.pendingDownloadsCenterNotice;
    this.pendingDownloadsCenterNotice = null;
    return { open: notice !== null, notice };
  }
}
