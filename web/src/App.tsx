import { Server } from 'lucide-react';
import { useEffect } from 'react';
import { Backdrop } from './components/Backdrop';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistPickerProvider } from './components/PlaylistPicker';
import { Logo, Sidebar } from './components/Sidebar';
import { SoundWaves } from './components/SoundWaves';
import { EmptyState, Spinner } from './components/ui';
import { useAuth } from './lib/auth';
import { useRoute } from './lib/router';
import { StoreProvider, useStore } from './lib/store';
import { NowPlayingPage } from './pages/NowPlayingPage';
import { PlaylistPage } from './pages/PlaylistPage';
import { PlaylistsPage } from './pages/PlaylistsPage';

export function App() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="splash">
        <Spinner size={32} />
      </div>
    );
  }
  if (!user) return <LoginPage />;
  return (
    <StoreProvider>
      <PlaylistPickerProvider>
        <Shell />
      </PlaylistPickerProvider>
    </StoreProvider>
  );
}

function Shell() {
  const route = useRoute();
  const { guilds, guild, player } = useStore();
  const track = player?.current?.track;
  const title = track?.title;
  const paused = player?.status === 'paused';

  useEffect(() => {
    document.title = title ? `${paused ? '⏸' : '▶'} ${title}` : 'ZOBZIK';
    return () => {
      document.title = 'ZOBZIK';
    };
  }, [title, paused]);

  let content;
  if (!guilds) {
    content = (
      <div className="page center-pad">
        <Spinner size={28} />
      </div>
    );
  } else if (!guild) {
    content = (
      <div className="page">
        <EmptyState icon={<Server size={28} />} title="Aucun serveur en commun">
          Le bot n’est sur aucun de tes serveurs Discord. Demande à un admin de l’inviter avec le lien d’installation.
        </EmptyState>
      </div>
    );
  } else {
    switch (route.name) {
      case 'now':
        content = <NowPlayingPage />;
        break;
      case 'playlists':
        content = <PlaylistsPage />;
        break;
      case 'playlist':
        content = <PlaylistPage key={route.id} id={route.id} />;
        break;
    }
  }

  return (
    <div className="app">
      <Backdrop src={(route.name === 'now' && track?.thumbnail) || null} />
      <SoundWaves playing={player?.status === 'playing'} />
      <Sidebar route={route} />
      <main className="main">{content}</main>
      <PlayerBar />
    </div>
  );
}

function LoginPage() {
  const { login, error } = useAuth();
  return (
    <div className="login">
      <div className="login-dunes" aria-hidden />
      <div className="login-card">
        <Logo />
        <h1 className="login-title">La playlist du serveur, à plusieurs.</h1>
        <p className="muted">
          Ajoute des sons depuis YouTube, gère la file d’attente et les playlists partagées. Le bot joue tout dans ton salon vocal.
        </p>
        <button className="btn discord" onClick={() => void login()}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
          </svg>
          Se connecter avec Discord
        </button>
        {error && <p className="form-error">{error}</p>}
      </div>
    </div>
  );
}
