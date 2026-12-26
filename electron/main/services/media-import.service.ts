import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  ImportMediaRequest,
  MediaFile,
  PickedMediaFile,
  StorageMode,
  StorageStats
} from '@shared/types';
import { sanitizeFilename } from '@shared/youtube';
import type { MediaRepository } from '../database/repositories/media.repository';
import type { VideoRepository } from '../database/repositories/video.repository';
import {
  type AppPaths,
  getDirectorySize,
  getMimeTypeForFile,
  isPathInsideDir,
  isSupportedVideoExtension
} from '../utils/paths';
import type { Logger } from './logger.service';

export class MediaImportService {
  constructor(
    private readonly mediaRepo: MediaRepository,
    private readonly videoRepo: VideoRepository,
    private readonly paths: AppPaths,
    private readonly getManagedMediaDir: () => string,
    private readonly logger: Logger
  ) {}

  public async inspectFile(filePath: string): Promise<PickedMediaFile> {
    const resolved = path.resolve(filePath);
    const stat = await fs.promises.stat(resolved);
    if (!stat.isFile()) {
      throw new Error('The selected path is not a readable file.');
    }
    const fileName = path.basename(resolved);
    const ext = path.extname(resolved).toLowerCase();
    return {
      filePath: resolved,
      fileName,
      fileSizeBytes: stat.size,
      mimeType: getMimeTypeForFile(resolved),
      extension: ext,
      isSupported: isSupportedVideoExtension(resolved)
    };
  }

  private async checkDiskSpace(destDir: string, requiredBytes: number): Promise<void> {
    try {
      const statfs = await fs.promises.statfs(destDir);
      const availableBytes = Number(statfs.bavail) * Number(statfs.bsize);
      // Leave a 50MB cushion
      if (availableBytes < requiredBytes + 50 * 1024 * 1024) {
        throw new Error(
          'Insufficient disk space in the managed media folder to copy this file.'
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Insufficient disk space')) {
        throw err;
      }
      // If statfs is unsupported on the filesystem, continue cautiously.
    }
  }

  private async copyIntoManagedFolder(sourcePath: string, managedDir: string): Promise<{
    destPath: string;
    fileSizeBytes: number;
  }> {
    await fs.promises.mkdir(managedDir, { recursive: true });
    const sourceStat = await fs.promises.stat(sourcePath);
    await this.checkDiskSpace(managedDir, sourceStat.size);

    const ext = path.extname(sourcePath).toLowerCase();
    const base = sanitizeFilename(path.basename(sourcePath, ext));
    const uniqueName = `${base}-${crypto.randomUUID().slice(0, 8)}${ext}`;
    const destPath = path.join(managedDir, uniqueName);
    const tempPath = `${destPath}.part`;

    try {
      await fs.promises.copyFile(sourcePath, tempPath);
      const tempStat = await fs.promises.stat(tempPath);
      if (tempStat.size !== sourceStat.size) {
        throw new Error('Copied file size verification failed. Original file was not modified.');
      }
      await fs.promises.rename(tempPath, destPath);
      return { destPath, fileSizeBytes: tempStat.size };
    } catch (err) {
      try {
        if (fs.existsSync(tempPath)) {
          await fs.promises.unlink(tempPath);
        }
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    }
  }

  public async importMedia(
    sourcePath: string,
    request: Omit<ImportMediaRequest, 'filePath'>
  ): Promise<{ mediaFile: MediaFile; videoId: string }> {
    const inspected = await this.inspectFile(sourcePath);
    if (!inspected.isSupported) {
      throw new Error(
        `Unsupported file type (${inspected.extension || 'unknown'}). Choose MP4, M4V, WebM, OGG, MOV, or MKV.`
      );
    }

    const managedDir = this.getManagedMediaDir();
    let finalPath = inspected.filePath;
    let finalSize = inspected.fileSizeBytes;

    if (request.storageMode === 'managed_copy') {
      const copied = await this.copyIntoManagedFolder(inspected.filePath, managedDir);
      finalPath = copied.destPath;
      finalSize = copied.fileSizeBytes;
      this.logger.info(`Copied local media into managed storage: ${path.basename(finalPath)}`);
    } else {
      this.logger.info(`Referenced external local media: ${inspected.fileName}`);
    }

    let videoId = request.videoId;
    if (videoId) {
      const existingVideo = this.videoRepo.getById(videoId);
      if (!existingVideo) {
        throw new Error('The target video record could not be found.');
      }
    } else {
      const fallbackTitle = path.basename(inspected.fileName, inspected.extension);
      const created = this.videoRepo.create({
        sourceType: 'local',
        title: request.title?.trim() || fallbackTitle,
        channelName: request.channelName?.trim() || null,
        description: request.description?.trim() || null,
        visibility: 'unknown',
        playlistIds: request.playlistIds,
        tags: request.tags
      });
      videoId = created.id;
    }

    const mediaFile = this.mediaRepo.create({
      videoId,
      storageMode: request.storageMode,
      filePath: finalPath,
      originalFileName: inspected.fileName,
      fileSizeBytes: finalSize,
      mimeType: inspected.mimeType,
      availability: 'available'
    });

    return { mediaFile, videoId };
  }

  public async relocateMedia(
    mediaId: string,
    newFilePath: string,
    copyToManaged: boolean
  ): Promise<MediaFile> {
    const existing = this.mediaRepo.getById(mediaId);
    if (!existing) {
      throw new Error('Media record not found.');
    }

    const inspected = await this.inspectFile(newFilePath);
    if (!inspected.isSupported) {
      throw new Error(
        `Unsupported file type (${inspected.extension || 'unknown'}). Choose a supported video file.`
      );
    }

    let finalPath = inspected.filePath;
    let finalSize = inspected.fileSizeBytes;
    let storageMode: StorageMode = 'external_reference';

    if (copyToManaged) {
      const copied = await this.copyIntoManagedFolder(
        inspected.filePath,
        this.getManagedMediaDir()
      );
      finalPath = copied.destPath;
      finalSize = copied.fileSizeBytes;
      storageMode = 'managed_copy';
    }

    const updated = this.mediaRepo.updateLocation(
      mediaId,
      finalPath,
      inspected.fileName,
      finalSize,
      inspected.mimeType,
      storageMode
    );
    if (!updated) throw new Error('Failed to update media file record.');
    return updated;
  }

  public async attachSubtitle(mediaId: string, sourceSubtitlePath: string): Promise<MediaFile> {
    const existing = this.mediaRepo.getById(mediaId);
    if (!existing) throw new Error('Media record not found.');

    const ext = path.extname(sourceSubtitlePath).toLowerCase();
    if (ext !== '.srt' && ext !== '.vtt') {
      throw new Error('Subtitle file must be .srt or .vtt.');
    }

    await fs.promises.mkdir(this.paths.subtitlesDir, { recursive: true });
    const destName = `${mediaId}-${sanitizeFilename(path.basename(sourceSubtitlePath, ext))}${ext}`;
    const destPath = path.join(this.paths.subtitlesDir, destName);
    await fs.promises.copyFile(sourceSubtitlePath, destPath);

    const updated = this.mediaRepo.updateSubtitle(mediaId, destPath);
    if (!updated) throw new Error('Failed to save subtitle association.');
    return updated;
  }

  public async removeSubtitle(mediaId: string): Promise<MediaFile> {
    const existing = this.mediaRepo.getById(mediaId);
    if (!existing) throw new Error('Media record not found.');

    if (
      existing.subtitlePath &&
      isPathInsideDir(existing.subtitlePath, this.paths.subtitlesDir) &&
      fs.existsSync(existing.subtitlePath)
    ) {
      try {
        await fs.promises.unlink(existing.subtitlePath);
      } catch {
        // Ignore cleanup failure
      }
    }

    const updated = this.mediaRepo.updateSubtitle(mediaId, null);
    if (!updated) throw new Error('Failed to remove subtitle association.');
    return updated;
  }

  public async deleteManagedCopy(mediaId: string): Promise<boolean> {
    const existing = this.mediaRepo.getById(mediaId);
    if (!existing) throw new Error('Media record not found.');

    if (existing.storageMode !== 'managed_copy') {
      throw new Error(
        'Refusing to delete an externally referenced file. Use Remove Reference instead.'
      );
    }

    const managedDir = this.getManagedMediaDir();
    if (!isPathInsideDir(existing.filePath, managedDir) && !isPathInsideDir(existing.filePath, this.paths.mediaDir)) {
      throw new Error('File is outside the managed media folder and will not be deleted.');
    }

    if (fs.existsSync(existing.filePath)) {
      await fs.promises.unlink(existing.filePath);
      this.logger.info(`Deleted managed media copy: ${existing.originalFileName}`);
    }

    if (
      existing.subtitlePath &&
      isPathInsideDir(existing.subtitlePath, this.paths.subtitlesDir) &&
      fs.existsSync(existing.subtitlePath)
    ) {
      await fs.promises.unlink(existing.subtitlePath);
    }

    return this.mediaRepo.remove(mediaId);
  }

  public verifyAllMediaFiles(): { available: number; missing: number } {
    const all = this.mediaRepo.listAll();
    let available = 0;
    let missing = 0;

    for (const item of all) {
      const exists = fs.existsSync(item.filePath);
      const nextStatus = exists ? 'available' : 'missing';
      if (item.availability !== nextStatus) {
        this.mediaRepo.updateAvailability(item.id, nextStatus);
      }
      if (exists) available += 1;
      else missing += 1;
    }

    return { available, missing };
  }

  public async getStorageStats(): Promise<StorageStats> {
    const managedMediaDir = this.getManagedMediaDir();
    const dirInfo = await getDirectorySize(managedMediaDir);
    const all = this.mediaRepo.listAll();

    return {
      managedMediaDir,
      dataDir: this.paths.dataDir,
      logsDir: this.paths.logsDir,
      backupsDir: this.paths.backupsDir,
      managedMediaBytes: dirInfo.bytes,
      managedFileCount: dirInfo.fileCount,
      externalFileCount: all.filter((m) => m.storageMode === 'external_reference').length,
      missingFileCount: all.filter((m) => m.availability === 'missing').length
    };
  }
}
