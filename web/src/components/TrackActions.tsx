import { Headphones, ListEnd, ListPlus, ListStart, MoreHorizontal, Play, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { canListen, listening } from '../lib/listen';
import { useStore } from '../lib/store';
import type { TrackInfo } from '../lib/types';
import { FavoriteButton } from './FavoriteButton';
import { ListenButton } from './ListenButton';
import { usePlaylistPicker } from './PlaylistPicker';
import { Popover } from './Popover';
import { TrackRow } from './TrackRow';

export interface MenuItem {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  /** Petite explication sous le nom. */
  hint?: string;
  /** Choix parmi plusieurs : celui-ci est-il sélectionné ? */
  checked?: boolean;
}

export function Menu({ items, label = 'Plus d’actions', icon = <MoreHorizontal size={18} /> }: { items: MenuItem[]; label?: string; icon?: ReactNode }) {
  return (
    <Popover label={label} icon={icon} role="menu" className="menu">
      {(close) =>
        items.map((item) => (
          <button
            key={item.label}
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            className={item.danger ? 'danger' : undefined}
            onClick={() => {
              close();
              item.onClick();
            }}
          >
            {item.icon}
            {item.hint ? (
              <span>
                {item.label}
                <span className="menu-hint">{item.hint}</span>
              </span>
            ) : (
              item.label
            )}
          </button>
        ))
      }
    </Popover>
  );
}

/** Actions standard sur un titre : lire, écouter seul, file d'attente, playlist. */
export function useTrackMenu() {
  const { addTracks } = useStore();
  const pick = usePlaylistPicker();
  return (track: TrackInfo, play: () => void = () => void addTracks([track], 'now').catch(() => {})): MenuItem[] => [
    { icon: <Play size={16} />, label: 'Lire maintenant', onClick: play },
    ...(canListen(track)
      ? [{ icon: <Headphones size={16} />, label: 'Écouter rien que pour toi', onClick: () => listening.toggle(track) }]
      : []),
    { icon: <ListStart size={16} />, label: 'Lire ensuite', onClick: () => void addTracks([track], 'next').catch(() => {}) },
    { icon: <ListEnd size={16} />, label: 'Ajouter à la file', onClick: () => void addTracks([track], 'queue').catch(() => {}) },
    { icon: <ListPlus size={16} />, label: 'Ajouter à une playlist', onClick: () => pick([track]) },
  ];
}

interface TrackResultProps {
  track: TrackInfo;
  index?: number;
  onPlayed?: () => void;
  /** Propose de l'écouter seul, avant de le lancer pour tout le salon. */
  preview?: boolean;
}

export function TrackResult({ track, index, onPlayed, preview }: TrackResultProps) {
  const { addTracks } = useStore();
  const menu = useTrackMenu();
  const [starting, setStarting] = useState(false);

  function play() {
    if (starting) return;
    setStarting(true);
    addTracks([track], 'now')
      .then(onPlayed, () => {})
      .finally(() => setStarting(false));
  }

  return (
    <TrackRow
      track={track}
      before={index !== undefined && <span className="track-index">{index + 1}</span>}
      onPlay={play}
      starting={starting}
    >
      {preview && <ListenButton track={track} />}
      <FavoriteButton track={track} />
      <button className="icon-btn" title="Ajouter à la file" aria-label="Ajouter à la file" onClick={() => void addTracks([track], 'queue').catch(() => {})}>
        <Plus size={18} />
      </button>
      <Menu items={menu(track, play)} />
    </TrackRow>
  );
}
