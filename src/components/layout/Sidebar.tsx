import { useLayoutEffect, useRef } from 'react';
import { Play, Plus, HardDrive } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { sections } from './sections';
export function Sidebar() {
  const { page, navigate, activeDownloadsCount, librarySummary, openAddVideo } = useApp();
  const rail = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = rail.current;
    if (!nav) return;
    const update = () => {
      const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (current) {
        nav.style.setProperty('--offset', current.offsetTop + 'px');
        nav.style.setProperty('--pill-height', current.offsetHeight + 'px');
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [page, activeDownloadsCount]);
  return (
    <aside className="vault-rail">
      <button className="vault-brand" onClick={() => navigate('cinema')}>
        <i>
          <Play fill="currentColor" size={18} />
        </i>
        CineVault
      </button>
      <nav ref={rail} aria-label="Main navigation">
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => navigate(id)}
            aria-current={(page === 'video_detail' ? 'library' : page) === id ? 'page' : undefined}
          >
            <Icon size={18} />
            {label}
            {id === 'downloads' && activeDownloadsCount > 0 && <b>{activeDownloadsCount}</b>}
          </button>
        ))}
      </nav>
      <div className="vault-summary">
        <HardDrive size={17} />
        <span>
          {librarySummary.offline} offline · {librarySummary.total} saved
        </span>
      </div>
      <button
        onClick={() => openAddVideo()}
        className="mv-btn-secondary inline-flex items-center justify-center gap-2 py-3 text-sm"
      >
        <Plus size={16} />
        Save video link
      </button>
    </aside>
  );
}
