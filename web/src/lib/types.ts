export interface TrackInfo {
  url: string;
  title: string;
  author: string;
  duration: number;
  thumbnail: string | null;
}

/** Titre favori de la personne connectée. */
export interface Favorite extends TrackInfo {
  /** Voir `trackKey`. */
  key: string;
  addedAt: number;
}

export interface UserRef {
  id: string;
  name: string;
  avatarUrl: string;
}

export interface Guild {
  id: string;
  name: string;
  iconUrl: string | null;
}

export type LoopMode = 'off' | 'track' | 'queue';
export type AddMode = 'now' | 'next' | 'queue';

export interface QueueItem {
  uid: string;
  seq: number;
  track: TrackInfo;
  requestedBy: UserRef;
  addedAt: number;
}

export interface PlayerState {
  guildId: string;
  connected: boolean;
  voiceChannel: { id: string; name: string } | null;
  status: 'idle' | 'loading' | 'playing' | 'paused';
  index: number;
  current: QueueItem | null;
  queue: QueueItem[];
  loop: LoopMode;
  shuffle: boolean;
  volume: number;
  position: number;
  positionAt: number;
  /** D'où viennent les titres. Pour des favoris, `id` est la personne à qui ils sont. */
  source: { type: 'playlist'; id: number; name: string } | { type: 'favorites'; id: string; name: string } | null;
  /** Ajouté côté client : instant de réception (horloge locale). */
  receivedAt?: number;
}

export interface PlaylistSummary {
  id: number;
  guildId: string;
  name: string;
  description: string;
  createdBy: UserRef;
  createdAt: number;
  updatedBy: UserRef | null;
  updatedAt: number;
  trackCount: number;
  totalDuration: number;
  cover: string | null;
  color: string | null;
  covers: string[];
}

export interface PlaylistTrack extends TrackInfo {
  id: number;
  position: number;
  addedBy: UserRef;
  addedAt: number;
}

export interface PlaylistDetail extends PlaylistSummary {
  tracks: PlaylistTrack[];
}

export interface ResolveResult {
  kind: 'track' | 'playlist';
  title: string | null;
  tracks: TrackInfo[];
}

export interface Presence {
  listeners: UserRef[];
  viewers: UserRef[];
}

export type ActivityKind =
  | 'add'
  | 'add-playlist'
  | 'add-favorites'
  | 'play'
  | 'play-playlist'
  | 'play-favorites'
  | 'skip'
  | 'previous'
  | 'pause'
  | 'resume'
  | 'remove'
  | 'clear'
  | 'stop';

export interface Activity {
  id: number;
  user: UserRef;
  kind: ActivityKind;
  /** Titre ou playlist concerné. */
  label: string | null;
  /** Nombre de titres ajoutés d'un coup. */
  count: number;
  at: number;
}

export interface AddResult {
  added: number;
  skipped: number;
  playlist: PlaylistDetail;
}
