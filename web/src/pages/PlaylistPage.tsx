import { ArrowLeft, ListEnd, ListPlus, Pencil, Play, Plus, Shuffle, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { SearchBox, type SearchOutcome } from '../components/SearchBox';
import { SortableList } from '../components/SortableList';
import { Menu, useTrackMenu } from '../components/TrackActions';
import { Avatar, Cover, EmptyState, Modal, Spinner, UserChip } from '../components/ui';
import { api } from '../lib/api';
import { formatDate, formatLongDuration, formatRelative, formatTime, plural } from '../lib/format';
import { href, navigate } from '../lib/router';
import { useStore } from '../lib/store';
import { errorMessage, useToast } from '../lib/toast';
import type { PlaylistDetail, PlaylistTrack, TrackInfo } from '../lib/types';

export function PlaylistPage({ id }: { id: number }) {
  const { guild, playlistsVersion, playPlaylist, player } = useStore();
  const toast = useToast();
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState<SearchOutcome | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const base = guild ? `/guilds/${guild.id}/playlists/${id}` : null;

  const load = useCallback(() => {
    if (!base) return;
    api<PlaylistDetail>(base)
      .then((p) => {
        setPlaylist(p);
        setNotFound(false);
      })
      .catch((e) => {
        if (e.status === 404) setNotFound(true);
        else toast(errorMessage(e), 'error');
      });
  }, [base, toast]);

  useEffect(load, [load, playlistsVersion]);

  const mutate = async (path: string, options: { method?: string; body?: unknown }) => {
    if (!base) return;
    try {
      setPlaylist(await api<PlaylistDetail>(base + path, options));
    } catch (e) {
      toast(errorMessage(e), 'error');
      load();
    }
  };

  async function addTracks(tracks: TrackInfo[]) {
    await mutate('/tracks', { body: { tracks } });
    toast(tracks.length > 1 ? `${tracks.length} titres ajoutés` : `« ${tracks[0]?.title} » ajouté`, 'success');
  }

  function move(from: number, to: number) {
    if (!playlist) return;
    const tracks = [...playlist.tracks];
    const [moved] = tracks.splice(from, 1);
    tracks.splice(to, 0, moved!);
    setPlaylist({ ...playlist, tracks });
    void mutate('/order', { method: 'PUT', body: { trackIds: tracks.map((t) => t.id) } });
  }

  async function remove() {
    if (!base || !playlist) return;
    if (!window.confirm(`Supprimer définitivement la playlist « ${playlist.name} » ?`)) return;
    try {
      await api(base, { method: 'DELETE' });
      toast('Playlist supprimée', 'success');
      navigate({ name: 'playlists' });
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  if (notFound) {
    return (
      <div className="page">
        <EmptyState icon={<ListPlus size={28} />} title="Playlist introuvable">
          <a className="link" href={href({ name: 'playlists' })}>
            Retour aux playlists
          </a>
        </EmptyState>
      </div>
    );
  }
  if (!playlist) {
    return (
      <div className="page center-pad">
        <Spinner size={28} />
      </div>
    );
  }

  const isSource = player?.source?.id === playlist.id;
  const addedTracks = adding ? (adding.type === 'search' ? adding.tracks : adding.result.tracks) : [];

  return (
    <div className="page">
      <a className="back-link" href={href({ name: 'playlists' })}>
        <ArrowLeft size={16} /> Playlists
      </a>

      <section className="pl-hero">
        <Cover images={playlist.covers} size={200} rounded="lg" />
        <div className="pl-info">
          <span className="eyebrow">Playlist{isSource && ' · en lecture'}</span>
          <h1 className="pl-title">{playlist.name}</h1>
          {playlist.description && <p className="pl-desc">{playlist.description}</p>}
          <div className="pl-meta">
            <UserChip user={playlist.createdBy} prefix="Créée par" />
            <span className="muted">le {formatDate(playlist.createdAt)}</span>
            <span className="muted">
              · {plural(playlist.trackCount, 'titre', 'titres')}
              {playlist.totalDuration > 0 && `, ${formatLongDuration(playlist.totalDuration)}`}
            </span>
          </div>
          {playlist.updatedBy && playlist.updatedAt - playlist.createdAt > 5000 && (
            <p className="muted small">
              Modifiée {formatRelative(playlist.updatedAt)} par {playlist.updatedBy.name}
            </p>
          )}
          <div className="row wrap pl-actions">
            <button
              className="btn primary"
              disabled={playlist.tracks.length === 0}
              onClick={() => void playPlaylist(playlist.id, {}).catch(() => {})}
            >
              <Play size={16} fill="currentColor" /> Lire
            </button>
            <button
              className="btn"
              disabled={playlist.tracks.length === 0}
              onClick={() => void playPlaylist(playlist.id, { shuffle: true }).catch(() => {})}
            >
              <Shuffle size={16} /> Aléatoire
            </button>
            <button
              className="btn"
              disabled={playlist.tracks.length === 0}
              onClick={() => void playPlaylist(playlist.id, { mode: 'queue' }).catch(() => {})}
            >
              <ListEnd size={16} /> Ajouter à la file
            </button>
            <button className="icon-btn" title="Modifier" aria-label="Modifier" onClick={() => setEditing(true)}>
              <Pencil size={18} />
            </button>
            <button className="icon-btn danger" title="Supprimer" aria-label="Supprimer la playlist" onClick={remove}>
              <Trash2 size={18} />
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Titres</h2>
          <button className="btn" onClick={() => setShowAdd((s) => !s)} aria-expanded={showAdd}>
            <Plus size={16} /> Ajouter des titres
          </button>
        </div>

        {showAdd && (
          <div className="pl-add">
            <SearchBox onResult={setAdding} placeholder="Lien YouTube (vidéo ou playlist) ou recherche…" autoFocus />
            {adding && addedTracks.length > 0 && (
              <>
                {addedTracks.length > 1 && adding.type === 'link' && (
                  <div className="row">
                    <button className="btn primary" onClick={() => void addTracks(addedTracks)}>
                      <Plus size={16} /> Ajouter les {addedTracks.length} titres
                    </button>
                  </div>
                )}
                <div className="track-list compact">
                  {addedTracks.map((t, i) => (
                    <div className="track-row" key={`${t.url}-${i}`}>
                      <span className="track-thumb static">
                        {t.thumbnail ? <img src={t.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span />}
                      </span>
                      <div className="track-main">
                        <div className="track-title">{t.title}</div>
                        <div className="track-sub">{t.author}</div>
                      </div>
                      <span className="track-duration">{t.duration ? formatTime(t.duration) : 'Live'}</span>
                      <div className="track-actions">
                        <button className="icon-btn" aria-label={`Ajouter ${t.title}`} title="Ajouter à la playlist" onClick={() => void addTracks([t])}>
                          <Plus size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {playlist.tracks.length === 0 ? (
          <EmptyState icon={<ListPlus size={28} />} title="Playlist vide">
            Clique sur « Ajouter des titres » pour la remplir.
          </EmptyState>
        ) : (
          <div className="track-list">
            <SortableList
              items={playlist.tracks}
              getId={(t) => String(t.id)}
              onMove={move}
              render={(t, i, handle) => (
                <PlaylistTrackRow track={t} index={i} handle={handle} onRemove={() => void mutate(`/tracks/${t.id}`, { method: 'DELETE' })} />
              )}
            />
          </div>
        )}
      </section>

      {editing && (
        <EditModal
          playlist={playlist}
          onClose={() => setEditing(false)}
          onSave={async (fields) => {
            await mutate('', { method: 'PATCH', body: fields });
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}

function PlaylistTrackRow({
  track,
  index,
  handle,
  onRemove,
}: {
  track: PlaylistTrack;
  index: number;
  handle: React.ReactNode;
  onRemove: () => void;
}) {
  const { addTracks } = useStore();
  const menu = useTrackMenu();
  return (
    <div className="track-row">
      {handle}
      <span className="track-index">{index + 1}</span>
      <button className="track-thumb" onClick={() => void addTracks([track], 'now').catch(() => {})} aria-label={`Lire ${track.title}`}>
        {track.thumbnail ? <img src={track.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span />}
        <span className="track-thumb-play">
          <Play size={16} fill="currentColor" />
        </span>
      </button>
      <div className="track-main">
        <div className="track-title" title={track.title}>
          {track.title}
        </div>
        <div className="track-sub">{track.author}</div>
      </div>
      <span className="track-by" title={`Ajouté par ${track.addedBy.name}, ${formatRelative(track.addedAt)}`}>
        <Avatar user={track.addedBy} size={22} />
      </span>
      <span className="track-duration">{track.duration ? formatTime(track.duration) : 'Live'}</span>
      <div className="track-actions">
        <Menu
          items={[
            ...menu(track).filter((m) => m.label !== 'Ajouter à une playlist'),
            { icon: <Trash2 size={16} />, label: 'Retirer de la playlist', onClick: onRemove, danger: true },
          ]}
        />
      </div>
    </div>
  );
}

function EditModal({
  playlist,
  onClose,
  onSave,
}: {
  playlist: PlaylistDetail;
  onClose: () => void;
  onSave: (fields: { name: string; description: string }) => Promise<void>;
}) {
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSave({ name: name.trim(), description: description.trim() });
    setBusy(false);
  }
  return (
    <Modal title="Modifier la playlist" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>Nom</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} />
        </label>
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={busy || !name.trim()}>
            {busy ? <Spinner size={16} /> : null} Enregistrer
          </button>
        </div>
      </form>
    </Modal>
  );
}
