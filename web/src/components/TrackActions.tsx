import { Heart, ListEnd, ListPlus, ListStart, MoreHorizontal, Play, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatTime } from '../lib/format';
import { markMenuDismissed, rowClick } from '../lib/rowClick';
import { useStore } from '../lib/store';
import type { TrackInfo } from '../lib/types';
import { usePlaylistPicker } from './PlaylistPicker';

export interface MenuItem {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export function Menu({ items, label = 'Plus d’actions' }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      markMenuDismissed();
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="icon-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              className={item.danger ? 'danger' : undefined}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FavoriteButton({ track, size = 18 }: { track: TrackInfo; size?: number }) {
  const { isFavorite, toggleFavorite } = useStore();
  const on = isFavorite(track.url);
  return (
    <button
      className={`icon-btn fav-btn ${on ? 'on' : ''}`}
      aria-pressed={on}
      aria-label={on ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      title={on ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      onClick={() => void toggleFavorite(track)}
    >
      <Heart size={size} fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}

/** Actions standard sur un titre : lire, file d'attente, playlist. */
export function useTrackMenu() {
  const { addTracks } = useStore();
  const pick = usePlaylistPicker();
  return (track: TrackInfo): MenuItem[] => [
    { icon: <Play size={16} />, label: 'Lire maintenant', onClick: () => void addTracks([track], 'now').catch(() => {}) },
    { icon: <ListStart size={16} />, label: 'Lire ensuite', onClick: () => void addTracks([track], 'next').catch(() => {}) },
    { icon: <ListEnd size={16} />, label: 'Ajouter à la file', onClick: () => void addTracks([track], 'queue').catch(() => {}) },
    { icon: <ListPlus size={16} />, label: 'Ajouter à une playlist', onClick: () => pick([track]) },
  ];
}

export function TrackResult({ track, index }: { track: TrackInfo; index?: number }) {
  const { addTracks } = useStore();
  const menu = useTrackMenu();
  const play = () => void addTracks([track], 'now').catch(() => {});
  return (
    <div className="track-row playable" onClick={rowClick(play)}>
      {index !== undefined && <span className="track-index">{index + 1}</span>}
      <button className="track-thumb" onClick={play} aria-label={`Lire ${track.title}`}>
        {track.thumbnail ? <img src={track.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span />}
        <span className="track-thumb-play">
          <Play size={18} fill="currentColor" />
        </span>
      </button>
      <div className="track-main">
        <div className="track-title" title={track.title}>
          {track.title}
        </div>
        <div className="track-sub">{track.author}</div>
      </div>
      <span className="track-duration">{track.duration ? formatTime(track.duration) : 'Live'}</span>
      <div className="track-actions">
        <FavoriteButton track={track} />
        <button className="icon-btn" title="Ajouter à la file" aria-label="Ajouter à la file" onClick={() => void addTracks([track], 'queue').catch(() => {})}>
          <Plus size={18} />
        </button>
        <Menu items={menu(track)} />
      </div>
    </div>
  );
}
