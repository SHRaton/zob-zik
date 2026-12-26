import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import type { LoopMode } from '../lib/types';
import { BotVolume } from './BotVolume';
import { FavoriteButton } from './FavoriteButton';
import { Progress } from './Progress';

const nextLoop: Record<LoopMode, LoopMode> = { off: 'queue', queue: 'track', track: 'off' };
const loopLabel: Record<LoopMode, string> = {
  off: 'Boucle désactivée',
  queue: 'Boucle sur la file',
  track: 'Boucle sur le titre',
};

/** Changement de titre : le nouveau monte, l'ancien s'en va par le haut. */
const slide = {
  initial: { y: '60%', opacity: 0 },
  animate: { y: 0, opacity: 1 },
  exit: { y: '-60%', opacity: 0 },
  transition: { type: 'spring', stiffness: 320, damping: 30 },
} as const;

export function PlayerBar() {
  const { player, action } = useStore();
  const current = player?.current ?? null;
  const thumbnail = current?.track.thumbnail;
  const status = player?.status ?? 'idle';
  const isPlaying = status === 'playing' || status === 'loading';
  const hasQueue = (player?.queue.length ?? 0) > 0;

  const run = (name: string, body?: unknown) => void action(name, body).catch(() => {});
  const loop = player?.loop ?? 'off';

  return (
    <footer className="player-bar">
      <div className="pb-track">
        <a className="pb-track-link" href={href({ name: 'now' })}>
          <span className="pb-thumb">
            <AnimatePresence initial={false}>
              {thumbnail && <m.img key={current?.uid} src={thumbnail} alt="" referrerPolicy="no-referrer" {...slide} />}
            </AnimatePresence>
          </span>
          <div className="pb-meta">
            <AnimatePresence initial={false}>
              <m.div key={current?.uid ?? 'vide'} {...slide}>
                <div className="pb-title">{current?.track.title ?? 'Rien en lecture'}</div>
                <div className="pb-sub">
                  {current
                    ? current.track.author
                    : player?.connected
                      ? `Connecté à ${player.voiceChannel?.name ?? 'un salon'}`
                      : 'Le bot rejoindra ton salon vocal'}
                </div>
              </m.div>
            </AnimatePresence>
          </div>
        </a>
        {current && <FavoriteButton key={current.uid} track={current.track} />}
      </div>

      <div className="pb-center">
        <div className="pb-controls">
          <button
            className={`icon-btn toggle ${player?.shuffle ? 'on' : ''}`}
            aria-pressed={player?.shuffle ?? false}
            title={player?.shuffle ? 'Aléatoire activé' : 'Aléatoire désactivé'}
            onClick={() => run('shuffle', { enabled: !player?.shuffle })}
          >
            <Shuffle size={18} />
          </button>
          <button className="icon-btn go-back" title="Précédent" aria-label="Précédent" disabled={!hasQueue} onClick={() => run('previous')}>
            <SkipBack size={20} fill="currentColor" />
          </button>
          <button
            className={`play-btn ${isPlaying ? 'playing' : ''} ${status === 'loading' ? 'loading' : ''}`}
            title={`${isPlaying ? 'Pause' : 'Lecture'} (Espace)`}
            aria-label={isPlaying ? 'Pause' : 'Lecture'}
            disabled={!hasQueue}
            onClick={() => run(isPlaying ? 'pause' : 'resume')}
          >
            <Play size={22} fill="currentColor" />
            <Pause size={22} fill="currentColor" />
          </button>
          <button className="icon-btn go-forward" title="Suivant" aria-label="Suivant" disabled={!hasQueue} onClick={() => run('next')}>
            <SkipForward size={20} fill="currentColor" />
          </button>
          <button
            className={`icon-btn toggle ${loop !== 'off' ? 'on' : ''}`}
            title={loopLabel[loop]}
            aria-label={loopLabel[loop]}
            onClick={() => run('loop', { mode: nextLoop[loop] })}
          >
            {loop === 'track' ? <Repeat1 size={18} /> : <Repeat size={18} />}
          </button>
        </div>
        <Progress />
      </div>

      <div className="pb-right">
        <BotVolume />
      </div>
    </footer>
  );
}
