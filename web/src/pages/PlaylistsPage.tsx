import { ListMusic, Lock, Play, Plus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { ViewTransition, useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Avatar, Cover, EmptyState, FavoritesCover, Modal, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { formatLongDuration, formatShortDate, plural } from '../lib/format';
import { href, navigate, type Route } from '../lib/router';
import { seen } from '../lib/seen';
import { useStore } from '../lib/store';
import { errorMessage, useToast } from '../lib/toast';
import type { PlaylistDetail, PlaylistSummary } from '../lib/types';

export function PlaylistsPage() {
  const { guild, playlistsVersion, playPlaylist, favorites, playFavorites } = useStore();
  const toast = useToast();
  const [playlists, setPlaylists] = useState(() => seen.list(guild?.id));
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!guild) return;
    api<PlaylistSummary[]>(`/guilds/${guild.id}/playlists`)
      .then((list) => {
        seen.keepList(guild.id, list);
        setPlaylists(list);
      })
      .catch((e) => toast(errorMessage(e), 'error'));
  }, [guild, playlistsVersion, toast]);

  return (
    <div className="page">
      <header className="page-head row between">
        <div>
          <h1>Playlists</h1>
          <p className="muted">Partagées par tout le serveur, sauf « Favoris » : chacun a la sienne.</p>
        </div>
        <button className="btn primary" onClick={() => setCreating(true)}>
          <Plus size={16} /> Nouvelle playlist
        </button>
      </header>

      <div className="playlist-grid">
        <PlaylistCard
          to={{ name: 'favorites' }}
          coverName="pochette-favoris"
          name="Favoris"
          color="var(--spice)"
          cover={<FavoritesCover />}
          count={favorites?.length ?? 0}
          duration={favorites?.reduce((s, t) => s + t.duration, 0) ?? 0}
          onPlay={() => void playFavorites().catch(() => {})}
        >
          <Lock size={14} className="muted" />
          <span className="muted">Rien qu’à toi</span>
        </PlaylistCard>
        {playlists?.map((p) => (
          <PlaylistCard
            key={p.id}
            to={{ name: 'playlist', id: p.id }}
            coverName={`pochette-${p.id}`}
            name={p.name}
            color={p.color}
            cover={<Cover images={p.covers} />}
            count={p.trackCount}
            duration={p.totalDuration}
            onPlay={() => void playPlaylist(p.id).catch(() => {})}
          >
            <Avatar user={p.createdBy} size={18} />
            <span className="ellipsis">{p.createdBy.name}</span>
            <span className="muted">· {formatShortDate(p.createdAt)}</span>
          </PlaylistCard>
        ))}
      </div>

      {!playlists && (
        <div className="center-pad">
          <Spinner size={28} />
        </div>
      )}
      {playlists?.length === 0 && (
        <EmptyState icon={<ListMusic size={28} />} title="Aucune playlist partagée pour l’instant">
          Crée la première, ou colle le lien d’une playlist YouTube dans la recherche de la page « En cours ».
        </EmptyState>
      )}

      <AnimatePresence>{creating && <CreatePlaylistModal onClose={() => setCreating(false)} />}</AnimatePresence>
    </div>
  );
}

function PlaylistCard({
  to,
  coverName,
  name,
  color,
  cover,
  count,
  duration,
  onPlay,
  children,
}: {
  to: Route;
  /** La pochette de la page ouverte porte le même nom : l'une se transforme en l'autre. */
  coverName: string;
  name: string;
  color: string | null;
  cover: ReactNode;
  count: number;
  duration: number;
  onPlay: () => void;
  children: ReactNode;
}) {
  return (
    <a
      className={`playlist-card ${color ? 'has-color' : ''}`}
      href={href(to)}
      style={color ? ({ '--pl-color': color } as CSSProperties) : undefined}
    >
      <div className="playlist-card-cover">
        <ViewTransition name={coverName} share="cover-move" default="none">
          {cover}
        </ViewTransition>
        {count > 0 && (
          <button
            className="card-play"
            aria-label={`Lire ${name}`}
            onClick={(e) => {
              e.preventDefault();
              onPlay();
            }}
          >
            <Play size={20} fill="currentColor" />
          </button>
        )}
      </div>
      <div className="playlist-card-body">
        <strong className="playlist-card-name">{name}</strong>
        <span className="muted small">
          {plural(count, 'titre', 'titres')}
          {duration > 0 && ` · ${formatLongDuration(duration)}`}
        </span>
        <span className="playlist-card-author small">{children}</span>
      </div>
    </a>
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
