import { Check, Plus, Search, X } from 'lucide-react';
import { useDeferredValue, useMemo, useState, type FocusEvent, type ReactNode } from 'react';
import { findTracks, songNames } from '../lib/find';
import { looksLikeUrl, plural, trackKey } from '../lib/format';
import { canListen, listening, useListenStatus } from '../lib/listen';
import type { TrackInfo } from '../lib/types';
import { SearchBox, type SearchOutcome } from './SearchBox';
import { TrackRow } from './TrackRow';
import { EmptyState } from './ui';

interface Props<T extends TrackInfo> {
  tracks: T[];
  /** Vrai s'il n'y a rien à y chercher. Pendant le chargement, on ne le sait pas encore. */
  empty: boolean;
  onAdd: (tracks: TrackInfo[]) => void;
  /** Affiche les titres trouvés, ou tous si on ne cherche rien. */
  children: (shown: T[], searching: boolean) => ReactNode;
}

/** On va écrire trop bas dans la page, comme sur téléphone : le panneau remonte, sinon le clavier cacherait les résultats. */
function bringUp({ target, currentTarget }: FocusEvent<HTMLElement>) {
  if (target.matches('.search-field input') && target.getBoundingClientRect().bottom > window.innerHeight / 2) currentTarget.scrollIntoView();
}

/** Les titres d'une playlist ou des favoris, avec de quoi y chercher et en ajouter. */
export function TracksPanel<T extends TrackInfo>({ tracks, empty, onAdd, children }: Props<T>) {
  const [value, setValue] = useState('');
  /** « Ajouter des titres » est ouvert, avec cette recherche pour commencer. */
  const [adding, setAdding] = useState<string | null>(null);
  // Une longue liste met un instant à se redessiner : ce qu'on tape s'affiche sans l'attendre.
  const query = useDeferredValue(value).trim();
  const shown = useMemo(() => (query ? findTracks(tracks, query) : tracks), [tracks, query]);
  const list = useMemo(() => children(shown, query !== ''), [children, shown, query]);

  return (
    <div className={`tracks ${query ? 'searching' : ''}`}>
      <section className="panel" onFocus={bringUp}>
        <div className="panel-head">
          <h2 aria-live="polite">{!query ? 'Titres' : shown.length > 0 ? plural(shown.length, 'titre', 'titres') : 'Aucun titre'}</h2>
          {!empty && (
            <div className="search-field find-field" role="search">
              <Search size={18} className="muted" />
              <input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setValue('')}
                placeholder="Chercher dans la playlist"
                aria-label="Chercher dans la playlist"
              />
              {value ? (
                <button className="icon-btn small" aria-label="Effacer" onClick={() => setValue('')}>
                  <X size={16} />
                </button>
              ) : (
                <kbd aria-hidden>/</kbd>
              )}
            </div>
          )}
          <button className="btn" onClick={() => setAdding(adding === null ? query : null)} aria-expanded={adding !== null}>
            <Plus size={16} /> Ajouter des titres
          </button>
        </div>
        {adding !== null && <AddTracks key={adding} query={adding} tracks={tracks} onAdd={onAdd} />}
        {query && shown.length === 0 && tracks.length > 0 ? (
          <EmptyState icon={<Search size={28} />} title={`${looksLikeUrl(query) ? 'Ce titre' : `« ${query} »`} n’est pas dans la playlist`}>
            <button className="btn primary" onClick={() => setAdding(query)}>
              Chercher sur YouTube
            </button>
          </EmptyState>
        ) : (
          list
        )}
      </section>
    </div>
  );
}

function AddTracks({ query, tracks, onAdd }: { query: string; tracks: TrackInfo[]; onAdd: (tracks: TrackInfo[]) => void }) {
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const found = outcome ? (outcome.type === 'search' ? outcome.tracks : outcome.result.tracks) : [];
  const present = useMemo(() => new Set(tracks.map((t) => trackKey(t.url))), [tracks]);
  const presentNames = useMemo(() => new Set(tracks.flatMap(songNames)), [tracks]);
  const missing = found.filter((t) => !present.has(trackKey(t.url)));

  return (
    <div className="pl-add">
      <SearchBox initialQuery={query} onResult={setOutcome} placeholder="Lien YouTube (vidéo ou playlist) ou recherche…" autoFocus />
      {found.length > 1 && outcome?.type === 'link' && (
        <div className="row wrap">
          <button className="btn primary" disabled={missing.length === 0} onClick={() => onAdd(missing)}>
            <Plus size={16} />
            {missing.length === 0 ? 'Tous déjà présents' : `Ajouter les ${missing.length} titres`}
          </button>
          {missing.length < found.length && missing.length > 0 && (
            <span className="muted small">
              {plural(found.length - missing.length, 'titre déjà présent ignoré', 'titres déjà présents ignorés')}
            </span>
          )}
        </div>
      )}
      {found.length > 0 && (
        <>
          {found.some(canListen) && <p className="muted small">Clique sur un titre pour l’écouter, rien que pour toi.</p>}
          <div className="track-list compact">
            {found.map((t, i) => (
              <FoundTrack
                key={`${t.url}-${i}`}
                track={t}
                present={present.has(trackKey(t.url))}
                sameName={songNames(t).some((name) => presentNames.has(name))}
                onAdd={() => onAdd([t])}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function FoundTrack({ track, present, sameName, onAdd }: { track: TrackInfo; present: boolean; sameName: boolean; onAdd: () => void }) {
  const status = useListenStatus(track.url);
  let subtitle: ReactNode;
  if (present) subtitle = 'Déjà dans la playlist';
  else if (sameName) {
    subtitle = (
      <>
        <span className="same-name">Titre identique déjà dans la playlist</span> · {track.author}
      </>
    );
  }
  return (
    <TrackRow
      track={track}
      className={`preview ${present ? 'is-present' : ''} ${status ? 'listening' : ''}`}
      subtitle={subtitle}
      onPlay={canListen(track) ? () => listening.toggle(track) : undefined}
      playLabel={`Écouter ${track.title} rien que pour toi`}
      starting={status === 'loading'}
      playing={status === 'playing'}
    >
      {present ? (
        <span className="icon-btn present-check" title="Déjà dans la playlist">
          <Check size={18} />
        </span>
      ) : (
        <button className="icon-btn" aria-label={`Ajouter ${track.title}`} title="Ajouter à la playlist" onClick={onAdd}>
          <Plus size={18} />
        </button>
      )}
    </TrackRow>
  );
}
