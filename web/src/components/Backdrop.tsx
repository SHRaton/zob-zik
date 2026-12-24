import { useEffect, useRef, useState } from 'react';
import { useSoundMotion } from '../lib/frame';
import { sound } from '../lib/sound';

interface Layer {
  id: number;
  image: HTMLImageElement;
}

/** Pochette du titre en cours, floutée derrière la page. Fondu enchaîné à chaque titre, puis à l'arrêt. */
export function Backdrop({ src }: { src: string | null }) {
  const [layers, setLayers] = useState<Layer[]>([]);
  const nextId = useRef(0);

  useEffect(() => {
    if (!src) return;
    let ignore = false;
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    image.src = src;
    image.decode().then(
      // La nouvelle pochette apparaît par-dessus l'ancienne, qui reste dessous le temps du fondu.
      () => !ignore && setLayers((shown) => [...shown.slice(-1), { id: nextId.current++, image }]),
      () => !ignore && setLayers([]),
    );
    return () => {
      ignore = true;
    };
  }, [src]);

  return (
    <div
      className={`backdrop ${src ? 'on' : ''}`}
      aria-hidden
      onTransitionEnd={(e) => {
        if (!src && e.target === e.currentTarget) setLayers([]);
      }}
    >
      {layers.map(({ id, image }) => (
        <BlurredImage key={id} image={image} />
      ))}
    </div>
  );
}

/**
 * L'image est réduite à quelques pixels puis ré-agrandie par étapes, une fois pour toutes. Un filtre CSS
 * serait recalculé à chaque image tant que les ondes bougent devant, et ferait ramer les petits PC.
 */
function BlurredImage({ image }: { image: HTMLImageElement }) {
  // Elle dérive lentement pendant la lecture : un aller toutes les 24 secondes.
  const ref = useSoundMotion<HTMLCanvasElement>((el) => {
    const drift = 0.5 - 0.5 * Math.cos((sound.time / 24) * Math.PI);
    el.style.transform = `scale(${1.12 + 0.1 * drift}) translate(${-2.5 + 5.5 * drift}%, ${-2 + 4.5 * drift}%)`;
  });
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    // Seulement le milieu, en 16:9 : les miniatures 4:3 de YouTube ont des bandes noires.
    const width = Math.min(image.naturalWidth, (image.naturalHeight * 16) / 9);
    const height = (width * 9) / 16;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'saturate(1.6)'; // sans effet sur Safari
    ctx.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2, width, height, 0, 0, 16, 9);
    ctx.filter = 'none';
    // Plafonne les zones claires : les textes restent lisibles, même sur une pochette blanche.
    ctx.globalCompositeOperation = 'darken';
    ctx.fillStyle = '#5c5c5c';
    ctx.fillRect(0, 0, 16, 9);
    ctx.globalCompositeOperation = 'source-over';
    for (let w = 16; w < canvas.width; w *= 2) {
      const h = (w * 9) / 16;
      ctx.drawImage(canvas, 0, 0, w, h, 0, 0, w * 2, h * 2);
    }
  }, [image, ref]);
  return <canvas ref={ref} width={256} height={144} />;
}
