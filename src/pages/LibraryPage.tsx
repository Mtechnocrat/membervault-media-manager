import { useCallback, useEffect, useState } from 'react';
import { LayoutGrid, Library, List, Plus, Search, Upload } from 'lucide-react';
import type {
  CompletionStatus,
  DisplayAvailability,
  VideoWithMeta,
  Visibility
} from '@shared/types';
import { useApp } from '../app/AppContext';
import { VideoCard } from '../components/video/VideoCard';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export function LibraryPage() {
  const {
    globalSearch,
    setGlobalSearch,
    playlists,
    navigate,
    openAddVideo,
    openEditVideo,
    openImportMedia,
    refreshToken,
    bumpRefresh,
    notify
  } = useApp();

  const [videos, setVideos] = useState<VideoWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [visibility, setVisibility] = useState<Visibility | 'all'>('all');
  const [availability, setAvailability] = useState<DisplayAvailability | 'all'>('all');
  const [completion, setCompletion] = useState<CompletionStatus | 'all'>('all');
  const [playlistId, setPlaylistId] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'updated_at' | 'created_at' | 'title'>('updated_at');
  const [deleteTarget, setDeleteTarget] = useState<VideoWithMeta | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    const res = await window.memberVault.videos.list({
      search: globalSearch || undefined,
      visibility,
      availability,
      completion,
      playlistId,
      sortBy,
      sortDir: sortBy === 'title' ? 'asc' : 'desc'
    });
    if (res.ok) setVideos(res.data);
    else notify('error', res.error.message);
    setLoading(false);
  }, [globalSearch, visibility, availability, completion, playlistId, sortBy, notify]);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos, refreshToken]);

  const handleOpenOnline = async (video: VideoWithMeta) => {
    const res = await window.memberVault.videos.openOnline(video.id);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('info', 'Opened official YouTube URL in your browser.');
      bumpRefresh();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await window.memberVault.videos.remove(deleteTarget.id);
      if (!res.ok) {
        notify('error', res.error.message);
        return;
      }
      notify('success', 'Removed item from library. External media files were not deleted.');
      setDeleteTarget(null);
      bumpRefresh();
    } finally {
      setDeleting(false);
    }
  };

  const hasFilters =
    Boolean(globalSearch.trim()) ||
    visibility !== 'all' ||
    availability !== 'all' ||
    completion !== 'all' ||
    playlistId !== 'all';

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            My Library
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            {videos.length} {videos.length === 1 ? 'item' : 'items'} matching your filters
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div
            className="flex rounded-lg border p-0.5"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface-2)' }}
          >
            <button
              type="button"
              onClick={() => setLayout('grid')}
              aria-label="Grid view"
              className="rounded-md p-1.5 transition"
              style={{
                backgroundColor: layout === 'grid' ? 'var(--bg-surface)' : 'transparent',
                color: layout === 'grid' ? 'var(--text-primary)' : 'var(--text-muted)'
              }}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('list')}
              aria-label="List view"
              className="rounded-md p-1.5 transition"
              style={{
                backgroundColor: layout === 'list' ? 'var(--bg-surface)' : 'transparent',
                color: layout === 'list' ? 'var(--text-primary)' : 'var(--text-muted)'
              }}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="mv-card flex flex-wrap items-center gap-2.5 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Filter by title, channel, tag, note..."
            className="mv-input w-full py-1.5 pr-3 pl-8 text-xs"
          />
        </div>

        <select
          value={availability}
          onChange={(e) => setAvailability(e.target.value as DisplayAvailability | 'all')}
          aria-label="Filter by availability"
          className="mv-input px-2.5 py-1.5 text-xs"
        >
          <option value="all">All availability</option>
          <option value="online_only">Online only</option>
          <option value="available_offline">Available offline</option>
          <option value="missing_file">Missing file</option>
          <option value="unknown">Unknown</option>
        </select>

        <select
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as Visibility | 'all')}
          aria-label="Filter by visibility"
          className="mv-input px-2.5 py-1.5 text-xs"
        >
          <option value="all">All visibility</option>
          <option value="members_only">Members-only</option>
          <option value="public">Public</option>
          <option value="unknown">Unknown</option>
        </select>

        <select
          value={completion}
          onChange={(e) => setCompletion(e.target.value as CompletionStatus | 'all')}
          aria-label="Filter by completion"
          className="mv-input px-2.5 py-1.5 text-xs"
        >
          <option value="all">All progress</option>
          <option value="not_started">Not started</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
        </select>

        <select
          value={playlistId}
          onChange={(e) => setPlaylistId(e.target.value)}
          aria-label="Filter by playlist"
          className="mv-input px-2.5 py-1.5 text-xs"
        >
          <option value="all">All playlists</option>
          {playlists.map((pl) => (
            <option key={pl.id} value={pl.id}>
              {pl.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'updated_at' | 'created_at' | 'title')}
          aria-label="Sort videos"
          className="mv-input px-2.5 py-1.5 text-xs"
        >
          <option value="updated_at">Recently updated</option>
          <option value="created_at">Recently added</option>
          <option value="title">Title (A–Z)</option>
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setGlobalSearch('');
              setVisibility('all');
              setAvailability('all');
              setCompletion('all');
              setPlaylistId('all');
            }}
            className="text-xs font-medium hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            Reset
          </button>
        )}
      </div>

      {loading && videos.length === 0 ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading library...
        </div>
      ) : videos.length === 0 ? (
        <EmptyState
          icon={<Library className="h-6 w-6" />}
          title={hasFilters ? 'No items match your filters' : 'No videos saved yet'}
          description={
            hasFilters
              ? 'Try clearing one or more filters or broadening your search.'
              : 'Add a YouTube link (public or Members-only) or import an authorized local video file.'
          }
          action={
            hasFilters ? undefined : (
              <>
                <button
                  type="button"
                  onClick={() => openAddVideo()}
                  className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Video
                </button>
                <button
                  type="button"
                  onClick={() => openImportMedia()}
                  className="mv-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import Media
                </button>
              </>
            )
          }
        />
      ) : layout === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {videos.map((v) => (
            <VideoCard
              key={v.id}
              video={v}
              layout="grid"
              onOpen={(item) => navigate('video_detail', { videoId: item.id })}
              onOpenOnline={handleOpenOnline}
              onEdit={openEditVideo}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {videos.map((v) => (
            <VideoCard
              key={v.id}
              video={v}
              layout="list"
              onOpen={(item) => navigate('video_detail', { videoId: item.id })}
              onOpenOnline={handleOpenOnline}
              onEdit={openEditVideo}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove library record?"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.title}" from your library? Its notes, bookmarks, and playlist links will be removed. Local media files on disk will NOT be deleted.`
            : ''
        }
        confirmLabel="Remove Record"
        danger
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
