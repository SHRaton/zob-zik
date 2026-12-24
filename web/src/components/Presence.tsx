import { Globe, Headphones } from 'lucide-react';
import { useSoundMotion } from '../lib/frame';
import { sound } from '../lib/sound';
import { useStore } from '../lib/store';
import type { UserRef } from '../lib/types';
import { Avatar } from './ui';

export function AvatarStack({ users, max = 6, size = 28 }: { users: UserRef[]; max?: number; size?: number }) {
  const shown = users.slice(0, max);
  const extra = users.length - shown.length;
  return (
    <span className="avatar-stack">
      {shown.map((u) => (
        <span key={u.id} className="avatar-stack-item" title={u.name}>
          <Avatar user={u} size={size} />
        </span>
      ))}
      {extra > 0 && (
        <span className="avatar-stack-more" style={{ width: size, height: size }}>
          +{extra}
        </span>
      )}
    </span>
  );
}

/** Qui écoute dans le salon vocal, et qui a le site ouvert. */
export function Presence() {
  const { presence, player } = useStore();
  const { listeners, viewers } = presence;
  // Au salon vocal, tout le monde danse.
  const crowd = useSoundMotion<HTMLDivElement>((el) => {
    el.querySelectorAll<HTMLElement>('.avatar-stack-item').forEach((avatar, i) => {
      avatar.style.transform = `translateY(${-7 * (i % 2 ? sound.mid : sound.bass)}px)`;
    });
  });
  return (
    <section className="presence">
      <div className="presence-group">
        <span className="presence-label">
          <Headphones size={15} /> {player?.voiceChannel ? `Dans ${player.voiceChannel.name}` : 'Salon vocal'}
        </span>
        {listeners.length > 0 ? (
          <div className="presence-people" ref={crowd}>
            <AvatarStack users={listeners} max={8} />
            <span className="muted small presence-names">{listeners.map((u) => u.name).join(', ')}</span>
          </div>
        ) : (
          <span className="muted small">{player?.connected ? 'Personne pour l’instant' : 'Le bot n’est pas connecté'}</span>
        )}
      </div>
      <div className="presence-group">
        <span className="presence-label">
          <Globe size={15} /> Sur le site
        </span>
        <div className="presence-people">
          <AvatarStack users={viewers} max={8} />
          <span className="muted small presence-names">{viewers.map((u) => u.name).join(', ')}</span>
        </div>
      </div>
    </section>
  );
}
