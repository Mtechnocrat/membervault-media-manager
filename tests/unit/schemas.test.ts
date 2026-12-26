import { describe, expect, it } from 'vitest';
import {
  createVideoSchema,
  nonEmptyIdSchema,
  updateSettingsSchema,
  libraryExportPayloadSchema
} from '@shared/schemas';

describe('IPC Zod validation schemas', () => {
  it('validates a members-only YouTube link creation request', () => {
    const res = createVideoSchema.safeParse({
      sourceType: 'youtube',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Deep Dive Lesson',
      visibility: 'members_only',
      tags: ['architecture', 'notes']
    });
    expect(res.success).toBe(true);
  });

  it('rejects YouTube records without a valid YouTube URL', () => {
    const missingUrl = createVideoSchema.safeParse({
      sourceType: 'youtube',
      title: 'Missing URL'
    });
    expect(missingUrl.success).toBe(false);

    const badUrl = createVideoSchema.safeParse({
      sourceType: 'youtube',
      url: 'https://vimeo.com/123456',
      title: 'Wrong Host'
    });
    expect(badUrl.success).toBe(false);
  });

  it('rejects path traversal strings in record IDs', () => {
    expect(nonEmptyIdSchema.safeParse('../../etc/passwd').success).toBe(false);
    expect(nonEmptyIdSchema.safeParse('valid_id-123').success).toBe(true);
  });

  it('enforces safe playback speed and completion threshold bounds', () => {
    expect(updateSettingsSchema.safeParse({ defaultPlaybackSpeed: 1.5 }).success).toBe(true);
    expect(updateSettingsSchema.safeParse({ defaultPlaybackSpeed: 10 }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ completionThresholdPercent: 20 }).success).toBe(false);
  });

  it('rejects unsupported JSON export schema versions', () => {
    const bad = libraryExportPayloadSchema.safeParse({
      schemaVersion: 99,
      app: 'MemberVault',
      exportedAt: new Date().toISOString(),
      videos: [],
      playlists: [],
      notes: [],
      bookmarks: [],
      progress: []
    });
    expect(bad.success).toBe(false);
  });
});
