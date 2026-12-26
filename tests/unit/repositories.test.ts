import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { DatabaseManager } from '@main/database/connection';
import { VideoRepository } from '@main/database/repositories/video.repository';
import { PlaylistRepository } from '@main/database/repositories/playlist.repository';
import { MediaRepository } from '@main/database/repositories/media.repository';
import { LearningRepository } from '@main/database/repositories/learning.repository';

describe('SQLite repositories', () => {
  let dbManager: DatabaseManager;
  let videoRepo: VideoRepository;
  let playlistRepo: PlaylistRepository;
  let mediaRepo: MediaRepository;
  let learningRepo: LearningRepository;

  beforeEach(() => {
    dbManager = new DatabaseManager(':memory:');
    const db = dbManager.open();
    videoRepo = new VideoRepository(db);
    playlistRepo = new PlaylistRepository(db, videoRepo);
    mediaRepo = new MediaRepository(db, videoRepo);
    learningRepo = new LearningRepository(db, videoRepo);
  });

  afterEach(() => {
    dbManager.close();
  });

  it('saves a members-only YouTube link as online_only and prevents duplicates', () => {
    const created = videoRepo.create({
      sourceType: 'youtube',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Members Lesson 1',
      channelName: 'Tech Channel',
      visibility: 'members_only',
      tags: ['TypeScript', 'Lesson']
    });

    expect(created.availability).toBe('online_only');
    expect(created.visibility).toBe('members_only');
    expect(created.tags.map((t) => t.name)).toEqual(['Lesson', 'TypeScript']);

    expect(() =>
      videoRepo.create({
        sourceType: 'youtube',
        url: 'https://youtu.be/dQw4w9WgXcQ',
        title: 'Duplicate Lesson'
      })
    ).toThrow('DUPLICATE_YOUTUBE_VIDEO');
  });

  it('supports case-insensitive search across title, tags, and notes', () => {
    const v = videoRepo.create({
      sourceType: 'youtube',
      url: 'https://www.youtube.com/watch?v=abcDEF12345',
      title: 'Database Internals',
      channelName: 'Systems Lab',
      tags: ['SQLite'],
      initialNote: 'Remember WAL mode for concurrency'
    });

    expect(videoRepo.list({ search: 'internals' }).map((x) => x.id)).toEqual([v.id]);
    expect(videoRepo.list({ search: 'sqlite' }).map((x) => x.id)).toEqual([v.id]);
    expect(videoRepo.list({ search: 'wal mode' }).map((x) => x.id)).toEqual([v.id]);
    expect(videoRepo.list({ search: 'nonexistent' })).toHaveLength(0);
  });

  it('manages many-to-many playlists and custom item ordering', () => {
    const v1 = videoRepo.create({
      sourceType: 'local',
      title: 'Part 1'
    });
    const v2 = videoRepo.create({
      sourceType: 'local',
      title: 'Part 2'
    });

    const p1 = playlistRepo.create({ name: 'Course A' });
    const p2 = playlistRepo.create({ name: 'Course B' });

    expect(playlistRepo.addVideo(p1.id, v1.id)).toBe(true);
    expect(playlistRepo.addVideo(p1.id, v1.id)).toBe(false); // no duplicates
    expect(playlistRepo.addVideo(p1.id, v2.id)).toBe(true);
    expect(playlistRepo.addVideo(p2.id, v1.id)).toBe(true);

    playlistRepo.reorderVideos(p1.id, [v2.id, v1.id]);
    const detail = playlistRepo.getById(p1.id);
    expect(detail?.items.map((i) => i.videoId)).toEqual([v2.id, v1.id]);
  });

  it('tracks offline media availability, playback progress, notes, and bookmarks', () => {
    const v = videoRepo.create({
      sourceType: 'local',
      title: 'Authorized Workshop Recording'
    });
    const mf = mediaRepo.create({
      videoId: v.id,
      storageMode: 'managed_copy',
      filePath: '/tmp/workshop.mp4',
      originalFileName: 'workshop.mp4',
      fileSizeBytes: 1024 * 1024,
      mimeType: 'video/mp4',
      availability: 'available'
    });

    expect(videoRepo.getById(v.id)?.availability).toBe('available_offline');

    mediaRepo.updateAvailability(mf.id, 'missing');
    expect(videoRepo.getById(v.id)?.availability).toBe('missing_file');

    learningRepo.upsertProgress(v.id, 45, 100, 90);
    expect(videoRepo.getById(v.id)?.completionStatus).toBe('in_progress');

    learningRepo.upsertProgress(v.id, 95, 100, 90);
    expect(videoRepo.getById(v.id)?.completionStatus).toBe('completed');

    learningRepo.createBookmark(v.id, 'Important demo', 30);
    learningRepo.createNote(v.id, 'Check this formula', 32);

    expect(learningRepo.listBookmarks(v.id)).toHaveLength(1);
    expect(learningRepo.listNotes(v.id)).toHaveLength(1);

    const stats = videoRepo.getDashboardStats();
    expect(stats.totalVideos).toBe(1);
    expect(stats.missingFileCount).toBe(1);
    expect(stats.completedCount).toBe(1);
    expect(stats.noteCount).toBe(1);
    expect(stats.bookmarkCount).toBe(1);
  });
});
