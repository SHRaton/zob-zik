import { Check, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { plural, trackKey } from '../lib/format';
import type { TrackInfo } from '../lib/types';
import { SearchBox, type SearchOutcome } from './SearchBox';
import { TrackRow } from './TrackRow';

interface Props {
  /** Titres déjà dans la playlist (voir `trackKey`). */
  present: Set<string>;
  onAdd: (tracks: TrackInfo[]) => void;
  children: ReactNode;
}

/** Les titres d'une playlist ou des favoris, avec de quoi en ajouter. */
export function TracksPanel({ present, onAdd, children }: Props) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Titres</h2>
        <button className="btn" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          <Plus size={16} /> Ajouter des titres
        </button>
      </div>
      {adding && <AddTracks present={present} onAdd={onAdd} />}
      {children}
    </section>
  );
}

function AddTracks({ present, onAdd }: Omit<Props, 'children'>) {
  const [found, setFound] = useState<SearchOutcome | null>(null);
  const tracks = found ? (found.type === 'search' ? found.tracks : found.result.tracks) : [];
  const missing = tracks.filter((t) => !present.has(trackKey(t.url)));

  return (
    <div className="pl-add">
      <SearchBox onResult={setFound} placeholder="Lien YouTube (vidéo ou playlist) ou recherche…" autoFocus />
      {tracks.length > 1 && found?.type === 'link' && (
        <div className="row wrap">
          <button className="btn primary" disabled={missing.length === 0} onClick={() => onAdd(missing)}>
            <Plus size={16} />
            {missing.length === 0 ? 'Tous déjà présents' : `Ajouter les ${missing.length} titres`}
          </button>
          {missing.length < tracks.length && missing.length > 0 && (
            <span className="muted small">
              {plural(tracks.length - missing.length, 'titre déjà présent ignoré', 'titres déjà présents ignorés')}
            </span>
          )}
        </div>
      )}
      {tracks.length > 0 && (
        <div className="track-list compact">
          {tracks.map((t, i) =>
            present.has(trackKey(t.url)) ? (
              <TrackRow key={`${t.url}-${i}`} track={t} className="is-present" subtitle="Déjà dans la playlist">
                <span className="icon-btn present-check" title="Déjà dans la playlist">
                  <Check size={18} />
                </span>
              </TrackRow>
            ) : (
              <TrackRow key={`${t.url}-${i}`} track={t}>
                <button className="icon-btn" aria-label={`Ajouter ${t.title}`} title="Ajouter à la playlist" onClick={() => onAdd([t])}>
                  <Plus size={18} />
                </button>
              </TrackRow>
            ),
          )}
        </div>
      )}
    </div>
  );
}
