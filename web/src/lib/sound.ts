import type { PlayerState } from './types';

/**
 * Ce que la musique fait en ce moment. Le bot mesure le son qu'il joue et envoie ses niveaux un peu en avance
 * (server/src/player/SoundMeter.ts) : il suffit de les lire au bon moment.
 */
export const sound = {
  /** Niveaux de 0 à 1, adoucis. */
  bass: 0,
  mid: 0,
  treble: 0,
  /** Augmente de 1 à chaque coup de basse. */
  beats: 0,
  /** Force du dernier coup, de 0 à 1. */
  strength: 0,
  /** 0 : tout est au repos. 1 : en pleine lecture. Passe de l'un à l'autre en douceur. */
  motion: 0,
  /** Horloge du décor, en secondes : elle ralentit puis s'arrête avec la musique. */
  time: 0,
};

export interface SoundLevels {
  uid: string;
  second: number;
  /** 25 mesures de (graves, médiums, aigus), en base64. */
  levels: string;
}

type Levels = [bass: number, mid: number, treble: number];
const RATE = 25;
const SILENCE: Levels = [0, 0, 0];
/** On entend la musique dans Discord un peu après la position annoncée par le bot, en secondes. */
const HEARD_LATER = 0.2;

let track: { uid: string; position: number; at: number } | null = null;
let demo = false;

let levelsUid = '';
const seconds = new Map<number, Uint8Array>();
/** Chaque morceau a son propre volume : on étale ses niveaux sur toute l'échelle. */
let range = newRange();

let lastMeasure = -1;
let current: Levels = SILENCE;
let average = 0;
let lastBeat = 0;

function newRange() {
  return [0, 1, 2].map(() => ({ low: 255, high: 0 }));
}

export function receiveLevels({ uid, second, levels }: SoundLevels): void {
  if (uid !== levelsUid) {
    levelsUid = uid;
    seconds.clear();
    range = newRange();
  }
  seconds.set(second, Uint8Array.from(atob(levels), (c) => c.charCodeAt(0)));
  seconds.delete(second - 10);
}

/** À appeler à chaque nouvel état du lecteur. */
export function followPlayer(player: PlayerState | null): void {
  const playing = player?.status === 'playing' && player.current;
  track = playing ? { uid: playing.uid, position: player.position, at: player.receivedAt ?? Date.now() } : null;
}

/** Page de connexion : un rythme inventé, pour donner le ton. */
export function playDemo(on: boolean): void {
  demo = on;
}

export function isPlaying(): boolean {
  return track !== null || demo;
}

/** Met `sound` à jour. `presence` (0 à 1) atténue tout quand les effets s'arrêtent. */
export function updateSound(elapsed: number, presence: number): void {
  const time = track ? track.position + (Date.now() - track.at) / 1000 - HEARD_LATER : demo ? performance.now() / 1000 : -1;
  if (time < 0) {
    current = SILENCE;
    lastMeasure = -1;
  } else {
    const measure = Math.floor(time * RATE);
    if (measure !== lastMeasure) {
      lastMeasure = measure;
      current = read(measure) ?? imagine(time);
      detectBeat(current[0], time, presence);
    }
  }
  // Monte d'un coup, redescend en douceur : c'est ce qui donne le rebond.
  const follow = (value: number, target: number) => value + (target - value) * Math.min(1, elapsed * (target > value ? 30 : 7));
  sound.bass = follow(sound.bass, current[0] * presence);
  sound.mid = follow(sound.mid, current[1] * presence);
  sound.treble = follow(sound.treble, current[2] * presence);
  const motion = isPlaying() ? presence : 0;
  sound.motion += (motion - sound.motion) * Math.min(1, elapsed * 3.5);
  if (Math.abs(motion - sound.motion) < 0.004) sound.motion = motion;
  sound.time += elapsed * sound.motion;
}

function read(measure: number): Levels | null {
  if (track?.uid !== levelsUid) return null;
  const second = Math.floor(measure / RATE);
  const values = seconds.get(second);
  if (!values) return null;
  return [0, 1, 2].map((band) => {
    const value = values[(measure - second * RATE) * 3 + band] ?? 0;
    const r = range[band]!;
    r.low += (value - r.low) * (value < r.low ? 0.6 : 0.004);
    r.high += (value - r.high) * (value > r.high ? 0.6 : 0.004);
    return Math.max(0, Math.min(1, (value - r.low) / Math.max(r.high - r.low, 30)));
  }) as Levels;
}

/** Le bot n'envoie pas de mesure (ancienne version, ou première seconde) : un rythme plausible, propre à chaque titre. */
function imagine(time: number): Levels {
  const seed = [...(track?.uid ?? 'zobzik')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 997;
  const beat = time * (1.6 + seed * 0.5);
  const hit = (sharpness: number, position: number) => Math.exp(-sharpness * (position % 1));
  return [0.15 + 0.8 * hit(5, beat), 0.4 + 0.25 * Math.sin(time * 1.7) * Math.sin(time * 0.6), 0.15 + 0.5 * hit(6, beat * 2 + 0.5)];
}

function detectBeat(bass: number, time: number, presence: number): void {
  if (time < lastBeat || time - lastBeat > 5) lastBeat = time - 1; // autre titre, ou autre endroit du titre
  if (bass > 0.45 && bass - average > 0.17 && time - lastBeat > 0.24 && presence > 0.5) {
    sound.beats++;
    sound.strength = bass;
    lastBeat = time;
  }
  average += (bass - average) * 0.14;
}
