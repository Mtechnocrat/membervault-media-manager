import { describe, expect, it } from 'vitest';
import { isSafeYouTubeUrl, parseYouTubeUrl, sanitizeFilename } from '@shared/youtube';

describe('YouTube URL validation', () => {
  it('accepts standard HTTPS watch URLs and strips tracking params', () => {
    const res = parseYouTubeUrl(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=tracking123&feature=share'
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.kind).toBe('video');
      expect(res.data.youtubeVideoId).toBe('dQw4w9WgXcQ');
      expect(res.data.canonicalUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }
  });

  it('accepts youtu.be short URLs', () => {
    const res = parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ?t=42');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.youtubeVideoId).toBe('dQw4w9WgXcQ');
      expect(res.data.canonicalUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }
  });

  it('accepts YouTube playlist URLs', () => {
    const res = parseYouTubeUrl('https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.kind).toBe('playlist');
      expect(res.data.youtubePlaylistId).toBe('PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
    }
  });

  it('accepts shorts and live links', () => {
    expect(isSafeYouTubeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(true);
    expect(isSafeYouTubeUrl('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe(true);
  });

  it('rejects non-HTTPS, non-YouTube, javascript:, and file: URLs', () => {
    expect(isSafeYouTubeUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
    expect(isSafeYouTubeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeYouTubeUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeYouTubeUrl('https://evil.example.com/watch?v=dQw4w9WgXcQ')).toBe(false);
    expect(isSafeYouTubeUrl('https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
    expect(isSafeYouTubeUrl('https://www.youtube.com/watch?v=short')).toBe(false);
  });

  it('sanitizes filenames safely', () => {
    expect(sanitizeFilename('../secret:lesson*.mp4')).toBe('secret_lesson_.mp4');
    expect(sanitizeFilename('   my lecture  ')).toBe('my lecture');
    expect(sanitizeFilename('...')).toBe('media');
  });
});
