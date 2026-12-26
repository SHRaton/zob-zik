import { Headphones, Users, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../lib/store';
import { Popover } from './Popover';

/** En dessous, le bot refuse : personne ne doit pouvoir couper le son des autres. */
const MIN = 0.2;

/** Le bot envoie le même son à tout le salon : seul Discord peut en changer le volume pour une personne. */
export function BotVolume() {
  const { player, action } = useStore();
  // Valeur locale, et envoi différé.
  const [volume, setVolume] = useState(player?.volume ?? 0.5);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (player && timer.current === undefined) setVolume(player.volume);
  }, [player?.volume]); // eslint-disable-line react-hooks/exhaustive-deps

  function change(v: number) {
    setVolume(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      void action('volume', { volume: v }).catch(() => {});
    }, 150);
  }

  return (
    <Popover label="Volume du bot" icon={<Volume2 size={20} />} role="dialog" className="bot-volume">
      {() => (
        <>
          <section>
            <h3>
              <Headphones size={18} /> Rien que pour toi
            </h3>
            <p>
              Dans Discord, fais un clic droit sur le bot dans le salon vocal, puis règle son volume : à zéro, tu ne l’entends
              plus. Sur téléphone, touche son nom. Discord s’en souvient.
            </p>
          </section>
          <section>
            <h3>
              <Users size={18} /> Pour tout le salon
            </h3>
            <input
              type="range"
              className="slider"
              min={MIN}
              max={1}
              step={0.01}
              value={volume}
              style={{ '--fill': `${((volume - MIN) / (1 - MIN)) * 100}%` } as CSSProperties}
              onChange={(e) => change(Number(e.target.value))}
              aria-label="Volume pour tout le salon"
              aria-valuetext={`${Math.round(volume * 100)} %`}
            />
            <p>Change le son de tout le monde. Il ne descend jamais à zéro.</p>
          </section>
        </>
      )}
    </Popover>
  );
}
