import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Globe, Info } from 'lucide-react';
import type { CompletionStatus, Visibility } from '@shared/types';
import { parseYouTubeUrl } from '@shared/youtube';
import { useApp } from '../../app/AppContext';
import { Modal } from '../common/Modal';

export function VideoFormModal() {
  const { videoModal, closeVideoModal, playlists, bumpRefresh, notify } = useApp();
  const editing = videoModal.editing;

  const [url, setUrl] = useState('');
  const [authorizedMediaUrl, setAuthorizedMediaUrl] = useState('');
  const [title, setTitle] = useState('');
  const [channelName, setChannelName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('unknown');
  const [completionStatus, setCompletionStatus] = useState<CompletionStatus>('not_started');
  const [tagsInput, setTagsInput] = useState('');
  const [selectedPlaylists, setSelectedPlaylists] = useState<string[]>([]);
  const [initialNote, setInitialNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!videoModal.open) return;
    setError(null);
    if (editing) {
      setUrl(editing.canonicalUrl ?? '');
      setAuthorizedMediaUrl(editing.authorizedMediaUrl ?? '');
      setTitle(editing.title);
      setChannelName(editing.channelName ?? '');
      setDescription(editing.description ?? '');
      setVisibility(editing.visibility);
      setCompletionStatus(editing.completionStatus);
      setTagsInput(editing.tags.map((t) => t.name).join(', '));
      setSelectedPlaylists(editing.playlistIds);
      setInitialNote('');
    } else {
      setUrl('');
      setAuthorizedMediaUrl('');
      setTitle('');
      setChannelName('');
      setDescription('');
      setVisibility('members_only');
      setCompletionStatus('not_started');
      setTagsInput('');
      setSelectedPlaylists(videoModal.defaultPlaylistId ? [videoModal.defaultPlaylistId] : []);
      setInitialNote('');
    }
  }, [videoModal.open, editing, videoModal.defaultPlaylistId]);

  const urlCheck = useMemo(() => {
    if (!url.trim()) return null;
    return parseYouTubeUrl(url);
  }, [url]);

  const isLocalOnly = editing?.sourceType === 'local';

  const togglePlaylist = (id: string) => {
    setSelectedPlaylists((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Please enter a title.');
      return;
    }

    if (!isLocalOnly && !url.trim()) {
      setError('Please paste an HTTPS YouTube URL.');
      return;
    }

    if (url.trim() && urlCheck && !urlCheck.ok) {
      setError(urlCheck.error);
      return;
    }

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    setSaving(true);
    try {
      if (editing) {
        const res = await window.memberVault.videos.update(editing.id, {
          url: url.trim() || null,
          authorizedMediaUrl: authorizedMediaUrl.trim() || null,
          title: title.trim(),
          channelName: channelName.trim() || null,
          description: description.trim() || null,
          visibility,
          completionStatus,
          tags,
          playlistIds: selectedPlaylists
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        notify('success', 'Video details updated.');
      } else {
        const res = await window.memberVault.videos.create({
          sourceType: 'youtube',
          url: url.trim(),
          authorizedMediaUrl: authorizedMediaUrl.trim() || null,
          title: title.trim(),
          channelName: channelName.trim() || null,
          description: description.trim() || null,
          visibility,
          completionStatus,
          tags,
          playlistIds: selectedPlaylists,
          initialNote: initialNote.trim() || undefined
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        notify('success', 'Saved YouTube link as Online only.');
      }
      bumpRefresh();
      closeVideoModal();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={videoModal.open}
      title={editing ? 'Edit Library Item' : 'Add YouTube Video Link'}
      subtitle={
        editing
          ? 'Update metadata, visibility, tags, and playlist membership.'
          : 'Save a public or Members-only link you already have access to. Saved links are marked Online only.'
      }
      onClose={closeVideoModal}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!editing && (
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
              MemberVault does <strong>not</strong> download or extract YouTube streams. Online links
              open in your normal browser where YouTube checks your access.
            </span>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            YouTube URL {isLocalOnly ? '(optional)' : '*'}
          </label>
          <div className="relative">
            <Globe
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="mv-input w-full py-2 pr-3 pl-9 text-sm"
            />
          </div>
          {urlCheck && urlCheck.ok && (
            <p className="mt-1 text-[11px]" style={{ color: 'var(--success)' }}>
              Valid YouTube link
              {urlCheck.data.youtubeVideoId ? ` · ID: ${urlCheck.data.youtubeVideoId}` : ''}
            </p>
          )}
          {urlCheck && !urlCheck.ok && (
            <p className="mt-1 text-[11px]" style={{ color: 'var(--danger)' }}>
              {urlCheck.error}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Lesson title"
              className="mv-input w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Channel / Creator
            </label>
            <input
              type="text"
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              placeholder="e.g. Educational Channel"
              className="mv-input w-full px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Visibility Classification
            </label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as Visibility)}
              className="mv-input w-full px-3 py-2 text-sm"
            >
              <option value="members_only">Members-only</option>
              <option value="public">Public</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Learning Status
            </label>
            <select
              value={completionStatus}
              onChange={(e) => setCompletionStatus(e.target.value as CompletionStatus)}
              className="mv-input w-full px-3 py-2 text-sm"
            >
              <option value="not_started">Not started</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Authorized Direct Download URL (optional, HTTPS)
          </label>
          <input
            type="url"
            value={authorizedMediaUrl}
            onChange={(e) => setAuthorizedMediaUrl(e.target.value)}
            placeholder="https://cdn.creator.example/lesson.mp4 (if creator provides one)"
            className="mv-input w-full px-3 py-2 text-sm"
          />
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Used by Download Center and playlist &ldquo;Download Available Media&rdquo; for creator-provided direct files only.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Description
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Optional summary or context..."
            className="mv-input w-full resize-none px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Tags (comma-separated)
          </label>
          <input
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="typescript, architecture, module-1"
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

        {!editing && (
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Initial Note (optional)
            </label>
            <textarea
              value={initialNote}
              onChange={(e) => setInitialNote(e.target.value)}
              rows={2}
              placeholder="Key takeaways or why you saved this video..."
              className="mv-input w-full resize-none px-3 py-2 text-sm"
            />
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
          <button type="button" onClick={closeVideoModal} className="mv-btn-secondary px-4 py-2 text-sm">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="mv-btn-primary px-4 py-2 text-sm">
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Online Link'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
