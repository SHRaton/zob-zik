import NumberFlow from '@number-flow/react';
import { Check, ChevronsUpDown, Disc3, ListMusic, LogOut, Sparkles } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useAuth } from '../lib/auth';
import { effects, useEffects, type EffectsMode } from '../lib/effects';
import { useSoundMotion } from '../lib/frame';
import { href, type Route } from '../lib/router';
import { sound } from '../lib/sound';
import { useStore } from '../lib/store';
import { AvatarStack } from './Presence';
import { Menu } from './TrackActions';
import { Avatar } from './ui';

const nav: { route: Route; label: string; icon: typeof Disc3; match: Route['name'][] }[] = [
  { route: { name: 'now' }, label: 'En cours', icon: Disc3, match: ['now'] },
  { route: { name: 'playlists' }, label: 'Playlists', icon: ListMusic, match: ['playlists', 'playlist', 'favorites'] },
];

const effectModes: { mode: EffectsMode; label: string; hint: string }[] = [
  { mode: 'auto', label: 'Automatiques', hint: 'En pause dès que tu passes sur un jeu ou une autre fenêtre' },
  { mode: 'always', label: 'Toujours actifs', hint: 'Même quand tu regardes ailleurs' },
  { mode: 'light', label: 'Légers', hint: 'Presque rien ne bouge, pour les petits PC' },
];

export function Logo() {
  const eye = useSoundMotion<HTMLSpanElement>((el) => {
    el.style.transform = `scale(${1 + 0.7 * sound.bass})`;
  });
  return (
    <div className="logo">
      <span className="logo-mark" aria-hidden>
        <span ref={eye} />
      </span>
      <span className="logo-text">ZOBZIK</span>
    </div>
  );
}

export function Sidebar({ route }: { route: Route }) {
  const { user, logout } = useAuth();
  const { guilds, guild, selectGuild, player, socketConnected, presence } = useStore();
  const { mode } = useEffects();
  const activeIndex = nav.findIndex((item) => item.match.includes(route.name));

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

      <nav className="nav" style={{ '--active': activeIndex } as CSSProperties}>
        {nav.map((item, i) => {
          const Icon = item.icon;
          const active = i === activeIndex;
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
          <NumberFlow className="muted small" value={presence.viewers.length} suffix=" sur le site" />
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
          <Menu
            label="Effets visuels"
            icon={<Sparkles size={16} />}
            items={effectModes.map((m) => ({
              ...m,
              checked: m.mode === mode,
              icon: <Check size={16} className="menu-check" />,
              onClick: () => effects.setMode(m.mode),
            }))}
          />
          <button className="icon-btn" onClick={logout} title="Se déconnecter" aria-label="Se déconnecter">
            <LogOut size={16} />
          </button>
        </div>
      )}
    </aside>
  );
}
