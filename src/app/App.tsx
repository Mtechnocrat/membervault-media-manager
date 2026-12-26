import { AppProvider, useApp } from './AppContext';
import { Sidebar } from '../components/layout/Sidebar';
import { TopBar } from '../components/layout/TopBar';
import { VideoFormModal } from '../components/video/VideoFormModal';
import { ImportMediaModal } from '../components/video/ImportMediaModal';
import { PlaylistFormModal } from '../components/playlist/PlaylistFormModal';
import { DashboardPage } from '../pages/DashboardPage';
import { LibraryPage } from '../pages/LibraryPage';
import { PlaylistsPage } from '../pages/PlaylistsPage';
import { PlaylistDetailPage } from '../pages/PlaylistDetailPage';
import { OfflineMediaPage } from '../pages/OfflineMediaPage';
import { DownloadCenterPage } from '../pages/DownloadCenterPage';
import { NotesPage } from '../pages/NotesPage';
import { VideoDetailPage } from '../pages/VideoDetailPage';
import { SettingsPage } from '../pages/SettingsPage';

function AppShell() {
  const { page } = useApp();

  const renderPage = () => {
    switch (page) {
      case 'dashboard':
        return <DashboardPage />;
      case 'library':
        return <LibraryPage />;
      case 'playlists':
        return <PlaylistsPage />;
      case 'playlist_detail':
        return <PlaylistDetailPage />;
      case 'offline':
        return <OfflineMediaPage />;
      case 'downloads':
        return <DownloadCenterPage />;
      case 'notes':
        return <NotesPage />;
      case 'video_detail':
        return <VideoDetailPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar />
        <main className="flex-1 overflow-y-auto px-6 py-6">{renderPage()}</main>
      </div>

      <VideoFormModal />
      <ImportMediaModal />
      <PlaylistFormModal />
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
