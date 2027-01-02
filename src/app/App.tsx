import { useState } from 'react';
import { ExtensionSetup } from '../components/download/ExtensionSetup';
import { FirstRunWelcome } from '../components/download/FirstRunWelcome';
import { Modal } from '../components/common/Modal';
import { HandoffBanner } from '../components/download/HandoffBanner';
import { DownloadActivityPage } from '../pages/DownloadActivityPage';
import { CinemaPage } from '../pages/CinemaPage';
import { AppProvider, useApp } from './AppContext';
import { Sidebar } from '../components/layout/Sidebar';
import { TopBar } from '../components/layout/TopBar';
import { VideoFormModal } from '../components/video/VideoFormModal';
import { ImportMediaModal } from '../components/video/ImportMediaModal';
import { LibraryPage } from '../pages/LibraryPage';
import { OfflineMediaPage } from '../pages/OfflineMediaPage';
import { DownloadCenterPage } from '../pages/DownloadCenterPage';
import { VideoDetailPage } from '../pages/VideoDetailPage';
import { SettingsPage } from '../pages/SettingsPage';
import type { CatalogBrowser } from '@shared/types';

function AppShell() {
  const { page, reloadSettings, notify } = useApp();
  const [setup, setSetup] = useState(false);
  const [welcome, setWelcome] = useState(
    () => localStorage.getItem('cinevault-hide-welcome') !== 'true'
  );

  function closeWelcome() {
    setWelcome(false);
  }

  async function openSetupFor(browser: CatalogBrowser) {
    const result = await window.memberVault.settings.update({ catalogBrowser: browser });
    if (!result.ok) {
      notify('error', result.error.message);
      return;
    }
    await reloadSettings();
    closeWelcome();
    setSetup(true);
  }

  const renderPage = () => {
    switch (page) {
      case 'activity':
        return <DownloadActivityPage />;
      case 'cinema':
        return <CinemaPage />;
      case 'library':
        return <LibraryPage />;
      case 'offline':
        return <OfflineMediaPage />;
      case 'downloads':
        return <DownloadCenterPage />;
      case 'video_detail':
        return <VideoDetailPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <CinemaPage />;
    }
  };

  return (
    <div
      className="app-shell flex h-screen w-screen overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar onSetup={() => setSetup(true)} />
        <main key={page} className="app-main flex-1 overflow-y-auto px-6 py-6">
          {renderPage()}
          <HandoffBanner onSetup={() => setSetup(true)} />
        </main>
      </div>

      <Modal
        open={setup}
        title="Connect your browser"
        maxWidthClass="max-w-2xl"
        onClose={() => setSetup(false)}
      >
        <ExtensionSetup />
        <button
          type="button"
          className="cinema-link mt-4"
          onClick={() => {
            setSetup(false);
            setWelcome(true);
          }}
        >
          Replay welcome and setup videos
        </button>
      </Modal>
      {welcome && <FirstRunWelcome onClose={closeWelcome} onOpenSetup={openSetupFor} />}
      <VideoFormModal />
      <ImportMediaModal />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
