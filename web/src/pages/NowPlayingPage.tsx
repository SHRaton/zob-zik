import { Disc3, ListX, Trash2, Unplug } from 'lucide-react';
import { Fragment, type CSSProperties } from 'react';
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
  const run = (name: string, body?: unknown) => void action(name, body).catch(() => {});

  const upcoming = queue.filter((_, i) => i > (player?.index ?? -1));
  const remaining = upcoming.reduce((s, q) => s + q.track.duration, 0);

  function move(from: number, to: number) {
    const item = queue[from];
    if (!item) return;
    patchPlayer((p) => {
      const q = [...p.queue];
      const [moved] = q.splice(from, 1);
      q.splice(to, 0, moved!);
      const curUid = p.queue[p.index]?.uid;
      return { ...p, queue: q, index: curUid ? q.findIndex((x) => x.uid === curUid) : p.index };
    });
    run('move', { uid: item.uid, toIndex: to });
  }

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

          <ListMotion ids={queue.map((q) => q.uid)}>
            <SortableList
              items={queue}
              getId={(q) => q.uid}
              onMove={move}
              render={(item, i, handle) => (
                <QueueRow
                  item={item}
                  index={i}
                  state={i < (player?.index ?? 0) ? 'past' : i === player?.index && current ? 'current' : 'upcoming'}
                  handle={handle}
                  onPlay={() => run('jump', { uid: item.uid })}
                  onRowPlay={() => {
                    // Titre en cours : on reprend s'il est en pause, sans le relancer du début.
                    if (i !== player?.index || !current) run('jump', { uid: item.uid });
                    else if (player.status === 'paused') run('resume');
                  }}
                  onRemove={() => run('remove', { uid: item.uid })}
                />
              )}
            />
          </ListMotion>
          {queue.length === 0 && (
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
  index: number;
  state: 'past' | 'current' | 'upcoming';
  handle: React.ReactNode;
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
          <span className="track-index">
            {state === 'current' ? <Equalizer /> : index + 1}
          </span>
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
