import { useEffect, useEffectEvent } from 'react';
import { navigate } from './router';

/** Raccourcis clavier : Espace pour lire ou mettre en pause, « / » pour chercher (dans la playlist ouverte, sinon sur YouTube). */
export function useShortcuts(playOrPause: () => void): void {
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target as Element;
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal')) return;
    if (target.closest('input:not([type="range"]), textarea, select')) return; // en train d'écrire
    if (e.key === ' ' && !target.closest('button, a')) {
      e.preventDefault();
      playOrPause();
    } else if (e.key === '/') {
      e.preventDefault();
      void focusSearch();
    }
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}

async function focusSearch(): Promise<void> {
  const field = () => document.querySelector<HTMLInputElement>('.search-field input');
  if (!field()) navigate({ name: 'now' });
  for (let i = 0; i < 40 && !field(); i++) await new Promise(requestAnimationFrame);
  field()?.focus();
}
