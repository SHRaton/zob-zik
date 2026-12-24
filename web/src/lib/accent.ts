import { onFrame, wake } from './frame';

/**
 * La couleur du site suit la pochette. On n'en garde que la teinte : la clarté reste celle du sable d'origine,
 * pour que les textes soient toujours lisibles. (a et b : le plan des teintes d'OKLab, voir « --tint-a » dans styles.css.)
 */
interface Tint {
  a: number;
  b: number;
}

const SAND: Tint = { a: 0.0078, b: 0.0727 };
/** Ni grise, ni criarde. */
const MIN_CHROMA = 0.06;
const MAX_CHROMA = 0.11;

let wanted: string | null = null;
let target = SAND;
/** Teinte affichée par les dessins, qui rejoint `target` en douceur. */
const shown = { ...SAND };

export function followCover(src: string | null): void {
  wanted = src;
  if (!src) return apply(SAND);
  const image = new Image();
  image.crossOrigin = 'anonymous'; // sans quoi le navigateur interdit de lire ses couleurs
  image.referrerPolicy = 'no-referrer';
  image.src = src;
  void image
    .decode()
    .then(() => dominantTint(image))
    .catch(() => SAND)
    .then((tint) => wanted === src && apply(tint));
}

function apply(tint: Tint): void {
  target = tint;
  const { style } = document.documentElement;
  style.setProperty('--tint-a', tint.a.toFixed(4));
  style.setProperty('--tint-b', tint.b.toFixed(4));
  wake();
}

onFrame((elapsed) => {
  const step = Math.min(1, elapsed * 3);
  shown.a += (target.a - shown.a) * step;
  shown.b += (target.b - shown.b) * step;
});

/** Couleur d'accent du moment, pour dessiner. */
export function accent(alpha: number, lightness = 0.815): string {
  return `oklab(${lightness} ${shown.a.toFixed(4)} ${shown.b.toFixed(4)} / ${alpha.toFixed(3)})`;
}

const SIZE = 32;
const FAMILIES = 24;

/** Range les pixels par famille de teintes, les plus colorés pesant le plus lourd, et garde la plus présente. */
function dominantTint(image: HTMLImageElement): Tint {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);

  const families = Array.from({ length: FAMILIES }, () => ({ weight: 0, a: 0, b: 0 }));
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const { a, b } = toOklab(data[i]!, data[i + 1]!, data[i + 2]!);
    const weight = a * a + b * b;
    const family = families[Math.floor((Math.atan2(b, a) / (2 * Math.PI) + 1) * FAMILIES) % FAMILIES]!;
    family.weight += weight;
    family.a += a * weight;
    family.b += b * weight;
    total += weight;
  }
  if (total / SIZE ** 2 < 0.0006) return SAND; // pochette en noir et blanc

  const around = (i: number) => [i - 1, i, i + 1].map((j) => families[(j + FAMILIES) % FAMILIES]!);
  const score = (i: number) => around(i).reduce((sum, f) => sum + f.weight, families[i]!.weight);
  const best = families.reduce((winner, _, i) => (score(i) > score(winner) ? i : winner), 0);
  const group = around(best);
  const weight = group.reduce((sum, f) => sum + f.weight, 0);
  // Un quart de sable dans chaque couleur : le site garde son air de désert.
  const a = (0.75 * group.reduce((sum, f) => sum + f.a, 0)) / weight + 0.25 * SAND.a;
  const b = (0.75 * group.reduce((sum, f) => sum + f.b, 0)) / weight + 0.25 * SAND.b;
  const chroma = Math.hypot(a, b);
  const scale = Math.min(MAX_CHROMA, Math.max(MIN_CHROMA, chroma)) / chroma;
  return { a: a * scale, b: b * scale };
}

function toOklab(red: number, green: number, blue: number): Tint {
  const linear = (value: number) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const r = linear(red);
  const g = linear(green);
  const b = linear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}
