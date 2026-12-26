import type { ProbeUrlResult } from '@shared/types';
import { parseYouTubeUrl } from '@shared/youtube';
import type {
  DownloadProvider,
  ProviderDownloadRequest,
  ProviderDownloadResult
} from './download-provider';

/**
 * YouTube-aware provider.
 * Strictly catalogue-only: validates YouTube URLs and identifies video/playlist IDs.
 * Never downloads, scrapes, extracts streams, or bypasses membership/DRM restrictions.
 */
export class YouTubeProvider implements DownloadProvider {
  public readonly id = 'youtube' as const;
  public readonly displayName = 'YouTube (Online only)';

  public canHandle(url: string): boolean {
    return parseYouTubeUrl(url).ok;
  }

  public async probe(url: string): Promise<ProbeUrlResult> {
    const parsed = parseYouTubeUrl(url);
    if (!parsed.ok) {
      return {
        provider: this.id,
        downloadable: false,
        fileName: null,
        mimeType: null,
        totalBytes: null,
        supportsRange: false,
        reason: parsed.error
      };
    }

    return {
      provider: this.id,
      downloadable: false,
      fileName: null,
      mimeType: null,
      totalBytes: null,
      supportsRange: false,
      youtubeVideoId: parsed.data.youtubeVideoId,
      canonicalUrl: parsed.data.canonicalUrl,
      reason:
        'YouTube videos (public and Members-only) cannot be downloaded directly by MemberVault. Open on YouTube in your browser or use YouTube’s official offline viewing feature. If the creator provides a separate direct download link, paste that authorized HTTPS media URL instead.'
    };
  }

  public async download(_request: ProviderDownloadRequest): Promise<ProviderDownloadResult> {
    throw new Error(
      'YOUTUBE_DOWNLOAD_NOT_ALLOWED: YouTube links are online-only. Attach an authorized direct HTTPS media file URL provided by the creator to download offline.'
    );
  }
}
