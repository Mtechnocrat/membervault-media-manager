import {
  Bookmark,
  ExternalLink,
  Film,
  HardDrive,
  MessageSquare,
  Play,
  Trash2,
  Edit3
} from 'lucide-react';
import type { VideoWithMeta } from '@shared/types';
import { AvailabilityBadge, CompletionBadge, VisibilityBadge } from '../common/Badges';
import { calcProgressPercent, formatDuration } from '../../utils/format';

interface VideoCardProps {
  video: VideoWithMeta;
  layout?: 'grid' | 'list';
  onOpen: (video: VideoWithMeta) => void;
  onOpenOnline?: (video: VideoWithMeta) => void;
  onEdit?: (video: VideoWithMeta) => void;
  onDelete?: (video: VideoWithMeta) => void;
}

export function VideoCard({
  video,
  layout = 'grid',
  onOpen,
  onOpenOnline,
  onEdit,
  onDelete
}: VideoCardProps) {
  const pct = calcProgressPercent(
    video.progress?.positionSeconds,
    video.progress?.durationSeconds ?? video.durationSeconds
  );

  if (layout === 'list') {
    return (
      <div
        className="mv-card group flex items-center gap-4 p-3 transition hover:border-indigo-500/50"
      >
        <button
          type="button"
          onClick={() => onOpen(video)}
          className="relative flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg"
          style={{ backgroundColor: 'var(--bg-surface-2)' }}
          aria-label={`Open ${video.title}`}
        >
          {video.thumbnailUrl ? (
            <img
              src={video.thumbnailUrl}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : video.availability === 'available_offline' ? (
            <HardDrive className="h-6 w-6" style={{ color: 'var(--success)' }} />
          ) : (
            <Film className="h-6 w-6" style={{ color: 'var(--text-muted)' }} />
          )}
          {video.durationSeconds !== null && (
            <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
              {formatDuration(video.durationSeconds)}
            </span>
          )}
          {pct > 0 && (
            <div className="absolute right-0 bottom-0 left-0 h-1 bg-black/40">
              <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
            </div>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onOpen(video)}
            className="block max-w-full truncate text-left text-sm font-semibold transition hover:text-indigo-400"
            style={{ color: 'var(--text-primary)' }}
          >
            {video.title}
          </button>
          <div className="mt-0.5 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
            {video.channelName || (video.sourceType === 'local' ? 'Local media' : 'Channel unspecified')}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <AvailabilityBadge status={video.availability} />
            <VisibilityBadge visibility={video.visibility} />
            <CompletionBadge status={video.completionStatus} />
            {video.tags.slice(0, 3).map((tag) => (
              <span
                key={tag.id}
                className="rounded-md px-1.5 py-0.5 text-[10px]"
                style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
              >
                #{tag.name}
              </span>
            ))}
          </div>
        </div>

        <div className="hidden items-center gap-3 text-xs sm:flex" style={{ color: 'var(--text-muted)' }}>
          {video.noteCount > 0 && (
            <span className="inline-flex items-center gap-1" title="Notes">
              <MessageSquare className="h-3.5 w-3.5" />
              {video.noteCount}
            </span>
          )}
          {video.bookmarkCount > 0 && (
            <span className="inline-flex items-center gap-1" title="Bookmarks">
              <Bookmark className="h-3.5 w-3.5" />
              {video.bookmarkCount}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {video.availability === 'available_offline' ? (
            <button
              type="button"
              onClick={() => onOpen(video)}
              className="mv-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
            >
              <Play className="h-3 w-3" />
              Play
            </button>
          ) : (
            video.canonicalUrl &&
            onOpenOnline && (
              <button
                type="button"
                onClick={() => onOpenOnline(video)}
                className="mv-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                <ExternalLink className="h-3 w-3" />
                YouTube
              </button>
            )
          )}
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(video)}
              aria-label={`Edit ${video.title}`}
              className="rounded-lg p-1.5 transition hover:bg-white/10"
              style={{ color: 'var(--text-muted)' }}
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(video)}
              aria-label={`Remove ${video.title}`}
              className="rounded-lg p-1.5 transition hover:bg-red-500/15 hover:text-red-400"
              style={{ color: 'var(--text-muted)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mv-card group flex flex-col overflow-hidden transition hover:border-indigo-500/50">
      <button
        type="button"
        onClick={() => onOpen(video)}
        className="relative flex aspect-video w-full items-center justify-center overflow-hidden"
        style={{ backgroundColor: 'var(--bg-surface-2)' }}
        aria-label={`Open ${video.title}`}
      >
        {video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt=""
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            {video.availability === 'available_offline' ? (
              <HardDrive className="h-8 w-8" style={{ color: 'var(--success)' }} />
            ) : (
              <Film className="h-8 w-8" style={{ color: 'var(--text-muted)' }} />
            )}
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {video.availability === 'available_offline' ? 'Local media' : 'Online link'}
            </span>
          </div>
        )}

        {video.durationSeconds !== null && (
          <span className="absolute right-2 bottom-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white">
            {formatDuration(video.durationSeconds)}
          </span>
        )}

        {pct > 0 && (
          <div className="absolute right-0 bottom-0 left-0 h-1 bg-black/40">
            <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col p-3.5">
        <button
          type="button"
          onClick={() => onOpen(video)}
          className="line-clamp-2 text-left text-sm font-semibold leading-snug transition hover:text-indigo-400"
          style={{ color: 'var(--text-primary)' }}
        >
          {video.title}
        </button>
        <div className="mt-1 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
          {video.channelName || (video.sourceType === 'local' ? 'Local media' : 'Channel unspecified')}
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <AvailabilityBadge status={video.availability} />
          <VisibilityBadge visibility={video.visibility} />
        </div>

        {video.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {video.tags.slice(0, 3).map((t) => (
              <span
                key={t.id}
                className="rounded px-1.5 py-0.5 text-[10px]"
                style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
              >
                #{t.name}
              </span>
            ))}
            {video.tags.length > 3 && (
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                +{video.tags.length - 3}
              </span>
            )}
          </div>
        )}

        <div
          className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs"
          style={{ borderColor: 'var(--border)', marginTop: '12px' }}
        >
          <CompletionBadge status={video.completionStatus} />

          <div className="flex items-center gap-1">
            {video.canonicalUrl && onOpenOnline && (
              <button
                type="button"
                onClick={() => onOpenOnline(video)}
                title="Open on YouTube"
                aria-label={`Open ${video.title} on YouTube`}
                className="rounded-md p-1.5 transition hover:bg-white/10"
                style={{ color: 'var(--text-muted)' }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(video)}
                title="Edit"
                aria-label={`Edit ${video.title}`}
                className="rounded-md p-1.5 transition hover:bg-white/10"
                style={{ color: 'var(--text-muted)' }}
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(video)}
                title="Remove"
                aria-label={`Remove ${video.title}`}
                className="rounded-md p-1.5 transition hover:bg-red-500/15 hover:text-red-400"
                style={{ color: 'var(--text-muted)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
