import { useCallback, useEffect, useState } from 'react';
import {
  FolderOpen,
  HardDrive,
  Link2Off,
  Play,
  RefreshCw,
  Search,
  Subtitles,
  Trash2,
  Upload
} from 'lucide-react';
import type { MediaLibraryItem, StorageStats } from '@shared/types';
import { useApp } from '../app/AppContext';
import { AvailabilityBadge } from '../components/common/Badges';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { formatBytes, formatDuration } from '../utils/format';

export function OfflineMediaPage() {
  const { openImportMedia, navigate, refreshToken, bumpRefresh, notify } = useApp();
  const [items, setItems] = useState<MediaLibraryItem[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [loading, setLoading] = useState(true);

  const [removeRefTarget, setRemoveRefTarget] = useState<MediaLibraryItem | null>(null);
  const [deleteCopyTarget, setDeleteCopyTarget] = useState<MediaLibraryItem | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [listRes, statsRes] = await Promise.all([
      window.memberVault.media.list(),
      window.memberVault.media.getStorageStats()
    ]);
    if (listRes.ok) setItems(listRes.data);
    else notify('error', listRes.error.message);
    if (statsRes.ok) setStats(statsRes.data);
    setLoading(false);
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshToken]);

  const handleLocate = async (mediaId: string) => {
    const res = await window.memberVault.media.locateFile(mediaId);
    if (!res.ok) notify('error', res.error.message);
    else if (res.data) {
      notify('success', 'Relocated media file and marked Available offline.');
      bumpRefresh();
    }
  };

  const handleVerifyAll = async () => {
    const res = await window.memberVault.media.verifyAll();
    if (!res.ok) notify('error', res.error.message);
    else {
      notify(
        'info',
        `Checked local files: ${res.data.available} available, ${res.data.missing} missing.`
      );
      bumpRefresh();
    }
  };

  const handleRemoveRef = async () => {
    if (!removeRefTarget) return;
    setBusy(true);
    try {
      const res = await window.memberVault.media.removeReference(removeRefTarget.mediaFile.id);
      if (!res.ok) {
        notify('error', res.error.message);
        return;
      }
      notify('success', 'Removed library reference. The original file on disk was not touched.');
      setRemoveRefTarget(null);
      bumpRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCopy = async () => {
    if (!deleteCopyTarget) return;
    setBusy(true);
    try {
      const res = await window.memberVault.media.deleteManagedCopy(deleteCopyTarget.mediaFile.id);
      if (!res.ok) {
        notify('error', res.error.message);
        return;
      }
      notify('success', 'Deleted managed copy from CineVault storage.');
      setDeleteCopyTarget(null);
      bumpRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            Offline Media
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Play saved videos and reconnect missing files.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleVerifyAll()}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Verify Files
          </button>
          <button
            type="button"
            onClick={() => openImportMedia()}
            className="mv-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Local Video
          </button>
        </div>
      </div>

      {stats && (
        <div className="storage-summary grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="mv-card p-4">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Managed Storage Used
            </div>
            <div className="mt-1 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              {formatBytes(stats.managedMediaBytes)}
            </div>
            <div
              className="mt-1 truncate text-[11px]"
              style={{ color: 'var(--text-muted)' }}
              title={stats.managedMediaDir}
            >
              {stats.managedFileCount} managed {stats.managedFileCount === 1 ? 'file' : 'files'}
            </div>
          </div>
          <div className="mv-card p-4">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              External References
            </div>
            <div className="mt-1 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              {stats.externalFileCount}
            </div>
            <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Referenced in place (never auto-deleted)
            </div>
          </div>
          <div className="mv-card p-4">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Missing Files
            </div>
            <div
              className="mt-1 text-xl font-bold"
              style={{ color: stats.missingFileCount > 0 ? 'var(--danger)' : 'var(--success)' }}
            >
              {stats.missingFileCount}
            </div>
            <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {stats.missingFileCount > 0 ? 'Use Locate File to reconnect' : 'All files found'}
            </div>
          </div>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Checking local media files...
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<HardDrive className="h-6 w-6" />}
          title="No offline media imported yet"
          description="Import creator-provided downloads or other video files you are authorized to store locally. Supported formats include MP4 (H.264/AAC), WebM, and OGG."
          action={
            <button
              type="button"
              onClick={() => openImportMedia()}
              className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Local Video
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const { mediaFile, video } = item;
            const isMissing = mediaFile.availability === 'missing';
            return (
              <div key={mediaFile.id} className="mv-card flex flex-wrap items-center gap-4 p-4">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: isMissing ? 'var(--danger-soft)' : 'var(--success-soft)',
                    color: isMissing ? 'var(--danger)' : 'var(--success)'
                  }}
                >
                  <HardDrive className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => navigate('video_detail', { videoId: video.id })}
                    className="block max-w-full truncate text-left text-sm font-semibold hover:text-rose-400"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {video.title}
                  </button>
                  <div
                    className="mt-0.5 truncate text-xs"
                    style={{ color: 'var(--text-muted)' }}
                    title={mediaFile.filePath}
                  >
                    {mediaFile.originalFileName} · {formatBytes(mediaFile.fileSizeBytes)} ·{' '}
                    {formatDuration(mediaFile.durationSeconds)} ·{' '}
                    {mediaFile.storageMode === 'managed_copy'
                      ? 'Managed copy'
                      : 'External reference'}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <AvailabilityBadge status={video.availability} />
                    {mediaFile.subtitlePath && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          color: 'var(--text-secondary)'
                        }}
                      >
                        <Subtitles className="h-3 w-3" />
                        Subtitles attached
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {isMissing ? (
                    <button
                      type="button"
                      onClick={() => void handleLocate(mediaFile.id)}
                      className="mv-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Locate File
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => navigate('video_detail', { videoId: video.id })}
                        className="mv-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                      >
                        <Play className="h-3 w-3" />
                        Play
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await window.memberVault.media.openLocation(mediaFile.id);
                          if (!res.ok) notify('error', res.error.message);
                        }}
                        title="Show in folder"
                        aria-label="Show file in folder"
                        className="mv-btn-secondary p-1.5"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setRemoveRefTarget(item)}
                    title="Remove reference (keeps file on disk)"
                    className="mv-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                  >
                    <Link2Off className="h-3.5 w-3.5" />
                    Unlink
                  </button>

                  {mediaFile.storageMode === 'managed_copy' && (
                    <button
                      type="button"
                      onClick={() => setDeleteCopyTarget(item)}
                      title="Delete managed copy"
                      aria-label={`Delete managed copy ${mediaFile.originalFileName}`}
                      className="rounded-lg p-1.5 hover:bg-red-500/15 hover:text-red-400"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removeRefTarget)}
        title="Remove local media reference?"
        message={
          removeRefTarget
            ? `Unlink "${removeRefTarget.mediaFile.originalFileName}" from "${removeRefTarget.video.title}"? The file itself will remain untouched on disk.`
            : ''
        }
        confirmLabel="Remove Reference"
        busy={busy}
        onConfirm={() => void handleRemoveRef()}
        onCancel={() => setRemoveRefTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteCopyTarget)}
        title="Delete managed media copy?"
        message={
          deleteCopyTarget
            ? `Permanently delete the managed copy "${deleteCopyTarget.mediaFile.originalFileName}" (${formatBytes(deleteCopyTarget.mediaFile.fileSizeBytes)}) from CineVault's storage folder? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Managed Copy"
        danger
        busy={busy}
        onConfirm={() => void handleDeleteCopy()}
        onCancel={() => setDeleteCopyTarget(null)}
      />
    </div>
  );
}
