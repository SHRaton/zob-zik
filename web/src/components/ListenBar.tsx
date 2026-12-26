import { Pause, Play, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useAuth } from '../lib/auth';
import { formatTime } from '../lib/format';
import { listening, useListenPosition, useListening } from '../lib/listen';
import { useStore } from '../lib/store';
import { useToast } from '../lib/toast';
import type { TrackInfo } from '../lib/types';

/** Le titre qu'on écoute rien que pour soi, juste au-dessus de celui que joue le bot. */
export function ListenBar() {
  const { track } = useListening();
  return track && <Bar key={track.url} track={track} />;
}

let toldAboutDiscord = false;

function Bar({ track }: { track: TrackInfo }) {
  const { user } = useAuth();
  const { player, presence } = useStore();
  const toast = useToast();
  const { status, volume } = useListening();
  const position = useListenPosition();
  /** Position choisie en glissant, tant qu'on n'a pas lâché. */
  const [dragged, setDragged] = useState<number | null>(null);
  const shown = dragged ?? position;
  const lastVolume = useRef(volume || 0.5);
  const VolumeIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  // La barre du bas s'agrandit d'autant.
  useLayoutEffect(() => {
    document.documentElement.classList.add('listening');
    return () => document.documentElement.classList.remove('listening');
  }, []);

  const hearsBot = player?.status === 'playing' && presence.listeners.some((u) => u.id === user?.id);
  useEffect(() => {
    if (!hearsBot || toldAboutDiscord) return;
    toldAboutDiscord = true;
    toast('Le bot joue aussi dans Discord. Pour n’entendre que ce titre, coupe le son de Discord (icône casque).');
  }, [hearsBot, toast]);

  function release() {
    if (dragged === null) return;
    listening.seek(dragged);
    setDragged(null);
  }

  return (
    <section className="listen-bar" aria-label="Écoute rien que pour toi">
      <div className="listen-track">
        {track.thumbnail && <img src={track.thumbnail} alt="" referrerPolicy="no-referrer" />}
        <div className="listen-meta">
          <div className="pb-title">{track.title}</div>
          <div className="listen-mine">Rien que pour toi</div>
        </div>
      </div>

      <div className="listen-center">
        <button
          className={`play-btn ${status === 'paused' ? '' : 'playing'} ${status === 'loading' ? 'loading' : ''}`}
          aria-label={status === 'paused' ? 'Reprendre l’écoute' : 'Mettre l’écoute en pause'}
          onClick={() => listening.toggle(track)}
        >
          <Play size={18} fill="currentColor" />
          <Pause size={18} fill="currentColor" />
        </button>
        <span className="time">{formatTime(shown)}</span>
        <input
          type="range"
          className="slider"
          min={0}
          max={track.duration}
          step={1}
          value={Math.min(shown, track.duration)}
          style={{ '--fill': `${(shown / track.duration) * 100}%` } as CSSProperties}
          onChange={(e) => setDragged(Number(e.target.value))}
          onPointerUp={release}
          onKeyUp={release}
          aria-label="Position dans l’écoute"
          aria-valuetext={formatTime(shown)}
        />
        <span className="time">{formatTime(track.duration)}</span>
      </div>

      <div className="listen-right">
        <button
          className="icon-btn listen-mute"
          title={volume === 0 ? 'Rétablir ton son' : 'Couper ton son'}
          aria-label={volume === 0 ? 'Rétablir ton son' : 'Couper ton son'}
          onClick={() => {
            if (volume > 0) lastVolume.current = volume;
            listening.setVolume(volume > 0 ? 0 : lastVolume.current);
          }}
        >
          <VolumeIcon size={18} />
        </button>
        <input
          type="range"
          className="slider listen-volume"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          style={{ '--fill': `${volume * 100}%` } as CSSProperties}
          onChange={(e) => listening.setVolume(Number(e.target.value))}
          aria-label="Ton volume"
        />
        <button className="icon-btn" title="Arrêter l’écoute" aria-label="Arrêter l’écoute" onClick={() => listening.stop()}>
          <X size={18} />
        </button>
      </div>
    </section>
  );
}
