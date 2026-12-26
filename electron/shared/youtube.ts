const ALLOWED_YOUTUBE_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'youtu.be'
]);

const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_REGEX = /^[A-Za-z0-9_-]{10,64}$/;

export interface ParsedYouTubeUrl {
  kind: 'video' | 'playlist';
  canonicalUrl: string;
  youtubeVideoId: string | null;
  youtubePlaylistId: string | null;
}

export type YouTubeUrlParseResult =
  | { ok: true; data: ParsedYouTubeUrl }
  | { ok: false; error: string };

/**
 * Validates and normalizes an HTTPS YouTube URL.
 * Rejects non-HTTPS schemes, unexpected hostnames, credentials in URLs,
 * and malformed video/playlist identifiers.
 */
export function parseYouTubeUrl(rawUrl: string): YouTubeUrlParseResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a YouTube URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Invalid URL format. Paste a full HTTPS YouTube link such as https://www.youtube.com/watch?v=...'
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Only HTTPS YouTube URLs are accepted.'
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: 'URLs containing credentials are not allowed.'
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return {
      ok: false,
      error: 'URL must be from YouTube (youtube.com, www.youtube.com, m.youtube.com, or youtu.be).'
    };
  }

  // Short URL: https://youtu.be/VIDEO_ID
  if (host === 'youtu.be') {
    const id = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
    if (!VIDEO_ID_REGEX.test(id)) {
      return {
        ok: false,
        error: 'Could not extract a valid 11-character YouTube video ID from the youtu.be link.'
      };
    }
    return {
      ok: true,
      data: {
        kind: 'video',
        canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
        youtubeVideoId: id,
        youtubePlaylistId: null
      }
    };
  }

  // Standard watch URL: https://www.youtube.com/watch?v=VIDEO_ID
  if (parsed.pathname === '/watch') {
    const videoId = parsed.searchParams.get('v') ?? '';
    if (!VIDEO_ID_REGEX.test(videoId)) {
      return {
        ok: false,
        error: 'The watch URL must include a valid 11-character "v" video ID parameter.'
      };
    }
    const listParam = parsed.searchParams.get('list');
    const validList = listParam && PLAYLIST_ID_REGEX.test(listParam) ? listParam : null;
    return {
      ok: true,
      data: {
        kind: 'video',
        canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
        youtubeVideoId: videoId,
        youtubePlaylistId: validList
      }
    };
  }

  // Shorts or live URLs: /shorts/VIDEO_ID or /live/VIDEO_ID or /embed/VIDEO_ID
  const pathMatch = parsed.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
  if (pathMatch) {
    const videoId = pathMatch[1];
    return {
      ok: true,
      data: {
        kind: 'video',
        canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
        youtubeVideoId: videoId,
        youtubePlaylistId: null
      }
    };
  }

  // Playlist URL: https://www.youtube.com/playlist?list=PLAYLIST_ID
  if (parsed.pathname === '/playlist') {
    const playlistId = parsed.searchParams.get('list') ?? '';
    if (!PLAYLIST_ID_REGEX.test(playlistId)) {
      return {
        ok: false,
        error: 'The playlist URL must include a valid "list" parameter.'
      };
    }
    return {
      ok: true,
      data: {
        kind: 'playlist',
        canonicalUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
        youtubeVideoId: null,
        youtubePlaylistId: playlistId
      }
    };
  }

  return {
    ok: false,
    error:
      'Unsupported YouTube URL path. Use a watch link, youtu.be link, shorts/live link, or playlist link.'
  };
}

export function isSafeYouTubeUrl(rawUrl: string): boolean {
  return parseYouTubeUrl(rawUrl).ok;
}

export function sanitizeFilename(name: string): string {
  let withoutControl = '';
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      withoutControl += name[i];
    }
  }
  const cleaned = withoutControl
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[._\s]+/, '');
  return cleaned.slice(0, 120) || 'media';
}
