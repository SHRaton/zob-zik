import { Heart, ListEnd, ListPlus, Play, Shuffle } from 'lucide-react';
import { usePlaylistPicker } from '../components/PlaylistPicker';
import { TrackResult } from '../components/TrackActions';
import { EmptyState, Spinner } from '../components/ui';
import { formatLongDuration, plural, shuffled } from '../lib/format';
import { useStore } from '../lib/store';

export function FavoritesPage() {
  const { favorites, addTracks } = useStore();
  const pick = usePlaylistPicker();
  const total = favorites?.reduce((s, t) => s + t.duration, 0) ?? 0;
  const play = (tracks = favorites ?? []) => void addTracks(tracks, 'now').catch(() => {});

  return (
    <div className="page">
      <header className="page-head row between">
        <div>
          <h1>Mes favoris</h1>
          <p className="muted">
            {favorites && favorites.length > 0
              ? `${plural(favorites.length, 'titre', 'titres')} · ${formatLongDuration(total)} · visibles par toi seul`
              : 'Tes titres préférés, sur tous les serveurs. Visibles par toi seul.'}
          </p>
        </div>
        {favorites && favorites.length > 0 && (
          <div className="row wrap">
            <button className="btn primary" onClick={() => play()}>
              <Play size={16} fill="currentColor" /> Tout lire
            </button>
            <button className="btn" onClick={() => play(shuffled(favorites))}>
              <Shuffle size={16} /> Aléatoire
            </button>
            <button className="btn" onClick={() => void addTracks(favorites, 'queue').catch(() => {})}>
              <ListEnd size={16} /> Ajouter à la file
            </button>
            <button className="btn" onClick={() => pick(favorites, 'Mes favoris')}>
              <ListPlus size={16} /> Enregistrer en playlist
            </button>
          </div>
        )}
      </header>

      {!favorites ? (
        <div className="center-pad">
          <Spinner size={28} />
        </div>
      ) : favorites.length === 0 ? (
        <EmptyState icon={<Heart size={28} />} title="Aucun favori">
          Clique sur le ♡ à côté d’un titre pour le retrouver ici.
        </EmptyState>
      ) : (
        <section className="panel">
          <div className="track-list">
            {favorites.map((t, i) => (
              <TrackResult key={t.key} track={t} index={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
