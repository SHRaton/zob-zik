import { Transform, type TransformCallback } from 'node:stream';

/** Mesures par seconde. Le site compte sur ces deux valeurs (web/src/lib/sound.ts). */
const RATE = 25;
const BANDS = 3;

const FRAME_BYTES = 4; // 16 bits, stéréo
/** Un échantillon sur deux suffit largement pour mesurer un niveau. */
const STEP = 2;
const SAMPLES = 48_000 / STEP / RATE;

/** Filtre passe-bas : poids de chaque nouvel échantillon pour une fréquence de coupure donnée. */
const lowPass = (hertz: number) => 1 - Math.exp((-2 * Math.PI * hertz * STEP) / 48_000);
const BASS = lowPass(150);
const TREBLE = lowPass(2500);

type Listener = (second: number, levels: Buffer) => void;

/**
 * Laisse passer le son sans y toucher, et mesure au passage les graves, les médiums et les aigus :
 * le site s'en sert pour bouger avec la musique.
 */
export class SoundMeter extends Transform {
  private listener: Listener | null = null;
  /** Secondes mesurées avant que quelqu'un écoute (titre préparé à l'avance). */
  private readonly early: Buffer[] = [];
  private seconds = 0;
  private levels = Buffer.alloc(RATE * BANDS);
  private measures = 0;
  private samples = 0;
  private bytes = 0;
  private low = 0;
  private bass = 0;
  private body = 0;
  private energy = [0, 0, 0];

  constructor() {
    // 1,5 s de son en réserve : les mesures arrivent sur le site avant que le son soit entendu.
    super({ readableHighWaterMark: 1.5 * 48_000 * FRAME_BYTES });
  }

  /** Reçoit chaque seconde de son mesurée, y compris celles déjà passées. */
  listen(listener: Listener): void {
    this.listener = listener;
    this.early.splice(0).forEach((levels, second) => listener(second, levels));
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, done: TransformCallback): void {
    this.measure(chunk);
    done(null, chunk);
  }

  private measure(chunk: Buffer): void {
    const stride = FRAME_BYTES * STEP;
    // Un morceau ne commence pas toujours pile sur un échantillon.
    const start = (stride - (this.bytes % stride)) % stride;
    for (let i = start; i + FRAME_BYTES <= chunk.length; i += stride) {
      const sample = (chunk.readInt16LE(i) + chunk.readInt16LE(i + 2)) / 65_536;
      this.low += (sample - this.low) * BASS;
      this.bass += (this.low - this.bass) * BASS;
      this.body += (sample - this.body) * TREBLE;
      this.energy[0]! += this.bass ** 2;
      this.energy[1]! += (this.body - this.bass) ** 2;
      this.energy[2]! += (sample - this.body) ** 2;
      if (++this.samples === SAMPLES) this.store();
    }
    this.bytes += chunk.length;
  }

  private store(): void {
    this.samples = 0;
    for (let band = 0; band < BANDS; band++) {
      const level = Math.sqrt(this.energy[band]! / SAMPLES);
      // Racine carrée : les passages calmes gardent du détail.
      this.levels[this.measures * BANDS + band] = Math.min(255, Math.round(255 * Math.sqrt(level)));
      this.energy[band] = 0;
    }
    if (++this.measures < RATE) return;
    this.measures = 0;
    if (this.listener) this.listener(this.seconds, this.levels);
    else this.early.push(this.levels);
    this.seconds++;
    this.levels = Buffer.alloc(RATE * BANDS);
  }
}
