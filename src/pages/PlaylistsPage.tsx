import { useState } from 'react';
import { Edit3, FolderKanban, FolderPlus, HardDrive, Trash2 } from 'lucide-react';
import type { PlaylistSummary } from '@shared/types';
import { useApp } from '../app/AppContext';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export function PlaylistsPage() {
  const { playlists, navigate, openCreatePlaylist, openEditPlaylist, bumpRefresh, notify } =
    useApp();
  const [deleteTarget, setDeleteTarget] = useState<PlaylistSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await window.memberVault.playlists.remove(deleteTarget.id);
      if (!res.ok) {
        notify('error', res.error.message);
        return;
      }
      notify('success', `Deleted playlist "${deleteTarget.name}". Video records were kept.`);
      setDeleteTarget(null);
      bumpRefresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Playlists
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Group online YouTube links and authorized local media into ordered learning paths.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreatePlaylist}
          className="mv-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          New Playlist
        </button>
      </div>

      {playlists.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" />}
          title="No playlists yet"
          description="Create custom playlists to organize courses, series, or channels in your own order. A video can belong to multiple playlists."
          action={
            <button
              type="button"
              onClick={openCreatePlaylist}
              className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Create Your First Playlist
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {playlists.map((pl) => {
            const pct =
              pl.itemCount > 0 ? Math.round((pl.completedCount / pl.itemCount) * 100) : 0;
            return (
              <div
                key={pl.id}
                className="mv-card flex flex-col p-4 transition hover:border-indigo-500/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('playlist_detail', { playlistId: pl.id })}
                    className="flex items-center gap-2.5 text-left"
                  >
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <FolderKanban className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h2
                        className="truncate text-sm font-semibold hover:text-indigo-400"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {pl.name}
                      </h2>
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {pl.itemCount} {pl.itemCount === 1 ? 'item' : 'items'}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditPlaylist(pl)}
                      aria-label={`Edit ${pl.name}`}
                      className="rounded-md p-1.5 hover:bg-white/10"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(pl)}
                      aria-label={`Delete ${pl.name}`}
                      className="rounded-md p-1.5 hover:bg-red-500/15 hover:text-red-400"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {pl.description && (
                  <p
                    className="mt-3 line-clamp-2 text-xs leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {pl.description}
                  </p>
                )}

                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      {pl.completedCount}/{pl.itemCount} completed ({pct}%)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <HardDrive className="h-3 w-3" style={{ color: 'var(--success)' }} />
                      {pl.offlineCount} offline
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--bg-surface-2)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete playlist?"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? Videos inside this playlist will stay in your main library.`
            : ''
        }
        confirmLabel="Delete Playlist"
        danger
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
