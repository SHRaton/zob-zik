import NumberFlow, { NumberFlowGroup } from '@number-flow/react';
import { Disc3, Heart, X } from 'lucide-react';
import * as m from 'motion/react-m';
import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
import type { UserRef } from '../lib/types';

export function Avatar({ user, size = 24 }: { user: UserRef; size?: number }) {
  return (
    <img
      className="avatar"
      src={user.avatarUrl}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}

export function UserChip({ user, prefix }: { user: UserRef; prefix?: string }) {
  return (
    <span className="user-chip" title={user.name}>
      <Avatar user={user} size={20} />
      <span>
        {prefix && <span className="muted">{prefix} </span>}
        {user.name}
      </span>
    </span>
  );
}

/** Pochette : une image, ou une mosaïque 2×2 pour les playlists. */
export function Cover({ images, size, rounded = 'md' }: { images: (string | null)[]; size?: number; rounded?: 'sm' | 'md' | 'lg' }) {
  const list = images.filter((x): x is string => Boolean(x));
  const style = size ? { width: size, height: size } : undefined;
  if (list.length === 0) {
    return (
      <div className={`cover cover-empty r-${rounded}`} style={style}>
        <Disc3 size={size ? Math.max(16, size * 0.36) : 40} strokeWidth={1.4} />
      </div>
    );
  }
  if (list.length < 4) {
    return (
      <div className={`cover r-${rounded}`} style={style}>
        <img src={list[0]} alt="" loading="lazy" referrerPolicy="no-referrer" />
      </div>
    );
  }
  return (
    <div className={`cover cover-grid r-${rounded}`} style={style}>
      {list.slice(0, 4).map((src, i) => (
        <img key={i} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ))}
    </div>
  );
}

export function FavoritesCover({ size, rounded = 'md' }: { size?: number; rounded?: 'sm' | 'md' | 'lg' }) {
  return (
    <div className={`cover cover-favorites r-${rounded}`} style={size ? { width: size, height: size } : undefined}>
      <Heart fill="currentColor" strokeWidth={0} />
    </div>
  );
}

/** À placer dans un `<AnimatePresence>` pour qu'elle se referme aussi en douceur. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useEffectEvent(onClose);
  // Une seule fois, à l'ouverture : la page se met à jour pendant qu'on écrit.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const box = ref.current!;
    (box.querySelector<HTMLElement>('input, textarea') ?? box.querySelector('button'))?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <m.div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, pointerEvents: 'none' }}
      transition={{ duration: 0.15 }}
    >
      <m.div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        initial={{ y: 28, scale: 0.95 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 14, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>
        {children}
      </m.div>
    </m.div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Chargement" />;
}

/** « 12 titres, 44 min » : les chiffres roulent quand ils changent. */
export function Totals({ count, seconds, one = 'titre', many = 'titres' }: { count: number; seconds: number; one?: string; many?: string }) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return (
    <NumberFlowGroup>
      <NumberFlow value={count} suffix={` ${count > 1 ? many : one}`} />
      {seconds > 0 && ', '}
      {hours > 0 && <NumberFlow value={hours} suffix=" h " />}
      {seconds > 0 && <NumberFlow value={minutes} suffix={hours > 0 ? '' : ' min'} format={{ minimumIntegerDigits: hours > 0 ? 2 : 1 }} />}
    </NumberFlowGroup>
  );
}

/** Lignes grisées à la place d'une liste qui arrive. */
export function SkeletonRows({ count }: { count: number }) {
  return (
    <div className="track-list skeleton" role="status" aria-label="Chargement">
      {Array.from({ length: count }, (_, i) => (
        <div className="track-row" key={i} style={{ animationDelay: `${i * 90}ms` }}>
          <span className="track-thumb" />
          <span className="skeleton-text" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}
