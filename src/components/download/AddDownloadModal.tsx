import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Download, Globe, Info, Search } from 'lucide-react';
import type { DownloadQueue, ProbeUrlResult, VideoWithMeta } from '@shared/types';
import { useApp } from '../../app/AppContext';
import { formatBytes } from '../../utils/format';
import { Modal } from '../common/Modal';

interface AddDownloadModalProps {
  open: boolean;
  targetVideo?: VideoWithMeta | null;
  defaultUrl?: string;
  queues: DownloadQueue[];
  onClose: () => void;
  onEnqueued: () => void;
}

export function AddDownloadModal({
  open,
  targetVideo = null,
  defaultUrl = '',
  queues,
  onClose,
  onEnqueued
}: AddDownloadModalProps) {
  const { playlists, notify } = useApp();

  const [sourceUrl, setSourceUrl] = useState('');
  const [title, setTitle] = useState('');
  const [channelName, setChannelName] = useState('');
  const [queueId, setQueueId] = useState('default');
  const [priority, setPriority] = useState(0);
  const [expectedSha256, setExpectedSha256] = useState('');
  const [selectedPlaylists, setSelectedPlaylists] = useState<string[]>([]);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<ProbeUrlResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSourceUrl(defaultUrl || targetVideo?.authorizedMediaUrl || '');
    setTitle(targetVideo?.title ?? '');
    setChannelName(targetVideo?.channelName ?? '');
    setQueueId(queues[0]?.id ?? 'default');
    setPriority(0);
    setExpectedSha256('');
    setSelectedPlaylists([]);
    setProbeResult(null);
    setError(null);
  }, [open, defaultUrl, targetVideo, queues]);

  const handleProbe = async () => {
    if (!sourceUrl.trim()) return;
    setProbing(true);
    setError(null);
    setProbeResult(null);
    try {
      const res = await window.memberVault.downloads.probeUrl(sourceUrl.trim());
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setProbeResult(res.data);
      if (res.data.downloadable && res.data.fileName && !title.trim() && !targetVideo) {
        setTitle(res.data.fileName.replace(/\.[^.]+$/, ''));
      }
    } finally {
      setProbing(false);
    }
  };

  const togglePlaylist = (id: string) => {
    setSelectedPlaylists((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!sourceUrl.trim()) {
      setError('Please enter a creator-authorized HTTPS media URL.');
      return;
    }

    if (probeResult && !probeResult.downloadable) {
      setError(probeResult.reason ?? 'This URL cannot be downloaded directly.');
      return;
    }

    setBusy(true);
    try {
      const res = await window.memberVault.downloads.enqueue({
        sourceUrl: sourceUrl.trim(),
        videoId: targetVideo?.id,
        queueId,
        priority,
        expectedSha256: expectedSha256.trim() || null,
        title: targetVideo ? undefined : title.trim() || undefined,
        channelName: targetVideo ? undefined : channelName.trim() || null,
        playlistIds: targetVideo ? undefined : selectedPlaylists
      });

      if (!res.ok) {
        setError(res.error.message);
        return;
      }

      notify('success', `Queued download for "${res.data.videoTitle}".`);
      onEnqueued();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={targetVideo ? 'Download Authorized Media' : 'Add Authorized Download'}
      subtitle="Queue direct HTTPS video links provided by creators or sources you are permitted to save offline."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div
          className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs"
          style={{
            backgroundColor: 'var(--online-soft)',
            borderColor: 'var(--online)',
            color: 'var(--text-secondary)'
          }}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--online)' }} />
          <span>
            Supports direct HTTPS video files (MP4, WebM, MOV, MKV, OGG). YouTube links (including
            Members-only) are <strong>online-only</strong> and cannot be downloaded here. Watch them
            on YouTube, or use YouTube’s official offline viewing feature when it is available for
            that video and account.
          </span>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Authorized HTTPS Media URL *
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Globe
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => {
                  setSourceUrl(e.target.value);
                  setProbeResult(null);
                }}
                placeholder="https://cdn.creator.example/lessons/lesson-01.mp4"
                className="mv-input w-full py-2 pr-3 pl-9 text-sm"
              />
            </div>
            <button
              type="button"
              disabled={!sourceUrl.trim() || probing}
              onClick={() => void handleProbe()}
              className="mv-btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Search className="h-3.5 w-3.5" />
              {probing ? 'Checking...' : 'Check URL'}
            </button>
          </div>
        </div>

        {probeResult && (
          <div
            className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs"
            style={{
              backgroundColor: probeResult.downloadable
                ? 'var(--success-soft)'
                : 'var(--warning-soft)',
              borderColor: probeResult.downloadable ? 'var(--success)' : 'var(--warning)',
              color: 'var(--text-primary)'
            }}
          >
            {probeResult.downloadable ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--success)' }} />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--warning)' }} />
            )}
            <div className="space-y-0.5">
              {probeResult.downloadable ? (
                <>
                  <div className="font-semibold">Eligible authorized media detected</div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    {probeResult.fileName} · {probeResult.mimeType} ·{' '}
                    {probeResult.totalBytes !== null
                      ? formatBytes(probeResult.totalBytes)
                      : 'Unknown size'}{' '}
                    · {probeResult.supportsRange ? 'Pause/Resume supported' : 'No Range resume'}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-semibold">
                    {probeResult.provider === 'youtube'
                      ? 'YouTube URL — Online only'
                      : 'Not eligible for direct download'}
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>{probeResult.reason}</div>
                </>
              )}
            </div>
          </div>
        )}

        {!targetVideo && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-detected from URL if blank"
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
                placeholder="Optional creator name"
                className="mv-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Download Queue
            </label>
            <select
              value={queueId}
              onChange={(e) => setQueueId(e.target.value)}
              className="mv-input w-full px-3 py-2 text-sm"
            >
              {queues.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} (max {q.maxConcurrency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value))}
              className="mv-input w-full px-3 py-2 text-sm"
            >
              <option value={10}>High</option>
              <option value={0}>Normal</option>
              <option value={-5}>Low</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Expected SHA-256 Checksum (optional)
          </label>
          <input
            type="text"
            value={expectedSha256}
            onChange={(e) => setExpectedSha256(e.target.value)}
            placeholder="64-character hex checksum for integrity verification"
            className="mv-input w-full px-3 py-2 font-mono text-xs"
          />
        </div>

        {!targetVideo && playlists.length > 0 && (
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
          <button type="button" onClick={onClose} className="mv-btn-secondary px-4 py-2 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || Boolean(probeResult && !probeResult.downloadable)}
            className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
          >
            <Download className="h-4 w-4" />
            {busy ? 'Queueing...' : 'Add to Queue'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
