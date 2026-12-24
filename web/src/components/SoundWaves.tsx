import { useEffect, useRef } from 'react';

/** Cercles émis par la pochette, qui grandissent jusqu'à sortir de l'écran. */
const RINGS = 6;
const RING_SECONDS = 7;

/** Lignes ondulées qui traversent la fenêtre de part en part : [hauteur, longueur d'onde, vitesse, opacité]. */
const LINES = [
  [1, 520, 1.5, 0.7],
  [0.72, 360, -2.1, 0.45],
  [0.5, 240, 2.9, 0.35],
  [0.9, 760, -1.1, 0.25],
] as const;

/**
 * Ondes sonores derrière tout le site pendant la lecture. Elles sont décoratives : le site ne reçoit pas
 * le son, qui part directement du bot vers Discord.
 */
export function SoundWaves({ playing }: { playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  /** 0 = silence, 1 = pleine lecture. Monte et descend en douceur. */
  const level = useRef(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = ref.current!;
    let last = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      // 80 images/s au plus : inutile de faire travailler un écran 144 Hz pour un décor.
      if (now - last < 12) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const elapsed = Math.min(now - last, 100) / 1000;
      last = now;
      level.current += (Number(playing) - level.current) * Math.min(1, elapsed * 2.5);
      if (!playing && level.current < 0.01) level.current = 0;
      paint(canvas, now / 1000, level.current);
      if (playing || level.current > 0) frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  return <canvas ref={ref} className="sound-waves" aria-hidden />;
}

function paint(canvas: HTMLCanvasElement, time: number, level: number) {
  const ctx = canvas.getContext('2d')!;
  const { innerWidth: width, innerHeight: height } = window;
  const ratio = Math.min(window.devicePixelRatio, 1.5);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (level === 0) return;

  const cover = (document.querySelector('.now-art') ?? document.querySelector('.pb-thumb'))?.getBoundingClientRect();
  if (cover) {
    const x = cover.left + cover.width / 2;
    const y = cover.top + cover.height / 2;
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    for (let i = 0; i < RINGS; i++) {
      const progress = (time / RING_SECONDS + i / RINGS) % 1;
      const radius = cover.width / 2 + progress * reach;
      ctx.beginPath();
      // Une onde enroulée en cercle : elle vibre près de la pochette et se lisse en s'éloignant.
      const vibration = 7 * (1 - progress) ** 3 * level;
      for (let step = 0; step <= 360; step++) {
        const angle = (step / 180) * Math.PI;
        const signal = (Math.sin(angle * 23 + time * 3) + Math.sin(angle * 37 - time * 4)) * Math.sin(angle * 2 - time + i);
        const r = radius + signal * vibration;
        ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
      }
      ctx.strokeStyle = `rgb(217 191 140 / ${0.45 * level * (1 - progress) ** 1.6})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  const bar = document.querySelector('.player-bar')?.getBoundingClientRect();
  const middle = bar ? bar.top : height - 90;
  const beat = 0.75 + 0.25 * Math.sin(time * 5) * Math.sin(time * 1.7);
  for (const [size, wavelength, speed, opacity] of LINES) {
    ctx.beginPath();
    for (let x = -10; x <= width + 10; x += 10) {
      const swell = 0.45 + 0.55 * Math.sin(x * 0.0035 - time * 0.9 + size * 5) ** 2;
      const y = middle + Math.sin((x / wavelength) * Math.PI * 2 + time * speed) * 64 * size * swell * beat * level;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgb(217 191 140 / ${opacity * level})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
