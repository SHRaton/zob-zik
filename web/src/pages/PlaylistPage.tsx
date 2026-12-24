import { ArrowLeft, Check, Copy, GitMerge, ImageUp, ListEnd, ListPlus, Pencil, Play, Plus, Shuffle, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { SearchBox, type SearchOutcome } from '../components/SearchBox';
import { SortableList } from '../components/SortableList';
import { Menu, useTrackMenu } from '../components/TrackActions';
import { Avatar, Cover, EmptyState, Modal, Spinner, UserChip } from '../components/ui';
import { api } from '../lib/api';
import { addResultMessage, formatDate, formatLongDuration, formatRelative, formatTime, plural, trackKey } from '../lib/format';
import { prepare, prepareOnHover } from '../lib/prepare';
import { href, navigate } from '../lib/router';
import { rowClick } from '../lib/rowClick';
import { useStore } from '../lib/store';
import { errorMessage, useToast } from '../lib/toast';
import type { AddResult, PlaylistDetail, PlaylistSummary, PlaylistTrack, TrackInfo } from '../lib/types';

export const PLAYLIST_COLORS = ['#d9bf8c', '#c97a45', '#b5523b', '#9a8f5a', '#6f8f72', '#5f8a9a', '#7c6fa0', '#a86b8a'];

export function PlaylistPage({ id }: { id: number }) {
  const { guild, playlistsVersion, playPlaylist, player } = useStore();
  const toast = useToast();
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);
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

  // « Lire » démarrera aussitôt.
  const first = playlist?.tracks[0];
  useEffect(() => {
    if (first) prepare(first);
  }, [first]);

  const presentKeys = useMemo(() => new Set(playlist?.tracks.map((t) => trackKey(t.url))), [playlist]);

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
    if (!base) return;
    try {
      const res = await api<AddResult>(`${base}/tracks`, { body: { tracks } });
      setPlaylist(res.playlist);
      toast(addResultMessage(res.added, res.skipped), res.added > 0 ? 'success' : 'info');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  function move(from: number, to: number) {
    if (!playlist) return;
    const tracks = [...playlist.tracks];
    const [moved] = tracks.splice(from, 1);
    tracks.splice(to, 0, moved!);
    setPlaylist({ ...playlist, tracks });
    void mutate('/order', { method: 'PUT', body: { trackIds: tracks.map((t) => t.id) } });
  }

  async function duplicate() {
    if (!base) return;
    try {
      const copy = await api<PlaylistDetail>(`${base}/duplicate`, { body: {} });
      toast(`Copie « ${copy.name} » créée`, 'success');
      navigate({ name: 'playlist', id: copy.id });
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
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
  const newTracks = addedTracks.filter((t) => !presentKeys.has(trackKey(t.url)));

  return (
    <div className="page pl-page" style={{ '--pl-color': playlist.color ?? 'var(--sand)' } as CSSProperties}>
      <div className="pl-glow" aria-hidden />
      <a className="back-link" href={href({ name: 'playlists' })}>
        <ArrowLeft size={16} /> Playlists
      </a>

      <section className="pl-hero">
        <button className="pl-cover-btn" onClick={() => setEditing(true)} aria-label="Changer la pochette">
          <Cover images={playlist.covers} size={200} rounded="lg" />
          <span className="pl-cover-edit">
            <ImageUp size={22} />
          </span>
        </button>
        <div className="pl-info">
          <span className="eyebrow pl-eyebrow">Playlist{isSource && ' · en lecture'}</span>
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
              className="btn primary pl-primary"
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
            <Menu
              label="Options de la playlist"
              items={[
                { icon: <Pencil size={16} />, label: 'Modifier (nom, pochette, couleur)', onClick: () => setEditing(true) },
                { icon: <Copy size={16} />, label: 'Dupliquer', onClick: () => void duplicate() },
                { icon: <GitMerge size={16} />, label: 'Fusionner dans une autre playlist…', onClick: () => setMerging(true) },
                { icon: <Trash2 size={16} />, label: 'Supprimer', onClick: () => void remove(), danger: true },
              ]}
            />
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
                  <div className="row wrap">
                    <button className="btn primary" disabled={newTracks.length === 0} onClick={() => void addTracks(newTracks)}>
                      <Plus size={16} />
                      {newTracks.length === 0 ? 'Tous déjà présents' : `Ajouter les ${newTracks.length} titres`}
                    </button>
                    {newTracks.length < addedTracks.length && newTracks.length > 0 && (
                      <span className="muted small">
                        {plural(addedTracks.length - newTracks.length, 'titre déjà présent ignoré', 'titres déjà présents ignorés')}
                      </span>
                    )}
                  </div>
                )}
                <div className="track-list compact">
                  {addedTracks.map((t, i) => {
                    const present = presentKeys.has(trackKey(t.url));
                    return (
                      <div className={`track-row ${present ? 'is-present' : ''}`} key={`${t.url}-${i}`}>
                        <span className="track-thumb static">
                          {t.thumbnail ? <img src={t.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span />}
                        </span>
                        <div className="track-main">
                          <div className="track-title">{t.title}</div>
                          <div className="track-sub">{present ? 'Déjà dans la playlist' : t.author}</div>
                        </div>
                        <span className="track-duration">{t.duration ? formatTime(t.duration) : 'Live'}</span>
                        <div className="track-actions">
                          {present ? (
                            <span className="icon-btn present-check" title="Déjà dans la playlist">
                              <Check size={18} />
                            </span>
                          ) : (
                            <button className="icon-btn" aria-label={`Ajouter ${t.title}`} title="Ajouter à la playlist" onClick={() => void addTracks([t])}>
                              <Plus size={18} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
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
      {merging && <MergeModal playlist={playlist} onClose={() => setMerging(false)} />}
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
  handle: ReactNode;
  onRemove: () => void;
}) {
  const { addTracks } = useStore();
  const menu = useTrackMenu();
  const play = () => void addTracks([track], 'now').catch(() => {});
  return (
    <div className="track-row playable" onClick={rowClick(play)} {...prepareOnHover(track)}>
      {handle}
      <span className="track-index">{index + 1}</span>
      <button className="track-thumb" onClick={play} aria-label={`Lire ${track.title}`}>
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

/** Redimensionne une image en carré 480 px JPEG (data URL) pour la stocker en base. */
async function imageToCover(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 480;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

interface EditFields {
  name: string;
  description: string;
  cover: string | null;
  color: string | null;
}

function EditModal({
  playlist,
  onClose,
  onSave,
}: {
  playlist: PlaylistDetail;
  onClose: () => void;
  onSave: (fields: EditFields) => Promise<void>;
}) {
  const toast = useToast();
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description);
  const [cover, setCover] = useState<string | null>(playlist.cover);
  const [color, setColor] = useState<string | null>(playlist.color);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Miniatures uniques des titres, proposées comme pochette.
  const thumbs = useMemo(
    () => [...new Set(playlist.tracks.map((t) => t.thumbnail).filter((x): x is string => Boolean(x)))].slice(0, 8),
    [playlist.tracks],
  );
  const autoCovers = playlist.tracks.map((t) => t.thumbnail).filter((x): x is string => Boolean(x)).slice(0, 4);

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      setCover(await imageToCover(file));
    } catch {
      toast('Image illisible', 'error');
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSave({ name: name.trim(), description: description.trim(), cover, color });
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
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} />
        </label>

        <div className="field">
          <span>Pochette</span>
          <div className="cover-editor">
            <Cover images={cover ? [cover] : autoCovers} size={96} rounded="md" />
            <div className="stack cover-editor-actions">
              <div className="row wrap">
                <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                  <ImageUp size={16} /> Importer une image
                </button>
                {cover && (
                  <button type="button" className="btn ghost" onClick={() => setCover(null)}>
                    <X size={16} /> Automatique
                  </button>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
              {thumbs.length > 0 && (
                <div className="thumb-picker" role="group" aria-label="Choisir une miniature">
                  {thumbs.map((t) => (
                    <button
                      type="button"
                      key={t}
                      className={`thumb-choice ${cover === t ? 'on' : ''}`}
                      onClick={() => setCover(t)}
                      aria-label="Utiliser cette miniature"
                    >
                      <img src={t} alt="" referrerPolicy="no-referrer" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="field">
          <span>Couleur</span>
          <div className="swatches" role="radiogroup" aria-label="Couleur de la playlist">
            {PLAYLIST_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                className={`swatch ${color === c ? 'on' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
            <label className={`swatch swatch-custom ${color && !PLAYLIST_COLORS.includes(color) ? 'on' : ''}`} title="Couleur personnalisée">
              <input type="color" value={color ?? '#d9bf8c'} onChange={(e) => setColor(e.target.value)} />
            </label>
            {color && (
              <button type="button" className="btn ghost small-btn" onClick={() => setColor(null)}>
                Par défaut
              </button>
            )}
          </div>
        </div>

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

function MergeModal({ playlist, onClose }: { playlist: PlaylistDetail; onClose: () => void }) {
  const { guild } = useStore();
  const toast = useToast();
  const [others, setOthers] = useState<PlaylistSummary[] | null>(null);
  const [deleteSource, setDeleteSource] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!guild) return;
    api<PlaylistSummary[]>(`/guilds/${guild.id}/playlists`)
      .then((list) => setOthers(list.filter((p) => p.id !== playlist.id)))
      .catch((e) => toast(errorMessage(e), 'error'));
  }, [guild, playlist.id, toast]);

  async function merge(target: PlaylistSummary) {
    if (!guild) return;
    setBusy(true);
    try {
      const res = await api<AddResult>(`/guilds/${guild.id}/playlists/${playlist.id}/merge`, {
        body: { targetId: target.id, deleteSource },
      });
      toast(addResultMessage(res.added, res.skipped, target.name), 'success');
      onClose();
      navigate({ name: 'playlist', id: target.id });
    } catch (e) {
      toast(errorMessage(e), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal title="Fusionner dans une autre playlist" onClose={onClose}>
      <p className="muted modal-sub">
        Les titres de « {playlist.name} » seront ajoutés à la fin de la playlist choisie (sans doublons).
      </p>
      <label className="check-row">
        <input type="checkbox" checked={deleteSource} onChange={(e) => setDeleteSource(e.target.checked)} />
        Supprimer « {playlist.name} » après la fusion
      </label>
      {!others ? (
        <Spinner />
      ) : others.length === 0 ? (
        <p className="muted">Aucune autre playlist sur ce serveur.</p>
      ) : (
        <div className="picker-list">
          {others.map((p) => (
            <button key={p.id} className="picker-item" disabled={busy} onClick={() => void merge(p)}>
              <Cover images={p.covers} size={44} rounded="sm" />
              <span className="picker-text">
                <strong>{p.name}</strong>
                <span className="muted">{plural(p.trackCount, 'titre', 'titres')}</span>
              </span>
              <GitMerge size={18} className="muted" />
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
