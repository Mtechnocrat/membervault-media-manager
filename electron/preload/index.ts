import type { BridgeStatus, SetupResult, SetupAction } from '@shared/extension';
import type { CatalogBrowser } from '@shared/types';
import type { BrowserHandoff, CinemaPage, CinemaSearch, CinemaLink } from '@shared/cinema';
import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type {
  AppInfo,
  AppResult,
  AppSettings,
  BackupResult,
  CreateDownloadInput,
  CreateVideoInput,
  DashboardStats,
  DownloadItem,
  DownloadProgressEvent,
  DownloadQueue,
  ExportJsonResult,
  ImportJsonResult,
  ImportMediaRequest,
  MediaFile,
  MediaLibraryItem,
  PickedMediaFile,
  PlaybackInfo,
  PlaybackProgress,
  ProbeUrlResult,
  RestoreResult,
  StorageStats,
  Tag,
  UpdateSettingsInput,
  UpdateVideoInput,
  VideoFilters,
  VideoWithMeta
} from '@shared/types';

export interface MemberVaultApi {
  cinema: {
    setup: (browser: CatalogBrowser, action: SetupAction) => Promise<AppResult<SetupResult>>;
    connection: (browser: CatalogBrowser) => Promise<AppResult<BridgeStatus>>;
    status: () => Promise<AppResult<BrowserHandoff | null>>;
    dismiss: () => Promise<AppResult<boolean>>;
    onHandoff: (callback: (state: BrowserHandoff | null) => void) => () => void;
    search: (input: CinemaSearch) => Promise<AppResult<{ url: string; items: CinemaLink[] }>>;
    files: (input: CinemaPage) => Promise<AppResult<CinemaLink[]>>;
    open: (
      input: CinemaPage & {
        captureZip?: boolean;
        useExistingTab?: boolean;
        choiceUrl?: string;
        providerRoute?: 'cloud' | 'telegram';
      }
    ) => Promise<AppResult<boolean>>;
  };
  dashboard: {
    get: () => Promise<AppResult<DashboardStats>>;
  };
  videos: {
    list: (filters?: VideoFilters) => Promise<AppResult<VideoWithMeta[]>>;
    get: (id: string) => Promise<AppResult<VideoWithMeta>>;
    create: (input: CreateVideoInput) => Promise<AppResult<VideoWithMeta>>;
    update: (id: string, input: UpdateVideoInput) => Promise<AppResult<VideoWithMeta>>;
    remove: (id: string) => Promise<AppResult<boolean>>;
    openOnline: (id: string) => Promise<AppResult<boolean>>;
    refreshMetadata: (id: string) => Promise<AppResult<VideoWithMeta>>;
    listTags: () => Promise<AppResult<Tag[]>>;
  };
  media: {
    list: () => Promise<AppResult<MediaLibraryItem[]>>;
    pickFile: () => Promise<AppResult<PickedMediaFile | null>>;
    importFile: (
      input: ImportMediaRequest
    ) => Promise<AppResult<{ mediaFile: MediaFile; video: VideoWithMeta | null } | null>>;
    locateFile: (mediaId: string) => Promise<AppResult<MediaFile | null>>;
    pickSubtitle: (mediaId: string) => Promise<AppResult<MediaFile | null>>;
    removeSubtitle: (mediaId: string) => Promise<AppResult<MediaFile>>;
    getPlaybackInfo: (videoId: string) => Promise<AppResult<PlaybackInfo>>;
    updateProgress: (
      videoId: string,
      positionSeconds: number,
      durationSeconds?: number | null
    ) => Promise<AppResult<PlaybackProgress>>;
    removeReference: (mediaId: string) => Promise<AppResult<boolean>>;
    deleteManagedCopy: (mediaId: string) => Promise<AppResult<boolean>>;
    getStorageStats: () => Promise<AppResult<StorageStats>>;
    openLocation: (mediaId: string) => Promise<AppResult<boolean>>;
    verifyAll: () => Promise<AppResult<{ available: number; missing: number }>>;
  };
  backup: {
    exportJson: () => Promise<AppResult<ExportJsonResult | null>>;
    importJson: () => Promise<AppResult<ImportJsonResult | null>>;
    create: (includeMedia: boolean) => Promise<AppResult<BackupResult | null>>;
    restore: () => Promise<AppResult<RestoreResult | null>>;
  };
  settings: {
    get: () => Promise<AppResult<AppSettings>>;
    update: (input: UpdateSettingsInput) => Promise<AppResult<AppSettings>>;
    chooseMediaDir: () => Promise<AppResult<AppSettings | null>>;
    clearApiKey: () => Promise<AppResult<AppSettings>>;
  };
  app: {
    getInfo: () => Promise<AppResult<AppInfo>>;
    openDataDir: () => Promise<AppResult<boolean>>;
    openLogsDir: () => Promise<AppResult<boolean>>;
    openMediaDir: () => Promise<AppResult<boolean>>;
    openBackupsDir: () => Promise<AppResult<boolean>>;
  };
  downloads: {
    list: (queueId?: string) => Promise<AppResult<DownloadItem[]>>;
    probeUrl: (url: string) => Promise<AppResult<ProbeUrlResult>>;
    enqueue: (input: CreateDownloadInput) => Promise<AppResult<DownloadItem>>;
    pause: (downloadId: string) => Promise<AppResult<DownloadItem>>;
    resume: (downloadId: string) => Promise<AppResult<DownloadItem>>;
    cancel: (downloadId: string) => Promise<AppResult<DownloadItem>>;
    retry: (downloadId: string) => Promise<AppResult<DownloadItem>>;
    setPriority: (downloadId: string, priority: number) => Promise<AppResult<DownloadItem>>;
    moveQueue: (downloadId: string, queueId: string) => Promise<AppResult<DownloadItem>>;
    removeHistory: (downloadId: string) => Promise<AppResult<boolean>>;
    clearFinished: () => Promise<AppResult<number>>;
    openFile: (downloadId: string) => Promise<AppResult<boolean>>;
    listQueues: () => Promise<AppResult<DownloadQueue[]>>;
    createQueue: (input: {
      name: string;
      maxConcurrency?: number;
    }) => Promise<AppResult<DownloadQueue>>;
    updateQueue: (input: {
      id: string;
      name?: string;
      maxConcurrency?: number;
    }) => Promise<AppResult<DownloadQueue>>;
    removeQueue: (id: string) => Promise<AppResult<boolean>>;
    onProgress: (listener: (event: DownloadProgressEvent) => void) => () => void;
    consumeOpenCenterRequest: () => Promise<AppResult<{ open: boolean; notice: string | null }>>;
    onOpenCenterRequest: (listener: () => void) => () => void;
  };
}

const api: MemberVaultApi = {
  cinema: {
    setup: (browser, action) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXTENSION_SETUP, { browser, action }),
    connection: (browser) => ipcRenderer.invoke(IPC_CHANNELS.EXTENSION_STATUS, browser),
    status: () => ipcRenderer.invoke(IPC_CHANNELS.HANDOFF_STATUS),
    dismiss: () => ipcRenderer.invoke(IPC_CHANNELS.HANDOFF_CLEAR),
    onHandoff: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, state: BrowserHandoff | null) =>
        callback(state);
      ipcRenderer.on(IPC_CHANNELS.HANDOFF_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.HANDOFF_CHANGED, listener);
      };
    },
    search: (input) => ipcRenderer.invoke(IPC_CHANNELS.CINEMA_SEARCH, input),
    files: (input) => ipcRenderer.invoke(IPC_CHANNELS.CINEMA_FILES, input),
    open: (input) => ipcRenderer.invoke(IPC_CHANNELS.CINEMA_OPEN, input)
  },
  dashboard: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.DASHBOARD_GET)
  },
  videos: {
    list: (filters) => ipcRenderer.invoke(IPC_CHANNELS.VIDEOS_LIST, filters),
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.VIDEOS_GET, id),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.VIDEOS_CREATE, input),
    update: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.VIDEOS_UPDATE, id, input),
    remove: (id) => ipcRenderer.invoke(IPC_CHANNELS.VIDEOS_REMOVE, id),
    openOnline: (id) => ipcRenderer.invoke(IPC_CHANNELS.VIDEOS_OPEN_ONLINE, id),
    refreshMetadata: (id) => ipcRenderer.invoke(IPC_CHANNELS.VIDEOS_REFRESH_METADATA, id),
    listTags: () => ipcRenderer.invoke(IPC_CHANNELS.TAGS_LIST)
  },
  media: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_LIST),
    pickFile: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_PICK_FILE),
    importFile: (input) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_IMPORT_FILE, input),
    locateFile: (mediaId) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_LOCATE_FILE, mediaId),
    pickSubtitle: (mediaId) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_PICK_SUBTITLE, mediaId),
    removeSubtitle: (mediaId) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_REMOVE_SUBTITLE, mediaId),
    getPlaybackInfo: (videoId) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_GET_PLAYBACK_INFO, videoId),
    updateProgress: (videoId, positionSeconds, durationSeconds) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_UPDATE_PROGRESS, {
        videoId,
        positionSeconds,
        durationSeconds
      }),
    removeReference: (mediaId) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_REMOVE_REFERENCE, mediaId),
    deleteManagedCopy: (mediaId) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_DELETE_MANAGED_COPY, mediaId),
    getStorageStats: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_STORAGE_STATS),
    openLocation: (mediaId) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_OPEN_LOCATION, mediaId),
    verifyAll: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_VERIFY_ALL)
  },
  backup: {
    exportJson: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_EXPORT_JSON),
    importJson: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_IMPORT_JSON),
    create: (includeMedia) => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_CREATE, includeMedia),
    restore: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, input),
    chooseMediaDir: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_CHOOSE_MEDIA_DIR),
    clearApiKey: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_CLEAR_API_KEY)
  },
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO),
    openDataDir: () => ipcRenderer.invoke(IPC_CHANNELS.APP_OPEN_DATA_DIR),
    openLogsDir: () => ipcRenderer.invoke(IPC_CHANNELS.APP_OPEN_LOGS_DIR),
    openMediaDir: () => ipcRenderer.invoke(IPC_CHANNELS.APP_OPEN_MEDIA_DIR),
    openBackupsDir: () => ipcRenderer.invoke(IPC_CHANNELS.APP_OPEN_BACKUPS_DIR)
  },
  downloads: {
    list: (queueId) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_LIST, queueId),
    probeUrl: (url) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_PROBE_URL, url),
    enqueue: (input) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_ENQUEUE, input),
    pause: (downloadId) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_PAUSE, downloadId),
    resume: (downloadId) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_RESUME, downloadId),
    cancel: (downloadId) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_CANCEL, downloadId),
    retry: (downloadId) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_RETRY, downloadId),
    setPriority: (downloadId, priority) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_SET_PRIORITY, { downloadId, priority }),
    moveQueue: (downloadId, queueId) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_MOVE_QUEUE, { downloadId, queueId }),
    removeHistory: (downloadId) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_REMOVE_HISTORY, downloadId),
    clearFinished: () => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_CLEAR_FINISHED),
    openFile: (downloadId) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_OPEN_FILE, downloadId),
    listQueues: () => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_QUEUES_LIST),
    createQueue: (input) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_QUEUES_CREATE, input),
    updateQueue: (input) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_QUEUES_UPDATE, input),
    removeQueue: (id) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_QUEUES_REMOVE, id),
    onProgress: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, data: DownloadProgressEvent) => {
        listener(data);
      };
      ipcRenderer.on(IPC_CHANNELS.DOWNLOADS_PROGRESS_EVENT, wrapped);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.DOWNLOADS_PROGRESS_EVENT, wrapped);
      };
    },
    consumeOpenCenterRequest: () => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_CONSUME_OPEN_CENTER),
    onOpenCenterRequest: (listener) => {
      const wrapped = () => listener();
      ipcRenderer.on(IPC_CHANNELS.DOWNLOADS_OPEN_CENTER_EVENT, wrapped);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.DOWNLOADS_OPEN_CENTER_EVENT, wrapped);
      };
    }
  }
};

contextBridge.exposeInMainWorld('memberVault', api);
