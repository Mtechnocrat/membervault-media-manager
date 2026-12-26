import { useEffect, useState, type FormEvent } from 'react';
import { Copy, FileVideo, FolderOpen, Link2 } from 'lucide-react';
import type { PickedMediaFile, StorageMode } from '@shared/types';
import { useApp } from '../../app/AppContext';
import { formatBytes } from '../../utils/format';
import { Modal } from '../common/Modal';

export function ImportMediaModal() {
  const { importModal, closeImportModal, settings, playlists, bumpRefresh, notify, navigate } =
    useApp();
  const targetVideo = importModal.options.targetVideo ?? null;

  const [picked, setPicked] = useState<PickedMediaFile | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>('managed_copy');
  const [title, setTitle] = useState('');
  const [channelName, setChannelName] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [selectedPlaylists, setSelectedPlaylists] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!importModal.open) return;
    setPicked(null);
    setStorageMode(settings?.defaultImportMode ?? 'managed_copy');
    setTitle(targetVideo?.title ?? '');
    setChannelName(targetVideo?.channelName ?? '');
    setDescription(targetVideo?.description ?? '');
    setTagsInput('');
    setSelectedPlaylists(
      importModal.options.defaultPlaylistId ? [importModal.options.defaultPlaylistId] : []
    );
    setError(null);
  }, [importModal.open, settings?.defaultImportMode, targetVideo, importModal.options.defaultPlaylistId]);

  const handlePickFile = async () => {
    setError(null);
    const res = await window.memberVault.media.pickFile();
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    if (!res.data) return;
    setPicked(res.data);
    if (!targetVideo && !title.trim()) {
      const base = res.data.fileName.replace(/\.[^.]+$/, '');
      setTitle(base);
    }
  };

  const togglePlaylist = (id: string) => {
    setSelectedPlaylists((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!picked) {
      setError('Please select a local video file first.');
      return;
    }
    if (!picked.isSupported) {
      setError(
        `Unsupported file extension (${picked.extension || 'unknown'}). Choose MP4, M4V, WebM, OGG, MOV, or MKV.`
      );
      return;
    }
    if (!targetVideo && !title.trim()) {
      setError('Please enter a title for this media item.');
      return;
    }

    setBusy(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      const res = await window.memberVault.media.importFile({
        filePath: picked.filePath,
        videoId: targetVideo?.id,
        storageMode,
        title: targetVideo ? undefined : title.trim(),
        channelName: targetVideo ? undefined : channelName.trim() || undefined,
        description: targetVideo ? undefined : description.trim() || undefined,
        playlistIds: targetVideo ? undefined : selectedPlaylists,
        tags: targetVideo ? undefined : tags
      });

      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      if (!res.data) return;

      notify(
        'success',
        storageMode === 'managed_copy'
          ? 'Media copied to MemberVault and marked Available offline.'
          : 'Media referenced locally and marked Available offline.'
      );
      bumpRefresh();
      closeImportModal();
      if (res.data.video) {
        navigate('video_detail', { videoId: res.data.video.id });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={importModal.open}
      title={targetVideo ? `Attach Authorized Media` : 'Import Authorized Local Video'}
      subtitle={
        targetVideo
          ? `Attach a creator-provided or authorized file to "${targetVideo.title}".`
          : 'Import video files you are permitted to store and watch offline.'
      }
      onClose={closeImportModal}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Video File *
          </label>
          <button
            type="button"
            onClick={handlePickFile}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-4 text-left transition hover:border-indigo-500"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-strong)'
            }}
          >
            <div className="flex min-w-0 items-center gap-3">
              <FileVideo
                className="h-6 w-6 shrink-0"
                style={{ color: picked ? 'var(--success)' : 'var(--accent)' }}
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  {picked ? picked.fileName : 'Choose a local video file...'}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {picked
                    ? `${formatBytes(picked.fileSizeBytes)} · ${picked.mimeType}`
                    : 'Supported: MP4 (H.264/AAC), M4V, WebM, OGG, MOV, MKV'}
                </div>
              </div>
            </div>
            <FolderOpen className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          </button>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Storage Mode
          </label>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setStorageMode('managed_copy')}
              className="flex items-start gap-2.5 rounded-xl border p-3 text-left transition"
              style={{
                backgroundColor:
                  storageMode === 'managed_copy' ? 'var(--accent-soft)' : 'var(--bg-surface-2)',
                borderColor: storageMode === 'managed_copy' ? 'var(--accent)' : 'var(--border)'
              }}
            >
              <Copy
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{
                  color: storageMode === 'managed_copy' ? 'var(--accent)' : 'var(--text-muted)'
                }}
              />
              <div>
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Copy into MemberVault
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Safer if the original file is moved. Uses extra disk space.
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStorageMode('external_reference')}
              className="flex items-start gap-2.5 rounded-xl border p-3 text-left transition"
              style={{
                backgroundColor:
                  storageMode === 'external_reference'
                    ? 'var(--accent-soft)'
                    : 'var(--bg-surface-2)',
                borderColor:
                  storageMode === 'external_reference' ? 'var(--accent)' : 'var(--border)'
              }}
            >
              <Link2
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{
                  color:
                    storageMode === 'external_reference' ? 'var(--accent)' : 'var(--text-muted)'
                }}
              />
              <div>
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Reference original location
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  No copy made. Marked Missing if the file is moved or unmounted.
                </div>
              </div>
            </button>
          </div>
        </div>

        {!targetVideo && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Video title"
                  className="mv-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Creator / Source
                </label>
                <input
                  type="text"
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  placeholder="Creator name"
                  className="mv-input w-full px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="workshop, offline, lecture"
                className="mv-input w-full px-3 py-2 text-sm"
              />
            </div>

            {playlists.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Add to Playlists
                </label>
                <div className="flex flex-wrap gap-2">
                  {playlists.map((pl) => {
                    const active = selectedPlaylists.includes(pl.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => togglePlaylist(pl.id)}
                        className="rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface-2)',
                          borderColor: active ? 'var(--accent)' : 'var(--border)',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)'
                        }}
                      >
                        {pl.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {error && (
          <div
            className="rounded-lg border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)'
            }}
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={closeImportModal}
            disabled={busy}
            className="mv-btn-secondary px-4 py-2 text-sm"
          >
            Cancel
          </button>
          <button type="submit" disabled={busy || !picked} className="mv-btn-primary px-4 py-2 text-sm">
            {busy
              ? storageMode === 'managed_copy'
                ? 'Copying file...'
                : 'Importing...'
              : 'Import Offline Media'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
