import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark as BookmarkIcon,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Globe,
  MessageSquare,
  RefreshCw,
  Search,
  Subtitles,
  Trash2,
  Upload
} from 'lucide-react';
import type {
  Bookmark,
  CompletionStatus,
  DownloadQueue,
  Note,
  PlaybackInfo,
  VideoWithMeta
} from '@shared/types';
import { useApp } from '../app/AppContext';
import {
  AvailabilityBadge,
  CompletionBadge,
  VisibilityBadge
} from '../components/common/Badges';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { LocalVideoPlayer } from '../components/player/LocalVideoPlayer';
import { AddDownloadModal } from '../components/download/AddDownloadModal';
import { calcProgressPercent, formatBytes, formatDate, formatDuration } from '../utils/format';

export function VideoDetailPage() {
  const {
    selectedVideoId,
    initialSeekSeconds,
    clearInitialSeek,
    settings,
    playlists,
    navigate,
    openEditVideo,
    openImportMedia,
    refreshToken,
    bumpRefresh,
    notify
  } = useApp();

  const [video, setVideo] = useState<VideoWithMeta | null>(null);
  const [playbackInfo, setPlaybackInfo] = useState<PlaybackInfo | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);

  const [noteBody, setNoteBody] = useState('');
  const [noteTimestamp, setNoteTimestamp] = useState<number | null>(null);
  const [bookmarkTitle, setBookmarkTitle] = useState('');
  const [bookmarkTimestamp, setBookmarkTimestamp] = useState<number>(0);
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; nonce: number } | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [refreshingMeta, setRefreshingMeta] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [downloadQueues, setDownloadQueues] = useState<DownloadQueue[]>([]);

  const openAuthorizedDownload = async () => {
    const qRes = await window.memberVault.downloads.listQueues();
    if (qRes.ok) setDownloadQueues(qRes.data);
    setDownloadModalOpen(true);
  };

  const loadAll = useCallback(async () => {
    if (!selectedVideoId) return;
    setLoading(true);
    const [vRes, nRes, bRes] = await Promise.all([
      window.memberVault.videos.get(selectedVideoId),
      window.memberVault.learning.listNotes(selectedVideoId),
      window.memberVault.learning.listBookmarks(selectedVideoId)
    ]);

    if (vRes.ok) {
      setVideo(vRes.data);
      if (vRes.data.mediaFile && vRes.data.mediaFile.availability === 'available') {
        const pRes = await window.memberVault.media.getPlaybackInfo(selectedVideoId);
        if (pRes.ok) setPlaybackInfo(pRes.data);
        else setPlaybackInfo(null);
      } else {
        setPlaybackInfo(null);
      }
    } else {
      setVideo(null);
    }

    if (nRes.ok) setNotes(nRes.data);
    if (bRes.ok) setBookmarks(bRes.data);
    setLoading(false);
  }, [selectedVideoId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshToken]);

  const handleOpenOnline = async () => {
    if (!video) return;
    const res = await window.memberVault.videos.openOnline(video.id);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('info', 'Opened official YouTube page in your default browser.');
      bumpRefresh();
    }
  };

  const handleRefreshMetadata = async () => {
    if (!video) return;
    setRefreshingMeta(true);
    try {
      const res = await window.memberVault.videos.refreshMetadata(video.id);
      if (!res.ok) notify('error', res.error.message);
      else {
        notify('success', 'Refreshed public metadata from YouTube Data API.');
        bumpRefresh();
      }
    } finally {
      setRefreshingMeta(false);
    }
  };

  const handleCompletionChange = async (status: CompletionStatus) => {
    if (!video) return;
    const res = await window.memberVault.videos.update(video.id, { completionStatus: status });
    if (!res.ok) notify('error', res.error.message);
    else bumpRefresh();
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!video || !noteBody.trim()) return;
    const res = await window.memberVault.learning.createNote({
      videoId: video.id,
      body: noteBody.trim(),
      timestampSeconds: noteTimestamp
    });
    if (!res.ok) notify('error', res.error.message);
    else {
      setNoteBody('');
      setNoteTimestamp(null);
      notify('success', 'Note saved.');
      void loadAll();
    }
  };

  const handleAddBookmark = async (e: FormEvent) => {
    e.preventDefault();
    if (!video || !bookmarkTitle.trim()) return;
    const res = await window.memberVault.learning.createBookmark({
      videoId: video.id,
      title: bookmarkTitle.trim(),
      timestampSeconds: bookmarkTimestamp
    });
    if (!res.ok) notify('error', res.error.message);
    else {
      setBookmarkTitle('');
      notify('success', 'Bookmark added.');
      void loadAll();
    }
  };

  const handleLocateMissing = async () => {
    if (!video?.mediaFile) return;
    const res = await window.memberVault.media.locateFile(video.mediaFile.id);
    if (!res.ok) notify('error', res.error.message);
    else if (res.data) {
      notify('success', 'Relocated media file.');
      bumpRefresh();
    }
  };

  const handleAttachSubtitle = async () => {
    if (!video?.mediaFile) return;
    const res = await window.memberVault.media.pickSubtitle(video.mediaFile.id);
    if (!res.ok) notify('error', res.error.message);
    else if (res.data) {
      notify('success', 'Subtitle file attached.');
      bumpRefresh();
    }
  };

  const handleRemoveSubtitle = async () => {
    if (!video?.mediaFile) return;
    const res = await window.memberVault.media.removeSubtitle(video.mediaFile.id);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('info', 'Subtitle removed.');
      bumpRefresh();
    }
  };

  const handleDeleteVideo = async () => {
    if (!video) return;
    const res = await window.memberVault.videos.remove(video.id);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('success', 'Removed item from library. External files were not deleted.');
      setDeleteOpen(false);
      bumpRefresh();
      navigate('library');
    }
  };

  if (loading && !video) {
    return (
      <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
        Loading item...
      </div>
    );
  }

  if (!video) {
    return (
      <EmptyState
        icon={<ArrowLeft className="h-6 w-6" />}
        title="Item not found"
        description="This record may have been removed from your library."
        action={
          <button
            type="button"
            onClick={() => navigate('library')}
            className="mv-btn-secondary px-4 py-2 text-xs"
          >
            Back to Library
          </button>
        }
      />
    );
  }

  const pct = calcProgressPercent(
    video.progress?.positionSeconds,
    video.progress?.durationSeconds ?? video.durationSeconds
  );
  const videoPlaylists = playlists.filter((p) => video.playlistIds.includes(p.id));

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('library')}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Library
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {video.youtubeVideoId && settings?.youtubeApiKeyConfigured && (
            <button
              type="button"
              onClick={() => void handleRefreshMetadata()}
              disabled={refreshingMeta}
              className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingMeta ? 'animate-spin' : ''}`} />
              Refresh Public Info
            </button>
          )}
          <button
            type="button"
            onClick={() => openEditVideo(video)}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="mv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-red-400 hover:border-red-500/50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </button>
        </div>
      </div>

      {/* Media / Online Player Area */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {playbackInfo ? (
            <LocalVideoPlayer
              videoId={video.id}
              playbackInfo={playbackInfo}
              defaultSpeed={settings?.defaultPlaybackSpeed ?? 1}
              initialSeekSeconds={initialSeekSeconds}
              onInitialSeekConsumed={clearInitialSeek}
              seekRequest={seekRequest}
              onAddBookmarkAt={(sec) => {
                setBookmarkTimestamp(sec);
                setBookmarkTitle((prev) => prev || `Key moment at ${formatDuration(sec)}`);
              }}
              onAddNoteAt={(sec) => {
                setNoteTimestamp(sec);
              }}
              onAttachSubtitle={() => void handleAttachSubtitle()}
              onProgressSaved={() => {
                // Soft refresh header stats without tearing down the player
              }}
            />
          ) : video.mediaFile?.availability === 'missing' ? (
            <div
              className="mv-card flex flex-col items-center justify-center px-6 py-12 text-center"
              style={{ borderColor: 'var(--danger)' }}
            >
              <AlertTriangle className="mb-3 h-10 w-10" style={{ color: 'var(--danger)' }} />
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Local media file is missing
              </h2>
              <p className="mt-1 max-w-md text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Expected file: <code>{video.mediaFile.originalFileName}</code>. It may have been
                moved, renamed, or on a disconnected drive.
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleLocateMissing()}
                  className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  <Search className="h-3.5 w-3.5" />
                  Locate File
                </button>
              </div>
            </div>
          ) : (
            <div className="mv-card overflow-hidden">
              <div
                className="flex flex-col items-center justify-center px-6 py-14 text-center"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(59,130,246,0.08) 0%, rgba(18,23,34,0.0) 100%)'
                }}
              >
                <div
                  className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: 'var(--online-soft)', color: 'var(--online)' }}
                >
                  <Globe className="h-7 w-7" />
                </div>
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Online only — hosted on YouTube
                </h2>
                <p
                  className="mt-1.5 max-w-lg text-xs leading-relaxed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {video.visibility === 'members_only'
                    ? 'This item is labeled Members-only. Open the official YouTube page in your browser where YouTube verifies your membership.'
                    : 'Open this link on YouTube in your browser. Offline playback is only available for authorized local video files you import.'}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  {video.canonicalUrl && (
                    <button
                      type="button"
                      onClick={() => void handleOpenOnline()}
                      className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open on YouTube
                    </button>
                  )}
                  {video.authorizedMediaUrl && (
                    <button
                      type="button"
                      onClick={() => void openAuthorizedDownload()}
                      className="mv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Authorized Media
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openImportMedia({ targetVideo: video })}
                    className="mv-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Attach Authorized Local File
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Metadata Card */}
          <div className="mv-card space-y-4 p-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <AvailabilityBadge status={video.availability} />
                <VisibilityBadge visibility={video.visibility} />
                <CompletionBadge status={video.completionStatus} />
              </div>
              <h1
                className="mt-2.5 text-xl font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {video.title}
              </h1>
              <div className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                {video.channelName || 'Channel unspecified'} · Added {formatDate(video.createdAt)}
                {video.durationSeconds !== null
                  ? ` · ${formatDuration(video.durationSeconds)}`
                  : ''}
              </div>
            </div>

            {video.description && (
              <p
                className="whitespace-pre-wrap text-sm leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {video.description}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-2" style={{ borderColor: 'var(--border)' }}>
              <div>
                <div className="mb-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Completion Status
                </div>
                <select
                  value={video.completionStatus}
                  onChange={(e) => void handleCompletionChange(e.target.value as CompletionStatus)}
                  className="mv-input w-full px-3 py-1.5 text-xs"
                >
                  <option value="not_started">Not started</option>
                  <option value="in_progress">In progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Playback Progress
                </div>
                <div className="mt-1.5 space-y-1">
                  <div className="flex justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      {video.progress
                        ? `${formatDuration(video.progress.positionSeconds)} watched`
                        : 'No local playback recorded'}
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--bg-surface-2)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {video.mediaFile && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface-2)' }}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                    {video.mediaFile.originalFileName}
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {formatBytes(video.mediaFile.fileSizeBytes)} ·{' '}
                    {video.mediaFile.storageMode === 'managed_copy'
                      ? 'Managed copy'
                      : 'External reference'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {video.mediaFile.subtitlePath ? (
                    <button
                      type="button"
                      onClick={() => void handleRemoveSubtitle()}
                      className="mv-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                    >
                      <Subtitles className="h-3 w-3" />
                      Remove Subtitles
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleAttachSubtitle()}
                      className="mv-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                    >
                      <Subtitles className="h-3 w-3" />
                      Attach .srt/.vtt
                    </button>
                  )}
                </div>
              </div>
            )}

            {(video.tags.length > 0 || videoPlaylists.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
                {videoPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => navigate('playlist_detail', { playlistId: pl.id })}
                    className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {pl.name}
                  </button>
                ))}
                {video.tags.map((t) => (
                  <span
                    key={t.id}
                    className="rounded-md px-2 py-0.5 text-[11px]"
                    style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
                  >
                    #{t.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Notes & Bookmarks */}
        <div className="space-y-5">
          {/* Bookmarks */}
          <div className="mv-card space-y-3 p-4">
            <div className="flex items-center gap-2">
              <BookmarkIcon className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Bookmarks ({bookmarks.length})
              </h2>
            </div>

            {playbackInfo && (
              <form onSubmit={handleAddBookmark} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={bookmarkTimestamp}
                    onChange={(e) => setBookmarkTimestamp(Math.max(0, Number(e.target.value)))}
                    aria-label="Bookmark timestamp in seconds"
                    className="mv-input w-20 px-2 py-1.5 font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={bookmarkTitle}
                    onChange={(e) => setBookmarkTitle(e.target.value)}
                    placeholder="Bookmark label..."
                    className="mv-input min-w-0 flex-1 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <button type="submit" className="mv-btn-secondary w-full py-1.5 text-xs">
                  Add Bookmark at {formatDuration(bookmarkTimestamp)}
                </button>
              </form>
            )}

            {bookmarks.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {playbackInfo
                  ? 'Add timestamped bookmarks to jump directly to key moments.'
                  : 'Bookmarks are available when local media is attached.'}
              </p>
            ) : (
              <div className="space-y-2">
                {bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2"
                    style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface-2)' }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSeekRequest({ seconds: bm.timestampSeconds, nonce: Date.now() })
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs hover:text-indigo-400"
                    >
                      <span
                        className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px]"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        {formatDuration(bm.timestampSeconds)}
                      </span>
                      <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                        {bm.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await window.memberVault.learning.removeBookmark(bm.id);
                        if (res.ok) void loadAll();
                      }}
                      aria-label="Delete bookmark"
                      className="rounded p-1 hover:bg-red-500/15 hover:text-red-400"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="mv-card space-y-3 p-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Notes ({notes.length})
              </h2>
            </div>

            <form onSubmit={handleAddNote} className="space-y-2">
              {noteTimestamp !== null && (
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Clock className="h-3 w-3" />
                    Linked to {formatDuration(noteTimestamp)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNoteTimestamp(null)}
                    className="hover:underline"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Clear timestamp
                  </button>
                </div>
              )}
              <textarea
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                rows={3}
                placeholder="Write a note, summary, or question..."
                className="mv-input w-full resize-none px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!noteBody.trim()}
                className="mv-btn-primary w-full py-1.5 text-xs"
              >
                Save Note
              </button>
            </form>

            {notes.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Notes work for both online-only YouTube links and local videos.
              </p>
            ) : (
              <div className="space-y-2">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-lg border p-3"
                    style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface-2)' }}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      {n.timestampSeconds !== null ? (
                        <button
                          type="button"
                          onClick={() =>
                            playbackInfo &&
                            setSeekRequest({ seconds: n.timestampSeconds!, nonce: Date.now() })
                          }
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px]"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {formatDuration(n.timestampSeconds)}
                        </button>
                      ) : (
                        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {formatDate(n.createdAt)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await window.memberVault.learning.removeNote(n.id);
                          if (res.ok) void loadAll();
                        }}
                        aria-label="Delete note"
                        className="rounded p-1 hover:bg-red-500/15 hover:text-red-400"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <p
                      className="whitespace-pre-wrap text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {n.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Remove library record?"
        message={`Remove "${video.title}" from MemberVault? Notes, bookmarks, and playlist links will be removed. Local media files on disk will NOT be deleted.`}
        confirmLabel="Remove Record"
        danger
        onConfirm={() => void handleDeleteVideo()}
        onCancel={() => setDeleteOpen(false)}
      />

      <AddDownloadModal
        open={downloadModalOpen}
        targetVideo={video}
        defaultUrl={video.authorizedMediaUrl ?? ''}
        queues={downloadQueues}
        onClose={() => setDownloadModalOpen(false)}
        onEnqueued={() => {
          bumpRefresh();
          navigate('downloads');
        }}
      />
    </div>
  );
}
