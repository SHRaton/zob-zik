import { useEffect, useRef } from 'react';
import { onFrame, wake } from '../lib/frame';
import { createScene } from '../lib/scene';

/** Le décor animé derrière tout le site (voir lib/scene.ts). */
export function SoundWaves() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const scene = createScene(ref.current!);
    const stop = onFrame(scene.paint);
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as Element).matches('.app, .main, .page, .login')) return; // seulement dans le vide
      scene.touch(e.clientX, e.clientY);
      wake();
    };
    const onResize = () => wake(0);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    return () => {
      stop();
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return <canvas ref={ref} className="sound-waves" aria-hidden />;
}
