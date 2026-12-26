import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type {
  Bookmark,
  BookmarkWithVideo,
  Note,
  NoteWithVideo,
  PlaybackProgress
} from '@shared/types';
import { mapProgressRow, type VideoRepository } from './video.repository';

interface NoteRow {
  id: string;
  video_id: string;
  body: string;
  timestamp_seconds: number | null;
  created_at: string;
  updated_at: string;
}

interface BookmarkRow {
  id: string;
  video_id: string;
  title: string;
  timestamp_seconds: number;
  created_at: string;
}

interface ProgressRow {
  video_id: string;
  position_seconds: number;
  duration_seconds: number | null;
  updated_at: string;
}

function mapNoteRow(r: NoteRow): Note {
  return {
    id: r.id,
    videoId: r.video_id,
    body: r.body,
    timestampSeconds: r.timestamp_seconds,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapBookmarkRow(r: BookmarkRow): Bookmark {
  return {
    id: r.id,
    videoId: r.video_id,
    title: r.title,
    timestampSeconds: r.timestamp_seconds,
    createdAt: r.created_at
  };
}

export class LearningRepository {
  constructor(
    private readonly db: Database.Database,
    private readonly videoRepo: VideoRepository
  ) {}

  // Notes
  public listNotes(videoId: string): Note[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM notes
         WHERE video_id = ?
         ORDER BY CASE WHEN timestamp_seconds IS NULL THEN 1 ELSE 0 END,
                  timestamp_seconds ASC,
                  created_at DESC`
      )
      .all(videoId) as NoteRow[];
    return rows.map(mapNoteRow);
  }

  public listAllNotes(search?: string): NoteWithVideo[] {
    const rows = this.db
      .prepare('SELECT * FROM notes ORDER BY updated_at DESC')
      .all() as NoteRow[];
    const videoMap = this.videoRepo.hydrateByIds(rows.map((r) => r.video_id));
    const q = search?.trim().toLowerCase() ?? '';
    const out: NoteWithVideo[] = [];

    for (const r of rows) {
      const video = videoMap.get(r.video_id);
      if (!video) continue;
      if (
        q &&
        !r.body.toLowerCase().includes(q) &&
        !video.title.toLowerCase().includes(q) &&
        !(video.channelName ?? '').toLowerCase().includes(q)
      ) {
        continue;
      }
      out.push({
        ...mapNoteRow(r),
        videoTitle: video.title,
        channelName: video.channelName,
        availability: video.availability
      });
    }
    return out;
  }

  public createNote(videoId: string, body: string, timestampSeconds?: number | null): Note {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO notes (id, video_id, body, timestamp_seconds, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, videoId, body.trim(), timestampSeconds ?? null, now, now);
    this.db.prepare('UPDATE videos SET updated_at = ? WHERE id = ?').run(now, videoId);
    const row = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as NoteRow;
    return mapNoteRow(row);
  }

  public updateNote(id: string, body: string, timestampSeconds?: number | null): Note | null {
    const existing = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as
      | NoteRow
      | undefined;
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE notes SET body = ?, timestamp_seconds = ?, updated_at = ? WHERE id = ?')
      .run(
        body.trim(),
        timestampSeconds !== undefined ? timestampSeconds : existing.timestamp_seconds,
        now,
        id
      );
    const updated = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as NoteRow;
    return mapNoteRow(updated);
  }

  public removeNote(id: string): boolean {
    const info = this.db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    return info.changes > 0;
  }

  // Bookmarks
  public listBookmarks(videoId: string): Bookmark[] {
    const rows = this.db
      .prepare('SELECT * FROM bookmarks WHERE video_id = ? ORDER BY timestamp_seconds ASC')
      .all(videoId) as BookmarkRow[];
    return rows.map(mapBookmarkRow);
  }

  public listAllBookmarks(search?: string): BookmarkWithVideo[] {
    const rows = this.db
      .prepare('SELECT * FROM bookmarks ORDER BY created_at DESC')
      .all() as BookmarkRow[];
    const videoMap = this.videoRepo.hydrateByIds(rows.map((r) => r.video_id));
    const q = search?.trim().toLowerCase() ?? '';
    const out: BookmarkWithVideo[] = [];

    for (const r of rows) {
      const video = videoMap.get(r.video_id);
      if (!video) continue;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !video.title.toLowerCase().includes(q) &&
        !(video.channelName ?? '').toLowerCase().includes(q)
      ) {
        continue;
      }
      out.push({
        ...mapBookmarkRow(r),
        videoTitle: video.title,
        channelName: video.channelName,
        availability: video.availability
      });
    }
    return out;
  }

  public createBookmark(videoId: string, title: string, timestampSeconds: number): Bookmark {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO bookmarks (id, video_id, title, timestamp_seconds, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, videoId, title.trim(), Math.max(0, timestampSeconds), now);
    const row = this.db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(id) as BookmarkRow;
    return mapBookmarkRow(row);
  }

  public removeBookmark(id: string): boolean {
    const info = this.db.prepare('DELETE FROM bookmarks WHERE id = ?').run(id);
    return info.changes > 0;
  }

  // Playback progress
  public getProgress(videoId: string): PlaybackProgress | null {
    const row = this.db
      .prepare('SELECT * FROM playback_progress WHERE video_id = ?')
      .get(videoId) as ProgressRow | undefined;
    return row ? mapProgressRow(row) : null;
  }

  public upsertProgress(
    videoId: string,
    positionSeconds: number,
    durationSeconds?: number | null,
    completionThresholdPercent = 90
  ): PlaybackProgress {
    const now = new Date().toISOString();
    const safePos = Math.max(0, positionSeconds);
    const safeDur =
      durationSeconds && Number.isFinite(durationSeconds) && durationSeconds > 0
        ? durationSeconds
        : null;

    this.db
      .prepare(
        `INSERT INTO playback_progress (video_id, position_seconds, duration_seconds, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(video_id) DO UPDATE SET
           position_seconds = excluded.position_seconds,
           duration_seconds = COALESCE(excluded.duration_seconds, playback_progress.duration_seconds),
           updated_at = excluded.updated_at`
      )
      .run(videoId, safePos, safeDur, now);

    // Auto-update completion status carefully (only move forward automatically)
    const videoRow = this.db
      .prepare('SELECT completion_status FROM videos WHERE id = ?')
      .get(videoId) as { completion_status: string } | undefined;

    if (videoRow && safeDur && safeDur > 0) {
      const percent = (safePos / safeDur) * 100;
      if (percent >= completionThresholdPercent && videoRow.completion_status !== 'completed') {
        this.db
          .prepare("UPDATE videos SET completion_status = 'completed', updated_at = ? WHERE id = ?")
          .run(now, videoId);
      } else if (safePos > 2 && videoRow.completion_status === 'not_started') {
        this.db
          .prepare(
            "UPDATE videos SET completion_status = 'in_progress', updated_at = ? WHERE id = ?"
          )
          .run(now, videoId);
      }
    } else if (videoRow && safePos > 2 && videoRow.completion_status === 'not_started') {
      this.db
        .prepare("UPDATE videos SET completion_status = 'in_progress', updated_at = ? WHERE id = ?")
        .run(now, videoId);
    }

    this.db.prepare('UPDATE videos SET last_opened_at = ? WHERE id = ?').run(now, videoId);

    const row = this.db
      .prepare('SELECT * FROM playback_progress WHERE video_id = ?')
      .get(videoId) as ProgressRow;
    return mapProgressRow(row);
  }
}
