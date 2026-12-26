import fs from 'fs';
import path from 'path';

export interface AppPaths {
  dataDir: string;
  databaseDir: string;
  databaseFile: string;
  mediaDir: string;
  thumbnailsDir: string;
  subtitlesDir: string;
  backupsDir: string;
  logsDir: string;
}

export const SUPPORTED_VIDEO_EXTENSIONS: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska'
};

export const BROWSER_LIKELY_PLAYABLE_EXTENSIONS = new Set(['.mp4', '.m4v', '.webm', '.ogg', '.ogv']);

export const SUPPORTED_SUBTITLE_EXTENSIONS = new Set(['.vtt', '.srt']);

export function initAppPaths(userDataDir: string): AppPaths {
  const paths: AppPaths = {
    dataDir: userDataDir,
    databaseDir: path.join(userDataDir, 'database'),
    databaseFile: path.join(userDataDir, 'database', 'membervault.sqlite'),
    mediaDir: path.join(userDataDir, 'media'),
    thumbnailsDir: path.join(userDataDir, 'thumbnails'),
    subtitlesDir: path.join(userDataDir, 'subtitles'),
    backupsDir: path.join(userDataDir, 'backups'),
    logsDir: path.join(userDataDir, 'logs')
  };

  for (const dir of [
    paths.dataDir,
    paths.databaseDir,
    paths.mediaDir,
    paths.thumbnailsDir,
    paths.subtitlesDir,
    paths.backupsDir,
    paths.logsDir
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return paths;
}

export function getMimeTypeForFile(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return SUPPORTED_VIDEO_EXTENSIONS[ext] ?? 'application/octet-stream';
}

export function isSupportedVideoExtension(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ext in SUPPORTED_VIDEO_EXTENSIONS;
}

export function isPathInsideDir(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  const relative = path.relative(resolvedBase, resolvedTarget);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

export async function getDirectorySize(
  dirPath: string
): Promise<{ bytes: number; fileCount: number }> {
  let bytes = 0;
  let fileCount = 0;

  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        const sub = await getDirectorySize(fullPath);
        bytes += sub.bytes;
        fileCount += sub.fileCount;
      } else if (entry.isFile()) {
        const stat = await fs.promises.stat(fullPath);
        bytes += stat.size;
        fileCount += 1;
      }
    }
  } catch {
    return { bytes: 0, fileCount: 0 };
  }

  return { bytes, fileCount };
}
