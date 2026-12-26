import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  FolderKanban,
  FolderPlus,
  Globe,
  HardDrive,
  Library,
  Plus,
  Upload
} from 'lucide-react';
import type { DashboardStats, VideoWithMeta } from '@shared/types';
import { useApp } from '../app/AppContext';
import { VideoCard } from '../components/video/VideoCard';
import { EmptyState } from '../components/common/EmptyState';

export function DashboardPage() {
  const {
    navigate,
    openAddVideo,
    openImportMedia,
    openCreatePlaylist,
    openEditVideo,
    refreshToken,
    bumpRefresh,
    notify
  } = useApp();

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void window.memberVault.dashboard.get().then((res) => {
      if (!active) return;
      if (res.ok) setStats(res.data);
      else notify('error', res.error.message);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshToken, notify]);

  const handleOpen = (video: VideoWithMeta) => {
    navigate('video_detail', { videoId: video.id });
  };

  const handleOpenOnline = async (video: VideoWithMeta) => {
    const res = await window.memberVault.videos.openOnline(video.id);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('info', 'Opened official YouTube URL in your browser.');
      bumpRefresh();
    }
  };

  if (loading && !stats) {
    return (
      <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--text-muted)' }}>
        Loading your learning library...
      </div>
    );
  }

  const s = stats ?? {
    totalVideos: 0,
    totalPlaylists: 0,
    offlineMediaCount: 0,
    onlineOnlyCount: 0,
    missingFileCount: 0,
    inProgressCount: 0,
    completedCount: 0,
    noteCount: 0,
    bookmarkCount: 0,
    continueLearning: [],
    recentlyAdded: [],
    recentlyWatched: []
  };

  const summaryCards = [
    {
      label: 'Total Videos',
      value: s.totalVideos,
      sub: `${s.onlineOnlyCount} online only`,
      icon: Library,
      color: 'var(--accent)',
      bg: 'var(--accent-soft)',
      onClick: () => navigate('library')
    },
    {
      label: 'Playlists',
      value: s.totalPlaylists,
      sub: `${s.completedCount} completed`,
      icon: FolderKanban,
      color: 'var(--members)',
      bg: 'var(--members-soft)',
      onClick: () => navigate('playlists')
    },
    {
      label: 'Offline Media',
      value: s.offlineMediaCount,
      sub: s.missingFileCount > 0 ? `${s.missingFileCount} missing file` : 'Ready offline',
      icon: HardDrive,
      color: 'var(--success)',
      bg: 'var(--success-soft)',
      onClick: () => navigate('offline')
    },
    {
      label: 'In Progress',
      value: s.inProgressCount,
      sub: `${s.noteCount} notes · ${s.bookmarkCount} bookmarks`,
      icon: Clock,
      color: 'var(--warning)',
      bg: 'var(--warning-soft)',
      onClick: () => navigate('library')
    }
  ];

  return (
    <div className="space-y-7 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Dashboard
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Your personal catalogue of YouTube learning links and authorized offline media.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openAddVideo()}
            className="mv-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add YouTube Link
          </button>
          <button
            type="button"
            onClick={openCreatePlaylist}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Playlist
          </button>
          <button
            type="button"
            onClick={() => openImportMedia()}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Local Media
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className="mv-card flex items-start justify-between p-4 text-left transition hover:border-indigo-500/50"
          >
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {card.label}
              </div>
              <div
                className="mt-1.5 text-2xl font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {card.value}
              </div>
              <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {card.sub}
              </div>
            </div>
            <div className="rounded-xl p-2.5" style={{ backgroundColor: card.bg, color: card.color }}>
              <card.icon className="h-5 w-5" aria-hidden="true" />
            </div>
          </button>
        ))}
      </div>

      {/* Availability Breakdown Banner */}
      <div
        className="mv-card flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs"
        style={{ backgroundColor: 'var(--bg-surface-2)' }}
      >
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <Globe className="h-4 w-4" style={{ color: 'var(--online)' }} />
            <strong>{s.onlineOnlyCount}</strong> Online only (opens on YouTube)
          </span>
          <span className="inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <HardDrive className="h-4 w-4" style={{ color: 'var(--success)' }} />
            <strong>{s.offlineMediaCount}</strong> Available offline (local files)
          </span>
          {s.missingFileCount > 0 && (
            <button
              type="button"
              onClick={() => navigate('offline')}
              className="inline-flex items-center gap-1.5 font-medium hover:underline"
              style={{ color: 'var(--danger)' }}
            >
              <AlertTriangle className="h-4 w-4" />
              {s.missingFileCount} missing file{s.missingFileCount === 1 ? '' : 's'}
            </button>
          )}
        </div>
        <span style={{ color: 'var(--text-muted)' }}>
          Offline availability is based on local files, not membership status.
        </span>
      </div>

      {s.totalVideos === 0 ? (
        <EmptyState
          icon={<Library className="h-6 w-6" />}
          title="Your learning library is empty"
          description="Start by saving a YouTube video link (public or Members-only) to organize your notes and playlists, or import a creator-authorized local video file for offline playback."
          action={
            <>
              <button
                type="button"
                onClick={() => openAddVideo()}
                className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add YouTube Link
              </button>
              <button
                type="button"
                onClick={() => openImportMedia()}
                className="mv-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Local Media
              </button>
            </>
          }
        />
      ) : (
        <>
          {s.continueLearning.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Continue Learning
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('library')}
                  className="text-xs font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  View all
                </button>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {s.continueLearning.map((v) => (
                  <VideoCard
                    key={v.id}
                    video={v}
                    onOpen={handleOpen}
                    onOpenOnline={handleOpenOnline}
                    onEdit={openEditVideo}
                  />
                ))}
              </div>
            </section>
          )}

          {s.recentlyAdded.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Recently Added
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('library')}
                  className="text-xs font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  Browse library
                </button>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {s.recentlyAdded.map((v) => (
                  <VideoCard
                    key={v.id}
                    video={v}
                    onOpen={handleOpen}
                    onOpenOnline={handleOpenOnline}
                    onEdit={openEditVideo}
                  />
                ))}
              </div>
            </section>
          )}

          {s.recentlyWatched.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Recently Opened / Watched
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {s.recentlyWatched.map((v) => (
                  <VideoCard
                    key={v.id}
                    video={v}
                    onOpen={handleOpen}
                    onOpenOnline={handleOpenOnline}
                    onEdit={openEditVideo}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
