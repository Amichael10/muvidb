import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import ImageWithFallback from '../ui/ImageWithFallback';
import { formatPersonName, formatFilmTitle, toSentenceCase, toTitleCase, formatDateOfBirth } from '../../utils/format';
import { formatRole } from '../../lib/creditRoles';
import { getPlayDateLabel } from '../../lib/plays';

export default function MobilePersonView({
  person,
  heroRoles = [],
  allCredits = [],
  stageCredits = [],
  knownFor = [],
  videos = [],
  photos = [],
  commercials = [],
  canonicalAwardEntries = [],
  awardSummary = '',
  totalFilms = 0,
  followerCount = 0,
  displayBoxOffice = 0,
  fmtMoneyMobile,
  getCreditBoxOffice,
  isFollowing = false,
  followLoading = false,
  onFollow,
  hasBooking = false,
  onBooking,
  onSuggestEdit,
  onAddMedia,
  onOpenLightbox,
  onOpenVideo,
  castingProfile = null,
}) {
  const navigate = useNavigate();
  const [tab, setTab] = useState('filmography');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [viewMode, setViewMode] = useState('grid');
  const [showMini, setShowMini] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowMini(window.scrollY > 340);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!person) return null;

  const displayName = formatPersonName(person.name);

  const tabs = [
    { id: 'filmography', label: 'Credits', count: allCredits.length },
    ...(videos.length > 0 || photos.length > 0 ? [{ id: 'media', label: 'Media', count: videos.length + photos.length }] : []),
    { id: 'about', label: 'About' },
    ...(canonicalAwardEntries.length > 0 ? [{ id: 'awards', label: 'Awards', count: canonicalAwardEntries.length }] : []),
    ...(stageCredits.length > 0 || commercials.length > 0 ? [{ id: 'stage', label: stageCredits.length > 0 ? 'Stage' : 'Brands' }] : []),
  ];

  const uniqueRoles = Array.from(new Set(allCredits.map((c) => c.role).filter(Boolean))).slice(0, 5);

  const filteredCredits = allCredits.filter((c) => {
    if (roleFilter !== 'all' && c.role !== roleFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (c.films?.title || '').toLowerCase().includes(q) ||
      (c.character_name || '').toLowerCase().includes(q)
    );
  });

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({ title: displayName, text: `Check out ${displayName} on MuviDB`, url: window.location.href }).catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast.success('Profile link copied!');
    }
  };

  return (
    <div className="md:hidden w-full bg-bg text-text-primary pb-28">
      {/* ─── FULL-BLEED APPLE MUSIC ARTIST HERO ─── */}
      <div className="relative h-[52vh] min-h-[390px] max-h-[480px] w-full overflow-hidden bg-black">
        <ImageWithFallback
          src={person.photo_url || person.photo}
          alt={displayName}
          fallbackType="avatar"
          name={displayName}
          className="w-full h-full object-cover object-top"
          width={800}
          loading="eager"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.06) 35%, rgba(0,0,0,0.6) 72%, var(--color-bg, #080A0D) 100%)',
          }}
        />

        {/* Floating Top Controls */}
        <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/people'))}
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

        {/* Bottom-Anchored Name Lockup */}
        <div className="absolute bottom-0 left-0 right-0 px-5 pb-3 z-10 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            {person.is_verified && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand/25 text-white text-[9px] font-black uppercase tracking-wider backdrop-blur-md">
                <Icon icon="solar:verified-check-bold" className="text-brand text-xs" />
                Verified
              </span>
            )}
            {person.availability_status && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase tracking-wider backdrop-blur-md">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {person.availability_status === 'on_set' ? 'On Set' : 'Available'}
              </span>
            )}
          </div>
          <h1 className="font-heading font-black text-3xl leading-[1.04] tracking-tight text-white drop-shadow">
            {displayName}
          </h1>
          <p className="text-xs font-semibold text-white/75">
            {heroRoles.slice(0, 3).map((r) => formatRole(r)).join(' · ')}
          </p>
        </div>
      </div>

      {/* ─── ACTIONS + HAIRLINE STATS ─── */}
      <div className="px-5 pt-3 space-y-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onFollow}
            disabled={followLoading}
            className={`flex-1 h-11 rounded-full text-sm font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer ${
              isFollowing
                ? 'bg-surface-2 text-brand border border-brand/40'
                : 'bg-brand text-white shadow-lg shadow-brand/25'
            }`}
          >
            <Icon icon={isFollowing ? 'solar:user-check-rounded-bold' : 'solar:user-plus-bold'} width="16" />
            <span>{isFollowing ? 'Following' : 'Follow'}</span>
          </button>

          {hasBooking && (
            <button
              type="button"
              onClick={onBooking}
              className="h-11 px-5 rounded-full liquid-glass text-text-primary text-xs font-bold flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
            >
              <Icon icon="solar:letter-bold" width="15" className="text-amber-400" />
              <span>Book</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-label="More options"
            className="w-11 h-11 rounded-full liquid-glass text-text-primary flex items-center justify-center active:scale-95 transition cursor-pointer"
          >
            <Icon icon="solar:menu-dots-bold" width="18" />
          </button>
        </div>

        {moreOpen && (
          <div className="rounded-2xl liquid-glass-sheet divide-y divide-border/50 overflow-hidden">
            <button type="button" onClick={() => { setMoreOpen(false); onSuggestEdit?.(); }} className="w-full px-4 py-3 text-xs font-bold text-left flex items-center gap-2.5 active:bg-surface-2">
              <Icon icon="solar:pen-2-linear" className="text-brand" width="16" />Suggest an edit
            </button>
            <button type="button" onClick={() => { setMoreOpen(false); onAddMedia?.(); }} className="w-full px-4 py-3 text-xs font-bold text-left flex items-center gap-2.5 active:bg-surface-2">
              <Icon icon="solar:video-frame-linear" className="text-brand" width="16" />Submit reel or photo
            </button>
          </div>
        )}

        <div className="flex items-center justify-around py-3 border-y border-border/70 text-center">
          <div className="flex-1">
            <p className="text-lg font-black font-heading text-brand tabular-nums">
              {displayBoxOffice > 0 ? fmtMoneyMobile(displayBoxOffice) : totalFilms}
            </p>
            <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">
              {displayBoxOffice > 0 ? 'Gross' : 'Credits'}
            </p>
          </div>
          <div className="w-px h-7 bg-border/70" />
          <div className="flex-1">
            <p className="text-lg font-black font-heading text-text-primary tabular-nums">{totalFilms}</p>
            <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Films</p>
          </div>
          <div className="w-px h-7 bg-border/70" />
          <div className="flex-1">
            <p className="text-lg font-black font-heading text-text-primary tabular-nums">{followerCount.toLocaleString()}</p>
            <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Followers</p>
          </div>
        </div>
      </div>

      {/* ─── STICKY MINI HEADER ON SCROLL ─── */}
      {showMini && (
        <div className="fixed top-[72px] left-0 right-0 z-40 h-12 liquid-glass-bar px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full overflow-hidden bg-surface-2 shrink-0">
              <ImageWithFallback src={person.photo_url || person.photo} alt="" fallbackType="avatar" name={displayName} className="w-full h-full object-cover object-top" width={56} />
            </div>
            <span className="font-heading font-black text-sm text-text-primary truncate">{displayName}</span>
          </div>
          <button
            type="button"
            onClick={onFollow}
            disabled={followLoading}
            className={`px-3.5 py-1 rounded-full text-[11px] font-black ${
              isFollowing ? 'bg-surface-2 text-brand' : 'bg-brand text-white'
            }`}
          >
            {isFollowing ? 'Following' : 'Follow'}
          </button>
        </div>
      )}

      {/* ─── UNDERLINE TABS ─── */}
      <div
        id="mobile-person-tabs"
        className="sticky top-[72px] z-30 liquid-glass-bar mt-2 px-4 flex items-center gap-5 overflow-x-auto scrollbar-none scroll-mt-[72px]"
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                document.getElementById('mobile-person-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className={`relative shrink-0 py-3 text-sm font-bold whitespace-nowrap cursor-pointer ${
                active ? 'text-text-primary' : 'text-text-muted'
              }`}
            >
              <span>{t.label}</span>
              {typeof t.count === 'number' && t.count > 0 && (
                <span className="ml-1 text-[10px] text-text-muted font-bold">{t.count}</span>
              )}
              {active && <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-brand" />}
            </button>
          );
        })}
      </div>

      {/* ─── TAB CONTENT ─── */}
      <div className="pt-4">
        {tab === 'filmography' && (
          <div className="px-4 space-y-3.5">
            {/* Compact search + view toggle */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Icon icon="solar:magnifer-linear" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" width="15" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search credits..."
                  className="w-full h-10 pl-9 pr-3 rounded-full bg-surface-2 text-xs text-text-primary placeholder:text-text-muted outline-none focus:ring-2 focus:ring-brand/40"
                />
              </div>
              <button
                type="button"
                onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
                aria-label="Toggle layout"
                className="w-10 h-10 rounded-full bg-surface-2 flex items-center justify-center text-text-primary shrink-0"
              >
                <Icon icon={viewMode === 'grid' ? 'solar:list-bold' : 'solar:widget-5-bold'} width="16" />
              </button>
            </div>

            {uniqueRoles.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                <button
                  type="button"
                  onClick={() => setRoleFilter('all')}
                  className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold ${
                    roleFilter === 'all' ? 'bg-text-primary text-bg' : 'bg-surface-2 text-text-secondary'
                  }`}
                >
                  All
                </button>
                {uniqueRoles.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold ${
                      roleFilter === r ? 'bg-text-primary text-bg' : 'bg-surface-2 text-text-secondary'
                    }`}
                  >
                    {formatRole(r)}
                  </button>
                ))}
              </div>
            )}

            {viewMode === 'grid' ? (
              <div className="grid grid-cols-3 gap-2.5">
                {filteredCredits.slice(0, 48).map((c) => {
                  const f = c.films || {};
                  const bo = getCreditBoxOffice?.(c) || 0;
                  return (
                    <Link key={c.id} to={`/films/${f.slug || f.id}`} className="space-y-1 active:scale-95 transition-transform">
                      <div className="relative aspect-[2/3] rounded-xl overflow-hidden bg-surface-2">
                        <ImageWithFallback src={f.poster_url} alt={f.title} fallbackType="film" name={f.title} className="w-full h-full object-cover" width={200} />
                        {bo > 0 && (
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/75 text-amber-400 text-[8px] font-black">
                            {fmtMoneyMobile(bo)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-bold text-text-primary line-clamp-1">{formatFilmTitle(f.title)}</p>
                      <p className="text-[9px] text-text-muted -mt-0.5">{f.year || '—'}</p>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {filteredCredits.slice(0, 60).map((c) => {
                  const f = c.films || {};
                  return (
                    <Link key={c.id} to={`/films/${f.slug || f.id}`} className="flex items-center gap-3 py-2.5 active:bg-surface-2/60">
                      <div className="w-10 h-14 rounded-lg overflow-hidden bg-surface-2 shrink-0">
                        <ImageWithFallback src={f.poster_url} alt="" fallbackType="film" name={f.title} className="w-full h-full object-cover" width={80} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-text-primary truncate">{formatFilmTitle(f.title)}</p>
                        <p className="text-[11px] text-text-muted truncate">
                          {[f.year, c.character_name ? `as ${toTitleCase(c.character_name)}` : formatRole(c.role)].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <Icon icon="solar:alt-arrow-right-linear" className="text-text-muted shrink-0" width="15" />
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'media' && (
          <div className="px-4 space-y-5">
            {videos.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Videos &amp; Reels</h3>
                <div className="space-y-2.5">
                  {videos.slice(0, 6).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onOpenVideo?.(v)}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-surface text-left active:scale-[0.98] transition-transform"
                    >
                      <div className="relative w-28 aspect-video rounded-xl overflow-hidden bg-black shrink-0 flex items-center justify-center">
                        <Icon icon="solar:play-circle-bold" className="text-white/90 text-3xl" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-text-primary line-clamp-2">{v.title || 'Showreel'}</p>
                        <p className="text-[10px] text-text-muted capitalize mt-0.5">{(v.category || 'video').replace('_', ' ')}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {photos.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Photos</h3>
                <div className="grid grid-cols-3 gap-1.5">
                  {photos.map((ph, idx) => (
                    <button
                      key={ph.id || idx}
                      type="button"
                      onClick={() => onOpenLightbox?.(idx)}
                      className="aspect-square rounded-xl overflow-hidden bg-surface-2 active:scale-95 transition-transform"
                    >
                      <img src={ph.url} alt="" className="w-full h-full object-cover object-top" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'about' && (
          <div className="px-5 space-y-6">
            {(person.biography || person.bio) && (
              <div className="space-y-2">
                <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Biography</h3>
                <p className="text-[15px] leading-relaxed text-text-secondary">{toSentenceCase(person.biography || person.bio)}</p>
              </div>
            )}

            <div className="rounded-3xl bg-surface divide-y divide-border/70 px-4">
              {[
                person.place_of_birth && { k: 'Birthplace', v: person.place_of_birth },
                person.nationality && { k: 'Nationality', v: toTitleCase(person.nationality) },
                person.date_of_birth && { k: 'Born', v: formatDateOfBirth(person.date_of_birth) },
                person.known_for_department && { k: 'Department', v: person.known_for_department },
                castingProfile?.height_feet_inches && { k: 'Height', v: castingProfile.height_feet_inches },
                castingProfile?.location && { k: 'Based In', v: castingProfile.location },
              ]
                .filter(Boolean)
                .map((row) => (
                  <div key={row.k} className="py-3 flex items-start justify-between gap-4 text-xs">
                    <span className="text-text-muted font-semibold shrink-0">{row.k}</span>
                    <span className="text-text-primary font-bold text-right">{row.v}</span>
                  </div>
                ))}
            </div>

            {knownFor.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Known For</h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {knownFor.slice(0, 6).map((c) => (
                    <Link key={c.films.id} to={`/films/${c.films.slug || c.films.id}`} className="space-y-1">
                      <div className="aspect-[2/3] rounded-xl overflow-hidden bg-surface-2">
                        <ImageWithFallback src={c.films.poster_url} alt={c.films.title} fallbackType="film" name={c.films.title} className="w-full h-full object-cover" width={200} />
                      </div>
                      <p className="text-[11px] font-bold text-text-primary line-clamp-1">{formatFilmTitle(c.films.title)}</p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'awards' && (
          <div className="px-5 space-y-4">
            {awardSummary && (
              <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-center gap-3">
                <Icon icon="solar:cup-star-bold" className="text-amber-400 text-2xl shrink-0" />
                <p className="font-heading font-black text-amber-400 text-sm">{awardSummary}</p>
              </div>
            )}
            <div className="divide-y divide-border/60">
              {canonicalAwardEntries.map((aw, i) => (
                <div key={i} className="py-3 flex items-start gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${aw.won !== false ? 'bg-amber-500/20 text-amber-400' : 'bg-surface-2 text-text-muted'}`}>
                    <Icon icon="solar:cup-star-bold" width="16" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-text-primary leading-snug">{aw.category || aw.title || 'Honor'}</p>
                    <p className="text-xs text-text-muted mt-0.5">
                      {[aw.won !== false ? 'Winner' : 'Nominee', aw.organization, aw.year].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'stage' && (
          <div className="px-4 space-y-3">
            {stageCredits.map((pl) => (
              <Link key={pl.id} to={`/plays/${pl.slug || pl.id}`} className="flex items-center gap-3 p-3 rounded-2xl bg-surface border border-purple-500/20">
                <div className="w-14 h-20 rounded-xl overflow-hidden bg-surface-2 shrink-0">
                  <ImageWithFallback src={pl.poster_url} alt={pl.title} fallbackType="film" name={pl.title} className="w-full h-full object-cover" width={120} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[9px] font-black uppercase tracking-wider text-purple-400">Live Stage</span>
                  <p className="text-sm font-bold text-text-primary line-clamp-1">{pl.title}</p>
                  <p className="text-[11px] text-text-muted truncate">{pl.venue || pl.city || getPlayDateLabel(pl, 'TBA')}</p>
                </div>
              </Link>
            ))}
            {commercials.map((cm) => (
              <div key={cm.id} className="p-3.5 rounded-2xl bg-surface border border-border">
                <p className="text-xs font-bold text-text-primary">{cm.brand || cm.title}</p>
                <p className="text-[11px] text-text-muted mt-0.5">{cm.title}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
