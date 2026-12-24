import type { PlaylistDetail, PlaylistSummary } from './types';

/** Playlists déjà vues : de quoi afficher une page tout de suite, pendant que le bot envoie la version à jour. */
const lists = new Map<string, PlaylistSummary[]>();
const details = new Map<number, PlaylistDetail>();

export const seen = {
  list: (guildId: string | undefined) => (guildId && lists.get(guildId)) || null,
  keepList: (guildId: string, list: PlaylistSummary[]) => void lists.set(guildId, list),
  /** À défaut de l'avoir déjà ouverte : ce que sa carte en montrait, sans ses titres. */
  playlist: (guildId: string | undefined, id: number): PlaylistDetail | null => {
    const summary = seen.list(guildId)?.find((p) => p.id === id);
    return details.get(id) ?? (summary ? { ...summary, tracks: [] } : null);
  },
  keepPlaylist: (playlist: PlaylistDetail) => void details.set(playlist.id, playlist),
};
