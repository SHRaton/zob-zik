import { Disc3, ListX, Trash2, Unplug } from 'lucide-react';
import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import { ActivityFeed } from '../components/ActivityFeed';
import { AddMusic } from '../components/AddMusic';
import { CoverArt } from '../components/CoverArt';
import { Equalizer } from '../components/Equalizer';
import { FavoriteButton } from '../components/FavoriteButton';
import { ListMotion } from '../components/ListMotion';
import { Presence } from '../components/Presence';
import { SortableList } from '../components/SortableList';
import { TrackRow } from '../components/TrackRow';
import { Avatar, EmptyState, Totals } from '../components/ui';
import { formatTime } from '../lib/format';
import { href } from '../lib/router';
import { usePlaybackPosition, useStore } from '../lib/store';
import type { PlayerState, QueueItem } from '../lib/types';

export function NowPlayingPage() {
  const { player, action, patchPlayer } = useStore();
  const current = player?.current ?? null;
  const queue = player?.queue ?? [];
  const { past, ahead } = splitQueue(player);
  const [showPast, setShowPast] = useState(false);
  const shownPast = showPast ? past : [];
  const run = (name: string, body?: unknown) => void action(name, body).catch(() => {});

  const upcoming = current ? ahead.slice(1) : ahead;
  const remaining = upcoming.reduce((s, q) => s + q.track.duration, 0);

  function move(from: number, to: number) {
    const item = ahead[from];
    if (!item) return;
    // Le bot compte aussi les titres passés : la place se repère par rapport au titre juste au-dessus.
    const others = ahead.filter((q) => q !== item);
    const toIndex = queue.filter((q) => q !== item).findIndex((q) => q === others[to - 1]) + 1;
    patchPlayer((p) => {
      const q = [...p.queue];
      const [moved] = q.splice(q.findIndex((x) => x.uid === item.uid), 1);
      q.splice(toIndex, 0, moved!);
      const curUid = p.queue[p.index]?.uid;
      return { ...p, queue: q, index: curUid ? q.findIndex((x) => x.uid === curUid) : p.index };
    });
    run('move', { uid: item.uid, toIndex });
  }

  const row = (item: QueueItem, state: RowState, index: ReactNode, handle: ReactNode) => (
    <QueueRow
      item={item}
      index={index}
      state={state}
      handle={handle}
      onPlay={() => run('jump', { uid: item.uid })}
      onRowPlay={() => {
        // Titre en cours : on reprend s'il est en pause, sans le relancer du début.
        if (state !== 'current') run('jump', { uid: item.uid });
        else if (player?.status === 'paused') run('resume');
      }}
      onRemove={() => run('remove', { uid: item.uid })}
    />
  );

  return (
    <div className="page now-page">
      <AddMusic />

      <section className="now-hero">
        <CoverArt player={player} />
        <div className="now-info" key={current?.uid}>
          <span className="eyebrow">{eyebrow(player)}</span>
          <Title text={current?.track.title ?? 'Rien ne joue pour le moment'} />
          {current ? (
            <>
              <p className="now-author">{current.track.author}</p>
              <div className="now-meta">
                <span className="user-chip">
                  <Avatar user={current.requestedBy} size={20} /> Ajouté par {current.requestedBy.name}
                </span>
                <Elapsed />
                <a className="link" href={current.track.url} target="_blank" rel="noreferrer">
                  Ouvrir sur YouTube
                </a>
              </div>
            </>
          ) : (
            <p className="muted">
              Rejoins un salon vocal sur Discord, puis cherche un titre ci-dessus ou lance une{' '}
              <a className="link" href={href({ name: 'playlists' })}>
                playlist
              </a>
              .
            </p>
          )}
        </div>
      </section>

      <div className="now-columns">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>File d’attente</h2>
              <p className="muted">
                {upcoming.length > 0 ? (
                  <Totals count={upcoming.length} seconds={remaining} one="titre à venir" many="titres à venir" />
                ) : (
                  'Aucun titre à venir'
                )}
                {past.length > 0 && (
                  <button className="link past-toggle" onClick={() => setShowPast(!showPast)} aria-expanded={showPast}>
                    {showPast ? 'Masquer les titres passés' : past.length > 1 ? `Voir les ${past.length} titres passés` : 'Voir le titre passé'}
                  </button>
                )}
              </p>
            </div>
            <div className="row">
              <button className="btn ghost" disabled={queue.length === 0} onClick={() => run('clear')}>
                <ListX size={16} /> Vider
              </button>
              {player?.connected && (
                <button className="btn ghost" onClick={() => run('stop')} title="Arrêter et déconnecter le bot">
                  <Unplug size={16} /> Déconnecter
                </button>
              )}
            </div>
          </div>

          <ListMotion keepPlace ids={[...shownPast, ...ahead].map((q) => q.uid)}>
            {shownPast.map((item) => (
              <div key={item.uid} data-key={item.uid}>
                {row(item, 'past', null, <span className="drag-handle fixed" />)}
              </div>
            ))}
            <SortableList
              items={ahead}
              getId={(q) => q.uid}
              onMove={move}
              firstFixed={ahead[0] !== undefined && ahead[0] === queue[player?.index ?? -1]}
              render={(item, i, handle) =>
                current && i === 0 ? row(item, 'current', <Equalizer />, handle) : row(item, 'upcoming', current ? i : i + 1, handle)
              }
            />
          </ListMotion>
          {ahead.length === 0 && (
            <EmptyState icon={<Disc3 size={28} />} title="La file est vide">
              Les titres ajoutés depuis la recherche ou une playlist apparaîtront ici.
            </EmptyState>
          )}
        </section>

        <aside className="now-aside">
          <Presence />
          <ActivityFeed />
        </aside>
      </div>
    </div>
  );
}

/**
 * Un titre terminé quitte la liste : elle commence au titre en cours. Le bot, lui, garde les titres passés, pour
 * « Précédent » et pour la boucle. Quand la file tourne en boucle, ils vont rejouer : ils repartent donc à la fin.
 */
function splitQueue(player: PlayerState | null): { past: QueueItem[]; ahead: QueueItem[] } {
  if (!player) return { past: [], ahead: [] };
  const start = Math.max(0, player.index);
  const past = player.queue.slice(0, start);
  const ahead = player.queue.slice(start);
  return player.loop === 'queue' ? { past: [], ahead: [...ahead, ...past] } : { past, ahead };
}

/** Le titre arrive mot après mot. */
function Title({ text }: { text: string }) {
  return (
    <h1 className="now-title">
      {text.split(/\s+/).map((word, i) => (
        <Fragment key={i}>
          <span className="word" style={{ '--i': i } as CSSProperties}>
            {word}
          </span>{' '}
        </Fragment>
      ))}
    </h1>
  );
}

function eyebrow(player: PlayerState | null): string {
  if (!player?.current) return 'Silence';
  if (player.status === 'loading') return 'Chargement…';
  if (player.status === 'paused') return 'En pause';
  if (!player.source) return 'En lecture';
  return player.source.type === 'playlist' ? `Playlist · ${player.source.name}` : player.source.name;
}

/** À part : elle se met à jour 4 fois par seconde, inutile de redessiner toute la file avec. */
function Elapsed() {
  const { player } = useStore();
  const position = usePlaybackPosition(player);
  const duration = player?.current?.track.duration;
  return (
    <span className="muted">
      {formatTime(position)} / {duration ? formatTime(duration) : 'Live'}
    </span>
  );
}

type RowState = 'past' | 'current' | 'upcoming';

function QueueRow({
  item,
  index,
  state,
  handle,
  onPlay,
  onRowPlay,
  onRemove,
}: {
  item: QueueItem;
  index: ReactNode;
  state: RowState;
  handle: ReactNode;
  onPlay: () => void;
  onRowPlay: () => void;
  onRemove: () => void;
}) {
  return (
    <TrackRow
      track={item.track}
      className={`queue-row ${state}`}
      before={
        <>
          {handle}
          <span className="track-index">{index}</span>
        </>
      }
      addedBy={{ user: item.requestedBy, title: `Ajouté par ${item.requestedBy.name}` }}
      onPlay={onPlay}
      onRowPlay={onRowPlay}
    >
      <FavoriteButton track={item.track} />
      <button className="icon-btn" onClick={onRemove} aria-label="Retirer de la file" title="Retirer de la file">
        <Trash2 size={16} />
      </button>
    </TrackRow>
  );
}
