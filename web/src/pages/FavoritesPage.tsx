import { ArrowLeft, Heart, ListEnd, ListPlus, Play, Shuffle } from 'lucide-react';
import { ViewTransition, useEffect } from 'react';
import { ListMotion } from '../components/ListMotion';
import { usePlaylistPicker } from '../components/PlaylistPicker';
import { Menu, TrackResult } from '../components/TrackActions';
import { TracksPanel } from '../components/TracksPanel';
import { EmptyState, FavoritesCover, SkeletonRows, Totals, UserChip } from '../components/ui';
import { useAuth } from '../lib/auth';
import { prepare } from '../lib/prepare';
import { href } from '../lib/router';
import { useStore } from '../lib/store';

/** La playlist « Favoris » : chacun a la sienne, et ne voit que la sienne. */
export function FavoritesPage() {
  const { user } = useAuth();
  const { favorites, addFavorites, playFavorites, player } = useStore();
  const pick = usePlaylistPicker();

  // « Lire » démarrera aussitôt.
  const first = favorites?.[0];
  useEffect(() => {
    if (first) prepare(first);
  }, [first]);

  const isSource = player?.source?.type === 'favorites' && player.source.id === user?.id;
  const tracks = favorites ?? [];
  const total = tracks.reduce((s, t) => s + t.duration, 0);
  const empty = tracks.length === 0;

  return (
    <div className="page pl-page favorites-page">
      <div className="pl-glow" aria-hidden />
      <a className="back-link" href={href({ name: 'playlists' })}>
        <ArrowLeft size={16} /> Playlists
      </a>

      <section className="pl-hero">
        <ViewTransition name="pochette-favoris" share="cover-move" default="none">
          <FavoritesCover size={200} rounded="lg" />
        </ViewTransition>
        <div className="pl-info">
          <span className="eyebrow pl-eyebrow">Playlist personnelle{isSource && ' · en lecture'}</span>
          <h1 className="pl-title">Favoris</h1>
          <p className="pl-desc">Tes titres préférés, les mêmes sur tous tes serveurs. Personne d’autre ne voit cette playlist.</p>
          <div className="pl-meta">
            {user && <UserChip user={user} />}
            <span className="muted">
              <Totals count={tracks.length} seconds={total} />
            </span>
          </div>
          <div className="row wrap pl-actions">
            <button className="btn primary pl-primary" disabled={empty} onClick={() => void playFavorites().catch(() => {})}>
              <Play size={16} fill="currentColor" /> Lire
            </button>
            <button className="btn" disabled={empty} onClick={() => void playFavorites({ shuffle: true }).catch(() => {})}>
              <Shuffle size={16} /> Aléatoire
            </button>
            <button className="btn" disabled={empty} onClick={() => void playFavorites({ mode: 'queue' }).catch(() => {})}>
              <ListEnd size={16} /> Ajouter à la file
            </button>
            {!empty && (
              <Menu
                label="Options de la playlist"
                items={[
                  {
                    icon: <ListPlus size={16} />,
                    label: 'Copier dans une playlist partagée…',
                    onClick: () => pick(tracks, `Favoris de ${user?.name}`),
                  },
                ]}
              />
            )}
          </div>
        </div>
      </section>

      <TracksPanel tracks={tracks} empty={favorites?.length === 0} onAdd={(added) => void addFavorites(added).catch(() => {})}>
        {(shown) => (
          <>
            {!favorites && <SkeletonRows count={5} />}
            <ListMotion ids={shown.map((f) => f.key)}>
              {shown.map((f) => (
                <div key={f.key} data-key={f.key}>
                  <TrackResult track={f} index={tracks.indexOf(f)} />
                </div>
              ))}
            </ListMotion>
            {favorites && empty && (
              <EmptyState icon={<Heart size={28} />} title="Aucun favori pour l’instant">
                Clique sur le cœur à côté d’un titre pour le retrouver ici.
              </EmptyState>
            )}
          </>
        )}
      </TracksPanel>
    </div>
  );
}
