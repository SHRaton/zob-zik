import { execFile, spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import { config } from './config.js';
import { HttpError, type TrackInfo } from './types.js';

const baseArgs = ['--ignore-config', '--no-warnings', ...(config.ytdlpCookies ? ['--cookies', config.ytdlpCookies] : [])];

function runYtDlp(args: string[], timeoutMs = 60_000): Promise<any> {
  return new Promise((resolve, reject) => {
    execFile(
      config.ytdlpPath,
      [...baseArgs, ...args],
      { maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs },
      (err, stdout, stderr) => {
        if (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (code === 'ENOENT') return reject(new HttpError(500, 'yt-dlp est introuvable sur le serveur.'));
          const line = stderr.split('\n').find((l) => l.startsWith('ERROR')) ?? err.message;
          return reject(new HttpError(422, line.replace(/^ERROR:\s*/, '')));
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(new HttpError(500, 'Réponse invalide de yt-dlp.'));
        }
      },
    );
  });
}

// Petit cache mémoire pour éviter de relancer yt-dlp en boucle.
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return value;
}

function pickThumbnail(e: any): string | null {
  if (typeof e.thumbnail === 'string') return e.thumbnail;
  if (Array.isArray(e.thumbnails) && e.thumbnails.length > 0) {
    const sorted = [...e.thumbnails].filter((t) => t?.url).sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    const medium = sorted.find((t) => (t.width ?? 0) <= 480) ?? sorted[0];
    if (medium) return medium.url;
  }
  if (e.id && (e.ie_key === 'Youtube' || e.extractor_key === 'Youtube')) {
    return `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`;
  }
  return null;
}

function toTrack(e: any): TrackInfo {
  let url: string = e.webpage_url ?? e.original_url ?? e.url;
  if ((!url || !/^https?:/.test(url)) && e.id && (e.ie_key === 'Youtube' || e.extractor_key === 'Youtube')) {
    url = `https://www.youtube.com/watch?v=${e.id}`;
  }
  return {
    url,
    title: e.title ?? 'Sans titre',
    author: e.uploader ?? e.channel ?? e.artist ?? e.uploader_id ?? '',
    duration: Math.round(Number(e.duration) || 0),
    thumbnail: pickThumbnail(e),
  };
}

function isUsableEntry(e: any): boolean {
  if (!e) return false;
  const title = String(e.title ?? '');
  return title !== '[Private video]' && title !== '[Deleted video]' && Boolean(e.url || e.webpage_url || e.id);
}

export function assertHttpUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, 'Lien invalide.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new HttpError(400, 'Seuls les liens http(s) sont acceptés.');
  return url;
}

export interface ResolveResult {
  kind: 'track' | 'playlist';
  title: string | null;
  tracks: TrackInfo[];
}

export function resolveUrl(raw: string): Promise<ResolveResult> {
  const url = assertHttpUrl(raw.trim());
  // Un lien "watch?v=...&list=..." désigne la vidéo ; seul /playlist?list=... importe la playlist.
  const singleVideo = url.searchParams.has('v') || url.hostname === 'youtu.be';
  const args = ['-J', '--flat-playlist', ...(singleVideo ? ['--no-playlist'] : []), '--', url.href];
  return cached(`resolve:${url.href}`, 60 * 60_000, async () => {
    const data = await runYtDlp(args, 120_000);
    if (data._type === 'playlist') {
      const tracks = (data.entries ?? []).filter(isUsableEntry).map(toTrack);
      if (tracks.length === 0) throw new HttpError(422, 'Cette playlist est vide ou privée.');
      return { kind: 'playlist', title: data.title ?? null, tracks } satisfies ResolveResult;
    }
    return { kind: 'track', title: data.title ?? null, tracks: [toTrack(data)] } satisfies ResolveResult;
  });
}

export function search(query: string, limit = 15): Promise<TrackInfo[]> {
  const q = query.trim().slice(0, 200);
  return cached(`search:${limit}:${q.toLowerCase()}`, 10 * 60_000, async () => {
    const data = await runYtDlp(['-J', '--flat-playlist', '--', `ytsearch${limit}:${q}`]);
    return (data.entries ?? []).filter(isUsableEntry).map(toTrack);
  });
}

export interface AudioProcess {
  stream: Readable;
  kill: () => void;
  /** Dernières lignes d'erreur de yt-dlp / ffmpeg (diagnostic). */
  errors: () => string;
}

/**
 * Lance yt-dlp (téléchargement audio) → ffmpeg (décodage PCM 48 kHz stéréo).
 * `seek` en secondes : ffmpeg saute le début du flux.
 */
export function createAudioProcess(url: string, seek = 0): AudioProcess {
  let stderr = '';
  const keep = (chunk: Buffer) => {
    stderr = (stderr + chunk.toString()).slice(-2000);
  };

  const ytdlp = spawn(
    config.ytdlpPath,
    [...baseArgs, '-f', 'bestaudio[acodec=opus]/bestaudio/best', '--no-playlist', '-q', '-o', '-', '--', url],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const ffmpeg = spawn(
    config.ffmpegPath,
    [
      '-hide_banner',
      '-loglevel', 'error',
      ...(seek > 0 ? ['-ss', String(seek)] : []),
      '-i', 'pipe:0',
      '-vn',
      '-f', 's16le',
      '-ar', '48000',
      '-ac', '2',
      'pipe:1',
    ],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  );

  ytdlp.stderr.on('data', keep);
  ffmpeg.stderr.on('data', keep);
  ytdlp.on('error', (e) => keep(Buffer.from(`yt-dlp: ${e.message}\n`)));
  ffmpeg.on('error', (e) => keep(Buffer.from(`ffmpeg: ${e.message}\n`)));
  ytdlp.stdout.on('error', () => {});
  ffmpeg.stdin.on('error', () => {}); // EPIPE quand on coupe la lecture
  ytdlp.stdout.pipe(ffmpeg.stdin);
  ffmpeg.on('close', () => ytdlp.kill('SIGKILL'));

  return {
    stream: ffmpeg.stdout,
    kill: () => {
      ytdlp.kill('SIGKILL');
      ffmpeg.kill('SIGKILL');
    },
    errors: () => stderr.trim(),
  };
}
