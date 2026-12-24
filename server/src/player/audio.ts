import { spawn } from 'node:child_process';
import { once } from 'node:events';
import type { IncomingMessage } from 'node:http';
import https from 'node:https';
import { PassThrough, pipeline, type Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { config } from '../config.js';
import type { TrackInfo } from '../types.js';
import { AUDIO_FORMAT, baseArgs, directPath, getSource, isDirect, type AudioSource } from '../youtube.js';
import { SoundMeter } from './SoundMeter.js';

type Track = Pick<TrackInfo, 'url' | 'duration'>;
type Log = (message: string) => void;

export interface AudioProcess {
  stream: Readable;
  /** Appelle `listener` avec les niveaux de chaque seconde de son, un peu avant qu'elle soit jouée. */
  onLevels: (listener: (second: number, levels: Buffer) => void) => void;
  kill: () => void;
  /** Derniers messages d'erreur (diagnostic). */
  errors: () => string;
}

/** Taille d'une requête à YouTube, qui bride celles de plus de 10 Mo. Une chanson tient en une ou deux. */
const CHUNK = 4 * 1024 * 1024;
/** On demande la suite quand il reste moins que ça en réserve (~2 min d'écoute). */
const LOW_RESERVE = 2 * 1024 * 1024;
const MAX_NETWORK_ERRORS = 6;
/** Nombre d'autres adresses demandées quand YouTube refuse la première. */
const MAX_RENEWALS = 2;

class DownloadError extends Error {
  constructor(
    message: string,
    /** Vrai si une partie du son est déjà partie vers ffmpeg. */
    readonly started: boolean,
  ) {
    super(message);
  }
}

/**
 * Audio d'un titre, décodé en PCM 48 kHz stéréo. `seek` en secondes.
 * Les refus de YouTube (403) et les coupures réseau sont rattrapés ici : vu du lecteur,
 * le titre met juste un peu plus longtemps à démarrer.
 */
export function createAudioProcess(track: Track, seek = 0): AudioProcess {
  let messages = '';
  const log: Log = (message) => {
    messages = `${messages}${message.trimEnd()}\n`.slice(-2000);
  };
  const stop = new AbortController();
  // Une chanson entière tient dans la réserve : passé les premières secondes, la lecture ne dépend plus du réseau.
  const reserve = new PassThrough({ readableHighWaterMark: LOW_RESERVE + CHUNK });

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
  ffmpeg.stderr.on('data', (chunk: Buffer) => log(chunk.toString()));
  ffmpeg.on('error', (err) => log(`ffmpeg: ${err.message}`));
  // ffmpeg s'arrête (fin du titre, changement de titre) : inutile de continuer à télécharger.
  pipeline(reserve, ffmpeg.stdin, () => stop.abort());
  const meter = pipeline(ffmpeg.stdout, new SoundMeter(), () => {}); // coupé en plein titre : rien à signaler

  fill(track, reserve, stop.signal, log)
    .catch((err: Error) => {
      if (!stop.signal.aborted) log(err.message);
    })
    .finally(() => reserve.end());

  return {
    stream: meter,
    onLevels: (listener) => meter.listen(listener),
    kill: () => {
      stop.abort();
      ffmpeg.kill('SIGKILL');
    },
    errors: () => messages.trim(),
  };
}

/** Remplit la réserve : par téléchargement direct si possible, sinon par yt-dlp. */
async function fill(track: Track, reserve: PassThrough, signal: AbortSignal, log: Log): Promise<void> {
  const direct = isDirect(track);
  if (direct) {
    try {
      if (await download(track.url, reserve, signal, log)) return;
    } catch (err) {
      signal.throwIfAborted();
      if (!(err instanceof DownloadError) || err.started) throw err;
      log(`Téléchargement direct impossible (${err.message}), yt-dlp prend le relais.`);
    }
  }
  if (await downloadWithYtDlp(track.url, reserve, signal, log)) {
    if (direct) directPath.failed();
  }
}

/**
 * Télécharge le fichier morceau par morceau, en reprenant à l'octet près après une erreur.
 * Renvoie false si ce titre n'a pas d'adresse directe.
 */
async function download(url: string, reserve: PassThrough, signal: AbortSignal, log: Log): Promise<boolean> {
  let source = await getSource(url);
  if (!source) return false;
  let offset = 0;
  let size = Infinity;
  let networkErrors = 0;
  let refusals = 0;
  let renewals = 0;
  let renewal: Promise<AudioSource | null> | null = null;

  while (offset < size) {
    while (reserve.readableLength > LOW_RESERVE) await delay(500, undefined, { signal });

    let refusal: number | undefined;
    try {
      const res = await openRange(source, offset, signal);
      if (res.statusCode === 206) {
        const start = offset;
        for await (const chunk of res as AsyncIterable<Buffer>) {
          offset += chunk.length;
          networkErrors = refusals = renewals = 0;
          renewal = null;
          if (!reserve.write(chunk)) await once(reserve, 'drain', { signal });
        }
        if (offset === start) throw new Error('réponse vide');
        if (start === 0) directPath.succeeded();
        size = Number(res.headers['content-range']?.split('/')[1]) || offset;
        continue;
      }
      res.resume();
      refusal = res.statusCode;
    } catch (err) {
      signal.throwIfAborted();
      const { message } = err as Error;
      if (++networkErrors > MAX_NETWORK_ERRORS) throw new DownloadError(message, offset > 0);
      log(`Coupure réseau (${message}), nouvel essai.`);
      await delay(400 * networkErrors, undefined, { signal });
      continue;
    }

    // Refus : souvent YouTube n'a pas encore « ouvert » cette adresse, parfois elle ne vaut plus rien.
    // On continue donc de l'essayer, tout en en demandant une autre.
    log(`YouTube répond ${refusal}, nouvel essai.`);
    if (++refusals > 1 && !renewal) {
      if (renewals === MAX_RENEWALS) throw new DownloadError(`HTTP ${refusal}`, offset > 0);
      renewals++;
      renewal = getSource(url, true);
    }
    const wait = delay(300, undefined, { signal });
    const next = await (renewal ? Promise.race([renewal, wait]) : wait);
    if (next === undefined) continue;
    if (!next || (offset > 0 && fileId(next) !== fileId(source))) throw new DownloadError(`HTTP ${refusal}`, offset > 0);
    source = next;
    refusals = 0;
    renewal = null;
  }
  return true;
}

/** Identifie le fichier exact, pour ne pas recoller deux encodages différents. */
function fileId(source: AudioSource): string {
  const params = new URL(source.url).searchParams;
  return ['itag', 'clen', 'lmt'].map((name) => params.get(name)).join('|');
}

function openRange(source: AudioSource, start: number, signal: AbortSignal, url = source.url, redirects = 0): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const headers = { ...source.headers, Range: `bytes=${start}-${start + CHUNK - 1}` };
    const req = https.get(url, { headers, signal, timeout: 10_000 }, (res) => {
      const { location } = res.headers;
      if (location && res.statusCode! >= 300 && res.statusCode! < 400 && redirects < 5) {
        res.resume();
        openRange(source, start, signal, new URL(location, url).href, redirects + 1).then(resolve, reject);
      } else {
        resolve(res);
      }
    });
    req.on('timeout', () => req.destroy(new Error('délai dépassé')));
    req.on('error', reject);
  });
}

/** yt-dlp télécharge lui-même : directs, autres sites, et dernier recours pour YouTube. Renvoie false si rien n'est venu. */
async function downloadWithYtDlp(url: string, reserve: PassThrough, signal: AbortSignal, log: Log): Promise<boolean> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    signal.throwIfAborted();
    const ytdlp = spawn(
      config.ytdlpPath,
      [...baseArgs, '-f', AUDIO_FORMAT, '--no-playlist', '-q', '-o', '-', '--', url],
      { stdio: ['ignore', 'pipe', 'pipe'], signal },
    );
    let errors = '';
    ytdlp.stderr.on('data', (chunk: Buffer) => {
      errors += chunk;
      log(chunk.toString());
    });
    ytdlp.on('error', (err) => {
      if (!signal.aborted) log(`yt-dlp: ${err.message}`);
    });
    const closed = once(ytdlp, 'close').catch(() => {});

    let received = false;
    for await (const chunk of ytdlp.stdout as AsyncIterable<Buffer>) {
      received = true;
      if (!reserve.write(chunk)) await once(reserve, 'drain', { signal });
    }
    if (received) return true;
    await closed;
    // yt-dlp abandonne au premier 403, alors qu'un nouvel essai suffit en général.
    if (!errors.includes('403')) return false;
  }
  return false;
}
