import {
  Bookmark,
  Download,
  FolderKanban,
  HardDrive,
  Home,
  Library,
  Settings,
  ShieldCheck
} from 'lucide-react';
import { useApp, type RoutePage } from '../../app/AppContext';

const NAV_ITEMS: Array<{ id: RoutePage; label: string; icon: typeof Home }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'library', label: 'My Library', icon: Library },
  { id: 'playlists', label: 'Playlists', icon: FolderKanban },
  { id: 'offline', label: 'Offline Media', icon: HardDrive },
  { id: 'downloads', label: 'Download Center', icon: Download },
  { id: 'notes', label: 'Notes & Bookmarks', icon: Bookmark },
  { id: 'settings', label: 'Settings', icon: Settings }
];

export function Sidebar() {
  const { page, navigate, playlists, activeDownloadsCount } = useApp();

  return (
    <aside
      className="flex h-full w-60 shrink-0 flex-col border-r"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderColor: 'var(--border)'
      }}
    >
      <div className="flex items-center gap-2.5 px-4 py-4">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-sm"
          style={{ background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)' }}
        >
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            MemberVault
          </div>
          <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Local learning library
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-2" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const isActive =
            page === item.id ||
            (item.id === 'playlists' && page === 'playlist_detail') ||
            (item.id === 'library' && page === 'video_detail');
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition"
              style={{
                backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)'
              }}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate text-left">{item.label}</span>
              {item.id === 'downloads' && activeDownloadsCount > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {activeDownloadsCount}
                </span>
              )}
            </button>
          );
        })}

        {playlists.length > 0 && (
          <div className="pt-5">
            <div
              className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              Quick Playlists
            </div>
            <div className="space-y-0.5">
              {playlists.slice(0, 6).map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => navigate('playlist_detail', { playlistId: pl.id })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs transition hover:bg-white/5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span className="truncate">{pl.name}</span>
                  <span
                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px]"
                    style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
                  >
                    {pl.itemCount}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </nav>

      <div
        className="border-t px-4 py-3 text-[11px] leading-relaxed"
        style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
      >
        <div className="font-medium" style={{ color: 'var(--text-secondary)' }}>
          Local-first organizer
        </div>
        Online YouTube links open in your browser. Offline playback is for authorized local media.
      </div>
    </aside>
  );
}
