import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  classifyCriticCoverage,
  formatScaleRating,
  getCriticCoverageLabel,
  getReviewTarget,
  inferRatingScale,
} from '../lib/critics';
import ImageWithFallback from '../components/ui/ImageWithFallback';

const THEME_STYLES = {
  heritage: {
    accent: '#FF5A1F',
    hexBg: '#0a0604',
    heroSkin: '/skins/heritage-hero.png',
    footerSkin: '/skins/heritage-footer.png',
    cardBg: 'bg-[#120a06]/90 backdrop-blur-xl border border-amber-500/25 shadow-2xl shadow-black/80',
    statBorder: 'border-amber-500/20 bg-amber-500/[0.04]',
    linkCardBg: 'bg-[#160d08]/90 border border-amber-500/20 hover:border-amber-500/50 hover:bg-[#1f110a]',
    accentText: 'text-amber-400',
    pillActive: 'bg-[#FF5A1F] text-black',
  },
  noir: {
    accent: '#FF5A1F',
    hexBg: '#08090b',
    heroSkin: '/skins/noir-hero.png',
    footerSkin: '/skins/noir-footer.png',
    cardBg: 'bg-[#101319]/90 backdrop-blur-xl border border-brand/25 shadow-2xl shadow-black/80',
    statBorder: 'border-brand/20 bg-brand/[0.04]',
    linkCardBg: 'bg-[#121620]/90 border border-brand/20 hover:border-brand/45 hover:bg-[#181e2b]',
    accentText: 'text-brand',
    pillActive: 'bg-[#FF5A1F] text-white',
  },
  cyan: {
    accent: '#00E5FF',
    hexBg: '#040a12',
    heroSkin: '/skins/cyan-hero.png',
    footerSkin: '/skins/cyan-footer.png',
    cardBg: 'bg-[#08121f]/90 backdrop-blur-xl border border-cyan-400/25 shadow-2xl shadow-black/80',
    statBorder: 'border-cyan-400/20 bg-cyan-400/[0.04]',
    linkCardBg: 'bg-[#0a1526]/90 border border-cyan-400/20 hover:border-cyan-400/50 hover:bg-[#0f1f38]',
    accentText: 'text-cyan-400',
    pillActive: 'bg-cyan-400 text-black',
  },
  velvet: {
    accent: '#E11D48',
    hexBg: '#0d0508',
    heroSkin: '/skins/velvet-hero.png',
    footerSkin: '/skins/velvet-footer.png',
    cardBg: 'bg-[#18080f]/90 backdrop-blur-xl border border-rose-500/25 shadow-2xl shadow-black/80',
    statBorder: 'border-rose-500/20 bg-rose-500/[0.04]',
    linkCardBg: 'bg-[#1d0a13]/90 border border-rose-500/20 hover:border-rose-500/50 hover:bg-[#280f1b]',
    accentText: 'text-rose-400',
    pillActive: 'bg-rose-500 text-white',
  },
  amethyst: {
    accent: '#A855F7',
    hexBg: '#0c0512',
    heroSkin: '/skins/amethyst-hero.png',
    footerSkin: '/skins/amethyst-footer.png',
    cardBg: 'bg-[#150821]/90 backdrop-blur-xl border border-purple-500/25 shadow-2xl shadow-black/80',
    statBorder: 'border-purple-500/20 bg-purple-500/[0.04]',
    linkCardBg: 'bg-[#190b29]/90 border border-purple-500/20 hover:border-purple-500/50 hover:bg-[#24103a]',
    accentText: 'text-purple-400',
    pillActive: 'bg-purple-500 text-white',
  },
  emerald: {
    accent: '#10B981',
    hexBg: '#040f09',
    heroSkin: '/skins/emerald-hero.png',
    footerSkin: '/skins/emerald-footer.png',
    cardBg: 'bg-[#081810]/90 backdrop-blur-xl border border-emerald-500/25 shadow-2xl shadow-black/80',
    statBorder: 'border-emerald-500/20 bg-emerald-500/[0.04]',
    linkCardBg: 'bg-[#0b2016]/90 border border-emerald-500/20 hover:border-emerald-500/50 hover:bg-[#102d1f]',
    accentText: 'text-emerald-400',
    pillActive: 'bg-emerald-500 text-black',
  },
  sapphire: {
    accent: '#3B82F6',
    hexBg: '#030714',
    heroSkin: '/skins/sapphire-hero.png',
    footerSkin: '/skins/sapphire-footer.png',
    cardBg: 'bg-[#070f24]/90 backdrop-blur-xl border border-blue-500/25 shadow-2xl shadow-black/80',
    statBorder: 'border-blue-500/20 bg-blue-500/[0.04]',
    linkCardBg: 'bg-[#091533]/90 border border-blue-500/20 hover:border-blue-500/50 hover:bg-[#0e204c]',
    accentText: 'text-blue-400',
    pillActive: 'bg-blue-500 text-white',
  },
  obsidian: {
    accent: '#94A3B8',
    hexBg: '#090a0d',
    heroSkin: '/skins/obsidian-hero.png',
    footerSkin: '/skins/obsidian-footer.png',
    cardBg: 'bg-[#111318]/90 backdrop-blur-xl border border-white/15 shadow-2xl shadow-black/80',
    statBorder: 'border-white/15 bg-white/[0.03]',
    linkCardBg: 'bg-[#161920]/90 border border-white/15 hover:border-white/40 hover:bg-[#1d212a]',
    accentText: 'text-slate-300',
    pillActive: 'bg-white text-black',
  },
};

/**
 * Standalone Editorial Creator Link for Film Critics & Publications (/critic/:handle).
 * Matches MuviDB's luxury skin system with zero site navbar/footer chrome while featuring
 * editorial pull-quote dispatches, tier badge, beats, and a Press & Coverage Shop.
 */
export default function CriticPortfolio() {
  const { handle: rawHandle } = useParams();
  const { user } = useAuth();
  const slug = useMemo(
    () => decodeURIComponent(rawHandle || '').replace(/^@+/, '').trim(),
    [rawHandle]
  );

  const [critic, setCritic] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('reviews');

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const { data: criticRow, error } = await supabase
          .from('critics')
          .select('*')
          .ilike('slug', slug)
          .maybeSingle();
        if (error || !criticRow) {
          if (active) setCritic(null);
          return;
        }
        const { data: revRows } = await supabase
          .from('critic_reviews')
          .select('*, film:films(id, title, year, slug, poster_url), play:plays(id, title, year, slug, poster_url, banner_url)')
          .eq('critic_id', criticRow.id)
          .order('created_at', { ascending: false });

        if (active) {
          setCritic(criticRow);
          setReviews(revRows || []);
          document.title = `${criticRow.name} — Critic Desk | MuviDB`;
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  const ratingScale = useMemo(() => inferRatingScale(reviews), [reviews]);

  const avgScore = useMemo(() => {
    const rated = reviews.filter((r) => typeof r.rating === 'number' && !Number.isNaN(r.rating));
    if (!rated.length) return '—';
    const sum = rated.reduce((s, r) => s + Number(r.rating), 0);
    return (sum / rated.length).toFixed(1);
  }, [reviews]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0604] flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4 animate-pulse">
          <div className="h-44 rounded-3xl bg-white/[0.05] border border-white/10" />
          <div className="grid grid-cols-3 gap-2.5">
            <div className="h-20 rounded-2xl bg-white/[0.05]" />
            <div className="h-20 rounded-2xl bg-white/[0.05]" />
            <div className="h-20 rounded-2xl bg-white/[0.05]" />
          </div>
          <div className="h-28 rounded-2xl bg-white/[0.05]" />
        </div>
      </div>
    );
  }

  const isOwner = Boolean(user?.id && critic?.claimed_by && user.id === critic.claimed_by);
  const isPublicCreatorLink = Boolean(critic?.claimed_by && critic?.creator_link_published);

  if (!critic || (!isPublicCreatorLink && !isOwner)) {
    return (
      <div className="min-h-screen bg-[#0a0604] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/15 flex items-center justify-center text-amber-400 mb-4">
          <Icon icon="solar:pen-new-square-bold" width="32" />
        </div>
        <h1 className="text-xl font-black tracking-tight">
          {!critic ? 'Critic Creator Link Not Found' : 'Critic Creator Link Not Published Yet'}
        </h1>
        <p className="mt-2 text-sm text-zinc-400 max-w-sm">
          {!critic
            ? `No MuviDB critic desk is registered at @${slug}.`
            : !critic.claimed_by
              ? 'This standalone Creator Link only goes live once the critic or publication claims ownership and publishes their desk.'
              : 'If this is your Critic Studio, open the Creator Link builder tab to choose your theme, handle, and publish your page.'}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {critic ? (
            <>
              <Link
                to={`/critics/${critic.slug}`}
                className="rounded-full bg-[#FF5A1F] text-black px-5 py-2.5 text-xs font-black"
              >
                View Public Reviews Archive
              </Link>
              {!critic.claimed_by ? (
                <Link
                  to={`/claim/critic?critic=${encodeURIComponent(critic.slug || critic.id)}`}
                  className="rounded-full border border-white/20 bg-white/5 text-white px-5 py-2.5 text-xs font-bold hover:bg-white/10 transition"
                >
                  Claim this Critic Page
                </Link>
              ) : (
                <Link
                  to="/critic-dashboard"
                  className="rounded-full border border-white/20 bg-white/5 text-white px-5 py-2.5 text-xs font-bold hover:bg-white/10 transition"
                >
                  Open Critic Studio
                </Link>
              )}
            </>
          ) : (
            <Link to="/critics" className="rounded-full bg-[#FF5A1F] text-black px-5 py-2.5 text-xs font-black">
              Browse Critics
            </Link>
          )}
        </div>
      </div>
    );
  }

  const theme = THEME_STYLES[critic.desk_theme] || THEME_STYLES.heritage;
  const beats = Array.isArray(critic.beats) ? critic.beats : [];
  const services = Array.isArray(critic.services) ? critic.services : [];
  const hasShop = services.length > 0;
  const effectiveTab = activeTab === 'shop' && !hasShop ? 'reviews' : activeTab;
  const coverage = classifyCriticCoverage({
    beats,
    reviews,
    title: critic.title,
    bio: critic.bio,
  });
  const coverageLabel = getCriticCoverageLabel(coverage.coverageType);
  const customLinks = Array.isArray(critic.custom_links) ? critic.custom_links : [];
  const socials = [
    critic.instagram_url && { label: 'Instagram', icon: 'mdi:instagram', url: critic.instagram_url },
    critic.twitter_url && { label: 'X / Twitter', icon: 'ri:twitter-x-fill', url: critic.twitter_url },
    critic.youtube_url && { label: 'YouTube', icon: 'simple-icons:youtube', url: critic.youtube_url },
    critic.tiktok_url && { label: 'TikTok', icon: 'ic:baseline-tiktok', url: critic.tiktok_url },
    critic.profile_url && ![critic.instagram_url, critic.twitter_url, critic.youtube_url, critic.tiktok_url].includes(critic.profile_url)
      ? { label: 'Publication', icon: 'solar:global-linear', url: critic.profile_url }
      : null,
  ].filter(Boolean);

  const sharePage = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${critic.name} — MuviDB Critic`, url });
        return;
      } catch {}
    }
    await navigator.clipboard.writeText(url).catch(() => {});
    toast.success('Critic Creator Link copied!');
  };

  return (
    <div
      className="min-h-screen text-white relative overflow-x-hidden lg:py-10 lg:px-4"
      style={{ backgroundColor: theme.hexBg }}
    >
      {/* Top & Bottom Signature Creator Link Skins */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-x-0 top-0 h-80 opacity-40 bg-cover bg-top"
          style={{ backgroundImage: `url(${theme.heroSkin})` }}
        />
        <div
          className="absolute inset-x-0 bottom-0 h-64 opacity-25 bg-cover bg-bottom"
          style={{ backgroundImage: `url(${theme.footerSkin})` }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to bottom, ${theme.hexBg}40 0%, ${theme.hexBg}eb 32%, ${theme.hexBg} 100%)`,
          }}
        />
      </div>

      <main className="relative z-10 max-w-md sm:max-w-xl lg:max-w-[560px] mx-auto px-4 py-5 pb-16 lg:p-7 lg:rounded-[32px] lg:border lg:border-white/10 lg:bg-black/45 lg:backdrop-blur-2xl lg:shadow-[0_24px_80px_rgba(0,0,0,0.8)] space-y-5">
        {/* Standalone Top Chrome (NO site navbar) */}
        <header className="flex items-center justify-between py-1">
          <Link to="/" className="flex items-center gap-2">
            <img src="/images/MuviDB Brand/White Wordmark.svg" alt="MuviDB" className="h-7 object-contain" />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to={`/critics/${critic.slug}`}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-1.5 text-[11px] font-bold text-zinc-200 transition"
            >
              <span>Archive</span>
              <Icon icon="solar:arrow-right-up-linear" width="13" />
            </Link>
            <button
              type="button"
              onClick={sharePage}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white cursor-pointer"
              title="Share Creator Link"
            >
              <Icon icon="solar:share-linear" width="15" />
            </button>
          </div>
        </header>

        {/* Luxury Editorial Hero Card */}
        <section className={`rounded-3xl p-5 sm:p-6 ${theme.cardBg}`}>
          <div className="flex items-start gap-4">
            <div className="relative shrink-0">
              <ImageWithFallback
                src={critic.avatar_url || '/images/person-placeholder.png'}
                alt={critic.name}
                className="w-20 h-20 rounded-2xl object-cover border border-white/20 bg-zinc-900 shadow-lg"
              />
              {critic.is_verified && (
                <span
                  title="Verified MuviDB Critic"
                  style={{ backgroundColor: theme.accent }}
                  className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full text-black flex items-center justify-center border-2 border-[#0a0604] shadow-md"
                >
                  <Icon icon="solar:verified-check-bold" width="13" />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
                    critic.tier === 'flagship'
                      ? 'bg-amber-400/15 text-amber-300 border-amber-400/35'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  }`}
                >
                  <Icon icon={critic.tier === 'flagship' ? 'solar:crown-bold' : 'solar:bolt-bold'} width="11" />
                  {critic.tier === 'flagship' ? 'Flagship Critic' : 'Emerging Critic'}
                </span>
                {critic.publication && (
                  <span className="text-[11px] font-serif italic text-zinc-300 truncate">{critic.publication}</span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate">{critic.name}</h1>
              <p className="text-xs text-zinc-400 mt-0.5">{critic.title || `${coverageLabel} Critic`}</p>
            </div>
          </div>

          {(critic.tagline || critic.bio) && (
            <p
              className="mt-4 text-xs sm:text-sm leading-relaxed text-zinc-200 font-serif border-l-2 pl-3.5"
              style={{ borderColor: theme.accent }}
            >
              {critic.tagline || critic.bio}
            </p>
          )}

          {beats.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {beats.map((b) => (
                <span key={b} className="rounded-full bg-white/[0.06] border border-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                  {b}
                </span>
              ))}
            </div>
          )}

          {socials.length > 0 && (
            <nav className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center gap-2">
              {socials.slice(0, 6).map((s) => (
                <a
                  key={s.label}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={s.label}
                  className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.15] border border-white/15 flex items-center justify-center text-zinc-100 transition hover:scale-105"
                >
                  <Icon icon={s.icon} width="17" />
                </a>
              ))}
            </nav>
          )}
        </section>

        {/* Editorial Impact Numbers */}
        <section className={`grid ${hasShop ? 'grid-cols-3' : 'grid-cols-2'} gap-2.5`}>
          <div className={`rounded-2xl border p-3.5 text-center ${theme.statBorder}`}>
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">Reviews</span>
            <span className="mt-1 block text-xl font-black font-mono text-white">{reviews.length}</span>
          </div>
          <div className={`rounded-2xl border p-3.5 text-center ${theme.statBorder}`}>
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">Avg Score</span>
            <span className={`mt-1 block text-xl font-black font-mono ${theme.accentText}`}>
              {avgScore}{avgScore !== '—' ? `/${ratingScale}` : ''}
            </span>
          </div>
          {hasShop && (
            <div className={`rounded-2xl border p-3.5 text-center ${theme.statBorder}`}>
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">Press Shop</span>
              <span className="mt-1 block text-xl font-black font-mono text-emerald-300">{services.length}</span>
            </div>
          )}
        </section>

        {/* Editorial Navigation Tabs */}
        <nav className="rounded-full bg-black/50 border border-white/10 p-1 flex items-center gap-1">
          {[
            ['reviews', `Reviews (${reviews.length})`],
            ...(hasShop ? [['shop', `Press Shop (${services.length})`]] : []),
            ['links', 'Links & Desk'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex-1 py-2 rounded-full text-xs font-bold transition cursor-pointer ${
                effectiveTab === id ? theme.pillActive : 'text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Tab 1: Editorial Reviews & Pull Quotes */}
        {effectiveTab === 'reviews' && (
          <section className="space-y-3">
            {reviews.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center text-xs text-zinc-400">
                No published reviews yet.
              </div>
            ) : (
              reviews.map((rev) => {
                const targetInfo = getReviewTarget(rev);
                const target = targetInfo.target;
                const targetHref = targetInfo.href || rev.review_url;
                const posterSrc = target?.poster_url || target?.banner_url;
                const formattedScore = formatScaleRating(rev.rating, ratingScale);
                return (
                  <article key={rev.id} className={`rounded-2xl p-4 space-y-3 transition ${theme.linkCardBg}`}>
                    <div className="flex items-start gap-3">
                      {posterSrc && (
                        <Link to={targetHref || '#'} className="w-12 h-16 rounded-lg overflow-hidden border border-white/15 shrink-0 bg-zinc-900">
                          <img src={posterSrc} alt={target?.title} className="w-full h-full object-cover" />
                        </Link>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <Link to={targetHref || '#'} className="font-bold text-sm text-white hover:underline truncate">
                            {target?.title || 'Reviewed Title'} {target?.year ? `(${target.year})` : ''}
                          </Link>
                          {formattedScore && (
                            <span
                              className="rounded-lg px-2 py-0.5 font-mono text-xs font-black shrink-0 border"
                              style={{
                                borderColor: `${theme.accent}55`,
                                backgroundColor: `${theme.accent}18`,
                                color: theme.accent,
                              }}
                            >
                              {formattedScore}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-zinc-300 font-serif italic">
                          &ldquo;{rev.quote}&rdquo;
                        </p>
                      </div>
                    </div>
                    {rev.review_url && (
                      <div className="flex justify-end">
                        <a
                          href={rev.review_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 text-[11px] font-bold hover:underline ${theme.accentText}`}
                        >
                          <span>Read / Watch Full Review</span>
                          <Icon icon="solar:arrow-right-up-linear" width="13" />
                        </a>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* Tab 2: Press & Coverage Shop (Industry Movers Booking) */}
        {effectiveTab === 'shop' && hasShop && (
          <section className="space-y-3">
            {services.map((svc, i) => (
              <div key={svc.id || i} className={`rounded-2xl p-4 space-y-2 ${theme.linkCardBg}`}>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-sm font-bold text-white">{svc.title}</h3>
                  {svc.price_text && (
                    <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 shrink-0">
                      {svc.price_text}
                    </span>
                  )}
                </div>
                {svc.description && <p className="text-xs text-zinc-300 leading-relaxed">{svc.description}</p>}
                {svc.turnaround && <p className="text-[11px] font-mono text-zinc-400">Turnaround: {svc.turnaround}</p>}
              </div>
            ))}

            {(critic.booking_email || critic.booking_whatsapp) && (
              <div className={`rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 ${theme.cardBg}`}>
                <div>
                  <p className="text-xs font-bold text-white">
                    {coverage.isStageFocused
                      ? `Invite ${critic.name} to a stage opening or press preview`
                      : coverage.hasBothMedia
                        ? `Invite ${critic.name} to a screening, premiere, or stage preview`
                        : `Invite ${critic.name} to a screening or press junket`}
                  </p>
                  <p className="text-[11px] text-zinc-300">Direct industry desk booking</p>
                </div>
                <div className="flex items-center gap-2">
                  {critic.booking_email && (
                    <a
                      href={`mailto:${critic.booking_email}?subject=${encodeURIComponent(`Press / Screening Inquiry for ${critic.name} (via MuviDB)`)}`}
                      style={{ backgroundColor: theme.accent }}
                      className="rounded-full text-black px-4 py-2 text-xs font-black hover:brightness-110 transition"
                    >
                      Email Press Desk
                    </a>
                  )}
                  {critic.booking_whatsapp && (
                    <a
                      href={`https://wa.me/${String(critic.booking_whatsapp).replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full border border-emerald-400/40 bg-emerald-500/20 text-emerald-300 px-4 py-2 text-xs font-bold"
                    >
                      WhatsApp
                    </a>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Tab 3: Links & Desk */}
        {effectiveTab === 'links' && (
          <section className="space-y-2.5">
            {customLinks.map((l, idx) => (
              <a
                key={l.id || idx}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`w-full rounded-2xl p-3.5 flex items-center justify-between transition ${theme.linkCardBg}`}
              >
                <span className="text-xs sm:text-sm font-semibold text-white truncate">{l.title}</span>
                <Icon icon="solar:arrow-right-up-linear" width="16" className="text-zinc-400 shrink-0" />
              </a>
            ))}
            {socials.map((s) => (
              <a
                key={s.label}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`w-full rounded-2xl p-3.5 flex items-center justify-between transition ${theme.linkCardBg}`}
              >
                <span className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-white">
                  <Icon icon={s.icon} width="16" className={theme.accentText} />
                  <span>{s.label}</span>
                </span>
                <Icon icon="solar:arrow-right-up-linear" width="16" className="text-zinc-400 shrink-0" />
              </a>
            ))}
          </section>
        )}

        <footer className="pt-6 text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] text-zinc-300">
            <span>MuviDB Critic Link</span>
            <span>·</span>
            <Link to="/claim/critic" className={`font-bold hover:underline ${theme.accentText}`}>
              Claim Yours
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
