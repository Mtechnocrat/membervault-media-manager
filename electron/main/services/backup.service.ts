import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  BackupManifest,
  BackupResult,
  ExportJsonResult,
  ImportJsonResult,
  LibraryExportPayload,
  RestoreResult
} from '@shared/types';
import { backupManifestSchema, libraryExportPayloadSchema } from '@shared/schemas';
import type { DatabaseManager } from '../database/connection';
import type { VideoRepository } from '../database/repositories/video.repository';
import type { PlaylistRepository } from '../database/repositories/playlist.repository';
import { type AppPaths, getDirectorySize, isPathInsideDir } from '../utils/paths';
import type { Logger } from './logger.service';

export class BackupService {
  constructor(
    private readonly dbManager: DatabaseManager,
    private readonly videoRepo: VideoRepository,
    private readonly playlistRepo: PlaylistRepository,
    private readonly paths: AppPaths,
    private readonly getManagedMediaDir: () => string,
    private readonly logger: Logger
  ) {}

  public async exportJson(targetFilePath: string): Promise<ExportJsonResult> {
    const db = this.dbManager.getDb();
    const videos = this.videoRepo.list({ sortBy: 'created_at', sortDir: 'asc' });
    const playlists = this.playlistRepo.list();
    const playlistDetails = playlists
      .map((p) => this.playlistRepo.getById(p.id))
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const notesRows = db
      .prepare('SELECT id, video_id, body, timestamp_seconds, created_at, updated_at FROM notes')
      .all() as Array<{
      id: string;
      video_id: string;
      body: string;
      timestamp_seconds: number | null;
      created_at: string;
      updated_at: string;
    }>;

    const bookmarkRows = db
      .prepare('SELECT id, video_id, title, timestamp_seconds, created_at FROM bookmarks')
      .all() as Array<{
      id: string;
      video_id: string;
      title: string;
      timestamp_seconds: number;
      created_at: string;
    }>;

    const progressRows = db
      .prepare('SELECT video_id, position_seconds, duration_seconds, updated_at FROM playback_progress')
      .all() as Array<{
      video_id: string;
      position_seconds: number;
      duration_seconds: number | null;
      updated_at: string;
    }>;

    const payload: LibraryExportPayload = {
      schemaVersion: 1,
      app: 'MemberVault',
      exportedAt: new Date().toISOString(),
      videos: videos.map((v) => ({
        id: v.id,
        sourceType: v.sourceType,
        youtubeVideoId: v.youtubeVideoId,
        canonicalUrl: v.canonicalUrl,
        title: v.title,
        channelName: v.channelName,
        description: v.description,
        visibility: v.visibility,
        completionStatus: v.completionStatus,
        durationSeconds: v.durationSeconds,
        thumbnailUrl: v.thumbnailUrl,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
        lastOpenedAt: v.lastOpenedAt,
        tags: v.tags.map((t) => t.name)
      })),
      playlists: playlistDetails.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        sortOrder: p.sortOrder,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        videoIds: p.items.map((i) => i.videoId)
      })),
      notes: notesRows.map((n) => ({
        id: n.id,
        videoId: n.video_id,
        body: n.body,
        timestampSeconds: n.timestamp_seconds,
        createdAt: n.created_at,
        updatedAt: n.updated_at
      })),
      bookmarks: bookmarkRows.map((b) => ({
        id: b.id,
        videoId: b.video_id,
        title: b.title,
        timestampSeconds: b.timestamp_seconds,
        createdAt: b.created_at
      })),
      progress: progressRows.map((p) => ({
        videoId: p.video_id,
        positionSeconds: p.position_seconds,
        durationSeconds: p.duration_seconds,
        updatedAt: p.updated_at
      }))
    };

    await fs.promises.mkdir(path.dirname(targetFilePath), { recursive: true });
    await fs.promises.writeFile(targetFilePath, JSON.stringify(payload, null, 2), 'utf-8');
    this.logger.info(`Exported library JSON to ${path.basename(targetFilePath)}`);

    return {
      exportPath: targetFilePath,
      videoCount: payload.videos.length,
      playlistCount: payload.playlists.length,
      noteCount: payload.notes.length,
      bookmarkCount: payload.bookmarks.length
    };
  }

  public async importJson(sourceFilePath: string): Promise<ImportJsonResult> {
    const raw = await fs.promises.readFile(sourceFilePath, 'utf-8');
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      throw new Error('The selected file is not valid JSON.');
    }

    const validated = libraryExportPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      throw new Error(
        `Invalid MemberVault export file: ${issue?.path.join('.') || 'schema'} ${issue?.message ?? ''}`
      );
    }

    const data = validated.data;
    const db = this.dbManager.getDb();

    let videosImported = 0;
    let videosSkipped = 0;
    let playlistsImported = 0;
    let notesImported = 0;
    let bookmarksImported = 0;

    const videoIdMap = new Map<string, string>();

    const tx = db.transaction(() => {
      for (const v of data.videos) {
        const existingById = db.prepare('SELECT id FROM videos WHERE id = ?').get(v.id) as
          | { id: string }
          | undefined;
        if (existingById) {
          videoIdMap.set(v.id, existingById.id);
          videosSkipped += 1;
          continue;
        }
        if (v.youtubeVideoId) {
          const existingByYt = db
            .prepare('SELECT id FROM videos WHERE youtube_video_id = ?')
            .get(v.youtubeVideoId) as { id: string } | undefined;
          if (existingByYt) {
            videoIdMap.set(v.id, existingByYt.id);
            videosSkipped += 1;
            continue;
          }
        }

        const newId = v.id;
        db.prepare(
          `INSERT INTO videos (
            id, source_type, youtube_video_id, canonical_url, title, channel_name,
            description, visibility, completion_status, duration_seconds, thumbnail_url,
            created_at, updated_at, last_opened_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newId,
          v.sourceType,
          v.youtubeVideoId,
          v.canonicalUrl,
          v.title,
          v.channelName,
          v.description,
          v.visibility,
          v.completionStatus,
          v.durationSeconds,
          v.thumbnailUrl,
          v.createdAt,
          v.updatedAt,
          v.lastOpenedAt
        );
        videoIdMap.set(v.id, newId);
        videosImported += 1;

        for (const tagName of v.tags) {
          const clean = tagName.trim();
          if (!clean) continue;
          let tagRow = db
            .prepare('SELECT id FROM tags WHERE LOWER(name) = LOWER(?)')
            .get(clean) as { id: string } | undefined;
          if (!tagRow) {
            const tagId = crypto.randomUUID();
            db.prepare('INSERT INTO tags (id, name) VALUES (?, ?)').run(tagId, clean);
            tagRow = { id: tagId };
          }
          db.prepare('INSERT OR IGNORE INTO video_tags (video_id, tag_id) VALUES (?, ?)').run(
            newId,
            tagRow.id
          );
        }
      }

      for (const p of data.playlists) {
        const existingPl = db.prepare('SELECT id FROM playlists WHERE id = ?').get(p.id) as
          | { id: string }
          | undefined;
        const plId = existingPl ? existingPl.id : p.id;
        if (!existingPl) {
          db.prepare(
            `INSERT INTO playlists (id, name, description, cover_path, sort_order, created_at, updated_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?)`
          ).run(plId, p.name, p.description, p.sortOrder, p.createdAt, p.updatedAt);
          playlistsImported += 1;
        }
        p.videoIds.forEach((origVidId, idx) => {
          const mappedVidId = videoIdMap.get(origVidId);
          if (!mappedVidId) return;
          db.prepare(
            `INSERT OR IGNORE INTO playlist_videos (playlist_id, video_id, sort_order, added_at)
             VALUES (?, ?, ?, ?)`
          ).run(plId, mappedVidId, idx, new Date().toISOString());
        });
      }

      for (const n of data.notes) {
        const mappedVidId = videoIdMap.get(n.videoId);
        if (!mappedVidId) continue;
        const info = db
          .prepare(
            `INSERT OR IGNORE INTO notes (id, video_id, body, timestamp_seconds, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(n.id, mappedVidId, n.body, n.timestampSeconds, n.createdAt, n.updatedAt);
        if (info.changes > 0) notesImported += 1;
      }

      for (const b of data.bookmarks) {
        const mappedVidId = videoIdMap.get(b.videoId);
        if (!mappedVidId) continue;
        const info = db
          .prepare(
            `INSERT OR IGNORE INTO bookmarks (id, video_id, title, timestamp_seconds, created_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(b.id, mappedVidId, b.title, b.timestampSeconds, b.createdAt);
        if (info.changes > 0) bookmarksImported += 1;
      }

      for (const pr of data.progress) {
        const mappedVidId = videoIdMap.get(pr.videoId);
        if (!mappedVidId) continue;
        db.prepare(
          `INSERT OR IGNORE INTO playback_progress (video_id, position_seconds, duration_seconds, updated_at)
           VALUES (?, ?, ?, ?)`
        ).run(mappedVidId, pr.positionSeconds, pr.durationSeconds, pr.updatedAt);
      }
    });

    tx();
    this.logger.info(`Imported JSON library: ${videosImported} videos, ${playlistsImported} playlists`);

    return {
      videosImported,
      videosSkipped,
      playlistsImported,
      notesImported,
      bookmarksImported
    };
  }

  public async createBackup(destinationRoot: string, includeMedia: boolean): Promise<BackupResult> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = path.join(destinationRoot, `MemberVault-Backup-${timestamp}`);
    await fs.promises.mkdir(backupDir, { recursive: true });

    const dbDest = path.join(backupDir, 'membervault.sqlite');
    await this.dbManager.backupTo(dbDest);

    let mediaFileCount = 0;
    let totalSizeBytes = (await fs.promises.stat(dbDest)).size;
    let mediaSubdirName: string | null = null;

    if (includeMedia) {
      const managedMediaDir = this.getManagedMediaDir();
      const destMediaDir = path.join(backupDir, 'media');
      mediaSubdirName = 'media';
      if (fs.existsSync(managedMediaDir)) {
        await fs.promises.cp(managedMediaDir, destMediaDir, { recursive: true });
        const stats = await getDirectorySize(destMediaDir);
        mediaFileCount = stats.fileCount;
        totalSizeBytes += stats.bytes;
      }
    }

    const manifest: BackupManifest = {
      schemaVersion: 1,
      app: 'MemberVault',
      createdAt: new Date().toISOString(),
      includesMedia: includeMedia,
      databaseFile: 'membervault.sqlite',
      mediaDir: mediaSubdirName,
      mediaFileCount,
      totalSizeBytes
    };

    await fs.promises.writeFile(
      path.join(backupDir, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf-8'
    );

    this.logger.info(`Created backup at ${path.basename(backupDir)} (media=${includeMedia})`);

    return {
      backupPath: backupDir,
      includesMedia: includeMedia,
      sizeBytes: totalSizeBytes,
      createdAt: manifest.createdAt,
      mediaFileCount
    };
  }

  public async restoreBackup(
    backupDir: string,
    onReopen: () => void
  ): Promise<RestoreResult> {
    const manifestPath = path.join(backupDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      throw new Error('Selected folder does not contain a MemberVault manifest.json file.');
    }

    const rawManifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf-8')) as unknown;
    const validated = backupManifestSchema.safeParse(rawManifest);
    if (!validated.success) {
      throw new Error('Backup manifest is invalid or from an unsupported version.');
    }

    const manifest = validated.data;
    const sourceDbPath = path.join(backupDir, path.basename(manifest.databaseFile));
    if (!isPathInsideDir(sourceDbPath, backupDir) || !fs.existsSync(sourceDbPath)) {
      throw new Error('Backup database file is missing or invalid.');
    }

    // Always create a safety backup of the current database before replacing
    const safetyDir = path.join(
      this.paths.backupsDir,
      `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}`
    );
    await fs.promises.mkdir(safetyDir, { recursive: true });
    const safetyDbPath = path.join(safetyDir, 'membervault.sqlite');
    await this.dbManager.backupTo(safetyDbPath);

    const activeDbPath = this.dbManager.getPath();
    this.dbManager.close();

    // Remove WAL/SHM files before replacing database
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${activeDbPath}${suffix}`;
      if (fs.existsSync(sidecar)) {
        await fs.promises.unlink(sidecar);
      }
    }

    await fs.promises.copyFile(sourceDbPath, activeDbPath);
    onReopen();

    let mediaFilesRestored = 0;
    if (manifest.includesMedia && manifest.mediaDir) {
      const sourceMediaDir = path.join(backupDir, path.basename(manifest.mediaDir));
      if (isPathInsideDir(sourceMediaDir, backupDir) && fs.existsSync(sourceMediaDir)) {
        const destMediaDir = this.getManagedMediaDir();
        await fs.promises.mkdir(destMediaDir, { recursive: true });
        await fs.promises.cp(sourceMediaDir, destMediaDir, { recursive: true, force: false });
        const stats = await getDirectorySize(sourceMediaDir);
        mediaFilesRestored = stats.fileCount;
      }
    }

    this.logger.info(`Restored backup from ${path.basename(backupDir)}`);

    return {
      restoredFrom: backupDir,
      preRestoreBackupPath: safetyDbPath,
      mediaFilesRestored
    };
  }
}
