import { Pause, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatTime } from '../lib/format';
import { prepareOnHover } from '../lib/prepare';
import { rowClick } from '../lib/rowClick';
import type { TrackInfo, UserRef } from '../lib/types';
import { Avatar, Spinner } from './ui';

interface Props {
  track: TrackInfo;
  className?: string;
  /** Poignée, numéro : ce qui passe avant la pochette. */
  before?: ReactNode;
  /** Remplace l'auteur sous le titre. */
  subtitle?: ReactNode;
  addedBy?: { user: UserRef; title: string };
  /** Clic sur la pochette. Sans lui, la ligne ne se lance pas. */
  onPlay?: () => void;
  /** Clic ailleurs sur la ligne, si ce n'est pas la même chose. */
  onRowPlay?: () => void;
  /** Ce que fait le clic, si ce n'est pas lancer le titre pour tout le salon. */
  playLabel?: string;
  starting?: boolean;
  /** Le prochain clic mettra en pause. */
  playing?: boolean;
  /** Boutons au bout de la ligne. */
  children: ReactNode;
}

/** La ligne d'un titre, la même dans la file, les playlists, les favoris et la recherche. */
export function TrackRow({
  track,
  className = '',
  before,
  subtitle,
  addedBy,
  onPlay,
  onRowPlay,
  playLabel = `Lire ${track.title}`,
  starting,
  playing,
  children,
}: Props) {
  const image = track.thumbnail ? <img src={track.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span />;
  const duration = track.duration ? formatTime(track.duration) : 'Live';
  return (
    <div
      className={`track-row ${onPlay ? 'playable' : ''} ${starting ? 'starting' : ''} ${className}`}
      onClick={onPlay && rowClick(onRowPlay ?? onPlay)}
      {...(onPlay && prepareOnHover(track))}
    >
      {before}
      {onPlay ? (
        <button className="track-thumb" onClick={onPlay} aria-label={playing ? `Mettre ${track.title} en pause` : playLabel}>
          {image}
          <span className="track-thumb-play">
            {starting ? <Spinner size={18} /> : playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
          </span>
        </button>
      ) : (
        <span className="track-thumb static">{image}</span>
      )}
      <div className="track-main">
        <div className="track-title" title={track.title}>
          <span>{track.title}</span>
        </div>
        <div className="track-sub">
          <span className="track-sub-duration">{duration} · </span>
          {subtitle ?? track.author}
        </div>
      </div>
      {addedBy && (
        <span className="track-by" title={addedBy.title}>
          <Avatar user={addedBy.user} size={22} />
        </span>
      )}
      <span className="track-duration">{duration}</span>
      <div className="track-actions">{children}</div>
    </div>
  );
}
