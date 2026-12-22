import { useEffect, useState } from 'react';

/** Routage par hash (#/playlists/3) : fonctionne sans config sur GitHub Pages. */
export type Route =
  | { name: 'now' }
  | { name: 'search' }
  | { name: 'playlists' }
  | { name: 'playlist'; id: number }
  | { name: 'favorites' };

function parse(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'search') return { name: 'search' };
  if (parts[0] === 'favorites') return { name: 'favorites' };
  if (parts[0] === 'playlists' && parts[1] && Number.isInteger(Number(parts[1]))) {
    return { name: 'playlist', id: Number(parts[1]) };
  }
  if (parts[0] === 'playlists') return { name: 'playlists' };
  return { name: 'now' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'now':
      return '#/';
    case 'search':
      return '#/search';
    case 'playlists':
      return '#/playlists';
    case 'playlist':
      return `#/playlists/${route.id}`;
    case 'favorites':
      return '#/favorites';
  }
}

export function navigate(route: Route): void {
  window.location.hash = href(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parse(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
