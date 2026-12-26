import { useEffect, useRef, useState, type ReactNode } from 'react';
import { markMenuDismissed } from '../lib/rowClick';

interface Props {
  label: string;
  icon: ReactNode;
  role: 'menu' | 'dialog';
  className: string;
  /** Ce que montre le cadre. Appeler `close` le referme. */
  children: (close: () => void) => ReactNode;
}

/** Affiche le cadre par-dessus toute la page, sous son bouton, ou au-dessus s'il manque de place. */
function show(frame: HTMLDivElement | null) {
  if (!frame) return;
  frame.showPopover();
  const gap = 6;
  const button = frame.parentElement!.getBoundingClientRect();
  const fitsBelow = button.bottom + gap + frame.offsetHeight < window.innerHeight;
  frame.style.top = `${fitsBelow ? button.bottom + gap : Math.max(gap, button.top - gap - frame.offsetHeight)}px`;
  frame.style.left = `${Math.max(gap, button.right - frame.offsetWidth)}px`;
  frame.style.transformOrigin = fitsBelow ? 'top right' : 'bottom right';
}

/** Un bouton qui ouvre un cadre. Cliquer à côté, faire défiler la page ou appuyer sur Échap le referme. */
export function Popover({ label, icon, role, className, children }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      markMenuDismissed();
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // ne ferme que le cadre, pas ce qu'il y a dessous
      close();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="icon-btn" title={label} aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon}
      </button>
      {open && (
        <div className={`popover ${className}`} role={role} aria-label={label} popover="manual" ref={show}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
