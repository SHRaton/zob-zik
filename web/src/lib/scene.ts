import { accent } from './accent';
import { stage } from './frame';
import { sound } from './sound';

/**
 * Le décor du site : le son fait bouger le sable. Des dunes derrière la barre de lecture, des ondes qui partent
 * de la pochette à chaque coup de basse, et des grains qui sautent. Au repos, les dunes restent, immobiles.
 */

/**
 * De la plus lointaine à la plus proche. `band` : la partie du son qu'elle suit. `ground` : hauteur de son pied,
 * de 0 (haut de la fenêtre) à 1 (barre de lecture).
 */
const DUNES = [
  { band: 'treble', ground: 0.5, height: 70, length: 920, speed: 0.05, phase: 1.1, line: 0.28, fill: 0.03 },
  { band: 'mid', ground: 0.76, height: 96, length: 640, speed: -0.09, phase: 4.2, line: 0.4, fill: 0.045 },
  { band: 'bass', ground: 1, height: 104, length: 780, speed: 0.15, phase: 2.6, line: 0.8, fill: 0.09 },
] as const;

const STEP = 8;
/** En pixels par seconde : le même espacement entre deux ondes sur un téléphone et sur un grand écran. */
const RING_SPEED = 280;
const BUMP_SECONDS = 2.6;
const MAX_GRAINS = 160;

interface Wave {
  x: number;
  y: number;
  /** Rayon de départ. */
  from: number;
  /** Rayon d'arrivée. */
  to: number;
  strength: number;
  age: number;
  seconds: number;
  /** Née d'un coup de basse : elle court aussi le long des dunes, et s'éteint avec la musique. */
  beat: boolean;
}

interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  /** Grain porté par le vent : il flotte au lieu de retomber. */
  floating: boolean;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);
/** Profil d'une dune, de 0 à 1 : pente douce d'un côté, raide de l'autre. */
const profile = (u: number) => 0.5 + 0.5 * Math.sin(u + 0.55 * Math.sin(u));

export function createScene(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let width = 0;
  let height = 0;
  let beats = sound.beats;
  let waves: Wave[] = [];
  let grains: Grain[] = [];

  function resize(): void {
    const ratio = stage.reduced ? 0.6 : 1; // un écran très fin n'en montrerait pas plus : ce n'est qu'un décor
    width = window.innerWidth;
    height = window.innerHeight;
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
  }

  function throwSand(x: number, y: number, count: number, force: number): void {
    for (let i = 0; i < count && grains.length < MAX_GRAINS; i++) {
      grains.push({
        x: x + random(-30, 30),
        y,
        vx: random(-50, 80) * force,
        vy: random(-230, -70) * force,
        size: random(1.2, 3),
        age: 0,
        life: random(0.8, 1.6),
        floating: false,
      });
    }
  }

  /** Clic dans le vide : une onde et un peu de sable. */
  function touch(x: number, y: number): void {
    waves.push({ x, y, from: 4, to: 130, strength: 0.9, age: 0, seconds: 0.9, beat: false });
    throwSand(x, y, 14, 0.7);
  }

  function paint(elapsed: number): void {
    // Avant tout dessin : relever les positions une fois que la page est à jour.
    const source = document.querySelector('[data-sound-source]') ?? document.querySelector('.pb-thumb');
    const cover = source?.getBoundingClientRect();
    const floor = document.querySelector('.player-bar')?.getBoundingClientRect().top ?? window.innerHeight;
    const x0 = cover ? cover.left + cover.width / 2 : width / 2;
    resize();

    const beat = sound.beats !== beats;
    beats = sound.beats;
    if (beat && cover && !stage.reduced) {
      const y = cover.top + cover.height / 2;
      const reach = Math.hypot(Math.max(x0, width - x0), Math.max(y, height - y));
      const from = cover.width / 2;
      waves.push({ x: x0, y, from, to: reach, strength: sound.strength, age: 0, seconds: (reach - from) / RING_SPEED, beat: true });
    }

    paintWaves(elapsed);
    const crests = paintDunes(x0, floor);
    if (!stage.reduced) {
      if (beat) {
        const x = random(0.05, 0.95) * width;
        throwSand(x, crests.at(-1)!(x), Math.round(6 + 14 * sound.strength), 0.6 + 0.7 * sound.strength);
      }
      if (sound.motion > 0.5 && Math.random() < elapsed * (15 + 60 * sound.treble)) blowSand(crests[Math.floor(Math.random() * crests.length)]!);
      paintGrains(elapsed);
    }
  }

  function paintWaves(elapsed: number): void {
    waves = waves.filter((wave) => (wave.age += elapsed) < wave.seconds);
    ctx.lineWidth = 2;
    for (const { x, y, from, to, strength, age, seconds, beat } of waves) {
      const progress = age / seconds;
      const radius = from + (to - from) * progress ** 0.85;
      const vibration = 9 * strength * (1 - progress) ** 4;
      ctx.beginPath();
      if (vibration < 0.6 || !beat) {
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      } else {
        // Près de la pochette, l'onde vibre encore ; elle se lisse en s'éloignant.
        for (let i = 0; i <= 180; i++) {
          const angle = (i / 90) * Math.PI;
          const signal = Math.sin(angle * 18 + age * 9) * Math.sin(angle * 2 - age * 2) + 0.5 * Math.sin(angle * 31 - age * 7);
          const r = radius + signal * vibration;
          ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
        }
        ctx.closePath();
      }
      ctx.strokeStyle = accent(0.75 * strength * (1 - progress) ** 1.7 * (beat ? sound.motion : 1));
      ctx.stroke();
    }
  }

  /** Renvoie la hauteur de chaque crête, pour en faire partir les grains. */
  function paintDunes(x0: number, floor: number): ((x: number) => number)[] {
    const { time, motion } = sound;
    const bumps = waves.filter((wave) => wave.beat && wave.age < BUMP_SECONDS);
    // Chaque coup de basse court le long des dunes, de part et d'autre de la pochette.
    const bumpAt = (x: number) => {
      let sum = 0;
      for (const { age, strength } of bumps) {
        const distance = (Math.abs(x - x0) - age * 620) / 90;
        if (distance > -3 && distance < 3) sum += strength * motion * Math.exp(-distance * distance) * (1 - age / BUMP_SECONDS);
      }
      return sum;
    };

    return DUNES.map(({ band, ground, height: size, length, speed, phase, line, fill }) => {
      const power = (0.42 + 0.2 * motion + 0.75 * sound[band]) * Math.min(1, width / 900 + 0.35);
      const k = (Math.PI * 2) / length;
      const crest = (x: number) => {
        const u = x * k + phase + time * speed * 2;
        const sand = 0.7 * profile(u) + 0.3 * profile(u * 0.43 - time * speed);
        const grainy = sound.treble * 5 * Math.sin(x * 0.11 + time * 13) * Math.sin(x * 0.013 + phase + time);
        return floor * ground - size * power * sand - grainy - bumpAt(x) * size * 0.45;
      };
      ctx.beginPath();
      for (let x = -STEP; x <= width + STEP; x += STEP) ctx.lineTo(x, crest(x));
      ctx.strokeStyle = accent(line * (0.45 + 0.55 * motion));
      ctx.lineWidth = 1.75;
      ctx.stroke();
      // Des aplats superposés : un dégradé coûterait quatre fois plus cher à dessiner.
      ctx.lineTo(width + STEP, floor);
      ctx.lineTo(-STEP, floor);
      ctx.fillStyle = accent(fill * (0.7 + 0.3 * motion));
      ctx.fill();
      return crest;
    });
  }

  /** Un grain que le vent arrache à la crête d'une dune. */
  function blowSand(crest: (x: number) => number): void {
    if (grains.length >= MAX_GRAINS) return;
    const x = random(-0.05, 0.95) * width;
    grains.push({ x, y: crest(x), vx: random(40, 130), vy: random(-22, -4), size: random(1, 1.8), age: 0, life: random(1, 2.4), floating: true });
  }

  function paintGrains(elapsed: number): void {
    grains = grains.filter((grain) => (grain.age += elapsed) < grain.life);
    ctx.fillStyle = accent(1, 0.88);
    for (const grain of grains) {
      if (!grain.floating) grain.vy += 330 * elapsed;
      const wind = grain.floating ? 0.4 + 1.2 * sound.mid : 1;
      grain.x += grain.vx * wind * elapsed;
      grain.y += grain.vy * elapsed;
      const progress = grain.age / grain.life;
      ctx.globalAlpha = grain.floating ? 0.7 * Math.sin(progress * Math.PI) * sound.motion : 0.9 * (1 - progress);
      // Étiré par la vitesse quand le vent l'emporte.
      ctx.fillRect(grain.x, grain.y, grain.floating ? grain.vx * 0.06 : grain.size, grain.size);
    }
    ctx.globalAlpha = 1;
  }

  return { paint, touch };
}
