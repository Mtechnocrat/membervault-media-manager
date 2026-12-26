import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseManager } from '@main/database/connection';
import { VideoRepository } from '@main/database/repositories/video.repository';
import { PlaylistRepository } from '@main/database/repositories/playlist.repository';
import { MediaRepository } from '@main/database/repositories/media.repository';
import { LearningRepository } from '@main/database/repositories/learning.repository';
import { DownloadRepository } from '@main/database/repositories/download.repository';
import { DownloadStorageService } from '@main/services/download/download-storage.service';
import { DownloadQueueService } from '@main/services/download/download-queue.service';
import { DownloadProviderRegistry } from '@main/services/download/providers/provider-registry';
import { DownloadManagerService } from '@main/services/download/download-manager.service';
import { Logger } from '@main/services/logger.service';
import { createDownloadSchema, sha256Schema } from '@shared/schemas';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'membervault-dl-test-'));
}

async function waitForStatus(
  getStatus: () => string | undefined,
  expected: string[],
  timeoutMs = 5000
): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const cur = getStatus();
    if (cur && expected.includes(cur)) return cur;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for status ${expected.join('/')}, got ${getStatus()}`);
}

describe('Download Management System', () => {
  let tempRoot: string;
  let dbManager: DatabaseManager;
  let videoRepo: VideoRepository;
  let playlistRepo: PlaylistRepository;
  let mediaRepo: MediaRepository;
  let learningRepo: LearningRepository;
  let downloadRepo: DownloadRepository;
  let storage: DownloadStorageService;
  let manager: DownloadManagerService;
  let server: http.Server | null = null;
  let serverUrl = '';
  let sampleBytes: Buffer;
  let sampleSha256: string;

  beforeEach(async () => {
    tempRoot = createTempDir();
    const mediaDir = path.join(tempRoot, 'media');
    const logsDir = path.join(tempRoot, 'logs');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });

    dbManager = new DatabaseManager(':memory:');
    const db = dbManager.open();
    videoRepo = new VideoRepository(db);
    playlistRepo = new PlaylistRepository(db, videoRepo);
    mediaRepo = new MediaRepository(db, videoRepo);
    learningRepo = new LearningRepository(db, videoRepo);
    downloadRepo = new DownloadRepository(db);

    storage = new DownloadStorageService(() => mediaDir);
    const queueService = new DownloadQueueService(downloadRepo, () => 2);
    const registry = new DownloadProviderRegistry({ allowLoopbackHttpForTesting: true });
    const logger = new Logger(logsDir);

    manager = new DownloadManagerService(
      downloadRepo,
      videoRepo,
      mediaRepo,
      playlistRepo,
      storage,
      queueService,
      registry,
      logger
    );

    // Build deterministic 128 KB mock MP4 payload
    sampleBytes = crypto.randomBytes(128 * 1024);
    sampleSha256 = crypto.createHash('sha256').update(sampleBytes).digest('hex');

    server = http.createServer((req, res) => {
      const reqPath = req.url ?? '/';
      if (reqPath === '/redirect-youtube.mp4') {
        res.statusCode = 302;
        res.setHeader('Location', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        res.end();
        return;
      }
      if (reqPath === '/redirect-file.mp4') {
        res.statusCode = 302;
        res.setHeader('Location', 'file:///etc/passwd');
        res.end();
        return;
      }
      if (reqPath === '/redirect-private-ip.mp4') {
        res.statusCode = 302;
        res.setHeader('Location', 'https://192.168.1.10/secret.mp4');
        res.end();
        return;
      }
      if (reqPath === '/redirect-metadata.mp4') {
        res.statusCode = 302;
        res.setHeader('Location', 'https://169.254.169.254/latest/meta-data/');
        res.end();
        return;
      }
      if (reqPath === '/wrong-range.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');
        if (req.headers.range) {
          // Intentionally return a mismatched start offset (bytes 10- instead of requested offset)
          const slice = sampleBytes.subarray(10, 100);
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes 10-99/${sampleBytes.length}`);
          res.setHeader('Content-Length', String(slice.length));
          res.end(slice);
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Length', String(sampleBytes.length));
        res.end(sampleBytes);
        return;
      }
      if (reqPath === '/malformed-range.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');
        if (req.headers.range) {
          res.statusCode = 206;
          res.setHeader('Content-Range', 'bytes invalid-header');
          res.setHeader('Content-Length', '10');
          res.end(sampleBytes.subarray(0, 10));
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Length', String(sampleBytes.length));
        res.end(sampleBytes);
        return;
      }
      if (reqPath === '/range-416.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');
        if (req.headers.range) {
          res.statusCode = 416;
          res.setHeader('Content-Range', `bytes */${sampleBytes.length}`);
          res.end();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Length', String(sampleBytes.length));
        res.end(sampleBytes);
        return;
      }
      if (reqPath === '/drop-resumable.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Length', String(sampleBytes.length));
        res.statusCode = 200;
        res.write(sampleBytes.subarray(0, 32 * 1024));
        setTimeout(() => {
          res.destroy();
        }, 30);
        return;
      }
      if (reqPath === '/drop-nonresumable.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(sampleBytes.length));
        res.statusCode = 200;
        res.write(sampleBytes.subarray(0, 32 * 1024));
        setTimeout(() => {
          res.destroy();
        }, 30);
        return;
      }
      if (reqPath === '/missing.mp4') {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      if (reqPath === '/slow.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(sampleBytes.length));
        res.statusCode = 200;
        const firstChunk = sampleBytes.subarray(0, 16 * 1024);
        res.write(firstChunk);
        const timer = setTimeout(() => {
          if (!res.destroyed) {
            res.end(sampleBytes.subarray(16 * 1024));
          }
        }, 400);
        req.on('close', () => clearTimeout(timer));
        return;
      }
      if (!reqPath.endsWith('.mp4')) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('ETag', `"${sampleSha256.slice(0, 16)}"`);

      if (req.method === 'HEAD') {
        res.setHeader('Content-Length', String(sampleBytes.length));
        res.statusCode = 200;
        res.end();
        return;
      }

      const range = req.headers.range;
      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = parseInt(match[1], 10);
          const end = match[2] ? parseInt(match[2], 10) : sampleBytes.length - 1;
          const slice = sampleBytes.subarray(start, end + 1);
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${sampleBytes.length}`);
          res.setHeader('Content-Length', String(slice.length));
          res.end(slice);
          return;
        }
      }

      res.statusCode = 200;
      res.setHeader('Content-Length', String(sampleBytes.length));
      res.end(sampleBytes);
    });

    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr !== 'string') {
          serverUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    await manager.shutdownAsync();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    dbManager.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('keeps YouTube URLs strictly online-only and rejects direct download', async () => {
    const probe = await manager.probeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(probe.provider).toBe('youtube');
    expect(probe.downloadable).toBe(false);
    expect(probe.youtubeVideoId).toBe('dQw4w9WgXcQ');

    await expect(
      manager.enqueue({ sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })
    ).rejects.toThrow(/YouTube videos/);
  });

  it('rejects insecure HTTP URLs in production registry', async () => {
    const prodRegistry = new DownloadProviderRegistry({ allowLoopbackHttpForTesting: false });
    expect(prodRegistry.resolve('http://example.com/video.mp4')).toBeNull();
    expect(prodRegistry.resolve('https://user:pass@example.com/video.mp4')).toBeNull();
    expect(prodRegistry.resolve('https://cdn.example.com/lesson.mp4')?.id).toBe('authorized_http');
  });

  it('validates download schemas and SHA-256 format', () => {
    expect(sha256Schema.safeParse('a'.repeat(64)).success).toBe(true);
    expect(sha256Schema.safeParse('not-a-hash').success).toBe(false);
    expect(
      createDownloadSchema.safeParse({
        sourceUrl: 'https://cdn.example.com/lesson.mp4',
        priority: 10
      }).success
    ).toBe(true);
  });

  it('streams authorized media, verifies SHA-256, registers in media_files, and preserves notes/progress', async () => {
    const video = videoRepo.create({
      sourceType: 'youtube',
      url: 'https://www.youtube.com/watch?v=abcDEF12345',
      authorizedMediaUrl: `${serverUrl}/lesson-01.mp4`,
      title: 'Authorized Creator Lesson',
      visibility: 'members_only',
      initialNote: 'Important note to preserve'
    });
    learningRepo.upsertProgress(video.id, 42, 300, 90);

    const probe = await manager.probeUrl(`${serverUrl}/lesson-01.mp4`);
    expect(probe.downloadable).toBe(true);
    expect(probe.supportsRange).toBe(true);
    expect(probe.totalBytes).toBe(sampleBytes.length);

    const queued = await manager.enqueue({
      sourceUrl: `${serverUrl}/lesson-01.mp4`,
      videoId: video.id,
      expectedSha256: sampleSha256
    });

    const finalStatus = await waitForStatus(
      () => downloadRepo.getById(queued.id)?.status,
      ['completed', 'failed']
    );
    expect(finalStatus).toBe('completed');

    const completed = downloadRepo.getById(queued.id)!;
    expect(completed.actualSha256).toBe(sampleSha256);
    expect(completed.destinationPath).toBeTruthy();
    expect(fs.existsSync(completed.destinationPath!)).toBe(true);

    // Must link to existing video record and mark Available offline
    const updatedVideo = videoRepo.getById(video.id)!;
    expect(updatedVideo.availability).toBe('available_offline');
    expect(updatedVideo.mediaFile?.storageMode).toBe('managed_copy');

    // Must preserve existing notes and playback progress
    expect(learningRepo.listNotes(video.id)).toHaveLength(1);
    expect(learningRepo.getProgress(video.id)?.positionSeconds).toBe(42);

    // Duplicate detection must reject re-enqueueing
    await expect(
      manager.enqueue({
        sourceUrl: `${serverUrl}/lesson-01.mp4`,
        videoId: video.id
      })
    ).rejects.toThrow(/DUPLICATE_DOWNLOAD/);
  });

  it('fails integrity check on SHA-256 mismatch and cleans up temp file', async () => {
    const queued = await manager.enqueue({
      sourceUrl: `${serverUrl}/corrupt.mp4`,
      expectedSha256: '0'.repeat(64),
      title: 'Corrupt File Test'
    });

    const finalStatus = await waitForStatus(
      () => downloadRepo.getById(queued.id)?.status,
      ['completed', 'failed']
    );
    expect(finalStatus).toBe('failed');
    const failed = downloadRepo.getById(queued.id)!;
    expect(failed.errorMessage).toMatch(/SHA-256 mismatch/);
    expect(mediaRepo.getByVideoId(failed.videoId)).toBeNull();
  });

  it('resumes a partial .part download using HTTP Range', async () => {
    const video = videoRepo.create({
      sourceType: 'local',
      title: 'Resumable Lesson'
    });
    const tempPath = storage.createTempPath('manual-resume', 'resumable.mp4');
    // Seed first half of the file
    const firstHalf = sampleBytes.subarray(0, 64 * 1024);
    fs.writeFileSync(tempPath, firstHalf);

    const record = downloadRepo.create({
      videoId: video.id,
      queueId: 'default',
      sourceProvider: 'authorized_http',
      sourceUrl: `${serverUrl}/resumable.mp4`,
      priority: 5,
      expectedSha256: sampleSha256,
      fileName: 'resumable.mp4',
      tempPath
    });
    downloadRepo.updateProgress(record.id, { status: 'paused', downloadedBytes: firstHalf.length });

    manager.resume(record.id);
    const finalStatus = await waitForStatus(
      () => downloadRepo.getById(record.id)?.status,
      ['completed', 'failed']
    );
    expect(finalStatus).toBe('completed');
    const done = downloadRepo.getById(record.id)!;
    expect(done.actualSha256).toBe(sampleSha256);
    expect(done.downloadedBytes).toBe(sampleBytes.length);
  });

  it('recovers interrupted downloading items on startup', () => {
    const video = videoRepo.create({ sourceType: 'local', title: 'Interrupted Item' });
    const tempPath = storage.createTempPath('interrupted', 'video.mp4');
    fs.writeFileSync(tempPath, Buffer.from('partial'));

    const d1 = downloadRepo.create({
      videoId: video.id,
      queueId: 'default',
      sourceProvider: 'authorized_http',
      sourceUrl: 'https://cdn.example.com/a.mp4',
      priority: 0,
      tempPath
    });
    downloadRepo.updateProgress(d1.id, { status: 'downloading' });

    const d2 = downloadRepo.create({
      videoId: video.id,
      queueId: 'default',
      sourceProvider: 'authorized_http',
      sourceUrl: 'https://cdn.example.com/b.mp4',
      priority: 0
    });
    downloadRepo.updateProgress(d2.id, { status: 'downloading' });

    const recoveredCount = downloadRepo.recoverInterrupted((p) => storage.tempFileExists(p));
    expect(recoveredCount).toBe(2);
    expect(downloadRepo.getById(d1.id)?.status).toBe('paused');
    expect(downloadRepo.getById(d2.id)?.status).toBe('queued');
  });

  it('queues only eligible authorized items for a playlist and skips YouTube-only links', async () => {
    const pl = playlistRepo.create({ name: 'Mixed Playlist' });
    const ytOnly = videoRepo.create({
      sourceType: 'youtube',
      url: 'https://www.youtube.com/watch?v=11111111111',
      title: 'Online Only YouTube Video'
    });
    const eligible = videoRepo.create({
      sourceType: 'youtube',
      url: 'https://www.youtube.com/watch?v=22222222222',
      authorizedMediaUrl: `${serverUrl}/playlist-lesson.mp4`,
      title: 'Lesson With Creator Download'
    });

    playlistRepo.addVideo(pl.id, ytOnly.id);
    playlistRepo.addVideo(pl.id, eligible.id);

    const summary = await manager.enqueuePlaylistAvailableMedia(pl.id);
    expect(summary.queuedCount).toBe(1);
    expect(summary.skippedYouTubeOnly).toBe(1);
    expect(summary.skippedAlreadyOffline).toBe(0);

    // Calling again should skip duplicate
    const second = await manager.enqueuePlaylistAvailableMedia(pl.id);
    expect(second.queuedCount).toBe(0);
    expect(second.skippedDuplicate + second.skippedAlreadyOffline).toBe(1);

    await waitForStatus(
      () => downloadRepo.getById(summary.queuedItems[0].id)?.status,
      ['completed', 'failed']
    );

    const progress = manager.getPlaylistDownloadProgress(pl.id);
    expect(progress.eligibleCount).toBe(1);
    expect(progress.offlineCount).toBe(1);
    expect(progress.overallPercent).toBe(100);
  });

  it('supports multiple queues and priority ordering', () => {
    const customQueue = manager.createQueue('Workshops', 3);
    expect(customQueue.name).toBe('Workshops');
    expect(customQueue.maxConcurrency).toBe(3);

    const v1 = videoRepo.create({ sourceType: 'local', title: 'Low' });
    const v2 = videoRepo.create({ sourceType: 'local', title: 'High' });

    const dLow = downloadRepo.create({
      videoId: v1.id,
      queueId: customQueue.id,
      sourceProvider: 'authorized_http',
      sourceUrl: 'https://cdn.example.com/low.mp4',
      priority: 0
    });
    const dHigh = downloadRepo.create({
      videoId: v2.id,
      queueId: customQueue.id,
      sourceProvider: 'authorized_http',
      sourceUrl: 'https://cdn.example.com/high.mp4',
      priority: 10
    });

    const ordered = downloadRepo.listNextQueued(10);
    expect(ordered.map((d) => d.id)).toEqual([dHigh.id, dLow.id]);

    expect(manager.removeQueue(customQueue.id)).toBe(true);
    expect(downloadRepo.getById(dLow.id)?.queueId).toBe('default');
  });

  it('proves full E2E workflow: progress events → saved locally → Offline Media → playable stream', async () => {
    const events: Array<{ status: string; downloadedBytes: number; progressPercent: number }> = [];
    manager.setProgressListener((evt) => {
      events.push({
        status: evt.status,
        downloadedBytes: evt.downloadedBytes,
        progressPercent: evt.progressPercent
      });
    });

    const queued = await manager.enqueue({
      sourceUrl: `${serverUrl}/e2e-lesson.mp4`,
      title: 'E2E Verified Lesson'
    });

    const finalStatus = await waitForStatus(
      () => downloadRepo.getById(queued.id)?.status,
      ['completed', 'failed']
    );
    expect(finalStatus).toBe('completed');

    // Real progress events emitted including downloading and completed
    expect(events.some((e) => e.status === 'downloading')).toBe(true);
    expect(events.some((e) => e.status === 'completed' && e.progressPercent === 100)).toBe(true);

    // Appears in Offline Media with matching file bytes
    const offlineItems = mediaRepo.listLibraryItems();
    expect(offlineItems).toHaveLength(1);
    const offline = offlineItems[0];
    expect(offline.video.id).toBe(queued.videoId);
    expect(offline.video.availability).toBe('available_offline');
    expect(offline.mediaFile.availability).toBe('available');
    expect(offline.mediaFile.fileSizeBytes).toBe(sampleBytes.length);

    // Simulate playback byte-range read from the saved file
    const slice = Buffer.alloc(1024);
    const fd = fs.openSync(offline.mediaFile.filePath, 'r');
    try {
      const read = fs.readSync(fd, slice, 0, 1024, 0);
      expect(read).toBe(1024);
      expect(slice.equals(sampleBytes.subarray(0, 1024))).toBe(true);
    } finally {
      fs.closeSync(fd);
    }
  });

  it('handles HTTP 404 failed downloads cleanly', async () => {
    const queued = await manager.enqueue({
      sourceUrl: `${serverUrl}/missing.mp4`,
      title: 'Missing Remote File'
    });

    const finalStatus = await waitForStatus(
      () => downloadRepo.getById(queued.id)?.status,
      ['completed', 'failed']
    );
    expect(finalStatus).toBe('failed');
    expect(downloadRepo.getById(queued.id)?.errorMessage).toMatch(/HTTP 404/);
    expect(mediaRepo.listAll()).toHaveLength(0);
  });

  it('cancels an active download and cleans up the .part temp file', async () => {
    const queued = await manager.enqueue({
      sourceUrl: `${serverUrl}/slow.mp4`,
      title: 'Cancelled Mid-Stream'
    });

    await waitForStatus(() => downloadRepo.getById(queued.id)?.status, ['downloading']);
    const beforeCancel = downloadRepo.getById(queued.id)!;
    const tempPath = beforeCancel.tempPath;

    await manager.cancel(queued.id);
    const finalStatus = await waitForStatus(
      () => downloadRepo.getById(queued.id)?.status,
      ['cancelled', 'completed', 'failed']
    );
    expect(finalStatus).toBe('cancelled');
    if (tempPath) {
      expect(fs.existsSync(tempPath)).toBe(false);
    }
    expect(mediaRepo.listAll()).toHaveLength(0);
  });

  it('blocks unsafe redirects to YouTube and file:// URLs', async () => {
    const ytRedirect = await manager.probeUrl(`${serverUrl}/redirect-youtube.mp4`);
    expect(ytRedirect.downloadable).toBe(false);
    expect(ytRedirect.reason).toMatch(/Blocked redirect to YouTube/i);

    const fileRedirect = await manager.probeUrl(`${serverUrl}/redirect-file.mp4`);
    expect(fileRedirect.downloadable).toBe(false);
    expect(fileRedirect.reason).toMatch(/Blocked unsafe redirect/i);
  });

  it('fails with a clear error when disk space is insufficient', async () => {
    const mediaDir = path.join(tempRoot, 'low-space-media');
    const logsDir = path.join(tempRoot, 'low-space-logs');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });

    const lowStorage = new DownloadStorageService(() => mediaDir, {
      getAvailableBytes: async () => 10 * 1024 * 1024 // only 10 MB available (< 50 MB buffer)
    });
    const queueService = new DownloadQueueService(downloadRepo, () => 2);
    const registry = new DownloadProviderRegistry({ allowLoopbackHttpForTesting: true });
    const logger = new Logger(logsDir);
    const lowSpaceManager = new DownloadManagerService(
      downloadRepo,
      videoRepo,
      mediaRepo,
      playlistRepo,
      lowStorage,
      queueService,
      registry,
      logger
    );

    try {
      const queued = await lowSpaceManager.enqueue({
        sourceUrl: `${serverUrl}/low-space.mp4`,
        title: 'Too Large For Disk'
      });

      const finalStatus = await waitForStatus(
        () => downloadRepo.getById(queued.id)?.status,
        ['completed', 'failed']
      );
      expect(finalStatus).toBe('failed');
      expect(downloadRepo.getById(queued.id)?.errorMessage).toMatch(/Insufficient disk space/i);
      expect(mediaRepo.listAll()).toHaveLength(0);
    } finally {
      await lowSpaceManager.shutdownAsync();
    }
  });

  it('stops active downloads safely on shutdownAsync and marks them paused before DB close', async () => {
    const queued = await manager.enqueue({
      sourceUrl: `${serverUrl}/slow.mp4`,
      title: 'Shutdown Test'
    });

    await waitForStatus(() => downloadRepo.getById(queued.id)?.status, ['downloading']);
    await new Promise((r) => setTimeout(r, 60));

    await manager.shutdownAsync();
    const afterShutdown = downloadRepo.getById(queued.id)!;
    expect(afterShutdown.status).toBe('paused');
    expect(afterShutdown.tempPath).toBeTruthy();
    expect(fs.existsSync(afterShutdown.tempPath!)).toBe(true);
    expect(mediaRepo.listAll()).toHaveLength(0);
  });

  it('prevents finalization/completion if paused or cancelled during async hashing', async () => {
    const mediaDir = path.join(tempRoot, 'race-media');
    const logsDir = path.join(tempRoot, 'race-logs');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });

    let releaseHash!: () => void;
    let hashStarted!: () => void;
    const hashStartedPromise = new Promise<void>((resolve) => {
      hashStarted = resolve;
    });
    const hashGate = new Promise<void>((resolve) => {
      releaseHash = resolve;
    });

    const raceStorage = new DownloadStorageService(() => mediaDir);
    const origCompute = raceStorage.computeSha256.bind(raceStorage);
    raceStorage.computeSha256 = async (filePath: string) => {
      hashStarted();
      await hashGate;
      return origCompute(filePath);
    };

    const raceManager = new DownloadManagerService(
      downloadRepo,
      videoRepo,
      mediaRepo,
      playlistRepo,
      raceStorage,
      new DownloadQueueService(downloadRepo, () => 2),
      new DownloadProviderRegistry({ allowLoopbackHttpForTesting: true }),
      new Logger(logsDir)
    );

    try {
      const queued = await raceManager.enqueue({
        sourceUrl: `${serverUrl}/race-cancel.mp4`,
        title: 'Race Cancel Test'
      });

      await hashStartedPromise;
      const cancelPromise = raceManager.cancel(queued.id);
      releaseHash();
      const cancelled = await cancelPromise;

      expect(cancelled?.status).toBe('cancelled');
      expect(cancelled?.tempPath).toBeNull();
      expect(mediaRepo.listAll()).toHaveLength(0);
    } finally {
      await raceManager.shutdownAsync();
    }
  });

  it('restarts safely from byte 0 on mismatched Content-Range, malformed Content-Range, or HTTP 416', async () => {
    for (const filename of ['wrong-range.mp4', 'malformed-range.mp4', 'range-416.mp4']) {
      const video = videoRepo.create({ sourceType: 'local', title: `Range Test ${filename}` });
      const tempPath = storage.createTempPath(`range-${filename}`, filename);
      fs.writeFileSync(tempPath, sampleBytes.subarray(0, 64 * 1024));

      const rec = downloadRepo.create({
        videoId: video.id,
        queueId: 'default',
        sourceProvider: 'authorized_http',
        sourceUrl: `${serverUrl}/${filename}`,
        priority: 0,
        expectedSha256: sampleSha256,
        fileName: filename,
        tempPath
      });
      downloadRepo.updateProgress(rec.id, { status: 'paused', downloadedBytes: 64 * 1024 });

      manager.resume(rec.id);
      const status = await waitForStatus(
        () => downloadRepo.getById(rec.id)?.status,
        ['completed', 'failed']
      );
      expect(status, `${filename} should recover cleanly`).toBe('completed');
      const done = downloadRepo.getById(rec.id)!;
      expect(done.actualSha256).toBe(sampleSha256);
      expect(done.downloadedBytes).toBe(sampleBytes.length);
    }
  });

  it('blocks redirects to private network IPs and cloud metadata endpoints', async () => {
    const privateRedirect = await manager.probeUrl(`${serverUrl}/redirect-private-ip.mp4`);
    expect(privateRedirect.downloadable).toBe(false);
    expect(privateRedirect.reason).toMatch(/private|blocked/i);

    const metaRedirect = await manager.probeUrl(`${serverUrl}/redirect-metadata.mp4`);
    expect(metaRedirect.downloadable).toBe(false);
    expect(metaRedirect.reason).toMatch(/private|blocked/i);
  });

  it('retains .part data on resumable network failure and cleans up on non-resumable failure', async () => {
    const resumable = await manager.enqueue({
      sourceUrl: `${serverUrl}/drop-resumable.mp4`,
      title: 'Resumable Drop'
    });
    const resStatus = await waitForStatus(
      () => downloadRepo.getById(resumable.id)?.status,
      ['completed', 'failed']
    );
    expect(resStatus).toBe('failed');
    const resItem = downloadRepo.getById(resumable.id)!;
    expect(resItem.tempPath).toBeTruthy();
    expect(fs.existsSync(resItem.tempPath!)).toBe(true);
    expect(resItem.downloadedBytes).toBeGreaterThan(0);

    const nonResumable = await manager.enqueue({
      sourceUrl: `${serverUrl}/drop-nonresumable.mp4`,
      title: 'Non-Resumable Drop'
    });
    const nonResStatus = await waitForStatus(
      () => downloadRepo.getById(nonResumable.id)?.status,
      ['completed', 'failed']
    );
    expect(nonResStatus).toBe('failed');
    const nonResItem = downloadRepo.getById(nonResumable.id)!;
    expect(nonResItem.tempPath).toBeNull();
    expect(nonResItem.downloadedBytes).toBe(0);
  });
});
