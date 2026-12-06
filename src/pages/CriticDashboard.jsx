import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { authHeaders } from '../lib/apiAuth';
import {
  classifyCriticCoverage,
  formatScaleRating,
  getCriticCoverageLabel,
  inferRatingScale,
} from '../lib/critics';

const BEAT_OPTIONS = [
  'Nollywood Cinema',
  'Yoruba Cinema',
  'Streaming Originals',
  'Stage & Theatre',
  'Festivals & Indie',
  'Box Office & Industry',
  'Pan-African Cinema',
];

const SERVICE_PRESETS = [
  {
    title: 'Advance Screening Coverage & Written Review',
    price_text: 'Complimentary Press / ₦75,000 Sponsored Feature',
    turnaround: '48 hours after screening',
    description: 'Editorial review published across MuviDB and syndicated channels ahead of cinema or streaming premiere.',
  },
  {
    title: 'Press Junket Interview & Cast Q&A',
    price_text: '₦120,000',
    turnaround: '3-5 business days',
    description: 'Moderated cast/director conversation (in-person in Lagos or remote) with edited video & social cutdowns.',
  },
  {
    title: 'Video Essay & Social Breakdown',
    price_text: '₦150,000',
    turnaround: '5 business days',
    description: 'Deep-dive visual breakdown and commentary reel shared across Instagram, TikTok, and YouTube.',
  },
];

const REVIEW_TYPES = [
  { value: 'article', label: 'Written / Editorial', icon: 'solar:document-text-bold' },
  { value: 'video', label: 'Video Essay / YouTube', icon: 'solar:video-frame-play-horizontal-bold' },
  { value: 'social', label: 'Social Thread / Reel', icon: 'solar:chat-round-line-bold' },
];

const DESK_THEMES = [
  { id: 'heritage', name: 'Nollywood Heritage', tag: 'Amber & Geometric Art', preview: '/skins/heritage-hero.png', accent: '#FF5A1F' },
  { id: 'noir', name: 'Muvi Noir', tag: 'Celluloid Dark Press', preview: '/skins/noir-hero.png', accent: '#FF5A1F' },
  { id: 'cyan', name: 'Cyber Neon', tag: 'Electric Cyan', preview: '/skins/cyan-hero.png', accent: '#00E5FF' },
  { id: 'velvet', name: 'Red Carpet Velvet', tag: 'Premiere Crimson', preview: '/skins/velvet-hero.png', accent: '#E11D48' },
  { id: 'amethyst', name: 'Imperial Amethyst', tag: 'Royal Editorial', preview: '/skins/amethyst-hero.png', accent: '#A855F7' },
  { id: 'emerald', name: 'Nollywood Emerald', tag: 'Festival Gold & Green', preview: '/skins/emerald-hero.png', accent: '#10B981' },
  { id: 'sapphire', name: 'Ocean Sapphire', tag: 'Late-Night Cinema', preview: '/skins/sapphire-hero.png', accent: '#3B82F6' },
  { id: 'obsidian', name: 'Pure Obsidian', tag: 'Clean Monochrome', preview: '/skins/obsidian-hero.png', accent: '#94A3B8' },
];

export default function CriticDashboard() {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [critic, setCritic] = useState(null);
  const [claim, setClaim] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [activeTab, setActiveTab] = useState('reviews');

  // Review composer state
  const [titleQuery, setTitleQuery] = useState('');
  const [titleSearching, setTitleSearching] = useState(false);
  const [titleResults, setTitleResults] = useState([]);
  const [selectedTitle, setSelectedTitle] = useState(null); // { kind: 'film'|'play', id, title, year, poster_url, slug }
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [rating, setRating] = useState('8.0');
  const [quote, setQuote] = useState('');
  const [reviewType, setReviewType] = useState('article');
  const [reviewUrl, setReviewUrl] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // Profile / Shop / Links editor state
  const [savingProfile, setSavingProfile] = useState(false);
  const [form, setForm] = useState({
    name: '',
    publication: '',
    title: 'Film Critic',
    tagline: '',
    bio: '',
    avatar_url: '',
    slug: '',
    handle: '',
    desk_theme: 'heritage',
    creator_link_published: false,
    booking_email: '',
    booking_whatsapp: '',
    instagram_url: '',
    twitter_url: '',
    youtube_url: '',
    tiktok_url: '',
    profile_url: '',
    beats: [],
    services: [],
    custom_links: [],
  });

  const hydrateForm = useCallback((c) => {
    if (!c) return;
    setForm({
      name: c.name || '',
      publication: c.publication || '',
      title: c.title || 'Film Critic',
      tagline: c.tagline || '',
      bio: c.bio || '',
      avatar_url: c.avatar_url || '',
      slug: c.slug || '',
      handle: c.handle || '',
      desk_theme: c.desk_theme || 'heritage',
      creator_link_published: Boolean(c.creator_link_published || c.tier === 'flagship'),
      booking_email: c.booking_email || '',
      booking_whatsapp: c.booking_whatsapp || '',
      instagram_url: c.instagram_url || '',
      twitter_url: c.twitter_url || '',
      youtube_url: c.youtube_url || '',
      tiktok_url: c.tiktok_url || '',
      profile_url: c.profile_url || '',
      beats: Array.isArray(c.beats) ? c.beats : [],
      services: Array.isArray(c.services) ? c.services : [],
      custom_links: Array.isArray(c.custom_links) ? c.custom_links : [],
    });
  }, []);

  const loadStudio = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/critic-studio?action=get-my-critic', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load Critic Studio.');
      setCritic(data.critic || null);
      setClaim(data.claim || null);
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
      if (data.critic) hydrateForm(data.critic);
    } catch (err) {
      toast.error(err.message || 'Failed to load Critic Studio.');
    } finally {
      setLoading(false);
    }
  }, [hydrateForm]);

  useEffect(() => {
    if (user) loadStudio();
  }, [user, loadStudio]);

  // Live film & play search for review composer
  useEffect(() => {
    const q = titleQuery.trim();
    if (!q || q.length < 2) {
      setTitleResults([]);
      setTitleSearching(false);
      return;
    }
    let active = true;
    setTitleSearching(true);
    const timer = setTimeout(async () => {
      try {
        const [{ data: films }, { data: plays }] = await Promise.all([
          supabase
            .from('films')
            .select('id, title, year, poster_url, slug')
            .ilike('title', `%${q}%`)
            .order('year', { ascending: false })
            .limit(8),
          supabase
            .from('plays')
            .select('id, title, year, poster_url, slug')
            .ilike('title', `%${q}%`)
            .order('year', { ascending: false })
            .limit(4),
        ]);
        if (!active) return;
        const combined = [
          ...(films || []).map((f) => ({ ...f, kind: 'film' })),
          ...(plays || []).map((p) => ({ ...p, kind: 'play' })),
        ];
        setTitleResults(combined);
      } catch {
        if (active) setTitleResults([]);
      } finally {
        if (active) setTitleSearching(false);
      }
    }, 260);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [titleQuery]);

  const creatorSlug = useMemo(() => {
    const raw = critic?.slug || critic?.handle || '';
    return raw.replace(/^@+/, '');
  }, [critic]);

  const creatorPath = creatorSlug ? `/critic/@${creatorSlug}` : '';
  const publicOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://muvidb.com';

  const copyCreatorLink = () => {
    if (!creatorPath) return;
    navigator.clipboard?.writeText(`${publicOrigin}${creatorPath}`).catch(() => {});
    toast.success('Copied your Critic Desk link.');
  };

  const resetComposer = () => {
    setEditingReviewId(null);
    setSelectedTitle(null);
    setTitleQuery('');
    setTitleResults([]);
    setRating('8.0');
    setQuote('');
    setReviewType('article');
    setReviewUrl('');
  };

  const startEditReview = (rev) => {
    setEditingReviewId(rev.id);
    if (rev.films) {
      setSelectedTitle({ ...rev.films, kind: 'film' });
    } else if (rev.plays) {
      setSelectedTitle({ ...rev.plays, kind: 'play' });
    } else {
      setSelectedTitle(null);
    }
    setRating(rev.rating != null ? String(rev.rating) : '');
    setQuote(rev.quote || '');
    setReviewType(rev.review_type || 'article');
    setReviewUrl(rev.review_url || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePublishReview = async (e) => {
    e.preventDefault();
    if (!critic) return;
    if (!selectedTitle && !editingReviewId) {
      toast.error('Search and pick a film or stage play to review.');
      return;
    }
    if (!quote.trim() || quote.trim().length < 10) {
      toast.error('Write a short pull quote or review verdict (at least 10 characters).');
      return;
    }

    setPublishing(true);
    try {
      const headers = { ...(await authHeaders()), 'Content-Type': 'application/json' };
      const payload = {
        action: 'publish-review',
        criticId: critic.id,
        reviewId: editingReviewId || undefined,
        filmId: selectedTitle?.kind === 'film' ? selectedTitle.id : undefined,
        playId: selectedTitle?.kind === 'play' ? selectedTitle.id : undefined,
        quote: quote.trim(),
        rating: rating !== '' ? Number(rating) : null,
        review_url: reviewUrl.trim() || null,
        review_type: reviewType,
      };
      const res = await fetch('/api/critic-studio', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not publish review.');

      if (editingReviewId) {
        setReviews((prev) => prev.map((r) => (r.id === editingReviewId ? data.review : r)));
        toast.success('Review updated live on MuviDB.');
      } else {
        setReviews((prev) => [data.review, ...prev]);
        toast.success('Review published directly to MuviDB!');
      }
      resetComposer();
    } catch (err) {
      toast.error(err.message || 'Failed to publish review.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteReview = async (rev) => {
    if (!critic) return;
    setDeletingId(rev.id);
    try {
      const headers = { ...(await authHeaders()), 'Content-Type': 'application/json' };
      const res = await fetch('/api/critic-studio', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'delete-review', criticId: critic.id, reviewId: rev.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete review.');
      setReviews((prev) => prev.filter((r) => r.id !== rev.id));
      if (editingReviewId === rev.id) resetComposer();
      toast.success('Review removed.');
    } catch (err) {
      toast.error(err.message || 'Delete failed.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveProfile = async (e, overrides = {}) => {
    e?.preventDefault();
    if (!critic) return;
    setSavingProfile(true);
    try {
      const headers = { ...(await authHeaders()), 'Content-Type': 'application/json' };
      const res = await fetch('/api/critic-studio', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'update-critic-profile',
          criticId: critic.id,
          ...form,
          ...overrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save changes.');
      setCritic(data.critic);
      hydrateForm(data.critic);
      toast.success(
        overrides.creator_link_published
          ? 'Your Critic Creator Link is live!'
          : 'Critic Studio updated.'
      );
    } catch (err) {
      toast.error(err.message || 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleBeat = (beat) => {
    setForm((prev) => ({
      ...prev,
      beats: prev.beats.includes(beat) ? prev.beats.filter((b) => b !== beat) : [...prev.beats, beat].slice(0, 10),
    }));
  };

  const addService = (preset = null) => {
    setForm((prev) => ({
      ...prev,
      services: [
        ...prev.services,
        preset
          ? { id: Math.random().toString(36).slice(2, 10), ...preset }
          : {
              id: Math.random().toString(36).slice(2, 10),
              title: '',
              description: '',
              price_text: '',
              turnaround: '',
            },
      ],
    }));
  };

  const updateService = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      services: prev.services.map((s, i) => (i === idx ? { ...s, [key]: value } : s)),
    }));
  };

  const removeService = (idx) => {
    setForm((prev) => ({
      ...prev,
      services: prev.services.filter((_, i) => i !== idx),
    }));
  };

  const addCustomLink = () => {
    setForm((prev) => ({
      ...prev,
      custom_links: [
        ...prev.custom_links,
        { id: Math.random().toString(36).slice(2, 10), title: '', url: '' },
      ],
    }));
  };

  const updateCustomLink = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      custom_links: prev.custom_links.map((l, i) => (i === idx ? { ...l, [key]: value } : l)),
    }));
  };

  const removeCustomLink = (idx) => {
    setForm((prev) => ({
      ...prev,
      custom_links: prev.custom_links.filter((_, i) => i !== idx),
    }));
  };

  const avgRating = useMemo(() => {
    const rated = reviews.filter((r) => r.rating != null && !Number.isNaN(Number(r.rating)));
    if (!rated.length) return null;
    const sum = rated.reduce((acc, r) => acc + Number(r.rating), 0);
    return (sum / rated.length).toFixed(1);
  }, [reviews]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0c0c0f] text-white px-4 py-12">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex items-center gap-3 text-sm text-zinc-400">
            <Icon icon="svg-spinners:ring-resize" width="20" className="text-amber-400" />
            <span>Loading your Critic Studio...</span>
          </div>
          <div className="h-32 rounded-2xl bg-white/5 animate-pulse border border-white/10" />
          <div className="h-72 rounded-2xl bg-white/5 animate-pulse border border-white/10" />
        </div>
      </div>
    );
  }

  // Unconnected / Fresh Critic State
  if (!critic) {
    return (
      <div className="min-h-screen bg-[#0c0c0f] text-white px-4 py-12">
        <div className="max-w-2xl mx-auto rounded-3xl border border-white/10 bg-[#141418] p-7 sm:p-10 text-center space-y-6 shadow-2xl">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
            <Icon icon="solar:pen-new-square-bold" width="28" />
          </div>

          <div className="space-y-2">
            <span className="inline-block rounded-full bg-amber-400/10 border border-amber-400/25 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">
              MuviDB Critic Studio
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Your independent critic desk on MuviDB
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed max-w-lg mx-auto">
              Publish uncensored reviews directly on film &amp; stage pages with zero editorial gatekeeping, launch your own press services shop for producers &amp; studios, and claim your Flagship or Emerging badge.
            </p>
          </div>

          {claim?.status === 'pending' && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-left space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Icon icon="solar:clock-circle-bold" width="16" />
                  Verification pending for {claim.critics?.name || 'your critic profile'}
                </span>
                <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-black/40 text-amber-200">
                  {claim.verification_code}
                </span>
              </div>
              <p className="text-xs text-zinc-300">
                Message <strong>@muvidb_</strong> on Instagram with your code <code className="text-amber-300">{claim.verification_code}</code> so our team can approve and assign your Flagship or Emerging Critic badge.
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <Link
              to="/claim/critic?mode=create"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-sm px-6 py-3.5 transition"
            >
              <Icon icon="solar:add-circle-bold" width="18" />
              <span>Create Emerging Critic Studio</span>
            </Link>
            <Link
              to="/claim/critic"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-white font-bold text-sm px-6 py-3.5 transition"
            >
              <Icon icon="solar:magnifer-linear" width="18" />
              <span>Find &amp; claim my existing page</span>
            </Link>
          </div>

          {profile?.account_type === 'professional' && (
            <div className="pt-2">
              <Link to="/pro-dashboard" className="text-xs text-zinc-400 hover:text-white underline">
                Switch back to Filmmaker / Talent Pro Studio
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  const tierLabel = critic.tier === 'flagship' ? 'Flagship Critic' : 'Emerging Critic';
  const coverage = classifyCriticCoverage({
    beats: form.beats?.length ? form.beats : critic.beats,
    reviews: reviews.map((r) => ({ ...r, film: r.films, play: r.plays })),
    title: critic.title,
    bio: critic.bio,
  });
  const coverageLabel = getCriticCoverageLabel(coverage.coverageType);
  const ratingScale = inferRatingScale(reviews);

  return (
    <div className="min-h-screen bg-[#0c0c0f] text-white px-4 py-8 sm:py-10">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Masthead Header */}
        <header className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#18181f] to-[#111116] p-6 sm:p-7 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border border-white/15 bg-zinc-900 shrink-0 flex items-center justify-center">
                {critic.avatar_url ? (
                  <img src={critic.avatar_url} alt={critic.name} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xl font-black text-amber-300">
                    {(critic.name || 'C').slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black tracking-tight truncate">{critic.name}</h1>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                      critic.tier === 'flagship'
                        ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                        : 'bg-sky-400/15 border-sky-400/35 text-sky-300'
                    }`}
                  >
                    <Icon
                      icon={critic.tier === 'flagship' ? 'solar:crown-bold' : 'solar:bolt-bold'}
                      width="13"
                    />
                    <span>{tierLabel}</span>
                  </span>
                  {critic.is_verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                      <Icon icon="solar:verified-check-bold" width="13" />
                      <span>Verified</span>
                    </span>
                  ) : (
                    <Link
                      to={`/claim/critic?critic=${encodeURIComponent(critic.slug || critic.id)}`}
                      className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-amber-400/20 border border-white/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 transition"
                    >
                      <Icon icon="solar:shield-check-bold" width="13" />
                      <span>Verify badge via @muvidb_</span>
                    </Link>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-zinc-400">
                  {critic.title || `${coverageLabel} Critic`}
                  {critic.publication ? ` · ${critic.publication}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {critic.creator_link_published || critic.tier === 'flagship' ? (
                creatorPath && (
                  <>
                    <button
                      type="button"
                      onClick={copyCreatorLink}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-bold transition"
                    >
                      <Icon icon="solar:copy-linear" width="15" />
                      <span>Copy Creator Link</span>
                    </button>
                    <Link
                      to={creatorPath}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black px-4 py-2 text-xs font-black transition"
                    >
                      <Icon icon="solar:eye-bold" width="15" />
                      <span>View Creator Link</span>
                    </Link>
                  </>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('creator_link')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black px-4 py-2 text-xs font-black transition shadow-lg shadow-amber-400/20"
                >
                  <Icon icon="solar:link-circle-bold" width="16" />
                  <span>Create Your Creator Link</span>
                </button>
              )}
              {critic.slug && (
                <Link
                  to={`/critics/${critic.slug}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-bold transition"
                >
                  <span>Archive Page</span>
                  <Icon icon="solar:arrow-right-up-linear" width="14" />
                </Link>
              )}
            </div>
          </div>

          {/* Pending verification callout */}
          {claim?.status === 'pending' && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-100">
                <strong>Badge verification pending:</strong> DM <code className="font-mono font-bold text-amber-300">@muvidb_</code> with code{' '}
                <code className="font-mono font-bold text-amber-300">{claim.verification_code}</code> — you can keep publishing reviews immediately while we review your badge tier!
              </div>
              <Link
                to={`/claim/critic?critic=${encodeURIComponent(critic.slug || critic.id)}`}
                className="text-xs font-bold text-amber-300 hover:underline shrink-0"
              >
                Re-open DM instructions
              </Link>
            </div>
          )}

          {/* Metrics Strip */}
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
              <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">Published Reviews</p>
              <p className="text-xl font-black mt-0.5">{reviews.length}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
              <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">Average Score</p>
              <p className="text-xl font-black mt-0.5 text-amber-300">{avgRating ? `${avgRating}/${ratingScale}` : '—'}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
              <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">Press Shop Services</p>
              <p className="text-xl font-black mt-0.5">{form.services.length}</p>
            </div>
          </div>
        </header>

        {/* Studio Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
          {[
            ['reviews', 'Publish & Manage Reviews', 'solar:pen-new-square-bold'],
            ['creator_link', critic.creator_link_published || critic.tier === 'flagship' ? 'Creator Link' : 'Create Creator Link', 'solar:link-circle-bold'],
            ['shop', 'Press & Services Shop', 'solar:shop-bold'],
            ['profile', 'Bio, Beats & Socials', 'solar:user-id-bold'],
          ].map(([key, label, icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                activeTab === key
                  ? 'bg-amber-400 text-black'
                  : 'bg-white/5 text-zinc-300 hover:bg-white/10 border border-white/10'
              }`}
            >
              <Icon icon={icon} width="16" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: Publish & Manage Reviews (No editorial approval wait) */}
        {activeTab === 'reviews' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Composer */}
            <form
              onSubmit={handlePublishReview}
              className="lg:col-span-5 rounded-3xl border border-white/10 bg-[#141418] p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-black">
                    {editingReviewId ? 'Edit Published Review' : 'Publish a New Review'}
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Goes live immediately — no editorial gatekeeping.
                  </p>
                </div>
                {editingReviewId && (
                  <button
                    type="button"
                    onClick={resetComposer}
                    className="text-xs text-zinc-400 hover:text-white underline"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              {/* Film / Play Search */}
              {!selectedTitle ? (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-300">
                    Search film or stage play
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={titleQuery}
                      onChange={(e) => setTitleQuery(e.target.value)}
                      placeholder="e.g. Anikulapo, Jagun Jagun, King of Boys..."
                      className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 pr-9 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400">
                      {titleSearching ? (
                        <Icon icon="svg-spinners:ring-resize" width="16" className="text-amber-400" />
                      ) : (
                        <Icon icon="solar:magnifer-linear" width="16" />
                      )}
                    </div>
                  </div>

                  {titleSearching && (
                    <div className="space-y-2 pt-1">
                      <div className="h-12 rounded-xl bg-white/5 animate-pulse" />
                      <div className="h-12 rounded-xl bg-white/5 animate-pulse" />
                    </div>
                  )}

                  {!titleSearching && titleQuery.trim().length >= 2 && titleResults.length === 0 && (
                    <p className="text-xs text-zinc-400 rounded-xl border border-white/10 bg-black/25 p-3">
                      No matching film or play found yet.{' '}
                      <Link to="/submit-film" className="text-amber-300 underline font-semibold">
                        Add the title first
                      </Link>{' '}
                      if it&apos;s missing from MuviDB.
                    </p>
                  )}

                  {titleResults.length > 0 && (
                    <div className="max-h-60 overflow-y-auto space-y-1.5 rounded-xl border border-white/10 bg-black/40 p-1.5">
                      {titleResults.map((item) => (
                        <button
                          key={`${item.kind}-${item.id}`}
                          type="button"
                          onClick={() => {
                            setSelectedTitle(item);
                            setTitleResults([]);
                          }}
                          className="w-full flex items-center gap-3 rounded-lg p-2 text-left hover:bg-white/10 transition"
                        >
                          <div className="w-8 h-11 rounded bg-zinc-900 overflow-hidden shrink-0 border border-white/10">
                            {item.poster_url && (
                              <img src={item.poster_url} alt={item.title} className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white truncate">{item.title}</p>
                            <p className="text-[11px] text-zinc-400">
                              {item.kind === 'play' ? 'Stage Play' : 'Film'} {item.year ? `· ${item.year}` : ''}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3">
                  <div className="w-10 h-14 rounded-lg bg-zinc-900 overflow-hidden shrink-0 border border-white/15">
                    {selectedTitle.poster_url && (
                      <img src={selectedTitle.poster_url} alt={selectedTitle.title} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-white truncate">{selectedTitle.title}</p>
                    <p className="text-[11px] text-amber-200">
                      {selectedTitle.kind === 'play' ? 'Stage Play' : 'Film'} {selectedTitle.year ? `(${selectedTitle.year})` : ''}
                    </p>
                  </div>
                  {!editingReviewId && (
                    <button
                      type="button"
                      onClick={() => setSelectedTitle(null)}
                      className="text-xs font-bold text-zinc-300 hover:text-white px-2 py-1 rounded-lg bg-black/30"
                    >
                      Change
                    </button>
                  )}
                </div>
              )}

              {/* Score & Format */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Score (0 - 10)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="0.5"
                    value={rating}
                    onChange={(e) => setRating(e.target.value)}
                    placeholder="8.5"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Format
                  </label>
                  <select
                    value={reviewType}
                    onChange={(e) => setReviewType(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  >
                    {REVIEW_TYPES.map((rt) => (
                      <option key={rt.value} value={rt.value} className="bg-zinc-900">
                        {rt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Verdict Quote */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Your Critique / Pull Quote *
                </label>
                <textarea
                  rows={4}
                  value={quote}
                  onChange={(e) => setQuote(e.target.value)}
                  placeholder="Share your honest take — pacing, performances, cinematography, or what worked on stage..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              {/* Optional external link */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Full Article / Video URL (optional)
                </label>
                <input
                  type="url"
                  value={reviewUrl}
                  onChange={(e) => setReviewUrl(e.target.value)}
                  placeholder="https://youtube.com/... or Substack / blog URL"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={publishing}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-black text-sm py-3 transition"
              >
                {publishing ? (
                  <>
                    <Icon icon="svg-spinners:ring-resize" width="16" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <>
                    <Icon icon="solar:plain-2-bold" width="16" />
                    <span>{editingReviewId ? 'Save Review Changes' : 'Publish Review Live'}</span>
                  </>
                )}
              </button>
            </form>

            {/* Published Reviews Feed */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base font-black">Your Published Reviews ({reviews.length})</h2>
                <span className="text-[11px] text-zinc-400">Appears on film &amp; stage pages &amp; your Critic Desk</span>
              </div>

              {reviews.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center space-y-2">
                  <Icon icon="solar:document-add-linear" width="32" className="mx-auto text-zinc-500" />
                  <p className="text-sm font-bold text-zinc-300">No reviews published yet</p>
                  <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                    Pick any film or play on the left to publish your first critique directly to MuviDB.
                  </p>
                </div>
              ) : (
                reviews.map((rev) => {
                  const target = rev.films || rev.plays;
                  const targetHref = rev.films?.slug ? `/films/${rev.films.slug}` : rev.plays?.slug ? `/plays/${rev.plays.slug}` : null;
                  const formattedRating = formatScaleRating(rev.rating, ratingScale);
                  return (
                    <article
                      key={rev.id}
                      className="rounded-2xl border border-white/10 bg-[#141418] p-4 flex items-start gap-3.5"
                    >
                      <div className="w-12 h-16 rounded-lg overflow-hidden border border-white/10 bg-zinc-900 shrink-0">
                        {target?.poster_url && (
                          <img src={target.poster_url} alt={target.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            {targetHref ? (
                              <Link to={targetHref} className="text-sm font-black text-white hover:text-amber-300">
                                {target?.title} {target?.year ? `(${target.year})` : ''}
                              </Link>
                            ) : (
                              <span className="text-sm font-black text-white">Reviewed Title</span>
                            )}
                            <p className="text-[11px] text-zinc-500 capitalize">
                              {rev.review_type || 'article'}
                              {rev.created_at ? ` · ${new Date(rev.created_at).toLocaleDateString()}` : ''}
                            </p>
                          </div>
                          {formattedRating && (
                            <span className="rounded-lg bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 font-mono text-xs font-black text-amber-300 shrink-0">
                              {formattedRating}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-zinc-300 leading-relaxed italic font-serif">
                          &ldquo;{rev.quote}&rdquo;
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          {rev.review_url ? (
                            <a
                              href={rev.review_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-bold text-amber-300 hover:underline inline-flex items-center gap-1"
                            >
                              <span>External link</span>
                              <Icon icon="solar:arrow-right-up-linear" width="12" />
                            </a>
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditReview(rev)}
                              className="text-[11px] font-bold text-zinc-300 hover:text-white px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === rev.id}
                              onClick={() => handleDeleteReview(rev)}
                              className="text-[11px] font-bold text-red-300 hover:text-red-200 px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 disabled:opacity-50"
                            >
                              {deletingId === rev.id ? 'Deleting...' : 'Delete'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Creator Link Builder (Explicit Handle + Theme Skin + Publish) */}
        {activeTab === 'creator_link' && (
          <form
            onSubmit={(e) => handleSaveProfile(e, { creator_link_published: true })}
            className="rounded-3xl border border-white/10 bg-[#141418] p-6 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black">
                  {critic.creator_link_published || critic.tier === 'flagship'
                    ? 'Customize Your Critic Creator Link'
                    : 'Create Your Critic Creator Link'}
                </h2>
                <p className="text-xs text-zinc-400">
                  Pick your custom handle and editorial skin — your link opens as a standalone mobile press page with zero navbar distractions.
                </p>
              </div>
              {(critic.creator_link_published || critic.tier === 'flagship') && creatorPath && (
                <Link
                  to={creatorPath}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/20"
                >
                  <span>Open Live Link</span>
                  <Icon icon="solar:arrow-right-up-linear" width="14" />
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Custom Handle *</label>
                <div className="flex items-center rounded-xl border border-white/15 bg-black/40 overflow-hidden">
                  <span className="px-3 text-xs font-mono text-zinc-400 border-r border-white/10">muvidb.com/critic/@</span>
                  <input
                    type="text"
                    required
                    value={(form.slug || '').replace(/^@+/, '')}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-'),
                      }))
                    }
                    placeholder="yourname"
                    className="w-full bg-transparent px-3 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Masthead Headline / Tagline</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                  placeholder="Sharp Nollywood cinema reviews & festival dispatches"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-zinc-300">Select Theme Skin</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {DESK_THEMES.map((theme) => {
                  const selected = (form.desk_theme || 'heritage') === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, desk_theme: theme.id }))}
                      className={`rounded-2xl border overflow-hidden text-left transition cursor-pointer ${
                        selected ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-white/10 hover:border-white/30'
                      }`}
                    >
                      <div className="h-14 w-full bg-zinc-900 relative overflow-hidden">
                        <img src={theme.preview} alt={theme.name} className="w-full h-full object-cover opacity-80" />
                        <span
                          className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 rounded-full border border-white/50"
                          style={{ backgroundColor: theme.accent }}
                        />
                      </div>
                      <div className="p-2.5 bg-black/50">
                        <p className="text-[11px] font-black text-white truncate">{theme.name}</p>
                        <p className="text-[10px] text-zinc-400 truncate">{theme.tag}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-300">Featured Links (Substack, Podcast, Press Kit)</label>
                <button
                  type="button"
                  onClick={addCustomLink}
                  className="text-xs font-bold text-amber-300 hover:underline"
                >
                  + Add Link
                </button>
              </div>
              {form.custom_links.length === 0 ? (
                <p className="text-[11px] text-zinc-500">Optional: add external review newsletters, podcasts, or media kits.</p>
              ) : (
                form.custom_links.map((lnk, idx) => (
                  <div key={lnk.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={lnk.title}
                      onChange={(e) => updateCustomLink(idx, 'title', e.target.value)}
                      placeholder="Link title"
                      className="sm:col-span-5 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="url"
                      value={lnk.url}
                      onChange={(e) => updateCustomLink(idx, 'url', e.target.value)}
                      placeholder="https://..."
                      className="sm:col-span-6 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => removeCustomLink(idx)}
                      className="sm:col-span-1 text-xs text-red-300 hover:text-red-200 font-bold"
                    >
                      Del
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-black text-xs px-6 py-3 transition"
              >
                <Icon icon="solar:rocket-2-bold" width="16" />
                <span>
                  {savingProfile
                    ? 'Publishing...'
                    : critic.creator_link_published || critic.tier === 'flagship'
                    ? 'Save & Update Creator Link'
                    : 'Create & Publish Creator Link'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* TAB 3: Press & Services Shop */}
        {activeTab === 'shop' && (
          <form onSubmit={handleSaveProfile} className="space-y-6">
            <div className="rounded-3xl border border-white/10 bg-[#141418] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-black">Press &amp; Coverage Shop</h2>
                  <p className="text-xs text-zinc-400">
                    Let filmmakers, PR teams, and festivals book you for screenings, press junkets, or commissioned essays.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => addService()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black px-3.5 py-2 text-xs font-black transition"
                >
                  <Icon icon="solar:add-circle-bold" width="15" />
                  <span>Add Custom Service</span>
                </button>
              </div>

              {/* Quick presets */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-zinc-400">Quick add:</span>
                {SERVICE_PRESETS.map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    onClick={() => addService(preset)}
                    className="rounded-full border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-1 text-[11px] font-semibold text-zinc-200 transition"
                  >
                    + {preset.title.split('&')[0].trim()}
                  </button>
                ))}
              </div>

              {/* Booking Channels */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Press Desk / Booking Email
                  </label>
                  <input
                    type="email"
                    value={form.booking_email}
                    onChange={(e) => setForm((p) => ({ ...p, booking_email: e.target.value }))}
                    placeholder="press@yourpublication.com"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Booking WhatsApp Number
                  </label>
                  <input
                    type="text"
                    value={form.booking_whatsapp}
                    onChange={(e) => setForm((p) => ({ ...p, booking_whatsapp: e.target.value }))}
                    placeholder="+234 800 000 0000"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Service cards */}
              <div className="space-y-3">
                {form.services.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-black/20 p-6 text-center text-xs text-zinc-400">
                    No services listed yet. Click a quick preset above or &ldquo;Add Custom Service&rdquo; to set up your shop.
                  </div>
                ) : (
                  form.services.map((svc, idx) => (
                    <div key={svc.id || idx} className="rounded-2xl border border-white/10 bg-black/30 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono uppercase text-zinc-400">Service #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => removeService(idx)}
                          className="text-xs font-bold text-red-300 hover:text-red-200"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={svc.title}
                          onChange={(e) => updateService(idx, 'title', e.target.value)}
                          placeholder="Service title"
                          className="sm:col-span-2 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                        <input
                          type="text"
                          value={svc.price_text}
                          onChange={(e) => updateService(idx, 'price_text', e.target.value)}
                          placeholder="Rate (e.g. ₦75k / Free Press)"
                          className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={svc.description}
                          onChange={(e) => updateService(idx, 'description', e.target.value)}
                          placeholder="What filmmakers/studios get..."
                          className="sm:col-span-2 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={svc.turnaround}
                          onChange={(e) => updateService(idx, 'turnaround', e.target.value)}
                          placeholder="Turnaround (e.g. 48 hours)"
                          className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-black text-xs px-6 py-3 transition"
                >
                  {savingProfile ? 'Saving...' : 'Save Press Shop'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* TAB 3: Bio, Beats & Desk Links */}
        {activeTab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="rounded-3xl border border-white/10 bg-[#141418] p-6 space-y-5">
            <div>
              <h2 className="text-base font-black">Editorial Identity, Beats &amp; Links</h2>
              <p className="text-xs text-zinc-400">
                Powers your public Critic Desk at <code className="text-amber-300">{creatorPath || '/critic/@handle'}</code>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Display Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Publication / Channel</label>
                <input
                  type="text"
                  value={form.publication}
                  onChange={(e) => setForm((p) => ({ ...p, publication: e.target.value }))}
                  placeholder="e.g. Independent, What Kept Me Up, Pulse"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Byline Title</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Film Critic / Senior Reviewer"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Avatar URL</label>
                <input
                  type="url"
                  value={form.avatar_url}
                  onChange={(e) => setForm((p) => ({ ...p, avatar_url: e.target.value }))}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Editorial Tagline</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                placeholder="Sharp Nollywood cinema reviews & festival dispatches from Lagos"
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Editorial Bio</label>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                placeholder="Tell filmmakers, readers, and editors what kind of cinema you cover..."
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-2">Coverage Beats</label>
              <div className="flex flex-wrap gap-2">
                {BEAT_OPTIONS.map((beat) => {
                  const active = form.beats.includes(beat);
                  return (
                    <button
                      key={beat}
                      type="button"
                      onClick={() => toggleBeat(beat)}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold border transition ${
                        active
                          ? 'bg-amber-400 text-black border-amber-400'
                          : 'bg-white/5 text-zinc-300 border-white/15 hover:bg-white/10'
                      }`}
                    >
                      {beat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Instagram URL</label>
                <input
                  type="url"
                  value={form.instagram_url}
                  onChange={(e) => setForm((p) => ({ ...p, instagram_url: e.target.value }))}
                  placeholder="https://instagram.com/..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">X / Twitter URL</label>
                <input
                  type="url"
                  value={form.twitter_url}
                  onChange={(e) => setForm((p) => ({ ...p, twitter_url: e.target.value }))}
                  placeholder="https://x.com/..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">YouTube URL</label>
                <input
                  type="url"
                  value={form.youtube_url}
                  onChange={(e) => setForm((p) => ({ ...p, youtube_url: e.target.value }))}
                  placeholder="https://youtube.com/@..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">TikTok URL</label>
                <input
                  type="url"
                  value={form.tiktok_url}
                  onChange={(e) => setForm((p) => ({ ...p, tiktok_url: e.target.value }))}
                  placeholder="https://tiktok.com/@..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Custom links */}
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-300">Featured Links (Substack, Podcast, Press Kit)</label>
                <button
                  type="button"
                  onClick={addCustomLink}
                  className="text-xs font-bold text-amber-300 hover:underline"
                >
                  + Add Link
                </button>
              </div>
              {form.custom_links.map((lnk, idx) => (
                <div key={lnk.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={lnk.title}
                    onChange={(e) => updateCustomLink(idx, 'title', e.target.value)}
                    placeholder="Link title"
                    className="sm:col-span-5 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="url"
                    value={lnk.url}
                    onChange={(e) => updateCustomLink(idx, 'url', e.target.value)}
                    placeholder="https://..."
                    className="sm:col-span-6 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => removeCustomLink(idx)}
                    className="sm:col-span-1 text-xs text-red-300 hover:text-red-200 font-bold"
                  >
                    Del
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-black text-xs px-6 py-3 transition"
              >
                {savingProfile ? 'Saving...' : 'Save Editorial Profile'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
