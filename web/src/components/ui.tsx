import { Disc3, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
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

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, textarea, button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Chargement" />;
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
