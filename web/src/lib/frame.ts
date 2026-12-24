import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import { effects } from './effects';
import { isPlaying, updateSound } from './sound';

/**
 * La seule boucle d'animation du site. Elle tourne tant que la musique joue sous les yeux de quelqu'un, laisse
 * tout revenir au repos, puis s'arrête complètement.
 */
type Painter = (elapsed: number) => void;

/** 80 images/s au plus : inutile de faire travailler un écran 144 ou 240 Hz pour un décor. */
const MIN_FRAME_MS = 12.4;
const CALM_DOWN_MS = 1600;

const painters = new Set<Painter>();
let frame = 0;
let last = 0;
let busyUntil = 0;

export const stage = {
  /** 0 : effets à l'arrêt. 1 : ils tournent. Passe de l'un à l'autre en une demi-seconde. */
  presence: 0,
  /** Décor allégé : cet ordinateur a du mal. */
  reduced: false,
};

/** Appelle `paint` à chaque image, avec le temps écoulé en secondes. Renvoie de quoi arrêter. */
export function onFrame(paint: Painter): () => void {
  painters.add(paint);
  wake();
  return () => painters.delete(paint);
}

/** Relance la boucle, au moins pour `ms` millisecondes. */
export function wake(ms = CALM_DOWN_MS): void {
  busyUntil = Math.max(busyUntil, performance.now() + ms);
  if (!frame) frame = requestAnimationFrame(tick);
}

effects.subscribe(() => wake());

function tick(now: number): void {
  const running = (effects.on && isPlaying()) || now < busyUntil;
  frame = running ? requestAnimationFrame(tick) : 0;
  if (running && last && now - last < MIN_FRAME_MS) return;
  if (last) watchSpeed(now - last);
  const elapsed = last ? Math.min(now - last, 100) / 1000 : 1 / 60;
  last = running ? now : 0;

  const step = elapsed * 2;
  stage.presence = effects.on ? Math.min(1, stage.presence + step) : Math.max(0, stage.presence - step);
  updateSound(elapsed, stage.presence);
  for (const paint of painters) paint(elapsed);
}

let total = 0;
let count = 0;
let slow = false;
/** Séries de 90 images d'affilée à la même allure, lentes ou fluides. */
let rounds = 0;
/** Séries fluides à attendre avant de rendre au décor tous ses effets : une trentaine de secondes. */
let patience = 20;

/**
 * Moins de 40 images/s pendant plusieurs secondes : on allège le décor, puis on coupe les effets. Ce n'était
 * peut-être qu'un mauvais moment (un jeu qui se lance) : dès que tout redevient fluide, le décor revient.
 */
function watchSpeed(ms: number): void {
  if (effects.mode === 'always') {
    stage.reduced = false;
    return;
  }
  total += Math.min(ms, 100);
  if (++count < 90) return;
  const wasSlow = slow;
  slow = total / count > 25;
  rounds = slow === wasSlow ? rounds + 1 : 1;
  total = 0;
  count = 0;
  if (slow && rounds === 2) {
    rounds = 0;
    if (stage.reduced) effects.giveUp();
    else stage.reduced = true;
  } else if (!slow && stage.reduced && rounds >= patience) {
    stage.reduced = false;
    patience *= 4; // s'il rechute, il attendra bien plus longtemps
  }
}

/** Fait bouger un élément avec la musique. `move` est appelé à chaque image, puis une dernière fois au repos. */
export function useSoundMotion<T extends Element>(move: (element: T, elapsed: number) => void): RefObject<T | null> {
  const ref = useRef<T>(null);
  const paint = useEffectEvent((elapsed: number) => {
    if (ref.current) move(ref.current, elapsed);
  });
  useEffect(() => onFrame((elapsed) => paint(elapsed)), []);
  return ref;
}
