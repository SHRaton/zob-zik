import { Headphones, Pause } from 'lucide-react';
import { canListen, listening, useListenStatus } from '../lib/listen';
import type { TrackInfo } from '../lib/types';
import { Spinner } from './ui';

/** Fait écouter un titre à soi seul, avant de le lancer pour tout le salon. */
export function ListenButton({ track }: { track: TrackInfo }) {
  const status = useListenStatus(track.url);
  if (!canListen(track)) return null;
  const label = status === 'playing' ? 'Mettre en pause' : 'Écouter rien que pour toi';
  return (
    <button className={`icon-btn ${status ? 'listen-on' : ''}`} title={label} aria-label={label} onClick={() => listening.toggle(track)}>
      {status === 'loading' ? <Spinner size={18} /> : status === 'playing' ? <Pause size={18} /> : <Headphones size={18} />}
    </button>
  );
}
