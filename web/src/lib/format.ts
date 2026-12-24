export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0:00';
  const s = Math.floor(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function formatLongDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')}`;
  return `${m} min`;
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export function formatDate(ts: number): string {
  return dateFmt.format(new Date(ts));
}

/** « 24 déc. », avec l'année seulement si ce n'est pas celle-ci. */
export function formatShortDate(ts: number): string {
  const date = new Date(ts);
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year });
}

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
export function formatRelative(ts: number): string {
  const diff = (ts - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return 'à l’instant';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return formatDate(ts);
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

export function looksLikeUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

/** Même logique que le serveur : l'ID YouTube quand c'est possible, sinon l'URL normalisée. */
export function trackKey(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return `yt:${u.pathname.slice(1)}`;
    if (host === 'youtube.com') {
      const v = u.searchParams.get('v');
      if (v) return `yt:${v}`;
      const m = u.pathname.match(/^\/(shorts|live|embed)\/([\w-]+)/);
      if (m) return `yt:${m[2]}`;
    }
    return `${host}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return url;
  }
}

export function shuffled<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function addResultMessage(added: number, skipped: number, target?: string): string {
  const where = target ? ` à « ${target} »` : '';
  if (added === 0) return skipped > 1 ? `Ces ${skipped} titres sont déjà dans la playlist` : 'Ce titre est déjà dans la playlist';
  const base = added > 1 ? `${added} titres ajoutés${where}` : `1 titre ajouté${where}`;
  return skipped > 0 ? `${base} (${skipped} doublon${skipped > 1 ? 's' : ''} ignoré${skipped > 1 ? 's' : ''})` : base;
}
