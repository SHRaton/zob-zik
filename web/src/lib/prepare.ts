import { api } from './api';
import type { TrackInfo } from './types';

const asked = new Set<string>();
let timer: number | undefined;

/** Prévient le bot qu'un titre va sans doute être lancé : il cherche l'audio d'avance et démarre plus vite. */
export function prepare({ url, duration }: TrackInfo): void {
  if (asked.has(url)) return;
  asked.add(url);
  api('/prepare', { body: { url, duration } }).catch(() => {}); // simple coup de pouce, tant pis si ça échoue
}

/** À étaler sur la ligne d'un titre : s'y arrêter avec la souris le prépare. */
export function prepareOnHover(track: TrackInfo) {
  return {
    onMouseEnter: () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => prepare(track), 150);
    },
    onMouseLeave: () => window.clearTimeout(timer),
  };
}
