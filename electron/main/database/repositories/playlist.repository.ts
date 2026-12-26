import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type {
  CreatePlaylistInput,
  PlaylistDetail,
  PlaylistItem,
  PlaylistSummary,
  UpdatePlaylistInput
} from '@shared/types';
import type { VideoRepository } from './video.repository';

interface PlaylistRow {
  id: string;
  name: string;
  description: string | null;
  cover_path: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export class PlaylistRepository {
  constructor(
    private readonly db: Database.Database,
    private readonly videoRepo: VideoRepository
  ) {}

  public list(): PlaylistSummary[] {
    const rows = this.db
      .prepare('SELECT * FROM playlists ORDER BY sort_order ASC, created_at DESC')
      .all() as PlaylistRow[];

    return rows.map((row) => this.buildSummary(row));
  }

  public getById(id: string): PlaylistDetail | null {
    const row = this.db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as
      | PlaylistRow
      | undefined;
    if (!row) return null;

    const links = this.db
      .prepare(
        `SELECT playlist_id, video_id, sort_order, added_at
         FROM playlist_videos
         WHERE playlist_id = ?
         ORDER BY sort_order ASC, added_at ASC`
      )
      .all(id) as Array<{
      playlist_id: string;
      video_id: string;
      sort_order: number;
      added_at: string;
    }>;

    const videoMap = this.videoRepo.hydrateByIds(links.map((l) => l.video_id));
    const items: PlaylistItem[] = [];
    for (const l of links) {
      const video = videoMap.get(l.video_id);
      if (!video) continue;
      items.push({
        playlistId: l.playlist_id,
        videoId: l.video_id,
        sortOrder: l.sort_order,
        addedAt: l.added_at,
        video
      });
    }

    const offlineCount = items.filter((i) => i.video.availability === 'available_offline').length;
    const completedCount = items.filter((i) => i.video.completionStatus === 'completed').length;
    const inProgressCount = items.filter((i) => i.video.completionStatus === 'in_progress').length;

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      coverPath: row.cover_path,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      itemCount: items.length,
      offlineCount,
      completedCount,
      inProgressCount,
      items
    };
  }

  public create(input: CreatePlaylistInput): PlaylistSummary {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const maxOrderRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM playlists')
      .get() as { max_order: number };

    this.db
      .prepare(
        `INSERT INTO playlists (id, name, description, cover_path, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        input.description?.trim() || null,
        input.coverPath || null,
        maxOrderRow.max_order + 1,
        now,
        now
      );

    const row = this.db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as PlaylistRow;
    return this.buildSummary(row);
  }

  public update(id: string, input: UpdatePlaylistInput): PlaylistSummary | null {
    const existing = this.db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as
      | PlaylistRow
      | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE playlists SET name = ?, description = ?, cover_path = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        input.name !== undefined ? input.name.trim() : existing.name,
        input.description !== undefined ? input.description?.trim() || null : existing.description,
        input.coverPath !== undefined ? input.coverPath || null : existing.cover_path,
        now,
        id
      );

    const updated = this.db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as PlaylistRow;
    return this.buildSummary(updated);
  }

  public remove(id: string): boolean {
    const info = this.db.prepare('DELETE FROM playlists WHERE id = ?').run(id);
    return info.changes > 0;
  }

  public reorderPlaylists(orderedIds: string[]): void {
    const update = this.db.prepare('UPDATE playlists SET sort_order = ? WHERE id = ?');
    const tx = this.db.transaction(() => {
      orderedIds.forEach((id, idx) => {
        update.run(idx, id);
      });
    });
    tx();
  }

  public addVideo(playlistId: string, videoId: string): boolean {
    const pl = this.db.prepare('SELECT id FROM playlists WHERE id = ?').get(playlistId);
    const vid = this.db.prepare('SELECT id FROM videos WHERE id = ?').get(videoId);
    if (!pl || !vid) return false;

    const maxOrderRow = this.db
      .prepare(
        'SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM playlist_videos WHERE playlist_id = ?'
      )
      .get(playlistId) as { max_order: number };
    const now = new Date().toISOString();

    const info = this.db
      .prepare(
        `INSERT OR IGNORE INTO playlist_videos (playlist_id, video_id, sort_order, added_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(playlistId, videoId, maxOrderRow.max_order + 1, now);

    this.db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, playlistId);
    return info.changes > 0;
  }

  public removeVideo(playlistId: string, videoId: string): boolean {
    const info = this.db
      .prepare('DELETE FROM playlist_videos WHERE playlist_id = ? AND video_id = ?')
      .run(playlistId, videoId);
    if (info.changes > 0) {
      this.db
        .prepare('UPDATE playlists SET updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), playlistId);
    }
    return info.changes > 0;
  }

  public reorderVideos(playlistId: string, orderedVideoIds: string[]): void {
    const now = new Date().toISOString();
    const update = this.db.prepare(
      'UPDATE playlist_videos SET sort_order = ? WHERE playlist_id = ? AND video_id = ?'
    );
    const tx = this.db.transaction(() => {
      orderedVideoIds.forEach((videoId, idx) => {
        update.run(idx, playlistId, videoId);
      });
      this.db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, playlistId);
    });
    tx();
  }

  private buildSummary(row: PlaylistRow): PlaylistSummary {
    const videoIds = (
      this.db
        .prepare('SELECT video_id FROM playlist_videos WHERE playlist_id = ?')
        .all(row.id) as Array<{ video_id: string }>
    ).map((r) => r.video_id);

    const videoMap = this.videoRepo.hydrateByIds(videoIds);
    let offlineCount = 0;
    let completedCount = 0;
    let inProgressCount = 0;

    for (const id of videoIds) {
      const v = videoMap.get(id);
      if (!v) continue;
      if (v.availability === 'available_offline') offlineCount += 1;
      if (v.completionStatus === 'completed') completedCount += 1;
      if (v.completionStatus === 'in_progress') inProgressCount += 1;
    }

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      coverPath: row.cover_path,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      itemCount: videoIds.length,
      offlineCount,
      completedCount,
      inProgressCount
    };
  }
}
