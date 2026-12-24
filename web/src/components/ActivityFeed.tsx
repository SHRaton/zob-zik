import { Radio } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatRelative } from '../lib/format';
import { useStore } from '../lib/store';
import type { Activity, ActivityKind } from '../lib/types';
import { ListMotion } from './ListMotion';
import { Avatar } from './ui';

const verbs: Record<ActivityKind, string> = {
  add: 'a ajouté',
  'add-playlist': 'a ajouté la playlist',
  'add-favorites': 'a ajouté ses favoris',
  play: 'a lancé',
  'play-playlist': 'a lancé la playlist',
  'play-favorites': 'a lancé ses favoris',
  skip: 'a zappé',
  previous: 'a relancé le titre précédent',
  pause: 'a mis en pause',
  resume: 'a relancé la lecture',
  remove: 'a retiré',
  clear: 'a vidé la file',
  stop: 'a déconnecté le bot',
};

function subject({ kind, label, count }: Activity): string | null {
  return (kind === 'add' || kind === 'play') && count > 1 ? `${count} titres` : label;
}

/** « Sam a ajouté Nightcall » : ce que chacun vient de faire, sur le site ou depuis Discord. */
export function ActivityFeed() {
  const { activity } = useStore();

  // Rafraîchit les « il y a 2 minutes ».
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const shown = activity.slice(0, 8);
  if (shown.length === 0) return null;
  return (
    <section className="activity">
      <span className="presence-label">
        <Radio size={15} /> En direct
      </span>
      <ListMotion className="activity-list" ids={shown.map((a) => String(a.id))}>
        {shown.map((a) => (
          <div className="activity-item" key={a.id} data-key={a.id}>
            <Avatar user={a.user} size={28} />
            <div className="activity-text">
              <p>
                <strong>{a.user.name}</strong> {verbs[a.kind]} {subject(a) && <strong className="activity-subject">{subject(a)}</strong>}
              </p>
              <span className="muted small">{formatRelative(Math.min(a.at, Date.now()))}</span>
            </div>
          </div>
        ))}
      </ListMotion>
    </section>
  );
}
