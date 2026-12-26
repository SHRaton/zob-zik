import { useSyncExternalStore } from 'react';
import { API_URL } from './api';
import { trackKey } from './format';
import { notify } from './toast';
import type { TrackInfo } from './types';

/**
 * Écoute d'un titre dans le navigateur, avant de l'ajouter par exemple. Personne d'autre ne l'entend, et le bot
 * continue ce qu'il jouait dans le salon.
 */
type Status = 'loading' | 'playing' | 'paused';

interface Listening {
  track: TrackInfo | null;
  status: Status;
  /** De 0 à 1. Il ne règle que ce qu'on entend ici. */
  volume: number;
}

const VOLUME_KEY = 'zz_volume';
const audio = new Audio();
const listeners = new Set<() => void>();
let state: Listening = { track: null, status: 'paused', volume: readVolume() };
/** Laissez-passer remis par le bot : une balise <audio> ne sait pas envoyer la session. */
let pass: string | null = null;

function readVolume(): number {
  try {
    const saved = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '');
    return saved >= 0 && saved <= 1 ? saved : 0.5;
  } catch {
    return 0.5;
  }
}

function update(change: Partial<Listening>): void {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

/** Même courbe que le volume du bot : l'oreille entend un réglage régulier. */
const applyVolume = () => (audio.volume = state.volume ** 1.66);
applyVolume();

function followAudio(): void {
  const ready = audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
  const status = audio.paused ? 'paused' : ready ? 'playing' : 'loading';
  if (status !== state.status) update({ status });
}
for (const event of ['play', 'playing', 'waiting', 'pause']) audio.addEventListener(event, followAudio);
audio.addEventListener('ended', () => listening.stop());
audio.addEventListener('error', () => {
  if (!state.track) return;
  notify(`Impossible d’écouter « ${state.track.title} » ici. Réessaie, ou choisis une autre version.`, 'error');
  listening.stop();
});

export const listening = {
  get track() {
    return state.track;
  },
  allow(newPass: string): void {
    pass = newPass;
  },
  /** Lance ce titre, ou le met en pause si c'est déjà lui. À appeler pendant le clic : l'iPhone refuse le son sinon. */
  toggle(track: TrackInfo): void {
    if (state.track && trackKey(state.track.url) === trackKey(track.url)) {
      if (!audio.paused) audio.pause();
      else void audio.play().catch(followAudio);
      return;
    }
    if (!pass) {
      notify('Écoute indisponible : le bot est éteint, ou pas encore à jour.', 'error');
      return;
    }
    audio.src = `${API_URL}/api/listen?${new URLSearchParams({ url: track.url, pass })}`;
    update({ track, status: 'loading' });
    void audio.play().catch(followAudio);
    if ('mediaSession' in navigator) {
      const artwork = track.thumbnail ? [{ src: track.thumbnail }] : [];
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.author, artwork });
    }
  },
  seek(position: number): void {
    audio.currentTime = position;
  },
  setVolume(volume: number): void {
    update({ volume });
    applyVolume();
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
    } catch {
      /* stockage indisponible */
    }
  },
  stop(): void {
    if (!state.track) return;
    update({ track: null, status: 'paused' });
    audio.pause();
    audio.removeAttribute('src');
    audio.load(); // coupe le téléchargement
  },
};

/** Les directs et les autres sites ne passent que par le bot. */
export function canListen({ url, duration }: TrackInfo): boolean {
  return duration > 0 && trackKey(url).startsWith('yt:');
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useListening(): Listening {
  return useSyncExternalStore(subscribe, () => state);
}

/** Où en est l'écoute de ce titre. null : ce n'est pas lui qu'on écoute. */
export function useListenStatus(url: string): Status | null {
  return useSyncExternalStore(subscribe, () => (state.track && trackKey(state.track.url) === trackKey(url) ? state.status : null));
}

function subscribeTime(listener: () => void): () => void {
  audio.addEventListener('timeupdate', listener);
  return () => audio.removeEventListener('timeupdate', listener);
}

/** Position dans le titre, en secondes entières : inutile de tout redessiner plus souvent. */
export function useListenPosition(): number {
  return useSyncExternalStore(subscribeTime, () => Math.floor(audio.currentTime));
}
