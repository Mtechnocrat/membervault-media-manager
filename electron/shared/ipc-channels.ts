export const IPC_CHANNELS = {
  EXTENSION_SETUP: 'extension:setup',
  EXTENSION_STATUS: 'extension:status',
  HANDOFF_STATUS: 'handoff:status',
  HANDOFF_CHANGED: 'handoff:changed',
  HANDOFF_CLEAR: 'handoff:clear',
  CINEMA_SEARCH: 'cinema:search',
  CINEMA_FILES: 'cinema:files',
  CINEMA_OPEN: 'cinema:open',
  // Dashboard
  DASHBOARD_GET: 'dashboard:get',

  // Videos
  VIDEOS_LIST: 'videos:list',
  VIDEOS_GET: 'videos:get',
  VIDEOS_CREATE: 'videos:create',
  VIDEOS_UPDATE: 'videos:update',
  VIDEOS_REMOVE: 'videos:remove',
  VIDEOS_OPEN_ONLINE: 'videos:open-online',
  VIDEOS_REFRESH_METADATA: 'videos:refresh-metadata',
  TAGS_LIST: 'tags:list',

  // Playlists
  PLAYLISTS_LIST: 'playlists:list',
  PLAYLISTS_GET: 'playlists:get',
  PLAYLISTS_CREATE: 'playlists:create',
  PLAYLISTS_UPDATE: 'playlists:update',
  PLAYLISTS_REMOVE: 'playlists:remove',
  PLAYLISTS_REORDER_ALL: 'playlists:reorder-all',
  PLAYLISTS_ADD_VIDEO: 'playlists:add-video',
  PLAYLISTS_REMOVE_VIDEO: 'playlists:remove-video',
  PLAYLISTS_REORDER: 'playlists:reorder',

  // Learning (notes, bookmarks, progress)
  NOTES_LIST: 'notes:list',
  NOTES_LIST_ALL: 'notes:list-all',
  NOTES_CREATE: 'notes:create',
  NOTES_UPDATE: 'notes:update',
  NOTES_REMOVE: 'notes:remove',
  BOOKMARKS_LIST: 'bookmarks:list',
  BOOKMARKS_LIST_ALL: 'bookmarks:list-all',
  BOOKMARKS_CREATE: 'bookmarks:create',
  BOOKMARKS_REMOVE: 'bookmarks:remove',

  // Media
  MEDIA_LIST: 'media:list',
  MEDIA_PICK_FILE: 'media:pick-file',
  MEDIA_IMPORT_FILE: 'media:import-file',
  MEDIA_LOCATE_FILE: 'media:locate-file',
  MEDIA_PICK_SUBTITLE: 'media:pick-subtitle',
  MEDIA_REMOVE_SUBTITLE: 'media:remove-subtitle',
  MEDIA_GET_PLAYBACK_INFO: 'media:get-playback-info',
  MEDIA_UPDATE_PROGRESS: 'media:update-progress',
  MEDIA_REMOVE_REFERENCE: 'media:remove-reference',
  MEDIA_DELETE_MANAGED_COPY: 'media:delete-managed-copy',
  MEDIA_STORAGE_STATS: 'media:storage-stats',
  MEDIA_OPEN_LOCATION: 'media:open-location',
  MEDIA_VERIFY_ALL: 'media:verify-all',

  // Backup & Export
  BACKUP_EXPORT_JSON: 'backup:export-json',
  BACKUP_IMPORT_JSON: 'backup:import-json',
  BACKUP_CREATE: 'backup:create',
  BACKUP_RESTORE: 'backup:restore',

  // Settings & App Info
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_CHOOSE_MEDIA_DIR: 'settings:choose-media-dir',
  SETTINGS_CLEAR_API_KEY: 'settings:clear-api-key',
  APP_GET_INFO: 'app:get-info',
  APP_OPEN_DATA_DIR: 'app:open-data-dir',
  APP_OPEN_LOGS_DIR: 'app:open-logs-dir',
  APP_OPEN_MEDIA_DIR: 'app:open-media-dir',
  APP_OPEN_BACKUPS_DIR: 'app:open-backups-dir',

  // Downloads & Queues
  DOWNLOADS_LIST: 'downloads:list',
  DOWNLOADS_PROBE_URL: 'downloads:probe-url',
  DOWNLOADS_ENQUEUE: 'downloads:enqueue',
  DOWNLOADS_PAUSE: 'downloads:pause',
  DOWNLOADS_RESUME: 'downloads:resume',
  DOWNLOADS_CANCEL: 'downloads:cancel',
  DOWNLOADS_RETRY: 'downloads:retry',
  DOWNLOADS_SET_PRIORITY: 'downloads:set-priority',
  DOWNLOADS_MOVE_QUEUE: 'downloads:move-queue',
  DOWNLOADS_REMOVE_HISTORY: 'downloads:remove-history',
  DOWNLOADS_CLEAR_FINISHED: 'downloads:clear-finished',
  DOWNLOADS_OPEN_FILE: 'downloads:open-file',
  DOWNLOADS_QUEUES_LIST: 'downloads:queues-list',
  DOWNLOADS_QUEUES_CREATE: 'downloads:queues-create',
  DOWNLOADS_QUEUES_UPDATE: 'downloads:queues-update',
  DOWNLOADS_QUEUES_REMOVE: 'downloads:queues-remove',
  DOWNLOADS_PLAYLIST_ENQUEUE: 'downloads:playlist-enqueue',
  DOWNLOADS_PLAYLIST_PROGRESS: 'downloads:playlist-progress',
  DOWNLOADS_PROGRESS_EVENT: 'downloads:progress-event',
  DOWNLOADS_OPEN_CENTER_EVENT: 'downloads:open-center-event',
  DOWNLOADS_CONSUME_OPEN_CENTER: 'downloads:consume-open-center'
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
