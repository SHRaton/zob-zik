import { ChevronsUpDown, Disc3, Heart, ListMusic, LogOut, Search } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { href, type Route } from '../lib/router';
import { useStore } from '../lib/store';
import { AvatarStack } from './Presence';
import { Avatar } from './ui';

const nav: { route: Route; label: string; icon: typeof Disc3; match: Route['name'][] }[] = [
  { route: { name: 'now' }, label: 'En cours', icon: Disc3, match: ['now'] },
  { route: { name: 'search' }, label: 'Ajouter', icon: Search, match: ['search'] },
  { route: { name: 'playlists' }, label: 'Playlists', icon: ListMusic, match: ['playlists', 'playlist'] },
  { route: { name: 'favorites' }, label: 'Favoris', icon: Heart, match: ['favorites'] },
];

export function Logo() {
  return (
    <div className="logo">
      <span className="logo-mark" aria-hidden>
        <span />
      </span>
      <span className="logo-text">ZOBZIK</span>
    </div>
  );
}

export function Sidebar({ route }: { route: Route }) {
  const { user, logout } = useAuth();
  const { guilds, guild, selectGuild, player, socketConnected, presence } = useStore();

  return (
    <aside className="sidebar">
      <Logo />

      <div className="guild-select">
        {guild?.iconUrl ? (
          <img src={guild.iconUrl} alt="" className="guild-icon" />
        ) : (
          <span className="guild-icon guild-icon-empty">{guild?.name.slice(0, 1) ?? '?'}</span>
        )}
        <select value={guild?.id ?? ''} onChange={(e) => selectGuild(e.target.value)} aria-label="Serveur Discord">
          {guilds?.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <ChevronsUpDown size={16} className="muted" />
      </div>

      <nav className="nav">
        {nav.map((item) => {
          const Icon = item.icon;
          const active = item.match.includes(route.name);
          return (
            <a key={item.label} href={href(item.route)} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
              <Icon size={18} />
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>

      {presence.viewers.length > 0 && (
        <div className="sidebar-presence" title={presence.viewers.map((u) => u.name).join(', ')}>
          <AvatarStack users={presence.viewers} max={5} size={24} />
          <span className="muted small">{presence.viewers.length} sur le site</span>
        </div>
      )}

      <div className="sidebar-status">
        <span className={`dot ${socketConnected ? (player?.connected ? 'live' : 'ok') : 'off'}`} />
        <span className="muted">
          {!socketConnected
            ? 'Hors ligne'
            : player?.connected
              ? `🔊 ${player.voiceChannel?.name ?? 'Salon vocal'}`
              : 'Bot en attente'}
        </span>
      </div>

      {user && (
        <div className="sidebar-user">
          <Avatar user={user} size={32} />
          <span className="sidebar-user-name">{user.name}</span>
          <button className="icon-btn" onClick={logout} title="Se déconnecter" aria-label="Se déconnecter">
            <LogOut size={16} />
          </button>
        </div>
      )}
    </aside>
  );
}
