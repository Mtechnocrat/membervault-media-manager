export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const INITIAL_MIGRATION: Migration = {
  version: 1,
  name: '001_initial_schema',
  sql: `
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('youtube', 'local')),
  youtube_video_id TEXT,
  canonical_url TEXT,
  title TEXT NOT NULL,
  channel_name TEXT,
  description TEXT,
  visibility TEXT NOT NULL DEFAULT 'unknown'
    CHECK (visibility IN ('public', 'members_only', 'unknown')),
  completion_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (completion_status IN ('not_started', 'in_progress', 'completed')),
  duration_seconds INTEGER,
  thumbnail_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_opened_at TEXT,
  CHECK (
    source_type != 'youtube'
    OR canonical_url IS NOT NULL
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_videos_youtube_id
ON videos(youtube_video_id)
WHERE youtube_video_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_videos_updated_at ON videos(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_last_opened_at ON videos(last_opened_at DESC);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  cover_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_videos (
  playlist_id TEXT NOT NULL,
  video_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  added_at TEXT NOT NULL,
  PRIMARY KEY (playlist_id, video_id),
  FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_playlist_videos_order
ON playlist_videos(playlist_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS media_files (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  storage_mode TEXT NOT NULL CHECK (storage_mode IN ('managed_copy', 'external_reference')),
  file_path TEXT NOT NULL,
  original_file_name TEXT NOT NULL,
  file_size_bytes INTEGER,
  mime_type TEXT,
  duration_seconds INTEGER,
  subtitle_path TEXT,
  availability TEXT NOT NULL DEFAULT 'available'
    CHECK (availability IN ('available', 'missing', 'unsupported')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_media_files_video_id ON media_files(video_id);

CREATE TABLE IF NOT EXISTS playback_progress (
  video_id TEXT PRIMARY KEY,
  position_seconds REAL NOT NULL DEFAULT 0,
  duration_seconds REAL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  body TEXT NOT NULL,
  timestamp_seconds REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notes_video_id ON notes(video_id);

CREATE TABLE IF NOT EXISTS bookmarks (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  timestamp_seconds REAL NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_video_id ON bookmarks(video_id);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS video_tags (
  video_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  PRIMARY KEY (video_id, tag_id),
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`
};
