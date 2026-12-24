import { Heart, ListPlus, Plus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../lib/api';
import { addResultMessage, plural } from '../lib/format';
import { useStore } from '../lib/store';
import { errorMessage, useToast } from '../lib/toast';
import type { AddResult, PlaylistDetail, PlaylistSummary, TrackInfo } from '../lib/types';
import { Cover, FavoritesCover, Modal, Spinner } from './ui';

const PickerContext = createContext<(tracks: TrackInfo[], suggestedName?: string) => void>(() => {});

export function usePlaylistPicker() {
  return useContext(PickerContext);
}

export function PlaylistPickerProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<{ tracks: TrackInfo[]; suggestedName?: string } | null>(null);
  const open = useCallback((tracks: TrackInfo[], suggestedName?: string) => setPending({ tracks, suggestedName }), []);
  return (
    <PickerContext.Provider value={open}>
      {children}
      <AnimatePresence>{pending && <PickerModal {...pending} onClose={() => setPending(null)} />}</AnimatePresence>
    </PickerContext.Provider>
  );
}

function PickerModal({ tracks, suggestedName, onClose }: { tracks: TrackInfo[]; suggestedName?: string; onClose: () => void }) {
  const { guild, favorites, isFavorite, addFavorites } = useStore();
  const toast = useToast();
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState(suggestedName ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!guild) return;
    api<PlaylistSummary[]>(`/guilds/${guild.id}/playlists`)
      .then(setPlaylists)
      .catch((e) => toast(errorMessage(e), 'error'));
  }, [guild, toast]);

  const label = tracks.length > 1 ? plural(tracks.length, 'titre', 'titres') : `« ${tracks[0]?.title} »`;

  async function addTo(p: PlaylistSummary) {
    if (!guild) return;
    setBusy(true);
    try {
      const res = await api<AddResult>(`/guilds/${guild.id}/playlists/${p.id}/tracks`, { body: { tracks } });
      toast(addResultMessage(res.added, res.skipped, p.name), res.added > 0 ? 'success' : 'info');
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  function addToFavorites() {
    setBusy(true);
    addFavorites(tracks)
      .then(onClose, () => {})
      .finally(() => setBusy(false));
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!guild || !name.trim()) return;
    setBusy(true);
    try {
      const p = await api<PlaylistDetail>(`/guilds/${guild.id}/playlists`, { body: { name: name.trim(), tracks } });
      toast(`Playlist « ${p.name} » créée`, 'success');
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Ajouter à une playlist" onClose={onClose}>
      <p className="muted modal-sub">{label}</p>
      {creating ? (
        <form className="stack" onSubmit={create}>
          <label className="field">
            <span>Nom de la nouvelle playlist</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Soirée du vendredi" autoFocus />
          </label>
          <div className="row end">
            <button type="button" className="btn ghost" onClick={() => setCreating(false)}>
              Retour
            </button>
            <button className="btn primary" disabled={busy || !name.trim()}>
              {busy ? <Spinner size={16} /> : <Plus size={16} />} Créer et ajouter
            </button>
          </div>
        </form>
      ) : (
        <div className="stack">
          <button className="picker-item picker-new" onClick={() => setCreating(true)}>
            <span className="picker-new-icon">
              <Plus size={20} />
            </span>
            <span>Nouvelle playlist</span>
          </button>
          {!playlists && <Spinner />}
          <div className="picker-list">
            {!tracks.every((t) => isFavorite(t.url)) && (
              <button className="picker-item" disabled={busy} onClick={addToFavorites}>
                <FavoritesCover size={44} rounded="sm" />
                <span className="picker-text">
                  <strong>Favoris</strong>
                  <span className="muted">{plural(favorites?.length ?? 0, 'titre', 'titres')}, rien qu’à toi</span>
                </span>
                <Heart size={18} className="muted" />
              </button>
            )}
            {playlists?.map((p) => (
              <button key={p.id} className="picker-item" disabled={busy} onClick={() => addTo(p)}>
                <Cover images={p.covers} size={44} rounded="sm" />
                <span className="picker-text">
                  <strong>{p.name}</strong>
                  <span className="muted">{plural(p.trackCount, 'titre', 'titres')}</span>
                </span>
                <ListPlus size={18} className="muted" />
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
