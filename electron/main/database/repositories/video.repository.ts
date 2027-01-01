import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type {
  CompletionStatus,
  CreateVideoInput,
  DashboardStats,
  DisplayAvailability,
  MediaAvailability,
  MediaFile,
  PlaybackProgress,
  SourceType,
  Tag,
  UpdateVideoInput,
  VideoFilters,
  VideoWithMeta,
  Visibility
} from '@shared/types';
import { parseYouTubeUrl } from '@shared/youtube';

interface VideoRow {
  id: string;
  source_type: SourceType;
  youtube_video_id: string | null;
  canonical_url: string | null;
  authorized_media_url: string | null;
  title: string;
  channel_name: string | null;
  description: string | null;
  visibility: Visibility;
  completion_status: CompletionStatus;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
}

interface MediaRow {
  id: string;
  video_id: string;
  storage_mode: 'managed_copy' | 'external_reference';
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

interface ProgressRow {
  video_id: string;
  position_seconds: number;
  duration_seconds: number | null;
  updated_at: string;
}

export function deriveAvailability(
  sourceType: SourceType,
  mediaFile: MediaFile | null
): DisplayAvailability {
  if (mediaFile) {
    if (mediaFile.availability === 'available') return 'available_offline';
    if (mediaFile.availability === 'missing') return 'missing_file';
    return 'unknown';
  }
  if (sourceType === 'youtube') return 'online_only';
  return 'missing_file';
}

export function mapMediaRow(row: MediaRow): MediaFile {
  return {
    id: row.id,
    videoId: row.video_id,
    storageMode: row.storage_mode,
    filePath: row.file_path,
    originalFileName: row.original_file_name,
    fileSizeBytes: row.file_size_bytes,
    mimeType: row.mime_type,
    durationSeconds: row.duration_seconds,
    subtitlePath: row.subtitle_path,
    availability: row.availability,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapProgressRow(row: ProgressRow): PlaybackProgress {
  return {
    videoId: row.video_id,
    positionSeconds: row.position_seconds,
    durationSeconds: row.duration_seconds,
    updatedAt: row.updated_at
  };
}

export class VideoRepository {
  constructor(private readonly db: Database.Database) {}

  private hydrateVideos(rows: VideoRow[]): VideoWithMeta[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');

    // Tags per video
    const tagRows = this.db
      .prepare(
        `SELECT vt.video_id, t.id, t.name
         FROM video_tags vt
         JOIN tags t ON t.id = vt.tag_id
         WHERE vt.video_id IN (${placeholders})
         ORDER BY t.name COLLATE NOCASE ASC`
      )
      .all(...ids) as Array<{ video_id: string; id: string; name: string }>;

    const tagsByVideo = new Map<string, Tag[]>();
    for (const r of tagRows) {
      const list = tagsByVideo.get(r.video_id) ?? [];
      list.push({ id: r.id, name: r.name });
      tagsByVideo.set(r.video_id, list);
    }

    // Playlists per video
    const plRows = this.db
      .prepare(
        `SELECT video_id, playlist_id
         FROM playlist_videos
         WHERE video_id IN (${placeholders})`
      )
      .all(...ids) as Array<{ video_id: string; playlist_id: string }>;
    const playlistsByVideo = new Map<string, string[]>();
    for (const r of plRows) {
      const list = playlistsByVideo.get(r.video_id) ?? [];
      list.push(r.playlist_id);
      playlistsByVideo.set(r.video_id, list);
    }

    // Media files (latest primary per video)
    const mediaRows = this.db
      .prepare(
        `SELECT * FROM media_files
         WHERE video_id IN (${placeholders})
         ORDER BY updated_at DESC`
      )
      .all(...ids) as MediaRow[];
    const mediaByVideo = new Map<string, MediaFile>();
    for (const r of mediaRows) {
      if (!mediaByVideo.has(r.video_id)) {
        mediaByVideo.set(r.video_id, mapMediaRow(r));
      }
    }

    // Progress
    const progressRows = this.db
      .prepare(
        `SELECT * FROM playback_progress
         WHERE video_id IN (${placeholders})`
      )
      .all(...ids) as ProgressRow[];
    const progressByVideo = new Map<string, PlaybackProgress>();
    for (const r of progressRows) {
      progressByVideo.set(r.video_id, mapProgressRow(r));
    }

    // Note counts
    const noteCounts = this.db
      .prepare(
        `SELECT video_id, COUNT(*) AS cnt
         FROM notes
         WHERE video_id IN (${placeholders})
         GROUP BY video_id`
      )
      .all(...ids) as Array<{ video_id: string; cnt: number }>;
    const noteCountMap = new Map(noteCounts.map((r) => [r.video_id, r.cnt]));

    // Bookmark counts
    const bookmarkCounts = this.db
      .prepare(
        `SELECT video_id, COUNT(*) AS cnt
         FROM bookmarks
         WHERE video_id IN (${placeholders})
         GROUP BY video_id`
      )
      .all(...ids) as Array<{ video_id: string; cnt: number }>;
    const bookmarkCountMap = new Map(bookmarkCounts.map((r) => [r.video_id, r.cnt]));

    return rows.map((row) => {
      const mediaFile = mediaByVideo.get(row.id) ?? null;
      const availability = deriveAvailability(row.source_type, mediaFile);
      return {
        id: row.id,
        sourceType: row.source_type,
        youtubeVideoId: row.youtube_video_id,
        canonicalUrl: row.canonical_url,
        authorizedMediaUrl: row.authorized_media_url,
        title: row.title,
        channelName: row.channel_name,
        description: row.description,
        visibility: row.visibility,
        completionStatus: row.completion_status,
        durationSeconds: row.duration_seconds ?? mediaFile?.durationSeconds ?? null,
        thumbnailUrl: row.thumbnail_url,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        lastOpenedAt: row.last_opened_at,
        availability,
        tags: tagsByVideo.get(row.id) ?? [],
        playlistIds: playlistsByVideo.get(row.id) ?? [],
        mediaFile,
        progress: progressByVideo.get(row.id) ?? null,
        noteCount: noteCountMap.get(row.id) ?? 0,
        bookmarkCount: bookmarkCountMap.get(row.id) ?? 0
      };
    });
  }

  public hydrateByIds(ids: string[]): Map<string, VideoWithMeta> {
    if (ids.length === 0) return new Map();
    const placeholders = ids.map(() => '?').join(',');
    const rows = this.db
      .prepare(`SELECT * FROM videos WHERE id IN (${placeholders})`)
      .all(...ids) as VideoRow[];
    const hydrated = this.hydrateVideos(rows);
    return new Map(hydrated.map((v) => [v.id, v]));
  }

  public list(filters?: VideoFilters, includeLegacyNotes=true): VideoWithMeta[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters?.visibility && filters.visibility !== 'all') {
      conditions.push('v.visibility = ?');
      params.push(filters.visibility);
    }

    if (filters?.completion && filters.completion !== 'all') {
      conditions.push('v.completion_status = ?');
      params.push(filters.completion);
    }

    if (filters?.playlistId && filters.playlistId !== 'all') {
      conditions.push(
        'EXISTS (SELECT 1 FROM playlist_videos pv WHERE pv.video_id = v.id AND pv.playlist_id = ?)'
      );
      params.push(filters.playlistId);
    }

    if (filters?.search && filters.search.trim()) {
      const like = `%${filters.search.trim().toLowerCase()}%`;
      conditions.push(`(
        LOWER(v.title) LIKE ?
        OR LOWER(COALESCE(v.channel_name, '')) LIKE ?
        OR LOWER(COALESCE(v.description, '')) LIKE ?
        OR EXISTS (
          SELECT 1 FROM video_tags vt
          JOIN tags t ON t.id = vt.tag_id
          WHERE vt.video_id = v.id AND LOWER(t.name) LIKE ?
        )
        ${includeLegacyNotes ? 'OR EXISTS (SELECT 1 FROM notes n WHERE n.video_id = v.id AND LOWER(n.body) LIKE ?)' : ''}
      )`);
      params.push(like, like, like, like);
      if(includeLegacyNotes)params.push(like);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const allowedSort: Record<string, string> = {
      updated_at: 'v.updated_at',
      created_at: 'v.created_at',
      last_opened_at: 'COALESCE(v.last_opened_at, v.updated_at)',
      title: 'v.title COLLATE NOCASE'
    };
    const sortCol = allowedSort[filters?.sortBy ?? 'updated_at'] ?? 'v.updated_at';
    const sortDir = filters?.sortDir === 'asc' ? 'ASC' : 'DESC';

    const rows = this.db
      .prepare(`SELECT v.* FROM videos v ${whereClause} ORDER BY ${sortCol} ${sortDir}`)
      .all(...params) as VideoRow[];

    let results = this.hydrateVideos(rows);

    if (filters?.availability && filters.availability !== 'all') {
      results = results.filter((v) => v.availability === filters.availability);
    }

    return results;
  }

  public getById(id: string): VideoWithMeta | null {
    const row = this.db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as
      | VideoRow
      | undefined;
    if (!row) return null;
    return this.hydrateVideos([row])[0] ?? null;
  }

  public findByYouTubeId(youtubeVideoId: string): VideoWithMeta | null {
    const row = this.db
      .prepare('SELECT * FROM videos WHERE youtube_video_id = ?')
      .get(youtubeVideoId) as VideoRow | undefined;
    if (!row) return null;
    return this.hydrateVideos([row])[0] ?? null;
  }

  public create(input: CreateVideoInput): VideoWithMeta {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    let canonicalUrl: string | null = null;
    let youtubeVideoId: string | null = null;

    if (input.sourceType === 'youtube') {
      if (!input.url) {
        throw new Error('YouTube URL is required.');
      }
      const parsed = parseYouTubeUrl(input.url);
      if (!parsed.ok) {
        throw new Error(parsed.error);
      }
      canonicalUrl = parsed.data.canonicalUrl;
      youtubeVideoId = parsed.data.youtubeVideoId;
      if (youtubeVideoId && this.findByYouTubeId(youtubeVideoId)) {
        throw new Error('DUPLICATE_YOUTUBE_VIDEO');
      }
    } else if (input.url) {
      const parsed = parseYouTubeUrl(input.url);
      if (parsed.ok) {
        canonicalUrl = parsed.data.canonicalUrl;
        youtubeVideoId = parsed.data.youtubeVideoId;
      }
    }

    const run = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO videos (
            id, source_type, youtube_video_id, canonical_url, authorized_media_url, title, channel_name,
            description, visibility, completion_status, duration_seconds, thumbnail_url,
            created_at, updated_at, last_opened_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
        )
        .run(
          id,
          input.sourceType,
          youtubeVideoId,
          canonicalUrl,
          input.authorizedMediaUrl?.trim() || null,
          input.title.trim(),
          input.channelName?.trim() || null,
          input.description?.trim() || null,
          input.visibility ?? 'unknown',
          input.completionStatus ?? 'not_started',
          input.durationSeconds ?? null,
          input.thumbnailUrl || null,
          now,
          now
        );

      if (input.tags && input.tags.length > 0) {
        this.syncTags(id, input.tags);
      }

      if (input.playlistIds && input.playlistIds.length > 0) {
        this.syncPlaylists(id, input.playlistIds, now);
      }

      if (input.initialNote && input.initialNote.trim()) {
        this.db
          .prepare(
            `INSERT INTO notes (id, video_id, body, timestamp_seconds, created_at, updated_at)
             VALUES (?, ?, ?, NULL, ?, ?)`
          )
          .run(crypto.randomUUID(), id, input.initialNote.trim(), now, now);
      }
    });

    run();
    const created = this.getById(id);
    if (!created) throw new Error('Failed to load created video.');
    return created;
  }

  public update(id: string, input: UpdateVideoInput): VideoWithMeta | null {
    const existing = this.db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as
      | VideoRow
      | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    let canonicalUrl = existing.canonical_url;
    let youtubeVideoId = existing.youtube_video_id;

    if (input.url !== undefined) {
      if (input.url === null || input.url.trim() === '') {
        if (existing.source_type === 'youtube') {
          throw new Error('A YouTube URL is required for YouTube catalogue entries.');
        }
        canonicalUrl = null;
        youtubeVideoId = null;
      } else {
        const parsed = parseYouTubeUrl(input.url);
        if (!parsed.ok) {
          throw new Error(parsed.error);
        }
        if (
          parsed.data.youtubeVideoId &&
          parsed.data.youtubeVideoId !== existing.youtube_video_id
        ) {
          const dup = this.findByYouTubeId(parsed.data.youtubeVideoId);
          if (dup && dup.id !== id) {
            throw new Error('DUPLICATE_YOUTUBE_VIDEO');
          }
        }
        canonicalUrl = parsed.data.canonicalUrl;
        youtubeVideoId = parsed.data.youtubeVideoId;
      }
    }

    const run = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE videos SET
            canonical_url = ?,
            youtube_video_id = ?,
            authorized_media_url = ?,
            title = ?,
            channel_name = ?,
            description = ?,
            visibility = ?,
            completion_status = ?,
            duration_seconds = ?,
            thumbnail_url = ?,
            updated_at = ?
           WHERE id = ?`
        )
        .run(
          canonicalUrl,
          youtubeVideoId,
          input.authorizedMediaUrl !== undefined
            ? input.authorizedMediaUrl?.trim() || null
            : existing.authorized_media_url,
          input.title !== undefined ? input.title.trim() : existing.title,
          input.channelName !== undefined
            ? input.channelName?.trim() || null
            : existing.channel_name,
          input.description !== undefined
            ? input.description?.trim() || null
            : existing.description,
          input.visibility ?? existing.visibility,
          input.completionStatus ?? existing.completion_status,
          input.durationSeconds !== undefined ? input.durationSeconds : existing.duration_seconds,
          input.thumbnailUrl !== undefined ? input.thumbnailUrl || null : existing.thumbnail_url,
          now,
          id
        );

      if (input.tags !== undefined) {
        this.syncTags(id, input.tags);
      }

      if (input.playlistIds !== undefined) {
        this.syncPlaylists(id, input.playlistIds, now);
      }
    });

    run();
    return this.getById(id);
  }

  public remove(id: string): boolean {
    const info = this.db.prepare('DELETE FROM videos WHERE id = ?').run(id);
    return info.changes > 0;
  }

  public markOpened(id: string): void {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE videos SET last_opened_at = ?, updated_at = ? WHERE id = ?').run(
      now,
      now,
      id
    );
  }

  public listTags(): Tag[] {
    return this.db
      .prepare('SELECT id, name FROM tags ORDER BY name COLLATE NOCASE ASC')
      .all() as Tag[];
  }

  public getDashboardStats(): DashboardStats {
    const allVideos = this.list({ sortBy: 'updated_at', sortDir: 'desc' });
    const playlistCount = (
      this.db.prepare('SELECT COUNT(*) AS cnt FROM playlists').get() as { cnt: number }
    ).cnt;
    const noteCount = (
      this.db.prepare('SELECT COUNT(*) AS cnt FROM notes').get() as { cnt: number }
    ).cnt;
    const bookmarkCount = (
      this.db.prepare('SELECT COUNT(*) AS cnt FROM bookmarks').get() as { cnt: number }
    ).cnt;

    const offlineMediaCount = allVideos.filter((v) => v.availability === 'available_offline').length;
    const onlineOnlyCount = allVideos.filter((v) => v.availability === 'online_only').length;
    const missingFileCount = allVideos.filter((v) => v.availability === 'missing_file').length;
    const inProgressCount = allVideos.filter((v) => v.completionStatus === 'in_progress').length;
    const completedCount = allVideos.filter((v) => v.completionStatus === 'completed').length;

    const continueLearning = [...allVideos]
      .filter((v) => v.completionStatus === 'in_progress' || (v.progress && v.progress.positionSeconds > 0 && v.completionStatus !== 'completed'))
      .sort((a, b) => {
        const ta = a.progress?.updatedAt ?? a.lastOpenedAt ?? a.updatedAt;
        const tb = b.progress?.updatedAt ?? b.lastOpenedAt ?? b.updatedAt;
        return tb.localeCompare(ta);
      })
      .slice(0, 6);

    const recentlyAdded = [...allVideos]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 6);

    const recentlyWatched = [...allVideos]
      .filter((v) => v.lastOpenedAt !== null)
      .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
      .slice(0, 6);

    return {
      totalVideos: allVideos.length,
      totalPlaylists: playlistCount,
      offlineMediaCount,
      onlineOnlyCount,
      missingFileCount,
      inProgressCount,
      completedCount,
      noteCount,
      bookmarkCount,
      continueLearning,
      recentlyAdded,
      recentlyWatched
    };
  }

  private syncTags(videoId: string, rawTags: string[]): void {
    const normalized = Array.from(
      new Set(rawTags.map((t) => t.trim()).filter((t) => t.length > 0))
    );
    this.db.prepare('DELETE FROM video_tags WHERE video_id = ?').run(videoId);

    const findTag = this.db.prepare(
      'SELECT id FROM tags WHERE LOWER(name) = LOWER(?)'
    );
    const insertTag = this.db.prepare('INSERT INTO tags (id, name) VALUES (?, ?)');
    const linkTag = this.db.prepare(
      'INSERT OR IGNORE INTO video_tags (video_id, tag_id) VALUES (?, ?)'
    );

    for (const name of normalized) {
      let existing = findTag.get(name) as { id: string } | undefined;
      if (!existing) {
        const tagId = crypto.randomUUID();
        insertTag.run(tagId, name);
        existing = { id: tagId };
      }
      linkTag.run(videoId, existing.id);
    }
  }

  private syncPlaylists(videoId: string, playlistIds: string[], now: string): void {
    const desired = Array.from(new Set(playlistIds));
    const currentRows = this.db
      .prepare('SELECT playlist_id FROM playlist_videos WHERE video_id = ?')
      .all(videoId) as Array<{ playlist_id: string }>;
    const current = new Set(currentRows.map((r) => r.playlist_id));

    for (const plId of current) {
      if (!desired.includes(plId)) {
        this.db
          .prepare('DELETE FROM playlist_videos WHERE playlist_id = ? AND video_id = ?')
          .run(plId, videoId);
      }
    }

    const existsPlaylist = this.db.prepare('SELECT id FROM playlists WHERE id = ?');
    const maxOrder = this.db.prepare(
      'SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM playlist_videos WHERE playlist_id = ?'
    );
    const insertLink = this.db.prepare(
      'INSERT OR IGNORE INTO playlist_videos (playlist_id, video_id, sort_order, added_at) VALUES (?, ?, ?, ?)'
    );

    for (const plId of desired) {
      if (current.has(plId)) continue;
      if (!existsPlaylist.get(plId)) continue;
      const row = maxOrder.get(plId) as { max_order: number };
      insertLink.run(plId, videoId, row.max_order + 1, now);
    }
  }
}
