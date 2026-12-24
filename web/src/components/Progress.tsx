import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { accent } from '../lib/accent';
import { formatTime } from '../lib/format';
import { useSoundMotion, wake } from '../lib/frame';
import { sound } from '../lib/sound';
import { playbackPosition, usePlaybackPosition, useStore } from '../lib/store';

const WAVELENGTH = 28;
/** Demi-largeur du curseur : la vague s'arrête exactement où il se trouve. */
const THUMB = 6;

/** Position dans le titre : une vague de sable qui ondule avec la musique, et s'aplatit quand elle s'arrête. */
export function Progress() {
  const { player, action } = useStore();
  const position = usePlaybackPosition(player);
  const duration = player?.current?.track.duration ?? 0;
  /** Position choisie en glissant, tant qu'on n'a pas lâché. */
  const [dragged, setDragged] = useState<number | null>(null);
  /** Endroit survolé, de 0 à 1. */
  const [hovered, setHovered] = useState<number | null>(null);
  const shown = dragged ?? position;
  const seekable = duration > 0;

  const shift = useRef(0);
  const canvas = useSoundMotion<HTMLCanvasElement>((el, elapsed) => {
    shift.current += elapsed * (1.5 + 8 * sound.mid);
    paint(el);
  });

  function paint(el: HTMLCanvasElement) {
    draw(el, seekable ? (dragged ?? playbackPosition(player)) / duration : null, shift.current);
  }

  // Quand les effets sont à l'arrêt, la boucle ne tourne plus : on redessine avec la position.
  useEffect(() => paint(canvas.current!));

  useEffect(() => {
    const el = canvas.current!;
    const observer = new ResizeObserver(() => {
      el.width = el.clientWidth * window.devicePixelRatio;
      el.height = el.clientHeight * window.devicePixelRatio;
      wake(0);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [canvas]);

  function release() {
    if (dragged === null) return;
    void action('seek', { position: dragged }).catch(() => {});
    setDragged(null);
  }

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    setHovered(Math.min(1, Math.max(0, (e.clientX - box.left - THUMB) / (box.width - 2 * THUMB))));
  }

  return (
    <div className="pb-progress">
      <span className="time">{formatTime(shown)}</span>
      <div className="progress" onPointerMove={onPointerMove} onPointerLeave={() => setHovered(null)}>
        <canvas ref={canvas} aria-hidden />
        <input
          type="range"
          className="progress-input"
          min={0}
          max={Math.max(duration, 1)}
          step={1}
          value={Math.min(shown, Math.max(duration, 1))}
          disabled={!seekable}
          onChange={(e) => setDragged(Number(e.target.value))}
          onPointerUp={release}
          onKeyUp={release}
          aria-label="Position de lecture"
          aria-valuetext={formatTime(shown)}
        />
        {seekable && hovered !== null && (
          <span className="time-bubble" style={{ left: `calc(${THUMB}px + ${hovered} * (100% - ${2 * THUMB}px))` }} aria-hidden>
            {formatTime(hovered * duration)}
          </span>
        )}
      </div>
      <span className="time">{duration ? formatTime(duration) : '--:--'}</span>
    </div>
  );
}

/** `ratio` : part déjà jouée, ou null s'il n'y a rien à suivre. */
function draw(canvas: HTMLCanvasElement, ratio: number | null, shift: number) {
  const ctx = canvas.getContext('2d')!;
  const scale = window.devicePixelRatio;
  const width = canvas.width / scale;
  const middle = canvas.height / scale / 2;
  const end = ratio === null ? 0 : THUMB + Math.min(1, ratio) * (width - 2 * THUMB);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, 2 * middle);
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;

  ctx.strokeStyle = '#33302c';
  ctx.beginPath();
  ctx.moveTo(Math.max(2, end), middle);
  ctx.lineTo(width - 2, middle);
  ctx.stroke();
  if (ratio === null) return;

  const height = Math.min(middle - 3, 9 * (0.4 * sound.bass + 0.6 * sound.mid));
  ctx.strokeStyle = accent(1);
  ctx.beginPath();
  for (let x = 2; x <= end; x += 2) {
    const edges = Math.min(1, (x - 2) / 20, (end - x) / 20); // à plat aux deux bouts
    ctx.lineTo(x, middle + Math.sin((x / WAVELENGTH) * Math.PI * 2 - shift) * height * edges);
  }
  ctx.stroke();
  ctx.fillStyle = accent(1, 0.9);
  ctx.beginPath();
  ctx.arc(end, middle, THUMB - 1 + 2 * sound.bass, 0, Math.PI * 2);
  ctx.fill();
}
