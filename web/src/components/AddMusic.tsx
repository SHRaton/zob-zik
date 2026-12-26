import { ListEnd, ListPlus, Play, Search, Shuffle } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState } from 'react';
import { formatLongDuration, plural, shuffled } from '../lib/format';
import { markMenuDismissed } from '../lib/rowClick';
import { useStore } from '../lib/store';
import type { TrackInfo } from '../lib/types';
import { usePlaylistPicker } from './PlaylistPicker';
import { SearchBox, type SearchOutcome } from './SearchBox';
import { TrackResult } from './TrackActions';
import { EmptyState, SkeletonRows } from './ui';

/** Recherche de la page « En cours ». Les résultats s'ouvrent par-dessus la page et se referment dès qu'un titre est lancé. */
export function AddMusic() {
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { addTracks } = useStore();
  const pick = usePlaylistPicker();

  const playlist = outcome?.type === 'link' && outcome.result.kind === 'playlist' ? outcome.result : null;
  const tracks = outcome ? (outcome.type === 'search' ? outcome.tracks : outcome.result.tracks) : [];
  const total = tracks.reduce((s, t) => s + t.duration, 0);
  const showPanel = open && (searching || outcome !== null);

  const close = () => setOpen(false);
  const reopen = () => setOpen(true);
  const playAll = (list: TrackInfo[]) => void addTracks(list, 'now').then(close, () => {});

  useEffect(() => {
    if (!showPanel) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (box.current?.contains(target) || target.closest('.modal-backdrop, .listen-bar')) return;
      markMenuDismissed();
      setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [showPanel]);

  return (
    <div className="add-music" ref={box} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div onFocus={reopen} onClick={reopen}>
        <SearchBox
          onStart={() => {
            setSearching(true);
            reopen();
          }}
          onResult={(result) => {
            setSearching(false);
            setOutcome(result);
            reopen();
          }}
        />
      </div>

      <AnimatePresence>
        {showPanel && (
          <m.div
            className="add-panel"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, pointerEvents: 'none' }}
            transition={{ duration: 0.18 }}
          >
            {searching || !outcome ? (
              <SkeletonRows count={6} />
            ) : (
              <>
                {playlist && (
                  <div className="import-card">
                    <div>
                      <span className="eyebrow">Playlist YouTube</span>
                      <h2>{playlist.title ?? 'Playlist'}</h2>
                      <p className="muted">
                        {plural(tracks.length, 'titre', 'titres')} · {formatLongDuration(total)}
                      </p>
                    </div>
                    <div className="row wrap">
                      <button className="btn primary" onClick={() => playAll(tracks)}>
                        <Play size={16} fill="currentColor" /> Tout lire
                      </button>
                      <button className="btn" onClick={() => playAll(shuffled(tracks))}>
                        <Shuffle size={16} /> Aléatoire
                      </button>
                      <button className="btn" onClick={() => void addTracks(tracks, 'queue').catch(() => {})}>
                        <ListEnd size={16} /> Ajouter à la file
                      </button>
                      <button className="btn" onClick={() => pick(tracks, playlist.title ?? undefined)}>
                        <ListPlus size={16} /> Enregistrer en playlist
                      </button>
                    </div>
                  </div>
                )}
                {outcome.type === 'search' && tracks.length > 0 && <h2 className="results-title">Résultats pour « {outcome.query} »</h2>}
                {tracks.length === 0 ? (
                  <EmptyState icon={<Search size={28} />} title="Aucun résultat" />
                ) : (
                  <div className="track-list">
                    {tracks.map((t, i) => (
                      <TrackResult key={`${t.url}-${i}`} track={t} index={playlist ? i : undefined} onPlayed={close} preview />
                    ))}
                  </div>
                )}
              </>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
