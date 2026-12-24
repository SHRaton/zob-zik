import { ListEnd, ListPlus, ListStart, MoreHorizontal, Play, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { markMenuDismissed } from '../lib/rowClick';
import { useStore } from '../lib/store';
import type { TrackInfo } from '../lib/types';
import { FavoriteButton } from './FavoriteButton';
import { usePlaylistPicker } from './PlaylistPicker';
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

/** Affiche le menu par-dessus toute la page, sous son bouton, ou au-dessus s'il manque de place. */
function showMenu(menu: HTMLDivElement | null) {
  if (!menu) return;
  menu.showPopover();
  const gap = 6;
  const button = menu.parentElement!.getBoundingClientRect();
  const fitsBelow = button.bottom + gap + menu.offsetHeight < window.innerHeight;
  menu.style.top = `${fitsBelow ? button.bottom + gap : Math.max(gap, button.top - gap - menu.offsetHeight)}px`;
  menu.style.left = `${Math.max(gap, button.right - menu.offsetWidth)}px`;
  menu.style.transformOrigin = fitsBelow ? 'top right' : 'bottom right';
}

export function Menu({ items, label = 'Plus d’actions', icon = <MoreHorizontal size={18} /> }: { items: MenuItem[]; label?: string; icon?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      markMenuDismissed();
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // ne ferme que le menu, pas ce qu'il y a dessous
      close();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="icon-btn" title={label} aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon}
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={label} popover="manual" ref={showMenu}>
          {items.map((item) => (
            <button
              key={item.label}
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              className={item.danger ? 'danger' : undefined}
              onClick={() => {
                setOpen(false);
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
          ))}
        </div>
      )}
    </div>
  );
}

/** Actions standard sur un titre : lire, file d'attente, playlist. */
export function useTrackMenu() {
  const { addTracks } = useStore();
  const pick = usePlaylistPicker();
  return (track: TrackInfo, play: () => void = () => void addTracks([track], 'now').catch(() => {})): MenuItem[] => [
    { icon: <Play size={16} />, label: 'Lire maintenant', onClick: play },
    { icon: <ListStart size={16} />, label: 'Lire ensuite', onClick: () => void addTracks([track], 'next').catch(() => {}) },
    { icon: <ListEnd size={16} />, label: 'Ajouter à la file', onClick: () => void addTracks([track], 'queue').catch(() => {}) },
    { icon: <ListPlus size={16} />, label: 'Ajouter à une playlist', onClick: () => pick([track]) },
  ];
}

export function TrackResult({ track, index, onPlayed }: { track: TrackInfo; index?: number; onPlayed?: () => void }) {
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
      <FavoriteButton track={track} />
      <button className="icon-btn" title="Ajouter à la file" aria-label="Ajouter à la file" onClick={() => void addTracks([track], 'queue').catch(() => {})}>
        <Plus size={18} />
      </button>
      <Menu items={menu(track, play)} />
    </TrackRow>
  );
}
