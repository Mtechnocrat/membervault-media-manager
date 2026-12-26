import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../../app/AppContext';
import { Modal } from '../common/Modal';

export function PlaylistFormModal() {
  const { playlistModal, closePlaylistModal, bumpRefresh, notify, navigate } = useApp();
  const editing = playlistModal.editing;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!playlistModal.open) return;
    setError(null);
    setName(editing?.name ?? '');
    setDescription(editing?.description ?? '');
  }, [playlistModal.open, editing]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Playlist name is required.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const res = await window.memberVault.playlists.update(editing.id, {
          name: name.trim(),
          description: description.trim() || null
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        notify('success', 'Playlist updated.');
      } else {
        const res = await window.memberVault.playlists.create({
          name: name.trim(),
          description: description.trim() || null
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        notify('success', `Created playlist "${res.data.name}".`);
        navigate('playlist_detail', { playlistId: res.data.id });
      }
      bumpRefresh();
      closePlaylistModal();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={playlistModal.open}
      title={editing ? 'Edit Playlist' : 'Create Learning Playlist'}
      subtitle="Organize online links and authorized offline media together in custom order."
      maxWidthClass="max-w-md"
      onClose={closePlaylistModal}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Playlist Name *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Systems Engineering Series"
            autoFocus
            className="mv-input w-full px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Description
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Optional learning goals or notes..."
            className="mv-input w-full resize-none px-3 py-2 text-sm"
          />
        </div>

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
            onClick={closePlaylistModal}
            className="mv-btn-secondary px-4 py-2 text-sm"
          >
            Cancel
          </button>
          <button type="submit" disabled={saving} className="mv-btn-primary px-4 py-2 text-sm">
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Playlist'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
