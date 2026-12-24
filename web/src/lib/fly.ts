import { effects } from './effects';
import type { TrackInfo } from './types';

/** La pochette d'un titre s'envole de sa ligne jusqu'au lecteur : on voit où il est parti. */
export function flyToPlayer({ thumbnail }: TrackInfo): void {
  if (effects.calm) return;
  const player = document.querySelector('.pb-thumb');
  const row = [...document.querySelectorAll<HTMLImageElement>('.track-row .track-thumb img')].find((image) => {
    const { top, bottom } = image.getBoundingClientRect();
    return image.src === thumbnail && bottom > 0 && top < window.innerHeight;
  });
  if (!player || !row) return;

  const from = row.getBoundingClientRect();
  const to = player.getBoundingClientRect();
  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  const flying = row.cloneNode() as HTMLElement;
  flying.className = 'flying-cover';
  Object.assign(flying.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  document.body.append(flying);
  flying.animate(
    [
      { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})`, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
      { transform: `translate(${x * 0.45}px, ${Math.min(0, y) - 70}px) scale(1.25) rotate(-9deg)`, easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
      { transform: 'none' },
    ],
    { duration: 620 },
  ).onfinish = () => {
    flying.remove();
    player.animate([{ transform: 'scale(1.22)' }, { transform: 'scale(0.96)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
  };
}
