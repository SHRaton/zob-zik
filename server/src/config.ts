import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(here, '../..');

loadEnv({ path: path.join(rootDir, '.env'), quiet: true });

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variable d'environnement manquante : ${name} (voir .env.example)`);
  return value;
}

const frontendUrls = (process.env.FRONTEND_URLS ?? 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const config = {
  botToken: required('DISCORD_BOT_TOKEN'),
  clientId: required('CLIENT_ID'),
  clientSecret: required('DISCORD_CLIENT_SECRET'),
  sessionSecret: required('SESSION_SECRET'),
  port: Number(process.env.PORT ?? 3001),
  /** URLs complètes des frontends autorisés (servent aussi de redirect_uri OAuth). */
  frontendUrls,
  /** Origines CORS dérivées des URLs ci-dessus. */
  frontendOrigins: [...new Set(frontendUrls.map((u) => new URL(u).origin))],
  dbPath: path.resolve(rootDir, process.env.DB_PATH ?? 'data/zobzik.db'),
  ytdlpPath: process.env.YTDLP_PATH ?? 'yt-dlp',
  ffmpegPath: process.env.FFMPEG_PATH ?? 'ffmpeg',
  ytdlpCookies: process.env.YTDLP_COOKIES || undefined,
  idleLeaveMinutes: Number(process.env.IDLE_LEAVE_MINUTES ?? 5),
  /** URL publique du site, donnée par /site. Par défaut : la première URL non locale de FRONTEND_URLS. */
  siteUrl:
    process.env.SITE_URL ||
    frontendUrls.find((u) => !/localhost|127\.0\.0\.1/.test(u)) ||
    frontendUrls[0] ||
    'http://localhost:5173',
};
