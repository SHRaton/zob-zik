import { ListEnd, ListPlus, Play, Search, Shuffle } from 'lucide-react';
import { useState } from 'react';
import { usePlaylistPicker } from '../components/PlaylistPicker';
import { SearchBox, type SearchOutcome } from '../components/SearchBox';
import { TrackResult } from '../components/TrackActions';
import { EmptyState } from '../components/ui';
import { formatLongDuration, plural } from '../lib/format';
import { useStore } from '../lib/store';

export function SearchPage() {
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const { addTracks } = useStore();
  const pick = usePlaylistPicker();

  const isPlaylist = outcome?.type === 'link' && outcome.result.kind === 'playlist';
  const tracks = outcome ? (outcome.type === 'search' ? outcome.tracks : outcome.result.tracks) : [];
  const total = tracks.reduce((s, t) => s + t.duration, 0);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Ajouter de la musique</h1>
        <p className="muted">Colle un lien YouTube (vidéo ou playlist) ou cherche un titre par mots-clés.</p>
      </header>

      <SearchBox onResult={setOutcome} autoFocus />

      {outcome && isPlaylist && outcome.type === 'link' && (
        <div className="import-card">
          <div>
            <span className="eyebrow">Playlist YouTube</span>
            <h2>{outcome.result.title ?? 'Playlist'}</h2>
            <p className="muted">
              {plural(tracks.length, 'titre', 'titres')} · {formatLongDuration(total)}
            </p>
          </div>
          <div className="row wrap">
            <button className="btn primary" onClick={() => void addTracks(tracks, 'now').catch(() => {})}>
              <Play size={16} fill="currentColor" /> Tout lire
            </button>
            <button
              className="btn"
              onClick={() => void addTracks([...tracks].sort(() => Math.random() - 0.5), 'now').catch(() => {})}
            >
              <Shuffle size={16} /> Aléatoire
            </button>
            <button className="btn" onClick={() => void addTracks(tracks, 'queue').catch(() => {})}>
              <ListEnd size={16} /> Ajouter à la file
            </button>
            <button className="btn" onClick={() => pick(tracks, outcome.result.title ?? undefined)}>
              <ListPlus size={16} /> Enregistrer en playlist
            </button>
          </div>
        </div>
      )}

      {outcome && (
        <section className="results">
          {outcome.type === 'search' && <h2 className="results-title">Résultats pour « {outcome.query} »</h2>}
          {tracks.length === 0 ? (
            <EmptyState icon={<Search size={28} />} title="Aucun résultat" />
          ) : (
            <div className="track-list">
              {tracks.map((t, i) => (
                <TrackResult key={`${t.url}-${i}`} track={t} index={isPlaylist ? i : undefined} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
