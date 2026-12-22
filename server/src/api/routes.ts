import { PermissionFlagsBits } from 'discord.js';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import * as db from '../db.js';
import { canManageGuild, client, getUserVoiceChannel, isGuildMember, listUserGuilds } from '../discord/bot.js';
import type { GuildPlayer } from '../player/GuildPlayer.js';
import { players } from '../player/manager.js';
import { broadcastPlaylists } from '../realtime.js';
import { HttpError, type UserRef } from '../types.js';
import { assertHttpUrl, resolveUrl, search } from '../youtube.js';
import { currentUser, requireAuth } from './auth.js';

const trackSchema = z.object({
  url: z.string().url().max(2000),
  title: z.string().max(500),
  author: z.string().max(300).default(''),
  duration: z.number().int().min(0).max(86_400 * 7).default(0),
  thumbnail: z.string().url().max(2000).nullable().default(null),
});
const tracksSchema = z.array(trackSchema).min(1).max(1000);

export const apiRouter = Router();
apiRouter.use(requireAuth);

apiRouter.get('/me', (_req, res) => {
  res.json(currentUser(res));
});

apiRouter.get('/guilds', async (_req, res) => {
  res.json(await listUserGuilds(currentUser(res).id));
});

apiRouter.get('/search', async (req, res) => {
  const q = z.string().min(1).max(200).parse(req.query.q);
  res.json(await search(q));
});

apiRouter.post('/resolve', async (req, res) => {
  const { url } = z.object({ url: z.string().min(1) }).parse(req.body);
  res.json(await resolveUrl(url));
});

// ---------- Routes d'un serveur ----------

const guildRouter = Router({ mergeParams: true });
apiRouter.use('/guilds/:guildId', guildRouter);

guildRouter.use(async (req: Request, res: Response, next: NextFunction) => {
  const guildId = String(req.params.guildId);
  if (!(await isGuildMember(guildId, currentUser(res).id))) {
    throw new HttpError(403, "Tu n'es pas membre de ce serveur, ou le bot n'y est pas.");
  }
  res.locals.guildId = guildId;
  next();
});

function guildId(res: Response): string {
  return res.locals.guildId as string;
}

function playerFor(res: Response): GuildPlayer {
  const guild = client.guilds.cache.get(guildId(res));
  if (!guild) throw new HttpError(404, 'Serveur introuvable.');
  return players.get(guild);
}

/** Connecte le bot au salon vocal de l'utilisateur si besoin. */
async function ensureVoice(player: GuildPlayer, user: UserRef, required: boolean): Promise<void> {
  if (player.connected) return;
  const channel = getUserVoiceChannel(player.guild.id, user.id);
  if (!channel) {
    if (!required) return;
    throw new HttpError(409, "Rejoins d'abord un salon vocal sur Discord pour que le bot puisse te suivre.");
  }
  const perms = channel.permissionsFor(channel.guild.members.me!);
  if (!channel.joinable || !perms?.has(PermissionFlagsBits.Speak)) {
    throw new HttpError(403, `Le bot n'a pas la permission de parler dans « ${channel.name} ».`);
  }
  await player.connect(channel);
}

// ----- Lecteur -----

guildRouter.get('/player', (_req, res) => {
  res.json(playerFor(res).toJSON());
});

guildRouter.post('/player/add', async (req, res) => {
  const body = z.object({ tracks: tracksSchema, mode: z.enum(['now', 'next', 'queue']) }).parse(req.body);
  body.tracks.forEach((t) => assertHttpUrl(t.url));
  const player = playerFor(res);
  const user = currentUser(res);
  await ensureVoice(player, user, body.mode === 'now');
  player.add(body.tracks, user, body.mode);
  res.json(player.toJSON());
});

guildRouter.post('/player/playlist', async (req, res) => {
  const body = z
    .object({ playlistId: z.number().int(), shuffle: z.boolean().default(false), mode: z.enum(['replace', 'queue']) })
    .parse(req.body);
  const playlist = db.getPlaylist(guildId(res), body.playlistId);
  if (!playlist) throw new HttpError(404, 'Playlist introuvable.');
  if (playlist.tracks.length === 0) throw new HttpError(400, 'Cette playlist est vide.');
  const player = playerFor(res);
  const user = currentUser(res);
  await ensureVoice(player, user, body.mode === 'replace');
  if (body.mode === 'replace') {
    player.playList(playlist.tracks, user, { type: 'playlist', id: playlist.id, name: playlist.name }, { shuffle: body.shuffle });
  } else {
    player.add(playlist.tracks, user, 'queue');
  }
  res.json(player.toJSON());
});

const simpleActions: Record<string, { needsVoice: boolean; run: (p: GuildPlayer, body: any) => void }> = {
  pause: { needsVoice: false, run: (p) => p.pause() },
  resume: { needsVoice: true, run: (p) => p.resume() },
  next: { needsVoice: true, run: (p) => p.next() },
  previous: { needsVoice: true, run: (p) => p.previous() },
  stop: { needsVoice: false, run: (p) => p.disconnect() },
  clear: { needsVoice: false, run: (p) => p.clear() },
  seek: { needsVoice: true, run: (p, b) => p.seek(z.object({ position: z.number().min(0) }).parse(b).position) },
  volume: { needsVoice: false, run: (p, b) => p.setVolume(z.object({ volume: z.number().min(0).max(1) }).parse(b).volume) },
  loop: { needsVoice: false, run: (p, b) => p.setLoop(z.object({ mode: z.enum(['off', 'track', 'queue']) }).parse(b).mode) },
  shuffle: { needsVoice: false, run: (p, b) => p.setShuffle(z.object({ enabled: z.boolean() }).parse(b).enabled) },
  jump: { needsVoice: true, run: (p, b) => p.jump(z.object({ uid: z.string() }).parse(b).uid) },
  remove: { needsVoice: false, run: (p, b) => p.remove(z.object({ uid: z.string() }).parse(b).uid) },
  move: {
    needsVoice: false,
    run: (p, b) => {
      const { uid, toIndex } = z.object({ uid: z.string(), toIndex: z.number().int().min(0) }).parse(b);
      p.move(uid, toIndex);
    },
  },
};

guildRouter.post('/player/:action', async (req, res) => {
  const action = simpleActions[String(req.params.action)];
  if (!action) throw new HttpError(404, 'Action inconnue.');
  const player = playerFor(res);
  if (action.needsVoice) await ensureVoice(player, currentUser(res), true);
  action.run(player, req.body ?? {});
  res.json(player.toJSON());
});

// ----- Playlists -----

const playlistFields = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).default(''),
});

function playlistIdParam(req: Request): number {
  const id = Number(req.params.playlistId);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Identifiant invalide.');
  return id;
}

function requirePlaylist(res: Response, id: number): db.PlaylistSummary {
  const p = db.getPlaylistSummary(guildId(res), id);
  if (!p) throw new HttpError(404, 'Playlist introuvable.');
  return p;
}

guildRouter.get('/playlists', (_req, res) => {
  res.json(db.listPlaylists(guildId(res)));
});

guildRouter.post('/playlists', (req, res) => {
  const body = playlistFields.extend({ tracks: z.array(trackSchema).max(1000).optional() }).parse(req.body);
  const user = currentUser(res);
  const id = db.createPlaylist(guildId(res), body.name, body.description, user.id);
  if (body.tracks?.length) db.addTracks(id, body.tracks, user.id);
  broadcastPlaylists(guildId(res), id);
  res.status(201).json(db.getPlaylist(guildId(res), id));
});

guildRouter.get('/playlists/:playlistId', (req, res) => {
  const p = db.getPlaylist(guildId(res), playlistIdParam(req));
  if (!p) throw new HttpError(404, 'Playlist introuvable.');
  res.json(p);
});

guildRouter.patch('/playlists/:playlistId', (req, res) => {
  const id = playlistIdParam(req);
  requirePlaylist(res, id);
  const body = playlistFields.partial().parse(req.body);
  db.updatePlaylist(id, body, currentUser(res).id);
  broadcastPlaylists(guildId(res), id);
  res.json(db.getPlaylist(guildId(res), id));
});

guildRouter.delete('/playlists/:playlistId', async (req, res) => {
  const id = playlistIdParam(req);
  const playlist = requirePlaylist(res, id);
  const user = currentUser(res);
  if (playlist.createdBy.id !== user.id && !(await canManageGuild(guildId(res), user.id))) {
    throw new HttpError(403, 'Seul le créateur de la playlist (ou un admin du serveur) peut la supprimer.');
  }
  db.deletePlaylist(id);
  broadcastPlaylists(guildId(res), id);
  res.status(204).end();
});

guildRouter.post('/playlists/:playlistId/tracks', (req, res) => {
  const id = playlistIdParam(req);
  requirePlaylist(res, id);
  const { tracks } = z.object({ tracks: tracksSchema }).parse(req.body);
  tracks.forEach((t) => assertHttpUrl(t.url));
  db.addTracks(id, tracks, currentUser(res).id);
  broadcastPlaylists(guildId(res), id);
  res.json(db.getPlaylist(guildId(res), id));
});

guildRouter.delete('/playlists/:playlistId/tracks/:trackId', (req, res) => {
  const id = playlistIdParam(req);
  requirePlaylist(res, id);
  db.removeTrack(id, Number(req.params.trackId), currentUser(res).id);
  broadcastPlaylists(guildId(res), id);
  res.json(db.getPlaylist(guildId(res), id));
});

guildRouter.put('/playlists/:playlistId/order', (req, res) => {
  const id = playlistIdParam(req);
  requirePlaylist(res, id);
  const { trackIds } = z.object({ trackIds: z.array(z.number().int()).max(5000) }).parse(req.body);
  db.reorderTracks(id, trackIds, currentUser(res).id);
  broadcastPlaylists(guildId(res), id);
  res.json(db.getPlaylist(guildId(res), id));
});
