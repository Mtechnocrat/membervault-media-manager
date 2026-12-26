import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Download,
  Edit3,
  ExternalLink,
  GripVertical,
  Play,
  Plus,
  Trash2,
  Upload
} from 'lucide-react';
import type { PlaylistDetail, PlaylistDownloadProgress, VideoWithMeta } from '@shared/types';
import { useApp } from '../app/AppContext';
import { AvailabilityBadge, CompletionBadge, VisibilityBadge } from '../components/common/Badges';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';

export function PlaylistDetailPage() {
  const {
    selectedPlaylistId,
    navigate,
    openAddVideo,
    openImportMedia,
    openEditPlaylist,
    refreshToken,
    bumpRefresh,
    notify
  } = useApp();

  const [detail, setDetail] = useState<PlaylistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const [addExistingOpen, setAddExistingOpen] = useState(false);
  const [allVideos, setAllVideos] = useState<VideoWithMeta[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');
  const [dlProgress, setDlProgress] = useState<PlaylistDownloadProgress | null>(null);
  const [queueingBatch, setQueueingBatch] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!selectedPlaylistId) return;
    setLoading(true);
    const [res, progRes] = await Promise.all([
      window.memberVault.playlists.get(selectedPlaylistId),
      window.memberVault.downloads.getPlaylistProgress(selectedPlaylistId)
    ]);
    if (res.ok) setDetail(res.data);
    else notify('error', res.error.message);
    if (progRes.ok) setDlProgress(progRes.data);
    setLoading(false);
  }, [selectedPlaylistId, notify]);

  const handleDownloadAvailable = async () => {
    if (!detail) return;
    setQueueingBatch(true);
    try {
      const res = await window.memberVault.downloads.enqueuePlaylist(detail.id);
      if (!res.ok) {
        notify('error', res.error.message);
        return;
      }
      const s = res.data;
      const parts = [`Queued ${s.queuedCount}`];
      if (s.skippedYouTubeOnly > 0) parts.push(`${s.skippedYouTubeOnly} online-only skipped`);
      if (s.skippedAlreadyOffline > 0) parts.push(`${s.skippedAlreadyOffline} already offline`);
      if (s.skippedDuplicate > 0) parts.push(`${s.skippedDuplicate} already queued`);
      notify(s.queuedCount > 0 ? 'success' : 'info', parts.join(' · '));
      bumpRefresh();
    } finally {
      setQueueingBatch(false);
    }
  };

  useEffect(() => {
    void loadDetail();
  }, [loadDetail, refreshToken]);

  const openAddExisting = async () => {
    const res = await window.memberVault.videos.list();
    if (res.ok) {
      setAllVideos(res.data);
      setPickerSearch('');
      setAddExistingOpen(true);
    } else {
      notify('error', res.error.message);
    }
  };

  const handleAddExistingVideo = async (videoId: string) => {
    if (!detail) return;
    const res = await window.memberVault.playlists.addVideo(detail.id, videoId);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('success', 'Added item to playlist.');
      bumpRefresh();
    }
  };

  const handleRemoveItem = async (videoId: string) => {
    if (!detail) return;
    const res = await window.memberVault.playlists.removeVideo(detail.id, videoId);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('info', 'Removed item from playlist.');
      bumpRefresh();
    }
  };

  const commitOrder = async (nextItems: PlaylistDetail['items']) => {
    if (!detail) return;
    setDetail({ ...detail, items: nextItems });
    const res = await window.memberVault.playlists.reorder(
      detail.id,
      nextItems.map((i) => i.videoId)
    );
    if (!res.ok) {
      notify('error', res.error.message);
      void loadDetail();
    }
  };

  const moveItem = (fromIndex: number, toIndex: number) => {
    if (!detail || toIndex < 0 || toIndex >= detail.items.length || fromIndex === toIndex) return;
    const next = [...detail.items];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    void commitOrder(next);
  };

  if (loading && !detail) {
    return (
      <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
        Loading playlist...
      </div>
    );
  }

  if (!detail) {
    return (
      <EmptyState
        icon={<ArrowLeft className="h-6 w-6" />}
        title="Playlist not found"
        description="This playlist may have been deleted."
        action={
          <button
            type="button"
            onClick={() => navigate('playlists')}
            className="mv-btn-secondary px-4 py-2 text-xs"
          >
            Back to Playlists
          </button>
        }
      />
    );
  }

  const pct =
    detail.itemCount > 0 ? Math.round((detail.completedCount / detail.itemCount) * 100) : 0;
  const existingIds = new Set(detail.items.map((i) => i.videoId));
  const candidateVideos = allVideos.filter((v) => {
    if (existingIds.has(v.id)) return false;
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      v.title.toLowerCase().includes(q) || (v.channelName ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-8">
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => navigate('playlists')}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Playlists
        </button>

        <div className="mv-card flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1
                className="truncate text-2xl font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {detail.name}
              </h1>
              <button
                type="button"
                onClick={() => openEditPlaylist(detail)}
                aria-label="Edit playlist details"
                className="rounded-md p-1.5 hover:bg-white/10"
                style={{ color: 'var(--text-muted)' }}
              >
                <Edit3 className="h-4 w-4" />
              </button>
            </div>
            {detail.description && (
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {detail.description}
              </p>
            )}
            <div className="mt-4 max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>
                  {detail.completedCount} of {detail.itemCount} completed ({pct}%)
                </span>
                <span>{detail.offlineCount} available offline</span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-surface-2)' }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void openAddExisting()}
              className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Existing
            </button>
            <button
              type="button"
              onClick={() => openAddVideo(detail.id)}
              className="mv-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              New Link
            </button>
            <button
              type="button"
              onClick={() => openImportMedia({ defaultPlaylistId: detail.id })}
              className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Media
            </button>
            <button
              type="button"
              disabled={queueingBatch}
              onClick={() => void handleDownloadAvailable()}
              className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              {queueingBatch ? 'Queueing...' : 'Download Available Media'}
            </button>
          </div>
        </div>

        {dlProgress && (dlProgress.activeCount > 0 || dlProgress.queuedCount > 0 || dlProgress.failedCount > 0) && (
          <div
            className="mv-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
            style={{ backgroundColor: 'var(--bg-surface-2)' }}
          >
            <div className="space-y-1">
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                Playlist Authorized Downloads — {dlProgress.overallPercent}%
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                {dlProgress.activeCount} active · {dlProgress.queuedCount} queued ·{' '}
                {dlProgress.offlineCount}/{dlProgress.eligibleCount} eligible offline
                {dlProgress.failedCount > 0 ? ` · ${dlProgress.failedCount} failed` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('downloads')}
              className="mv-btn-primary px-3 py-1.5 text-xs"
            >
              Open Download Center
            </button>
          </div>
        )}
      </div>

      {detail.items.length === 0 ? (
        <EmptyState
          icon={<Plus className="h-6 w-6" />}
          title="This playlist is empty"
          description="Add existing videos from your library, save a new YouTube link, or import authorized local media."
        />
      ) : (
        <div className="space-y-2">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Drag rows or use the arrow buttons to reorder. Order is saved automatically.
          </div>
          {detail.items.map((item, idx) => (
            <div
              key={item.videoId}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null) moveItem(dragIndex, idx);
                setDragIndex(null);
              }}
              onDragEnd={() => setDragIndex(null)}
              className="mv-card flex items-center gap-3 p-3 transition hover:border-indigo-500/50"
              style={{ opacity: dragIndex === idx ? 0.5 : 1 }}
            >
              <GripVertical
                className="h-4 w-4 shrink-0 cursor-grab"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <span
                className="w-6 shrink-0 text-center font-mono text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                {idx + 1}
              </span>

              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => navigate('video_detail', { videoId: item.videoId })}
                  className="block max-w-full truncate text-left text-sm font-semibold hover:text-indigo-400"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {item.video.title}
                </button>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <AvailabilityBadge status={item.video.availability} />
                  <VisibilityBadge visibility={item.video.visibility} />
                  <CompletionBadge status={item.video.completionStatus} />
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, idx - 1)}
                  aria-label="Move up"
                  className="rounded p-1.5 hover:bg-white/10 disabled:opacity-30"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === detail.items.length - 1}
                  onClick={() => moveItem(idx, idx + 1)}
                  aria-label="Move down"
                  className="rounded p-1.5 hover:bg-white/10 disabled:opacity-30"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>

                {item.video.availability === 'available_offline' ? (
                  <button
                    type="button"
                    onClick={() => navigate('video_detail', { videoId: item.videoId })}
                    className="mv-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                  >
                    <Play className="h-3 w-3" />
                    Play
                  </button>
                ) : (
                  item.video.canonicalUrl && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await window.memberVault.videos.openOnline(item.videoId);
                        if (!res.ok) notify('error', res.error.message);
                      }}
                      className="mv-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                    >
                      <ExternalLink className="h-3 w-3" />
                      YouTube
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => void handleRemoveItem(item.videoId)}
                  aria-label="Remove from playlist"
                  className="rounded p-1.5 hover:bg-red-500/15 hover:text-red-400"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={addExistingOpen}
        title="Add Existing Video to Playlist"
        onClose={() => setAddExistingOpen(false)}
      >
        <div className="space-y-3">
          <input
            type="search"
            value={pickerSearch}
            onChange={(e) => setPickerSearch(e.target.value)}
            placeholder="Search library items..."
            className="mv-input w-full px-3 py-2 text-sm"
          />
          {candidateVideos.length === 0 ? (
            <p className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No remaining library items match your search.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {candidateVideos.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-2.5"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface-2)' }}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {v.title}
                    </div>
                    <div className="mt-1">
                      <AvailabilityBadge status={v.availability} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddExistingVideo(v.id)}
                    className="mv-btn-primary shrink-0 px-3 py-1 text-xs"
                  >
                    Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
