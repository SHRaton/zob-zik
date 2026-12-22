export interface TrackInfo {
  url: string;
  title: string;
  author: string;
  /** Durée en secondes (0 si inconnue / live). */
  duration: number;
  thumbnail: string | null;
}

export interface UserRef {
  id: string;
  name: string;
  avatarUrl: string;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function avatarUrl(id: string, avatarHash: string | null | undefined): string {
  if (avatarHash) {
    const ext = avatarHash.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${id}/${avatarHash}.${ext}?size=128`;
  }
  const index = Number((BigInt(id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}
