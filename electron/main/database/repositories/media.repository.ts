import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type { MediaAvailability, MediaFile, MediaLibraryItem, StorageMode } from '@shared/types';
import { mapMediaRow, type VideoRepository } from './video.repository';

interface MediaRow {
  id: string;
  video_id: string;
  storage_mode: StorageMode;
  file_path: string;
  original_file_name: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  duration_seconds: number | null;
  subtitle_path: string | null;
  availability: MediaAvailability;
  created_at: string;
  updated_at: string;
}

export interface CreateMediaFileInput {
  videoId: string;
  storageMode: StorageMode;
  filePath: string;
  originalFileName: string;
  fileSizeBytes: number | null;
  mimeType: string | null;
  durationSeconds?: number | null;
  availability?: MediaAvailability;
}

export class MediaRepository {
  constructor(
    private readonly db: Database.Database,
    private readonly videoRepo: VideoRepository
  ) {}

  public listAll(): MediaFile[] {
    const rows = this.db
      .prepare('SELECT * FROM media_files ORDER BY updated_at DESC')
      .all() as MediaRow[];
    return rows.map(mapMediaRow);
  }

  public listLibraryItems(): MediaLibraryItem[] {
    const mediaFiles = this.listAll();
    const videoMap = this.videoRepo.hydrateByIds(mediaFiles.map((m) => m.videoId));
    const items: MediaLibraryItem[] = [];
    for (const mediaFile of mediaFiles) {
      const video = videoMap.get(mediaFile.videoId);
      if (video) {
        items.push({ mediaFile, video });
      }
    }
    return items;
  }

  public getById(id: string): MediaFile | null {
    const row = this.db.prepare('SELECT * FROM media_files WHERE id = ?').get(id) as
      | MediaRow
      | undefined;
    return row ? mapMediaRow(row) : null;
  }

  public getByVideoId(videoId: string): MediaFile | null {
    const row = this.db
      .prepare('SELECT * FROM media_files WHERE video_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(videoId) as MediaRow | undefined;
    return row ? mapMediaRow(row) : null;
  }

  public create(input: CreateMediaFileInput): MediaFile {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO media_files (
          id, video_id, storage_mode, file_path, original_file_name,
          file_size_bytes, mime_type, duration_seconds, subtitle_path,
          availability, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
      )
      .run(
        id,
        input.videoId,
        input.storageMode,
        input.filePath,
        input.originalFileName,
        input.fileSizeBytes,
        input.mimeType,
        input.durationSeconds ?? null,
        input.availability ?? 'available',
        now,
        now
      );

    this.db.prepare('UPDATE videos SET updated_at = ? WHERE id = ?').run(now, input.videoId);
    const created = this.getById(id);
    if (!created) throw new Error('Failed to load created media file.');
    return created;
  }

  public updateAvailability(id: string, availability: MediaAvailability): void {
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE media_files SET availability = ?, updated_at = ? WHERE id = ?')
      .run(availability, now, id);
  }

  public updateLocation(
    id: string,
    filePath: string,
    originalFileName: string,
    fileSizeBytes: number | null,
    mimeType: string | null,
    storageMode: StorageMode
  ): MediaFile | null {
    const now = new Date().toISOString();
    const info = this.db
      .prepare(
        `UPDATE media_files
         SET file_path = ?, original_file_name = ?, file_size_bytes = ?,
             mime_type = ?, storage_mode = ?, availability = 'available', updated_at = ?
         WHERE id = ?`
      )
      .run(filePath, originalFileName, fileSizeBytes, mimeType, storageMode, now, id);
    if (info.changes === 0) return null;
    return this.getById(id);
  }

  public updateSubtitle(id: string, subtitlePath: string | null): MediaFile | null {
    const now = new Date().toISOString();
    const info = this.db
      .prepare('UPDATE media_files SET subtitle_path = ?, updated_at = ? WHERE id = ?')
      .run(subtitlePath, now, id);
    if (info.changes === 0) return null;
    return this.getById(id);
  }

  public updateDuration(videoId: string, durationSeconds: number): void {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
    const rounded = Math.round(durationSeconds);
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE media_files SET duration_seconds = ?, updated_at = ? WHERE video_id = ?'
      )
      .run(rounded, now, videoId);
    this.db
      .prepare(
        'UPDATE videos SET duration_seconds = COALESCE(duration_seconds, ?), updated_at = ? WHERE id = ?'
      )
      .run(rounded, now, videoId);
  }

  public remove(id: string): boolean {
    const info = this.db.prepare('DELETE FROM media_files WHERE id = ?').run(id);
    return info.changes > 0;
  }
}
