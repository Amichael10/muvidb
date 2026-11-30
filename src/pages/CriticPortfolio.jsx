import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import ImageWithFallback from '../components/ui/ImageWithFallback';

/**
 * Distinct Editorial Creator Link for Film Critics & Publications (/critic/:handle).
 * Designed like a publication / magazine press dossier rather than an actor Linktree.
 */
export default function CriticPortfolio() {
  const { handle: rawHandle } = useParams();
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
          .select('*, film:films(id,title,slug,year,poster_url), play:plays(id,title,slug,year,poster_url)')
          .eq('critic_id', criticRow.id)
          .order('created_at', { ascending: false })
          .limit(30);

        if (active) {
          setCritic(criticRow);
          setReviews(revRows || []);
          document.title = `${criticRow.name} | Critic Dispatch | MuviDB`;
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0c0b0e] text-white lg:py-10 lg:px-4">
        <div className="max-w-xl mx-auto px-4 py-6 lg:p-7 lg:rounded-3xl lg:border lg:border-white/10 lg:bg-[#131118] space-y-4 animate-pulse">
          <div className="h-7 w-32 bg-white/10 rounded-lg" />
          <div className="h-44 bg-white/[0.04] rounded-3xl border border-white/10" />
          <div className="grid grid-cols-3 gap-2.5">
            <div className="h-20 bg-white/[0.04] rounded-2xl" />
            <div className="h-20 bg-white/[0.04] rounded-2xl" />
            <div className="h-20 bg-white/[0.04] rounded-2xl" />
          </div>
          <div className="h-28 bg-white/[0.04] rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!critic) {
    return (
      <main className="min-h-screen bg-bg text-text-primary flex flex-col items-center justify-center p-6 text-center">
        <Icon icon="solar:pen-new-square-linear" width="38" className="text-brand mb-3" />
        <h1 className="text-xl font-black">Critic Page Not Found</h1>
        <p className="text-xs text-text-muted mt-1">We couldn’t find a critic link for @{slug}.</p>
        <Link to="/critics" className="mt-5 rounded-full bg-brand px-5 py-2.5 text-xs font-bold text-white">
          Browse MuviDB Critics
        </Link>
      </main>
    );
  }

  const rated = reviews.filter((r) => r.rating != null).map((r) => Number(r.rating));
  const avgScore = rated.length > 0 ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : '—';
  const services = Array.isArray(critic.services) ? critic.services : [];
  const beats = Array.isArray(critic.beats) ? critic.beats : [];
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
    toast.success('Critic link copied!');
  };

  return (
    <div className="min-h-screen bg-[#0b0a0f] text-white relative overflow-x-hidden lg:py-10 lg:px-4">
      {/* Subtle warm editorial amber/violet ambient backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[720px] h-[340px] rounded-full bg-amber-500/10 blur-[130px]" />
      </div>

      <main className="relative z-10 max-w-md sm:max-w-xl lg:max-w-[580px] mx-auto px-4 py-5 pb-20 lg:p-7 lg:rounded-[32px] lg:border lg:border-white/10 lg:bg-[#121017]/95 lg:backdrop-blur-2xl lg:shadow-[0_24px_80px_rgba(0,0,0,0.75)] space-y-5">
        {/* Masthead Top Bar */}
        <header className="flex items-center justify-between py-1">
          <Link to="/" className="flex items-center gap-2">
            <img src="/images/MuviDB Brand/White Wordmark.svg" alt="MuviDB" className="h-7 object-contain" />
          </Link>
          <Link
            to={`/critics/${critic.slug}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20 transition"
          >
            <span>Critics Archive</span>
            <Icon icon="solar:arrow-right-up-linear" width="14" />
          </Link>
        </header>

        {/* Editorial Masthead Hero Card */}
        <section className="rounded-3xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.08] via-white/[0.03] to-white/[0.02] p-5 sm:p-6 shadow-xl">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              <div className="relative shrink-0">
                <ImageWithFallback
                  src={critic.avatar_url || '/images/person-placeholder.png'}
                  alt={critic.name}
                  className="w-20 h-20 rounded-2xl object-cover border border-white/15 bg-zinc-900"
                />
                {critic.is_verified && (
                  <span
                    title="Verified Critic"
                    className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-amber-400 text-black flex items-center justify-center border-2 border-[#121017]"
                  >
                    <Icon icon="solar:verified-check-bold" width="13" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
                      critic.tier === 'flagship'
                        ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    <Icon icon={critic.tier === 'flagship' ? 'solar:crown-bold' : 'solar:star-shine-bold'} width="11" />
                    {critic.tier === 'flagship' ? 'Flagship Critic' : 'Emerging Critic'}
                  </span>
                  {critic.publication && (
                    <span className="text-[11px] font-serif italic text-zinc-300 truncate">{critic.publication}</span>
                  )}
                </div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate">{critic.name}</h1>
                <p className="text-xs text-zinc-400 mt-0.5">{critic.title || 'Film & Theatre Critic'}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={sharePage}
              className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-zinc-300 shrink-0 cursor-pointer"
              title="Share Critic Link"
            >
              <Icon icon="solar:share-linear" width="16" />
            </button>
          </div>

          {(critic.tagline || critic.bio) && (
            <p className="mt-4 text-xs sm:text-sm leading-relaxed text-zinc-200 font-serif border-l-2 border-amber-400/50 pl-3.5">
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
            <nav className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center gap-2.5">
              {socials.slice(0, 6).map((s) => (
                <a
                  key={s.label}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={s.label}
                  className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 flex items-center justify-center text-zinc-100 transition hover:scale-105"
                >
                  <Icon icon={s.icon} width="17" />
                </a>
              ))}
            </nav>
          )}
        </section>

        {/* Editorial Impact Numbers */}
        <section className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">Reviews</span>
            <span className="mt-1 block text-xl font-black font-mono text-white">{reviews.length}</span>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">Avg Score</span>
            <span className="mt-1 block text-xl font-black font-mono text-amber-300">{avgScore}{avgScore !== '—' ? '/10' : ''}</span>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">Services</span>
            <span className="mt-1 block text-xl font-black font-mono text-emerald-300">{services.length}</span>
          </div>
        </section>

        {/* Editorial Navigation Tabs */}
        <nav className="rounded-full bg-[#1a1821] border border-white/10 p-1 flex items-center gap-1">
          {[
            ['reviews', `Reviews (${reviews.length})`],
            ['shop', `Press Shop (${services.length})`],
            ['links', 'Links & Desk'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex-1 py-2 rounded-full text-xs font-bold transition cursor-pointer ${
                activeTab === id ? 'bg-amber-400 text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Tab 1: Editorial Reviews & Pull Quotes */}
        {activeTab === 'reviews' && (
          <section className="space-y-3">
            {reviews.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center text-xs text-zinc-400">
                No published reviews yet.
              </div>
            ) : (
              reviews.map((rev) => {
                const target = rev.film || rev.play;
                const targetHref = rev.film?.slug ? `/film/${rev.film.slug}` : rev.play?.slug ? `/plays/${rev.play.slug}` : rev.review_url;
                return (
                  <article key={rev.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      {target?.poster_url && (
                        <Link to={targetHref || '#'} className="w-12 h-16 rounded-lg overflow-hidden border border-white/10 shrink-0 bg-zinc-900">
                          <img src={target.poster_url} alt={target.title} className="w-full h-full object-cover" />
                        </Link>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <Link to={targetHref || '#'} className="font-bold text-sm text-white hover:text-amber-300 truncate">
                            {target?.title || 'Reviewed Title'} {target?.year ? `(${target.year})` : ''}
                          </Link>
                          {rev.rating != null && (
                            <span className="rounded-lg bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 font-mono text-xs font-black text-amber-300 shrink-0">
                              {Number(rev.rating).toFixed(1)}/10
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
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline"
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
        {activeTab === 'shop' && (
          <section className="space-y-3">
            {services.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center text-xs text-zinc-400">
                No press services listed yet.
              </div>
            ) : (
              services.map((svc, i) => (
                <div key={svc.id || i} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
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
              ))
            )}

            {(critic.booking_email || critic.booking_whatsapp) && (
              <div className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-white">Invite {critic.name} to a screening or press junket</p>
                  <p className="text-[11px] text-zinc-300">Direct industry desk booking</p>
                </div>
                <div className="flex items-center gap-2">
                  {critic.booking_email && (
                    <a
                      href={`mailto:${critic.booking_email}?subject=${encodeURIComponent(`Press / Screening Inquiry for ${critic.name} (via MuviDB)`)}`}
                      className="rounded-full bg-amber-400 text-black px-4 py-2 text-xs font-black hover:brightness-110 transition"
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
        {activeTab === 'links' && (
          <section className="space-y-2.5">
            {customLinks.map((l, idx) => (
              <a
                key={l.id || idx}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full rounded-2xl border border-white/10 bg-white/[0.04] hover:border-amber-400/40 p-3.5 flex items-center justify-between transition"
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
                className="w-full rounded-2xl border border-white/10 bg-white/[0.04] hover:border-amber-400/40 p-3.5 flex items-center justify-between transition"
              >
                <span className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-white">
                  <Icon icon={s.icon} width="16" className="text-amber-300" />
                  <span>{s.label}</span>
                </span>
                <Icon icon="solar:arrow-right-up-linear" width="16" className="text-zinc-400 shrink-0" />
              </a>
            ))}
          </section>
        )}

        <footer className="pt-8 text-center">
          <p className="text-[11px] text-zinc-500 font-mono">
            Powered by <Link to="/" className="text-zinc-300 underline font-bold">MuviDB</Link> Critic Studio
          </p>
        </footer>
      </main>
    </div>
  );
}
