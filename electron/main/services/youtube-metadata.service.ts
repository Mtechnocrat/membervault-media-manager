import type { YouTubeMetadataResult } from '@shared/types';

function parseIsoDuration(duration?: string): number | null {
  if (!duration) return null;
  const match = duration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

interface YouTubeApiVideoResponse {
  items?: Array<{
    snippet?: {
      title?: string;
      channelTitle?: string;
      description?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
    contentDetails?: {
      duration?: string;
    };
  }>;
}

/**
 * Retrieves permitted public metadata via the official YouTube Data API v3.
 * Never scrapes YouTube pages, never sends cookies, and never retrieves media streams.
 */
export async function fetchPublicYouTubeMetadata(
  videoId: string,
  apiKey: string
): Promise<YouTubeMetadataResult> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    throw new Error('Invalid YouTube video ID.');
  }
  const key = apiKey.trim();
  if (!key) {
    throw new Error('No YouTube Data API key configured in Settings.');
  }

  const endpoint = new URL('https://www.googleapis.com/youtube/v3/videos');
  endpoint.searchParams.set('part', 'snippet,contentDetails');
  endpoint.searchParams.set('id', videoId);
  endpoint.searchParams.set('key', key);

  const response = await fetch(endpoint.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(`YouTube Data API returned HTTP ${response.status}. Check your API key and quota.`);
  }

  const data = (await response.json()) as YouTubeApiVideoResponse;
  const item = data.items?.[0];
  if (!item?.snippet) {
    throw new Error(
      'No public metadata returned for this video. Members-only or private videos require manual metadata entry.'
    );
  }

  const thumb =
    item.snippet.thumbnails?.high?.url ??
    item.snippet.thumbnails?.medium?.url ??
    item.snippet.thumbnails?.default?.url ??
    null;

  return {
    title: item.snippet.title ?? '',
    channelName: item.snippet.channelTitle ?? '',
    description: item.snippet.description ?? '',
    durationSeconds: parseIsoDuration(item.contentDetails?.duration),
    thumbnailUrl: thumb && thumb.startsWith('https://') ? thumb : null
  };
}
