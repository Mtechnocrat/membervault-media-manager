import { Upload, Search, ChevronRight, Puzzle } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { sections } from './sections';

export function TopBar({ onSetup }: { onSetup: () => void }) {
  const { page, navigate, openImportMedia, setGlobalSearch } = useApp();
  return (
    <header className="vault-bar">
      <span className="flex items-center gap-2 text-sm">
        <span style={{ color: 'var(--text-muted)' }}>Workspace</span>
        <ChevronRight size={14} />
        {page === 'activity'
          ? 'Download activity'
          : (sections.find((s) => s.id === page)?.label ?? 'Video details')}
      </span>
      <div className="flex items-center gap-5">
        {page !== 'settings' && (
          <button
            className="flex items-center gap-2 text-sm"
            onClick={onSetup}
            title="Browser setup"
          >
            <Puzzle size={16} />
            Browser setup
          </button>
        )}
        {page !== 'library' && (
          <button
            title="Search library"
            onClick={() => {
              setGlobalSearch('');
              navigate('library');
            }}
            className="flex items-center gap-2 text-sm"
          >
            <Search size={16} />
            Search library
          </button>
        )}
        <button
          title="Import media"
          className="mv-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm"
          onClick={() => openImportMedia()}
        >
          <Upload size={15} />
          Import media
        </button>
      </div>
    </header>
  );
}
