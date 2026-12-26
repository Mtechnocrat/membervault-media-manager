import type { DownloadProviderId, ProbeUrlResult } from '@shared/types';

export interface ProviderProgressSnapshot {
  downloadedBytes: number;
  totalBytes: number | null;
  progressPercent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  supportsRange: boolean;
  etag: string | null;
  mimeType: string | null;
  fileName: string | null;
}

export interface ProviderDownloadRequest {
  downloadId: string;
  url: string;
  tempPath: string;
  resumeFromBytes: number;
  expectedEtag: string | null;
  expectedTotalBytes?: number | null;
  signal: AbortSignal;
  onProgress: (snapshot: ProviderProgressSnapshot) => void;
  onDiskSpaceCheck: (requiredBytes: number) => Promise<void>;
}

export interface ProviderDownloadResult {
  downloadedBytes: number;
  totalBytes: number | null;
  mimeType: string;
  fileName: string;
  supportsRange: boolean;
  etag: string | null;
}

export interface DownloadProvider {
  readonly id: DownloadProviderId;
  readonly displayName: string;
  canHandle(url: string): boolean;
  probe(url: string): Promise<ProbeUrlResult>;
  download(request: ProviderDownloadRequest): Promise<ProviderDownloadResult>;
}
