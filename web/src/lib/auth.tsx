import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, getToken, setToken } from './api';
import type { UserRef } from './types';

const STATE_KEY = 'zz_oauth_state';

/** URL exacte du site (doit être déclarée dans "Redirects" sur le portail Discord). */
export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href;
}

interface AuthValue {
  user: UserRef | null;
  loading: boolean;
  error: string | null;
  login: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserRef | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const oauthError = params.get('error');

    (async () => {
      try {
        if (code || oauthError) {
          window.history.replaceState(null, '', redirectUri() + window.location.hash);
          if (oauthError) throw new Error('Connexion annulée.');
          const expected = sessionStorage.getItem(STATE_KEY);
          sessionStorage.removeItem(STATE_KEY);
          if (!state || state !== expected) throw new Error('Réponse OAuth invalide, réessaie.');
          const res = await api<{ token: string; user: UserRef }>('/auth/callback', {
            body: { code, redirectUri: redirectUri() },
          });
          setToken(res.token);
          setUser(res.user);
        } else if (getToken()) {
          setUser(await api<UserRef>('/me'));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener('zz:logout', onLogout);
    return () => window.removeEventListener('zz:logout', onLogout);
  }, []);

  const login = useCallback(async () => {
    setError(null);
    try {
      const { clientId } = await api<{ clientId: string }>('/auth/config');
      const state = crypto.randomUUID();
      sessionStorage.setItem(STATE_KEY, state);
      const url = new URL('https://discord.com/oauth2/authorize');
      url.search = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        scope: 'identify',
        redirect_uri: redirectUri(),
        state,
        prompt: 'none',
      }).toString();
      window.location.href = url.href;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  return <AuthContext.Provider value={{ user, loading, error, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth hors AuthProvider');
  return ctx;
}
