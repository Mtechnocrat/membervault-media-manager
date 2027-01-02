import type { BrowserHandoff } from '@shared/cinema';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import type { AppSettings, ThemeMode, VideoWithMeta } from '@shared/types';
import { ToastContainer, type ToastMessage } from '../components/common/Toast';

export type RoutePage =
  'activity' | 'cinema' | 'library' | 'offline' | 'downloads' | 'video_detail' | 'settings';
export type TextSize = 'normal' | 'large' | 'largest';

interface ImportModalOptions {
  targetVideo?: VideoWithMeta | null;
}

interface AppContextValue {
  handoff: BrowserHandoff | null;
  page: RoutePage;
  selectedVideoId: string | null;
  initialSeekSeconds: number | null;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  navigate: (page: RoutePage, opts?: { videoId?: string; seekSeconds?: number | null }) => void;
  clearInitialSeek: () => void;

  settings: AppSettings | null;
  reloadSettings: () => Promise<void>;
  applyTheme: (theme: ThemeMode) => void;
  textSize: TextSize;
  setTextSize: (size: TextSize) => void;

  librarySummary: { total: number; offline: number };
  reloadSummary: () => Promise<void>;
  activeDownloadsCount: number;

  refreshToken: number;
  bumpRefresh: () => void;

  notify: (kind: 'success' | 'error' | 'info', text: string) => void;

  videoModal: { open: boolean; editing: VideoWithMeta | null };
  openAddVideo: () => void;
  openEditVideo: (video: VideoWithMeta) => void;
  closeVideoModal: () => void;

  importModal: { open: boolean; options: ImportModalOptions };
  openImportMedia: (options?: ImportModalOptions) => void;
  closeImportModal: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [handoff, setHandoff] = useState<BrowserHandoff | null>(null);
  useEffect(() => {
    let stale = false;
    const api = window.memberVault.cinema;
    const unsubscribe = api.onHandoff((next) => {
      stale = true;
      setHandoff(next);
    });
    void api.status().then((result) => {
      if (!stale && result.ok) setHandoff(result.data);
    });
    return () => {
      stale = true;
      unsubscribe();
    };
  }, []);

  const [page, setPage] = useState<RoutePage>('cinema');
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [initialSeekSeconds, setInitialSeekSeconds] = useState<number | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [textSize, setTextSizeState] = useState<TextSize>(() => {
    const stored = localStorage.getItem('cinevault-text-size');
    return stored === 'large' || stored === 'largest' ? stored : 'normal';
  });
  const [librarySummary, setLibrarySummary] = useState({ total: 0, offline: 0 });
  const [activeDownloadsCount, setActiveDownloadsCount] = useState(0);
  const [refreshToken, setRefreshToken] = useState(0);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [videoModal, setVideoModal] = useState<{
    open: boolean;
    editing: VideoWithMeta | null;
  }>({ open: false, editing: null });

  const [importModal, setImportModal] = useState<{
    open: boolean;
    options: ImportModalOptions;
  }>({ open: false, options: {} });

  const notify = useCallback((kind: 'success' | 'error' | 'info', text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyTheme = useCallback((theme: ThemeMode) => {
    const root = document.documentElement;
    if (theme === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.classList.toggle('dark', prefersDark);
    } else {
      root.classList.toggle('dark', theme === 'dark');
    }
  }, []);

  const setTextSize = useCallback((size: TextSize) => {
    setTextSizeState(size);
    localStorage.setItem('cinevault-text-size', size);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.textSize = textSize;
  }, [textSize]);

  const reloadSettings = useCallback(async () => {
    const res = await window.memberVault.settings.get();
    if (res.ok) {
      setSettings(res.data);
      applyTheme(res.data.theme);
    }
  }, [applyTheme]);

  const reloadSummary = useCallback(async () => {
    const [dashRes, dlRes] = await Promise.all([
      window.memberVault.dashboard.get(),
      window.memberVault.downloads.list()
    ]);
    if (dashRes.ok) {
      setLibrarySummary({
        total: dashRes.data.totalVideos,
        offline: dashRes.data.offlineMediaCount
      });
    }
    if (dlRes.ok) {
      const pending = dlRes.data.filter(
        (d) => d.status === 'downloading' || d.status === 'queued'
      ).length;
      setActiveDownloadsCount(pending);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = window.memberVault.downloads.onProgress((evt) => {
      if (evt.status === 'completed' || evt.status === 'failed' || evt.status === 'cancelled') {
        void reloadSummary();
        if (evt.status === 'completed') {
          notify('success', 'Download complete. Find it in Download Center.');
          setRefreshToken((n) => n + 1);
        }
      }
    });
    return unsubscribe;
  }, [reloadSummary, notify]);

  const bumpRefresh = useCallback(() => {
    setRefreshToken((n) => n + 1);
  }, []);

  useEffect(() => {
    void reloadSettings();
  }, [reloadSettings]);

  useEffect(() => {
    void reloadSummary();
  }, [refreshToken, reloadSummary]);

  useEffect(() => {
    if (settings?.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyTheme('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [settings?.theme, applyTheme]);

  const navigate = useCallback(
    (nextPage: RoutePage, opts?: { videoId?: string; seekSeconds?: number | null }) => {
      if (opts?.videoId !== undefined) setSelectedVideoId(opts.videoId);
      setInitialSeekSeconds(opts?.seekSeconds ?? null);
      setPage(nextPage);
    },
    []
  );

  useEffect(() => {
    const openDownloads = async () => {
      const res = await window.memberVault.downloads.consumeOpenCenterRequest();
      if (!res.ok || !res.data.open) return;
      navigate('downloads');
      setRefreshToken((n) => n + 1);
      if (res.data.notice) notify('info', res.data.notice);
    };
    const unsubscribe = window.memberVault.downloads.onOpenCenterRequest(openDownloads);
    void openDownloads();
    return unsubscribe;
  }, [navigate, notify]);

  const clearInitialSeek = useCallback(() => {
    setInitialSeekSeconds(null);
  }, []);

  const openAddVideo = useCallback(() => {
    setVideoModal({ open: true, editing: null });
  }, []);

  const openEditVideo = useCallback((video: VideoWithMeta) => {
    setVideoModal({ open: true, editing: video });
  }, []);

  const closeVideoModal = useCallback(() => {
    setVideoModal({ open: false, editing: null });
  }, []);

  const openImportMedia = useCallback((options: ImportModalOptions = {}) => {
    setImportModal({ open: true, options });
  }, []);

  const closeImportModal = useCallback(() => {
    setImportModal({ open: false, options: {} });
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      handoff,
      page,
      selectedVideoId,
      initialSeekSeconds,
      globalSearch,
      setGlobalSearch,
      navigate,
      clearInitialSeek,
      settings,
      reloadSettings,
      applyTheme,
      textSize,
      setTextSize,
      librarySummary,
      reloadSummary,
      activeDownloadsCount,
      refreshToken,
      bumpRefresh,
      notify,
      videoModal,
      openAddVideo,
      openEditVideo,
      closeVideoModal,
      importModal,
      openImportMedia,
      closeImportModal
    }),
    [
      handoff,
      page,
      selectedVideoId,
      initialSeekSeconds,
      globalSearch,
      navigate,
      clearInitialSeek,
      settings,
      reloadSettings,
      applyTheme,
      textSize,
      setTextSize,
      librarySummary,
      reloadSummary,
      activeDownloadsCount,
      refreshToken,
      bumpRefresh,
      notify,
      videoModal,
      openAddVideo,
      openEditVideo,
      closeVideoModal,
      importModal,
      openImportMedia,
      closeImportModal
    ]
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </AppContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
