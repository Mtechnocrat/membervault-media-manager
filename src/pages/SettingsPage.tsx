import { ExtensionSetup } from '../components/download/ExtensionSetup';
import { useEffect, useState } from 'react';
import {
  Database,
  Download,
  FolderOpen,
  KeyRound,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Upload
} from 'lucide-react';
import type { AppInfo, StorageMode, StorageStats, ThemeMode } from '@shared/types';
import { useApp } from '../app/AppContext';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { formatBytes } from '../utils/format';

export function SettingsPage() {
  const { settings, reloadSettings, applyTheme, textSize, setTextSize, bumpRefresh, notify } =
    useApp();
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [includeMediaInBackup, setIncludeMediaInBackup] = useState(false);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    void window.memberVault.app.getInfo().then((res) => {
      if (res.ok) setAppInfo(res.data);
    });
    void window.memberVault.media.getStorageStats().then((res) => {
      if (res.ok) setStorage(res.data);
    });
  }, [settings?.managedMediaDir]);

  const updateSetting = async (patch: Parameters<typeof window.memberVault.settings.update>[0]) => {
    const res = await window.memberVault.settings.update(patch);
    if (!res.ok) {
      notify('error', res.error.message);
      return;
    }
    if (patch.theme) applyTheme(patch.theme);
    await reloadSettings();
    notify('success', 'Settings saved.');
  };

  const handleChooseMediaDir = async () => {
    const res = await window.memberVault.settings.chooseMediaDir();
    if (!res.ok) notify('error', res.error.message);
    else if (res.data) {
      await reloadSettings();
      notify('success', 'Managed media folder updated.');
    }
  };

  const handleSaveApiKey = async () => {
    if (!apiKeyInput.trim()) return;
    await updateSetting({ youtubeApiKey: apiKeyInput.trim() });
    setApiKeyInput('');
  };

  const handleClearApiKey = async () => {
    const res = await window.memberVault.settings.clearApiKey();
    if (!res.ok) notify('error', res.error.message);
    else {
      await reloadSettings();
      notify('info', 'YouTube API key removed.');
    }
  };

  const handleExportJson = async () => {
    setBusyAction('export-json');
    try {
      const res = await window.memberVault.backup.exportJson();
      if (!res.ok) notify('error', res.error.message);
      else if (res.data) {
        notify('success', `Exported ${res.data.videoCount} videos.`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportJson = async () => {
    setBusyAction('import-json');
    try {
      const res = await window.memberVault.backup.importJson();
      if (!res.ok) notify('error', res.error.message);
      else if (res.data) {
        notify(
          'success',
          `Imported ${res.data.videosImported} videos (${res.data.videosSkipped} skipped).`
        );
        bumpRefresh();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateBackup = async () => {
    setBusyAction('backup');
    try {
      const res = await window.memberVault.backup.create(includeMediaInBackup);
      if (!res.ok) notify('error', res.error.message);
      else if (res.data) {
        notify(
          'success',
          `Backup created (${formatBytes(res.data.sizeBytes)})${
            res.data.includesMedia ? ` including ${res.data.mediaFileCount} media files` : ''
          }.`
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreBackup = async () => {
    setRestoreConfirmOpen(false);
    setBusyAction('restore');
    try {
      const res = await window.memberVault.backup.restore();
      if (!res.ok) notify('error', res.error.message);
      else if (res.data) {
        await reloadSettings();
        bumpRefresh();
        notify('success', 'Backup restored safely. A pre-restore safety backup was saved.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="vault-settings space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Settings
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
          Personalize your library, playback and storage.
        </p>
      </div>

      <ExtensionSetup />
      {/* Appearance */}
      <section className="mv-card space-y-4 p-5">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          Appearance
        </h2>
        <div className="grid grid-cols-3 gap-2.5">
          {(
            [
              { id: 'dark', label: 'Dark', Icon: Moon },
              { id: 'light', label: 'Light', Icon: Sun },
              { id: 'system', label: 'System', Icon: Monitor }
            ] as Array<{ id: ThemeMode; label: string; Icon: typeof Moon }>
          ).map(({ id, label, Icon }) => {
            const active = settings?.theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => void updateSetting({ theme: id })}
                className="flex items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-medium transition"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface-2)',
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)'
                }}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>
        <div className="text-size-setting">
          <div>
            <strong>Interface text size</strong>
            <p>Choose a comfortable reading size for menus and page content.</p>
          </div>
          <div className="text-size-options" role="group" aria-label="Interface text size">
            {(
              [
                { id: 'normal', label: 'Standard', sample: '19px' },
                { id: 'large', label: 'Large', sample: '21px' },
                { id: 'largest', label: 'Extra large', sample: '23px' }
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={textSize === option.id}
                onClick={() => setTextSize(option.id)}
              >
                <span aria-hidden="true" style={{ fontSize: option.sample }}>
                  Aa
                </span>
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Media & Playback */}
      <section className="mv-card space-y-4 p-5">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          Local Media & Playback
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              className="mb-1 block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Default Import Mode
            </label>
            <select
              value={settings?.defaultImportMode ?? 'managed_copy'}
              onChange={(e) =>
                void updateSetting({ defaultImportMode: e.target.value as StorageMode })
              }
              className="mv-input w-full px-3 py-2 text-xs"
            >
              <option value="managed_copy">Copy into CineVault (recommended)</option>
              <option value="external_reference">Reference original location</option>
            </select>
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Default Playback Speed
            </label>
            <select
              value={settings?.defaultPlaybackSpeed ?? 1}
              onChange={(e) => void updateSetting({ defaultPlaybackSpeed: Number(e.target.value) })}
              className="mv-input w-full px-3 py-2 text-xs"
            >
              {[0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              className="mb-1 block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Auto-complete Threshold ({settings?.completionThresholdPercent ?? 90}%)
            </label>
            <input
              type="range"
              min={70}
              max={100}
              step={5}
              value={settings?.completionThresholdPercent ?? 90}
              onChange={(e) =>
                void updateSetting({ completionThresholdPercent: Number(e.target.value) })
              }
              className="w-full accent-rose-500"
            />
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Max Concurrent Downloads ({settings?.maxConcurrentDownloads ?? 2})
            </label>
            <input
              type="range"
              min={1}
              max={8}
              step={1}
              value={settings?.maxConcurrentDownloads ?? 2}
              onChange={(e) =>
                void updateSetting({ maxConcurrentDownloads: Number(e.target.value) })
              }
              className="w-full accent-rose-500"
            />
          </div>
        </div>

        <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
          <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Managed Media Folder
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate rounded-lg border px-3 py-2 text-[11px]"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--bg-surface-2)',
                color: 'var(--text-secondary)'
              }}
              title={settings?.managedMediaDir}
            >
              {settings?.managedMediaDir ?? 'Loading...'}
            </code>
            <button
              type="button"
              onClick={() => void handleChooseMediaDir()}
              className="mv-btn-secondary px-3 py-2 text-xs"
            >
              Change
            </button>
            <button
              type="button"
              onClick={() => void window.memberVault.app.openMediaDir()}
              className="mv-btn-secondary inline-flex items-center gap-1 px-3 py-2 text-xs"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Open
            </button>
          </div>
          {storage && (
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Approximate managed disk usage:{' '}
              <strong>{formatBytes(storage.managedMediaBytes)}</strong> across{' '}
              {storage.managedFileCount} {storage.managedFileCount === 1 ? 'file' : 'files'}.
            </div>
          )}
        </div>
      </section>

      {/* Backup & Export */}
      <section className="mv-card space-y-4 p-5">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Backup, Restore & Export
          </h2>
        </div>

        <label
          className="flex items-center gap-2 text-xs"
          style={{ color: 'var(--text-secondary)' }}
        >
          <input
            type="checkbox"
            checked={includeMediaInBackup}
            onChange={(e) => setIncludeMediaInBackup(e.target.checked)}
            className="accent-rose-500"
          />
          Include managed media files in backup
          {storage && (
            <span style={{ color: 'var(--text-muted)' }}>
              (est. +{formatBytes(storage.managedMediaBytes)})
            </span>
          )}
        </label>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleCreateBackup()}
            className="mv-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs"
          >
            <Database className="h-3.5 w-3.5" />
            {busyAction === 'backup' ? 'Creating backup...' : 'Create SQLite Backup'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => setRestoreConfirmOpen(true)}
            className="mv-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            {busyAction === 'restore' ? 'Restoring...' : 'Restore from Backup'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleExportJson()}
            className="mv-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export Metadata JSON
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleImportJson()}
            className="mv-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Metadata JSON
          </button>
        </div>
      </section>

      {/* Optional YouTube Data API v3 */}
      <section className="mv-card space-y-3 p-5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Optional YouTube Data API v3 Key
          </h2>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Used only when you manually click <strong>Refresh Public Info</strong> to fetch public
          metadata through Google&apos;s official API. Members-only or private videos still require
          manual metadata entry. CineVault never stores YouTube passwords, cookies, or sessions.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={
              settings?.youtubeApiKeyConfigured
                ? 'API key configured (enter new value to replace)'
                : 'Paste your YouTube Data API v3 key...'
            }
            className="mv-input min-w-[220px] flex-1 px-3 py-2 text-xs"
          />
          <button
            type="button"
            disabled={!apiKeyInput.trim()}
            onClick={() => void handleSaveApiKey()}
            className="mv-btn-primary px-3.5 py-2 text-xs"
          >
            Save Key
          </button>
          {settings?.youtubeApiKeyConfigured && (
            <button
              type="button"
              onClick={() => void handleClearApiKey()}
              className="mv-btn-secondary px-3 py-2 text-xs text-red-400"
            >
              Remove
            </button>
          )}
        </div>
      </section>

      {/* App Info & Folders */}
      <section className="mv-card space-y-3 p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" style={{ color: 'var(--success)' }} />
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            About & Diagnostics
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg p-2.5" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Version</div>
            <div className="mt-0.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
              {appInfo?.version ?? '1.0.0'}
            </div>
          </div>
          <div className="rounded-lg p-2.5" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Electron</div>
            <div className="mt-0.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
              {appInfo?.electronVersion ?? '—'}
            </div>
          </div>
          <div className="rounded-lg p-2.5" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Platform</div>
            <div className="mt-0.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
              {appInfo?.platform ?? '—'}
            </div>
          </div>
          <div className="rounded-lg p-2.5" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Telemetry</div>
            <div className="mt-0.5 font-semibold" style={{ color: 'var(--success)' }}>
              Off (local)
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => void window.memberVault.app.openDataDir()}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Open Data Folder
          </button>
          <button
            type="button"
            onClick={() => void window.memberVault.app.openBackupsDir()}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Open Backups
          </button>
          <button
            type="button"
            onClick={() => void window.memberVault.app.openLogsDir()}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Open Logs
          </button>
        </div>
        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          CineVault is an independent media library and is not affiliated with YouTube or Google.
        </p>
      </section>

      <ConfirmDialog
        open={restoreConfirmOpen}
        title="Restore database from backup?"
        message="Before restoring, CineVault will automatically create a safety backup of your current database in your Backups folder. Existing database records will be replaced by the selected backup."
        confirmLabel="Choose Backup & Restore"
        danger
        onConfirm={() => void handleRestoreBackup()}
        onCancel={() => setRestoreConfirmOpen(false)}
      />
    </div>
  );
}
