import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import * as db from '../db.js';
import { canManageGuild, client, isGuildMember, listUserGuilds } from '../discord/bot.js';
import { ensureVoice } from '../player/voice.js';
import type { GuildPlayer, PlayerSource } from '../player/GuildPlayer.js';
import { players } from '../player/manager.js';
import { broadcastPlaylists, recordActivity, type ActivityKind } from '../realtime.js';
import { HttpError, type TrackInfo } from '../types.js';
import { assertHttpUrl, prepareAudio, resolveUrl, search } from '../youtube.js';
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
  const results = await search(q);
  res.json(results);
  prepareAudio(results.slice(0, 2)); // les plus susceptibles d'être choisis
});

/** Le site prévient qu'un titre va sans doute être lancé (souris dessus) : il démarrera plus vite. */
apiRouter.post('/prepare', (req, res) => {
  const track = trackSchema.pick({ url: true, duration: true }).parse(req.body);
  assertHttpUrl(track.url);
  prepareAudio([track]);
  res.status(204).end();
});

apiRouter.post('/resolve', async (req, res) => {
  const { url } = z.object({ url: z.string().min(1) }).parse(req.body);
  res.json(await resolveUrl(url));
});

// ---------- Favoris (personnels, tous serveurs confondus) ----------

apiRouter.get('/favorites', (_req, res) => {
  res.json(db.listFavorites(currentUser(res).id));
});

apiRouter.post('/favorites', (req, res) => {
  const body = z.union([z.object({ track: trackSchema }), z.object({ tracks: tracksSchema })]).parse(req.body);
  const tracks = 'track' in body ? [body.track] : body.tracks;
  tracks.forEach((t) => assertHttpUrl(t.url));
  db.addFavorites(currentUser(res).id, tracks);
  res.json(db.listFavorites(currentUser(res).id));
});

apiRouter.delete('/favorites/:key', (req, res) => {
  db.removeFavorite(currentUser(res).id, String(req.params.key));
  res.json(db.listFavorites(currentUser(res).id));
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

// ----- Lecteur -----

guildRouter.get('/player', (_req, res) => {
  res.json(playerFor(res).toJSON());
});

guildRouter.post('/player/add', async (req, res) => {
  const body = z.object({ tracks: tracksSchema, mode: z.enum(['now', 'next', 'queue']) }).parse(req.body);
  body.tracks.forEach((t) => assertHttpUrl(t.url));
  const player = playerFor(res);
  const user = currentUser(res);
  if (!player.connected) prepareAudio(body.tracks.slice(0, 1)); // pendant que le bot rejoint le salon
  await ensureVoice(player, user.id, body.mode === 'now');
  player.add(body.tracks, user, body.mode);
  recordActivity(guildId(res), user, body.mode === 'now' ? 'play' : 'add', body.tracks[0]!.title, body.tracks.length);
  res.json(player.toJSON());
});

const collectionSchema = z.object({ shuffle: z.boolean().default(false), mode: z.enum(['replace', 'queue']) });

/** Lance une playlist ou des favoris à la place de la file, ou les ajoute à la fin. */
async function playCollection(
  res: Response,
  tracks: TrackInfo[],
  source: PlayerSource,
  { shuffle, mode }: z.infer<typeof collectionSchema>,
): Promise<void> {
  const player = playerFor(res);
  const user = currentUser(res);
  if (!player.connected && !shuffle) prepareAudio(tracks.slice(0, 1));
  await ensureVoice(player, user.id, mode === 'replace');
  if (mode === 'replace') player.playList(tracks, user, source, { shuffle });
  else player.add(tracks, user, 'queue');
  const verb = mode === 'replace' ? 'play' : 'add';
  recordActivity(guildId(res), user, `${verb}-${source.type}`, source.type === 'playlist' ? source.name : null, tracks.length);
  res.json(player.toJSON());
}

guildRouter.post('/player/playlist', async (req, res) => {
  const body = collectionSchema.extend({ playlistId: z.number().int() }).parse(req.body);
  const playlist = db.getPlaylist(guildId(res), body.playlistId);
  if (!playlist) throw new HttpError(404, 'Playlist introuvable.');
  if (playlist.tracks.length === 0) throw new HttpError(400, 'Cette playlist est vide.');
  await playCollection(res, playlist.tracks, { type: 'playlist', id: playlist.id, name: playlist.name }, body);
});

/** Les favoris de la personne qui demande, et d'elle seule. */
guildRouter.post('/player/favorites', async (req, res) => {
  const body = collectionSchema.parse(req.body);
  const user = currentUser(res);
  const tracks = db.listFavorites(user.id);
  if (tracks.length === 0) throw new HttpError(400, 'Tu n’as pas encore de favoris.');
  await playCollection(res, tracks, { type: 'favorites', id: user.id, name: `Favoris de ${user.name}` }, body);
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

/** Ce que l'activité en direct dira d'une action. À calculer avant de l'exécuter : le titre peut quitter la file. */
function describeAction(name: string, player: GuildPlayer, uid: unknown): [ActivityKind, string?] | null {
  const titleOf = (id: unknown) => player.queue.find((q) => q.uid === id)?.track.title;
  switch (name) {
    case 'pause':
    case 'resume':
    case 'previous':
    case 'clear':
      return player.queue.length > 0 ? [name] : null;
    case 'stop':
      return player.connected ? [name] : null;
    case 'next':
      return player.current ? ['skip', player.current.track.title] : null;
    case 'jump':
      return titleOf(uid) ? ['play', titleOf(uid)] : null;
    case 'remove':
      return titleOf(uid) ? ['remove', titleOf(uid)] : null;
    default:
      return null;
  }
}

guildRouter.post('/player/:action', async (req, res) => {
  const name = String(req.params.action);
  const action = simpleActions[name];
  if (!action) throw new HttpError(404, 'Action inconnue.');
  const player = playerFor(res);
  const user = currentUser(res);
  if (action.needsVoice) await ensureVoice(player, user.id, true);
  const activity = describeAction(name, player, req.body?.uid);
  action.run(player, req.body ?? {});
  if (activity) recordActivity(guildId(res), user, ...activity);
  res.json(player.toJSON());
});

// ----- Playlists -----

const playlistFields = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).default(''),
});

const styleFields = z.object({
  // Image redimensionnée côté navigateur et envoyée en data URL (≤ ~400 Ko).
  cover: z
    .union([
      z
        .string()
        .max(550_000)
        .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Image invalide'),
      z.string().url().max(2000).regex(/^https:\/\//, 'Lien d’image invalide'),
    ])
    .nullable()
    .optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Couleur invalide')
    .nullable()
    .optional(),
});

async function requireOwnerOrAdmin(res: Response, playlist: db.PlaylistSummary, message: string): Promise<void> {
  const user = currentUser(res);
  if (playlist.createdBy.id !== user.id && !(await canManageGuild(guildId(res), user.id))) {
    throw new HttpError(403, message);
  }
}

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
  if (body.tracks?.length) {
    body.tracks.forEach((t) => assertHttpUrl(t.url));
    db.addTracks(id, body.tracks, user.id);
  }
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
  const body = playlistFields.partial().merge(styleFields).parse(req.body);
  db.updatePlaylist(id, body, currentUser(res).id);
  broadcastPlaylists(guildId(res), id);
  res.json(db.getPlaylist(guildId(res), id));
});

guildRouter.delete('/playlists/:playlistId', async (req, res) => {
  const id = playlistIdParam(req);
  const playlist = requirePlaylist(res, id);
  await requireOwnerOrAdmin(res, playlist, 'Seul le créateur de la playlist (ou un admin du serveur) peut la supprimer.');
  db.deletePlaylist(id);
  broadcastPlaylists(guildId(res), id);
  res.status(204).end();
});

guildRouter.post('/playlists/:playlistId/tracks', (req, res) => {
  const id = playlistIdParam(req);
  requirePlaylist(res, id);
  const { tracks } = z.object({ tracks: tracksSchema }).parse(req.body);
  tracks.forEach((t) => assertHttpUrl(t.url));
  const result = db.addTracks(id, tracks, currentUser(res).id);
  if (result.added > 0) broadcastPlaylists(guildId(res), id);
  res.json({ ...result, playlist: db.getPlaylist(guildId(res), id) });
});

guildRouter.post('/playlists/:playlistId/duplicate', (req, res) => {
  const id = playlistIdParam(req);
  requirePlaylist(res, id);
  const newId = db.duplicatePlaylist(guildId(res), id, currentUser(res).id);
  broadcastPlaylists(guildId(res), newId);
  res.status(201).json(db.getPlaylist(guildId(res), newId));
});

guildRouter.post('/playlists/:playlistId/merge', async (req, res) => {
  const sourceId = playlistIdParam(req);
  const source = requirePlaylist(res, sourceId);
  const { targetId, deleteSource } = z
    .object({ targetId: z.number().int(), deleteSource: z.boolean().default(false) })
    .parse(req.body);
  if (targetId === sourceId) throw new HttpError(400, 'Choisis une autre playlist.');
  requirePlaylist(res, targetId);
  if (deleteSource) {
    await requireOwnerOrAdmin(res, source, 'Seul le créateur de la playlist (ou un admin) peut la supprimer après fusion.');
  }
  const result = db.mergePlaylists(sourceId, targetId, currentUser(res).id);
  if (deleteSource) db.deletePlaylist(sourceId);
  broadcastPlaylists(guildId(res), targetId);
  res.json({ ...result, playlist: db.getPlaylist(guildId(res), targetId) });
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
