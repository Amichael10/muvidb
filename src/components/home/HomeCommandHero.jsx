import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import ImageWithFallback from '../ui/ImageWithFallback';
import { formatFilmTitle } from '../../utils/format';
import { getFilmBackdrop } from '../../lib/filmImages';
import { AiAssistantModal } from '../mcp/AiAssistantPrompt';

const QUICK_JUMPS = [
  { label: 'In Cinemas', to: '/showtimes', icon: 'solar:ticket-bold', accent: 'text-emerald-400' },
  { label: 'New Releases', to: '/browse?sort=newest', icon: 'solar:fire-bold', accent: 'text-brand' },
  { label: 'Free YouTube', to: '/watch/youtube', icon: 'simple-icons:youtube', accent: 'text-[#FF0000]' },
  { label: 'Stage Plays', to: '/plays', icon: 'solar:mask-hamsa-bold', accent: 'text-purple-400' },
  { label: 'Box Office', to: '/box-office', icon: 'solar:chart-square-bold', accent: 'text-amber-400' },
  { label: 'Casting Calls', to: '/casting-calls', icon: 'solar:case-minimalistic-bold', accent: 'text-sky-400' },
];

const SLIDE_DURATION_MS = 9000;

const getScore = (film) => {
  if (!film) return null;
  if (film.imdb_rating > 0) return Number(film.imdb_rating).toFixed(1);
  if (film.tmdb_rating > 0) return Number(film.tmdb_rating).toFixed(1);
  if (film.audience_rating > 0) return Number(film.audience_rating).toFixed(1);
  if (film.liked_percent > 0) return (Number(film.liked_percent) / 10).toFixed(1);
  return null;
};

const getYouTubeId = (film) => {
  if (!film) return null;
  if (film.trailer_youtube_id) return film.trailer_youtube_id;
  const raw = film.trailer_url || '';
  const match = raw.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
};

export default function HomeCommandHero({
  featuredFilms = [],
  isLoadingHero = false,
  watchlistIds = new Set(),
  onToggleWatchlist,
}) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [trailerFilm, setTrailerFilm] = useState(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const touchStartX = useRef(null);

  const slides = featuredFilms.slice(0, 5);
  const safeIdx = slides.length > 0 ? slideIdx % slides.length : 0;
  const activeFilm = slides[safeIdx] || null;

  useEffect(() => {
    if (slides.length <= 1 || isPaused || trailerFilm) return undefined;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, SLIDE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [slides.length, isPaused, trailerFilm]);

  const goPrev = () => {
    if (slides.length <= 1) return;
    setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    if (slides.length <= 1) return;
    setSlideIdx((prev) => (prev + 1) % slides.length);
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null || slides.length <= 1) return;
    const endX = e.changedTouches?.[0]?.clientX;
    if (typeof endX !== 'number') return;
    const diff = touchStartX.current - endX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
  };

  const score = getScore(activeFilm);
  const activeTitle = activeFilm ? formatFilmTitle(activeFilm.title) : '';
  const activePath = activeFilm ? `/films/${activeFilm.slug || activeFilm.id}` : '/browse';
  const activeTrailerId = getYouTubeId(activeFilm);
  const activeExternalTrailer = !activeTrailerId ? (activeFilm?.trailer_external_url || activeFilm?.trailer_url) : null;
  const isInWatchlist = activeFilm ? watchlistIds?.has?.(activeFilm.id) : false;

  const trailerModalYtId = getYouTubeId(trailerFilm);

  return (
    <section className="relative border-b border-hairline bg-bg overflow-x-clip -mt-[72px]">
      {/* ─── FULL-BLEED MINIMALIST EDITORIAL HERO ─── */}
      <div
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative w-full h-[calc(58vh+72px)] min-h-[455px] max-h-[560px] md:h-[calc(64vh+72px)] md:min-h-[592px] md:max-h-[752px] lg:min-h-[672px] overflow-hidden bg-surface flex flex-col justify-end group select-none"
      >
        {isLoadingHero && !activeFilm ? (
          <div className="absolute inset-0 bg-surface-2 animate-pulse" />
        ) : activeFilm ? (
          <>
            {/* Mobile (< md): Portrait poster_url */}
            <ImageWithFallback
              src={activeFilm.poster_url || getFilmBackdrop(activeFilm)}
              alt={activeTitle}
              fallbackType="film"
              name={activeTitle}
              className="md:hidden absolute inset-0 w-full h-full object-cover object-top"
              width={800}
              sizes="100vw"
              fetchPriority="high"
            />

            {/* Tablet & Desktop (md+): Edge-to-edge widescreen backdrop */}
            <ImageWithFallback
              src={getFilmBackdrop(activeFilm) || activeFilm.poster_url}
              alt={activeTitle}
              fallbackType="film"
              name={activeTitle}
              className="hidden md:block absolute inset-0 w-full h-full object-cover object-center transition-transform duration-1000 group-hover:scale-[1.02]"
              width={1600}
              sizes="100vw"
              fetchPriority="high"
            />

            {/* Always-dark Cinematic Scrims so photography & white text stay crisp in both Light & Dark mode */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/20" />
            <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-black/90 via-black/45 to-transparent" />

            {/* Desktop Hover Prev / Next Controls */}
            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous featured film"
                  className="hidden lg:flex absolute left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer backdrop-blur-md"
                >
                  <Icon icon="solar:alt-arrow-left-linear" className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next featured film"
                  className="hidden lg:flex absolute right-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer backdrop-blur-md"
                >
                  <Icon icon="solar:alt-arrow-right-linear" className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Foreground Content */}
            <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-6 sm:pb-8 lg:pb-10">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="max-w-2xl space-y-3 sm:space-y-3.5">
                  {/* Status & Meta Row */}
                  <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold">
                    {activeFilm.is_in_cinemas ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 uppercase tracking-wider text-[10px]">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        In Cinemas
                      </span>
                    ) : activeFilm.youtube_url ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-400/40 text-red-300 uppercase tracking-wider text-[10px]">
                        <Icon icon="simple-icons:youtube" className="text-[10px]" />
                        Free on YouTube
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand/20 border border-brand/40 text-brand uppercase tracking-wider text-[10px]">
                        Featured Spotlight
                      </span>
                    )}

                    {activeFilm.year && <span className="text-white/80">{activeFilm.year}</span>}
                    {activeFilm.genres?.length > 0 && (
                      <span className="text-white/70 truncate">
                        · {activeFilm.genres.slice(0, 3).join(' · ')}
                      </span>
                    )}
                    {score && (
                      <span className="inline-flex items-center gap-1 text-amber-400">
                        · ★ {score}
                      </span>
                    )}
                  </div>

                  {/* Dramatic Display Title */}
                  <Link to={activePath} className="block group/title">
                    <h1 className="font-heading font-black text-3xl sm:text-5xl lg:text-6xl tracking-tight leading-[1.03] text-white group-hover/title:text-brand transition-colors line-clamp-2 drop-shadow-sm">
                      {activeTitle}
                    </h1>
                  </Link>

                  {/* Synopsis */}
                  {(activeFilm.tagline || activeFilm.synopsis) && (
                    <p className="text-xs sm:text-base text-white/80 line-clamp-2 max-w-xl leading-relaxed">
                      {activeFilm.tagline || activeFilm.synopsis}
                    </p>
                  )}

                  {/* Minimalist Action Row */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {activeTrailerId ? (
                      <button
                        type="button"
                        onClick={() => setTrailerFilm(activeFilm)}
                        className="px-5 sm:px-6 py-3 rounded-full bg-brand hover:bg-brand-hover text-white text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-2 active:scale-95 cursor-pointer shadow-lg shadow-brand/25"
                      >
                        <Icon icon="solar:play-bold" className="text-sm sm:text-base" />
                        <span>Watch Trailer</span>
                      </button>
                    ) : activeExternalTrailer ? (
                      <a
                        href={activeExternalTrailer}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-5 sm:px-6 py-3 rounded-full bg-brand hover:bg-brand-hover text-white text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-2 active:scale-95 shadow-lg shadow-brand/25"
                      >
                        <Icon icon="solar:play-bold" className="text-sm sm:text-base" />
                        <span>Watch Trailer</span>
                      </a>
                    ) : (
                      <Link
                        to={activePath}
                        className="px-5 sm:px-6 py-3 rounded-full bg-brand hover:bg-brand-hover text-white text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-2 active:scale-95 shadow-lg shadow-brand/25"
                      >
                        <Icon icon="solar:clapperboard-play-bold" className="text-sm sm:text-base" />
                        <span>Explore Film</span>
                      </Link>
                    )}

                    {activeFilm.is_in_cinemas ? (
                      <Link
                        to={`/showtimes?film=${encodeURIComponent(activeFilm.slug || activeFilm.id)}`}
                        className="px-4 sm:px-5 py-3 rounded-full border border-white/25 bg-black/45 hover:bg-black/65 text-white text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-2 backdrop-blur-md"
                      >
                        <Icon icon="solar:ticket-bold" className="text-sm sm:text-base text-emerald-400" />
                        <span>Showtimes</span>
                      </Link>
                    ) : (
                      (activeTrailerId || activeExternalTrailer) && (
                        <Link
                          to={activePath}
                          className="px-4 sm:px-5 py-3 rounded-full border border-white/25 bg-black/45 hover:bg-black/65 text-white text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-2 backdrop-blur-md"
                        >
                          <Icon icon="solar:info-circle-bold" className="text-sm sm:text-base opacity-90" />
                          <span>Details &amp; Cast</span>
                        </Link>
                      )
                    )}

                    {onToggleWatchlist && (
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(activeFilm)}
                        aria-label={isInWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                        className={`px-3.5 sm:px-4 py-3 rounded-full border text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-1.5 backdrop-blur-md cursor-pointer ${
                          isInWatchlist
                            ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-300'
                            : 'border-white/25 bg-black/45 hover:bg-black/65 text-white'
                        }`}
                      >
                        <Icon
                          icon={isInWatchlist ? 'solar:bookmark-bold' : 'solar:bookmark-linear'}
                          className="text-sm sm:text-base"
                        />
                        <span className="hidden sm:inline">
                          {isInWatchlist ? 'Saved' : 'Watchlist'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Mobile: Slim progress-bar pager dots (saves vertical fold space) */}
                {slides.length > 1 && (
                  <div className="flex md:hidden items-center gap-1.5 self-start pt-1" role="tablist" aria-label="Featured slides">
                    {slides.map((s, idx) => {
                      const isActive = idx === safeIdx;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSlideIdx(idx)}
                          aria-label={`Show slide ${idx + 1}`}
                          className={`h-1 rounded-full transition-all cursor-pointer ${
                            isActive ? 'w-7 bg-brand' : 'w-2 bg-white/40 hover:bg-white/70'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}

                {/* Desktop & Tablet: Square Poster Thumbnails Switcher */}
                {slides.length > 1 && (
                  <div className="hidden md:flex items-center gap-2 self-start lg:self-end max-w-full overflow-x-auto scrollbar-hide bg-black/45 backdrop-blur-md p-1.5 rounded-xl border border-white/15">
                    {slides.map((s, idx) => {
                      const isActive = idx === safeIdx;
                      const sTitle = formatFilmTitle(s.title);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSlideIdx(idx)}
                          aria-label={`Show ${sTitle || `slide ${idx + 1}`}`}
                          title={sTitle}
                          className={`relative w-10 h-10 sm:w-12 sm:h-12 rounded-lg overflow-hidden transition-all cursor-pointer shrink-0 ${
                            isActive
                              ? 'ring-2 ring-brand scale-105 opacity-100 shadow-lg'
                              : 'opacity-60 hover:opacity-100 border border-white/15'
                          }`}
                        >
                          <ImageWithFallback
                            src={s.poster_url || getFilmBackdrop(s)}
                            alt={sTitle}
                            fallbackType="film"
                            name={sTitle}
                            className="w-full h-full object-cover"
                            width={96}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>

      {/* ─── ANCHORED QUICK DISCOVERY BAR (Sticky below header on mobile) ─── */}
      <div className="sticky top-[56px] md:static z-30 bg-bg/92 md:bg-surface/90 backdrop-blur-xl border-t border-b md:border-b-0 border-border/70">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex items-center gap-2 overflow-x-auto scrollbar-hide snap-x snap-mandatory">
          {QUICK_JUMPS.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className="snap-start shrink-0 inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full border border-border/80 bg-surface-2/60 hover:border-brand/60 hover:bg-surface-2 text-[11px] sm:text-xs font-bold text-text-primary transition-colors"
            >
              <Icon icon={item.icon} className={`text-xs sm:text-sm ${item.accent}`} />
              <span>{item.label}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="snap-start shrink-0 inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full border border-brand/35 bg-brand/10 hover:bg-brand/20 text-[11px] sm:text-xs font-bold text-brand transition-colors cursor-pointer"
          >
            <Icon icon="solar:magic-stick-3-bold" className="text-xs sm:text-sm" />
            <span>Use in ChatGPT &amp; Claude</span>
          </button>
        </div>
      </div>

      <AiAssistantModal open={aiModalOpen} onClose={() => setAiModalOpen(false)} />

      {/* ─── INLINE TRAILER MODAL ─── */}
      {trailerFilm && trailerModalYtId && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setTrailerFilm(null)}
        >
          <div
            className="relative w-full max-w-4xl bg-surface rounded-2xl overflow-hidden border border-white/15 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-hairline">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand">Official Trailer</p>
                <h3 className="font-heading font-bold text-sm sm:text-base text-text-primary truncate">
                  {formatFilmTitle(trailerFilm.title)}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to={`/films/${trailerFilm.slug || trailerFilm.id}`}
                  className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs font-bold text-text-primary transition-colors"
                >
                  Film Page
                </Link>
                <button
                  type="button"
                  onClick={() => setTrailerFilm(null)}
                  aria-label="Close trailer"
                  className="w-8 h-8 rounded-lg bg-surface-2 hover:bg-surface-3 flex items-center justify-center text-text-primary cursor-pointer"
                >
                  <Icon icon="solar:close-circle-bold" className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                className="w-full h-full"
                src={`https://www.youtube.com/embed/${trailerModalYtId}?autoplay=1&rel=0`}
                title={`${formatFilmTitle(trailerFilm.title)} Trailer`}
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
