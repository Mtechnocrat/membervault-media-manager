import { useLayoutEffect, useRef, useState } from 'react';
import { HardDrive, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { sections } from './sections';
export function Sidebar() {
  const { page, navigate, activeDownloadsCount, librarySummary } = useApp();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('cinevault-sidebar-collapsed') === 'true'
  );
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
  }, [page, activeDownloadsCount, collapsed]);
  function toggleRail() {
    setCollapsed((current) => {
      const next = !current;
      localStorage.setItem('cinevault-sidebar-collapsed', String(next));
      return next;
    });
  }
  return (
    <aside className="vault-rail" data-collapsed={collapsed}>
      <div className="vault-rail-head">
        <button className="vault-brand" onClick={() => navigate('cinema')}>
          <span className="vault-brand-name">CineVault</span>
          <span className="vault-brand-caption">PERSONAL MEDIA LIBRARY</span>
        </button>
        <button
          className="vault-rail-toggle"
          type="button"
          onClick={toggleRail}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>
      <nav ref={rail} aria-label="Main navigation">
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            title={label}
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
    </aside>
  );
}
