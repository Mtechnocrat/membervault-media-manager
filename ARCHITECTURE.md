# MemberVault — Project Structure & File-by-File Architecture

This document lists the complete folder structure of **MemberVault** (excluding generated directories `node_modules/`, `out/`, and `release/`) and explains **what each file does**, **what is written inside it**, **what it calls/depends on**, and **what it provides to other files**.

---

## High-Level Data Flow

```mermaid
flowchart LR
  subgraph Renderer["React Renderer (src/)"]
    Pages["Pages & Modals"]
    Ctx["AppContext"]
  end
  subgraph Preload["Preload Bridge (electron/preload/)"]
    Bridge["contextBridge (window.memberVault)"]
  end
  subgraph Main["Electron Main Process (electron/main/)"]
    IPC["IPC Handlers + Zod Validation"]
    Services["Services & Download Manager"]
    Repos["SQLite Repositories"]
    DB["SQLite (better-sqlite3)"]
    FS["Managed Media & Temp Storage"]
    Proto["mv-media:// Protocol"]
  end

  Pages --> Ctx
  Pages --> Bridge
  Bridge -- "Allowlisted IPC" --> IPC
  IPC -- "Events (downloads:progress-event)" --> Bridge
  IPC --> Services
  IPC --> Repos
  Services --> Repos
  Services --> FS
  Repos --> DB
  Proto --> Repos
  Proto --> FS
  Pages -. "HTML5 <video src='mv-media://...'>" .-> Proto
```

---

## Folder Structure

```text
MemberVault/
├── .gitignore
├── .prettierrc
├── ARCHITECTURE.md
├── README.md
├── electron-builder.yml
├── electron.vite.config.ts
├── eslint.config.mjs
├── package.json
├── package-lock.json
├── tsconfig.json
├── tsconfig.node.json
├── tsconfig.web.json
├── vitest.config.ts
├── electron/
│   ├── shared/
│   │   ├── ipc-channels.ts
│   │   ├── schemas.ts
│   │   ├── types.ts
│   │   └── youtube.ts
│   ├── preload/
│   │   ├── api.d.ts
│   │   └── index.ts
│   └── main/
│       ├── index.ts
│       ├── windows/
│       │   └── create-main-window.ts
│       ├── utils/
│       │   ├── paths.ts
│       │   ├── subtitles.ts
│       │   └── validation.ts
│       ├── database/
│       │   ├── connection.ts
│       │   ├── migrations/
│       │   │   ├── 001_initial.ts
│       │   │   └── 002_download_manager.ts
│       │   └── repositories/
│       │       ├── download.repository.ts
│       │       ├── learning.repository.ts
│       │       ├── media.repository.ts
│       │       ├── playlist.repository.ts
│       │       ├── settings.repository.ts
│       │       └── video.repository.ts
│       ├── services/
│       │   ├── backup.service.ts
│       │   ├── logger.service.ts
│       │   ├── media-import.service.ts
│       │   ├── media-protocol.service.ts
│       │   ├── youtube-metadata.service.ts
│       │   └── download/
│       │       ├── download-manager.service.ts
│       │       ├── download-queue.service.ts
│       │       ├── download-storage.service.ts
│       │       └── providers/
│       │           ├── authorized-http.provider.ts
│       │           ├── download-provider.ts
│       │           ├── provider-registry.ts
│       │           └── youtube.provider.ts
│       └── ipc/
│           ├── backup.handlers.ts
│           ├── context.ts
│           ├── download.handlers.ts
│           ├── learning.handlers.ts
│           ├── media.handlers.ts
│           ├── playlist.handlers.ts
│           ├── register-handlers.ts
│           ├── settings.handlers.ts
│           └── video.handlers.ts
├── src/
│   ├── env.d.ts
│   ├── index.html
│   ├── main.tsx
│   ├── app/
│   │   ├── App.tsx
│   │   └── AppContext.tsx
│   ├── styles/
│   │   └── index.css
│   ├── utils/
│   │   └── format.ts
│   ├── components/
│   │   ├── common/
│   │   │   ├── Badges.tsx
│   │   │   ├── ConfirmDialog.tsx
│   │   │   ├── EmptyState.tsx
│   │   │   ├── Modal.tsx
│   │   │   └── Toast.tsx
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx
│   │   │   └── TopBar.tsx
│   │   ├── player/
│   │   │   └── LocalVideoPlayer.tsx
│   │   ├── playlist/
│   │   │   └── PlaylistFormModal.tsx
│   │   ├── video/
│   │   │   ├── ImportMediaModal.tsx
│   │   │   ├── VideoCard.tsx
│   │   │   └── VideoFormModal.tsx
│   │   └── download/
│   │       ├── AddDownloadModal.tsx
│   │       └── DownloadRowCard.tsx
│   └── pages/
│       ├── DashboardPage.tsx
│       ├── DownloadCenterPage.tsx
│       ├── LibraryPage.tsx
│       ├── NotesPage.tsx
│       ├── OfflineMediaPage.tsx
│       ├── PlaylistDetailPage.tsx
│       ├── PlaylistsPage.tsx
│       ├── SettingsPage.tsx
│       └── VideoDetailPage.tsx
└── tests/
    └── unit/
        ├── download-manager.test.ts
        ├── repositories.test.ts
        ├── schemas.test.ts
        ├── subtitles.test.ts
        └── youtube.test.ts
```

---

## 1. Root Configuration & Documentation Files

### `package.json`
- **What it does:** Project manifest defining dependencies, app metadata, and npm scripts.
- **What is written in it:** Dependencies (`better-sqlite3`, `lucide-react`, `react`, `react-dom`, `zod`), devDependencies (`electron`, `electron-vite`, `electron-builder`, `vite`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `eslint`, `prettier`, `vitest`), scripts (`dev`, `build`, `typecheck`, `lint`, `test`, `test:electron`, `rebuild`, `build:win`, `build:linux`, `postinstall`).
- **Calls / Gives to:** Used by `npm`, `electron-vite`, `electron-builder`, `tsc`, `eslint`, and `vitest`. Runs `electron-builder install-app-deps` on `postinstall` to compile `better-sqlite3` for Electron's ABI.

### `package-lock.json`
- **What it does:** Locks exact resolved dependency versions for reproducible installs.
- **What is written in it:** Dependency tree and integrity hashes generated by `npm install`.
- **Calls / Gives to:** Read by `npm`.

### `electron.vite.config.ts`
- **What it does:** Configures separate build pipelines for Electron Main, Preload, and React Renderer.
- **What is written in it:** `defineConfig` with `main`, `preload`, and `renderer` sections, `externalizeDepsPlugin()`, React + Tailwind Vite plugins, and path aliases (`@shared`, `@main`, `@renderer`).
- **Calls / Gives to:** Consumed by `electron-vite dev/build/preview`.

### `electron-builder.yml`
- **What it does:** Packaging configuration for desktop installers.
- **What is written in it:** `appId`, `productName`, `files`, `asarUnpack` (native `.node` / `better-sqlite3`), Windows NSIS config (`deleteAppDataOnUninstall: false` to keep user data safe), Linux AppImage, and macOS DMG targets.
- **Calls / Gives to:** Consumed by `electron-builder` via `npm run build:win` / `build:linux`.

### `tsconfig.json`
- **What it does:** Root TypeScript project-references config.
- **What is written in it:** References to `./tsconfig.node.json` and `./tsconfig.web.json`.
- **Calls / Gives to:** Read by TypeScript tooling and editors.

### `tsconfig.node.json`
- **What it does:** TypeScript compiler config for Node/Electron files and tests.
- **What is written in it:** Strict mode flags (`strict`, `noUnusedLocals`, `noUnusedParameters`), `ES2022`, `@shared/*` and `@main/*` aliases; includes `electron/main`, `electron/preload`, `electron/shared`, `tests`, and config files.
- **Calls / Gives to:** Used by `npm run typecheck:node`.

### `tsconfig.web.json`
- **What it does:** TypeScript compiler config for the React renderer.
- **What is written in it:** Strict mode flags, `DOM` libs, `react-jsx`, `@renderer/*` and `@shared/*` aliases; includes `src/`, `electron/preload/api.d.ts`, and `electron/shared/`.
- **Calls / Gives to:** Used by `npm run typecheck:web`.

### `eslint.config.mjs`
- **What it does:** Flat ESLint configuration across all `.ts` and `.tsx` files.
- **What is written in it:** JS recommended, `typescript-eslint`, React Hooks rules, React Refresh warning, and `@typescript-eslint/no-explicit-any: 'error'`.
- **Calls / Gives to:** Used by `npm run lint`.

### `.prettierrc`
- **What it does:** Code formatting style rules.
- **What is written in it:** Semicolons, single quotes, no trailing commas, `printWidth: 100`, `tabWidth: 2`.
- **Calls / Gives to:** Used by `npm run format` / `format:check`.

### `vitest.config.ts`
- **What it does:** Test runner configuration.
- **What is written in it:** Node test environment, `@shared` / `@main` / `@renderer` aliases, and test glob `tests/**/*.test.ts`.
- **Calls / Gives to:** Used by `npm run test` and `npm run test:electron`.

### `.gitignore`
- **What it does:** Excludes build artifacts, dependencies, logs, local DB files, and `.env` from Git.
- **What is written in it:** Ignore patterns for `node_modules/`, `out/`, `dist/`, `release/`, `*.sqlite*`, `.env*`.
- **Calls / Gives to:** Used by Git.

### `README.md`
- **What it does:** User-facing project overview and quickstart guide.
- **What is written in it:** Feature summary, product boundary note, dev/test/build commands, and disclaimer.
- **Calls / Gives to:** Documentation only.

### `ARCHITECTURE.md`
- **What it does:** This file — complete folder tree, file descriptions, and cross-file dependency map.
- **What is written in it:** Mermaid data-flow diagram, directory tree, and per-file documentation.
- **Calls / Gives to:** Documentation only.

---

## 2. Shared Layer (`electron/shared/`)

Pure TypeScript modules with no Electron/Node/DOM runtime coupling, shared across Main, Preload, Renderer, and Tests.

### `electron/shared/types.ts`
- **What it does:** Single source of truth for all domain types and IPC payloads.
- **What is written in it:** Types/interfaces for `AppResult<T>`, `VideoRecord`, `VideoWithMeta`, `VideoFilters`, `CreateVideoInput`, `UpdateVideoInput`, `Playlist`, `PlaylistSummary`, `PlaylistDetail`, `PlaylistItem`, `MediaFile`, `PlaybackProgress`, `PlaybackInfo`, `Note`, `Bookmark`, `Tag`, `DashboardStats`, `StorageStats`, `AppSettings`, `AppInfo`, `BackupManifest`, `LibraryExportPayload`, `DownloadQueue`, `DownloadItem`, `CreateDownloadInput`, `ProbeUrlResult`, `DownloadProgressEvent`, `PlaylistDownloadSummary`, and `PlaylistDownloadProgress`.
- **Calls / Gives to:** Imports nothing. Imported by virtually every file in `electron/` and `src/`.

### `electron/shared/ipc-channels.ts`
- **What it does:** Allowlisted IPC channel name constants.
- **What is written in it:** `IPC_CHANNELS` const object covering Dashboard, Videos, Tags, Playlists, Notes, Bookmarks, Media, Backup/Export, Settings, App Info, and Downloads/Queues/Progress events, plus `IpcChannel` union type.
- **Calls / Gives to:** Imports nothing. Shared by `electron/preload/index.ts` and every handler in `electron/main/ipc/`.

### `electron/shared/youtube.ts`
- **What it does:** Validates/normalizes HTTPS YouTube URLs and sanitizes filenames safely.
- **What is written in it:** `parseYouTubeUrl()`, `isSafeYouTubeUrl()`, `sanitizeFilename()`. Accepts only HTTPS URLs on allowlisted YouTube hosts without embedded credentials, strips tracking parameters, extracts 11-char video IDs or playlist IDs, and removes control characters/illegal path characters from filenames.
- **Calls / Gives to:** Imports nothing. Called by `schemas.ts`, `video.repository.ts`, `video.handlers.ts`, `create-main-window.ts`, `media-import.service.ts`, `download-storage.service.ts`, `youtube.provider.ts`, `authorized-http.provider.ts`, and `VideoFormModal.tsx`.

### `electron/shared/schemas.ts`
- **What it does:** Zod validation schemas for all IPC payloads and imported backup/JSON files.
- **What is written in it:** `nonEmptyIdSchema`, `safeYouTubeUrlSchema`, `optionalAuthorizedMediaUrlSchema`, `videoFiltersSchema`, `createVideoSchema`, `updateVideoSchema`, `createPlaylistSchema`, `updatePlaylistSchema`, `playlistVideoSchema`, `reorderPlaylistVideosSchema`, `createNoteSchema`, `updateNoteSchema`, `createBookmarkSchema`, `importMediaSchema`, `updateProgressSchema`, `updateSettingsSchema`, `libraryExportPayloadSchema`, `backupManifestSchema`, `sha256Schema`, `createDownloadSchema`, `setDownloadPrioritySchema`, `moveDownloadQueueSchema`, `createDownloadQueueSchema`, `updateDownloadQueueSchema`, `playlistDownloadEnqueueSchema`, and `downloadUrlSchema`.
- **Calls / Gives to:** Calls `zod` and `parseYouTubeUrl` from `youtube.ts`. Consumed by all IPC handlers in `electron/main/ipc/` and `backup.service.ts`.

---

## 3. Preload Bridge (`electron/preload/`)

### `electron/preload/index.ts`
- **What it does:** Secure IPC bridge exposing only typed, allowlisted methods to the React UI.
- **What is written in it:** Defines `MemberVaultApi` interface and calls `contextBridge.exposeInMainWorld('memberVault', api)` with namespaces `dashboard`, `videos`, `playlists`, `learning`, `media`, `backup`, `settings`, `app`, and `downloads` (including `onProgress` returning an unsubscribe function). Never exposes raw `ipcRenderer`, `require`, or Node APIs.
- **Calls / Gives to:** Calls `electron` (`contextBridge`, `ipcRenderer`), `IPC_CHANNELS`, and types from `@shared/types`. Exposed as `window.memberVault` to `src/`.

### `electron/preload/api.d.ts`
- **What it does:** Augments the global `Window` type so React gets full autocomplete and type safety.
- **What is written in it:** `declare global { interface Window { memberVault: MemberVaultApi; } }`.
- **Calls / Gives to:** Imports `MemberVaultApi` type from `./index`. Included by `tsconfig.web.json`.

---

## 4. Electron Main Entry & Window (`electron/main/`)

### `electron/main/index.ts`
- **What it does:** Main-process bootstrap and application lifecycle controller.
- **What is written in it:** Calls `registerMediaProtocolScheme()` before app ready; initializes `AppPaths`, `Logger`, `DatabaseManager`, and `AppContext`; attaches `mv-media://` protocol handler; registers all IPC handlers; applies strict Content Security Policy headers; runs startup media verification and interrupted-download recovery; opens main window; handles `activate`, `window-all-closed`, and `before-quit` (shutting down downloads and closing SQLite cleanly).
- **Calls / Gives to:** Calls `paths.ts`, `logger.service.ts`, `connection.ts`, `context.ts`, `media-protocol.service.ts`, `register-handlers.ts`, and `create-main-window.ts`.

### `electron/main/windows/create-main-window.ts`
- **What it does:** Creates the main Electron `BrowserWindow` with hardened security defaults.
- **What is written in it:** `createMainWindow()` sets `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, blocks popups (opening only allowlisted YouTube URLs via `shell.openExternal`), prevents unexpected navigation via `will-navigate`, and loads either dev URL or bundled `out/renderer/index.html`.
- **Calls / Gives to:** Calls `electron` (`BrowserWindow`, `shell`) and `isSafeYouTubeUrl` from `youtube.ts`. Called by `electron/main/index.ts`.

---

## 5. Main Utilities (`electron/main/utils/`)

### `electron/main/utils/paths.ts`
- **What it does:** Manages application data directories, supported media extensions, MIME types, and safe path containment checks.
- **What is written in it:** `SUPPORTED_VIDEO_EXTENSIONS`, `BROWSER_LIKELY_PLAYABLE_EXTENSIONS`, `SUPPORTED_SUBTITLE_EXTENSIONS`, `initAppPaths()` (creates `database`, `media`, `thumbnails`, `subtitles`, `backups`, `logs`), `getMimeTypeForFile()`, `isSupportedVideoExtension()`, `isPathInsideDir()` (prevents path traversal), and `getDirectorySize()`.
- **Calls / Gives to:** Uses Node `fs` and `path`. Used by `index.ts`, `media-import.service.ts`, `media-protocol.service.ts`, `backup.service.ts`, `download-storage.service.ts`, `authorized-http.provider.ts`, and `download.handlers.ts`.

### `electron/main/utils/subtitles.ts`
- **What it does:** Converts `.srt` subtitle files into WebVTT format for HTML5 `<video><track>`.
- **What is written in it:** `srtToVtt()` (normalizes line endings and comma→dot timestamps) and `readSubtitleAsVtt()`.
- **Calls / Gives to:** Uses Node `fs` and `path`. Called by `media-protocol.service.ts` and tested in `subtitles.test.ts`.

### `electron/main/utils/validation.ts`
- **What it does:** Standardized `AppResult<T>` response and Zod validation helpers for IPC handlers.
- **What is written in it:** `ok()`, `fail()`, `validateInput()`, and `handleUnexpectedError()` (maps `DUPLICATE_YOUTUBE_VIDEO` to friendly error and logs technical errors without exposing stack traces).
- **Calls / Gives to:** Uses `zod`, `AppResult`, and `Logger`. Called by every handler file in `electron/main/ipc/`.

---

## 6. Database & Migrations (`electron/main/database/`)

### `electron/main/database/connection.ts`
- **What it does:** Opens, configures, migrates, backs up, and closes the SQLite database.
- **What is written in it:** `DatabaseManager` class with `open()`, `getDb()`, `getPath()`, `close()`, `backupTo()`, and transactional `runMigrations()` tracking versions in `schema_migrations`. Enables `foreign_keys = ON` and `journal_mode = WAL` (for file databases).
- **Calls / Gives to:** Uses `better-sqlite3`, `INITIAL_MIGRATION`, and `DOWNLOAD_MANAGER_MIGRATION`. Provided to `AppContext`, `backup.service.ts`, and repository tests.

### `electron/main/database/migrations/001_initial.ts`
- **What it does:** Initial SQLite schema migration (version 1).
- **What is written in it:** `INITIAL_MIGRATION` creating `videos`, `playlists`, `playlist_videos`, `media_files`, `playback_progress`, `notes`, `bookmarks`, `tags`, `video_tags`, and `app_settings` tables plus unique YouTube ID index and ordering indexes.
- **Calls / Gives to:** Imported by `connection.ts`.

### `electron/main/database/migrations/002_download_manager.ts`
- **What it does:** Download Management System schema migration (version 2).
- **What is written in it:** `DOWNLOAD_MANAGER_MIGRATION` adding `authorized_media_url` column to `videos`, creating `download_queues` (seeded with `'default'`), and creating `downloads` table with status/priority/queue/URL indexes and foreign keys.
- **Calls / Gives to:** Imported by `connection.ts`.

---

## 7. Repositories (`electron/main/database/repositories/`)

Encapsulate all SQLite queries so IPC handlers and services never execute raw SQL directly.

### `electron/main/database/repositories/video.repository.ts`
- **What it does:** CRUD, search, filtering, hydration, and dashboard statistics for video records.
- **What is written in it:** `deriveAvailability()`, `mapMediaRow()`, `mapProgressRow()`, and `VideoRepository` (`list`, `getById`, `hydrateByIds`, `findByYouTubeId`, `create`, `update`, `remove`, `markOpened`, `listTags`, `getDashboardStats`, `syncTags`, `syncPlaylists`). Enforces unique YouTube video IDs and stores `authorized_media_url`.
- **Calls / Gives to:** Uses `better-sqlite3`, `crypto`, `parseYouTubeUrl`, and `@shared/types`. Used by `AppContext`, `PlaylistRepository`, `MediaRepository`, `LearningRepository`, `MediaImportService`, `BackupService`, `DownloadManagerService`, and `video.handlers.ts`.

### `electron/main/database/repositories/playlist.repository.ts`
- **What it does:** CRUD and ordering for custom many-to-many playlists.
- **What is written in it:** `PlaylistRepository` (`list`, `getById`, `create`, `update`, `remove`, `reorderPlaylists`, `addVideo`, `removeVideo`, `reorderVideos`). Hydrates summaries with offline, completed, and in-progress counts.
- **Calls / Gives to:** Uses `better-sqlite3` and `VideoRepository`. Used by `AppContext`, `BackupService`, `DownloadManagerService`, and `playlist.handlers.ts`.

### `electron/main/database/repositories/media.repository.ts`
- **What it does:** Manages local media file metadata linked to videos.
- **What is written in it:** `MediaRepository` (`listAll`, `listLibraryItems`, `getById`, `getByVideoId`, `create`, `updateAvailability`, `updateLocation`, `updateSubtitle`, `updateDuration`, `remove`).
- **Calls / Gives to:** Uses `better-sqlite3`, `mapMediaRow`, and `VideoRepository`. Used by `media-protocol.service.ts`, `MediaImportService`, `DownloadManagerService`, and `media.handlers.ts`.

### `electron/main/database/repositories/learning.repository.ts`
- **What it does:** Manages notes, timestamped bookmarks, and local playback progress.
- **What is written in it:** `LearningRepository` (`listNotes`, `listAllNotes`, `createNote`, `updateNote`, `removeNote`, `listBookmarks`, `listAllBookmarks`, `createBookmark`, `removeBookmark`, `getProgress`, `upsertProgress`). Auto-updates video completion status based on watched percentage threshold.
- **Calls / Gives to:** Uses `better-sqlite3`, `mapProgressRow`, and `VideoRepository`. Used by `learning.handlers.ts` and `media.handlers.ts`.

### `electron/main/database/repositories/settings.repository.ts`
- **What it does:** Key/value persistence for user settings in `app_settings`.
- **What is written in it:** `SETTING_KEYS` constants and `SettingsRepository` (`getRaw`, `setRaw`, `removeRaw`, `getSettings`). Stores theme, default import mode, managed media dir, playback speed, completion threshold, max concurrent downloads, and encrypted YouTube API key metadata.
- **Calls / Gives to:** Uses `better-sqlite3` and `@shared/types`. Used by `AppContext`, `settings.handlers.ts`, `video.handlers.ts`, and `media.handlers.ts`.

### `electron/main/database/repositories/download.repository.ts`
- **What it does:** Persistent SQLite storage for download queues and download history.
- **What is written in it:** `DownloadRepository` (`listQueues`, `getQueueById`, `createQueue`, `updateQueue`, `removeQueue`, `list`, `listByVideoIds`, `getById`, `findDuplicateActiveOrCompleted`, `listNextQueued`, `listByStatus`, `create`, `updateProgress`, `setPriority`, `moveToQueue`, `incrementRetry`, `remove`, `clearFinished`, `recoverInterrupted`).
- **Calls / Gives to:** Uses `better-sqlite3` and `@shared/types`. Used by `DownloadQueueService`, `DownloadManagerService`, `AppContext`, and `download.handlers.ts`.

---

## 8. Core Main-Process Services (`electron/main/services/`)

### `electron/main/services/logger.service.ts`
- **What it does:** Writes structured timestamped logs to `membervault.log` without crashing on I/O issues.
- **What is written in it:** `Logger` class (`getLogPath`, `info`, `warn`, `error`).
- **Calls / Gives to:** Uses Node `fs` and `path`. Passed into `AppContext`, services, and IPC error helpers.

### `electron/main/services/media-protocol.service.ts`
- **What it does:** Serves local video and subtitle files securely over the custom `mv-media://` protocol.
- **What is written in it:** `MEDIA_PROTOCOL_SCHEME`, `registerMediaProtocolScheme()`, `attachMediaProtocolHandler()` (resolves `mediaId` in SQLite, supports HTTP `Range` 206 byte-range seeking for video playback, converts `.srt` subtitles to WebVTT), `buildMediaPlaybackUrl()`, and `buildSubtitleUrl()`.
- **Calls / Gives to:** Uses `electron.protocol`, `MediaRepository`, `getMimeTypeForFile`, `readSubtitleAsVtt`, and `Logger`. Registered in `index.ts`; URLs generated in `media.handlers.ts` and played by `LocalVideoPlayer.tsx`.

### `electron/main/services/media-import.service.ts`
- **What it does:** Imports local authorized video files (copy or external reference), verifies missing files, attaches subtitles, and calculates storage usage.
- **What is written in it:** `MediaImportService` (`inspectFile`, `importMedia`, `relocateMedia`, `attachSubtitle`, `removeSubtitle`, `deleteManagedCopy`, `verifyAllMediaFiles`, `getStorageStats`). Checks disk space before copying and writes via `.part` temp verification; refuses to delete externally referenced files.
- **Calls / Gives to:** Uses `MediaRepository`, `VideoRepository`, `paths.ts`, `sanitizeFilename`, and `Logger`. Called by `media.handlers.ts`, `index.ts`, and `video.handlers.ts` (dashboard refresh).

### `electron/main/services/backup.service.ts`
- **What it does:** Exports/imports validated JSON metadata and creates/restores SQLite snapshot backups.
- **What is written in it:** `BackupService` (`exportJson`, `importJson`, `createBackup`, `restoreBackup`). Uses Zod schemas (`libraryExportPayloadSchema`, `backupManifestSchema`), optionally copies managed media, and always saves a pre-restore safety backup before replacing the database.
- **Calls / Gives to:** Uses `DatabaseManager`, `VideoRepository`, `PlaylistRepository`, `schemas.ts`, `paths.ts`, and `Logger`. Called by `backup.handlers.ts`.

### `electron/main/services/youtube-metadata.service.ts`
- **What it does:** Optional public metadata lookup using the official YouTube Data API v3.
- **What is written in it:** `parseIsoDuration()` and `fetchPublicYouTubeMetadata(videoId, apiKey)`. Never scrapes pages or uses cookies/authentication.
- **Calls / Gives to:** Calls `https://www.googleapis.com/youtube/v3/videos` via `fetch`. Called by `video.handlers.ts`.

---

## 9. Download Management System (`electron/main/services/download/`)

### `electron/main/services/download/download-storage.service.ts`
- **What it does:** Manages `.downloads-temp` files, disk-space checks, SHA-256 hashing, and atomic finalization into managed media storage.
- **What is written in it:** `DownloadStorageService` (`getTempDir`, `createTempPath`, `createDestinationPath`, `getFileSize`, `tempFileExists`, `checkAvailableSpace`, `computeSha256`, `finalizeAtomic`, `removeTempFile`). Enforces `isPathInsideDir()` before moving/deleting and supports an optional `getAvailableBytes` hook for tests.
- **Calls / Gives to:** Uses Node `fs`, `path`, `crypto`, `sanitizeFilename`, and `isPathInsideDir`. Called by `DownloadManagerService` and `AppContext`.

### `electron/main/services/download/download-queue.service.ts`
- **What it does:** Queue management and concurrency-aware job selection.
- **What is written in it:** `DownloadQueueService` (`listQueues`, `createQueue`, `updateQueue`, `removeQueue`, `pickRunnable`). Honors global and per-queue concurrency limits ordered by priority descending.
- **Calls / Gives to:** Uses `DownloadRepository`. Called by `DownloadManagerService` and `AppContext`.

### `electron/main/services/download/download-manager.service.ts`
- **What it does:** Central orchestrator for authorized downloads, lifecycle transitions, recovery, Offline Media registration, and playlist batch queueing.
- **What is written in it:** `DownloadManagerService` (`setProgressListener`, `recoverOnStartup`, `probeUrl`, `listDownloads`, `enqueue`, `pause`, `resume`, `cancel`, `retry`, `setPriority`, `moveToQueue`, `removeHistory`, `clearFinished`, `enqueuePlaylistAvailableMedia`, `getPlaylistDownloadProgress`, `schedule`, `shutdown`, `shutdownAsync`). Verifies SHA-256, registers completed files in `media_files` without duplicating videos or losing notes/progress, emits live `DownloadProgressEvent` updates, and guards shutdown writes with `isShuttingDown`.
- **Calls / Gives to:** Coordinates `DownloadRepository`, `VideoRepository`, `MediaRepository`, `PlaylistRepository`, `DownloadStorageService`, `DownloadQueueService`, `DownloadProviderRegistry`, and `Logger`. Used by `AppContext`, `download.handlers.ts`, `settings.handlers.ts`, and `index.ts`.

### `electron/main/services/download/providers/download-provider.ts`
- **What it does:** Provider interface contract for download sources.
- **What is written in it:** Interfaces `ProviderProgressSnapshot`, `ProviderDownloadRequest`, `ProviderDownloadResult`, and `DownloadProvider`.
- **Calls / Gives to:** Implemented by `YouTubeProvider` and `AuthorizedHttpProvider`; consumed by `DownloadProviderRegistry`.

### `electron/main/services/download/providers/youtube.provider.ts`
- **What it does:** YouTube-aware provider enforcing the online-only product boundary.
- **What is written in it:** `YouTubeProvider` (`canHandle`, `probe`, `download`). Extracts video IDs and returns `downloadable: false` with a clear official-browser/offline-viewing explanation; throws `YOUTUBE_DOWNLOAD_NOT_ALLOWED` if `download()` is invoked.
- **Calls / Gives to:** Calls `parseYouTubeUrl` from `youtube.ts`. Registered in `DownloadProviderRegistry`.

### `electron/main/services/download/providers/authorized-http.provider.ts`
- **What it does:** Streaming download provider for creator-authorized direct HTTPS media URLs.
- **What is written in it:** `AuthorizedHttpProvider` (`canHandle`, `probe`, `download`) with `fetchWithSafeRedirects()` (`redirect: 'manual'`, max 5 hops, blocking HTTP downgrades, YouTube redirects, `file://`, and credentials). Streams chunks directly to disk, supports HTTP `Range` + `If-Range` pause/resume, `AbortController` cancel, `Content-Length`/MIME validation, and throttled speed/ETA progress events. (`allowLoopbackHttpForTesting` is strictly `false` in production.)
- **Calls / Gives to:** Uses Node `fs`/`path`, `isSafeYouTubeUrl`, `sanitizeFilename`, and `paths.ts`. Registered in `DownloadProviderRegistry`.

### `electron/main/services/download/providers/provider-registry.ts`
- **What it does:** Resolves URLs to the appropriate provider (`YouTubeProvider` checked first so YouTube links never fall through to HTTP).
- **What is written in it:** `DownloadProviderRegistry` (`resolve`, `list`).
- **Calls / Gives to:** Instantiates `YouTubeProvider` and `AuthorizedHttpProvider`. Used by `AppContext` and `DownloadManagerService`.

---

## 10. IPC Handlers (`electron/main/ipc/`)

### `electron/main/ipc/context.ts`
- **What it does:** Dependency-injection container holding live repositories, services, and `BrowserWindow` accessor.
- **What is written in it:** `AppContext` class with `initRepositories()` (also re-invoked cleanly after database restore to avoid stale DB handles). Wires download progress listener to forward `downloads:progress-event` to the renderer.
- **Calls / Gives to:** Instantiates all repositories and services. Passed to every IPC handler module.

### `electron/main/ipc/register-handlers.ts`
- **What it does:** Registers all IPC handler modules during startup.
- **What is written in it:** `registerAllIpcHandlers(ctx)` calling all 7 handler registration functions.
- **Calls / Gives to:** Calls video, playlist, learning, media, backup, settings, and download handler registrars. Called by `electron/main/index.ts`.

### `electron/main/ipc/video.handlers.ts`
- **What it does:** IPC endpoints for Dashboard stats, video CRUD, tags, opening official YouTube URLs, and optional public metadata refresh.
- **What is written in it:** `readStoredApiKey()` (decrypts via `safeStorage`) and `registerVideoHandlers(ctx)`.
- **Calls / Gives to:** Uses `VideoRepository`, `MediaImportService`, `SettingsRepository`, `fetchPublicYouTubeMetadata`, `isSafeYouTubeUrl`, `shell.openExternal`, and `schemas.ts`.

### `electron/main/ipc/playlist.handlers.ts`
- **What it does:** IPC endpoints for playlist CRUD, playlist ordering, adding/removing videos, and reordering items.
- **What is written in it:** `registerPlaylistHandlers(ctx)`.
- **Calls / Gives to:** Uses `PlaylistRepository` and Zod schemas.

### `electron/main/ipc/learning.handlers.ts`
- **What it does:** IPC endpoints for notes and timestamped bookmarks CRUD and global search.
- **What is written in it:** `registerLearningHandlers(ctx)`.
- **Calls / Gives to:** Uses `LearningRepository` and Zod schemas.

### `electron/main/ipc/media.handlers.ts`
- **What it does:** IPC endpoints for native file picker, local media import, missing-file relocation, subtitles, playback info (`mv-media://`), progress updates, storage stats, and safe unlinking/deletion.
- **What is written in it:** `registerMediaHandlers(ctx)`.
- **Calls / Gives to:** Uses `dialog`, `shell`, `MediaImportService`, `MediaRepository`, `LearningRepository`, `VideoRepository`, `SettingsRepository`, and `media-protocol.service.ts`.

### `electron/main/ipc/backup.handlers.ts`
- **What it does:** IPC endpoints for native Save/Open dialogs driving JSON export/import and SQLite backup/restore.
- **What is written in it:** `registerBackupHandlers(ctx)`. Re-initializes `AppContext` repositories after restore.
- **Calls / Gives to:** Uses `dialog` and `BackupService`.

### `electron/main/ipc/settings.handlers.ts`
- **What it does:** IPC endpoints for reading/updating settings, encrypting/clearing the optional YouTube API key, choosing managed media folder, app info, and opening data/logs/media/backups folders.
- **What is written in it:** `registerSettingsHandlers(ctx)`. Triggers `downloadManager.schedule()` when concurrency changes.
- **Calls / Gives to:** Uses `app`, `dialog`, `safeStorage`, `shell`, `SettingsRepository`, and `DownloadManagerService`.

### `electron/main/ipc/download.handlers.ts`
- **What it does:** IPC endpoints for the Download Center and playlist batch downloads.
- **What is written in it:** `registerDownloadHandlers(ctx)` handling list, probe, enqueue, pause, resume, cancel, retry, set priority, move queue, remove history, clear finished, open downloaded file (`shell.showItemInFolder` with containment check), queue CRUD, and playlist batch enqueue/progress.
- **Calls / Gives to:** Uses `DownloadManagerService`, `DownloadRepository`, `SettingsRepository`, `isPathInsideDir`, `shell`, and Zod schemas.

---

## 11. Renderer App Shell & Utilities (`src/`)

### `src/index.html`
- **What it does:** HTML entry page loaded by Electron/Vite.
- **What is written in it:** Root `<div id="root">`, dark default class, and `<script type="module" src="./main.tsx">`.
- **Calls / Gives to:** Loads `src/main.tsx`.

### `src/env.d.ts`
- **What it does:** TypeScript reference for Vite client types.
- **What is written in it:** `/// <reference types="vite/client" />`.
- **Calls / Gives to:** Read by TypeScript.

### `src/main.tsx`
- **What it does:** React DOM bootstrap entry.
- **What is written in it:** Imports `./styles/index.css` and renders `<App />` inside `<StrictMode>`.
- **Calls / Gives to:** Renders `src/app/App.tsx`.

### `src/styles/index.css`
- **What it does:** Global Tailwind v4 styles, light/dark CSS theme variables, button/input/card utility classes, and scrollbar styling.
- **What is written in it:** `:root` (light theme) and `.dark` color tokens, `.mv-card`, `.mv-input`, `.mv-btn-primary`, `.mv-btn-secondary`, `.mv-btn-danger`, focus rings.
- **Calls / Gives to:** Imported in `src/main.tsx` and referenced via CSS variables across all components/pages.

### `src/utils/format.ts`
- **What it does:** Formatting helpers for UI display.
- **What is written in it:** `formatDuration()`, `formatBytes()`, `formatDate()`, `formatRelativeDate()`, `calcProgressPercent()`, `formatSpeed()`, and `formatEta()`.
- **Calls / Gives to:** Used across cards, player, Download Center, Offline Media, Notes, Video Detail, and Settings.

### `src/app/AppContext.tsx`
- **What it does:** Central React context managing navigation, theme, global search, modal states, toast notifications, cached playlists/summary counts, live download badge count, and cross-page refresh tokens.
- **What is written in it:** `AppProvider`, `useApp()`, `RoutePage` type. Subscribes to `window.memberVault.downloads.onProgress` to update summary counts and notify on completion.
- **Calls / Gives to:** Calls `window.memberVault` (`settings`, `playlists`, `dashboard`, `downloads`) and renders `ToastContainer`. Consumed by all pages, layout bars, and modals.

### `src/app/App.tsx`
- **What it does:** Main application layout switching between all 9 pages and mounting global modals.
- **What is written in it:** `AppShell` (`Sidebar`, `TopBar`, page switcher, `VideoFormModal`, `ImportMediaModal`, `PlaylistFormModal`) wrapped in `AppProvider`.
- **Calls / Gives to:** Renders all pages in `src/pages/` and global modals.

---

## 12. UI Components (`src/components/`)

### Common Components (`src/components/common/`)
- **`Badges.tsx`:** Renders `AvailabilityBadge`, `VisibilityBadge`, and `CompletionBadge` with icons and text (never relying on color alone).
- **`Modal.tsx`:** Accessible dialog container with backdrop click and `Escape` close handling.
- **`ConfirmDialog.tsx`:** Destructive/confirmation dialog built on `Modal` with busy state.
- **`EmptyState.tsx`:** Dashed empty-state placeholder card with icon, title, description, and action slot.
- **`Toast.tsx`:** Non-blocking toast notification stack (`success`, `error`, `info`) rendered by `AppContext`.

### Layout Components (`src/components/layout/`)
- **`Sidebar.tsx`:** Left navigation rail linking Dashboard, My Library, Playlists, Offline Media, Download Center (with live pending badge), Notes & Bookmarks, Settings, quick playlist links, and local-first boundary reminder.
- **`TopBar.tsx`:** Global search bar (auto-routes to Library), compact total/offline counter, **Import Media** button, and **Add Video** button.

### Video Components (`src/components/video/`)
- **`VideoCard.tsx`:** Reusable video card supporting both `grid` and `list` layouts with thumbnail/placeholder, duration overlay, progress bar, availability/visibility/completion badges, tags, note/bookmark counts, and play/YouTube/edit/delete actions.
- **`VideoFormModal.tsx`:** Add/Edit modal for YouTube links and item metadata with live `parseYouTubeUrl` validation, visibility/completion dropdowns, optional **Authorized Direct Download URL (HTTPS)** field, tags, playlist selector, and initial note. Calls `window.memberVault.videos.create/update`.
- **`ImportMediaModal.tsx`:** Native file-picker import modal allowing explicit choice between **Copy into MemberVault** and **Reference original location**, attaching to a new or existing video record. Calls `window.memberVault.media.pickFile/importFile`.

### Playlist Component (`src/components/playlist/`)
- **`PlaylistFormModal.tsx`:** Create/Edit playlist modal calling `window.memberVault.playlists.create/update`.

### Player Component (`src/components/player/`)
- **`LocalVideoPlayer.tsx`:** Custom HTML5 `<video>` player streaming from `mv-media://` URLs. Features play/pause, seek, volume/mute, speed selector (`0.5×–2×`), fullscreen, keyboard shortcuts (`Space`/`K`, `J`/`L`/arrows, `M`, `F`), `.srt`/`.vtt` subtitles toggle, Resume/Start-over prompt, codec error guidance, throttled progress saving (plus pause/seek/unmount), and quick **Bookmark** / **Note** timestamp triggers. Calls `window.memberVault.media.updateProgress`.

### Download Components (`src/components/download/`)
- **`AddDownloadModal.tsx`:** Modal to queue a direct HTTPS authorized media download. Calls `downloads.probeUrl` (**Check URL**), blocks/explains YouTube URLs, configures queue, priority, optional SHA-256 checksum, metadata, and playlists, then calls `downloads.enqueue`.
- **`DownloadRowCard.tsx`:** Renders one download item with thumbnail, title, status/provider/resumable/priority badges, progress bar, downloaded/total size, live speed & ETA, error alert, and real controls (**Pause/Hold**, **Resume**, **Cancel**, **Retry**, **Priority**, **Move Queue**, **Play Offline**, **Open Folder**, **Remove History**).

---

## 13. Pages (`src/pages/`)

### `src/pages/DashboardPage.tsx`
- **What it does:** Home overview dashboard.
- **What is written in it:** Stat cards (Total Videos, Playlists, Offline Media, In Progress), online-only vs offline-available breakdown banner, quick action buttons, and *Continue Learning*, *Recently Added*, and *Recently Opened/Watched* grids.
- **Calls / Gives to:** Calls `window.memberVault.dashboard.get()` and `videos.openOnline()`; uses `VideoCard` and `EmptyState`.

### `src/pages/LibraryPage.tsx`
- **What it does:** Full searchable, filterable catalogue of all saved videos and local items.
- **What is written in it:** Combined search + filters (availability, visibility, completion, playlist), sort selector, grid/list toggle, and delete confirmation dialog.
- **Calls / Gives to:** Calls `videos.list()`, `videos.openOnline()`, and `videos.remove()`; uses `VideoCard`, `ConfirmDialog`, `EmptyState`.

### `src/pages/PlaylistsPage.tsx`
- **What it does:** Overview grid of all learning playlists with completion bars and offline counts.
- **What is written in it:** Playlist cards with edit/delete actions and creation CTA.
- **Calls / Gives to:** Uses `playlists` from `AppContext` and calls `playlists.remove()`.

### `src/pages/PlaylistDetailPage.tsx`
- **What it does:** Ordered playlist view with drag-and-drop/arrow reordering, item management, and batch authorized downloads.
- **What is written in it:** Playlist progress bar, **Add Existing** picker modal, **New Link**, **Import Media**, **Download Available Media** button + live playlist-level download progress banner, and reorderable item rows.
- **Calls / Gives to:** Calls `playlists.get/addVideo/removeVideo/reorder`, `videos.list/openOnline`, and `downloads.enqueuePlaylist/getPlaylistProgress`.

### `src/pages/OfflineMediaPage.tsx`
- **What it does:** Manages local media files (managed copies and external references).
- **What is written in it:** Storage usage summary cards, **Verify Files**, **Import Local Video**, per-file **Locate File**, **Play**, **Show in folder**, **Unlink** (safe reference removal), and **Delete Managed Copy** (explicit confirmation naming file and size).
- **Calls / Gives to:** Calls `media.list/getStorageStats/verifyAll/locateFile/openLocation/removeReference/deleteManagedCopy`.

### `src/pages/DownloadCenterPage.tsx`
- **What it does:** Full Download Management UI.
- **What is written in it:** Queue tabs, **New Queue** modal, **Clear History**, **Add Authorized Download**, and 4 live sections (**Active**, **Queued & Paused**, **Completed**, **Failed & Cancelled**). Subscribes to real-time `downloads.onProgress` events.
- **Calls / Gives to:** Calls all `window.memberVault.downloads.*` methods; renders `DownloadRowCard` and `AddDownloadModal`.

### `src/pages/NotesPage.tsx`
- **What it does:** Unified searchable view of all notes and timestamped bookmarks across the library.
- **What is written in it:** Tab switcher (Notes / Bookmarks), search box, timestamp jump links (navigating straight into `VideoDetailPage` at the saved second), and delete controls.
- **Calls / Gives to:** Calls `learning.listAllNotes/listAllBookmarks/removeNote/removeBookmark`.

### `src/pages/VideoDetailPage.tsx`
- **What it does:** Item workspace combining player/online card, metadata, playlists, tags, subtitles, notes, and bookmarks.
- **What is written in it:** Renders `LocalVideoPlayer` for local media, missing-file recovery card, or **Online only** card (with **Open on YouTube**, optional **Download Authorized Media** when `authorizedMediaUrl` is set, and **Attach Authorized Local File**). Also hosts optional **Refresh Public Info**, completion selector, subtitle attach/remove, bookmark form/list (click to seek), and note form/list.
- **Calls / Gives to:** Calls `videos.get/update/remove/openOnline/refreshMetadata`, `learning.*`, `media.getPlaybackInfo/locateFile/pickSubtitle/removeSubtitle`, and `downloads.listQueues`.

### `src/pages/SettingsPage.tsx`
- **What it does:** Application configuration, backups, API key management, and diagnostics.
- **What is written in it:** Theme toggle (Dark/Light/System), default import mode, default playback speed, auto-complete threshold slider, **Max Concurrent Downloads** slider, managed media folder picker & disk usage, SQLite Backup/Restore (with optional media copy + safety confirmation), JSON Export/Import, optional encrypted YouTube Data API v3 key input, and app version / folder buttons.
- **Calls / Gives to:** Calls `settings.*`, `backup.*`, `media.getStorageStats`, and `app.*`.

---

## 14. Automated Tests (`tests/unit/`)

Run inside Electron's Node ABI using `npm run test:electron`.

### `tests/unit/youtube.test.ts`
- **What it does:** Tests YouTube URL parsing/validation and filename sanitization.
- **What is written in it:** Verifies watch/short/playlist/shorts/live links, tracking param stripping, rejection of `http:`, `javascript:`, `file:`, credentials, and non-YouTube hosts, plus `sanitizeFilename()`.
- **Calls / Gives to:** Tests `electron/shared/youtube.ts`.

### `tests/unit/schemas.test.ts`
- **What it does:** Tests Zod IPC input and JSON import validation schemas.
- **What is written in it:** Verifies valid/invalid video inputs, path-traversal ID rejection, speed/threshold bounds, and unsupported export schema versions.
- **Calls / Gives to:** Tests `electron/shared/schemas.ts`.

### `tests/unit/subtitles.test.ts`
- **What it does:** Tests `.srt` to WebVTT subtitle conversion.
- **What is written in it:** Verifies `WEBVTT` header and comma→dot timestamp conversion.
- **Calls / Gives to:** Tests `electron/main/utils/subtitles.ts`.

### `tests/unit/repositories.test.ts`
- **What it does:** Tests SQLite migrations and repository CRUD against an in-memory database.
- **What is written in it:** Covers duplicate YouTube ID protection, case-insensitive search (title/tags/notes), many-to-many playlist reordering, offline media availability transitions, progress auto-completion, notes/bookmarks, and dashboard counts.
- **Calls / Gives to:** Tests `DatabaseManager`, `VideoRepository`, `PlaylistRepository`, `MediaRepository`, and `LearningRepository`.

### `tests/unit/download-manager.test.ts`
- **What it does:** Unit and end-to-end integration tests for the complete Download Management System using a local loopback HTTP test server.
- **What is written in it:** 14 tests covering YouTube online-only rejection, production HTTPS-only guard, SHA-256 schema validation, streaming download + SHA-256 verification + `media_files` registration + preserved notes/progress + duplicate detection, hash mismatch cleanup, HTTP `Range` pause/resume, startup recovery, playlist batch queueing, multi-queue priority ordering, **full E2E workflow** (progress events → file saved → Offline Media listing → byte-range playback read), HTTP 404 failure, mid-stream cancellation + `.part` cleanup, unsafe redirect blocking (`302` to YouTube / `file://`), and insufficient disk space handling.
- **Calls / Gives to:** Tests `DownloadManagerService`, `DownloadQueueService`, `DownloadStorageService`, `DownloadProviderRegistry`, `AuthorizedHttpProvider`, `YouTubeProvider`, and `DownloadRepository`.
