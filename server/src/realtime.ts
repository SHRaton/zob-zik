import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { verifySession } from './api/auth.js';
import { listenPass } from './api/listen.js';
import { config } from './config.js';
import { client, isGuildMember, voiceListeners } from './discord/bot.js';
import { players } from './player/manager.js';
import type { UserRef } from './types.js';

let io: Server | null = null;
const room = (guildId: string) => `guild:${guildId}`;

export interface PresenceState {
  /** Dans le salon vocal du bot. */
  listeners: UserRef[];
  /** Ont le site ouvert sur ce serveur. */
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

const ACTIVITY_LENGTH = 20;
/** « Sam a ajouté Nightcall » : dernières actions par serveur, la plus récente d'abord. */
const activities = new Map<string, Activity[]>();
let lastActivityId = 0;

export function recordActivity(guildId: string, user: UserRef, kind: ActivityKind, label: string | null = null, count = 1): void {
  const activity: Activity = { id: ++lastActivityId, user, kind, label, count, at: Date.now() };
  const list = [activity, ...(activities.get(guildId) ?? [])].slice(0, ACTIVITY_LENGTH);
  activities.set(guildId, list);
  io?.to(room(guildId)).emit('activity', list);
}

/** Sockets abonnés par serveur → utilisateur. */
const viewers = new Map<string, Map<string, UserRef>>();
const lastPresence = new Map<string, string>();

function presenceOf(guildId: string): PresenceState {
  const unique = new Map<string, UserRef>();
  for (const u of viewers.get(guildId)?.values() ?? []) unique.set(u.id, u);
  return { listeners: voiceListeners(guildId), viewers: [...unique.values()] };
}

/** Envoie la présence d'un serveur à ses abonnés (seulement si elle a changé). */
export function broadcastPresence(guildId: string, force = false): void {
  if (!io) return;
  const presence = presenceOf(guildId);
  const json = JSON.stringify(presence);
  if (!force && lastPresence.get(guildId) === json) return;
  lastPresence.set(guildId, json);
  io.to(room(guildId)).emit('presence', presence);
}

function leaveGuild(socket: Socket): void {
  const guildId = socket.data.guildId as string | undefined;
  if (!guildId) return;
  socket.leave(room(guildId));
  viewers.get(guildId)?.delete(socket.id);
  socket.data.guildId = undefined;
  broadcastPresence(guildId);
}

export function attachRealtime(server: HttpServer): void {
  io = new Server(server, { cors: { origin: config.frontendOrigins } });

  io.use((socket, next) => {
    try {
      socket.data.user = verifySession(String(socket.handshake.auth?.token ?? ''));
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as UserRef;

    socket.on('subscribe', async (guildId: unknown, ack?: (res: { ok: boolean; error?: string }) => void) => {
      if (typeof guildId !== 'string' || !(await isGuildMember(guildId, user.id))) {
        ack?.({ ok: false, error: 'Accès refusé à ce serveur.' });
        return;
      }
      leaveGuild(socket);
      socket.join(room(guildId));
      socket.data.guildId = guildId;
      if (!viewers.has(guildId)) viewers.set(guildId, new Map());
      viewers.get(guildId)!.set(socket.id, user);

      const guild = client.guilds.cache.get(guildId);
      if (guild) socket.emit('player:state', players.get(guild).toJSON());
      broadcastPresence(guildId);
      socket.emit('presence', presenceOf(guildId));
      socket.emit('activity', activities.get(guildId) ?? []);
      socket.emit('listen:pass', listenPass(user.id));
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => leaveGuild(socket));
  });

  players.onUpdate((guildId, state) => {
    io?.to(room(guildId)).emit('player:state', state);
    broadcastPresence(guildId); // le bot a pu rejoindre / quitter un salon
  });
  players.onNotice((guildId, message) => io?.to(room(guildId)).emit('player:notice', { message }));
  // « volatile » : ces mesures ne servent qu'à l'instant présent, une connexion lente peut en sauter.
  players.onSound((guildId, sound) => io?.to(room(guildId)).volatile.emit('sound', sound));
}

export function broadcastPlaylists(guildId: string, playlistId?: number): void {
  io?.to(room(guildId)).emit('playlists:changed', { playlistId });
}
