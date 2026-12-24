import { Heart } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../lib/store';
import type { TrackInfo } from '../lib/types';

export function FavoriteButton({ track, size = 18 }: { track: TrackInfo; size?: number }) {
  const { isFavorite, toggleFavorite } = useStore();
  /** Nombre de fois où le cœur vient d'être allumé d'un clic : c'est ce qui le fait éclater. */
  const [bursts, setBursts] = useState(0);
  const on = isFavorite(track.url);
  const label = on ? 'Retirer des favoris' : 'Ajouter aux favoris';
  return (
    <button
      className={`icon-btn fav-btn ${on ? 'on' : ''}`}
      aria-label={label}
      title={label}
      onClick={() => {
        if (!on) setBursts((n) => n + 1);
        void toggleFavorite(track).catch(() => {});
      }}
    >
      <Heart size={size} fill={on ? 'currentColor' : 'none'} />
      {on && bursts > 0 && <span key={bursts} className="fav-burst" aria-hidden />}
    </button>
  );
}
