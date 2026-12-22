import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { verifySession } from './api/auth.js';
import { config } from './config.js';
import { client, isGuildMember } from './discord/bot.js';
import { players } from './player/manager.js';
import type { UserRef } from './types.js';

let io: Server | null = null;
const room = (guildId: string) => `guild:${guildId}`;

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
      for (const r of socket.rooms) if (r.startsWith('guild:')) socket.leave(r);
      socket.join(room(guildId));
      const guild = client.guilds.cache.get(guildId);
      if (guild) socket.emit('player:state', players.get(guild).toJSON());
      ack?.({ ok: true });
    });
  });

  players.onUpdate = (guildId, state) => io?.to(room(guildId)).emit('player:state', state);
  players.onNotice = (guildId, message) => io?.to(room(guildId)).emit('player:notice', { message });
}

export function broadcastPlaylists(guildId: string, playlistId?: number): void {
  io?.to(room(guildId)).emit('playlists:changed', { playlistId });
}
