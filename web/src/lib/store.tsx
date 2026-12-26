import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, ApiError, api, getToken } from './api';
import { useEffects } from './effects';
import { flyToPlayer } from './fly';
import { addResultMessage, shuffled, trackKey } from './format';
import { listening } from './listen';
import { receiveLevels, type SoundLevels } from './sound';
import { errorMessage, useToast } from './toast';
import type { Activity, AddMode, Favorite, Guild, PlayerState, Presence, TrackInfo } from './types';

const GUILD_KEY = 'zz_guild';

interface PlayOptions {
  shuffle?: boolean;
  /** Remplacer la file, ou s'ajouter à la fin. */
  mode?: 'replace' | 'queue';
}

interface StoreValue {
  guilds: Guild[] | null;
  guild: Guild | null;
  selectGuild: (id: string) => void;
  player: PlayerState | null;
  socketConnected: boolean;
  /** Incrémenté à chaque modification de playlist (pour rafraîchir les vues). */
  playlistsVersion: number;
  action: (name: string, body?: unknown) => Promise<void>;
  addTracks: (tracks: TrackInfo[], mode: AddMode) => Promise<void>;
  playPlaylist: (playlistId: number, options?: PlayOptions) => Promise<void>;
  /** Favoris de la personne connectée, le plus récent d'abord. Personne d'autre ne les voit. */
  favorites: Favorite[] | null;
  isFavorite: (url: string) => boolean;
  toggleFavorite: (track: TrackInfo) => Promise<void>;
  addFavorites: (tracks: TrackInfo[]) => Promise<void>;
  playFavorites: (options?: PlayOptions) => Promise<void>;
  /** Mise à jour locale optimiste (ex. drag & drop). */
  patchPlayer: (fn: (p: PlayerState) => PlayerState) => void;
  presence: Presence;
  /** Dernières actions de chacun, la plus récente d'abord. */
  activity: Activity[];
}

const StoreContext = createContext<StoreValue | null>(null);

function readSavedGuild(): string | null {
  try {
    return localStorage.getItem(GUILD_KEY);
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [guilds, setGuilds] = useState<Guild[] | null>(null);
  const [guildId, setGuildId] = useState<string | null>(readSavedGuild);
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [playlistsVersion, setPlaylistsVersion] = useState(0);
  const [presence, setPresence] = useState<Presence>({ listeners: [], viewers: [] });
  const [activity, setActivity] = useState<Activity[]>([]);
  const [favorites, setFavorites] = useState<Favorite[] | null>(null);

  // Liste des serveurs
  useEffect(() => {
    api<Guild[]>('/guilds')
      .then(setGuilds)
      .catch((e) => {
        toast(errorMessage(e), 'error');
        setGuilds([]);
      });
  }, [toast]);

  const guild = useMemo(() => {
    if (!guilds?.length) return null;
    return guilds.find((g) => g.id === guildId) ?? guilds[0]!;
  }, [guilds, guildId]);

  const selectGuild = useCallback((id: string) => {
    setGuildId(id);
    setPlayer(null);
    setPresence({ listeners: [], viewers: [] });
    setActivity([]);
    try {
      localStorage.setItem(GUILD_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  // Socket temps réel
  useEffect(() => {
    const s = io(API_URL, { auth: { token: getToken() }, transports: ['websocket', 'polling'] });
    s.on('connect', () => setSocketConnected(true));
    s.on('disconnect', () => setSocketConnected(false));
    s.on('player:state', (state: PlayerState) => setPlayer({ ...state, receivedAt: Date.now() }));
    s.on('player:notice', ({ message }: { message: string }) => toast(message, 'info'));
    s.on('playlists:changed', () => setPlaylistsVersion((v) => v + 1));
    s.on('presence', (p: Presence) => setPresence(p));
    s.on('activity', (list: Activity[]) => setActivity(list));
    s.on('sound', (levels: SoundLevels) => receiveLevels(levels)); // hors de React : 25 mesures par seconde
    s.on('listen:pass', (pass: string) => listening.allow(pass));
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [toast]);

  // Abonnement au serveur sélectionné
  useEffect(() => {
    if (!socket || !guild) return;
    const subscribe = () => socket.emit('subscribe', guild.id);
    if (socket.connected) subscribe();
    socket.on('connect', subscribe);
    return () => {
      socket.off('connect', subscribe);
    };
  }, [socket, guild]);

  const send = useCallback(
    async (name: string, body: unknown) => {
      if (!guild) return;
      const state = await api<PlayerState>(`/guilds/${guild.id}/player/${name}`, { body });
      setPlayer({ ...state, receivedAt: Date.now() });
      // On vient de lancer un titre pour tout le salon : sans ça, on entendrait les deux.
      const { mode } = body as { mode?: string };
      if (name === 'jump' || mode === 'now' || mode === 'replace') listening.stop();
    },
    [guild],
  );

  const action = useCallback(
    async (name: string, body: unknown = {}) => {
      try {
        await send(name, body);
      } catch (e) {
        toast(errorMessage(e), 'error');
        throw e;
      }
    },
    [send, toast],
  );

  const addTracks = useCallback(
    async (tracks: TrackInfo[], mode: AddMode) => {
      await action('add', { tracks, mode });
      const image = tracks[0]?.thumbnail;
      if (tracks.length === 1) flyToPlayer(tracks[0]!);
      const label = tracks.length > 1 ? `${tracks.length} titres` : `« ${tracks[0]?.title} »`;
      if (mode === 'queue') toast(`${label} ajouté${tracks.length > 1 ? 's' : ''} à la file`, 'success', image);
      if (mode === 'next') toast(`${label} sera joué ensuite`, 'success', image);
    },
    [action, toast],
  );

  const playPlaylist = useCallback(
    async (playlistId: number, { shuffle = false, mode = 'replace' }: PlayOptions = {}) => {
      await action('playlist', { playlistId, shuffle, mode });
      if (mode === 'queue') toast('Playlist ajoutée à la file', 'success');
    },
    [action, toast],
  );

  const loadFavorites = useCallback(() => {
    api<Favorite[]>('/favorites')
      .then(setFavorites)
      .catch(() => setFavorites((list) => list ?? []));
  }, []);
  useEffect(loadFavorites, [loadFavorites]);

  const favoriteKeys = useMemo(() => new Set(favorites?.map((f) => f.key)), [favorites]);
  const isFavorite = useCallback((url: string) => favoriteKeys.has(trackKey(url)), [favoriteKeys]);

  /** Un changement à la fois, dans l'ordre des clics : la dernière réponse du bot tient ainsi compte de tous. */
  const favoriteQueue = useRef({ last: Promise.resolve<unknown>(null), waiting: 0 });
  /** Affiche le changement tout de suite, puis la liste que renvoie le bot. */
  const saveFavorites = useCallback(
    async (change: (list: Favorite[]) => Favorite[], request: () => Promise<Favorite[]>) => {
      setFavorites((list) => change(list ?? []));
      const queue = favoriteQueue.current;
      queue.waiting++;
      const call = queue.last.then(request);
      queue.last = call.catch(() => {});
      try {
        const saved = await call;
        if (queue.waiting === 1) setFavorites(saved);
      } catch (e) {
        toast(errorMessage(e), 'error');
        loadFavorites();
        throw e;
      } finally {
        queue.waiting--;
      }
    },
    [loadFavorites, toast],
  );

  const toggleFavorite = useCallback(
    async (track: TrackInfo) => {
      const key = trackKey(track.url);
      const without = (list: Favorite[]) => list.filter((f) => f.key !== key);
      if (favoriteKeys.has(key)) {
        await saveFavorites(without, () => api(`/favorites/${encodeURIComponent(key)}`, { method: 'DELETE' }));
      } else {
        const favorite = { ...track, key, addedAt: Date.now() };
        await saveFavorites((list) => [favorite, ...without(list)], () => api('/favorites', { body: { track } }));
      }
    },
    [favoriteKeys, saveFavorites],
  );

  const addFavorites = useCallback(
    async (tracks: TrackInfo[]) => {
      const unique = new Map(tracks.map((t) => [trackKey(t.url), t]));
      const added = [...unique].filter(([key]) => !favoriteKeys.has(key)).map(([, t]) => t);
      if (added.length > 0) {
        const body = added.length === 1 ? { track: added[0] } : { tracks: added };
        await saveFavorites((list) => list, () => api('/favorites', { body }));
      }
      toast(addResultMessage(added.length, tracks.length - added.length, 'Favoris'), added.length > 0 ? 'success' : 'info');
    },
    [favoriteKeys, saveFavorites, toast],
  );

  const playFavorites = useCallback(
    async ({ shuffle = false, mode = 'replace' }: PlayOptions = {}) => {
      try {
        await send('favorites', { shuffle, mode });
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) {
          toast(errorMessage(e), 'error');
          throw e;
        }
        // Le site est publié avant que le bot soit mis à jour : en attendant, on lui envoie les titres.
        const tracks = favorites ?? [];
        await action('add', { tracks: shuffle ? shuffled(tracks) : tracks, mode: mode === 'replace' ? 'now' : 'queue' });
      }
      if (mode === 'queue') toast('Favoris ajoutés à la file', 'success');
    },
    [send, action, favorites, toast],
  );

  const patchPlayer = useCallback((fn: (p: PlayerState) => PlayerState) => {
    setPlayer((p) => (p ? fn(p) : p));
  }, []);

  const value: StoreValue = {
    guilds,
    guild,
    selectGuild,
    player: player && guild && player.guildId === guild.id ? player : null,
    socketConnected,
    playlistsVersion,
    action,
    addTracks,
    playPlaylist,
    favorites,
    isFavorite,
    toggleFavorite,
    addFavorites,
    playFavorites,
    patchPlayer,
    presence,
    activity,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore hors StoreProvider');
  return ctx;
}

/** Position de lecture en ce moment, calculée entre deux messages du serveur. */
export function playbackPosition(player: PlayerState | null): number {
  if (!player?.current) return 0;
  if (player.status !== 'playing') return player.position;
  const position = player.position + (Date.now() - (player.receivedAt ?? Date.now())) / 1000;
  return Math.min(position, player.current.track.duration || Infinity);
}

/** La même, pour un composant : il se redessine avec elle. */
export function usePlaybackPosition(player: PlayerState | null): number {
  const [, setTick] = useState(0);
  const playing = player?.status === 'playing';
  const { on } = useEffects();
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTick((t) => t + 1), on ? 250 : 1000);
    return () => clearInterval(id);
  }, [playing, on]);
  return playbackPosition(player);
}
