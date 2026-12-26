import type { Migration } from './001_initial';

export const DOWNLOAD_MANAGER_MIGRATION: Migration = {
  version: 2,
  name: '002_download_manager',
  sql: `
ALTER TABLE videos ADD COLUMN authorized_media_url TEXT;

CREATE TABLE IF NOT EXISTS download_queues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  max_concurrency INTEGER NOT NULL DEFAULT 2 CHECK (max_concurrency >= 1 AND max_concurrency <= 8),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO download_queues (id, name, max_concurrency, sort_order, created_at, updated_at)
VALUES ('default', 'Default', 2, 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS downloads (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  queue_id TEXT NOT NULL DEFAULT 'default',
  source_provider TEXT NOT NULL CHECK (source_provider IN ('authorized_http', 'youtube')),
  source_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'downloading', 'paused', 'completed', 'failed', 'cancelled')),
  priority INTEGER NOT NULL DEFAULT 0,
  progress_percent REAL NOT NULL DEFAULT 0,
  downloaded_bytes INTEGER NOT NULL DEFAULT 0,
  total_bytes INTEGER,
  speed_bytes_per_sec REAL NOT NULL DEFAULT 0,
  eta_seconds REAL,
  supports_range INTEGER NOT NULL DEFAULT 0,
  expected_sha256 TEXT,
  actual_sha256 TEXT,
  etag TEXT,
  destination_path TEXT,
  temp_path TEXT,
  mime_type TEXT,
  file_name TEXT,
  error_code TEXT,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
  FOREIGN KEY (queue_id) REFERENCES download_queues(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_downloads_status_priority
ON downloads(status, priority DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_downloads_video_id ON downloads(video_id);
CREATE INDEX IF NOT EXISTS idx_downloads_queue_id ON downloads(queue_id);
CREATE INDEX IF NOT EXISTS idx_downloads_source_url ON downloads(source_url);
`
};
