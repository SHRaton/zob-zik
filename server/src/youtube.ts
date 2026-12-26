import { execFile } from 'node:child_process';
import { config } from './config.js';
import { HttpError, trackKey, type TrackInfo } from './types.js';

export const baseArgs = ['--ignore-config', '--no-warnings', ...(config.ytdlpCookies ? ['--cookies', config.ytdlpCookies] : [])];
export const AUDIO_FORMAT = 'bestaudio[acodec=opus]/bestaudio/best';

/**
 * Extraction rapide : ce client YouTube donne l'audio sans calcul JavaScript ni attente de pub,
 * en ~2 s au lieu de 4 à 9 s. Il ne gère pas les cookies. S'il échoue, on passe aux réglages par
 * défaut de yt-dlp.
 */
const fastArgs = config.ytdlpCookies
  ? []
  : ['--extractor-args', 'youtube:player_client=visionos;skip=hls,dash,translated_subs'];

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
    if (isYouTube(url.href)) {
      const info = await videoInfo(url.href, fastArgs).catch(() => videoInfo(url.href));
      // La réponse contient aussi l'adresse audio : on la garde, la lecture démarrera aussitôt.
      void remember(url.href, Promise.resolve(toFiles(info)));
      return { kind: 'track', title: info.title ?? null, tracks: [toTrack(info)] } satisfies ResolveResult;
    }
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

// ---------- Adresse audio des titres YouTube ----------

/** Adresse directe d'un fichier audio. */
export interface AudioSource {
  url: string;
  headers: Record<string, string>;
  expiresAt: number;
}

/** Les fichiers d'un titre qui nous servent. */
interface AudioFiles {
  /** Pour Discord : le meilleur, en Opus si possible. */
  best: AudioSource;
  /** Pour les navigateurs : en AAC, que tous savent lire, iPhone compris. */
  aac: AudioSource | null;
}

type Track = Pick<TrackInfo, 'url' | 'duration'>;

/**
 * Téléchargement par le bot lui-même. Coupe-circuit : si YouTube le refuse 3 titres d'affilée,
 * on laisse faire yt-dlp pendant une heure.
 */
export const directPath = {
  failures: 0,
  offUntil: 0,
  succeeded(): void {
    this.failures = 0;
  },
  failed(): void {
    if (++this.failures < 3) return;
    this.failures = 0;
    this.offUntil = Date.now() + 3_600_000;
  },
};

export function isYouTube(url: string): boolean {
  return trackKey(url).startsWith('yt:');
}

/** Vrai si le bot peut télécharger l'audio lui-même. Sinon (directs, autres sites), yt-dlp s'en charge. */
export function isDirect(track: Track): boolean {
  return track.duration > 0 && isYouTube(track.url) && Date.now() > directPath.offUntil;
}

/** Infos d'une vidéo YouTube, dont l'adresse de son audio. */
function videoInfo(url: string, extraArgs: string[] = []): Promise<any> {
  return runYtDlp(['-J', '-f', AUDIO_FORMAT, '--no-playlist', ...extraArgs, '--', url]);
}

function toSource(format: any): AudioSource | null {
  if (format?.protocol !== 'https' || typeof format.url !== 'string') return null;
  const url = new URL(format.url);
  if (!url.hostname.endsWith('.googlevideo.com')) return null;
  const expire = Number(url.searchParams.get('expire')) * 1000 || Date.now() + 2 * 3_600_000;
  return { url: url.href, headers: format.http_headers ?? {}, expiresAt: expire - 30 * 60_000 };
}

function toFiles(info: any): AudioFiles | null {
  const best = toSource(info);
  if (!best) return null;
  // yt-dlp range les formats du moins bon au meilleur.
  const aac = (info.formats as any[] | undefined)?.filter((f) => f.ext === 'm4a' && f.vcodec === 'none').at(-1);
  return { best, aac: toSource(aac) };
}

const sources = new Map<string, { promise: Promise<AudioFiles | null>; expiresAt: number }>();

function remember(url: string, promise: Promise<AudioFiles | null>): Promise<AudioFiles | null> {
  const key = trackKey(url);
  const entry = { promise, expiresAt: Infinity };
  sources.delete(key);
  sources.set(key, entry);
  if (sources.size > 300) sources.delete(sources.keys().next().value!);
  void promise.then((files) => (entry.expiresAt = files?.best.expiresAt ?? Date.now() + 10 * 60_000));
  return promise;
}

function isKnown(url: string): boolean {
  return (sources.get(trackKey(url))?.expiresAt ?? 0) > Date.now();
}

/**
 * Adresse audio d'un titre, gardée en mémoire quelques heures : le rejouer est immédiat.
 * null si l'extraction rapide ne donne rien. `renew` : la précédente ne marche plus.
 */
export async function getSource(url: string, renew = false, file: keyof AudioFiles = 'best'): Promise<AudioSource | null> {
  const known = !renew && isKnown(url) ? sources.get(trackKey(url)) : undefined;
  const files = await (known?.promise ?? remember(url, videoInfo(url, fastArgs).then(toFiles, () => null)));
  return files?.[file] ?? null;
}

// ---------- Préparation à l'avance ----------

/** Garde-fou : à trop en demander, YouTube nous prendrait pour un robot. */
const PREPARE_PER_HOUR = 120;
const preparedAt: number[] = [];
const waiting: string[] = [];
let preparing = 0;

/** Cherche dès maintenant l'audio de titres qui ont de bonnes chances d'être joués, pour qu'ils démarrent aussitôt. */
export function prepareAudio(tracks: Track[]): void {
  waiting.unshift(...tracks.filter(isDirect).map((t) => t.url)); // les plus récents d'abord
  waiting.length = Math.min(waiting.length, 5);
  prepareNext();
}

function prepareNext(): void {
  while (preparing < 2 && waiting.length > 0) {
    const url = waiting.shift()!;
    if (isKnown(url)) continue;
    while (preparedAt.length > 0 && preparedAt[0]! < Date.now() - 3_600_000) preparedAt.shift();
    if (preparedAt.length >= PREPARE_PER_HOUR) return;
    preparedAt.push(Date.now());
    preparing++;
    void getSource(url).then(() => {
      preparing--;
      prepareNext();
    });
  }
}
