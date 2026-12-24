import { ListMusic, Play, Plus } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Avatar, Cover, EmptyState, Modal, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { formatDate, formatLongDuration, plural } from '../lib/format';
import { href, navigate } from '../lib/router';
import { useStore } from '../lib/store';
import { errorMessage, useToast } from '../lib/toast';
import type { PlaylistDetail, PlaylistSummary } from '../lib/types';

export function PlaylistsPage() {
  const { guild, playlistsVersion, playPlaylist } = useStore();
  const toast = useToast();
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!guild) return;
    api<PlaylistSummary[]>(`/guilds/${guild.id}/playlists`)
      .then(setPlaylists)
      .catch((e) => toast(errorMessage(e), 'error'));
  }, [guild, playlistsVersion, toast]);

  return (
    <div className="page">
      <header className="page-head row between">
        <div>
          <h1>Playlists</h1>
          <p className="muted">Partagées par tout le serveur : chacun peut les créer et les modifier.</p>
        </div>
        <button className="btn primary" onClick={() => setCreating(true)}>
          <Plus size={16} /> Nouvelle playlist
        </button>
      </header>

      {!playlists ? (
        <div className="center-pad">
          <Spinner size={28} />
        </div>
      ) : playlists.length === 0 ? (
        <EmptyState icon={<ListMusic size={28} />} title="Aucune playlist pour l’instant">
          Crée la première, ou colle le lien d’une playlist YouTube dans la recherche de la page « En cours ».
        </EmptyState>
      ) : (
        <div className="playlist-grid">
          {playlists.map((p) => (
            <a
              key={p.id}
              className={`playlist-card ${p.color ? 'has-color' : ''}`}
              href={href({ name: 'playlist', id: p.id })}
              style={p.color ? ({ '--pl-color': p.color } as CSSProperties) : undefined}
            >
              <div className="playlist-card-cover">
                <Cover images={p.covers} rounded="md" />
                {p.trackCount > 0 && (
                  <button
                    className="card-play"
                    aria-label={`Lire ${p.name}`}
                    onClick={(e) => {
                      e.preventDefault();
                      void playPlaylist(p.id, {}).catch(() => {});
                    }}
                  >
                    <Play size={20} fill="currentColor" />
                  </button>
                )}
              </div>
              <div className="playlist-card-body">
                <strong className="playlist-card-name">{p.name}</strong>
                <span className="muted small">
                  {plural(p.trackCount, 'titre', 'titres')}
                  {p.totalDuration > 0 && ` · ${formatLongDuration(p.totalDuration)}`}
                </span>
                <span className="playlist-card-author small">
                  <Avatar user={p.createdBy} size={18} />
                  <span className="ellipsis">{p.createdBy.name}</span>
                  <span className="muted">· {formatDate(p.createdAt)}</span>
                </span>
              </div>
            </a>
          ))}
        </div>
      )}

      {creating && <CreatePlaylistModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreatePlaylistModal({ onClose }: { onClose: () => void }) {
  const { guild } = useStore();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!guild) return;
    setBusy(true);
    try {
      const p = await api<PlaylistDetail>(`/guilds/${guild.id}/playlists`, { body: { name, description } });
      onClose();
      navigate({ name: 'playlist', id: p.id });
    } catch (err) {
      toast(errorMessage(err), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal title="Nouvelle playlist" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>Nom</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Road trip sur Arrakis" required />
        </label>
        <label className="field">
          <span>Description (optionnelle)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} />
        </label>
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={busy || !name.trim()}>
            {busy ? <Spinner size={16} /> : <Plus size={16} />} Créer
          </button>
        </div>
      </form>
    </Modal>
  );
}
