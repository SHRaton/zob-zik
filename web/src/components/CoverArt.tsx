import { Disc3 } from 'lucide-react';
import { AnimatePresence, useMotionTemplate, useMotionValue, useSpring, useTransform, type Variants } from 'motion/react';
import * as m from 'motion/react-m';
import { useState, type PointerEvent } from 'react';
import { useSoundMotion } from '../lib/frame';
import { sound } from '../lib/sound';
import type { PlayerState } from '../lib/types';

const TILT = 11;
const spring = { stiffness: 260, damping: 20 };

/** La nouvelle pochette arrive du côté où l'on va : la droite pour le titre suivant, la gauche pour le précédent. */
const swap: Variants = {
  enter: (direction: number) => ({ x: `${70 * direction}%`, rotate: 14 * direction, scale: 0.85, opacity: 0 }),
  center: { x: 0, rotate: 0, scale: 1, opacity: 1 },
  exit: (direction: number) => ({ x: `${-70 * direction}%`, rotate: -14 * direction, scale: 0.85, opacity: 0 }),
};

function useDirection(index: number): number {
  const [last, setLast] = useState({ index, direction: 1 });
  if (index === last.index) return last.direction;
  const direction = index > last.index ? 1 : -1;
  setLast({ index, direction });
  return direction;
}

/** Pochette du titre en cours. Elle bat avec les graves, penche sous la souris, et son vinyle sort pendant la lecture. */
export function CoverArt({ player }: { player: PlayerState | null }) {
  const current = player?.current ?? null;
  const cover = current?.track.thumbnail ?? null;
  const playing = player?.status === 'playing';
  const direction = useDirection(player?.index ?? -1);

  const halo = useSoundMotion<HTMLSpanElement>((el) => {
    el.style.transform = `scale(${0.8 + 0.5 * sound.bass})`;
    el.style.opacity = String(0.2 + 0.75 * sound.bass);
  });
  const beat = useSoundMotion<HTMLDivElement>((el) => {
    el.style.transform = `scale(${1 + 0.045 * sound.bass})`;
  });

  // Position de la souris sur la pochette, de -0,5 à 0,5.
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useSpring(useTransform(y, (v) => v * -2 * TILT), spring);
  const rotateY = useSpring(useTransform(x, (v) => v * 2 * TILT), spring);
  const glareX = useTransform(x, (v) => `${(v + 0.5) * 100}%`);
  const glareY = useTransform(y, (v) => `${(v + 0.5) * 100}%`);
  const glare = useMotionTemplate`radial-gradient(circle at ${glareX} ${glareY}, rgb(255 255 255 / 0.28), transparent 60%)`;

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return;
    const box = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - box.left) / box.width - 0.5);
    y.set((e.clientY - box.top) / box.height - 0.5);
  }
  function onPointerLeave() {
    x.set(0);
    y.set(0);
  }

  return (
    <div className="now-art" data-sound-source onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
      <span className="now-halo" ref={halo} aria-hidden />
      <div className="now-beat" ref={beat}>
        <AnimatePresence initial={false}>
          {current && (
            <m.span
              key={current.uid}
              className="vinyl"
              initial={{ x: '0%', opacity: 0 }}
              animate={{ x: playing ? '42%' : '10%', opacity: 1 }}
              exit={{ x: '0%', opacity: 0, transition: { duration: 0.2 } }}
              transition={{ type: 'spring', stiffness: 90, damping: 16, delay: playing ? 0.25 : 0 }}
              aria-hidden
            >
              <Disc cover={cover} />
            </m.span>
          )}
        </AnimatePresence>
        <m.div className="now-tilt" style={{ rotateX, rotateY, transformPerspective: 900 }}>
          <AnimatePresence initial={false} custom={direction}>
            <m.div
              key={current?.uid ?? 'vide'}
              className="now-cover"
              variants={swap}
              custom={direction}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: 'spring', stiffness: 210, damping: 24, opacity: { duration: 0.25 } }}
            >
              {cover ? <img src={cover} alt="" referrerPolicy="no-referrer" /> : <Disc3 size={72} strokeWidth={1} />}
              <m.span className="now-glare" style={{ background: glare }} aria-hidden />
            </m.div>
          </AnimatePresence>
        </m.div>
      </div>
    </div>
  );
}

/** Le disque prend son élan quand la musique part, et ralentit avant de s'arrêter. */
function Disc({ cover }: { cover: string | null }) {
  const disc = useSoundMotion<HTMLSpanElement>((el) => {
    el.style.transform = `rotate(${(sound.time * 100) % 360}deg)`;
  });
  return (
    <span className="vinyl-disc" ref={disc}>
      {cover && <img src={cover} alt="" referrerPolicy="no-referrer" />}
    </span>
  );
}
