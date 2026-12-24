import { startTransition, useEffect, useState } from 'react';
import { effects } from './effects';

/** Routage par hash (#/playlists/3) : fonctionne sans config sur GitHub Pages. */
export type Route = { name: 'now' } | { name: 'playlists' } | { name: 'favorites' } | { name: 'playlist'; id: number };

function parse(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'playlists' && parts[1] && Number.isInteger(Number(parts[1]))) {
    return { name: 'playlist', id: Number(parts[1]) };
  }
  if (parts[0] === 'playlists') return { name: parts[1] === 'favoris' ? 'favorites' : 'playlists' };
  return { name: 'now' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'now':
      return '#/';
    case 'playlists':
      return '#/playlists';
    case 'favorites':
      return '#/playlists/favoris';
    case 'playlist':
      return `#/playlists/${route.id}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = href(route);
}

/** Pour savoir dans quel sens on se déplace. */
const depth: Record<Route['name'], number> = { now: 0, playlists: 1, favorites: 2, playlist: 2 };

interface Location {
  route: Route;
  /** Le sens du déplacement qui a mené ici. Vide au chargement, ou si rien ne doit bouger. */
  move: 'forward' | 'back' | '';
}

export function useLocation(): Location {
  const [location, setLocation] = useState<Location>(() => ({ route: parse(window.location.hash), move: '' }));
  useEffect(() => {
    let from = parse(window.location.hash);
    const onChange = () => {
      const route = parse(window.location.hash);
      const move = depth[route.name] < depth[from.name] ? 'back' : 'forward';
      from = route;
      if (effects.calm) setLocation({ route, move: '' });
      else startTransition(() => setLocation({ route, move })); // pour que les pochettes voyagent (<ViewTransition>)
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return location;
}
