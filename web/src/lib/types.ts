export interface TrackInfo {
  url: string;
  title: string;
  author: string;
  duration: number;
  thumbnail: string | null;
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
  source: { type: 'playlist'; id: number; name: string } | null;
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

export interface Favorite extends TrackInfo {
  key: string;
  addedAt: number;
}

export interface Presence {
  listeners: UserRef[];
  viewers: UserRef[];
}

export interface AddResult {
  added: number;
  skipped: number;
  playlist: PlaylistDetail;
}
