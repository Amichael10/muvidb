import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams, useLoaderData } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { supabase } from '../lib/supabase';
import { collapseSeriesFilms } from '../utils/series';
import FilmCard from '../components/film/FilmCard';
import SkeletonCard from '../components/ui/SkeletonCard';
import { Skeleton } from '../components/ui/Skeleton';
import PageHeader from '../components/ui/PageHeader';
import MobileBrowseView from '../components/browse/MobileBrowseView';
import { PLATFORMS, platformFilter } from '../lib/platforms';
import { NFVCB_RATING_OPTIONS } from '../lib/contributions';
import { AFRICAN_COUNTRY_NAMES } from '../utils/africanCountries';

export const DEFAULT_GENRES = [
  'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime',
  'Documentary', 'Drama', 'Epic', 'Family', 'Fantasy', 'History',
  'Horror', 'Music', 'Musical', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'War'
];

export default function Browse() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialGenre = searchParams.get('genre') || '';
  const initialCountry = searchParams.get('country') || '';
  const initialType = searchParams.get('type') === 'series' ? 'series' : 'movie';
  const initialSort = searchParams.get('sort') || (initialType === 'series' ? 'newest' : 'views');
  const initialPlatform = searchParams.get('platform') || '';
  const currentPage = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
  const PAGE_SIZE = 48;

  // First page of results is server-rendered and edge-cached by the route loader
  // in src/routes/browse.tsx, so it's already in the HTML on first paint.
  const loaderData = useLoaderData();
  const seeded = !!loaderData?.seeded && (loaderData.films?.length ?? 0) > 0;

  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [films, setFilms] = useState(loaderData?.films ?? []);
  const [totalCount, setTotalCount] = useState(loaderData?.totalCount ?? 0);
  const [dbGenres, setDbGenres] = useState(DEFAULT_GENRES);
  const [dbCountries, setDbCountries] = useState(AFRICAN_COUNTRY_NAMES);
  // Starts false when seeded, otherwise the server would render the skeleton and
  // SSR would buy us nothing.
  const [loading, setLoading] = useState(!seeded);
  const [error, setError] = useState(null);
  
  // Filters state
  const [selectedGenres, setSelectedGenres] = useState(initialGenre ? [initialGenre] : []);
  const [selectedCountries, setSelectedCountries] = useState(initialCountry ? [initialCountry] : []);
  const [selectedPlatform, setSelectedPlatform] = useState(initialPlatform);
  const [selectedYear, setSelectedYear] = useState(''); // '' = any year; otherwise exact year
  const [selectedRatings, setSelectedRatings] = useState([]);
  const [language, setLanguage] = useState('');
  const [sortBy, setSortBy] = useState(initialSort);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [genresExpanded, setGenresExpanded] = useState(false);
  const [countriesExpanded, setCountriesExpanded] = useState(!!initialCountry && initialCountry !== 'Nigeria');
  const activeTab = searchParams.get('type') === 'series' ? 'series' : 'movie';
  const GENRE_PREVIEW = 10;
  const COUNTRY_PREVIEW = 8;
  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: currentYear - 1979 }, (_, i) => currentYear - i);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 400);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  useEffect(() => {
    // Title now comes from the route's `meta` export — setting it here too would
    // overwrite the server-rendered one after hydration.
    fetchGenres();
  }, []);

  useEffect(() => {
    if (loaderData?.seeded && loaderData?.totalCount != null) {
      setTotalCount(loaderData.totalCount);
      if (loaderData.films?.length) setFilms(loaderData.films);
    }
  }, [loaderData]);

  // Skip only the on-mount fetch when the loader already seeded results; every
  // later filter change still refetches through the normal client path.
  const skipInitialFetch = useRef(seeded && currentPage === 1 && activeTab === (loaderData?.contentType || 'movie'));

  useEffect(() => {
    setError(null);
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    fetchFilms();
  }, [activeTab, selectedGenres, selectedCountries, selectedPlatform, selectedYear, selectedRatings, language, sortBy, debouncedSearchQuery, currentPage]);

  const fetchGenres = async () => {
    try {
      const [genresRes, countriesRes] = await Promise.all([
        supabase.from('genres').select('name').order('name'),
        supabase.from('countries').select('name').eq('continent', 'Africa').order('name')
      ]);
      if (genresRes.data && genresRes.data.length > 0) {
        setDbGenres(genresRes.data.map(g => g.name));
      }
      const names = (countriesRes.data || []).map(c => c.name);
      setDbCountries(names.length ? names : AFRICAN_COUNTRY_NAMES);
    } catch (err) {
      console.warn('Error fetching filters, using defaults:', err);
      setDbCountries(AFRICAN_COUNTRY_NAMES);
    }
  };
  
  const fetchFilms = async () => {
    setLoading(true);
    try {
      const baseFields = `
        id, slug, title, poster_url, backdrop_url, year, language, genres,
        runtime_minutes, view_count, average_rating, liked_percent, languages, audience_rating, tmdb_rating, nfvcb_rating, synopsis, tagline,
        release_type, streaming_links, source, youtube_watch_url,
        season_count, episode_count, content_type, series_id, episode_number`;

      let query = supabase.from('films').select(`
        ${baseFields},
        film_genres!left(genres(name)),
        film_countries!left(countries(name))
      `, { count: 'exact' });

      if (selectedGenres.length > 0 && selectedCountries.length > 0) {
         query = supabase.from('films').select(`
          ${baseFields},
          film_genres!inner(genres!inner(name)),
          film_countries!inner(countries!inner(name))
        `, { count: 'exact' });
        query = query.in('film_genres.genres.name', selectedGenres);
        query = query.in('film_countries.countries.name', selectedCountries);
      } else if (selectedGenres.length > 0) {
        query = supabase.from('films').select(`
          ${baseFields},
          film_genres!inner(genres!inner(name)),
          film_countries!left(countries(name))
        `, { count: 'exact' });
        query = query.in('film_genres.genres.name', selectedGenres);
      } else if (selectedCountries.length > 0) {
        query = supabase.from('films').select(`
          ${baseFields},
          film_genres!left(genres(name)),
          film_countries!inner(countries!inner(name))
        `, { count: 'exact' });
        query = query.in('film_countries.countries.name', selectedCountries);
      }

      query = query.eq('content_type', activeTab);
      if (activeTab === 'series') {
        query = query.is('series_id', null);
      }

      if (debouncedSearchQuery.trim()) {
        query = query.ilike('title', `%${debouncedSearchQuery.trim()}%`);
      }

      if (selectedYear) query = query.eq('year', parseInt(selectedYear, 10));
      if (language) query = query.eq('language', language);
      if (selectedRatings.length > 0) query = query.in('nfvcb_rating', selectedRatings);
      
      // Filter: Only show non-mubi films OR mubi films from Nigeria
      query = query.or('source.neq.mubi,source.is.null,countries.cs.{"Nigeria"}');

      if (selectedPlatform) {
        query = query.or(platformFilter(selectedPlatform));
      }

      const sortMap = {
        'views': { column: 'view_count', ascending: false },
        'rating': { column: 'liked_percent', ascending: false },
        'newest': { column: 'created_at', ascending: false },
        'oldest': { column: 'year', ascending: true }
      };
      
      const config = sortMap[sortBy] || sortMap.views;
      query = query.order(config.column, { ascending: config.ascending });

      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const { data, count, error: dbError } = await query;
      
      if (dbError) throw dbError;
      if (count != null) {
        setTotalCount(count);
      }

      const transformed = (data || []).map(f => {
        const relatedGenres = f.film_genres?.map(fg => fg.genres?.name).filter(Boolean) || [];
        return {
          ...f,
          genres: relatedGenres.length > 0 ? relatedGenres : (Array.isArray(f.genres) ? f.genres.filter(Boolean) : []),
          countries: f.film_countries?.map(fc => fc.countries?.name).filter(Boolean) || []
        };
      });

      setFilms(collapseSeriesFilms(transformed));
    } catch (err) {
      console.error('Fetch error:', err);
      setError('Could not connect to the movie database.');
    } finally {
      setLoading(false);
    }
  };

  const handleTypeSwitch = (nextType) => {
    if (nextType === activeTab) return;
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    if (nextType === 'series') {
      next.set('type', 'series');
      if (!searchParams.get('sort') && sortBy === 'views') {
        setSortBy('newest');
      }
    } else {
      next.delete('type');
      if (!searchParams.get('sort') && sortBy === 'newest') {
        setSortBy('views');
      }
    }
    setSearchParams(next);
  };

  const resetPage = () => {
    if (currentPage > 1) {
      const next = new URLSearchParams(searchParams);
      next.delete('page');
      setSearchParams(next);
    }
  };

  const goToPage = (newPage) => {
    const next = new URLSearchParams(searchParams);
    if (newPage <= 1) {
      next.delete('page');
    } else {
      next.set('page', String(newPage));
    }
    setSearchParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const nfvcbRatings = NFVCB_RATING_OPTIONS.map((o) => o.value);
  
  const toggleGenre = (genre) => {
    resetPage();
    setSelectedGenres(prev => 
      prev.includes(genre) ? prev.filter(g => g !== genre) : [...prev, genre]
    );
  };

  const toggleCountry = (country) => {
    resetPage();
    setSelectedCountries(prev => 
      prev.includes(country) ? prev.filter(c => c !== country) : [...prev, country]
    );
  };

  const toggleRating = (rating) => {
    resetPage();
    setSelectedRatings(prev => 
      prev.includes(rating) ? prev.filter(r => r !== rating) : [...prev, rating]
    );
  };

  const clearAll = () => {
    resetPage();
    setSelectedGenres([]);
    setSelectedCountries([]);
    setSelectedPlatform('');
    setSelectedYear('');
    setSelectedRatings([]);
    setLanguage('');
    setSortBy('views');
    setSearchQuery('');
    setGenresExpanded(false);
  };

  const visibleGenres = genresExpanded ? dbGenres : dbGenres.slice(0, GENRE_PREVIEW);
  const hiddenGenreCount = Math.max(0, dbGenres.length - GENRE_PREVIEW);
  // Keep Nigeria first when collapsed; still include any selected countries in the preview.
  const orderedCountries = (() => {
    const rest = dbCountries.filter((c) => c !== 'Nigeria');
    return dbCountries.includes('Nigeria') ? ['Nigeria', ...rest] : dbCountries;
  })();
  const countryPreview = (() => {
    const preview = orderedCountries.slice(0, COUNTRY_PREVIEW);
    for (const c of selectedCountries) {
      if (!preview.includes(c)) preview.push(c);
    }
    return preview;
  })();
  const visibleCountries = countriesExpanded ? orderedCountries : countryPreview;
  const hiddenCountryCount = Math.max(0, orderedCountries.length - COUNTRY_PREVIEW);

  const hasActiveFilters = Boolean(
    selectedGenres.length > 0 ||
    selectedCountries.length > 0 ||
    selectedPlatform ||
    selectedYear ||
    selectedRatings.length > 0 ||
    searchQuery ||
    sortBy !== 'views'
  );

  const totalPages = Math.max(1, Math.ceil((totalCount || films.length) / PAGE_SIZE));

  return (
    <div className="min-h-screen bg-bg overflow-x-clip">
      <MobileBrowseView
        activeTab={activeTab}
        onTypeSwitch={handleTypeSwitch}
        films={films}
        totalCount={totalCount}
        loading={loading}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        dbGenres={dbGenres}
        dbCountries={dbCountries}
        platforms={PLATFORMS}
        yearOptions={yearOptions}
        nfvcbRatings={nfvcbRatings}
        selectedGenres={selectedGenres}
        selectedCountries={selectedCountries}
        selectedPlatform={selectedPlatform}
        setSelectedPlatform={setSelectedPlatform}
        selectedYear={selectedYear}
        setSelectedYear={setSelectedYear}
        selectedRatings={selectedRatings}
        sortBy={sortBy}
        setSortBy={setSortBy}
        toggleGenre={toggleGenre}
        toggleCountry={toggleCountry}
        toggleRating={toggleRating}
        clearAll={clearAll}
        resetPage={resetPage}
        currentPage={currentPage}
        totalPages={totalPages}
        goToPage={goToPage}
      />

      <div className="hidden md:block">
      <PageHeader
        icon={activeTab === 'series' ? 'solar:tv-bold' : 'solar:clapperboard-play-bold'}
        eyebrow="Browse"
        title={activeTab === 'series' ? 'TV Shows' : 'Movies'}
        description={
          activeTab === 'series'
            ? 'Explore Nollywood TV series, web shows, and episodic dramas across streaming and broadcast.'
            : 'Explore the complete collection of Nollywood movies, from digital premieres to theatrical blockbusters.'
        }
        count={totalCount > 0 ? totalCount : films.length}
        countLabel={totalCount > 0 ? 'titles in catalogue' : 'titles in view'}
        actions={
          <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch sm:items-center md:items-stretch lg:items-center gap-3 w-full md:w-auto">
            <button
              type="button"
              className="md:hidden flex items-center justify-center gap-2 bg-surface-2 border border-border px-5 py-2.5 rounded-xl text-xs font-bold text-text-primary hover:border-brand transition-all"
              onClick={() => setIsMobileFiltersOpen(!isMobileFiltersOpen)}
            >
              <Icon icon="solar:filter-bold-duotone" width="16" className="text-brand" />
              <span>{isMobileFiltersOpen ? 'Hide Filters' : 'Filter Titles'}</span>
            </button>

            <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/80 bg-surface/90 backdrop-blur-md p-4 sm:p-5 shadow-lg max-w-md w-full">
              <div className="space-y-1 pr-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 rounded-full bg-brand animate-pulse" />
                  <p className="text-text-primary text-xs sm:text-sm font-bold">
                    {activeTab === 'series' ? 'Know a missing series?' : 'Know a missing movie?'}
                  </p>
                </div>
                <p className="text-text-muted text-[11px] sm:text-xs">Add title details, cast credits, or streaming links.</p>
              </div>
              <Link
                to="/submit/film"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-[10px] sm:text-xs font-black uppercase tracking-wider text-white transition-all hover:opacity-90 active:scale-95 shadow-md shadow-brand/20 whitespace-nowrap flex-shrink-0"
              >
                <Icon icon="solar:clapperboard-add-bold" width="15" />
                <span>{activeTab === 'series' ? 'Submit Show' : 'Submit Movie'}</span>
              </Link>
            </div>
          </div>
        }
      />

      <div className="max-w-7xl mx-auto border-x border-border min-h-screen">
        {/* Streamlined Top Horizontal Filter Bar */}
        <div className="border-b border-border bg-surface-2/10 px-3.5 sm:px-6 lg:px-8 py-3.5 sm:py-4 space-y-3">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3">
            {/* Movies / TV Shows Switch */}
            <div
              role="tablist"
              aria-label="Content type"
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center sm:justify-start h-10 p-1 rounded-xl bg-surface border border-border shadow-sm shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'movie'}
                onClick={() => handleTypeSwitch('movie')}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'movie'
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <Icon icon="solar:clapperboard-play-bold" className="text-sm" />
                <span>Movies</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'series'}
                onClick={() => handleTypeSwitch('series')}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'series'
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <Icon icon="solar:tv-bold" className="text-sm" />
                <span>TV Shows</span>
              </button>
            </div>

            {/* Search Input */}
            <div className="col-span-2 sm:col-span-1 relative flex-1 min-w-0 sm:min-w-[200px] sm:max-w-xs">
              <Icon icon="solar:magnifer-linear" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-base pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => {
                  resetPage();
                  setSearchQuery(e.target.value);
                }}
                placeholder={activeTab === 'series' ? 'Search TV shows...' : 'Search movies...'}
                className="w-full h-10 bg-surface border border-border text-text-primary rounded-xl pl-9 pr-8 text-xs focus:border-brand focus:outline-none transition-all shadow-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { resetPage(); setSearchQuery(''); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary cursor-pointer"
                  aria-label="Clear search"
                >
                  <Icon icon="solar:close-circle-linear" className="text-base" />
                </button>
              )}
            </div>

            {/* Watch Platform Dropdown */}
            <select
              value={selectedPlatform}
              onChange={(e) => {
                resetPage();
                setSelectedPlatform(e.target.value);
              }}
              className="h-10 bg-surface border border-border text-text-primary rounded-xl px-3 text-xs font-semibold outline-none focus:border-brand transition-all cursor-pointer"
            >
              <option value="">All Platforms</option>
              {PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>

            {/* Genre Dropdown */}
            <select
              value={selectedGenres[0] || ''}
              onChange={(e) => {
                resetPage();
                setSelectedGenres(e.target.value ? [e.target.value] : []);
              }}
              className="h-10 bg-surface border border-border text-text-primary rounded-xl px-3 text-xs font-semibold outline-none focus:border-brand transition-all cursor-pointer"
            >
              <option value="">All Genres</option>
              {dbGenres.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>

            {/* Country Dropdown */}
            <select
              value={selectedCountries[0] || ''}
              onChange={(e) => {
                resetPage();
                setSelectedCountries(e.target.value ? [e.target.value] : []);
              }}
              className="h-10 bg-surface border border-border text-text-primary rounded-xl px-3 text-xs font-semibold outline-none focus:border-brand transition-all cursor-pointer"
            >
              <option value="">All Countries</option>
              {dbCountries.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            {/* Year Dropdown */}
            <select
              value={selectedYear}
              onChange={(e) => {
                resetPage();
                setSelectedYear(e.target.value);
              }}
              className="h-10 bg-surface border border-border text-text-primary rounded-xl px-3 text-xs font-semibold outline-none focus:border-brand transition-all cursor-pointer"
            >
              <option value="">Any Year</option>
              {yearOptions.map((y) => (
                <option key={y} value={String(y)}>{y}</option>
              ))}
            </select>

            {/* Rating Dropdown */}
            <select
              value={selectedRatings[0] || ''}
              onChange={(e) => {
                resetPage();
                setSelectedRatings(e.target.value ? [e.target.value] : []);
              }}
              className="h-10 bg-surface border border-border text-text-primary rounded-xl px-3 text-xs font-semibold outline-none focus:border-brand transition-all cursor-pointer"
            >
              <option value="">All Ratings</option>
              {nfvcbRatings.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            {/* Sort Dropdown */}
            <select
              value={sortBy}
              onChange={(e) => {
                resetPage();
                setSortBy(e.target.value);
              }}
              className="h-10 bg-surface border border-border text-text-primary rounded-xl px-3 text-xs font-semibold outline-none focus:border-brand transition-all cursor-pointer sm:ml-auto"
            >
              <option value="views">Most Viewed</option>
              <option value="rating">Top Rated</option>
              <option value="newest">Newest Arrivals</option>
              <option value="oldest">Vintage</option>
            </select>

            {/* Reset Filters Button */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAll}
                className="h-10 px-3.5 rounded-xl border border-red-500/20 bg-red-500/10 text-red-400 text-xs font-bold hover:bg-red-500/20 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Icon icon="solar:refresh-linear" className="text-sm" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Active Filter Pill Tags */}
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {selectedPlatform && (
                <span className="inline-flex items-center gap-1.5 bg-surface border border-border rounded-lg px-2.5 py-1 text-[11px] font-bold text-text-primary shadow-sm">
                  <span className="text-text-muted">Platform:</span>
                  <span>{PLATFORMS.find(p => p.id === selectedPlatform)?.name || selectedPlatform}</span>
                  <button type="button" onClick={() => setSelectedPlatform('')} className="hover:text-red-400 text-xs cursor-pointer ml-0.5">×</button>
                </span>
              )}
              {selectedGenres.map(g => (
                <span key={g} className="inline-flex items-center gap-1.5 bg-surface border border-border rounded-lg px-2.5 py-1 text-[11px] font-bold text-text-primary shadow-sm">
                  <span className="text-text-muted">Genre:</span>
                  <span>{g}</span>
                  <button type="button" onClick={() => toggleGenre(g)} className="hover:text-red-400 text-xs cursor-pointer ml-0.5">×</button>
                </span>
              ))}
              {selectedCountries.map(c => (
                <span key={c} className="inline-flex items-center gap-1.5 bg-surface border border-border rounded-lg px-2.5 py-1 text-[11px] font-bold text-text-primary shadow-sm">
                  <span className="text-text-muted">Country:</span>
                  <span>{c}</span>
                  <button type="button" onClick={() => toggleCountry(c)} className="hover:text-red-400 text-xs cursor-pointer ml-0.5">×</button>
                </span>
              ))}
              {selectedYear && (
                <span className="inline-flex items-center gap-1.5 bg-surface border border-border rounded-lg px-2.5 py-1 text-[11px] font-bold text-text-primary shadow-sm">
                  <span className="text-text-muted">Year:</span>
                  <span>{selectedYear}</span>
                  <button type="button" onClick={() => setSelectedYear('')} className="hover:text-red-400 text-xs cursor-pointer ml-0.5">×</button>
                </span>
              )}
              {selectedRatings.map(r => (
                <span key={r} className="inline-flex items-center gap-1.5 bg-surface border border-border rounded-lg px-2.5 py-1 text-[11px] font-bold text-text-primary shadow-sm">
                  <span className="text-text-muted">Rating:</span>
                  <span>{r}</span>
                  <button type="button" onClick={() => toggleRating(r)} className="hover:text-red-400 text-xs cursor-pointer ml-0.5">×</button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Dense 6-Column Responsive Movie Grid */}
        <div className="px-4 sm:px-6 lg:px-8 py-8">
          {loading ? (
            <div className={`grid gap-3.5 sm:gap-4 lg:gap-5 ${selectedPlatform === 'youtube' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'}`}>
              {[...Array(18)].map((_, i) => (
                <SkeletonCard key={i} variant={selectedPlatform === 'youtube' ? 'youtube' : 'portrait'} fullWidth />
              ))}
            </div>
          ) : films.length > 0 ? (
            <>
              <div className={`grid gap-3.5 sm:gap-4 lg:gap-5 ${selectedPlatform === 'youtube' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'}`}>
                {films.map(film => (
                  <FilmCard key={film.id} film={film} variant={selectedPlatform === 'youtube' ? 'youtube' : 'portrait'} fullWidth />
                ))}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="mt-12 pt-8 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4">
                  <p className="text-xs text-text-muted font-medium">
                    Showing <span className="font-bold text-text-primary">{(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, totalCount || (currentPage * PAGE_SIZE))}</span> of <span className="font-bold text-text-primary">{(totalCount || films.length).toLocaleString()}</span> titles
                  </p>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => goToPage(currentPage - 1)}
                      className="px-3.5 py-2 rounded-xl bg-surface border border-border text-xs font-bold text-text-primary hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                      aria-label="Previous page"
                    >
                      <Icon icon="solar:alt-arrow-left-linear" className="text-sm" />
                      <span>Prev</span>
                    </button>

                    <div className="flex items-center gap-1 px-1">
                      {Array.from({ length: totalPages }, (_, i) => i + 1)
                        .filter(p => {
                          if (totalPages <= 7) return true;
                          if (p === 1 || p === totalPages) return true;
                          if (Math.abs(p - currentPage) <= 1) return true;
                          return false;
                        })
                        .reduce((acc, p, idx, arr) => {
                          if (idx > 0 && p - arr[idx - 1] > 1) {
                            acc.push(-idx);
                          }
                          acc.push(p);
                          return acc;
                        }, [])
                        .map((p, idx) => {
                          if (p < 0) {
                            return (
                              <span key={`ellipsis-${idx}`} className="px-2 text-text-muted text-xs select-none">
                                …
                              </span>
                            );
                          }
                          const isCurrent = p === currentPage;
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => goToPage(p)}
                              className={`w-8 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                isCurrent
                                  ? 'bg-brand text-white shadow-sm'
                                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
                              }`}
                              aria-current={isCurrent ? 'page' : undefined}
                            >
                              {p}
                            </button>
                          );
                        })}
                    </div>

                    <button
                      type="button"
                      disabled={currentPage === totalPages}
                      onClick={() => goToPage(currentPage + 1)}
                      className="px-3.5 py-2 rounded-xl bg-surface border border-border text-xs font-bold text-text-primary hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                      aria-label="Next page"
                    >
                      <span>Next</span>
                      <Icon icon="solar:alt-arrow-right-linear" className="text-sm" />
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="bg-surface-2/10 border-2 border-dashed border-border rounded-xl p-32 text-center">
              <p className="text-text-muted text-xs font-bold mb-6">No matching results found.</p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button onClick={clearAll} className="bg-brand text-white text-[10px] font-bold px-8 py-3 rounded-lg hover:shadow-brand/20 transition-all cursor-pointer">Reset Filters</button>
                <Link to="/submit/film" className="border border-border text-text-primary text-[10px] font-bold px-8 py-3 rounded-lg hover:border-brand hover:text-brand transition-all">Add a Missing Film</Link>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
