import type { MouseEvent } from 'react';

let dismissingMenu = false;

/** À appeler quand un clic extérieur ferme un menu : ce même clic ne doit pas lancer un titre. */
export function markMenuDismissed() {
  dismissingMenu = true;
  window.addEventListener('mouseup', () => setTimeout(() => (dismissingMenu = false)), { once: true });
}

/**
 * Rend toute la ligne d'un titre cliquable, sauf ses boutons (favori, menu, poignée…).
 * La pochette reste un vrai bouton, pour le clavier et les lecteurs d'écran.
 */
export function rowClick(play: () => void) {
  return (e: MouseEvent<HTMLElement>) => {
    if (dismissingMenu) return;
    if (e.detail > 1) return; // double-clic : ne pas lancer le titre deux fois
    if ((e.target as Element).closest('button, a, .track-actions')) return;
    if (window.getSelection()?.type === 'Range') return; // sélection du titre pour le copier
    play();
  };
}
