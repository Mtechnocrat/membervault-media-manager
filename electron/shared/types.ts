export type SourceType = 'youtube' | 'local';
export type Visibility = 'public' | 'members_only' | 'unknown';
export type CompletionStatus = 'not_started' | 'in_progress' | 'completed';
export type MediaAvailability = 'available' | 'missing' | 'unsupported';
export type DisplayAvailability = 'online_only' | 'available_offline' | 'missing_file' | 'unknown';
export type StorageMode = 'managed_copy' | 'external_reference';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface AppError {
  code: string;
  message: string;
  recoverable: boolean;
}

export type AppResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: AppError;
    };

export interface Tag {
  id: string;
  name: string;
}

export interface MediaFile {
  id: string;
  videoId: string;
  storageMode: StorageMode;
  filePath: string;
  originalFileName: string;
  fileSizeBytes: number | null;
  mimeType: string | null;
  durationSeconds: number | null;
  subtitlePath: string | null;
  availability: MediaAvailability;
  createdAt: string;
  updatedAt: string;
}

export interface PlaybackProgress {
  videoId: string;
  positionSeconds: number;
  durationSeconds: number | null;
  updatedAt: string;
}

export interface VideoRecord {
  id: string;
  sourceType: SourceType;
  youtubeVideoId: string | null;
  canonicalUrl: string | null;
  authorizedMediaUrl: string | null;
  title: string;
  channelName: string | null;
  description: string | null;
  visibility: Visibility;
  completionStatus: CompletionStatus;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
}

export interface VideoWithMeta extends VideoRecord {
  availability: DisplayAvailability;
  tags: Tag[];
  playlistIds: string[];
  mediaFile: MediaFile | null;
  progress: PlaybackProgress | null;
  noteCount: number;
  bookmarkCount: number;
}

export interface VideoFilters {
  search?: string;
  visibility?: Visibility | 'all';
  availability?: DisplayAvailability | 'all';
  completion?: CompletionStatus | 'all';
  playlistId?: string | 'all';
  sortBy?: 'updated_at' | 'created_at' | 'last_opened_at' | 'title';
  sortDir?: 'asc' | 'desc';
}

export interface CreateVideoInput {
  sourceType: SourceType;
  url?: string | null;
  authorizedMediaUrl?: string | null;
  title: string;
  channelName?: string | null;
  description?: string | null;
  visibility?: Visibility;
  completionStatus?: CompletionStatus;
  durationSeconds?: number | null;
  thumbnailUrl?: string | null;
  tags?: string[];
  playlistIds?: string[];
  initialNote?: string;
}

export interface UpdateVideoInput {
  url?: string | null;
  authorizedMediaUrl?: string | null;
  title?: string;
  channelName?: string | null;
  description?: string | null;
  visibility?: Visibility;
  completionStatus?: CompletionStatus;
  durationSeconds?: number | null;
  thumbnailUrl?: string | null;
  tags?: string[];
  playlistIds?: string[];
}

export interface Playlist {
  id: string;
  name: string;
  description: string | null;
  coverPath: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistSummary extends Playlist {
  itemCount: number;
  offlineCount: number;
  completedCount: number;
  inProgressCount: number;
}

export interface PlaylistItem {
  playlistId: string;
  videoId: string;
  sortOrder: number;
  addedAt: string;
  video: VideoWithMeta;
}

export interface PlaylistDetail extends PlaylistSummary {
  items: PlaylistItem[];
}

export interface CreatePlaylistInput {
  name: string;
  description?: string | null;
  coverPath?: string | null;
}

export interface UpdatePlaylistInput {
  name?: string;
  description?: string | null;
  coverPath?: string | null;
}

export interface Note {
  id: string;
  videoId: string;
  body: string;
  timestampSeconds: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteWithVideo extends Note {
  videoTitle: string;
  channelName: string | null;
  availability: DisplayAvailability;
}

export interface Bookmark {
  id: string;
  videoId: string;
  title: string;
  timestampSeconds: number;
  createdAt: string;
}

export interface BookmarkWithVideo extends Bookmark {
  videoTitle: string;
  channelName: string | null;
  availability: DisplayAvailability;
}

export interface DashboardStats {
  totalVideos: number;
  totalPlaylists: number;
  offlineMediaCount: number;
  onlineOnlyCount: number;
  missingFileCount: number;
  inProgressCount: number;
  completedCount: number;
  noteCount: number;
  bookmarkCount: number;
  continueLearning: VideoWithMeta[];
  recentlyAdded: VideoWithMeta[];
  recentlyWatched: VideoWithMeta[];
}

export interface MediaLibraryItem {
  mediaFile: MediaFile;
  video: VideoWithMeta;
}

export interface StorageStats {
  managedMediaDir: string;
  dataDir: string;
  logsDir: string;
  backupsDir: string;
  managedMediaBytes: number;
  managedFileCount: number;
  externalFileCount: number;
  missingFileCount: number;
}

export interface ImportMediaRequest {
  filePath?: string;
  videoId?: string;
  storageMode: StorageMode;
  title?: string;
  channelName?: string;
  description?: string;
  playlistIds?: string[];
  tags?: string[];
}

export interface PickedMediaFile {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  extension: string;
  isSupported: boolean;
}

export interface PlaybackInfo {
  mediaFile: MediaFile;
  playbackUrl: string;
  subtitleUrl: string | null;
  subtitleFileName: string | null;
  progress: PlaybackProgress | null;
}

export type CatalogBrowser = 'chrome' | 'brave' | 'firefox';

export interface AppSettings {
  catalogBrowser: CatalogBrowser;
  theme: ThemeMode;
  defaultImportMode: StorageMode;
  managedMediaDir: string;
  defaultPlaybackSpeed: number;
  completionThresholdPercent: number;
  maxConcurrentDownloads: number;
  youtubeApiKeyConfigured: boolean;
}

export interface UpdateSettingsInput {
  catalogBrowser?: CatalogBrowser;
  theme?: ThemeMode;
  defaultImportMode?: StorageMode;
  defaultPlaybackSpeed?: number;
  completionThresholdPercent?: number;
  maxConcurrentDownloads?: number;
  youtubeApiKey?: string;
}

export interface AppInfo {
  version: string;
  name: string;
  platform: string;
  electronVersion: string;
  dataDir: string;
  logsDir: string;
  backupsDir: string;
  managedMediaDir: string;
}

export interface BackupResult {
  backupPath: string;
  includesMedia: boolean;
  sizeBytes: number;
  createdAt: string;
  mediaFileCount: number;
}

export interface ExportJsonResult {
  exportPath: string;
  videoCount: number;
  playlistCount: number;
  noteCount: number;
  bookmarkCount: number;
}

export interface ImportJsonResult {
  videosImported: number;
  videosSkipped: number;
  playlistsImported: number;
  notesImported: number;
  bookmarksImported: number;
}

export interface RestoreResult {
  restoredFrom: string;
  preRestoreBackupPath: string;
  mediaFilesRestored: number;
}

export interface YouTubeMetadataResult {
  title: string;
  channelName: string;
  description: string;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
}

export interface LibraryExportPayload {
  schemaVersion: 1;
  app: 'MemberVault';
  exportedAt: string;
  videos: Array<{
    id: string;
    sourceType: SourceType;
    youtubeVideoId: string | null;
    canonicalUrl: string | null;
    title: string;
    channelName: string | null;
    description: string | null;
    visibility: Visibility;
    completionStatus: CompletionStatus;
    durationSeconds: number | null;
    thumbnailUrl: string | null;
    createdAt: string;
    updatedAt: string;
    lastOpenedAt: string | null;
    tags: string[];
  }>;
  playlists: Array<{
    id: string;
    name: string;
    description: string | null;
    sortOrder: number;
    createdAt: string;
    updatedAt: string;
    videoIds: string[];
  }>;
  notes: Note[];
  bookmarks: Bookmark[];
  progress: PlaybackProgress[];
}

export interface BackupManifest {
  schemaVersion: 1;
  app: 'MemberVault';
  createdAt: string;
  includesMedia: boolean;
  databaseFile: string;
  mediaDir: string | null;
  mediaFileCount: number;
  totalSizeBytes: number;
}

// Download Manager Types
export type DownloadProviderId = 'authorized_http' | 'youtube';
export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadQueue {
  id: string;
  name: string;
  maxConcurrency: number;
  sortOrder: number;
  activeCount: number;
  queuedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DownloadItem {
  id: string;
  videoId: string;
  queueId: string;
  sourceProvider: DownloadProviderId;
  sourceUrl: string;
  status: DownloadStatus;
  priority: number;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number | null;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  supportsRange: boolean;
  expectedSha256: string | null;
  actualSha256: string | null;
  etag: string | null;
  destinationPath: string | null;
  tempPath: string | null;
  mimeType: string | null;
  fileName: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  // Hydrated video metadata
  videoTitle: string;
  channelName: string | null;
  thumbnailUrl: string | null;
  visibility: Visibility;
}

export interface CreateDownloadInput {
  sourceUrl: string;
  videoId?: string;
  queueId?: string;
  priority?: number;
  expectedSha256?: string | null;
  title?: string;
  channelName?: string | null;
  description?: string | null;
  playlistIds?: string[];
  tags?: string[];
}

export interface ProbeUrlResult {
  provider: DownloadProviderId;
  downloadable: boolean;
  fileName: string | null;
  mimeType: string | null;
  totalBytes: number | null;
  supportsRange: boolean;
  youtubeVideoId?: string | null;
  canonicalUrl?: string | null;
  reason?: string;
}

export interface DownloadProgressEvent {
  downloadId: string;
  status: DownloadStatus;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number | null;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  supportsRange: boolean;
  errorMessage: string | null;
}

export interface PlaylistDownloadSummary {
  playlistId: string;
  queuedCount: number;
  skippedYouTubeOnly: number;
  skippedAlreadyOffline: number;
  skippedDuplicate: number;
  errors: Array<{ videoId: string; title: string; message: string }>;
  queuedItems: DownloadItem[];
}

export interface PlaylistDownloadProgress {
  playlistId: string;
  eligibleCount: number;
  offlineCount: number;
  activeCount: number;
  queuedCount: number;
  completedCount: number;
  failedCount: number;
  overallPercent: number;
}
