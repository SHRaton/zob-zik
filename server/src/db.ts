import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { avatarUrl, trackKey, type TrackInfo, type UserRef } from './types.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    username    TEXT NOT NULL,
    global_name TEXT,
    avatar      TEXT,
    updated_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS playlists (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id    TEXT NOT NULL,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_by  TEXT NOT NULL REFERENCES users(id),
    created_at  INTEGER NOT NULL,
    updated_by  TEXT REFERENCES users(id),
    updated_at  INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_playlists_guild ON playlists(guild_id);

  CREATE TABLE IF NOT EXISTS playlist_tracks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    url         TEXT NOT NULL,
    title       TEXT NOT NULL,
    author      TEXT NOT NULL DEFAULT '',
    duration    INTEGER NOT NULL DEFAULT 0,
    thumbnail   TEXT,
    added_by    TEXT NOT NULL REFERENCES users(id),
    added_at    INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tracks_playlist ON playlist_tracks(playlist_id, position);

  CREATE TABLE IF NOT EXISTS favorites (
    user_id     TEXT NOT NULL REFERENCES users(id),
    track_key   TEXT NOT NULL,
    url         TEXT NOT NULL,
    title       TEXT NOT NULL,
    author      TEXT NOT NULL DEFAULT '',
    duration    INTEGER NOT NULL DEFAULT 0,
    thumbnail   TEXT,
    added_at    INTEGER NOT NULL,
    PRIMARY KEY (user_id, track_key)
  );
`);

// Migrations légères : colonnes ajoutées après la première version.
function addColumnIfMissing(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumnIfMissing('playlists', 'cover', 'TEXT');
addColumnIfMissing('playlists', 'color', 'TEXT');

type Row = Record<string, any>;

function transaction<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function userFromRow(row: Row, prefix: string): UserRef {
  const id = row[`${prefix}_id`] as string;
  return {
    id,
    name: (row[`${prefix}_global`] ?? row[`${prefix}_username`] ?? 'Inconnu') as string,
    avatarUrl: avatarUrl(id, row[`${prefix}_avatar`]),
  };
}

// ---------- Users ----------

export interface DiscordUserData {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
}

export function upsertUser(u: DiscordUserData): void {
  db.prepare(
    `INSERT INTO users (id, username, global_name, avatar, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET username = excluded.username, global_name = excluded.global_name,
       avatar = excluded.avatar, updated_at = excluded.updated_at`,
  ).run(u.id, u.username, u.global_name, u.avatar, Date.now());
}

/** Garantit que l'utilisateur existe (ex. base réinitialisée alors que la session est encore valide). */
export function ensureUser(id: string, name: string, avatar: string | null): void {
  db.prepare('INSERT OR IGNORE INTO users (id, username, global_name, avatar, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    name,
    name,
    avatar,
    Date.now(),
  );
}

// ---------- Playlists ----------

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
  /** Pochette personnalisée (data URL) ou null. */
  cover: string | null;
  /** Couleur d'accent (#rrggbb) ou null. */
  color: string | null;
  /** Images à afficher : la pochette perso, sinon les miniatures des 4 premiers titres. */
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

const playlistSelect = `
  SELECT p.*,
    c.id AS creator_id, c.username AS creator_username, c.global_name AS creator_global, c.avatar AS creator_avatar,
    e.id AS editor_id, e.username AS editor_username, e.global_name AS editor_global, e.avatar AS editor_avatar,
    (SELECT COUNT(*) FROM playlist_tracks t WHERE t.playlist_id = p.id) AS track_count,
    (SELECT COALESCE(SUM(t.duration), 0) FROM playlist_tracks t WHERE t.playlist_id = p.id) AS total_duration
  FROM playlists p
  JOIN users c ON c.id = p.created_by
  LEFT JOIN users e ON e.id = p.updated_by
`;

function summaryFromRow(row: Row): PlaylistSummary {
  const covers = row.cover
    ? [row.cover as string]
    : db
    .prepare(
      `SELECT thumbnail FROM playlist_tracks WHERE playlist_id = ? AND thumbnail IS NOT NULL
       ORDER BY position LIMIT 4`,
    )
    .all(row.id)
    .map((r) => (r as Row).thumbnail as string);
  return {
    id: row.id,
    guildId: row.guild_id,
    name: row.name,
    description: row.description,
    createdBy: userFromRow(row, 'creator'),
    createdAt: row.created_at,
    updatedBy: row.editor_id ? userFromRow(row, 'editor') : null,
    updatedAt: row.updated_at,
    trackCount: row.track_count,
    totalDuration: row.total_duration,
    cover: row.cover ?? null,
    color: row.color ?? null,
    covers,
  };
}

export function listPlaylists(guildId: string): PlaylistSummary[] {
  return db
    .prepare(`${playlistSelect} WHERE p.guild_id = ? ORDER BY p.updated_at DESC`)
    .all(guildId)
    .map((r) => summaryFromRow(r as Row));
}

export function getPlaylistSummary(guildId: string, id: number): PlaylistSummary | null {
  const row = db.prepare(`${playlistSelect} WHERE p.guild_id = ? AND p.id = ?`).get(guildId, id) as Row | undefined;
  return row ? summaryFromRow(row) : null;
}

export function getPlaylistTracks(playlistId: number): PlaylistTrack[] {
  return db
    .prepare(
      `SELECT t.*, u.id AS adder_id, u.username AS adder_username, u.global_name AS adder_global, u.avatar AS adder_avatar
       FROM playlist_tracks t JOIN users u ON u.id = t.added_by
       WHERE t.playlist_id = ? ORDER BY t.position, t.id`,
    )
    .all(playlistId)
    .map((r) => {
      const row = r as Row;
      return {
        id: row.id,
        position: row.position,
        url: row.url,
        title: row.title,
        author: row.author,
        duration: row.duration,
        thumbnail: row.thumbnail,
        addedBy: userFromRow(row, 'adder'),
        addedAt: row.added_at,
      };
    });
}

export function getPlaylist(guildId: string, id: number): PlaylistDetail | null {
  const summary = getPlaylistSummary(guildId, id);
  return summary ? { ...summary, tracks: getPlaylistTracks(id) } : null;
}

export function createPlaylist(guildId: string, name: string, description: string, userId: string): number {
  const now = Date.now();
  const result = db
    .prepare(
      `INSERT INTO playlists (guild_id, name, description, created_by, created_at, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(guildId, name, description, userId, now, userId, now);
  return Number(result.lastInsertRowid);
}

function touch(playlistId: number, userId: string): void {
  db.prepare('UPDATE playlists SET updated_by = ?, updated_at = ? WHERE id = ?').run(userId, Date.now(), playlistId);
}

export interface PlaylistFields {
  name?: string;
  description?: string;
  cover?: string | null;
  color?: string | null;
}

export function updatePlaylist(id: number, fields: PlaylistFields, userId: string): void {
  for (const key of ['name', 'description', 'cover', 'color'] as const) {
    if (fields[key] !== undefined) db.prepare(`UPDATE playlists SET ${key} = ? WHERE id = ?`).run(fields[key], id);
  }
  touch(id, userId);
}

export function deletePlaylist(id: number): void {
  db.prepare('DELETE FROM playlists WHERE id = ?').run(id);
}

export interface AddResult {
  added: number;
  skipped: number;
}

interface NewTrack {
  track: TrackInfo;
  addedBy: string;
  addedAt: number;
}

/** Insère des titres en ignorant ceux déjà présents dans la playlist (même vidéo). */
function insertTracks(playlistId: number, items: NewTrack[]): AddResult {
  const existing = new Set(
    db
      .prepare('SELECT url FROM playlist_tracks WHERE playlist_id = ?')
      .all(playlistId)
      .map((r) => trackKey((r as Row).url)),
  );
  const { maxPos } = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS maxPos FROM playlist_tracks WHERE playlist_id = ?')
    .get(playlistId) as { maxPos: number };
  const insert = db.prepare(
    `INSERT INTO playlist_tracks (playlist_id, position, url, title, author, duration, thumbnail, added_by, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let added = 0;
  for (const { track: t, addedBy, addedAt } of items) {
    const key = trackKey(t.url);
    if (existing.has(key)) continue;
    existing.add(key);
    insert.run(playlistId, maxPos + 1 + added, t.url, t.title, t.author, t.duration, t.thumbnail, addedBy, addedAt);
    added++;
  }
  return { added, skipped: items.length - added };
}

export function addTracks(playlistId: number, tracks: TrackInfo[], userId: string): AddResult {
  return transaction(() => {
    const now = Date.now();
    const result = insertTracks(
      playlistId,
      tracks.map((track) => ({ track, addedBy: userId, addedAt: now })),
    );
    if (result.added > 0) touch(playlistId, userId);
    return result;
  });
}

function tracksAsNew(playlistId: number): NewTrack[] {
  return getPlaylistTracks(playlistId).map((t) => ({
    track: { url: t.url, title: t.title, author: t.author, duration: t.duration, thumbnail: t.thumbnail },
    addedBy: t.addedBy.id,
    addedAt: t.addedAt,
  }));
}

/** Copie une playlist (titres, pochette, couleur) ; la copie appartient à `userId`. */
export function duplicatePlaylist(guildId: string, sourceId: number, userId: string): number {
  return transaction(() => {
    const src = db.prepare('SELECT * FROM playlists WHERE id = ? AND guild_id = ?').get(sourceId, guildId) as Row;
    const now = Date.now();
    const result = db
      .prepare(
        `INSERT INTO playlists (guild_id, name, description, cover, color, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(guildId, `${src.name} (copie)`.slice(0, 100), src.description, src.cover, src.color, userId, now, userId, now);
    const id = Number(result.lastInsertRowid);
    insertTracks(id, tracksAsNew(sourceId));
    return id;
  });
}

/** Ajoute les titres de `sourceId` à la fin de `targetId` (sans doublons). */
export function mergePlaylists(sourceId: number, targetId: number, userId: string): AddResult {
  return transaction(() => {
    const result = insertTracks(targetId, tracksAsNew(sourceId));
    touch(targetId, userId);
    return result;
  });
}

export function removeTrack(playlistId: number, trackId: number, userId: string): boolean {
  const result = db.prepare('DELETE FROM playlist_tracks WHERE id = ? AND playlist_id = ?').run(trackId, playlistId);
  if (result.changes > 0) touch(playlistId, userId);
  return result.changes > 0;
}

export function reorderTracks(playlistId: number, trackIds: number[], userId: string): void {
  transaction(() => {
    const update = db.prepare('UPDATE playlist_tracks SET position = ? WHERE id = ? AND playlist_id = ?');
    trackIds.forEach((id, index) => update.run(index, id, playlistId));
    touch(playlistId, userId);
  });
}

// ---------- Favoris ----------

export interface Favorite extends TrackInfo {
  key: string;
  addedAt: number;
}

export function listFavorites(userId: string): Favorite[] {
  return db
    .prepare('SELECT * FROM favorites WHERE user_id = ? ORDER BY added_at DESC')
    .all(userId)
    .map((r) => {
      const row = r as Row;
      return {
        key: row.track_key,
        url: row.url,
        title: row.title,
        author: row.author,
        duration: row.duration,
        thumbnail: row.thumbnail,
        addedAt: row.added_at,
      };
    });
}

export function addFavorites(userId: string, tracks: TrackInfo[]): void {
  const now = Date.now();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO favorites (user_id, track_key, url, title, author, duration, thumbnail, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  transaction(() => {
    // « now - i » : ajoutés d'un coup, les titres gardent leur ordre.
    tracks.forEach((t, i) => insert.run(userId, trackKey(t.url), t.url, t.title, t.author, t.duration, t.thumbnail, now - i));
  });
}

export function removeFavorite(userId: string, key: string): void {
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND track_key = ?').run(userId, key);
}
