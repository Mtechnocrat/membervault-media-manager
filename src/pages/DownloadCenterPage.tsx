import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, FolderPlus, Plus, Trash2 } from 'lucide-react';
import type { DownloadItem, DownloadQueue } from '@shared/types';
import { useApp } from '../app/AppContext';
import { AddDownloadModal } from '../components/download/AddDownloadModal';
import { DownloadRowCard } from '../components/download/DownloadRowCard';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';

export function DownloadCenterPage() {
  const { navigate, refreshToken, bumpRefresh, notify, settings } = useApp();

  const [queues, setQueues] = useState<DownloadQueue[]>([]);
  const [selectedQueueId, setSelectedQueueId] = useState<string>('all');
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newQueueOpen, setNewQueueOpen] = useState(false);
  const [newQueueName, setNewQueueName] = useState('');
  const [newQueueConcurrency, setNewQueueConcurrency] = useState(2);

  const loadData = useCallback(async () => {
    const [qRes, dRes] = await Promise.all([
      window.memberVault.downloads.listQueues(),
      window.memberVault.downloads.list(selectedQueueId)
    ]);
    if (qRes.ok) setQueues(qRes.data);
    if (dRes.ok) setDownloads(dRes.data);
    setLoading(false);
  }, [selectedQueueId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshToken]);

  useEffect(() => {
    const unsubscribe = window.memberVault.downloads.onProgress((evt) => {
      setDownloads((prev) =>
        prev.map((item) =>
          item.id === evt.downloadId
            ? {
                ...item,
                status: evt.status,
                progressPercent: evt.progressPercent,
                downloadedBytes: evt.downloadedBytes,
                totalBytes: evt.totalBytes,
                speedBytesPerSec: evt.speedBytesPerSec,
                etaSeconds: evt.etaSeconds,
                supportsRange: evt.supportsRange,
                errorMessage: evt.errorMessage
              }
            : item
        )
      );
      if (evt.status === 'completed' || evt.status === 'failed' || evt.status === 'cancelled') {
        void loadData();
        bumpRefresh();
      }
    });
    return unsubscribe;
  }, [loadData, bumpRefresh]);

  const sections = useMemo(() => {
    const active = downloads.filter((d) => d.status === 'downloading');
    const queued = downloads.filter((d) => d.status === 'queued' || d.status === 'paused');
    const completed = downloads.filter((d) => d.status === 'completed');
    const failed = downloads.filter((d) => d.status === 'failed' || d.status === 'cancelled');
    return { active, queued, completed, failed };
  }, [downloads]);

  const handlePause = async (id: string) => {
    const res = await window.memberVault.downloads.pause(id);
    if (!res.ok) notify('error', res.error.message);
    void loadData();
  };

  const handleResume = async (id: string) => {
    const res = await window.memberVault.downloads.resume(id);
    if (!res.ok) notify('error', res.error.message);
    void loadData();
  };

  const handleCancel = async (id: string) => {
    const res = await window.memberVault.downloads.cancel(id);
    if (!res.ok) notify('error', res.error.message);
    else notify('info', 'Download cancelled.');
    void loadData();
  };

  const handleRetry = async (id: string) => {
    const res = await window.memberVault.downloads.retry(id);
    if (!res.ok) notify('error', res.error.message);
    else notify('info', 'Download re-queued.');
    void loadData();
  };

  const handleRemove = async (id: string) => {
    const res = await window.memberVault.downloads.removeHistory(id);
    if (!res.ok) notify('error', res.error.message);
    void loadData();
  };

  const handleSetPriority = async (id: string, priority: number) => {
    const res = await window.memberVault.downloads.setPriority(id, priority);
    if (!res.ok) notify('error', res.error.message);
    void loadData();
  };

  const handleMoveQueue = async (id: string, queueId: string) => {
    const res = await window.memberVault.downloads.moveQueue(id, queueId);
    if (!res.ok) notify('error', res.error.message);
    else notify('info', 'Moved download to selected queue.');
    void loadData();
  };

  const handleOpenFile = async (id: string) => {
    const res = await window.memberVault.downloads.openFile(id);
    if (!res.ok) notify('error', res.error.message);
  };

  const handleClearFinished = async () => {
    const res = await window.memberVault.downloads.clearFinished();
    if (!res.ok) notify('error', res.error.message);
    else notify('info', `Cleared ${res.data} finished history item(s).`);
    void loadData();
  };

  const handleCreateQueue = async (e: FormEvent) => {
    e.preventDefault();
    if (!newQueueName.trim()) return;
    const res = await window.memberVault.downloads.createQueue({
      name: newQueueName.trim(),
      maxConcurrency: newQueueConcurrency
    });
    if (!res.ok) {
      notify('error', res.error.message);
      return;
    }
    setNewQueueName('');
    setNewQueueConcurrency(2);
    setNewQueueOpen(false);
    notify('success', `Created queue "${res.data.name}".`);
    void loadData();
  };

  const renderSection = (title: string, items: DownloadItem[], emptyText: string) => (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          {title} ({items.length})
        </h2>
      </div>
      {items.length === 0 ? (
        <div
          className="rounded-xl border border-dashed px-4 py-5 text-xs"
          style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        >
          {emptyText}
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <DownloadRowCard
              key={item.id}
              item={item}
              queues={queues}
              onPause={(id) => void handlePause(id)}
              onResume={(id) => void handleResume(id)}
              onCancel={(id) => void handleCancel(id)}
              onRetry={(id) => void handleRetry(id)}
              onRemove={(id) => void handleRemove(id)}
              onSetPriority={(id, p) => void handleSetPriority(id, p)}
              onMoveQueue={(id, q) => void handleMoveQueue(id, q)}
              onOpenFile={(id) => void handleOpenFile(id)}
              onOpenVideo={(videoId) => navigate('video_detail', { videoId })}
            />
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Download Center
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Manage creator-authorized HTTPS media downloads. Max global concurrency:{' '}
            <strong>{settings?.maxConcurrentDownloads ?? 2}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setNewQueueOpen(true)}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Queue
          </button>
          {(sections.completed.length > 0 || sections.failed.length > 0) && (
            <button
              type="button"
              onClick={() => void handleClearFinished()}
              className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </button>
          )}
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="mv-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Authorized Download
          </button>
        </div>
      </div>

      {/* Queue Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedQueueId('all')}
          className="rounded-lg border px-3 py-1.5 text-xs font-medium transition"
          style={{
            backgroundColor:
              selectedQueueId === 'all' ? 'var(--accent-soft)' : 'var(--bg-surface)',
            borderColor: selectedQueueId === 'all' ? 'var(--accent)' : 'var(--border)',
            color: selectedQueueId === 'all' ? 'var(--accent)' : 'var(--text-secondary)'
          }}
        >
          All Queues ({downloads.length})
        </button>
        {queues.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => setSelectedQueueId(q.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition"
            style={{
              backgroundColor:
                selectedQueueId === q.id ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: selectedQueueId === q.id ? 'var(--accent)' : 'var(--border)',
              color: selectedQueueId === q.id ? 'var(--accent)' : 'var(--text-secondary)'
            }}
          >
            <span>{q.name}</span>
            <span
              className="rounded px-1.5 py-0.5 text-[10px]"
              style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
            >
              {q.activeCount}/{q.queuedCount}
            </span>
          </button>
        ))}
      </div>

      {loading && downloads.length === 0 ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading downloads...
        </div>
      ) : downloads.length === 0 ? (
        <EmptyState
          icon={<Download className="h-6 w-6" />}
          title="No downloads yet"
          description="Add a creator-authorized direct HTTPS video URL (MP4, WebM, MOV, MKV, OGG) to queue an offline download with pause/resume, SHA-256 verification, and automatic Offline Media registration."
          action={
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Authorized Download
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          {renderSection(
            'Active Downloads',
            sections.active,
            'No downloads currently transferring.'
          )}
          {renderSection(
            'Queued & Paused Downloads',
            sections.queued,
            'Queue is empty.'
          )}
          {renderSection(
            'Completed Downloads',
            sections.completed,
            'No completed downloads in history.'
          )}
          {renderSection(
            'Failed & Cancelled Downloads',
            sections.failed,
            'No failed or cancelled downloads.'
          )}
        </div>
      )}

      <AddDownloadModal
        open={addModalOpen}
        queues={queues}
        onClose={() => setAddModalOpen(false)}
        onEnqueued={() => {
          void loadData();
          bumpRefresh();
        }}
      />

      <Modal
        open={newQueueOpen}
        title="Create Download Queue"
        maxWidthClass="max-w-sm"
        onClose={() => setNewQueueOpen(false)}
      >
        <form onSubmit={handleCreateQueue} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Queue Name *
            </label>
            <input
              type="text"
              value={newQueueName}
              onChange={(e) => setNewQueueName(e.target.value)}
              placeholder="e.g. Lectures, Workshops"
              autoFocus
              className="mv-input w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Max Concurrent Downloads ({newQueueConcurrency})
            </label>
            <input
              type="range"
              min={1}
              max={6}
              value={newQueueConcurrency}
              onChange={(e) => setNewQueueConcurrency(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewQueueOpen(false)}
              className="mv-btn-secondary px-3.5 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="mv-btn-primary px-4 py-2 text-xs">
              Create Queue
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
