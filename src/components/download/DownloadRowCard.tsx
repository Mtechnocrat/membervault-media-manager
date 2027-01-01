import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Film,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react';
import type { DownloadItem, DownloadQueue } from '@shared/types';
import { formatBytes, formatEta, formatSpeed } from '../../utils/format';

interface DownloadRowCardProps {
  item: DownloadItem;
  queues: DownloadQueue[];
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onSetPriority: (id: string, priority: number) => void;
  onMoveQueue: (id: string, queueId: string) => void;
  onOpenFile: (id: string) => void;
  onOpenVideo: (videoId: string) => void;
}

export function DownloadRowCard({
  item,
  queues,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
  onSetPriority,
  onMoveQueue,
  onOpenFile,
  onOpenVideo
}: DownloadRowCardProps) {
  const statusColor =
    item.status === 'completed'
      ? 'var(--success)'
      : item.status === 'failed'
        ? 'var(--danger)'
        : item.status === 'paused'
          ? 'var(--warning)'
          : item.status === 'cancelled'
            ? 'var(--text-muted)'
            : 'var(--accent)';

  const statusBg =
    item.status === 'completed'
      ? 'var(--success-soft)'
      : item.status === 'failed'
        ? 'var(--danger-soft)'
        : item.status === 'paused'
          ? 'var(--warning-soft)'
          : item.status === 'cancelled'
            ? 'var(--bg-surface-2)'
            : 'var(--accent-soft)';

  const providerLabel = item.sourceProvider === 'authorized_http' ? 'Authorized HTTPS' : 'YouTube';

  return (
    <div className="mv-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={() =>
          item.mimeType === 'application/zip' && item.status === 'completed'
            ? onOpenFile(item.id)
            : onOpenVideo(item.videoId)
        }
        className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg"
        style={{ backgroundColor: 'var(--bg-surface-2)' }}
        aria-label={`Open ${item.videoTitle}`}
      >
        {item.thumbnailUrl ? (
          <img src={item.thumbnailUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <Film className="h-6 w-6" style={{ color: 'var(--text-muted)' }} />
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() =>
                item.mimeType === 'application/zip' && item.status === 'completed'
                  ? onOpenFile(item.id)
                  : onOpenVideo(item.videoId)
              }
              className="block max-w-full truncate text-left text-sm font-semibold hover:text-rose-400"
              style={{ color: 'var(--text-primary)' }}
            >
              {item.videoTitle}
            </button>
            <div
              className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              <span
                className="rounded-full px-2 py-0.5 font-medium"
                style={{ backgroundColor: statusBg, color: statusColor }}
              >
                {item.status.toUpperCase()}
              </span>
              <span>{providerLabel}</span>
              {item.fileName && <span className="truncate">{item.fileName}</span>}
              {item.supportsRange && (
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px]">Resumable</span>
              )}
              {item.priority > 0 && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                  style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                >
                  High Priority
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(item.status === 'queued' || item.status === 'paused') && (
              <>
                <button
                  type="button"
                  onClick={() => onSetPriority(item.id, item.priority + 5)}
                  title="Increase priority"
                  aria-label="Increase priority"
                  className="rounded-md p-1.5 hover:bg-white/10"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSetPriority(item.id, item.priority - 5)}
                  title="Decrease priority"
                  aria-label="Decrease priority"
                  className="rounded-md p-1.5 hover:bg-white/10"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                {queues.length > 1 && (
                  <select
                    value={item.queueId}
                    onChange={(e) => onMoveQueue(item.id, e.target.value)}
                    aria-label="Move to queue"
                    className="mv-input px-2 py-1 text-[11px]"
                  >
                    {queues.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}

            {item.status === 'downloading' && (
              <button
                type="button"
                onClick={() => onPause(item.id)}
                className="mv-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                <Pause className="h-3 w-3" />
                Pause
              </button>
            )}

            {item.status === 'queued' && (
              <button
                type="button"
                onClick={() => onPause(item.id)}
                className="mv-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                <Pause className="h-3 w-3" />
                Hold
              </button>
            )}

            {item.status === 'paused' && (
              <button
                type="button"
                onClick={() => onResume(item.id)}
                className="mv-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                <Play className="h-3 w-3" />
                Resume
              </button>
            )}

            {(item.status === 'downloading' ||
              item.status === 'queued' ||
              item.status === 'paused') && (
              <button
                type="button"
                onClick={() => onCancel(item.id)}
                title="Cancel download"
                aria-label="Cancel download"
                className="mv-btn-secondary inline-flex items-center gap-1 px-2 py-1.5 text-xs text-red-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {(item.status === 'failed' || item.status === 'cancelled') && (
              <button
                type="button"
                onClick={() => onRetry(item.id)}
                className="mv-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                <RotateCcw className="h-3 w-3" />
                Retry
              </button>
            )}

            {item.status === 'completed' && (
              <>
                {item.mimeType === 'application/zip' ? (
                  <span className="text-xs">ZIP · Show in folder</span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      item.mimeType === 'application/zip' && item.status === 'completed'
                        ? onOpenFile(item.id)
                        : onOpenVideo(item.videoId)
                    }
                    className="mv-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                  >
                    <Play className="h-3 w-3" />
                    Play Offline
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenFile(item.id)}
                  title="Open downloaded file in folder"
                  aria-label="Open downloaded file in folder"
                  className="mv-btn-secondary inline-flex items-center gap-1 px-2 py-1.5 text-xs"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {(item.status === 'completed' ||
              item.status === 'failed' ||
              item.status === 'cancelled') && (
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                title="Remove from history"
                aria-label="Remove from download history"
                className="rounded-md p-1.5 hover:bg-red-500/15 hover:text-red-400"
                style={{ color: 'var(--text-muted)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div
            className="h-2 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--bg-surface-2)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${item.status === 'completed' ? 100 : item.progressPercent}%`,
                backgroundColor: statusColor
              }}
            />
          </div>
          <div
            className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>
              {formatBytes(item.downloadedBytes)}
              {item.totalBytes !== null ? ` / ${formatBytes(item.totalBytes)}` : ''} (
              {item.status === 'completed' ? 100 : item.progressPercent.toFixed(1)}%)
            </span>
            <div className="flex items-center gap-3">
              {item.status === 'downloading' && (
                <>
                  <span>{formatSpeed(item.speedBytesPerSec)}</span>
                  <span>ETA {formatEta(item.etaSeconds)}</span>
                </>
              )}
              {item.status === 'completed' && (
                <span
                  className="inline-flex items-center gap-1"
                  style={{ color: 'var(--success)' }}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Saved offline
                  {item.actualSha256 ? ` · SHA-256 ${item.actualSha256.slice(0, 8)}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        {item.errorMessage && item.status === 'failed' && (
          <div
            className="flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px]"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)'
            }}
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{item.errorMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
