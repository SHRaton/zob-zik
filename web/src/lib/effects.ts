import { useSyncExternalStore } from 'react';

/**
 * Décide si les effets peuvent tourner. En mode « auto », ils s'arrêtent dès que le site n'est plus sous les
 * yeux : onglet caché, ou autre fenêtre au premier plan. Un jeu ouvert à côté garde ainsi tout le PC pour lui.
 */
export type EffectsMode = 'auto' | 'always' | 'light';

interface EffectsState {
  mode: EffectsMode;
  /** Les animations continues peuvent tourner en ce moment. */
  on: boolean;
  /** Presque rien ne doit bouger, même en réponse à un clic. */
  calm: boolean;
}

const KEY = 'zz_effects';
/** Souris qui passe sur le site sans cliquer (second écran) : les effets reprennent un moment. */
const HOVER_MS = 8000;
/** Pause des effets sur un ordinateur qui ne suit pas, avant de retenter leur chance. */
const REST_MS = 10 * 60_000;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const listeners = new Set<() => void>();

let mode: EffectsMode = readMode();
let hovered = false;
let hoverTimer: number | undefined;
/** L'ordinateur ne suit pas : effets coupés pendant un moment. */
let tooSlow = false;
let state = compute();

function readMode(): EffectsMode {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'always' || saved === 'light' ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

function compute(): EffectsState {
  const calm = mode === 'light' || reducedMotion.matches;
  const watched = mode === 'always' || document.hasFocus() || hovered;
  return { mode, calm, on: !calm && !tooSlow && watched && !document.hidden };
}

function refresh(): void {
  const next = compute();
  if (next.mode === state.mode && next.on === state.on && next.calm === state.calm) return;
  state = next;
  listeners.forEach((listener) => listener());
}

document.addEventListener('visibilitychange', refresh);
reducedMotion.addEventListener('change', refresh);
window.addEventListener('focus', refresh);
window.addEventListener('blur', () => {
  hovered = false;
  refresh();
});
window.addEventListener(
  'pointermove',
  () => {
    if (document.hasFocus()) return;
    window.clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => {
      hovered = false;
      refresh();
    }, HOVER_MS);
    if (hovered) return;
    hovered = true;
    refresh();
  },
  { passive: true },
);

export const effects = {
  get on() {
    return state.on;
  },
  get mode() {
    return state.mode;
  },
  get calm() {
    return state.calm;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setMode(next: EffectsMode): void {
    mode = next;
    tooSlow = false;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* stockage indisponible */
    }
    refresh();
  },
  /** Coupe les effets sur un ordinateur qui ne suit pas. Sans effet si la personne a choisi « toujours ». */
  giveUp(): void {
    if (mode !== 'auto') return;
    tooSlow = true;
    refresh();
    window.setTimeout(() => {
      tooSlow = false;
      refresh();
    }, REST_MS);
  },
};

export function useEffects(): EffectsState {
  return useSyncExternalStore(effects.subscribe, () => state);
}
