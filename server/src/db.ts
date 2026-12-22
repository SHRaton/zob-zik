import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { avatarUrl, type TrackInfo, type UserRef } from './types.js';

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
`);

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
  const covers = db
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

export function updatePlaylist(id: number, fields: { name?: string; description?: string }, userId: string): void {
  if (fields.name !== undefined) db.prepare('UPDATE playlists SET name = ? WHERE id = ?').run(fields.name, id);
  if (fields.description !== undefined)
    db.prepare('UPDATE playlists SET description = ? WHERE id = ?').run(fields.description, id);
  touch(id, userId);
}

export function deletePlaylist(id: number): void {
  db.prepare('DELETE FROM playlists WHERE id = ?').run(id);
}

export function addTracks(playlistId: number, tracks: TrackInfo[], userId: string): void {
  transaction(() => {
    const { maxPos } = db
      .prepare('SELECT COALESCE(MAX(position), -1) AS maxPos FROM playlist_tracks WHERE playlist_id = ?')
      .get(playlistId) as { maxPos: number };
    const insert = db.prepare(
      `INSERT INTO playlist_tracks (playlist_id, position, url, title, author, duration, thumbnail, added_by, added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const now = Date.now();
    tracks.forEach((t, i) => {
      insert.run(playlistId, maxPos + 1 + i, t.url, t.title, t.author, t.duration, t.thumbnail, userId, now);
    });
    touch(playlistId, userId);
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
