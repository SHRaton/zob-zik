import { Link2, Search, X } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { looksLikeUrl } from '../lib/format';
import { errorMessage } from '../lib/toast';
import type { ResolveResult, TrackInfo } from '../lib/types';
import { Spinner } from './ui';

export type SearchOutcome =
  | { type: 'search'; query: string; tracks: TrackInfo[] }
  | { type: 'link'; result: ResolveResult };

/** Champ unique : colle un lien (vidéo / playlist) ou tape une recherche. */
export function SearchBox({
  initialQuery = '',
  onStart,
  onResult,
  placeholder = 'Colle un lien YouTube ou cherche un titre…',
  autoFocus,
}: {
  /** Recherche lancée d'office à l'ouverture. */
  initialQuery?: string;
  /** Recherche partie : les résultats arrivent. */
  onStart?: () => void;
  onResult: (outcome: SearchOutcome | null) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLink = looksLikeUrl(value);

  async function search() {
    const q = value.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    onStart?.();
    try {
      if (looksLikeUrl(q)) {
        onResult({ type: 'link', result: await api<ResolveResult>('/resolve', { body: { url: q } }) });
      } else {
        onResult({ type: 'search', query: q, tracks: await api<TrackInfo[]>(`/search?q=${encodeURIComponent(q)}`) });
      }
    } catch (err) {
      setError(errorMessage(err));
      onResult(null);
    } finally {
      setLoading(false);
    }
  }

  const searchAtOnce = useEffectEvent(search);
  useEffect(() => void searchAtOnce(), []);

  function submit(e: FormEvent) {
    e.preventDefault();
    void search();
  }

  return (
    <form className="search-box" onSubmit={submit} role="search">
      <div className="search-field">
        {isLink ? <Link2 size={18} className="muted" /> : <Search size={18} className="muted" />}
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          aria-label="Lien ou recherche"
        />
        {!value && !autoFocus && <kbd aria-hidden>/</kbd>}
        {value && !loading && (
          <button
            type="button"
            className="icon-btn small"
            aria-label="Effacer"
            onClick={() => {
              setValue('');
              setError(null);
              onResult(null);
            }}
          >
            <X size={16} />
          </button>
        )}
        <button className="btn primary" disabled={loading || !value.trim()}>
          {loading ? <Spinner size={16} /> : isLink ? 'Charger' : 'Rechercher'}
        </button>
      </div>
      {loading && isLink && <p className="muted hint">Analyse du lien… (une grosse playlist peut prendre quelques secondes)</p>}
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
