import { useCallback, useEffect, useState } from 'react';
import { Bookmark, Clock, MessageSquare, Search, Trash2 } from 'lucide-react';
import type { BookmarkWithVideo, NoteWithVideo } from '@shared/types';
import { useApp } from '../app/AppContext';
import { AvailabilityBadge } from '../components/common/Badges';
import { EmptyState } from '../components/common/EmptyState';
import { formatDuration, formatRelativeDate } from '../utils/format';

export function NotesPage() {
  const { navigate, refreshToken, bumpRefresh, notify } = useApp();
  const [tab, setTab] = useState<'notes' | 'bookmarks'>('notes');
  const [search, setSearch] = useState('');
  const [notes, setNotes] = useState<NoteWithVideo[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkWithVideo[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [notesRes, bmRes] = await Promise.all([
      window.memberVault.learning.listAllNotes(search || undefined),
      window.memberVault.learning.listAllBookmarks(search || undefined)
    ]);
    if (notesRes.ok) setNotes(notesRes.data);
    if (bmRes.ok) setBookmarks(bmRes.data);
    setLoading(false);
  }, [search]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshToken]);

  const handleDeleteNote = async (id: string) => {
    const res = await window.memberVault.learning.removeNote(id);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('info', 'Note deleted.');
      bumpRefresh();
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    const res = await window.memberVault.learning.removeBookmark(id);
    if (!res.ok) notify('error', res.error.message);
    else {
      notify('info', 'Bookmark deleted.');
      bumpRefresh();
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Notes & Bookmarks
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Search all learning notes and timestamped bookmarks across online links and offline media.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div
          className="flex rounded-lg border p-0.5"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface-2)' }}
        >
          <button
            type="button"
            onClick={() => setTab('notes')}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition"
            style={{
              backgroundColor: tab === 'notes' ? 'var(--bg-surface)' : 'transparent',
              color: tab === 'notes' ? 'var(--text-primary)' : 'var(--text-muted)'
            }}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Notes ({notes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('bookmarks')}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition"
            style={{
              backgroundColor: tab === 'bookmarks' ? 'var(--bg-surface)' : 'transparent',
              color: tab === 'bookmarks' ? 'var(--text-primary)' : 'var(--text-muted)'
            }}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Bookmarks ({bookmarks.length})
          </button>
        </div>

        <div className="relative max-w-sm flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'notes' ? 'Search notes...' : 'Search bookmarks...'}
            className="mv-input w-full py-1.5 pr-3 pl-8 text-xs"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading...
        </div>
      ) : tab === 'notes' ? (
        notes.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="h-6 w-6" />}
            title="No notes yet"
            description="Open any video in your library to add plain notes or timestamped takeaways for local playback."
          />
        ) : (
          <div className="space-y-3">
            {notes.map((n) => (
              <div key={n.id} className="mv-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        navigate('video_detail', {
                          videoId: n.videoId,
                          seekSeconds: n.timestampSeconds
                        })
                      }
                      className="text-sm font-semibold hover:text-indigo-400"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {n.videoTitle}
                    </button>
                    <AvailabilityBadge status={n.availability} />
                    {n.timestampSeconds !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate('video_detail', {
                            videoId: n.videoId,
                            seekSeconds: n.timestampSeconds
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px]"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <Clock className="h-3 w-3" />
                        {formatDuration(n.timestampSeconds)}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {formatRelativeDate(n.updatedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteNote(n.id)}
                      aria-label="Delete note"
                      className="rounded p-1 hover:bg-red-500/15 hover:text-red-400"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p
                  className="mt-2 whitespace-pre-wrap text-sm leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {n.body}
                </p>
              </div>
            ))}
          </div>
        )
      ) : bookmarks.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-6 w-6" />}
          title="No bookmarks yet"
          description="While playing an authorized local video, click Bookmark to jump back to key moments later."
        />
      ) : (
        <div className="space-y-2.5">
          {bookmarks.map((bm) => (
            <div key={bm.id} className="mv-card flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      navigate('video_detail', {
                        videoId: bm.videoId,
                        seekSeconds: bm.timestampSeconds
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Clock className="h-3 w-3" />
                    {formatDuration(bm.timestampSeconds)}
                  </button>
                  <span className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {bm.title}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <button
                    type="button"
                    onClick={() =>
                      navigate('video_detail', {
                        videoId: bm.videoId,
                        seekSeconds: bm.timestampSeconds
                      })
                    }
                    className="hover:underline"
                  >
                    {bm.videoTitle}
                  </button>
                  <AvailabilityBadge status={bm.availability} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleDeleteBookmark(bm.id)}
                aria-label="Delete bookmark"
                className="rounded p-1.5 hover:bg-red-500/15 hover:text-red-400"
                style={{ color: 'var(--text-muted)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
