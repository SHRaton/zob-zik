import { looksLikeUrl, trackKey } from './format';
import type { TrackInfo } from './types';

/** « Étienne » donne « etienne ». */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('œ', 'oe').replaceAll('æ', 'ae');
}

/** Sans rien d'autre que les lettres et les chiffres : « AC/DC » donne « acdc », « Don't » donne « dont ». */
function letters(text: string): string {
  return plain(text).replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Cherche dans une liste de titres, par nom ou par artiste. Les accents, la ponctuation et l'ordre des mots ne
 * comptent pas. Un lien collé retrouve la même vidéo.
 */
export function findTracks<T extends TrackInfo>(tracks: T[], query: string): T[] {
  if (looksLikeUrl(query)) {
    const key = trackKey(query.trim());
    return tracks.filter((t) => trackKey(t.url) === key);
  }
  const words = query.split(/\s+/).map(letters);
  return tracks.filter((t) => {
    const text = `${letters(t.title)} ${letters(t.author)}`;
    return words.every((word) => text.includes(word));
  });
}

/** Ces mots changent d'une vidéo à l'autre, pour une même chanson. */
const VIDEO_WORDS = new Set(
  'official officiel officielle music video clip audio lyric lyrics paroles visualizer visualiser hd hq 4k mv vevo topic feat ft featuring'.split(' '),
);

function songWords(text: string): string {
  const words = plain(text).replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u);
  return [...new Set(words)].filter((word) => word && !VIDEO_WORDS.has(word)).sort().join(' ');
}

/**
 * Les noms sous lesquels on reconnaît une chanson, quelle que soit la vidéo : « Nightcall » de Kavinsky et
 * « Kavinsky - Nightcall (Official Audio) » en ont un en commun.
 */
export function songNames({ title, author }: TrackInfo): string[] {
  return [songWords(title), songWords(`${author} ${title}`)].filter(Boolean);
}
