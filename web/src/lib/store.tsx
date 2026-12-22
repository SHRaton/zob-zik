import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, api, getToken } from './api';
import { errorMessage, useToast } from './toast';
import { trackKey } from './format';
import type { AddMode, Favorite, Guild, PlayerState, Presence, TrackInfo } from './types';

const GUILD_KEY = 'zz_guild';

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
  playPlaylist: (playlistId: number, opts: { shuffle?: boolean; mode?: 'replace' | 'queue' }) => Promise<void>;
  /** Mise à jour locale optimiste (ex. drag & drop). */
  patchPlayer: (fn: (p: PlayerState) => PlayerState) => void;
  presence: Presence;
  favorites: Favorite[] | null;
  isFavorite: (url: string) => boolean;
  toggleFavorite: (track: TrackInfo) => Promise<void>;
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
  const [favorites, setFavorites] = useState<Favorite[] | null>(null);

  // Favoris (personnels)
  useEffect(() => {
    api<Favorite[]>('/favorites')
      .then(setFavorites)
      .catch(() => setFavorites([]));
  }, []);

  const favoriteKeys = useMemo(() => new Set(favorites?.map((f) => f.key)), [favorites]);
  const isFavorite = useCallback((url: string) => favoriteKeys.has(trackKey(url)), [favoriteKeys]);

  const toggleFavorite = useCallback(
    async (track: TrackInfo) => {
      const key = trackKey(track.url);
      const wasFavorite = favoriteKeys.has(key);
      // Optimiste
      setFavorites((list) =>
        wasFavorite
          ? (list ?? []).filter((f) => f.key !== key)
          : [{ ...track, key, addedAt: Date.now() }, ...(list ?? [])],
      );
      try {
        const {url, title, author, duration, thumbnail} = track;
        setFavorites(
          wasFavorite
            ? await api<Favorite[]>(`/favorites/${encodeURIComponent(key)}`, { method: 'DELETE' })
            : await api<Favorite[]>('/favorites', { body: { track: { url, title, author, duration, thumbnail } } }),
        );
      } catch (e) {
        toast(errorMessage(e), 'error');
        api<Favorite[]>('/favorites').then(setFavorites).catch(() => {});
      }
    },
    [favoriteKeys, toast],
  );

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

  const action = useCallback(
    async (name: string, body: unknown = {}) => {
      if (!guild) return;
      try {
        const state = await api<PlayerState>(`/guilds/${guild.id}/player/${name}`, { body });
        setPlayer({ ...state, receivedAt: Date.now() });
      } catch (e) {
        toast(errorMessage(e), 'error');
        throw e;
      }
    },
    [guild, toast],
  );

  const addTracks = useCallback(
    async (tracks: TrackInfo[], mode: AddMode) => {
      await action('add', { tracks, mode });
      const label = tracks.length > 1 ? `${tracks.length} titres` : `« ${tracks[0]?.title} »`;
      if (mode === 'queue') toast(`${label} ajouté${tracks.length > 1 ? 's' : ''} à la file`, 'success');
      if (mode === 'next') toast(`${label} sera joué ensuite`, 'success');
    },
    [action, toast],
  );

  const playPlaylist = useCallback(
    async (playlistId: number, opts: { shuffle?: boolean; mode?: 'replace' | 'queue' }) => {
      await action('playlist', { playlistId, shuffle: opts.shuffle ?? false, mode: opts.mode ?? 'replace' });
      if (opts.mode === 'queue') toast('Playlist ajoutée à la file', 'success');
    },
    [action, toast],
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
    patchPlayer,
    presence,
    favorites,
    isFavorite,
    toggleFavorite,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore hors StoreProvider');
  return ctx;
}

/** Position de lecture interpolée localement entre deux messages du serveur. */
export function usePlaybackPosition(player: PlayerState | null): number {
  const [, setTick] = useState(0);
  const playing = player?.status === 'playing';
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [playing]);
  if (!player?.current) return 0;
  const base = player.position;
  if (!playing) return base;
  const elapsed = (Date.now() - (player.receivedAt ?? Date.now())) / 1000;
  const duration = player.current.track.duration;
  const pos = base + elapsed;
  return duration > 0 ? Math.min(pos, duration) : pos;
}
