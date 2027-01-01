import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import ImageWithFallback from '../ui/ImageWithFallback';
import ReviewSection from './ReviewSection';
import CriticReviewsSection from './CriticReviewsSection';
import RateMoviePrompt from './RateMoviePrompt';
import { formatFilmTitle, formatPersonName, toSentenceCase } from '../../utils/format';
import { getFilmBackdrop, getFilmPoster } from '../../lib/filmImages';
import { getWatchUrl } from '../../lib/platforms';
import { formatViewCount } from '../../utils/youtube';
import { dedupeAwards } from '../../lib/awards';

const fmtRuntime = (mins) => {
  const m = Number(mins || 0);
  if (!m) return null;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h > 0 ? `${h}h ${r}m` : `${r}m`;
};

export default function MobileFilmView({
  film,
  slug,
  user,
  cast = [],
  crew = [],
  episodes = [],
  relatedFilms = [],
  availablePlatforms = [],
  fullYoutubeUrl,
  trailerVideoId,
  domGross = 0,
  symbol = '₦',
  formattedGross = '',
  showYoutubeViews = false,
  criticSummary = { score: null, count: 0 },
  ratingValue = null,
  inWatchlist = false,
  watchlistLoading = false,
  onWatchlist,
  userReaction,
  likesCount = 0,
  dislikesCount = 0,
  reactionLoading = false,
  onReaction,
  onSuggestEdit,
  onReport,
  showReviewForm = false,
  onOpenReviewForm,
  onCloseReviewForm,
  heroLanguages = [],
}) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('about');
  const [castSheetOpen, setCastSheetOpen] = useState(false);
  const [castFilter, setCastFilter] = useState('cast');
  const [synExpanded, setSynExpanded] = useState(false);
  const ignoreSpyRef = useRef(false);
  const spyTimerRef = useRef(null);

  const cleanAwards = useMemo(
    () => (Array.isArray(film?.awards) ? dedupeAwards(film.awards) : []),
    [film?.awards]
  );

  // Scroll-linked section IDs (Cast intentionally stays a compact preview rail + modal sheet)
  const scrollableSectionIds = useMemo(
    () => [
      'about',
      ...(episodes.length > 0 ? ['episodes'] : []),
      'reviews',
      ...(cleanAwards.length > 0 ? ['awards'] : []),
      'more',
    ],
    [episodes.length, cleanAwards.length]
  );

  // Highlight active tab automatically as the user scrolls
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (ignoreSpyRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0].target.getAttribute('data-film-section');
          if (id) setActiveTab(id);
        }
      },
      {
        rootMargin: '-128px 0px -55% 0px',
        threshold: [0, 0.15, 0.4],
      }
    );

    scrollableSectionIds.forEach((id) => {
      const el = document.getElementById(`film-sec-${id}`);
      if (el) observer.observe(el);
    });

    return () => {
      observer.disconnect();
      if (spyTimerRef.current) window.clearTimeout(spyTimerRef.current);
    };
  }, [scrollableSectionIds]);

  // Lock body scroll when full Cast & Crew sheet is open
  useEffect(() => {
    if (!castSheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [castSheetOpen]);

  if (!film) return null;

  const runtime = fmtRuntime(film.runtime_minutes || film.runtime);
  const directors = crew.filter((c) => /director/i.test(c.role || ''));
  const writers = crew.filter((c) => /writer|screenplay/i.test(c.role || ''));
  const title = formatFilmTitle(film.title);

  const tabs = [
    { id: 'about', label: 'About' },
    ...(cast.length > 0 || crew.length > 0 ? [{ id: 'cast', label: 'Cast', count: cast.length, isSheet: true }] : []),
    ...(episodes.length > 0 ? [{ id: 'episodes', label: 'Episodes', count: episodes.length }] : []),
    { id: 'reviews', label: 'Reviews' },
    ...(cleanAwards.length > 0 ? [{ id: 'awards', label: 'Awards', count: cleanAwards.length }] : []),
    { id: 'more', label: 'More' },
  ];

  const openCastSheet = (filter = 'cast') => {
    setCastFilter(filter);
    setCastSheetOpen(true);
  };

  const scrollToSection = (sectionId) => {
    setActiveTab(sectionId);
    ignoreSpyRef.current = true;
    if (spyTimerRef.current) window.clearTimeout(spyTimerRef.current);
    spyTimerRef.current = window.setTimeout(() => {
      ignoreSpyRef.current = false;
    }, 750);

    const el = document.getElementById(`film-sec-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleTabPress = (t) => {
    if (t.isSheet) {
      openCastSheet('cast');
      return;
    }
    scrollToSection(t.id);
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({ title, text: `Check out ${title} on MuviDB`, url: window.location.href }).catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast.success('Link copied!');
    }
  };

  const primaryAction = () => {
    if (availablePlatforms.length > 0 && availablePlatforms[0].id === 'youtube' && fullYoutubeUrl) {
      return (
        <a
          href={fullYoutubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full h-12 rounded-full bg-[#FF0000] text-white text-sm font-black flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform"
        >
          <Icon icon="simple-icons:youtube" className="text-base" />
          <span>Watch Full Movie</span>
        </a>
      );
    }
    if (film.is_in_cinemas) {
      return (
        <Link
          to={`/showtimes?film=${encodeURIComponent(film.slug || film.id)}`}
          className="w-full h-12 rounded-full bg-brand text-white text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-brand/30 active:scale-[0.98] transition-transform"
        >
          <Icon icon="solar:ticket-bold" className="text-base" />
          <span>Find Showtimes</span>
        </Link>
      );
    }
    if (trailerVideoId) {
      return (
        <a
          href={fullYoutubeUrl || `https://www.youtube.com/watch?v=${trailerVideoId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full h-12 rounded-full bg-text-primary text-bg text-sm font-black flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform"
        >
          <Icon icon="solar:play-bold" className="text-base" />
          <span>Watch Trailer</span>
        </a>
      );
    }
    return (
      <button
        type="button"
        onClick={onWatchlist}
        disabled={watchlistLoading}
        className="w-full h-12 rounded-full bg-brand text-white text-sm font-black flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform cursor-pointer"
      >
        <Icon icon={inWatchlist ? 'solar:bookmark-check-bold' : 'solar:bookmark-bold'} className="text-base" />
        <span>{inWatchlist ? 'Saved to Watchlist' : 'Add to Watchlist'}</span>
      </button>
    );
  };

  return (
    <div className="md:hidden w-full bg-bg text-text-primary pb-28">
      {/* ─── FULL-BLEED THEATRICAL POSTER HERO ─── */}
      <div className="relative h-[56vh] min-h-[410px] max-h-[520px] w-full overflow-hidden bg-black">
        <ImageWithFallback
          src={getFilmPoster(film) || getFilmBackdrop(film)}
          alt={title}
          fallbackType="film"
          name={title}
          className="w-full h-full object-cover object-top"
          width={800}
          loading="eager"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.06) 28%, rgba(0,0,0,0.72) 64%, rgba(0,0,0,0.92) 84%, var(--color-bg, #080A0D) 100%)',
          }}
        />

        {/* Floating Top Controls */}
        <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/browse'))}
            aria-label="Back"
            className="w-10 h-10 rounded-full liquid-glass-overlay text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share"
            className="w-10 h-10 rounded-full liquid-glass-overlay text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
            </svg>
          </button>
        </div>

        {/* Bottom-Anchored Theatrical Title Lockup */}
        <div className="absolute bottom-0 left-0 right-0 px-5 pb-3 z-10 flex items-end gap-3.5">
          <div className="w-[74px] aspect-[2/3] rounded-xl overflow-hidden shadow-2xl border border-white/20 shrink-0 bg-surface-2">
            <ImageWithFallback
              src={getFilmPoster(film)}
              alt=""
              fallbackType="film"
              name={title}
              className="w-full h-full object-cover"
              width={180}
            />
          </div>
          <div className="min-w-0 flex-1 pb-0.5 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              {film.is_in_cinemas && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  In Cinemas
                </span>
              )}
              {film.nfvcb_rating && (
                <span className="px-1.5 py-0.5 rounded bg-white/15 text-white text-[9px] font-black uppercase">
                  {film.nfvcb_rating}
                </span>
              )}
            </div>
            <h1 className="font-heading font-black text-2xl leading-[1.08] tracking-tight text-white line-clamp-2 drop-shadow">
              {title}
            </h1>
            <p className="text-[11px] font-semibold text-white/75 line-clamp-1">
              {[film.year, runtime, ...(film.genres || []).slice(0, 2)].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
      </div>

      {/* ─── PRIMARY CTA + LETTERBOXD ACTION ROW ─── */}
      <div className="px-5 pt-3 space-y-4">
        {primaryAction()}

        <div className="grid grid-cols-3 gap-2 py-1">
          <button
            type="button"
            onClick={onWatchlist}
            disabled={watchlistLoading}
            className="flex flex-col items-center gap-1 py-2 rounded-2xl active:bg-surface-2 transition cursor-pointer"
          >
            <Icon
              icon={inWatchlist ? 'solar:bookmark-check-bold' : 'solar:bookmark-linear'}
              className={`text-2xl ${inWatchlist ? 'text-brand' : 'text-text-primary'}`}
            />
            <span className="text-[11px] font-bold text-text-secondary">
              {inWatchlist ? 'Saved' : 'Watchlist'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenReviewForm?.();
              scrollToSection('reviews');
            }}
            className="flex flex-col items-center gap-1 py-2 rounded-2xl active:bg-surface-2 transition cursor-pointer"
          >
            <Icon icon="solar:star-linear" className="text-2xl text-amber-400" />
            <span className="text-[11px] font-bold text-text-secondary">Rate</span>
          </button>

          <button
            type="button"
            onClick={() => onReaction?.('like')}
            disabled={reactionLoading}
            className="flex flex-col items-center gap-1 py-2 rounded-2xl active:bg-surface-2 transition cursor-pointer"
          >
            <Icon
              icon={userReaction === 'like' ? 'solar:heart-bold' : 'solar:heart-linear'}
              className={`text-2xl ${userReaction === 'like' ? 'text-rose-500' : 'text-text-primary'}`}
            />
            <span className="text-[11px] font-bold text-text-secondary">
              {likesCount > 0 ? likesCount : 'Like'}
            </span>
          </button>
        </div>

        {/* Cardless Hairline Scores Strip */}
        <div className="flex items-center justify-around py-3 border-y border-border/70 text-center">
          <div className="flex-1">
            <p className="text-lg font-black font-heading text-text-primary tabular-nums">
              {criticSummary.score != null ? `${Math.round(criticSummary.score)}%` : '—'}
            </p>
            <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Critics</p>
          </div>
          <div className="w-px h-7 bg-border/70" />
          <div className="flex-1">
            <p className="text-lg font-black font-heading text-amber-400 tabular-nums">
              {ratingValue ? `★ ${ratingValue}` : '—'}
            </p>
            <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Rating</p>
          </div>
          {(domGross > 0 || showYoutubeViews) && (
            <>
              <div className="w-px h-7 bg-border/70" />
              <Link
                to={`/films/${film.slug || film.id}/box-office`}
                className="flex-1 active:opacity-75"
              >
                <p className="text-lg font-black font-heading text-brand tabular-nums whitespace-nowrap">
                  {domGross > 0
                    ? `${symbol}${domGross >= 1_000_000_000 ? `${(domGross / 1_000_000_000).toFixed(2)}B` : domGross >= 1_000_000 ? `${(domGross / 1_000_000).toFixed(1)}M` : formattedGross}`
                    : formatViewCount(film.view_count)}
                </p>
                <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">
                  {domGross > 0 ? 'Box Office' : 'Views'}
                </p>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* ─── STICKY LIQUID GLASS SCROLL-SPY TABS ─── */}
      <div
        id="mobile-film-tabs"
        className="sticky top-[72px] z-30 liquid-glass-bar mt-2 px-4 flex items-center gap-5 overflow-x-auto scrollbar-none scroll-mt-[72px]"
      >
        {tabs.map((t) => {
          const active = !t.isSheet && activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabPress(t)}
              className={`relative shrink-0 py-3 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                active ? 'text-text-primary' : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <span>{t.label}</span>
              {typeof t.count === 'number' && t.count > 0 && (
                <span className="text-[10px] font-bold text-text-muted">{t.count}</span>
              )}
              {t.isSheet && (
                <Icon icon="solar:arrow-right-up-linear" className="text-[10px] opacity-60" />
              )}
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-brand" />
              )}
            </button>
          );
        })}
      </div>

      {/* ─── ALL SCROLLABLE SECTIONS (EXCEPT FULL CAST → SHEET) ─── */}
      <div className="pt-5 space-y-9">
        {/* 1. ABOUT */}
        <section
          id="film-sec-about"
          data-film-section="about"
          className="space-y-7 scroll-mt-[128px]"
        >
          {film.synopsis && (
            <div className="px-5 space-y-2">
              <p className={`text-[15px] leading-relaxed text-text-secondary ${synExpanded ? '' : 'line-clamp-4'}`}>
                {toSentenceCase(film.synopsis)}
              </p>
              {film.synopsis.length > 180 && (
                <button
                  type="button"
                  onClick={() => setSynExpanded((e) => !e)}
                  className="text-xs font-bold text-brand cursor-pointer"
                >
                  {synExpanded ? 'Show less' : 'Read more'}
                </button>
              )}
            </div>
          )}

          {availablePlatforms.length > 0 && (
            <div className="px-5 space-y-2.5">
              <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Where to Watch</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {availablePlatforms.map((platform) => {
                  const url = platform.id === 'youtube' && fullYoutubeUrl ? fullYoutubeUrl : getWatchUrl(film, platform.id);
                  const inner = (
                    <div className="flex items-center justify-between px-3.5 py-3 rounded-2xl liquid-glass active:scale-[0.97] transition-transform">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon icon={platform.icon} className="text-lg shrink-0" style={{ color: platform.color || undefined }} />
                        <span className="text-xs font-bold text-text-primary truncate">{platform.name}</span>
                      </div>
                      <Icon icon="solar:arrow-right-up-linear" className="text-xs text-text-muted shrink-0" />
                    </div>
                  );
                  return url ? (
                    <a key={platform.id} href={url} target="_blank" rel="noopener noreferrer">{inner}</a>
                  ) : (
                    <Link key={platform.id} to={`/watch/${platform.id}`}>{inner}</Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top Cast Preview Rail — Click "View All" to open full Cast & Crew Liquid Glass sheet */}
          {(cast.length > 0 || crew.length > 0) && (
            <div className="space-y-3">
              <div className="px-5 flex items-center justify-between">
                <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Top Cast</h3>
                <button
                  type="button"
                  onClick={() => openCastSheet(cast.length > 0 ? 'cast' : 'crew')}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full liquid-glass-tile text-xs font-bold text-brand active:scale-95 transition-transform cursor-pointer"
                >
                  <span>View all ({cast.length + crew.length})</span>
                  <Icon icon="solar:alt-arrow-right-linear" width="13" />
                </button>
              </div>
              {cast.length > 0 && (
                <div className="flex gap-3.5 overflow-x-auto scrollbar-none px-5 snap-x snap-mandatory">
                  {cast.slice(0, 10).map((m, i) => (
                    <Link
                      key={m.id || i}
                      to={`/people/${m.slug || m.id}`}
                      className="snap-start shrink-0 w-[72px] flex flex-col items-center text-center gap-1.5 active:scale-95 transition-transform"
                    >
                      <div className="w-[62px] h-[62px] rounded-full overflow-hidden bg-surface-2 border border-border">
                        <ImageWithFallback src={m.photo_url} alt={m.name} fallbackType="avatar" name={m.name} className="w-full h-full object-cover object-top" width={120} />
                      </div>
                      <p className="text-[11px] font-bold text-text-primary line-clamp-1 w-full">{formatPersonName(m.name)}</p>
                      <p className="text-[9px] text-text-muted line-clamp-1 w-full -mt-1">{m.role}</p>
                    </Link>
                  ))}
                  {cast.length > 10 && (
                    <button
                      type="button"
                      onClick={() => openCastSheet('cast')}
                      className="snap-start shrink-0 w-[72px] flex flex-col items-center text-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
                    >
                      <div className="w-[62px] h-[62px] rounded-full liquid-glass-tile flex items-center justify-center text-brand font-black text-xs">
                        +{cast.length - 10}
                      </div>
                      <p className="text-[11px] font-bold text-brand">View All</p>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Hairline Key Details Ledger */}
          <div className="px-5 space-y-2.5">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Film Details</h3>
            <div className="rounded-3xl liquid-glass divide-y divide-border/60 px-4">
              {[
                directors.length > 0 && { k: 'Director', v: directors.map((d) => formatPersonName(d.name)).join(', ') },
                writers.length > 0 && { k: 'Writers', v: writers.slice(0, 3).map((d) => formatPersonName(d.name)).join(', ') },
                film.release_date && { k: 'Release Date', v: film.release_date },
                runtime && { k: 'Runtime', v: runtime },
                heroLanguages.length > 0 && { k: 'Language', v: heroLanguages.map((l) => l.label).join(', ') },
                Array.isArray(film.countries) && film.countries.length > 0 && { k: 'Country', v: film.countries.join(', ') },
                film.distributor && { k: 'Distributor', v: film.distributor },
                domGross > 0 && { k: 'Box Office', v: `${symbol}${formattedGross}` },
              ]
                .filter(Boolean)
                .map((row) => (
                  <div key={row.k} className="py-3 flex items-start justify-between gap-4 text-xs">
                    <span className="text-text-muted font-semibold shrink-0">{row.k}</span>
                    <span className="text-text-primary font-bold text-right">{row.v}</span>
                  </div>
                ))}
            </div>
          </div>
        </section>

        {/* 2. EPISODES (Series only) */}
        {episodes.length > 0 && (
          <section
            id="film-sec-episodes"
            data-film-section="episodes"
            className="px-5 space-y-3 scroll-mt-[128px] pt-2 border-t border-border/50"
          >
            <div className="flex items-center justify-between pt-4">
              <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">
                Episodes ({episodes.length})
              </h3>
            </div>
            <div className="divide-y divide-border/60">
              {episodes.map((ep) => (
                <Link
                  key={ep.id}
                  to={`/films/${ep.slug || ep.id}`}
                  className="flex items-center gap-3 py-3 active:bg-surface-2/60 rounded-xl"
                >
                  <div className="w-24 aspect-video rounded-xl overflow-hidden bg-surface-2 shrink-0">
                    <ImageWithFallback src={ep.backdrop_url || ep.poster_url} alt="" fallbackType="film" name={ep.title} className="w-full h-full object-cover" width={200} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-wider text-brand">
                      {ep.season_number ? `S${ep.season_number} · ` : ''}Ep {ep.episode_number || '—'}
                    </p>
                    <p className="text-sm font-bold text-text-primary line-clamp-1">{formatFilmTitle(ep.title)}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 3. REVIEWS */}
        <section
          id="film-sec-reviews"
          data-film-section="reviews"
          className="px-4 space-y-5 scroll-mt-[128px] pt-2 border-t border-border/50"
        >
          <div className="px-1 pt-4">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Reviews &amp; Ratings</h3>
          </div>
          <CriticReviewsSection filmId={film.id} user={user} filmSlug={film.slug || slug} />
          <RateMoviePrompt
            filmTitle={title}
            userReaction={userReaction}
            likesCount={likesCount}
            dislikesCount={dislikesCount}
            onReaction={onReaction}
            onWriteReviewClick={() => onOpenReviewForm?.()}
          />
          <ReviewSection
            filmId={film.id}
            currentUser={user}
            filmTitle={film.title}
            filmSlug={film.slug || slug}
            openForm={showReviewForm}
            onCloseForm={onCloseReviewForm}
          />
        </section>

        {/* 4. AWARDS */}
        {cleanAwards.length > 0 && (
          <section
            id="film-sec-awards"
            data-film-section="awards"
            className="px-5 space-y-3 scroll-mt-[128px] pt-2 border-t border-border/50"
          >
            <div className="pt-4">
              <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">
                Awards &amp; Honors ({cleanAwards.length})
              </h3>
            </div>
            <div className="rounded-3xl liquid-glass divide-y divide-border/50 px-4">
              {cleanAwards.map((aw, i) => (
                <div key={i} className="flex items-start gap-3 py-3">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${aw.won !== false ? 'bg-amber-500/20 text-amber-400' : 'bg-surface-2 text-text-muted'}`}>
                    <Icon icon="solar:cup-star-bold" width="18" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-text-primary leading-snug">{aw.category || aw.title || 'Recognition'}</p>
                    <p className="text-xs text-text-muted mt-0.5">
                      {[aw.won !== false ? 'Winner' : 'Nominee', aw.organization, aw.year].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 5. MORE LIKE THIS & ACTIONS */}
        <section
          id="film-sec-more"
          data-film-section="more"
          className="px-5 space-y-6 scroll-mt-[128px] pt-2 border-t border-border/50"
        >
          {relatedFilms.length > 0 && (
            <div className="space-y-3 pt-4">
              <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">More Like This</h3>
              <div className="grid grid-cols-3 gap-2.5">
                {relatedFilms.slice(0, 9).map((rf) => (
                  <Link key={rf.id} to={`/films/${rf.slug || rf.id}`} className="space-y-1 active:scale-95 transition-transform">
                    <div className="aspect-[2/3] rounded-xl overflow-hidden bg-surface-2">
                      <ImageWithFallback src={rf.poster_url || rf.poster} alt={rf.title} fallbackType="film" name={rf.title} className="w-full h-full object-cover" width={200} />
                    </div>
                    <p className="text-[11px] font-bold text-text-primary line-clamp-1">{formatFilmTitle(rf.title)}</p>
                  </Link>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-3xl liquid-glass divide-y divide-border/60 overflow-hidden">
            <button type="button" onClick={onSuggestEdit} className="w-full px-4 py-3.5 flex items-center justify-between text-sm font-semibold text-text-primary active:bg-white/5 cursor-pointer">
              <span className="flex items-center gap-3"><Icon icon="solar:pen-2-linear" className="text-brand" width="18" />Suggest an edit</span>
              <Icon icon="solar:alt-arrow-right-linear" className="text-text-muted" width="16" />
            </button>
            <button type="button" onClick={onReport} className="w-full px-4 py-3.5 flex items-center justify-between text-sm font-semibold text-text-primary active:bg-white/5 cursor-pointer">
              <span className="flex items-center gap-3"><Icon icon="solar:danger-circle-linear" className="text-text-muted" width="18" />Report an issue</span>
              <Icon icon="solar:alt-arrow-right-linear" className="text-text-muted" width="16" />
            </button>
          </div>
        </section>
      </div>

      {/* ─── FULL CAST & CREW LIQUID GLASS SHEET ─── */}
      {castSheetOpen && (
        <div className="fixed inset-0 z-[150] md:hidden animate-in fade-in duration-200">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setCastSheetOpen(false)}
          />
          <div className="absolute bottom-0 left-0 right-0 max-h-[85dvh] liquid-glass-sheet border-b-0 rounded-t-[30px] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
            <div className="px-5 pt-3 pb-3 border-b border-border/60 shrink-0">
              <div className="w-10 h-1 bg-text-muted/40 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading font-black text-lg text-text-primary">Cast &amp; Crew</h2>
                  <p className="text-[11px] text-text-muted line-clamp-1">{title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCastSheetOpen(false)}
                  aria-label="Close cast and crew"
                  className="w-9 h-9 rounded-full liquid-glass-tile flex items-center justify-center text-text-primary cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              <div className="inline-flex p-1 rounded-full liquid-glass-pill mt-3">
                <button
                  type="button"
                  onClick={() => setCastFilter('cast')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    castFilter === 'cast' ? 'liquid-glass-active text-text-primary' : 'text-text-muted'
                  }`}
                >
                  Cast ({cast.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCastFilter('crew')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    castFilter === 'crew' ? 'liquid-glass-active text-text-primary' : 'text-text-muted'
                  }`}
                >
                  Crew ({crew.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-border/50">
              {(castFilter === 'cast' ? cast : crew).map((m, i) => (
                <Link
                  key={`${m.id || i}-${castFilter}`}
                  to={`/people/${m.slug || m.id}`}
                  onClick={() => setCastSheetOpen(false)}
                  className="flex items-center gap-3.5 py-2.5 active:bg-white/5 rounded-xl px-1"
                >
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-surface-2 shrink-0 border border-border/50">
                    <ImageWithFallback src={m.photo_url} alt={m.name} fallbackType="avatar" name={m.name} className="w-full h-full object-cover object-top" width={96} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-text-primary truncate">{formatPersonName(m.name)}</p>
                    <p className="text-xs text-text-muted truncate">{m.role}</p>
                  </div>
                  <Icon icon="solar:alt-arrow-right-linear" className="text-text-muted shrink-0" width="16" />
                </Link>
              ))}
              {(castFilter === 'cast' ? cast : crew).length === 0 && (
                <p className="text-center text-xs text-text-muted py-12">
                  No {castFilter} credits listed yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
