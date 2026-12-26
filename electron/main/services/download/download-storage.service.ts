import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { sanitizeFilename } from '@shared/youtube';
import { isPathInsideDir } from '../../utils/paths';

export interface DownloadStorageOptions {
  getAvailableBytes?: (dirPath: string) => Promise<number>;
}

export class DownloadStorageService {
  private readonly getAvailableBytes?: (dirPath: string) => Promise<number>;

  constructor(
    private readonly getManagedMediaDir: () => string,
    options: DownloadStorageOptions = {}
  ) {
    this.getAvailableBytes = options.getAvailableBytes;
  }

  public getTempDir(): string {
    const dir = path.join(this.getManagedMediaDir(), '.downloads-temp');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  public createTempPath(downloadId: string, fileName: string): string {
    const safeBase = sanitizeFilename(fileName);
    return path.join(this.getTempDir(), `${downloadId}-${safeBase}.part`);
  }

  public createDestinationPath(fileName: string, downloadId: string): string {
    const managedDir = this.getManagedMediaDir();
    fs.mkdirSync(managedDir, { recursive: true });

    const ext = path.extname(fileName).toLowerCase() || '.mp4';
    const base = sanitizeFilename(path.basename(fileName, ext));
    let candidate = path.join(managedDir, `${base}${ext}`);

    // Never overwrite an existing media file
    if (fs.existsSync(candidate)) {
      candidate = path.join(managedDir, `${base}-${downloadId.slice(0, 8)}${ext}`);
    }
    return candidate;
  }

  public async getFileSize(filePath: string | null): Promise<number> {
    if (!filePath) return 0;
    try {
      const stat = await fs.promises.stat(filePath);
      return stat.isFile() ? stat.size : 0;
    } catch {
      return 0;
    }
  }

  public tempFileExists(tempPath: string | null): boolean {
    if (!tempPath) return false;
    return fs.existsSync(tempPath);
  }

  public async checkAvailableSpace(requiredBytes: number): Promise<void> {
    const managedDir = this.getManagedMediaDir();
    await fs.promises.mkdir(managedDir, { recursive: true });
    // Keep a 50 MB buffer for database/WAL safety
    const cushion = 50 * 1024 * 1024;
    if (this.getAvailableBytes) {
      const available = await this.getAvailableBytes(managedDir);
      if (requiredBytes > 0 && available < requiredBytes + cushion) {
        throw new Error(
          `Insufficient disk space. Need ${Math.ceil((requiredBytes + cushion) / (1024 * 1024))} MB free in the managed media folder.`
        );
      }
      return;
    }
    try {
      const statfs = await fs.promises.statfs(managedDir);
      const available = Number(statfs.bavail) * Number(statfs.bsize);
      if (requiredBytes > 0 && available < requiredBytes + cushion) {
        throw new Error(
          `Insufficient disk space. Need ${Math.ceil((requiredBytes + cushion) / (1024 * 1024))} MB free in the managed media folder.`
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Insufficient disk space')) {
        throw err;
      }
      // Filesystem may not support statfs; allow download to proceed.
    }
  }

  public async computeSha256(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(hash.digest('hex')));
    });
  }

  /**
   * Atomically moves the completed temporary file into managed media storage.
   * Never overwrites an existing file.
   */
  public async finalizeAtomic(tempPath: string, destinationPath: string): Promise<number> {
    const managedDir = this.getManagedMediaDir();
    const tempDir = this.getTempDir();
    if (!isPathInsideDir(tempPath, tempDir)) {
      throw new Error('Invalid temporary file path.');
    }
    if (!isPathInsideDir(destinationPath, managedDir)) {
      throw new Error('Invalid destination path outside managed media folder.');
    }
    await fs.promises.mkdir(path.dirname(destinationPath), { recursive: true });
    try {
      await fs.promises.rename(tempPath, destinationPath);
    } catch (err) {
      // Cross-device fallback (EXDEV): copy + verify size + unlink temp
      if ((err as NodeJS.ErrnoException).code === 'EXDEV') {
        const srcStat = await fs.promises.stat(tempPath);
        await fs.promises.copyFile(tempPath, destinationPath);
        const dstStat = await fs.promises.stat(destinationPath);
        if (dstStat.size !== srcStat.size) {
          await fs.promises.unlink(destinationPath).catch(() => {});
          throw new Error('Atomic finalization failed: file size mismatch after move.');
        }
        await fs.promises.unlink(tempPath).catch(() => {});
      } else {
        throw err;
      }
    }
    const finalStat = await fs.promises.stat(destinationPath);
    return finalStat.size;
  }

  /**
   * Deletes ONLY temporary .part files inside the dedicated temp folder.
   */
  public async removeTempFile(tempPath: string | null): Promise<void> {
    if (!tempPath) return;
    const tempDir = this.getTempDir();
    if (!isPathInsideDir(tempPath, tempDir)) return;
    try {
      if (fs.existsSync(tempPath)) {
        await fs.promises.unlink(tempPath);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
