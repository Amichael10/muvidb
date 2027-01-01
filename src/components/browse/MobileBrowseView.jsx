import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import ImageWithFallback from '../ui/ImageWithFallback';
import { formatFilmTitle } from '../../utils/format';
import { getFilmPoster } from '../../lib/filmImages';
import { formatViewCount } from '../../utils/youtube';

const QUICK_SORT = [
  { value: 'views', label: 'Most Viewed' },
  { value: 'newest', label: 'Newest' },
  { value: 'rating', label: 'Top Rated' },
  { value: 'title', label: 'A → Z' },
];

export default function MobileBrowseView({
  activeTab = 'movie',
  onTypeSwitch,
  films = [],
  totalCount = 0,
  loading = false,
  searchQuery = '',
  setSearchQuery,
  dbGenres = [],
  dbCountries = [],
  platforms = [],
  yearOptions = [],
  nfvcbRatings = [],
  selectedGenres = [],
  selectedCountries = [],
  selectedPlatform = '',
  setSelectedPlatform,
  selectedYear = '',
  setSelectedYear,
  selectedRatings = [],
  sortBy = 'views',
  setSortBy,
  toggleGenre,
  toggleCountry,
  toggleRating,
  clearAll,
  resetPage,
  currentPage = 1,
  totalPages = 1,
  goToPage,
}) {
  const [filterOpen, setFilterOpen] = useState(false);

  const activeFilterCount =
    selectedGenres.length +
    selectedCountries.length +
    (selectedPlatform ? 1 : 0) +
    (selectedYear ? 1 : 0) +
    selectedRatings.length;

  const isYoutube = selectedPlatform === 'youtube';

  return (
    <div className="md:hidden w-full bg-bg text-text-primary pb-28">
      {/* Compact Header */}
      <div className="px-4 pt-5 pb-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-brand">Catalogue</p>
          <h1 className="font-heading text-2xl font-black tracking-tight mt-0.5">
            {activeTab === 'series' ? 'TV Shows' : 'Movies'}
          </h1>
          <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
            {(totalCount || films.length).toLocaleString()} titles
          </p>
        </div>
        <Link
          to="/submit/film"
          className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-tile text-[11px] font-bold text-brand active:scale-95 transition-transform"
        >
          <Icon icon="solar:add-circle-bold" width="15" />
          <span>Submit</span>
        </Link>
      </div>

      {/* Sticky Liquid Glass Controls Bar */}
      <div className="sticky top-[72px] z-30 liquid-glass-bar px-3.5 py-2.5 space-y-2.5">
        {/* Segmented Switch + Search + Filter Trigger */}
        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-full liquid-glass-pill shrink-0">
            <button
              type="button"
              onClick={() => onTypeSwitch?.('movie')}
              className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                activeTab === 'movie' ? 'liquid-glass-active text-text-primary' : 'text-text-muted'
              }`}
            >
              Movies
            </button>
            <button
              type="button"
              onClick={() => onTypeSwitch?.('series')}
              className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                activeTab === 'series' ? 'liquid-glass-active text-text-primary' : 'text-text-muted'
              }`}
            >
              Series
            </button>
          </div>

          <div className="relative flex-1 min-w-0">
            <Icon
              icon="solar:magnifer-linear"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
              width="14"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                resetPage?.();
                setSearchQuery(e.target.value);
              }}
              placeholder={activeTab === 'series' ? 'Search shows...' : 'Search films...'}
              className="w-full h-9 pl-8 pr-7 rounded-full liquid-glass-tile text-xs text-text-primary placeholder:text-text-muted outline-none focus:ring-2 focus:ring-brand/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  resetPage?.();
                  setSearchQuery('');
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted"
              >
                <Icon icon="solar:close-circle-bold" width="14" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            aria-label="Open filters"
            className={`relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer ${
              activeFilterCount > 0 ? 'bg-brand text-white shadow-md shadow-brand/30' : 'liquid-glass-tile text-text-primary'
            }`}
          >
            <Icon icon="solar:tuning-2-linear" width="17" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-text-primary text-bg text-[9px] font-black flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Horizontal Quick Genre Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          <button
            type="button"
            onClick={clearAll}
            className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
              activeFilterCount === 0
                ? 'liquid-glass-active text-text-primary'
                : 'liquid-glass-tile text-text-secondary'
            }`}
          >
            All
          </button>
          {dbGenres.slice(0, 12).map((g) => {
            const active = selectedGenres.includes(g);
            return (
              <button
                key={g}
                type="button"
                onClick={() => toggleGenre(g)}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold transition active:scale-95 cursor-pointer ${
                  active ? 'bg-brand text-white shadow-sm shadow-brand/30' : 'liquid-glass-tile text-text-secondary'
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>
      </div>

      {/* Poster Grid */}
      <div className="px-3.5 pt-4">
        {loading ? (
          <div className={`grid gap-2.5 ${isYoutube ? 'grid-cols-1' : 'grid-cols-3'}`}>
            {Array.from({ length: isYoutube ? 6 : 12 }).map((_, i) => (
              <div
                key={i}
                className={`${isYoutube ? 'aspect-video' : 'aspect-[2/3]'} rounded-2xl bg-surface-2 animate-pulse`}
              />
            ))}
          </div>
        ) : films.length > 0 ? (
          <>
            <div className={`grid gap-x-2.5 gap-y-4 ${isYoutube ? 'grid-cols-1' : 'grid-cols-3'}`}>
              {films.map((film) => {
                const score =
                  film.imdb_rating > 0
                    ? Number(film.imdb_rating).toFixed(1)
                    : film.tmdb_rating > 0
                      ? Number(film.tmdb_rating).toFixed(1)
                      : film.audience_rating > 0
                        ? Number(film.audience_rating).toFixed(1)
                        : null;
                return (
                  <Link
                    key={film.id}
                    to={`/films/${film.slug || film.id}`}
                    className="space-y-1.5 active:scale-[0.97] transition-transform block"
                  >
                    <div
                      className={`relative w-full ${
                        isYoutube ? 'aspect-video' : 'aspect-[2/3]'
                      } rounded-2xl overflow-hidden bg-surface-2 shadow-sm`}
                    >
                      <ImageWithFallback
                        src={isYoutube ? film.backdrop_url || getFilmPoster(film) : getFilmPoster(film)}
                        alt={formatFilmTitle(film.title)}
                        fallbackType="film"
                        name={formatFilmTitle(film.title)}
                        className="w-full h-full object-cover"
                        width={isYoutube ? 480 : 240}
                      />
                      {score && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full liquid-glass-overlay text-[9px] font-black text-amber-300 leading-none">
                          ★ {score}
                        </span>
                      )}
                      {isYoutube && film.view_count > 0 && (
                        <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-full liquid-glass-overlay text-[9px] font-black text-white leading-none">
                          {formatViewCount(film.view_count)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-bold text-text-primary line-clamp-1 leading-tight">
                      {formatFilmTitle(film.title)}
                    </p>
                    <p className="text-[9px] text-text-muted line-clamp-1 -mt-1">
                      {[film.year, film.genres?.[0]].filter(Boolean).join(' · ')}
                    </p>
                  </Link>
                );
              })}
            </div>

            {/* Compact Pagination */}
            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => goToPage(currentPage - 1)}
                  className="px-4 py-2.5 rounded-full liquid-glass-tile text-xs font-bold text-text-primary disabled:opacity-35 cursor-pointer"
                >
                  Prev
                </button>
                <span className="text-xs font-bold text-text-muted tabular-nums">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => goToPage(currentPage + 1)}
                  className="px-4 py-2.5 rounded-full liquid-glass-tile text-xs font-bold text-text-primary disabled:opacity-35 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-3xl liquid-glass p-10 text-center space-y-4 mt-4">
            <p className="text-sm font-bold text-text-primary">No matching titles found</p>
            <button
              type="button"
              onClick={clearAll}
              className="px-6 py-2.5 rounded-full bg-brand text-white text-xs font-black cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Liquid Glass Filter Bottom Sheet */}
      {filterOpen && (
        <div className="fixed inset-0 z-[150] md:hidden animate-in fade-in duration-200">
          <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => setFilterOpen(false)} />
          <div className="absolute bottom-0 left-0 right-0 max-h-[84dvh] liquid-glass-sheet border-b-0 rounded-t-[30px] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
            <div className="px-5 pt-3 pb-3 border-b border-border/60 shrink-0">
              <div className="w-10 h-1 bg-text-muted/40 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between">
                <h2 className="font-heading font-black text-lg text-text-primary">Filter &amp; Sort</h2>
                <button
                  type="button"
                  onClick={() => setFilterOpen(false)}
                  aria-label="Close filters"
                  className="w-9 h-9 rounded-full liquid-glass-tile flex items-center justify-center text-text-primary cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-text-muted">Sort By</p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_SORT.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        resetPage?.();
                        setSortBy(opt.value);
                      }}
                      className={`px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer ${
                        sortBy === opt.value ? 'bg-brand text-white' : 'liquid-glass-tile text-text-secondary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-text-muted">Platform</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetPage?.();
                      setSelectedPlatform('');
                    }}
                    className={`px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer ${
                      !selectedPlatform ? 'liquid-glass-active text-text-primary' : 'liquid-glass-tile text-text-secondary'
                    }`}
                  >
                    All Platforms
                  </button>
                  {platforms.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        resetPage?.();
                        setSelectedPlatform(p.id);
                      }}
                      className={`px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer ${
                        selectedPlatform === p.id ? 'bg-brand text-white' : 'liquid-glass-tile text-text-secondary'
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-[0.2em] text-text-muted">Country</label>
                  <select
                    value={selectedCountries[0] || ''}
                    onChange={(e) => {
                      resetPage?.();
                      if (e.target.value) toggleCountry(e.target.value);
                      else clearAll();
                    }}
                    className="w-full h-10 rounded-xl liquid-glass-tile bg-transparent px-3 text-xs font-bold text-text-primary outline-none"
                  >
                    <option value="">All Countries</option>
                    {dbCountries.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-[0.2em] text-text-muted">Year</label>
                  <select
                    value={selectedYear}
                    onChange={(e) => {
                      resetPage?.();
                      setSelectedYear(e.target.value);
                    }}
                    className="w-full h-10 rounded-xl liquid-glass-tile bg-transparent px-3 text-xs font-bold text-text-primary outline-none"
                  >
                    <option value="">Any Year</option>
                    {yearOptions.map((y) => (
                      <option key={y} value={String(y)}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-text-muted">Rating (NFVCB)</p>
                <div className="flex flex-wrap gap-2">
                  {nfvcbRatings.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => toggleRating(r)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                        selectedRatings.includes(r) ? 'bg-brand text-white' : 'liquid-glass-tile text-text-secondary'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-border/60 flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={clearAll}
                className="flex-1 h-11 rounded-full liquid-glass-tile text-xs font-bold text-text-primary cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="flex-[1.6] h-11 rounded-full bg-brand text-white text-xs font-black shadow-lg shadow-brand/30 cursor-pointer"
              >
                Show {(totalCount || films.length).toLocaleString()} Titles
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
