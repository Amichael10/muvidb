import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import {
  findMatchesForSubmittedTitles,
  searchFilmsWithContext,
} from '../../lib/filmContributionMatch';

const CREDIT_ROLES = [
  { value: 'actor', label: 'Actor' },
  { value: 'director', label: 'Director' },
  { value: 'producer', label: 'Producer' },
  { value: 'writer', label: 'Writer' },
  { value: 'cinematographer', label: 'Cinematographer' },
  { value: 'editor', label: 'Editor' },
];

/**
 * Resolves free-text film titles (e.g. "Chasing shadows") in a `new_person` contribution
 * against `public.films` + `credits`, showing posters, year, release type, directors, cast,
 * and direct film links so admins can immediately tell duplicate titles apart and link real credits.
 */
export default function AdminPersonFilmMatcher({
  rawFilmsText = '',
  prelinkedFilms = [],
  defaultRole = 'actor',
  selectedCredits = [],
  onSelectedCreditsChange,
}) {
  const [groups, setGroups] = useState([]); // [{ query, matches }]
  const [loading, setLoading] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState([]);
  const [searchingManual, setSearchingManual] = useState(false);
  const seededRef = useRef(false);

  // Lookup catalogue matches whenever submitted `films` text changes
  useEffect(() => {
    let cancelled = false;
    const raw = String(rawFilmsText || '').trim();
    if (!raw) {
      setGroups([]);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      const resolved = await findMatchesForSubmittedTitles(raw);
      if (cancelled) return;
      setGroups(resolved);
      setLoading(false);

      // On first resolution only: seed prelinked films + unambiguous single-match hits
      if (!seededRef.current) {
        seededRef.current = true;
        const seeded = [];
        for (const p of Array.isArray(prelinkedFilms) ? prelinkedFilms : []) {
          if (p?.id && !seeded.some((x) => x.filmId === p.id)) {
            seeded.push({
              filmId: p.id,
              title: p.title,
              slug: p.slug || null,
              year: p.year || null,
              poster_url: p.poster_url || null,
              release_type: p.release_type || null,
              role: p.role || defaultRole || 'actor',
              character_name: p.character_name || '',
              prelinked: true,
            });
          }
        }
        for (const g of resolved) {
          if (g.matches.length === 1) {
            const m = g.matches[0];
            if (!seeded.some((x) => x.filmId === m.id)) {
              seeded.push({
                filmId: m.id,
                title: m.title,
                slug: m.slug || null,
                year: m.year || null,
                poster_url: m.poster_url || null,
                release_type: m.release_type || null,
                role: defaultRole || 'actor',
                character_name: '',
                autoMatched: true,
              });
            }
          }
        }
        if (seeded.length && !selectedCredits.length) {
          onSelectedCreditsChange(seeded);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [rawFilmsText]); // eslint-disable-line react-hooks/exhaustive-deps

  // Also seed prelinked films if rawFilmsText was empty
  useEffect(() => {
    if (!rawFilmsText && prelinkedFilms?.length && !seededRef.current) {
      seededRef.current = true;
      onSelectedCreditsChange(
        prelinkedFilms
          .filter((p) => p?.id)
          .map((p) => ({
            filmId: p.id,
            title: p.title,
            slug: p.slug || null,
            year: p.year || null,
            poster_url: p.poster_url || null,
            release_type: p.release_type || null,
            role: p.role || defaultRole || 'actor',
            character_name: p.character_name || '',
            prelinked: true,
          }))
      );
    }
  }, [rawFilmsText, prelinkedFilms]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live manual catalogue search for typo fixes / extra films
  useEffect(() => {
    const clean = manualQuery.trim();
    if (clean.length < 2) {
      setManualResults([]);
      setSearchingManual(false);
      return;
    }
    let cancelled = false;
    setSearchingManual(true);
    const timer = setTimeout(async () => {
      const hits = await searchFilmsWithContext(clean, { limit: 8 });
      if (!cancelled) {
        setManualResults(hits);
        setSearchingManual(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [manualQuery]);

  const selectedMap = new Map(selectedCredits.map((c) => [c.filmId, c]));

  const toggleFilm = (film) => {
    if (selectedMap.has(film.id)) {
      onSelectedCreditsChange(selectedCredits.filter((c) => c.filmId !== film.id));
    } else {
      onSelectedCreditsChange([
        ...selectedCredits,
        {
          filmId: film.id,
          title: film.title,
          slug: film.slug || null,
          year: film.year || null,
          poster_url: film.poster_url || null,
          release_type: film.release_type || null,
          role: defaultRole || 'actor',
          character_name: '',
        },
      ]);
    }
  };

  const updateCreditField = (filmId, patch) => {
    onSelectedCreditsChange(
      selectedCredits.map((c) => (c.filmId === filmId ? { ...c, ...patch } : c))
    );
  };

  const renderFilmCard = (film, { badge } = {}) => {
    const picked = selectedMap.get(film.id);
    const contextParts = [
      film.directors?.length ? `Dir: ${film.directors.slice(0, 2).join(', ')}` : null,
      film.topCast?.length ? `Cast: ${film.topCast.slice(0, 4).join(', ')}` : null,
    ].filter(Boolean);

    return (
      <div
        key={film.id}
        className={`rounded-lg border p-2.5 transition-colors ${
          picked
            ? 'border-brand/60 bg-brand/10'
            : 'border-border/60 bg-surface hover:border-border'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={!!picked}
            onChange={() => toggleFilm(film)}
            className="mt-1 accent-[var(--color-brand,#e11d48)] cursor-pointer"
            title="Link film credit on approve"
          />
          {film.poster_url ? (
            <img
              src={film.poster_url}
              alt=""
              className="w-10 h-14 object-cover rounded border border-border flex-shrink-0"
            />
          ) : (
            <div className="w-10 h-14 rounded bg-surface-2 border border-border flex items-center justify-center text-text-muted flex-shrink-0">
              <Icon icon="solar:clapperboard-play-linear" width="16" />
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="text-xs font-bold text-text-primary">{film.title}</span>
                {film.year && (
                  <span className="text-[11px] font-bold text-brand">({film.year})</span>
                )}
                {film.release_type && (
                  <span className="px-1.5 py-0.5 rounded bg-surface-2 border border-border text-[9px] font-bold uppercase text-text-muted">
                    {film.release_type}
                  </span>
                )}
                {badge && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[9px] font-bold uppercase">
                    {badge}
                  </span>
                )}
              </div>
              <Link
                to={`/films/${film.slug || film.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10px] font-bold text-brand hover:underline inline-flex items-center gap-1 flex-shrink-0"
              >
                Inspect film
                <Icon icon="solar:arrow-right-up-linear" width="12" />
              </Link>
            </div>

            {contextParts.length > 0 ? (
              <p className="text-[11px] text-text-secondary leading-snug">
                {contextParts.join(' · ')}
              </p>
            ) : (
              <p className="text-[11px] text-text-muted italic">No cast/director linked on this title yet</p>
            )}

            {film.synopsis && (
              <p className="text-[10px] text-text-muted line-clamp-1">{film.synopsis}</p>
            )}

            {picked && (
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <select
                  value={picked.role || 'actor'}
                  onChange={(e) => updateCreditField(film.id, { role: e.target.value })}
                  className="bg-surface-2 border border-border rounded px-2 py-1 text-[11px] font-semibold text-text-primary outline-none"
                >
                  {CREDIT_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={picked.character_name || ''}
                  onChange={(e) => updateCreditField(film.id, { character_name: e.target.value })}
                  placeholder="Character name (optional)"
                  className="flex-1 min-w-[140px] bg-surface-2 border border-border rounded px-2.5 py-1 text-[11px] text-text-primary outline-none focus:border-brand"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Deduplicate selected prelinked/manual films not already visible in resolved groups
  const shownIds = new Set(groups.flatMap((g) => g.matches.map((m) => m.id)));
  const extraSelected = selectedCredits.filter((c) => !shownIds.has(c.filmId));

  return (
    <div className="mt-2.5 pt-2.5 border-t border-border/50 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
          <Icon icon="solar:clapperboard-edit-bold" width="13" className="text-brand" />
          Catalogue film matching &amp; disambiguation
        </span>
        {selectedCredits.length > 0 && (
          <span className="text-[10px] font-bold text-emerald-400">
            {selectedCredits.length} film credit{selectedCredits.length > 1 ? 's' : ''} will be created on approve
          </span>
        )}
      </div>

      {loading && (
        <div className="text-[11px] text-text-muted flex items-center gap-1.5 py-1">
          <Icon icon="svg-spinners:ring-resize" width="14" />
          Checking MuviDB catalogue for matching titles…
        </div>
      )}

      {groups.map(({ query, matches }) => {
        const ambiguous = matches.length > 1;
        const groupHasPick = matches.some((m) => selectedMap.has(m.id));
        return (
          <div key={query} className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap text-[11px]">
              {matches.length === 0 ? (
                <span className="px-2 py-0.5 rounded bg-surface border border-border text-text-muted font-semibold">
                  No match in catalogue for “{query}” (will stay in bio note unless linked below)
                </span>
              ) : ambiguous ? (
                <span
                  className={`px-2 py-0.5 rounded font-bold inline-flex items-center gap-1 ${
                    groupHasPick
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  }`}
                >
                  <Icon icon="solar:danger-triangle-bold" width="12" />
                  {matches.length} films match “{query}” — {groupHasPick ? 'selected' : 'pick the right one below'}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                  Matched catalogue title for “{query}”
                </span>
              )}
            </div>

            {matches.length > 0 && (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {matches.map((film) =>
                  renderFilmCard(film, {
                    badge: prelinkedFilms?.some((p) => p.id === film.id) ? 'Contributor picked' : null,
                  })
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Extra manually attached or prelinked films not in text match groups */}
      {extraSelected.length > 0 && (
        <div className="grid gap-1.5 sm:grid-cols-2">
          {extraSelected.map((c) =>
            renderFilmCard(
              {
                id: c.filmId,
                title: c.title,
                slug: c.slug,
                year: c.year,
                poster_url: c.poster_url,
                release_type: c.release_type,
              },
              { badge: c.prelinked ? 'Contributor picked' : 'Added manually' }
            )
          )}
        </div>
      )}

      {/* Manual lookup fallback */}
      <div className="space-y-1.5">
        <div className="relative">
          <Icon
            icon={searchingManual ? 'svg-spinners:ring-resize' : 'solar:magnifer-linear'}
            width="14"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
          />
          <input
            type="text"
            value={manualQuery}
            onChange={(e) => setManualQuery(e.target.value)}
            placeholder="Search MuviDB films to link another credit manually…"
            className="w-full bg-surface border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-text-primary placeholder-text-muted focus:border-brand outline-none"
          />
        </div>
        {manualResults.length > 0 && (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {manualResults.map((film) => renderFilmCard(film))}
          </div>
        )}
      </div>
    </div>
  );
}
