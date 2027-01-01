import React, { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import ImageWithFallback from '../../ui/ImageWithFallback';
import HomeSponsoredBanner from '../HomeSponsoredBanner';
import { formatFilmTitle, formatPersonName, toTitleCase } from '../../../utils/format';
import { getFilmBackdrop } from '../../../lib/filmImages';
import { formatViewCount } from '../../../utils/youtube';
import { selectBornTodayPeople } from '../../../lib/ranking';

const CriticsLoungeSection = lazy(() => import('../../film/CriticsLoungeSection'));
const HomeCastingStrip = lazy(() => import('../HomeCastingStrip'));

const MODE_TABS = [
  { id: 'for_you', label: 'For You' },
  { id: 'cinemas', label: 'Cinemas' },
  { id: 'streaming', label: 'Streaming' },
  { id: 'stage', label: 'Stage' },
  { id: 'charts', label: 'Charts' },
  { id: 'casting', label: 'Casting' },
];

const STREAM_CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'netflix', label: 'Netflix' },
  { id: 'prime_video', label: 'Prime' },
  { id: 'kava', label: 'Kava' },
];

const GENRE_CARDS = [
  { name: 'Drama', to: '/browse?genre=Drama', grad: 'from-orange-600/85 to-amber-900/90' },
  { name: 'Comedy', to: '/browse?genre=Comedy', grad: 'from-amber-500/85 to-orange-800/90' },
  { name: 'Thriller', to: '/browse?genre=Thriller', grad: 'from-slate-600/90 to-zinc-950/95' },
  { name: 'Romance', to: '/browse?genre=Romance', grad: 'from-rose-500/85 to-pink-900/90' },
  { name: 'Epic', to: '/browse?genre=Epic', grad: 'from-yellow-600/85 to-stone-900/90' },
  { name: 'Action', to: '/browse?genre=Action', grad: 'from-red-600/85 to-neutral-950/95' },
];

const MOBILE_TOOLS = [
  {
    title: 'Claim Profile',
    sub: 'Actors & Crew',
    to: '/claim',
    accent: 'text-brand bg-brand/15',
    svg: (
      <svg viewBox="0 0 24 24" className="w-[19px] h-[19px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 12l2 2 4-4" />
        <path d="M12 2l2.4 2.4h3.4v3.4L20.2 10l-2.4 2.4v3.4h-3.4L12 18.2l-2.4-2.4H6.2v-3.4L3.8 10l2.4-2.4V4.4h3.4z" />
      </svg>
    ),
  },
  {
    title: 'Title Checker',
    sub: 'Check uniqueness',
    to: '/title-checker',
    accent: 'text-sky-400 bg-sky-500/15',
    svg: (
      <svg viewBox="0 0 24 24" className="w-[19px] h-[19px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
  {
    title: 'Submit Entry',
    sub: 'Films, Plays & Credits',
    to: '/submit',
    accent: 'text-emerald-400 bg-emerald-500/15',
    svg: (
      <svg viewBox="0 0 24 24" className="w-[19px] h-[19px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    ),
  },
  {
    title: 'Box Office',
    sub: '₦ & GHC Archive',
    to: '/box-office',
    accent: 'text-amber-400 bg-amber-500/15',
    svg: (
      <svg viewBox="0 0 24 24" className="w-[19px] h-[19px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19h16" />
        <path d="M7 15v-5M12 15V7M17 15v-3" />
      </svg>
    ),
  },
];

const fmtGross = (n) => {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return `₦${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `₦${(num / 1_000_000).toFixed(1)}M`;
  return `₦${num.toLocaleString()}`;
};

const getScore = (f) => {
  if (!f) return null;
  if (f.imdb_rating > 0) return Number(f.imdb_rating).toFixed(1);
  if (f.tmdb_rating > 0) return Number(f.tmdb_rating).toFixed(1);
  if (f.audience_rating > 0) return Number(f.audience_rating).toFixed(1);
  if (f.liked_percent > 0) return (Number(f.liked_percent) / 10).toFixed(1);
  return null;
};

const formatShowtime = (st, fallback = 'Showing today') => {
  if (!st) return fallback;
  if (typeof st === 'string') return st;
  if (typeof st === 'object') {
    const rawTime = st.show_time ? String(st.show_time).slice(0, 5) : '';
    let timeLabel = rawTime;
    if (/^\d{2}:\d{2}$/.test(rawTime)) {
      const [hStr, mStr] = rawTime.split(':');
      const h = Number(hStr);
      const ampm = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 || 12;
      timeLabel = `${h12}:${mStr} ${ampm}`;
    }
    const day = st.is_today ? 'Today' : st.is_tomorrow ? 'Tomorrow' : st.show_date || '';
    const venue = st.cinemas?.name ? ` · ${st.cinemas.name}` : '';
    const out = [day, timeLabel].filter(Boolean).join(' · ');
    return out ? `${out}${venue}` : fallback;
  }
  return fallback;
};

const formatReleaseLabel = (dateStr, year) => {
  if (dateStr) {
    try {
      const d = new Date(dateStr);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      }
    } catch {
      // fall through
    }
  }
  return year ? String(year) : 'Upcoming';
};

export default function MobileAppHome({
  featuredFilms = [],
  inCinemas = [],
  newReleases = [],
  comingSoon = [],
  streamingByPlatform = {},
  youtubeFeed = [],
  upcomingPlays = [],
  boxOfficeRecent = [],
  boxOfficeAllTime = [],
  companies = [],
  talent = [],
  crew = [],
  birthdayPool = [],
  watchlistIds = new Set(),
  watchlistStreamingAlerts = [],
  dismissedAlert = false,
  onDismissAlert,
  onToggleWatchlist,
  isCinemaLoading = false,
  isComingSoonLoading = false,
  isStreamingLoading = false,
  cinemaFilmIds = new Set(),
}) {
  const [mode, setMode] = useState('for_you');
  const [slideIdx, setSlideIdx] = useState(0);
  const [streamFilter, setStreamFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('All');
  const touchX = useRef(null);

  const slides = featuredFilms.slice(0, 5);
  const activeSlide = slides.length > 0 ? slides[slideIdx % slides.length] : null;
  const activeScore = getScore(activeSlide);
  const activeSaved = activeSlide ? watchlistIds?.has?.(activeSlide.id) : false;

  const cities = useMemo(() => {
    const s = new Set();
    for (const f of inCinemas) for (const c of f.active_cities || []) if (c) s.add(c);
    return ['All', ...Array.from(s).sort().slice(0, 6)];
  }, [inCinemas]);

  const filteredCinemas = useMemo(() => {
    if (cityFilter === 'All') return inCinemas;
    return inCinemas.filter((f) => (f.active_cities || []).includes(cityFilter));
  }, [inCinemas, cityFilter]);

  const upcomingFilms = useMemo(
    () => comingSoon.filter((f) => f && !cinemaFilmIds?.has?.(f.id) && !f.series_id).slice(0, 12),
    [comingSoon, cinemaFilmIds]
  );

  const streamingItems = useMemo(() => {
    if (streamFilter === 'youtube') return youtubeFeed.slice(0, 12);
    if (streamFilter === 'all') {
      const merged = [
        ...(streamingByPlatform.netflix || []).slice(0, 4),
        ...(streamingByPlatform.prime_video || []).slice(0, 4),
        ...(streamingByPlatform.kava || []).slice(0, 4),
        ...youtubeFeed.slice(0, 6),
      ];
      const seen = new Set();
      return merged
        .filter((f) => {
          if (!f?.id || seen.has(f.id)) return false;
          seen.add(f.id);
          return true;
        })
        .slice(0, 12);
    }
    return (streamingByPlatform[streamFilter] || []).slice(0, 12);
  }, [streamFilter, streamingByPlatform, youtubeFeed]);

  const chartList = useMemo(
    () => (boxOfficeRecent.length > 0 ? boxOfficeRecent : boxOfficeAllTime).slice(0, 10),
    [boxOfficeRecent, boxOfficeAllTime]
  );
  const maxGross = Number(chartList[0]?.box_office_domestic || 1);

  const birthdaySelection = useMemo(() => selectBornTodayPeople(birthdayPool), [birthdayPool]);

  const onTouchStart = (e) => {
    touchX.current = e.touches?.[0]?.clientX ?? null;
  };
  const onTouchEnd = (e) => {
    if (touchX.current == null || slides.length <= 1) return;
    const dx = touchX.current - (e.changedTouches?.[0]?.clientX ?? touchX.current);
    if (Math.abs(dx) > 40) {
      setSlideIdx((prev) => (dx > 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length));
    }
    touchX.current = null;
  };

  return (
    <div className="md:hidden w-full bg-bg text-text-primary pb-28">
      {/* ─── TOP SEGMENTED APP MODES (sticky Liquid Glass) ─── */}
      <div className="sticky top-[72px] z-30 liquid-glass-bar px-3 py-2 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
        {MODE_TABS.map((t) => {
          const active = mode === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id)}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                active
                  ? 'liquid-glass-active text-text-primary'
                  : 'text-text-secondary hover:text-text-primary hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ─── FOR YOU (FULL HOMEPAGE IN CLEAN NATIVE-APP LAYOUT) ─── */}
      {mode === 'for_you' && (
        <div className="space-y-8 pt-3">
          {/* 1. Apple TV Featured Inset Poster Card */}
          {activeSlide ? (
            <div className="px-4">
              <div
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
                className="relative aspect-[4/5] w-full rounded-[28px] overflow-hidden bg-surface shadow-[0_24px_56px_rgba(0,0,0,0.42)] select-none"
              >
                <ImageWithFallback
                  src={activeSlide.poster_url || getFilmBackdrop(activeSlide)}
                  alt={formatFilmTitle(activeSlide.title)}
                  fallbackType="film"
                  name={formatFilmTitle(activeSlide.title)}
                  className="w-full h-full object-cover object-top"
                  width={760}
                  fetchPriority="high"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-transparent" />

                <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full liquid-glass-overlay text-[10px] font-black uppercase tracking-widest text-white">
                    {activeSlide.is_in_cinemas ? (
                      <>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span>In Cinemas</span>
                      </>
                    ) : (
                      <span>Featured</span>
                    )}
                  </span>
                  {activeScore && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-overlay text-xs font-black text-amber-300">
                      ★ {activeScore}
                    </span>
                  )}
                </div>

                <div className="absolute bottom-0 left-0 right-0 p-5 space-y-3">
                  <Link to={`/films/${activeSlide.slug || activeSlide.id}`} className="block">
                    <h1 className="font-heading font-black text-3xl leading-[1.04] tracking-tight text-white line-clamp-2 drop-shadow">
                      {formatFilmTitle(activeSlide.title)}
                    </h1>
                    <p className="text-xs font-medium text-white/75 mt-1.5 line-clamp-1">
                      {[activeSlide.year, ...(activeSlide.genres || []).slice(0, 2)].filter(Boolean).join(' · ')}
                    </p>
                  </Link>

                  <div className="flex items-center gap-2">
                    <Link
                      to={
                        activeSlide.is_in_cinemas
                          ? `/showtimes?film=${encodeURIComponent(activeSlide.slug || activeSlide.id)}`
                          : `/films/${activeSlide.slug || activeSlide.id}`
                      }
                      className="flex-1 h-11 rounded-full bg-white text-black text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform shadow-lg"
                    >
                      <Icon
                        icon={activeSlide.is_in_cinemas ? 'solar:ticket-bold' : 'solar:play-bold'}
                        className="text-sm"
                      />
                      <span>{activeSlide.is_in_cinemas ? 'Get Showtimes' : 'Explore Film'}</span>
                    </Link>

                    <Link
                      to={`/films/${activeSlide.slug || activeSlide.id}`}
                      className="h-11 px-4 rounded-full liquid-glass-overlay text-white text-xs font-bold flex items-center justify-center active:scale-95 transition-transform"
                    >
                      Details
                    </Link>

                    {onToggleWatchlist && (
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(activeSlide)}
                        aria-label="Toggle watchlist"
                        className={`w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform cursor-pointer ${
                          activeSaved
                            ? 'bg-brand border border-white/30 text-white shadow-lg shadow-brand/40'
                            : 'liquid-glass-overlay text-white'
                        }`}
                      >
                        {/* Inline SVG so the bookmark never flashes blank before Iconify fetches */}
                        <svg
                          viewBox="0 0 24 24"
                          className="w-[18px] h-[18px]"
                          fill={activeSaved ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
                        </svg>
                      </button>
                    )}
                  </div>

                  {slides.length > 1 && (
                    <div className="flex items-center justify-center gap-1.5 pt-1">
                      {slides.map((s, i) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSlideIdx(i)}
                          aria-label={`Slide ${i + 1}`}
                          className={`h-1 rounded-full transition-all ${
                            i === slideIdx % slides.length ? 'w-6 bg-white' : 'w-1.5 bg-white/40'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : isCinemaLoading ? (
            <div className="px-4">
              <div className="aspect-[4/5] w-full rounded-[28px] bg-surface-2 animate-pulse" />
            </div>
          ) : null}

          {/* Watchlist "Now Streaming" Alert Strip */}
          {watchlistStreamingAlerts.length > 0 && !dismissedAlert && (
            <div className="mx-4 rounded-2xl liquid-glass px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
                <span className="text-text-secondary truncate">
                  Now streaming:{' '}
                  <Link
                    to={`/films/${watchlistStreamingAlerts[0].slug || watchlistStreamingAlerts[0].id}`}
                    className="font-bold text-text-primary underline"
                  >
                    {watchlistStreamingAlerts[0].title}
                  </Link>
                </span>
              </div>
              {onDismissAlert && (
                <button type="button" onClick={onDismissAlert} className="text-[11px] font-bold text-text-muted shrink-0">
                  Dismiss
                </button>
              )}
            </div>
          )}

          {/* 2. Story-Style People / Stars Rail */}
          {talent.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-center justify-between">
                <h2 className="font-heading font-black text-base tracking-tight">Stars &amp; Filmmakers</h2>
                <Link to="/people" className="text-xs font-bold text-brand">See all</Link>
              </div>
              <div className="flex gap-3.5 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {talent.slice(0, 10).map((p) => (
                  <Link
                    key={p.id}
                    to={`/people/${p.slug || p.id}`}
                    className="snap-start shrink-0 w-[68px] flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
                  >
                    <div className="w-[62px] h-[62px] rounded-full p-[2px] bg-gradient-to-tr from-brand to-amber-400">
                      <div className="w-full h-full rounded-full overflow-hidden bg-surface-2 border-2 border-bg">
                        <ImageWithFallback
                          src={p.photo_url}
                          alt={p.name}
                          fallbackType="avatar"
                          name={p.name}
                          className="w-full h-full object-cover object-top"
                          width={120}
                        />
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-text-secondary text-center line-clamp-1 w-full">
                      {formatPersonName(p.name).split(' ')[0]}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* 3. In Cinemas Today Shelf */}
          {inCinemas.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Live Now</span>
                  </p>
                  <h2 className="font-heading font-black text-xl tracking-tight">In Cinemas Today</h2>
                </div>
                <button type="button" onClick={() => setMode('cinemas')} className="text-xs font-bold text-brand cursor-pointer">
                  See all
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {inCinemas.slice(0, 10).map((f) => (
                  <Link
                    key={f.id}
                    to={`/films/${f.slug || f.id}`}
                    className="snap-start shrink-0 w-[37vw] max-w-[162px] space-y-2 active:scale-[0.97] transition-transform"
                  >
                    <div className="relative aspect-[2/3] rounded-2xl overflow-hidden bg-surface-2 shadow-md">
                      <ImageWithFallback
                        src={f.poster_url}
                        alt={f.title}
                        fallbackType="film"
                        name={f.title}
                        className="w-full h-full object-cover"
                        width={320}
                      />
                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[9px] font-black text-emerald-400 uppercase tracking-wider">
                        Live
                      </span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-text-primary line-clamp-1">{formatFilmTitle(f.title)}</p>
                      <p className="text-[10px] text-text-muted line-clamp-1 mt-0.5">
                        {formatShowtime(f.next_showtime, `${f.year || ''} · Cinema`.trim())}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* 4. New Releases / Fresh Drops Shelf */}
          {newReleases.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-center justify-between">
                <h2 className="font-heading font-black text-xl tracking-tight">Fresh Drops</h2>
                <Link to="/browse?sort=newest" className="text-xs font-bold text-brand">Browse</Link>
              </div>
              <div className="flex gap-3 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {newReleases.slice(0, 10).map((f) => (
                  <Link
                    key={f.id}
                    to={`/films/${f.slug || f.id}`}
                    className="snap-start shrink-0 w-[37vw] max-w-[162px] space-y-2 active:scale-[0.97] transition-transform"
                  >
                    <div className="aspect-[2/3] rounded-2xl overflow-hidden bg-surface-2 shadow-md">
                      <ImageWithFallback
                        src={f.poster_url}
                        alt={f.title}
                        fallbackType="film"
                        name={f.title}
                        className="w-full h-full object-cover"
                        width={320}
                      />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-text-primary line-clamp-1">{formatFilmTitle(f.title)}</p>
                      <p className="text-[10px] text-text-muted line-clamp-1 mt-0.5">
                        {[f.year, f.release_type?.replace('_', ' ')].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Sponsored Billboard (Rectangle/Square) */}
          <HomeSponsoredBanner format="rectangle" />

          {/* 5. Open Casting & Crew Calls (auto-hides if none open) */}
          <Suspense fallback={null}>
            <HomeCastingStrip />
          </Suspense>

          {/* 6. Where to Watch / Free on YouTube Compact Shelf */}
          {!isStreamingLoading && streamingItems.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-red-400">Watch Tonight</p>
                  <h2 className="font-heading font-black text-xl tracking-tight">Streaming &amp; YouTube</h2>
                </div>
                <button type="button" onClick={() => setMode('streaming')} className="text-xs font-bold text-brand cursor-pointer">
                  See all
                </button>
              </div>
              <div className="flex gap-1.5 overflow-x-auto scrollbar-none px-4">
                {STREAM_CHIPS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setStreamFilter(sc.id)}
                    className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold transition ${
                      streamFilter === sc.id
                        ? 'bg-text-primary text-bg'
                        : 'bg-surface-2 text-text-secondary'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-3 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {streamingItems.slice(0, 10).map((f) => (
                  <Link
                    key={f.id}
                    to={`/films/${f.slug || f.id}`}
                    className="snap-start shrink-0 w-[37vw] max-w-[162px] space-y-2 active:scale-[0.97] transition-transform"
                  >
                    <div className="aspect-[2/3] rounded-2xl overflow-hidden bg-surface-2 shadow-md">
                      <ImageWithFallback
                        src={f.poster_url}
                        alt={f.title}
                        fallbackType="film"
                        name={f.title}
                        className="w-full h-full object-cover"
                        width={320}
                      />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-text-primary line-clamp-1">{formatFilmTitle(f.title)}</p>
                      <p className="text-[10px] text-text-muted line-clamp-1 mt-0.5">
                        {f.view_count > 0 ? `${formatViewCount(f.view_count)} views` : f.release_type?.replace('_', ' ') || f.year}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* 7. Coming Soon / Upcoming Movies Slate */}
          {(upcomingFilms.length > 0 || isComingSoonLoading) && (
            <section className="space-y-3">
              <div className="px-4 flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">Release Calendar</p>
                  <h2 className="font-heading font-black text-xl tracking-tight">Coming Soon</h2>
                </div>
                <Link to="/browse?sort=upcoming" className="text-xs font-bold text-brand">See all</Link>
              </div>
              {upcomingFilms.length === 0 ? (
                <div className="flex gap-3 overflow-x-auto scrollbar-none px-4">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="w-[37vw] max-w-[162px] shrink-0 space-y-2 animate-pulse">
                      <div className="aspect-[2/3] rounded-2xl bg-surface-2" />
                      <div className="h-3 w-3/4 rounded bg-surface-2" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex gap-3 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                  {upcomingFilms.map((f) => (
                    <Link
                      key={f.id}
                      to={`/films/${f.slug || f.id}`}
                      className="snap-start shrink-0 w-[37vw] max-w-[162px] space-y-2 active:scale-[0.97] transition-transform"
                    >
                      <div className="relative aspect-[2/3] rounded-2xl overflow-hidden bg-surface-2 shadow-md">
                        <ImageWithFallback
                          src={f.poster_url}
                          alt={f.title}
                          fallbackType="film"
                          name={f.title}
                          className="w-full h-full object-cover"
                          width={320}
                        />
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[9px] font-black text-amber-400 uppercase tracking-wider">
                          Soon
                        </span>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-text-primary line-clamp-1">{formatFilmTitle(f.title)}</p>
                        <p className="text-[10px] text-amber-400/90 font-semibold line-clamp-1 mt-0.5">
                          {formatReleaseLabel(f.release_date, f.year)}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 8. Critics' Verdict */}
          <Suspense fallback={null}>
            <CriticsLoungeSection />
          </Suspense>

          {/* 9. Live Stage Ticket Shelf */}
          {upcomingPlays.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-center justify-between">
                <h2 className="font-heading font-black text-xl tracking-tight">On Stage</h2>
                <button type="button" onClick={() => setMode('stage')} className="text-xs font-bold text-purple-400 cursor-pointer">
                  See all
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {upcomingPlays.slice(0, 6).map((pl) => (
                  <Link
                    key={pl.id}
                    to={`/plays/${pl.slug || pl.id}`}
                    className="snap-start shrink-0 w-[68vw] max-w-[270px] flex items-center gap-3 p-2.5 rounded-2xl bg-surface border border-purple-500/20 active:scale-[0.98] transition-transform"
                  >
                    <div className="w-14 h-20 rounded-xl overflow-hidden bg-surface-2 shrink-0">
                      <ImageWithFallback src={pl.poster_url} alt={pl.title} fallbackType="film" name={pl.title} className="w-full h-full object-cover" width={120} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <span className="text-[9px] font-black uppercase tracking-wider text-purple-400">Live Theatre</span>
                      <p className="text-xs font-bold text-text-primary line-clamp-2 leading-snug">{pl.title}</p>
                      <p className="text-[10px] text-text-muted truncate">{pl.venue || pl.city || 'Lagos'}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* 10. Top Box Office Mini-Ledger */}
          {chartList.length > 0 && (
            <section className="px-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-heading font-black text-xl tracking-tight">Box Office Top 5</h2>
                <button type="button" onClick={() => setMode('charts')} className="text-xs font-bold text-brand cursor-pointer">
                  Full chart
                </button>
              </div>
              <div className="rounded-3xl bg-surface divide-y divide-border/70 overflow-hidden shadow-sm">
                {chartList.slice(0, 5).map((f, idx) => (
                  <Link
                    key={f.id}
                    to={`/films/${f.slug || f.id}/box-office`}
                    className="flex items-center gap-3 px-3.5 py-2.5 active:bg-surface-2 transition-colors"
                  >
                    <span className={`w-5 text-center font-heading font-black text-sm ${idx === 0 ? 'text-amber-400' : 'text-text-muted'}`}>
                      {idx + 1}
                    </span>
                    <div className="w-9 h-13 rounded-lg overflow-hidden bg-surface-2 shrink-0">
                      <ImageWithFallback src={f.poster_url} alt="" fallbackType="film" name={f.title} className="w-full h-full object-cover" width={80} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-text-primary truncate">{formatFilmTitle(f.title)}</p>
                      <div className="h-1 rounded-full bg-surface-2 mt-1.5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand to-amber-400"
                          style={{ width: `${Math.max(8, (Number(f.box_office_domestic || 0) / maxGross) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <span className="text-xs font-black text-text-primary tabular-nums shrink-0">
                      {fmtGross(f.box_office_domestic)}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Sponsored Billboard (Panorama) */}
          <HomeSponsoredBanner format="panorama" />

          {/* 11. Studios, Film Academies & Crew */}
          {companies.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-brand">Ecosystem</p>
                  <h2 className="font-heading font-black text-xl tracking-tight">Studios &amp; Companies</h2>
                </div>
                <Link to="/companies" className="text-xs font-bold text-brand">Directory</Link>
              </div>
              <div className="flex gap-3 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {companies.slice(0, 8).map((co) => (
                  <Link
                    key={co.id}
                    to={`/companies/${co.slug || co.id}`}
                    className="snap-start shrink-0 w-[64vw] max-w-[240px] flex items-center gap-3 p-3 rounded-2xl bg-surface border border-border active:scale-[0.98] transition-transform"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-surface-2 shrink-0 border border-border/70">
                      <ImageWithFallback
                        src={co.logo_url}
                        alt={toTitleCase(co.name)}
                        fallbackType="company"
                        name={toTitleCase(co.name)}
                        className="w-full h-full object-cover"
                        width={96}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-text-primary truncate">{toTitleCase(co.name)}</p>
                      <p className="text-[10px] text-text-muted truncate mt-0.5">
                        {co.headquarters || co.company_type || 'Production'}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Behind the Camera (Crew Spotlight) */}
          {crew.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-center justify-between">
                <h2 className="font-heading font-black text-base tracking-tight">Behind the Camera</h2>
                <Link to="/people?craft=crew" className="text-xs font-bold text-brand">See all</Link>
              </div>
              <div className="flex gap-3.5 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {crew.slice(0, 8).map((p) => (
                  <Link
                    key={p.id}
                    to={`/people/${p.slug || p.id}`}
                    className="snap-start shrink-0 w-[76px] flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
                  >
                    <div className="w-[60px] h-[60px] rounded-full overflow-hidden bg-surface-2 border border-border">
                      <ImageWithFallback
                        src={p.photo_url}
                        alt={p.name}
                        fallbackType="avatar"
                        name={p.name}
                        className="w-full h-full object-cover object-top"
                        width={120}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-text-primary text-center line-clamp-1 w-full">
                      {formatPersonName(p.name).split(' ')[0]}
                    </span>
                    <span className="text-[9px] text-text-muted text-center line-clamp-1 -mt-1 w-full">
                      {p.known_for_department || 'Crew'}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* 12. Born Today / Industry Birthdays */}
          {birthdaySelection.people.length > 0 && (
            <section className="space-y-3">
              <div className="px-4 flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">Industry Calendar</p>
                  <h2 className="font-heading font-black text-xl tracking-tight">{birthdaySelection.label}</h2>
                </div>
                <Link to="/people" className="text-xs font-bold text-brand">All talent</Link>
              </div>
              <div className="flex gap-3 overflow-x-auto scrollbar-none px-4 pb-1 snap-x snap-mandatory">
                {birthdaySelection.people.slice(0, 8).map((person) => (
                  <Link
                    key={person.id}
                    to={`/people/${person.slug || person.id}`}
                    className={`snap-start shrink-0 w-[68vw] max-w-[260px] flex items-center gap-3 p-3 rounded-2xl border active:scale-[0.98] transition-transform ${
                      person._isExactToday
                        ? 'bg-surface-2 border-amber-400/40'
                        : 'bg-surface border-border'
                    }`}
                  >
                    <div
                      className={`w-14 h-14 rounded-full overflow-hidden shrink-0 bg-surface-2 ${
                        person._isExactToday ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-bg' : 'border border-border'
                      }`}
                    >
                      <ImageWithFallback
                        src={person.photo_url || person.photo_cutout_url}
                        alt={person.name}
                        fallbackType="avatar"
                        name={person.name}
                        className="w-full h-full object-cover object-top"
                        width={120}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <span className={`text-[9px] font-black uppercase tracking-wider ${person._isExactToday ? 'text-amber-400' : 'text-brand'}`}>
                        {person._isExactToday ? 'Birthday Today' : person._birthdayLabel}
                        {person._age ? ` · ${person._isExactToday ? `Turns ${person._age}` : `Age ${person._age}`}` : ''}
                      </span>
                      <p className="text-xs font-bold text-text-primary truncate">{formatPersonName(person.name)}</p>
                      <p className="text-[10px] text-text-muted truncate">
                        {person.known_for_department === 'Acting' ? 'Actor' : person.known_for_department || 'Filmmaker'}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* 13. Browse by Mood / Genre */}
          <section className="px-4 space-y-3">
            <h2 className="font-heading font-black text-xl tracking-tight">Browse by Mood</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {GENRE_CARDS.map((g) => (
                <Link
                  key={g.name}
                  to={g.to}
                  className={`h-16 rounded-2xl bg-gradient-to-br ${g.grad} px-4 flex items-end pb-3 text-white font-heading font-black text-base tracking-tight active:scale-[0.97] transition-transform shadow-sm`}
                >
                  {g.name}
                </Link>
              ))}
            </div>
          </section>

          {/* 14. Industry Toolkit */}
          <section className="px-4 space-y-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-brand">Built for African Cinema</p>
              <h2 className="font-heading font-black text-xl tracking-tight">Industry Tools</h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {MOBILE_TOOLS.map((tool) => (
                <Link
                  key={tool.title}
                  to={tool.to}
                  className="p-3.5 rounded-2xl bg-surface border border-border flex flex-col gap-2.5 active:scale-[0.97] transition-transform"
                >
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tool.accent}`}>
                    {tool.svg}
                  </span>
                  <div>
                    <p className="text-xs font-bold text-text-primary leading-tight">{tool.title}</p>
                    <p className="text-[10px] text-text-muted mt-0.5">{tool.sub}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ─── CINEMAS MODE ─── */}
      {mode === 'cinemas' && (
        <div className="px-4 pt-4 space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-heading font-black text-2xl tracking-tight">In Cinemas</h2>
              <p className="text-xs text-text-muted">{filteredCinemas.length} films showing now</p>
            </div>
            <Link to="/showtimes" className="text-xs font-bold text-brand">Showtimes →</Link>
          </div>
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-1">
            {cities.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCityFilter(c)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition ${
                  cityFilter === c ? 'bg-brand text-white' : 'bg-surface text-text-secondary border border-border'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            {filteredCinemas.map((f) => (
              <Link key={f.id} to={`/films/${f.slug || f.id}`} className="space-y-1.5 active:scale-[0.97] transition-transform">
                <div className="aspect-[2/3] rounded-2xl overflow-hidden bg-surface-2 shadow-md">
                  <ImageWithFallback src={f.poster_url} alt={f.title} fallbackType="film" name={f.title} className="w-full h-full object-cover" width={360} />
                </div>
                <p className="text-xs font-bold text-text-primary line-clamp-1">{formatFilmTitle(f.title)}</p>
                <p className="text-[10px] text-emerald-400 font-semibold line-clamp-1">
                  {formatShowtime(f.next_showtime, 'Showing today')}
                </p>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* ─── STREAMING MODE ─── */}
      {mode === 'streaming' && (
        <div className="px-4 pt-4 space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-heading font-black text-2xl tracking-tight">Where to Watch</h2>
              <p className="text-xs text-text-muted">Verified streaming &amp; free YouTube films</p>
            </div>
            <Link to="/watch/youtube" className="text-xs font-bold text-brand">YouTube →</Link>
          </div>
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-1">
            {STREAM_CHIPS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setStreamFilter(sc.id)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                  streamFilter === sc.id ? 'bg-brand text-white' : 'bg-surface text-text-secondary border border-border'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <div className="divide-y divide-border/70">
            {streamingItems.map((f, idx) => (
              <Link
                key={f.id}
                to={`/films/${f.slug || f.id}`}
                className="flex items-center gap-3 py-3 active:bg-surface-2/60 rounded-xl px-1"
              >
                <span className="w-5 text-center text-xs font-black text-text-muted">{idx + 1}</span>
                <div className="w-11 h-16 rounded-xl overflow-hidden bg-surface-2 shrink-0">
                  <ImageWithFallback src={f.poster_url} alt="" fallbackType="film" name={f.title} className="w-full h-full object-cover" width={100} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-text-primary truncate">{formatFilmTitle(f.title)}</p>
                  <p className="text-[11px] text-text-muted mt-0.5 truncate">
                    {[
                      f.year,
                      f.view_count > 0 ? `${formatViewCount(f.view_count)} views` : f.release_type?.replace('_', ' '),
                    ].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <Icon icon="solar:alt-arrow-right-linear" className="text-text-muted shrink-0" width="16" />
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* ─── STAGE MODE ─── */}
      {mode === 'stage' && (
        <div className="px-4 pt-4 space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-heading font-black text-2xl tracking-tight">Stage &amp; Theatre</h2>
              <p className="text-xs text-text-muted">Live runs across Nigeria &amp; Africa</p>
            </div>
            <Link to="/plays" className="text-xs font-bold text-purple-400">All plays →</Link>
          </div>
          <div className="space-y-3">
            {upcomingPlays.slice(0, 12).map((pl) => (
              <Link
                key={pl.id}
                to={`/plays/${pl.slug || pl.id}`}
                className="flex items-center gap-3.5 p-3 rounded-2xl bg-surface border border-purple-500/20 active:scale-[0.98] transition-transform"
              >
                <div className="w-16 h-22 rounded-xl overflow-hidden bg-surface-2 shrink-0">
                  <ImageWithFallback src={pl.poster_url} alt={pl.title} fallbackType="film" name={pl.title} className="w-full h-full object-cover" width={140} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="text-[9px] font-black uppercase tracking-wider text-purple-400">Live Show</span>
                  <p className="text-sm font-bold text-text-primary line-clamp-2 leading-snug">{pl.title}</p>
                  <p className="text-[11px] text-text-muted truncate">{pl.venue || pl.city || 'Lagos'}</p>
                </div>
                <Icon icon="solar:alt-arrow-right-linear" className="text-text-muted shrink-0" width="18" />
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* ─── BOX OFFICE CHARTS MODE ─── */}
      {mode === 'charts' && (
        <div className="px-4 pt-4 space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-heading font-black text-2xl tracking-tight">Box Office</h2>
              <p className="text-xs text-text-muted">Verified theatrical grosses</p>
            </div>
            <Link to="/box-office" className="text-xs font-bold text-brand">All-time →</Link>
          </div>
          <div className="rounded-3xl bg-surface divide-y divide-border/70 overflow-hidden">
            {chartList.map((f, idx) => (
              <Link
                key={f.id}
                to={`/films/${f.slug || f.id}/box-office`}
                className="flex items-center gap-3 px-4 py-3 active:bg-surface-2"
              >
                <span className={`w-6 text-center font-heading font-black text-base ${idx === 0 ? 'text-amber-400' : idx < 3 ? 'text-brand' : 'text-text-muted'}`}>
                  {idx + 1}
                </span>
                <div className="w-11 h-16 rounded-xl overflow-hidden bg-surface-2 shrink-0">
                  <ImageWithFallback src={f.poster_url} alt="" fallbackType="film" name={f.title} className="w-full h-full object-cover" width={100} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-text-primary truncate">{formatFilmTitle(f.title)}</p>
                  <div className="h-1.5 rounded-full bg-surface-2 mt-2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand to-amber-400"
                      style={{ width: `${Math.max(8, (Number(f.box_office_domestic || 0) / maxGross) * 100)}%` }}
                    />
                  </div>
                </div>
                <span className="text-xs font-black text-text-primary tabular-nums shrink-0">
                  {fmtGross(f.box_office_domestic)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* ─── CASTING MODE ─── */}
      {mode === 'casting' && (
        <div className="pt-2">
          <Suspense fallback={<div className="px-4 py-10 text-center text-xs text-text-muted">Loading casting calls…</div>}>
            <HomeCastingStrip />
          </Suspense>
          <div className="px-4 pt-4">
            <Link
              to="/casting-calls"
              className="w-full h-11 rounded-full bg-brand text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
            >
              <span>Browse All Open Calls</span>
              <Icon icon="solar:arrow-right-linear" width="16" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
