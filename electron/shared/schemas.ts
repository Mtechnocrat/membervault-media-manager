import { z } from 'zod';
import { parseYouTubeUrl } from './youtube';

export const uuidSchema = z.string().uuid('Invalid record identifier.');
export const nonEmptyIdSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/, 'Invalid ID format.');

export const sourceTypeSchema = z.enum(['youtube', 'local']);
export const visibilitySchema = z.enum(['public', 'members_only', 'unknown']);
export const completionStatusSchema = z.enum(['not_started', 'in_progress', 'completed']);
export const displayAvailabilitySchema = z.enum([
  'online_only',
  'available_offline',
  'missing_file',
  'unknown'
]);
export const storageModeSchema = z.enum(['managed_copy', 'external_reference']);
export const themeModeSchema = z.enum(['system', 'light', 'dark']);

export const safeYouTubeUrlSchema = z.string().max(2048).superRefine((value, ctx) => {
  const result = parseYouTubeUrl(value);
  if (!result.ok) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: result.error
    });
  }
});

export const optionalThumbnailUrlSchema = z
  .string()
  .max(2048)
  .nullable()
  .optional()
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const u = new URL(val);
        return u.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Thumbnail URL must be a valid HTTPS URL.' }
  );

export const videoFiltersSchema = z
  .object({
    search: z.string().max(200).optional(),
    visibility: z.union([visibilitySchema, z.literal('all')]).optional(),
    availability: z.union([displayAvailabilitySchema, z.literal('all')]).optional(),
    completion: z.union([completionStatusSchema, z.literal('all')]).optional(),
    playlistId: z.string().max(128).optional(),
    sortBy: z.enum(['updated_at', 'created_at', 'last_opened_at', 'title']).optional(),
    sortDir: z.enum(['asc', 'desc']).optional()
  })
  .optional();

export const optionalAuthorizedMediaUrlSchema = z
  .string()
  .max(2048)
  .nullable()
  .optional()
  .refine(
    (val) => {
      if (!val || !val.trim()) return true;
      try {
        const u = new URL(val.trim());
        if (u.protocol !== 'https:') return false;
        if (u.username || u.password) return false;
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Authorized media URL must be a valid HTTPS URL without credentials.' }
  );

export const createVideoSchema = z
  .object({
    sourceType: sourceTypeSchema,
    url: z.string().max(2048).nullable().optional(),
    authorizedMediaUrl: optionalAuthorizedMediaUrlSchema,
    title: z.string().trim().min(1, 'Title is required.').max(300),
    channelName: z.string().trim().max(200).nullable().optional(),
    description: z.string().max(10000).nullable().optional(),
    visibility: visibilitySchema.optional(),
    completionStatus: completionStatusSchema.optional(),
    durationSeconds: z.number().int().min(0).max(864000).nullable().optional(),
    thumbnailUrl: optionalThumbnailUrlSchema,
    tags: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
    playlistIds: z.array(nonEmptyIdSchema).max(50).optional(),
    initialNote: z.string().max(20000).optional()
  })
  .superRefine((data, ctx) => {
    if (data.sourceType === 'youtube') {
      if (!data.url || !data.url.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['url'],
          message: 'A YouTube URL is required for YouTube catalogue entries.'
        });
        return;
      }
      const parsed = parseYouTubeUrl(data.url);
      if (!parsed.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['url'],
          message: parsed.error
        });
      }
    }
  });

export const updateVideoSchema = z.object({
  url: z.string().max(2048).nullable().optional(),
  authorizedMediaUrl: optionalAuthorizedMediaUrlSchema,
  title: z.string().trim().min(1, 'Title cannot be empty.').max(300).optional(),
  channelName: z.string().trim().max(200).nullable().optional(),
  description: z.string().max(10000).nullable().optional(),
  visibility: visibilitySchema.optional(),
  completionStatus: completionStatusSchema.optional(),
  durationSeconds: z.number().int().min(0).max(864000).nullable().optional(),
  thumbnailUrl: optionalThumbnailUrlSchema,
  tags: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  playlistIds: z.array(nonEmptyIdSchema).max(50).optional()
});

export const createPlaylistSchema = z.object({
  name: z.string().trim().min(1, 'Playlist name is required.').max(200),
  description: z.string().max(5000).nullable().optional(),
  coverPath: z.string().max(1024).nullable().optional()
});

export const updatePlaylistSchema = z.object({
  name: z.string().trim().min(1, 'Playlist name cannot be empty.').max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  coverPath: z.string().max(1024).nullable().optional()
});

export const playlistVideoSchema = z.object({
  playlistId: nonEmptyIdSchema,
  videoId: nonEmptyIdSchema
});

export const reorderIdsSchema = z.array(nonEmptyIdSchema).max(5000);

export const reorderPlaylistVideosSchema = z.object({
  playlistId: nonEmptyIdSchema,
  orderedVideoIds: reorderIdsSchema
});

export const createNoteSchema = z.object({
  videoId: nonEmptyIdSchema,
  body: z.string().trim().min(1, 'Note cannot be empty.').max(20000),
  timestampSeconds: z.number().min(0).max(864000).nullable().optional()
});

export const updateNoteSchema = z.object({
  id: nonEmptyIdSchema,
  body: z.string().trim().min(1, 'Note cannot be empty.').max(20000),
  timestampSeconds: z.number().min(0).max(864000).nullable().optional()
});

export const createBookmarkSchema = z.object({
  videoId: nonEmptyIdSchema,
  title: z.string().trim().min(1, 'Bookmark label is required.').max(200),
  timestampSeconds: z.number().min(0).max(864000)
});

export const importMediaSchema = z.object({
  filePath: z.string().min(1).max(2048).optional(),
  videoId: nonEmptyIdSchema.optional(),
  storageMode: storageModeSchema,
  title: z.string().trim().min(1).max(300).optional(),
  channelName: z.string().trim().max(200).optional(),
  description: z.string().max(10000).optional(),
  playlistIds: z.array(nonEmptyIdSchema).max(50).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(50).optional()
});

export const updateProgressSchema = z.object({
  videoId: nonEmptyIdSchema,
  positionSeconds: z.number().min(0).max(864000),
  durationSeconds: z.number().min(0).max(864000).nullable().optional()
});

export const updateSettingsSchema = z.object({
  catalogBrowser: z.enum(['chrome', 'brave', 'firefox']).optional(),
  theme: themeModeSchema.optional(),
  defaultImportMode: storageModeSchema.optional(),
  defaultPlaybackSpeed: z.number().min(0.25).max(4).optional(),
  completionThresholdPercent: z.number().int().min(50).max(100).optional(),
  maxConcurrentDownloads: z.number().int().min(1).max(8).optional(),
  youtubeApiKey: z.string().max(256).optional()
});

// Download Manager Schemas
export const sha256Schema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{64}$/, 'SHA-256 hash must be 64 hexadecimal characters.')
  .nullable()
  .optional();

export const createDownloadSchema = z.object({
  sourceUrl: z.string().trim().min(1, 'Source URL is required.').max(2048),
  videoId: nonEmptyIdSchema.optional(),
  queueId: nonEmptyIdSchema.optional(),
  priority: z.number().int().min(-10).max(100).optional(),
  expectedSha256: sha256Schema,
  title: z.string().trim().min(1).max(300).optional(),
  channelName: z.string().trim().max(200).nullable().optional(),
  description: z.string().max(10000).nullable().optional(),
  playlistIds: z.array(nonEmptyIdSchema).max(50).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(50).optional()
});

export const setDownloadPrioritySchema = z.object({
  downloadId: nonEmptyIdSchema,
  priority: z.number().int().min(-10).max(100)
});

export const moveDownloadQueueSchema = z.object({
  downloadId: nonEmptyIdSchema,
  queueId: nonEmptyIdSchema
});

export const createDownloadQueueSchema = z.object({
  name: z.string().trim().min(1, 'Queue name is required.').max(80),
  maxConcurrency: z.number().int().min(1).max(8).optional()
});

export const updateDownloadQueueSchema = z.object({
  id: nonEmptyIdSchema,
  name: z.string().trim().min(1, 'Queue name cannot be empty.').max(80).optional(),
  maxConcurrency: z.number().int().min(1).max(8).optional()
});

export const playlistDownloadEnqueueSchema = z.object({
  playlistId: nonEmptyIdSchema,
  queueId: nonEmptyIdSchema.optional()
});

export const downloadUrlSchema = z.string().trim().min(1).max(2048);

export const libraryExportPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  app: z.literal('MemberVault'),
  exportedAt: z.string().min(1),
  videos: z.array(
    z.object({
      id: nonEmptyIdSchema,
      sourceType: sourceTypeSchema,
      youtubeVideoId: z.string().max(64).nullable(),
      canonicalUrl: z.string().max(2048).nullable(),
      title: z.string().min(1).max(300),
      channelName: z.string().max(200).nullable(),
      description: z.string().max(10000).nullable(),
      visibility: visibilitySchema,
      completionStatus: completionStatusSchema,
      durationSeconds: z.number().int().min(0).nullable(),
      thumbnailUrl: z.string().max(2048).nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
      lastOpenedAt: z.string().nullable(),
      tags: z.array(z.string().max(60))
    })
  ),
  playlists: z.array(
    z.object({
      id: nonEmptyIdSchema,
      name: z.string().min(1).max(200),
      description: z.string().max(5000).nullable(),
      sortOrder: z.number().int().min(0),
      createdAt: z.string(),
      updatedAt: z.string(),
      videoIds: z.array(nonEmptyIdSchema)
    })
  ),
  notes: z.array(
    z.object({
      id: nonEmptyIdSchema,
      videoId: nonEmptyIdSchema,
      body: z.string().min(1).max(20000),
      timestampSeconds: z.number().min(0).nullable(),
      createdAt: z.string(),
      updatedAt: z.string()
    })
  ),
  bookmarks: z.array(
    z.object({
      id: nonEmptyIdSchema,
      videoId: nonEmptyIdSchema,
      title: z.string().min(1).max(200),
      timestampSeconds: z.number().min(0),
      createdAt: z.string()
    })
  ),
  progress: z.array(
    z.object({
      videoId: nonEmptyIdSchema,
      positionSeconds: z.number().min(0),
      durationSeconds: z.number().min(0).nullable(),
      updatedAt: z.string()
    })
  )
});

export const backupManifestSchema = z.object({
  schemaVersion: z.literal(1),
  app: z.literal('MemberVault'),
  createdAt: z.string().min(1),
  includesMedia: z.boolean(),
  databaseFile: z.string().min(1).max(255),
  mediaDir: z.string().max(255).nullable(),
  mediaFileCount: z.number().int().min(0),
  totalSizeBytes: z.number().int().min(0)
});
