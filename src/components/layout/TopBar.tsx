import { HardDrive, Library, Plus, Search, Upload } from 'lucide-react';
import { useApp } from '../../app/AppContext';

export function TopBar() {
  const {
    page,
    globalSearch,
    setGlobalSearch,
    navigate,
    openAddVideo,
    openImportMedia,
    librarySummary
  } = useApp();

  const handleSearchChange = (value: string) => {
    setGlobalSearch(value);
    if (value.trim() && page !== 'library') {
      navigate('library');
    }
  };

  return (
    <header
      className="flex h-16 shrink-0 items-center justify-between gap-4 border-b px-6"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border)'
      }}
    >
      <div className="relative max-w-md flex-1">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
          style={{ color: 'var(--text-muted)' }}
          aria-hidden="true"
        />
        <input
          type="search"
          value={globalSearch}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Search titles, channels, tags, or notes..."
          aria-label="Global library search"
          className="mv-input w-full py-2 pr-3 pl-9 text-sm"
        />
      </div>

      <div className="flex items-center gap-2.5">
        <div
          className="hidden items-center gap-3 rounded-lg border px-3 py-1.5 text-xs lg:flex"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--bg-surface-2)',
            color: 'var(--text-secondary)'
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <Library className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            <strong>{librarySummary.total}</strong> items
          </span>
          <span style={{ color: 'var(--border-strong)' }}>|</span>
          <span className="inline-flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--success)' }} />
            <strong>{librarySummary.offline}</strong> offline
          </span>
        </div>

        <button
          type="button"
          onClick={() => openImportMedia()}
          className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Import Media
        </button>

        <button
          type="button"
          onClick={() => openAddVideo()}
          className="mv-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add Video
        </button>
      </div>
    </header>
  );
}
