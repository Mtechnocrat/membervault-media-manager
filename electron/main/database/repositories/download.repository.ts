import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type {
  DownloadItem,
  DownloadProviderId,
  DownloadQueue,
  DownloadStatus,
  Visibility
} from '@shared/types';

interface QueueRow {
  id: string;
  name: string;
  max_concurrency: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface DownloadJoinRow {
  id: string;
  video_id: string;
  queue_id: string;
  source_provider: DownloadProviderId;
  source_url: string;
  status: DownloadStatus;
  priority: number;
  progress_percent: number;
  downloaded_bytes: number;
  total_bytes: number | null;
  speed_bytes_per_sec: number;
  eta_seconds: number | null;
  supports_range: number;
  expected_sha256: string | null;
  actual_sha256: string | null;
  etag: string | null;
  destination_path: string | null;
  temp_path: string | null;
  mime_type: string | null;
  file_name: string | null;
  error_code: string | null;
  error_message: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  video_title: string;
  channel_name: string | null;
  thumbnail_url: string | null;
  visibility: Visibility;
}

function mapDownloadRow(r: DownloadJoinRow): DownloadItem {
  return {
    id: r.id,
    videoId: r.video_id,
    queueId: r.queue_id,
    sourceProvider: r.source_provider,
    sourceUrl: r.source_url,
    status: r.status,
    priority: r.priority,
    progressPercent: r.progress_percent,
    downloadedBytes: r.downloaded_bytes,
    totalBytes: r.total_bytes,
    speedBytesPerSec: r.speed_bytes_per_sec,
    etaSeconds: r.eta_seconds,
    supportsRange: Boolean(r.supports_range),
    expectedSha256: r.expected_sha256,
    actualSha256: r.actual_sha256,
    etag: r.etag,
    destinationPath: r.destination_path,
    tempPath: r.temp_path,
    mimeType: r.mime_type,
    fileName: r.file_name,
    errorCode: r.error_code,
    errorMessage: r.error_message,
    retryCount: r.retry_count,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at,
    videoTitle: r.video_title,
    channelName: r.channel_name,
    thumbnailUrl: r.thumbnail_url,
    visibility: r.visibility
  };
}

const SELECT_DOWNLOAD_JOIN = `
  SELECT d.*,
         v.title AS video_title,
         v.channel_name AS channel_name,
         v.thumbnail_url AS thumbnail_url,
         v.visibility AS visibility
  FROM downloads d
  JOIN videos v ON v.id = d.video_id
`;

export interface CreateDownloadRecordInput {
  videoId: string;
  queueId: string;
  sourceProvider: DownloadProviderId;
  sourceUrl: string;
  priority: number;
  expectedSha256?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  totalBytes?: number | null;
  tempPath?: string | null;
}

export class DownloadRepository {
  constructor(private readonly db: Database.Database) {}

  // Queues
  public listQueues(): DownloadQueue[] {
    const rows = this.db
      .prepare('SELECT * FROM download_queues ORDER BY sort_order ASC, created_at ASC')
      .all() as QueueRow[];

    const counts = this.db
      .prepare(
        `SELECT queue_id, status, COUNT(*) AS cnt
         FROM downloads
         WHERE status IN ('downloading', 'queued')
         GROUP BY queue_id, status`
      )
      .all() as Array<{ queue_id: string; status: string; cnt: number }>;

    const activeMap = new Map<string, number>();
    const queuedMap = new Map<string, number>();
    for (const c of counts) {
      if (c.status === 'downloading') activeMap.set(c.queue_id, c.cnt);
      else if (c.status === 'queued') queuedMap.set(c.queue_id, c.cnt);
    }

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      maxConcurrency: r.max_concurrency,
      sortOrder: r.sort_order,
      activeCount: activeMap.get(r.id) ?? 0,
      queuedCount: queuedMap.get(r.id) ?? 0,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));
  }

  public getQueueById(id: string): DownloadQueue | null {
    return this.listQueues().find((q) => q.id === id) ?? null;
  }

  public createQueue(name: string, maxConcurrency = 2): DownloadQueue {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const maxOrder = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM download_queues')
      .get() as { max_order: number };
    this.db
      .prepare(
        `INSERT INTO download_queues (id, name, max_concurrency, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, name.trim(), maxConcurrency, maxOrder.max_order + 1, now, now);

    const created = this.getQueueById(id);
    if (!created) throw new Error('Failed to load created queue.');
    return created;
  }

  public updateQueue(
    id: string,
    patch: { name?: string; maxConcurrency?: number }
  ): DownloadQueue | null {
    const existing = this.db
      .prepare('SELECT * FROM download_queues WHERE id = ?')
      .get(id) as QueueRow | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE download_queues
         SET name = ?, max_concurrency = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.name !== undefined ? patch.name.trim() : existing.name,
        patch.maxConcurrency !== undefined ? patch.maxConcurrency : existing.max_concurrency,
        now,
        id
      );

    return this.getQueueById(id);
  }

  public removeQueue(id: string): boolean {
    if (id === 'default') {
      throw new Error('The Default download queue cannot be deleted.');
    }
    const tx = this.db.transaction(() => {
      this.db
        .prepare("UPDATE downloads SET queue_id = 'default' WHERE queue_id = ?")
        .run(id);
      return this.db.prepare('DELETE FROM download_queues WHERE id = ?').run(id);
    });
    return tx().changes > 0;
  }

  // Downloads
  public list(queueId?: string): DownloadItem[] {
    if (queueId && queueId !== 'all') {
      const rows = this.db
        .prepare(
          `${SELECT_DOWNLOAD_JOIN}
           WHERE d.queue_id = ?
           ORDER BY d.priority DESC, d.created_at DESC`
        )
        .all(queueId) as DownloadJoinRow[];
      return rows.map(mapDownloadRow);
    }
    const rows = this.db
      .prepare(`${SELECT_DOWNLOAD_JOIN} ORDER BY d.priority DESC, d.created_at DESC`)
      .all() as DownloadJoinRow[];
    return rows.map(mapDownloadRow);
  }

  public listByVideoIds(videoIds: string[]): DownloadItem[] {
    if (videoIds.length === 0) return [];
    const placeholders = videoIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `${SELECT_DOWNLOAD_JOIN}
         WHERE d.video_id IN (${placeholders})
         ORDER BY d.updated_at DESC`
      )
      .all(...videoIds) as DownloadJoinRow[];
    return rows.map(mapDownloadRow);
  }

  public getById(id: string): DownloadItem | null {
    const row = this.db
      .prepare(`${SELECT_DOWNLOAD_JOIN} WHERE d.id = ?`)
      .get(id) as DownloadJoinRow | undefined;
    return row ? mapDownloadRow(row) : null;
  }

  public findDuplicateActiveOrCompleted(sourceUrl: string, videoId?: string): DownloadItem | null {
    const row = this.db
      .prepare(
        `${SELECT_DOWNLOAD_JOIN}
         WHERE (d.source_url = ? ${videoId ? 'OR d.video_id = ?' : ''})
           AND d.status IN ('queued', 'downloading', 'paused', 'completed')
         ORDER BY d.created_at DESC
         LIMIT 1`
      )
      .get(...(videoId ? [sourceUrl, videoId] : [sourceUrl])) as DownloadJoinRow | undefined;
    return row ? mapDownloadRow(row) : null;
  }

  public listNextQueued(limit: number): DownloadItem[] {
    const rows = this.db
      .prepare(
        `${SELECT_DOWNLOAD_JOIN}
         WHERE d.status = 'queued'
         ORDER BY d.priority DESC, d.created_at ASC
         LIMIT ?`
      )
      .all(limit) as DownloadJoinRow[];
    return rows.map(mapDownloadRow);
  }

  public listByStatus(status: DownloadStatus): DownloadItem[] {
    const rows = this.db
      .prepare(
        `${SELECT_DOWNLOAD_JOIN}
         WHERE d.status = ?
         ORDER BY d.priority DESC, d.created_at ASC`
      )
      .all(status) as DownloadJoinRow[];
    return rows.map(mapDownloadRow);
  }

  public create(input: CreateDownloadRecordInput): DownloadItem {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO downloads (
          id, video_id, queue_id, source_provider, source_url, status, priority,
          progress_percent, downloaded_bytes, total_bytes, speed_bytes_per_sec, eta_seconds,
          supports_range, expected_sha256, temp_path, mime_type, file_name,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'queued', ?, 0, 0, ?, 0, NULL, 0, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.videoId,
        input.queueId,
        input.sourceProvider,
        input.sourceUrl,
        input.priority,
        input.totalBytes ?? null,
        input.expectedSha256 ?? null,
        input.tempPath ?? null,
        input.mimeType ?? null,
        input.fileName ?? null,
        now,
        now
      );

    const created = this.getById(id);
    if (!created) throw new Error('Failed to load created download record.');
    return created;
  }

  public updateProgress(
    id: string,
    patch: {
      status?: DownloadStatus;
      progressPercent?: number;
      downloadedBytes?: number;
      totalBytes?: number | null;
      speedBytesPerSec?: number;
      etaSeconds?: number | null;
      supportsRange?: boolean;
      etag?: string | null;
      tempPath?: string | null;
      destinationPath?: string | null;
      mimeType?: string | null;
      fileName?: string | null;
      actualSha256?: string | null;
      errorCode?: string | null;
      errorMessage?: string | null;
      completedAt?: string | null;
    }
  ): DownloadItem | null {
    const existing = this.db.prepare('SELECT * FROM downloads WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE downloads SET
          status = ?,
          progress_percent = ?,
          downloaded_bytes = ?,
          total_bytes = ?,
          speed_bytes_per_sec = ?,
          eta_seconds = ?,
          supports_range = ?,
          etag = ?,
          temp_path = ?,
          destination_path = ?,
          mime_type = ?,
          file_name = ?,
          actual_sha256 = ?,
          error_code = ?,
          error_message = ?,
          completed_at = ?,
          updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.status ?? existing['status'],
        patch.progressPercent ?? existing['progress_percent'],
        patch.downloadedBytes ?? existing['downloaded_bytes'],
        patch.totalBytes !== undefined ? patch.totalBytes : existing['total_bytes'],
        patch.speedBytesPerSec ?? existing['speed_bytes_per_sec'],
        patch.etaSeconds !== undefined ? patch.etaSeconds : existing['eta_seconds'],
        patch.supportsRange !== undefined
          ? patch.supportsRange
            ? 1
            : 0
          : existing['supports_range'],
        patch.etag !== undefined ? patch.etag : existing['etag'],
        patch.tempPath !== undefined ? patch.tempPath : existing['temp_path'],
        patch.destinationPath !== undefined ? patch.destinationPath : existing['destination_path'],
        patch.mimeType !== undefined ? patch.mimeType : existing['mime_type'],
        patch.fileName !== undefined ? patch.fileName : existing['file_name'],
        patch.actualSha256 !== undefined ? patch.actualSha256 : existing['actual_sha256'],
        patch.errorCode !== undefined ? patch.errorCode : existing['error_code'],
        patch.errorMessage !== undefined ? patch.errorMessage : existing['error_message'],
        patch.completedAt !== undefined ? patch.completedAt : existing['completed_at'],
        now,
        id
      );

    return this.getById(id);
  }

  public setPriority(id: string, priority: number): DownloadItem | null {
    const now = new Date().toISOString();
    const info = this.db
      .prepare('UPDATE downloads SET priority = ?, updated_at = ? WHERE id = ?')
      .run(priority, now, id);
    return info.changes > 0 ? this.getById(id) : null;
  }

  public moveToQueue(id: string, queueId: string): DownloadItem | null {
    const queue = this.db.prepare('SELECT id FROM download_queues WHERE id = ?').get(queueId);
    if (!queue) return null;
    const now = new Date().toISOString();
    const info = this.db
      .prepare('UPDATE downloads SET queue_id = ?, updated_at = ? WHERE id = ?')
      .run(queueId, now, id);
    return info.changes > 0 ? this.getById(id) : null;
  }

  public incrementRetry(id: string): DownloadItem | null {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE downloads SET
          status = 'queued',
          retry_count = retry_count + 1,
          speed_bytes_per_sec = 0,
          eta_seconds = NULL,
          error_code = NULL,
          error_message = NULL,
          updated_at = ?
         WHERE id = ?`
      )
      .run(now, id);
    return this.getById(id);
  }

  public remove(id: string): boolean {
    const info = this.db.prepare('DELETE FROM downloads WHERE id = ?').run(id);
    return info.changes > 0;
  }

  public clearFinished(): number {
    const info = this.db
      .prepare("DELETE FROM downloads WHERE status IN ('completed', 'cancelled', 'failed')")
      .run();
    return info.changes;
  }

  /**
   * Called on app startup: transitions interrupted 'downloading' rows back
   * to 'paused' (if a partial temp file exists) or 'queued' so they recover safely.
   */
  public recoverInterrupted(hasTempFile: (tempPath: string | null) => boolean): number {
    const active = this.listByStatus('downloading');
    const now = new Date().toISOString();
    for (const item of active) {
      const nextStatus: DownloadStatus = hasTempFile(item.tempPath) ? 'paused' : 'queued';
      this.db
        .prepare(
          `UPDATE downloads
           SET status = ?, speed_bytes_per_sec = 0, eta_seconds = NULL, updated_at = ?
           WHERE id = ?`
        )
        .run(nextStatus, now, item.id);
    }
    return active.length;
  }
}
