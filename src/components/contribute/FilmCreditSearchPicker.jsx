import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { searchFilmsWithContext } from '../../lib/filmContributionMatch';

const ROLE_OPTIONS = [
  { value: 'actor', label: 'Actor / Cast' },
  { value: 'director', label: 'Director' },
  { value: 'producer', label: 'Producer' },
  { value: 'writer', label: 'Writer' },
  { value: 'cinematographer', label: 'Cinematographer' },
  { value: 'editor', label: 'Editor' },
];

/**
 * Interactive MuviDB film search picker for person submissions.
 * Lets contributors distinguish same-title films by poster, year, release type, director & cast,
 * while falling back cleanly to unlisted free-text titles when a film isn't in the catalogue yet.
 */
export default function FilmCreditSearchPicker({
  linkedFilms = [],
  onLinkedFilmsChange,
  unlistedText = '',
  onUnlistedTextChange,
  defaultRole = 'actor',
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      const hits = await searchFilmsWithContext(clean, { limit: 8 });
      if (!cancelled) {
        setResults(hits);
        setSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const isSelected = (id) => linkedFilms.some((f) => f.id === id);

  const addFilm = (film) => {
    if (isSelected(film.id)) return;
    onLinkedFilmsChange([
      ...linkedFilms,
      {
        id: film.id,
        title: film.title,
        slug: film.slug || null,
        year: film.year || null,
        poster_url: film.poster_url || null,
        release_type: film.release_type || null,
        role: defaultRole || 'actor',
        character_name: '',
      },
    ]);
    setQuery('');
    setResults([]);
  };

  const removeFilm = (id) => {
    onLinkedFilmsChange(linkedFilms.filter((f) => f.id !== id));
  };

  const updateFilmRole = (id, role) => {
    onLinkedFilmsChange(
      linkedFilms.map((f) => (f.id === id ? { ...f, role } : f))
    );
  };

  const addUnlisted = () => {
    const title = query.trim();
    if (!title) return;
    const existing = String(unlistedText || '')
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.some((s) => s.toLowerCase() === title.toLowerCase())) {
      onUnlistedTextChange([...existing, title].join(', '));
    }
    setQuery('');
    setResults([]);
  };

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Icon
          icon={searching ? 'svg-spinners:ring-resize' : 'solar:magnifer-linear'}
          width="16"
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search MuviDB films (e.g. Chasing Shadows)…"
          className="w-full bg-surface-2 border border-border text-text-primary rounded-xl pl-10 pr-4 py-2.5 text-sm focus:border-brand focus:outline-none placeholder-text-muted transition-all"
        />
      </div>

      {/* Live disambiguated results */}
      {query.trim().length >= 2 && (
        <div className="rounded-xl border border-border bg-surface-2/95 overflow-hidden divide-y divide-border/50 max-h-64 overflow-y-auto shadow-lg">
          {results.length > 0 ? (
            <>
              {results.length > 1 && (
                <div className="px-3 py-1.5 bg-amber-500/10 text-amber-400 text-[10px] font-bold flex items-center gap-1.5">
                  <Icon icon="solar:info-circle-bold" width="13" />
                  {results.length} matches found — pick the exact title & year below
                </div>
              )}
              {results.map((film) => {
                const picked = isSelected(film.id);
                const contextBits = [
                  film.directors?.length ? `Dir: ${film.directors.slice(0, 2).join(', ')}` : null,
                  film.topCast?.length ? `Cast: ${film.topCast.slice(0, 3).join(', ')}` : null,
                ].filter(Boolean);

                return (
                  <button
                    key={film.id}
                    type="button"
                    disabled={picked}
                    onClick={() => addFilm(film)}
                    className={`w-full flex items-center gap-3 p-2.5 text-left transition-colors ${
                      picked ? 'opacity-50 cursor-default bg-brand/5' : 'hover:bg-surface-3 cursor-pointer'
                    }`}
                  >
                    {film.poster_url ? (
                      <img
                        src={film.poster_url}
                        alt=""
                        className="w-9 h-12 rounded-md object-cover border border-border flex-shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-12 rounded-md bg-surface border border-border flex items-center justify-center text-text-muted flex-shrink-0">
                        <Icon icon="solar:clapperboard-play-linear" width="16" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-text-primary truncate">{film.title}</span>
                        {film.year && (
                          <span className="text-[11px] font-semibold text-brand">({film.year})</span>
                        )}
                        {film.release_type && (
                          <span className="px-1.5 py-0.5 rounded bg-surface border border-border text-[9px] font-bold uppercase text-text-muted">
                            {film.release_type}
                          </span>
                        )}
                      </div>
                      {contextBits.length > 0 ? (
                        <p className="text-[11px] text-text-muted truncate mt-0.5">{contextBits.join(' · ')}</p>
                      ) : film.synopsis ? (
                        <p className="text-[11px] text-text-muted truncate mt-0.5">{film.synopsis}</p>
                      ) : null}
                    </div>
                    <span className="text-[10px] font-bold text-brand flex-shrink-0">
                      {picked ? 'Added ✓' : '+ Select'}
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={addUnlisted}
                className="w-full px-3 py-2 text-left text-[11px] font-semibold text-text-muted hover:text-text-primary hover:bg-surface-3 transition-colors flex items-center gap-1.5"
              >
                <Icon icon="solar:add-circle-linear" width="14" />
                None of these — add “{query.trim()}” as unlisted title
              </button>
            </>
          ) : !searching ? (
            <button
              type="button"
              onClick={addUnlisted}
              className="w-full px-3 py-2.5 text-left text-xs font-semibold text-text-secondary hover:bg-surface-3 transition-colors flex items-center justify-between gap-2"
            >
              <span>No match for “{query.trim()}” in catalogue yet</span>
              <span className="text-brand font-bold">+ Add unlisted title</span>
            </button>
          ) : null}
        </div>
      )}

      {/* Selected matched films */}
      {linkedFilms.length > 0 && (
        <div className="space-y-1.5">
          {linkedFilms.map((film) => (
            <div
              key={film.id}
              className="flex items-center gap-2.5 rounded-xl border border-brand/30 bg-brand/5 px-3 py-2"
            >
              {film.poster_url ? (
                <img src={film.poster_url} alt="" className="w-7 h-10 rounded object-cover flex-shrink-0" />
              ) : (
                <Icon icon="solar:clapperboard-play-bold" className="text-brand flex-shrink-0" width="18" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-text-primary truncate">
                  {film.title} {film.year ? <span className="text-text-muted font-normal">({film.year})</span> : null}
                </p>
                {film.release_type && (
                  <p className="text-[10px] uppercase tracking-wide text-text-muted">{film.release_type}</p>
                )}
              </div>
              <select
                value={film.role || 'actor'}
                onChange={(e) => updateFilmRole(film.id, e.target.value)}
                className="bg-surface border border-border rounded-lg px-2 py-1 text-[11px] font-semibold text-text-primary outline-none"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => removeFilm(film.id)}
                className="text-text-muted hover:text-red-500 p-1"
                aria-label={`Remove ${film.title}`}
              >
                <Icon icon="solar:close-circle-bold" width="16" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Unlisted titles (editable fallback) */}
      <input
        type="text"
        value={unlistedText}
        onChange={(e) => onUnlistedTextChange(e.target.value)}
        placeholder="Or type unlisted titles (comma-separated, optional)"
        className="w-full bg-surface-2/60 border border-border/70 text-text-primary rounded-xl px-3.5 py-2 text-xs focus:border-brand focus:outline-none placeholder-text-muted transition-all"
      />
    </div>
  );
}
