import path from 'path';
import { open } from 'node:fs/promises';
import type {
  CreateDownloadInput,
  DownloadItem,
  DownloadProgressEvent,
  DownloadQueue,
  PlaylistDownloadProgress,
  PlaylistDownloadSummary,
  ProbeUrlResult
} from '@shared/types';
import type { DownloadRepository } from '../../database/repositories/download.repository';
import type { VideoRepository } from '../../database/repositories/video.repository';
import type { MediaRepository } from '../../database/repositories/media.repository';
import type { PlaylistRepository } from '../../database/repositories/playlist.repository';
import type { Logger } from '../logger.service';
import type { DownloadStorageService } from './download-storage.service';
import type { DownloadQueueService } from './download-queue.service';
import type { DownloadProviderRegistry } from './providers/provider-registry';
import { DownloadError } from './url-security';

interface ActiveTask {
  controller: AbortController;
  intent: 'running' | 'paused' | 'cancelled';
  resumeRequested: boolean;
  promise: Promise<void>;
}

export class DownloadManagerService {
  private readonly activeTasks = new Map<string, ActiveTask>();
  private progressListener: ((event: DownloadProgressEvent) => void) | null = null;
  private isScheduling = false;
  private isShuttingDown = false;

  constructor(
    private readonly downloadRepo: DownloadRepository,
    private readonly videoRepo: VideoRepository,
    private readonly mediaRepo: MediaRepository,
    private readonly playlistRepo: PlaylistRepository,
    private readonly storage: DownloadStorageService,
    private readonly queueService: DownloadQueueService,
    private readonly providerRegistry: DownloadProviderRegistry,
    private readonly logger: Logger
  ) {}

  public setProgressListener(listener: (event: DownloadProgressEvent) => void): void {
    this.progressListener = listener;
  }

  private emitProgress(event: DownloadProgressEvent): void {
    this.progressListener?.(event);
  }

  /**
   * Recovers any interrupted downloads left in 'downloading' state from a previous session.
   */
  public recoverOnStartup(): number {
    const recovered = this.downloadRepo.recoverInterrupted((tempPath) =>
      this.storage.tempFileExists(tempPath)
    );
    if (recovered > 0) {
      this.logger.info(`Recovered ${recovered} interrupted download(s) on startup.`);
      this.schedule();
    }
    return recovered;
  }

  public async probeUrl(url: string): Promise<ProbeUrlResult> {
    const provider = this.providerRegistry.resolve(url);
    if (!provider) {
      return {
        provider: 'authorized_http',
        downloadable: false,
        fileName: null,
        mimeType: null,
        totalBytes: null,
        supportsRange: false,
        reason:
          'Unsupported URL. Provide a direct HTTPS media link (or YouTube link for catalogue saving).'
      };
    }
    return provider.probe(url);
  }

  public listDownloads(queueId?: string): DownloadItem[] {
    return this.downloadRepo.list(queueId);
  }

  public listQueues(): DownloadQueue[] {
    return this.queueService.listQueues();
  }

  public createQueue(name: string, maxConcurrency = 2): DownloadQueue {
    return this.queueService.createQueue(name, maxConcurrency);
  }

  public updateQueue(
    id: string,
    patch: { name?: string; maxConcurrency?: number }
  ): DownloadQueue | null {
    const updated = this.queueService.updateQueue(id, patch);
    this.schedule();
    return updated;
  }

  public removeQueue(id: string): boolean {
    const removed = this.queueService.removeQueue(id);
    this.schedule();
    return removed;
  }

  public async enqueue(input: CreateDownloadInput): Promise<DownloadItem> {
    const url = input.sourceUrl.trim();
    const provider = this.providerRegistry.resolve(url);
    if (!provider) {
      throw new Error('Only direct HTTPS media URLs without embedded credentials are supported.');
    }
    if (provider.id === 'youtube') {
      throw new Error(
        'YouTube videos (public and Members-only) cannot be downloaded directly. Save the YouTube link to your library as Online only, or provide an authorized direct HTTPS download URL.'
      );
    }

    // Duplicate detection
    const dup = this.downloadRepo.findDuplicateActiveOrCompleted(url, input.videoId);
    if (dup) {
      throw new Error(
        `DUPLICATE_DOWNLOAD: This item already has a ${dup.status} download (${dup.fileName ?? dup.videoTitle}).`
      );
    }

    // Resolve or create the associated video record (never duplicate!)
    let videoId = input.videoId;
    if (videoId) {
      const existingVideo = this.videoRepo.getById(videoId);
      if (!existingVideo) {
        throw new Error('Target video record was not found.');
      }
      if (!existingVideo.authorizedMediaUrl) {
        this.videoRepo.update(videoId, { authorizedMediaUrl: url });
      }
    } else {
      let guessedTitle = input.title?.trim();
      if (!guessedTitle) {
        try {
          const base = path.basename(decodeURIComponent(new URL(url).pathname));
          guessedTitle = base.replace(/\.[^.]+$/, '') || 'Authorized Media';
        } catch {
          guessedTitle = 'Authorized Media';
        }
      }
      const createdVideo = this.videoRepo.create({
        sourceType: 'local',
        authorizedMediaUrl: url,
        title: guessedTitle,
        channelName: input.channelName ?? null,
        description: input.description ?? null,
        visibility: 'unknown',
        playlistIds: input.playlistIds,
        tags: input.tags
      });
      videoId = createdVideo.id;
    }

    const queueId =
      input.queueId && this.downloadRepo.getQueueById(input.queueId) ? input.queueId : 'default';

    let fileName: string | null = null;
    try {
      const base = path.basename(decodeURIComponent(new URL(url).pathname));
      if (base && base.includes('.')) fileName = base;
    } catch {
      fileName = null;
    }

    const created = this.downloadRepo.create({
      videoId,
      queueId,
      sourceProvider: provider.id,
      sourceUrl: url,
      priority: input.priority ?? 0,
      expectedSha256: input.expectedSha256?.toLowerCase() ?? null,
      fileName
    });

    this.logger.info(`Queued authorized download: ${created.id} (${created.videoTitle})`);
    this.schedule();
    return this.downloadRepo.getById(created.id) ?? created;
  }

  public async pause(downloadId: string): Promise<DownloadItem | null> {
    const item = this.downloadRepo.getById(downloadId);
    if (!item) return null;

    const active = this.activeTasks.get(downloadId);
    if (active) {
      active.intent = 'paused';
      active.controller.abort();
      await active.promise;
      return this.downloadRepo.getById(downloadId);
    }

    if (item.status === 'queued') {
      const updated = this.downloadRepo.updateProgress(downloadId, {
        status: 'paused',
        speedBytesPerSec: 0,
        etaSeconds: null
      });
      if (updated) {
        this.emitProgress({
          downloadId,
          status: 'paused',
          progressPercent: updated.progressPercent,
          downloadedBytes: updated.downloadedBytes,
          totalBytes: updated.totalBytes,
          speedBytesPerSec: 0,
          etaSeconds: null,
          supportsRange: updated.supportsRange,
          errorMessage: null
        });
      }
      return updated;
    }
    return item;
  }

  public resume(downloadId: string): DownloadItem | null {
    const item = this.downloadRepo.getById(downloadId);
    if (!item) return null;
    const active = this.activeTasks.get(downloadId);
    if (active?.intent === 'paused' && !this.isShuttingDown) {
      // A resume can arrive while pause() is still waiting for the provider to
      // flush its partial file. Defer the queued transition until that task exits.
      active.resumeRequested = true;
      return item;
    }
    if (item.status !== 'paused') return item;

    const updated = this.downloadRepo.updateProgress(downloadId, {
      status: 'queued',
      speedBytesPerSec: 0,
      etaSeconds: null,
      errorCode: null,
      errorMessage: null
    });
    if (updated) {
      this.emitProgress({
        downloadId,
        status: 'queued',
        progressPercent: updated.progressPercent,
        downloadedBytes: updated.downloadedBytes,
        totalBytes: updated.totalBytes,
        speedBytesPerSec: 0,
        etaSeconds: null,
        supportsRange: updated.supportsRange,
        errorMessage: null
      });
    }
    this.schedule();
    return updated;
  }

  public async cancel(downloadId: string): Promise<DownloadItem | null> {
    const item = this.downloadRepo.getById(downloadId);
    if (!item) return null;

    const active = this.activeTasks.get(downloadId);
    if (active) {
      active.intent = 'cancelled';
      active.controller.abort();
      await active.promise;
      return this.downloadRepo.getById(downloadId);
    }

    await this.storage.removeTempFile(item.tempPath);
    const updated = this.downloadRepo.updateProgress(downloadId, {
      status: 'cancelled',
      speedBytesPerSec: 0,
      etaSeconds: null,
      tempPath: null
    });
    if (updated) {
      this.emitProgress({
        downloadId,
        status: 'cancelled',
        progressPercent: updated.progressPercent,
        downloadedBytes: updated.downloadedBytes,
        totalBytes: updated.totalBytes,
        speedBytesPerSec: 0,
        etaSeconds: null,
        supportsRange: updated.supportsRange,
        errorMessage: null
      });
    }
    return updated;
  }

  public retry(downloadId: string): DownloadItem | null {
    const item = this.downloadRepo.getById(downloadId);
    if (!item) return null;
    if (item.status !== 'failed' && item.status !== 'cancelled') return item;

    const updated = this.downloadRepo.incrementRetry(downloadId);
    this.schedule();
    return updated;
  }

  public setPriority(downloadId: string, priority: number): DownloadItem | null {
    return this.downloadRepo.setPriority(downloadId, priority);
  }

  public moveToQueue(downloadId: string, queueId: string): DownloadItem | null {
    const updated = this.downloadRepo.moveToQueue(downloadId, queueId);
    this.schedule();
    return updated;
  }

  public async removeHistory(downloadId: string): Promise<boolean> {
    const item = this.downloadRepo.getById(downloadId);
    if (!item) return false;
    if (this.activeTasks.has(downloadId) || item.status === 'downloading') {
      await this.cancel(downloadId);
    } else if (item.status !== 'completed') {
      await this.storage.removeTempFile(item.tempPath);
    }
    return this.downloadRepo.remove(downloadId);
  }

  public clearFinished(): number {
    return this.downloadRepo.clearFinished();
  }

  public async enqueuePlaylistAvailableMedia(
    playlistId: string,
    queueId = 'default'
  ): Promise<PlaylistDownloadSummary> {
    const detail = this.playlistRepo.getById(playlistId);
    if (!detail) {
      throw new Error('Playlist not found.');
    }

    let skippedYouTubeOnly = 0;
    let skippedAlreadyOffline = 0;
    let skippedDuplicate = 0;
    const queuedItems: DownloadItem[] = [];
    const errors: Array<{ videoId: string; title: string; message: string }> = [];

    for (const item of detail.items) {
      const video = item.video;
      if (video.availability === 'available_offline') {
        skippedAlreadyOffline += 1;
        continue;
      }
      if (!video.authorizedMediaUrl) {
        skippedYouTubeOnly += 1;
        continue;
      }
      try {
        const queued = await this.enqueue({
          sourceUrl: video.authorizedMediaUrl,
          videoId: video.id,
          queueId,
          title: video.title
        });
        queuedItems.push(queued);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to queue download.';
        if (msg.startsWith('DUPLICATE_DOWNLOAD:')) {
          skippedDuplicate += 1;
        } else {
          errors.push({ videoId: video.id, title: video.title, message: msg });
        }
      }
    }

    return {
      playlistId,
      queuedCount: queuedItems.length,
      skippedYouTubeOnly,
      skippedAlreadyOffline,
      skippedDuplicate,
      errors,
      queuedItems
    };
  }

  public getPlaylistDownloadProgress(playlistId: string): PlaylistDownloadProgress {
    const detail = this.playlistRepo.getById(playlistId);
    if (!detail) {
      return {
        playlistId,
        eligibleCount: 0,
        offlineCount: 0,
        activeCount: 0,
        queuedCount: 0,
        completedCount: 0,
        failedCount: 0,
        overallPercent: 0
      };
    }

    const videoIds = detail.items.map((i) => i.videoId);
    const downloads = this.downloadRepo.listByVideoIds(videoIds);
    const latestByVideo = new Map<string, DownloadItem>();
    for (const d of downloads) {
      if (!latestByVideo.has(d.videoId)) latestByVideo.set(d.videoId, d);
    }

    let eligibleCount = 0;
    let offlineCount = 0;
    let activeCount = 0;
    let queuedCount = 0;
    let completedCount = 0;
    let failedCount = 0;
    let percentSum = 0;

    for (const item of detail.items) {
      const v = item.video;
      const isOffline = v.availability === 'available_offline';
      const hasAuthUrl = Boolean(v.authorizedMediaUrl);
      if (isOffline) offlineCount += 1;
      if (hasAuthUrl || isOffline) {
        eligibleCount += 1;
        if (isOffline) {
          percentSum += 100;
        } else {
          const dl = latestByVideo.get(v.id);
          if (dl) percentSum += dl.progressPercent;
        }
      }

      const dl = latestByVideo.get(v.id);
      if (dl?.status === 'downloading') activeCount += 1;
      else if (dl?.status === 'queued') queuedCount += 1;
      else if (dl?.status === 'completed') completedCount += 1;
      else if (dl?.status === 'failed') failedCount += 1;
    }

    return {
      playlistId,
      eligibleCount,
      offlineCount,
      activeCount,
      queuedCount,
      completedCount,
      failedCount,
      overallPercent: eligibleCount > 0 ? Math.round(percentSum / eligibleCount) : 0
    };
  }

  public schedule(): void {
    if (this.isScheduling || this.isShuttingDown) return;
    this.isScheduling = true;
    try {
      const runnable = this.queueService.pickRunnable(new Set(this.activeTasks.keys()));
      for (const item of runnable) {
        const controller = new AbortController();
        const task: ActiveTask = {
          controller,
          intent: 'running',
          resumeRequested: false,
          promise: Promise.resolve()
        };
        this.activeTasks.set(item.id, task);
        task.promise = this.startItem(item, task);
      }
    } finally {
      this.isScheduling = false;
    }
  }

  public shutdown(): void {
    this.isShuttingDown = true;
    for (const task of this.activeTasks.values()) {
      task.intent = 'paused';
      task.controller.abort();
    }
  }

  public async shutdownAsync(timeoutMs = 5000): Promise<void> {
    void timeoutMs;
    this.shutdown();
    const pending = Array.from(this.activeTasks.values()).map((t) => t.promise);
    if (pending.length === 0) return;
    // The database must stay open until every aborted request has flushed its .part
    // file and recorded the paused state. A timeout followed by DB close races that work.
    await Promise.allSettled(pending);
  }

  private getIntent(task: ActiveTask): ActiveTask['intent'] {
    return task.intent;
  }

  private assertNotInterrupted(task: ActiveTask): void {
    if (
      this.isShuttingDown ||
      this.getIntent(task) !== 'running' ||
      task.controller.signal.aborted
    ) {
      throw new DOMException('Download interrupted', 'AbortError');
    }
  }

  private async startItem(item: DownloadItem, task: ActiveTask): Promise<void> {
    if (this.isShuttingDown || task.intent !== 'running') {
      this.activeTasks.delete(item.id);
      return;
    }

    const provider = this.providerRegistry.resolve(item.sourceUrl);
    if (!provider || provider.id === 'youtube') {
      this.downloadRepo.updateProgress(item.id, {
        status: 'failed',
        errorCode: 'UNSUPPORTED_PROVIDER',
        errorMessage: 'Source URL is not eligible for direct authorized download.'
      });
      this.activeTasks.delete(item.id);
      return;
    }

    const { controller } = task;
    let observedSupportsRange = item.supportsRange;

    const tempPath =
      item.tempPath ||
      this.storage.createTempPath(item.id, item.fileName ?? `${item.videoTitle}.mp4`);
    const resumeFromBytes = await this.storage.getFileSize(tempPath);

    if (this.isShuttingDown || this.getIntent(task) !== 'running') {
      this.activeTasks.delete(item.id);
      const intent = this.getIntent(task);
      if (intent === 'cancelled') {
        await this.storage.removeTempFile(tempPath);
        this.downloadRepo.updateProgress(item.id, {
          status: 'cancelled',
          speedBytesPerSec: 0,
          etaSeconds: null,
          tempPath: null
        });
      } else if (intent === 'paused' || this.isShuttingDown) {
        this.downloadRepo.updateProgress(item.id, {
          status: 'paused',
          downloadedBytes: resumeFromBytes,
          speedBytesPerSec: 0,
          etaSeconds: null,
          tempPath: resumeFromBytes > 0 ? tempPath : null
        });
      }
      return;
    }

    this.downloadRepo.updateProgress(item.id, {
      status: 'downloading',
      tempPath,
      downloadedBytes: resumeFromBytes,
      speedBytesPerSec: 0,
      etaSeconds: null,
      errorCode: null,
      errorMessage: null
    });

    this.emitProgress({
      downloadId: item.id,
      status: 'downloading',
      progressPercent: item.progressPercent,
      downloadedBytes: resumeFromBytes,
      totalBytes: item.totalBytes,
      speedBytesPerSec: 0,
      etaSeconds: null,
      supportsRange: observedSupportsRange,
      errorMessage: null
    });

    try {
      const result = await provider.download({
        downloadId: item.id,
        url: item.sourceUrl,
        tempPath,
        resumeFromBytes,
        expectedEtag: item.etag,
        expectedTotalBytes: item.totalBytes,
        signal: controller.signal,
        onDiskSpaceCheck: (requiredBytes) => this.storage.checkAvailableSpace(requiredBytes),
        onProgress: (snap) => {
          observedSupportsRange = snap.supportsRange;
          if (this.isShuttingDown || task.intent !== 'running') return;
          this.downloadRepo.updateProgress(item.id, {
            progressPercent: snap.progressPercent,
            downloadedBytes: snap.downloadedBytes,
            totalBytes: snap.totalBytes,
            speedBytesPerSec: snap.speedBytesPerSec,
            etaSeconds: snap.etaSeconds,
            supportsRange: snap.supportsRange,
            etag: snap.etag,
            mimeType: snap.mimeType,
            fileName: snap.fileName
          });
          this.emitProgress({
            downloadId: item.id,
            status: 'downloading',
            progressPercent: snap.progressPercent,
            downloadedBytes: snap.downloadedBytes,
            totalBytes: snap.totalBytes,
            speedBytesPerSec: snap.speedBytesPerSec,
            etaSeconds: snap.etaSeconds,
            supportsRange: snap.supportsRange,
            errorMessage: null
          });
        }
      });

      observedSupportsRange = result.supportsRange;

      // Guard against pause/cancel/shutdown accepted just as the stream ended
      this.assertNotInterrupted(task);

      const archive = result.mimeType === 'application/zip';
      if (archive) {
        const handle = await open(tempPath, 'r');
        try {
          const magic = Buffer.alloc(4);
          await handle.read(magic, 0, 4, 0);
          if (magic.readUInt32LE(0) !== 0x04034b50)
            throw new DownloadError('INVALID_ZIP', 'The file has no ZIP header.');
        } finally {
          await handle.close();
        }
      }
      // Compute SHA-256 integrity hash
      const actualSha256 = await this.storage.computeSha256(tempPath);

      // Guard again after async hashing
      this.assertNotInterrupted(task);

      if (item.expectedSha256 && actualSha256.toLowerCase() !== item.expectedSha256.toLowerCase()) {
        throw new DownloadError(
          'INTEGRITY_MISMATCH',
          `Integrity check failed (SHA-256 mismatch). Expected ${item.expectedSha256.slice(0, 12)}..., got ${actualSha256.slice(0, 12)}...`,
          false
        );
      }

      // Final guard immediately before atomic move & DB completion
      this.assertNotInterrupted(task);

      // Atomic finalization into managed media folder
      const destinationPath = this.storage.createDestinationPath(result.fileName, item.id);
      const finalSize = await this.storage.finalizeAtomic(tempPath, destinationPath);

      // Archives stay in Download Center. Never extract them or pass them to the player.
      if (!archive) {
        // Register in existing media_files table without duplicating video records
        const existingMedia = this.mediaRepo.getByVideoId(item.videoId);
        if (existingMedia) {
          this.mediaRepo.updateLocation(
            existingMedia.id,
            destinationPath,
            result.fileName,
            finalSize,
            result.mimeType,
            'managed_copy'
          );
        } else {
          this.mediaRepo.create({
            videoId: item.videoId,
            storageMode: 'managed_copy',
            filePath: destinationPath,
            originalFileName: result.fileName,
            fileSizeBytes: finalSize,
            mimeType: result.mimeType,
            availability: 'available'
          });
        }
      }

      const completedAt = new Date().toISOString();
      this.downloadRepo.updateProgress(item.id, {
        status: 'completed',
        progressPercent: 100,
        downloadedBytes: finalSize,
        totalBytes: finalSize,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        actualSha256,
        destinationPath,
        tempPath: null,
        mimeType: result.mimeType,
        fileName: result.fileName,
        completedAt
      });

      this.emitProgress({
        downloadId: item.id,
        status: 'completed',
        progressPercent: 100,
        downloadedBytes: finalSize,
        totalBytes: finalSize,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        supportsRange: result.supportsRange,
        errorMessage: null
      });

      this.logger.info(`Completed authorized download: ${result.fileName} (${finalSize} bytes)`);
    } catch (err) {
      const intent = this.getIntent(task);
      if (intent === 'paused' || this.isShuttingDown) {
        const savedSize = await this.storage.getFileSize(tempPath);
        const latest = this.downloadRepo.getById(item.id);
        const total = latest?.totalBytes ?? item.totalBytes;
        this.downloadRepo.updateProgress(item.id, {
          status: 'paused',
          downloadedBytes: savedSize,
          progressPercent:
            total && total > 0
              ? Math.min(100, Math.round((savedSize / total) * 1000) / 10)
              : item.progressPercent,
          speedBytesPerSec: 0,
          etaSeconds: null,
          tempPath: savedSize > 0 ? tempPath : null
        });
        if (!this.isShuttingDown) {
          this.emitProgress({
            downloadId: item.id,
            status: 'paused',
            progressPercent:
              total && total > 0
                ? Math.min(100, Math.round((savedSize / total) * 1000) / 10)
                : item.progressPercent,
            downloadedBytes: savedSize,
            totalBytes: total,
            speedBytesPerSec: 0,
            etaSeconds: null,
            supportsRange: observedSupportsRange,
            errorMessage: null
          });
        }
      } else if (intent === 'cancelled') {
        await this.storage.removeTempFile(tempPath);
        this.downloadRepo.updateProgress(item.id, {
          status: 'cancelled',
          progressPercent: 0,
          downloadedBytes: 0,
          speedBytesPerSec: 0,
          etaSeconds: null,
          tempPath: null
        });
        this.emitProgress({
          downloadId: item.id,
          status: 'cancelled',
          progressPercent: 0,
          downloadedBytes: 0,
          totalBytes: item.totalBytes,
          speedBytesPerSec: 0,
          etaSeconds: null,
          supportsRange: observedSupportsRange,
          errorMessage: null
        });
      } else {
        const message = err instanceof Error ? err.message : 'Download failed.';
        const code = err instanceof DownloadError ? err.code : 'DOWNLOAD_FAILED';
        const savedSize = await this.storage.getFileSize(tempPath);
        const keepResumableTemp =
          err instanceof DownloadError
            ? err.resumable && observedSupportsRange && savedSize > 0
            : observedSupportsRange && savedSize > 0;

        if (!keepResumableTemp) {
          await this.storage.removeTempFile(tempPath);
        }

        const latest = this.downloadRepo.getById(item.id);
        const total = latest?.totalBytes ?? item.totalBytes;
        const retainedBytes = keepResumableTemp ? savedSize : 0;
        const retainedPercent =
          keepResumableTemp && total && total > 0
            ? Math.min(100, Math.round((savedSize / total) * 1000) / 10)
            : 0;

        this.logger.error(`Download failed (${item.id}) [${code}]: ${message}`);
        this.downloadRepo.updateProgress(item.id, {
          status: 'failed',
          progressPercent: retainedPercent,
          downloadedBytes: retainedBytes,
          speedBytesPerSec: 0,
          etaSeconds: null,
          tempPath: keepResumableTemp ? tempPath : null,
          errorCode: code,
          errorMessage: message
        });
        this.emitProgress({
          downloadId: item.id,
          status: 'failed',
          progressPercent: retainedPercent,
          downloadedBytes: retainedBytes,
          totalBytes: total,
          speedBytesPerSec: 0,
          etaSeconds: null,
          supportsRange: observedSupportsRange,
          errorMessage: message
        });
      }
    } finally {
      this.activeTasks.delete(item.id);
      if (
        task.resumeRequested &&
        !this.isShuttingDown &&
        this.downloadRepo.getById(item.id)?.status === 'paused'
      ) {
        const resumed = this.downloadRepo.updateProgress(item.id, {
          status: 'queued',
          speedBytesPerSec: 0,
          etaSeconds: null,
          errorCode: null,
          errorMessage: null
        });
        if (resumed) {
          this.emitProgress({
            downloadId: item.id,
            status: 'queued',
            progressPercent: resumed.progressPercent,
            downloadedBytes: resumed.downloadedBytes,
            totalBytes: resumed.totalBytes,
            speedBytesPerSec: 0,
            etaSeconds: null,
            supportsRange: resumed.supportsRange,
            errorMessage: null
          });
        }
      }
      if (!this.isShuttingDown) {
        this.schedule();
      }
    }
  }
}
