import {
  AudioPlayerStatus,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  type AudioPlayer,
  type AudioResource,
  type VoiceConnection,
} from '@discordjs/voice';
import { randomUUID } from 'node:crypto';
import type { Guild, VoiceBasedChannel } from 'discord.js';
import { config } from '../config.js';
import type { TrackInfo, UserRef } from '../types.js';
import { prepareAudio } from '../youtube.js';
import { createAudioProcess, type AudioProcess } from './audio.js';

export type LoopMode = 'off' | 'track' | 'queue';
export type AddMode = 'now' | 'next' | 'queue';

export interface QueueItem {
  uid: string;
  /** Ordre d'insertion, sert à annuler le mode aléatoire. */
  seq: number;
  track: TrackInfo;
  requestedBy: UserRef;
  addedAt: number;
}

export interface PlayerSource {
  type: 'playlist' | 'favorites';
  /** Numéro de la playlist, ou personne à qui sont ces favoris. */
  id: number | string;
  name: string;
}

/** Une seconde de musique, vue par le site : 25 mesures de (graves, médiums, aigus), en base64. */
export interface SoundLevels {
  uid: string;
  /** Position dans le titre. */
  second: number;
  levels: string;
}

export interface PlayerState {
  guildId: string;
  connected: boolean;
  voiceChannel: { id: string; name: string } | null;
  status: 'idle' | 'loading' | 'playing' | 'paused';
  index: number;
  current: QueueItem | null;
  queue: QueueItem[];
  loop: LoopMode;
  shuffle: boolean;
  volume: number;
  /** Position en secondes au moment `positionAt` (timestamp ms). */
  position: number;
  positionAt: number;
  source: PlayerSource | null;
}

export interface PlayerHooks {
  onUpdate: (state: PlayerState) => void;
  onNotice: (message: string) => void;
  onSound: (sound: SoundLevels) => void;
}

/** Ce volume vaut pour tout le salon : personne ne peut couper le son des autres. Chacun règle le sien dans Discord. */
const MIN_VOLUME = 0.2;

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export class GuildPlayer {
  queue: QueueItem[] = [];
  /** Index de l'élément en cours. Peut valoir queue.length quand la file est terminée. */
  index = -1;
  loop: LoopMode = 'off';
  shuffle = false;
  volume = 0.5;
  source: PlayerSource | null = null;

  private readonly audio: AudioPlayer;
  private connection: VoiceConnection | null = null;
  private resource: AudioResource<QueueItem> | null = null;
  private proc: AudioProcess | null = null;
  /** Titre suivant déjà lancé en avance (yt-dlp + ffmpeg en attente) pour enchaîner sans blanc. */
  private preloaded: { uid: string; proc: AudioProcess } | null = null;
  private preloadTimer: NodeJS.Timeout | null = null;
  /** Dernier titre suivant dont l'audio a été cherché à l'avance. */
  private preparedUid: string | null = null;
  private seekOffset = 0;
  private seqCounter = 0;
  private failures = 0;
  private idleTimer: NodeJS.Timeout | null = null;
  private aloneTimer: NodeJS.Timeout | null = null;
  private pausedBecauseAlone = false;
  /** « Pause » demandée pendant le chargement : elle prend effet dès que le son arrive. */
  private pauseOnStart = false;
  private updateScheduled = false;

  constructor(
    readonly guild: Guild,
    private readonly hooks: PlayerHooks,
  ) {
    this.audio = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });

    this.audio.on('stateChange', (oldState, newState) => {
      if (newState.status === AudioPlayerStatus.Playing && this.pauseOnStart) {
        this.pauseOnStart = false;
        this.audio.pause();
      }
      if (newState.status === AudioPlayerStatus.Idle && oldState.status !== AudioPlayerStatus.Idle) {
        const ended = (oldState as { resource?: AudioResource }).resource;
        if (ended && ended === this.resource) {
          this.resource = null;
          this.onTrackEnd(ended.playbackDuration);
        }
      }
      this.emitUpdate();
    });

    this.audio.on('error', (err) => {
      console.error(`[${this.guild.name}] Erreur audio :`, err.message, this.proc?.errors());
    });
  }

  // ---------- Getters ----------

  get current(): QueueItem | null {
    return this.queue[this.index] ?? null;
  }

  get connected(): boolean {
    return this.connection !== null && this.connection.state.status !== VoiceConnectionStatus.Destroyed;
  }

  get isActive(): boolean {
    return this.resource !== null;
  }

  get position(): number {
    return this.resource ? this.seekOffset + this.resource.playbackDuration / 1000 : 0;
  }

  // ---------- Connexion vocale ----------

  async connect(channel: VoiceBasedChannel): Promise<void> {
    if (this.connected && this.connection!.joinConfig.channelId === channel.id) return;

    const conn = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: true,
    });

    if (conn !== this.connection) {
      this.connection = conn;
      conn.subscribe(this.audio);
      conn.on(VoiceConnectionStatus.Disconnected, async () => {
        try {
          // Déplacement de salon : Discord reconnecte tout seul.
          await Promise.race([
            entersState(conn, VoiceConnectionStatus.Signalling, 5_000),
            entersState(conn, VoiceConnectionStatus.Connecting, 5_000),
          ]);
        } catch {
          conn.destroy();
        }
      });
      conn.on(VoiceConnectionStatus.Destroyed, () => {
        if (this.connection === conn) {
          this.connection = null;
          this.stopPlayback();
          this.clearTimers();
          this.emitUpdate();
        }
      });
      conn.on('stateChange', () => this.emitUpdate());
    }

    try {
      await entersState(conn, VoiceConnectionStatus.Ready, 20_000);
    } catch {
      conn.destroy();
      throw new Error('Impossible de rejoindre le salon vocal.');
    }
    this.emitUpdate();
  }

  disconnect(): void {
    this.stopPlayback();
    this.connection?.destroy();
    this.connection = null;
    this.clearTimers();
    this.emitUpdate();
  }

  // ---------- Lecture ----------

  private stopPlayback(): void {
    this.resource = null; // avant stop() pour que l'évènement Idle soit ignoré
    this.audio.stop(true);
    this.proc?.kill();
    this.proc = null;
    this.dropPreload();
    if (this.preloadTimer) clearInterval(this.preloadTimer);
    this.preloadTimer = null;
  }

  // ---------- Préchargement ----------

  /** Index du titre qui sera joué à la fin du titre en cours, ou null. */
  private nextIndex(): number | null {
    if (this.index < 0 || this.index >= this.queue.length) return null;
    if (this.loop === 'track') return this.index;
    if (this.index + 1 < this.queue.length) return this.index + 1;
    if (this.loop === 'queue' && this.queue.length > 0) return 0;
    return null;
  }

  private dropPreload(): void {
    this.preloaded?.proc.kill();
    this.preloaded = null;
  }

  /** Cherche l'audio du titre suivant dès que possible, puis le lance ~25 s avant la fin du titre en cours. */
  private checkPreload(): void {
    const ni = this.nextIndex();
    const next = ni === null ? null : this.queue[ni];
    if (this.preloaded && this.preloaded.uid !== next?.uid) this.dropPreload();
    if (!next || this.preloaded || !this.isActive || !this.current) return;
    if (this.preparedUid !== next.uid) {
      this.preparedUid = next.uid;
      prepareAudio([next.track]); // « Suivant » enchaînera sans attendre
    }
    const duration = this.current.track.duration;
    if (duration <= 0 || duration - this.position > 25) return;
    this.preloaded = { uid: next.uid, proc: createAudioProcess(next.track) };
  }

  private startItem(i: number, seek = 0): void {
    const item = this.queue[i];
    if (!item) return;
    if (!this.connected) {
      // Pas de salon vocal : on positionne juste la file.
      this.stopPlayback();
      this.index = i;
      this.emitUpdate();
      return;
    }

    this.proc?.kill();
    let proc: AudioProcess;
    if (seek === 0 && this.preloaded?.uid === item.uid) {
      proc = this.preloaded.proc;
      this.preloaded = null;
    } else {
      proc = createAudioProcess(item.track, seek);
    }
    this.proc = proc;
    proc.onLevels((second, levels) => {
      this.hooks.onSound({ uid: item.uid, second: seek + second, levels: levels.toString('base64') });
    });
    this.preloadTimer ??= setInterval(() => this.checkPreload(), 2000);
    const resource = createAudioResource(proc.stream, {
      inputType: StreamType.Raw,
      inlineVolume: true,
      metadata: item,
    });
    resource.volume?.setVolumeLogarithmic(this.volume);

    this.index = i;
    this.seekOffset = seek;
    this.resource = resource;
    this.pausedBecauseAlone = false;
    this.pauseOnStart = false;
    this.audio.play(resource);
    this.clearIdleTimer();
    this.emitUpdate();
  }

  /** `heardMs` : durée de son réellement jouée. */
  private onTrackEnd(heardMs: number): void {
    const item = this.current;
    const errors = this.proc?.errors() ?? '';
    this.proc?.kill();
    this.proc = null;

    const failed = heardMs < 1000 && (item?.track.duration ?? 10) > 5;
    if (failed) {
      this.failures++;
      console.warn(`[${this.guild.name}] Lecture impossible : ${item?.track.url}\n${errors}`);
      this.hooks.onNotice(`Lecture impossible : ${item?.track.title ?? 'titre inconnu'}`);
    } else {
      this.failures = 0;
    }

    if (this.failures >= 5) {
      this.failures = 0;
      this.hooks.onNotice('Trop d’erreurs de lecture d’affilée, la lecture est arrêtée.');
      this.finishQueue();
      return;
    }

    if (this.loop === 'track' && !failed) {
      this.startItem(this.index);
      return;
    }
    this.goNext();
  }

  private finishQueue(): void {
    this.stopPlayback();
    this.index = this.queue.length;
    this.scheduleIdleLeave();
    this.emitUpdate();
  }

  private goNext(): void {
    if (this.index + 1 < this.queue.length) {
      this.startItem(this.index + 1);
    } else if (this.loop === 'queue' && this.queue.length > 0) {
      this.startItem(0);
    } else {
      this.finishQueue();
    }
  }

  private makeItems(tracks: TrackInfo[], user: UserRef): QueueItem[] {
    const now = Date.now();
    return tracks.map((track) => ({ uid: randomUUID(), seq: this.seqCounter++, track, requestedBy: user, addedAt: now }));
  }

  add(tracks: TrackInfo[], user: UserRef, mode: AddMode): void {
    if (tracks.length === 0) return;
    const items = this.makeItems(tracks, user);
    const wasActive = this.isActive;
    const hasCurrent = this.index >= 0 && this.index < this.queue.length;

    let insertAt: number;
    if (mode === 'queue' || !hasCurrent) insertAt = this.queue.length;
    else insertAt = this.index + 1;

    this.queue.splice(insertAt, 0, ...items);

    if (mode === 'now' || !wasActive) {
      // "Lire maintenant", ou rien ne joue : on démarre sur le premier ajouté.
      if (mode === 'now' || this.connected) this.startItem(insertAt);
      else this.emitUpdate();
    } else {
      this.emitUpdate();
    }
  }

  playList(tracks: TrackInfo[], user: UserRef, source: PlayerSource, opts: { shuffle: boolean }): void {
    const items = this.makeItems(tracks, user);
    if (opts.shuffle) shuffleInPlace(items);
    this.stopPlayback();
    this.queue = items;
    this.index = -1;
    this.shuffle = opts.shuffle;
    this.source = source;
    this.startItem(0);
  }

  pause(): void {
    this.pauseOnStart = this.audio.state.status === AudioPlayerStatus.Buffering;
    this.audio.pause();
    this.emitUpdate();
  }

  resume(): void {
    this.pauseOnStart = false;
    if (this.isActive) {
      this.audio.unpause();
    } else if (this.current) {
      this.startItem(this.index);
    } else if (this.queue.length > 0) {
      this.startItem(0);
    }
    this.emitUpdate();
  }

  next(): void {
    if (this.queue.length === 0) return;
    this.goNext();
  }

  previous(): void {
    if (this.queue.length === 0) return;
    if (this.isActive && this.position > 5) {
      this.startItem(this.index);
    } else if (this.index > 0) {
      this.startItem(Math.min(this.index - 1, this.queue.length - 1));
    } else if (this.loop === 'queue') {
      this.startItem(this.queue.length - 1);
    } else {
      this.startItem(0);
    }
  }

  seek(seconds: number): void {
    if (!this.current) return;
    const duration = this.current.track.duration;
    const target = Math.max(0, duration > 0 ? Math.min(seconds, duration - 1) : seconds);
    this.startItem(this.index, Math.floor(target));
  }

  jump(uid: string): void {
    const i = this.queue.findIndex((q) => q.uid === uid);
    if (i >= 0) this.startItem(i);
  }

  remove(uid: string): void {
    const i = this.queue.findIndex((q) => q.uid === uid);
    if (i < 0) return;
    const wasCurrent = i === this.index;
    this.queue.splice(i, 1);
    if (i < this.index) this.index--;
    if (wasCurrent) {
      if (this.isActive && this.index < this.queue.length) this.startItem(this.index);
      else if (this.isActive) this.finishQueue();
    }
    this.emitUpdate();
  }

  move(uid: string, toIndex: number): void {
    const from = this.queue.findIndex((q) => q.uid === uid);
    if (from < 0) return;
    const currentUid = this.current?.uid;
    const [item] = this.queue.splice(from, 1);
    const target = Math.max(0, Math.min(toIndex, this.queue.length));
    this.queue.splice(target, 0, item!);
    if (currentUid) this.index = this.queue.findIndex((q) => q.uid === currentUid);
    this.emitUpdate();
  }

  /** Vide la file en gardant le titre en cours. */
  clear(): void {
    const current = this.isActive ? this.current : null;
    this.queue = current ? [current] : [];
    this.index = current ? 0 : -1;
    this.source = null;
    this.emitUpdate();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(MIN_VOLUME, Math.min(1, volume));
    this.resource?.volume?.setVolumeLogarithmic(this.volume);
    this.emitUpdate();
  }

  setLoop(mode: LoopMode): void {
    this.loop = mode;
    this.emitUpdate();
  }

  setShuffle(enabled: boolean): void {
    if (enabled === this.shuffle) return;
    this.shuffle = enabled;
    const head = this.queue.slice(0, this.index + 1);
    const upcoming = this.queue.slice(this.index + 1);
    if (enabled) shuffleInPlace(upcoming);
    else upcoming.sort((a, b) => a.seq - b.seq);
    this.queue = [...head, ...upcoming];
    this.emitUpdate();
  }

  // ---------- Départ automatique ----------

  private scheduleIdleLeave(): void {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      if (!this.isActive) this.disconnect();
    }, config.idleLeaveMinutes * 60_000);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private clearTimers(): void {
    this.clearIdleTimer();
    if (this.aloneTimer) clearTimeout(this.aloneTimer);
    this.aloneTimer = null;
  }

  /** Appelé à chaque changement d'état vocal sur le serveur. */
  checkAlone(): void {
    if (!this.connected) return;
    const channelId = this.connection!.joinConfig.channelId;
    const channel = channelId ? this.guild.channels.cache.get(channelId) : null;
    if (!channel || !channel.isVoiceBased()) return;
    const humans = channel.members.filter((m) => !m.user.bot).size;

    if (humans === 0) {
      if (this.aloneTimer) return;
      if (this.audio.state.status === AudioPlayerStatus.Playing) {
        this.audio.pause();
        this.pausedBecauseAlone = true;
        this.hooks.onNotice('Plus personne dans le salon vocal : lecture en pause.');
      }
      this.aloneTimer = setTimeout(() => this.disconnect(), 2 * 60_000);
    } else if (this.aloneTimer) {
      clearTimeout(this.aloneTimer);
      this.aloneTimer = null;
      if (this.pausedBecauseAlone) {
        this.pausedBecauseAlone = false;
        this.audio.unpause();
      }
    }
    this.emitUpdate();
  }

  // ---------- État ----------

  toJSON(): PlayerState {
    const channelId = this.connected ? this.connection!.joinConfig.channelId : null;
    const channel = channelId ? this.guild.channels.cache.get(channelId) : null;
    const s = this.audio.state.status;
    const status: PlayerState['status'] = !this.isActive
      ? 'idle'
      : s === AudioPlayerStatus.Playing
        ? 'playing'
        : s === AudioPlayerStatus.Buffering
          ? this.pauseOnStart
            ? 'paused'
            : 'loading'
          : s === AudioPlayerStatus.Paused || s === AudioPlayerStatus.AutoPaused
            ? 'paused'
            : 'idle';
    return {
      guildId: this.guild.id,
      connected: this.connected,
      voiceChannel: channel ? { id: channel.id, name: channel.name } : null,
      status,
      index: this.index,
      current: this.isActive ? this.current : null,
      queue: this.queue,
      loop: this.loop,
      shuffle: this.shuffle,
      volume: this.volume,
      position: this.position,
      positionAt: Date.now(),
      source: this.source,
    };
  }

  emitUpdate(): void {
    if (this.updateScheduled) return;
    this.updateScheduled = true;
    setImmediate(() => {
      this.updateScheduled = false;
      this.hooks.onUpdate(this.toJSON());
    });
  }
}
