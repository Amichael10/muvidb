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
  getReviewTarget,
  inferRatingScale,
} from '../lib/critics';
import MediaUploadField from '../components/ui/MediaUploadField';
import BioLinkImportModal from '../components/shared/BioLinkImportModal';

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
  { value: 'video', label: 'Video Essay / Critique', icon: 'solar:video-frame-play-horizontal-bold' },
  { value: 'social', label: 'Social Thread / Reel', icon: 'solar:chat-round-line-bold' },
];

const DESK_THEMES = [
  { id: 'heritage', name: 'Nollywood Heritage', tag: 'Amber & Geometric Art', preview: '/skins/heritage-hero.png', accent: '#FF5A1F', cardBg: '#120a06', hexBg: '#0a0604' },
  { id: 'noir', name: 'Muvi Noir', tag: 'Celluloid Dark Press', preview: '/skins/noir-hero.png', accent: '#FF5A1F', cardBg: '#101319', hexBg: '#08090b' },
  { id: 'cyan', name: 'Cyber Neon', tag: 'Electric Cyan', preview: '/skins/cyan-hero.png', accent: '#00E5FF', cardBg: '#08121f', hexBg: '#040a12' },
  { id: 'velvet', name: 'Red Carpet Velvet', tag: 'Premiere Crimson', preview: '/skins/velvet-hero.png', accent: '#E11D48', cardBg: '#18080f', hexBg: '#0d0508' },
  { id: 'amethyst', name: 'Imperial Amethyst', tag: 'Royal Editorial', preview: '/skins/amethyst-hero.png', accent: '#A855F7', cardBg: '#150821', hexBg: '#0c0512' },
  { id: 'emerald', name: 'Nollywood Emerald', tag: 'Festival Gold & Green', preview: '/skins/emerald-hero.png', accent: '#10B981', cardBg: '#081810', hexBg: '#040f09' },
  { id: 'sapphire', name: 'Ocean Sapphire', tag: 'Late-Night Cinema', preview: '/skins/sapphire-hero.png', accent: '#3B82F6', cardBg: '#070f24', hexBg: '#030714' },
  { id: 'obsidian', name: 'Pure Obsidian', tag: 'Clean Monochrome', preview: '/skins/obsidian-hero.png', accent: '#94A3B8', cardBg: '#111318', hexBg: '#090a0d' },
];

const TAB_TITLES = {
  overview: 'Studio Overview',
  reviews: 'Publish & Manage Reviews',
  creator_link: 'Creator Link Builder',
  shop: 'Press & Coverage Shop',
  profile: 'Bio, Avatar & Socials',
};

const fieldClass =
  'w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/10';

export default function CriticDashboard() {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [critic, setCritic] = useState(null);
  const [claim, setClaim] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [activeTab, setActiveTab] = useState('overview');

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
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [showBioImport, setShowBioImport] = useState(false);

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
      creator_link_published: Boolean(c.creator_link_published),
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
      return;
    }
    let cancelled = false;
    setTitleSearching(true);
    const timer = setTimeout(async () => {
      try {
        const [{ data: films }, { data: plays }] = await Promise.all([
          supabase
            .from('films')
            .select('id, title, year, poster_url, slug, content_type')
            .ilike('title', `%${q}%`)
            .order('year', { ascending: false })
            .limit(8),
          supabase
            .from('plays')
            .select('id, title, year, poster_url, slug')
            .ilike('title', `%${q}%`)
            .order('year', { ascending: false })
            .limit(5),
        ]);
        if (cancelled) return;
        const combined = [
          ...(films || []).map((f) => ({ ...f, kind: 'film' })),
          ...(plays || []).map((p) => ({ ...p, kind: 'play' })),
        ];
        setTitleResults(combined);
      } catch {
        if (!cancelled) setTitleResults([]);
      } finally {
        if (!cancelled) setTitleSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [titleQuery]);

  const isCreatorLinkPublished = Boolean(critic?.claimed_by && critic?.creator_link_published);

  const creatorPath = useMemo(() => {
    const slug = (form.slug || critic?.slug || '').replace(/^@+/, '').trim();
    return slug ? `/critic/@${slug}` : null;
  }, [form.slug, critic?.slug]);

  const copyCreatorLink = () => {
    if (!creatorPath) return;
    navigator.clipboard.writeText(`${window.location.origin}${creatorPath}`).catch(() => {});
    toast.success('Critic Creator Link copied!');
  };

  const resetComposer = () => {
    setSelectedTitle(null);
    setTitleQuery('');
    setEditingReviewId(null);
    setRating('8.0');
    setQuote('');
    setReviewType('article');
    setReviewUrl('');
  };

  const startEditReview = (rev) => {
    setEditingReviewId(rev.id);
    setQuote(rev.quote || '');
    setRating(rev.rating != null ? String(rev.rating) : '');
    setReviewType(rev.review_type || 'article');
    setReviewUrl(rev.review_url || '');
    const filmObj = rev.film || rev.films;
    const playObj = rev.play || rev.plays;
    if (filmObj) {
      setSelectedTitle({ ...filmObj, kind: 'film' });
    } else if (playObj) {
      setSelectedTitle({ ...playObj, kind: 'play' });
    }
    setActiveTab('reviews');
  };

  const handlePublishReview = async (e) => {
    e.preventDefault();
    if (!critic) return;
    if (!selectedTitle?.id && !editingReviewId) {
      toast.error('Search and pick a film or stage play to review.');
      return;
    }
    if (quote.trim().length < 10) {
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
          : 'Critic Studio updated.',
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

  const handleApplyBioImport = (imported) => {
    setForm((prev) => {
      const next = { ...prev };
      if (imported.profile?.bio) {
        next.bio = imported.profile.bio;
        if (!next.tagline) next.tagline = String(imported.profile.bio).split('.')[0].slice(0, 90);
      }
      if (imported.profile?.avatarUrl) next.avatar_url = imported.profile.avatarUrl;
      if (imported.contact?.email) next.booking_email = imported.contact.email;
      if (imported.contact?.whatsapp) next.booking_whatsapp = imported.contact.whatsapp;

      const existingUrls = new Set(
        (prev.custom_links || []).map((l) => String(l.url || '').trim().toLowerCase().replace(/\/+$/, ''))
      );
      const extraLinks = [];

      for (const s of imported.socials || []) {
        if (s.platform === 'instagram' && !next.instagram_url) {
          next.instagram_url = s.url;
        } else if (s.platform === 'x' && !next.twitter_url) {
          next.twitter_url = s.url;
        } else if (s.platform === 'youtube' && !next.youtube_url) {
          next.youtube_url = s.url;
        } else if (s.platform === 'tiktok' && !next.tiktok_url) {
          next.tiktok_url = s.url;
        } else {
          const key = String(s.url || '').trim().toLowerCase().replace(/\/+$/, '');
          if (key && !existingUrls.has(key)) {
            existingUrls.add(key);
            extraLinks.push({ id: `${Date.now()}_${extraLinks.length}_s`, title: s.label || 'Social', url: s.url });
          }
        }
      }

      for (const l of imported.links || []) {
        const key = String(l.url || '').trim().toLowerCase().replace(/\/+$/, '');
        if (!key || existingUrls.has(key)) continue;
        existingUrls.add(key);
        extraLinks.push({ id: `${Date.now()}_${extraLinks.length}_l`, title: l.title || 'Link', url: l.url });
      }

      next.custom_links = [...(prev.custom_links || []), ...extraLinks];
      return next;
    });
  };

  const avgRating = useMemo(() => {
    const rated = reviews.filter((r) => r.rating != null && !Number.isNaN(Number(r.rating)));
    if (!rated.length) return null;
    const sum = rated.reduce((acc, r) => acc + Number(r.rating), 0);
    return (sum / rated.length).toFixed(1);
  }, [reviews]);

  const normalizedReviews = useMemo(
    () =>
      reviews.map((r) => ({
        ...r,
        film: r.film || r.films || null,
        play: r.play || r.plays || null,
      })),
    [reviews],
  );

  if (loading) {
    return (
      <main className="min-h-screen bg-bg px-4 pb-20 pt-28">
        <div className="mx-auto max-w-7xl animate-pulse space-y-6">
          <div className="h-28 rounded-3xl bg-surface-2" />
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="h-64 rounded-2xl bg-surface-2 lg:col-span-7" />
            <div className="h-64 rounded-2xl bg-surface-2 lg:col-span-5" />
          </div>
          <div className="h-56 rounded-2xl bg-surface-2" />
        </div>
      </main>
    );
  }

  // Unconnected / Fresh Critic State
  if (!critic) {
    return (
      <main className="relative min-h-screen bg-bg text-text-primary px-4 pb-20 pt-28">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(circle_at_80%_0%,rgba(255,83,31,.09),transparent_45%)]" />
        <div className="relative mx-auto max-w-2xl rounded-3xl border border-border bg-surface p-7 sm:p-10 text-center space-y-6 shadow-xl">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand/10 text-brand">
            <Icon icon="solar:pen-new-square-bold" width="28" />
          </div>

          <div className="space-y-2">
            <span className="inline-block rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-brand">
              MuviDB Critics Studio
            </span>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
              Launch Your Critic Desk
            </h1>
            <p className="text-sm text-text-muted max-w-lg mx-auto leading-relaxed">
              Publish reviews directly on film &amp; stage pages with zero editorial gatekeeping, launch your own press services shop for producers &amp; studios, and claim your Flagship or Emerging badge.
            </p>
          </div>

          {claim?.status === 'pending' && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-left space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                  <Icon icon="solar:clock-circle-bold" width="16" />
                  Verification pending for {claim.critics?.name || 'your critic profile'}
                </span>
                <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-surface-2 text-amber-300 border border-border">
                  {claim.verification_code}
                </span>
              </div>
              <p className="text-xs text-text-secondary">
                Message <strong className="text-text-primary">@muvidb_</strong> on Instagram with your code{' '}
                <code className="text-amber-400 font-bold">{claim.verification_code}</code> so our team can approve and assign your Flagship or Emerging Critic badge.
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <Link
              to="/claim/critic?mode=create"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand hover:brightness-110 text-black font-black text-sm px-6 py-3.5 transition"
            >
              <Icon icon="solar:add-circle-bold" width="18" />
              <span>Create Emerging Critic Studio</span>
            </Link>
            <Link
              to="/claim/critic"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 hover:border-brand/40 text-text-primary font-bold text-sm px-6 py-3.5 transition"
            >
              <Icon icon="solar:magnifer-linear" width="18" />
              <span>Find &amp; claim my existing page</span>
            </Link>
          </div>

          {profile?.account_type === 'professional' && (
            <div className="pt-2">
              <Link to="/pro-dashboard" className="text-xs text-text-muted hover:text-text-primary underline">
                Switch back to Filmmaker / Talent Pro Studio
              </Link>
            </div>
          )}
        </div>
      </main>
    );
  }

  const tierLabel = critic.tier === 'flagship' ? 'Flagship Critic' : 'Emerging Critic';
  const coverage = classifyCriticCoverage({
    beats: form.beats?.length ? form.beats : critic.beats,
    reviews: normalizedReviews,
    title: critic.title,
    bio: critic.bio,
  });
  const coverageLabel = getCriticCoverageLabel(coverage.coverageType);
  const ratingScale = inferRatingScale(reviews);
  const activePreviewTheme = DESK_THEMES.find((t) => t.id === (form.desk_theme || 'heritage')) || DESK_THEMES[0];

  const SIDE_NAV_SECTIONS = [
    {
      category: 'Studio',
      items: [
        { id: 'overview', label: 'Overview', icon: 'solar:home-smile-angle-bold' },
        { id: 'reviews', label: 'Publish & Reviews', icon: 'solar:pen-new-square-bold', count: reviews.length },
        {
          id: 'creator_link',
          label: 'Creator Link',
          icon: 'solar:link-circle-bold',
          badge: isCreatorLinkPublished ? 'LIVE' : 'DRAFT',
        },
        { id: 'shop', label: 'Press Shop', icon: 'solar:shop-bold', count: form.services.length },
      ],
    },
    {
      category: 'Identity',
      items: [
        { id: 'profile', label: 'Bio, Avatar & Socials', icon: 'solar:user-id-bold', count: form.beats.length },
      ],
    },
  ];

  const ALL_MOBILE_TABS = SIDE_NAV_SECTIONS.flatMap((s) => s.items);

  return (
    <main className="relative min-h-screen bg-bg text-text-primary">
      {/* Cinematic Ambient Glow (Matches ProDashboard) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(circle_at_80%_0%,rgba(255,83,31,.09),transparent_45%),radial-gradient(circle_at_20%_20%,rgba(255,255,255,.02),transparent_35%)]" />

      <div className="relative mx-auto flex max-w-7xl gap-8 px-4 sm:px-6 pt-[80px] pb-20">
        {/* Desktop Side Navigation Rail (Flat Notion-style rail matching ProDashboard) */}
        <aside className="hidden lg:flex w-56 xl:w-60 shrink-0 flex-col sticky top-24 self-start border-r border-hairline pr-5 space-y-6">
          <nav className="space-y-6">
            {SIDE_NAV_SECTIONS.map((section) => (
              <div key={section.category} className="space-y-1">
                <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  {section.category}
                </p>
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`group flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] transition cursor-pointer ${
                          isActive
                            ? 'bg-surface-2 text-text-primary font-semibold'
                            : 'text-text-secondary hover:bg-surface-2/60 hover:text-text-primary font-medium'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            icon={item.icon}
                            width="16"
                            className={isActive ? 'text-brand' : 'text-text-muted group-hover:text-text-primary'}
                          />
                          <span className="truncate">{item.label}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.count !== undefined && (
                            <span
                              className={`grid min-w-[20px] place-items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                                isActive ? 'bg-brand/15 text-brand' : 'bg-surface-2 text-text-muted'
                              }`}
                            >
                              {item.count}
                            </span>
                          )}
                          {item.badge && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                item.badge === 'LIVE'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : isActive
                                    ? 'bg-brand/15 text-brand'
                                    : 'bg-surface-2 text-text-muted'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Quick Rail Links */}
          <div className="border-t border-hairline pt-4 space-y-1.5 text-xs">
            {critic.slug && (
              <Link
                to={`/critics/${critic.slug}`}
                className="flex items-center justify-between rounded-lg px-2.5 py-2 text-text-secondary hover:bg-surface-2 hover:text-text-primary transition"
              >
                <span>Public Archive</span>
                <Icon icon="solar:arrow-right-up-linear" width="14" />
              </Link>
            )}
            {profile?.account_type === 'professional' && (
              <Link
                to="/pro-dashboard"
                className="flex items-center justify-between rounded-lg px-2.5 py-2 text-text-secondary hover:bg-surface-2 hover:text-text-primary transition"
              >
                <span>Filmmaker Pro Studio</span>
                <Icon icon="solar:alt-arrow-right-linear" width="14" />
              </Link>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="min-w-0 flex-1 space-y-6">
          {/* Top Control Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-brand">MuviDB Critic Studio</div>
              <h1 className="font-heading text-xl font-bold tracking-tight text-text-primary truncate">
                {TAB_TITLES[activeTab] || 'Critic Studio'}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isCreatorLinkPublished && creatorPath ? (
                <>
                  <button
                    type="button"
                    onClick={copyCreatorLink}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-text-primary hover:border-brand/40 transition cursor-pointer"
                  >
                    <Icon icon="solar:copy-linear" width="15" />
                    <span>Copy Creator Link</span>
                  </button>
                  <Link
                    to={creatorPath}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand hover:brightness-110 text-black px-4 py-2 text-xs font-black transition"
                  >
                    <Icon icon="solar:eye-bold" width="15" />
                    <span>View Creator Link</span>
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('creator_link')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand hover:brightness-110 text-black px-4 py-2 text-xs font-black transition cursor-pointer"
                >
                  <Icon icon="solar:link-circle-bold" width="15" />
                  <span>Customize &amp; Publish Creator Link</span>
                </button>
              )}
              {critic.slug && (
                <Link
                  to={`/critics/${critic.slug}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-semibold text-text-primary hover:border-brand/40 transition"
                >
                  <span>Archive Page</span>
                  <Icon icon="solar:arrow-right-up-linear" width="14" />
                </Link>
              )}
            </div>
          </div>

          {/* Mobile Segmented Capsule Navigation */}
          <div className="lg:hidden sticky top-20 z-30">
            <nav
              className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-surface/95 p-1.5 shadow-xl backdrop-blur-xl no-scrollbar"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {ALL_MOBILE_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`group relative flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-brand text-black shadow-sm'
                        : 'text-text-muted hover:bg-surface-2 hover:text-text-primary'
                    }`}
                  >
                    <Icon icon={tab.icon} width="16" className={isActive ? 'text-black' : 'text-text-muted group-hover:text-text-primary'} />
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={`grid min-w-[18px] place-items-center rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                          isActive ? 'bg-black/15 text-black' : 'bg-surface-2 text-text-muted'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Pending verification callout */}
          {claim?.status === 'pending' && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-text-primary">
                <strong className="text-amber-400">Badge verification pending:</strong> DM{' '}
                <code className="font-mono font-bold text-amber-400">@muvidb_</code> with code{' '}
                <code className="font-mono font-bold text-amber-400">{claim.verification_code}</code> — you can keep publishing reviews immediately while we review your badge tier!
              </div>
              <Link
                to={`/claim/critic?critic=${encodeURIComponent(critic.slug || critic.id)}`}
                className="text-xs font-bold text-amber-400 hover:underline shrink-0"
              >
                Re-open DM instructions
              </Link>
            </div>
          )}

          {/* TAB 0: OVERVIEW (ProDashboard-Aligned Notion Workspace Home) */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Calm Greeting Row */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
                    Welcome back, {(critic.name || 'Critic').split(' ')[0]}
                  </h2>
                  <p className="mt-1 text-sm text-text-muted">
                    Manage your published reviews, Press Shop packages, and public Critic Creator Link.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                      critic.tier === 'flagship'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                        : 'border-sky-500/30 bg-sky-500/10 text-sky-400'
                    }`}
                  >
                    <Icon icon={critic.tier === 'flagship' ? 'solar:crown-bold' : 'solar:bolt-bold'} width="13" />
                    <span>{tierLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 font-medium text-text-secondary">
                    <Icon icon={coverage.isStageFocused ? 'solar:masks-bold' : 'solar:clapperboard-bold'} width="13" className="text-brand" />
                    <span>{coverageLabel}</span>
                  </span>
                  {critic.is_verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-400">
                      <Icon icon="solar:verified-check-bold" width="13" />
                      <span>Verified</span>
                    </span>
                  ) : (
                    <Link
                      to={`/claim/critic?critic=${encodeURIComponent(critic.slug || critic.id)}`}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2.5 py-1 font-semibold text-text-muted hover:text-brand"
                    >
                      <Icon icon="solar:shield-check-bold" width="13" />
                      <span>Verify badge</span>
                    </Link>
                  )}
                </div>
              </div>

              {/* 2-Column Bento: Recent Reviews (Warm Tint) + Editorial Identity Card */}
              <div className="grid gap-4 lg:grid-cols-12">
                {/* Left: Recent Published Reviews */}
                <div className="lg:col-span-7 rounded-2xl border border-brand/20 bg-brand/[0.04] p-5">
                  <div className="flex items-center justify-between mb-3.5">
                    <div className="flex items-center gap-2">
                      <Icon icon="solar:document-text-bold" width="16" className="text-brand" />
                      <h3 className="text-sm font-bold text-text-primary">Recent Reviews</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reviews')}
                      className="text-xs font-semibold text-brand hover:underline cursor-pointer"
                    >
                      Manage all ({reviews.length})
                    </button>
                  </div>

                  {normalizedReviews.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface/50 p-6 text-center">
                      <p className="text-xs text-text-muted">No reviews published on your desk yet.</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('reviews')}
                        className="mt-3 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-black cursor-pointer"
                      >
                        Publish Your First Review
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {normalizedReviews.slice(0, 4).map((rev) => {
                        const targetInfo = getReviewTarget(rev);
                        const target = targetInfo.target;
                        const scoreLabel = formatScaleRating(rev.rating, ratingScale);
                        return (
                          <div
                            key={rev.id}
                            className="flex items-center justify-between gap-3 rounded-xl bg-surface/80 px-3 py-2.5 border border-hairline hover:border-brand/30 transition"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={target.poster_url || '/images/film-placeholder.webp'}
                                alt={target.title || 'Title'}
                                className="h-10 w-7 rounded object-cover shrink-0 border border-border bg-black/30"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-text-primary">
                                  {target.title || 'Reviewed Title'}
                                  {target.year ? ` (${target.year})` : ''}
                                </p>
                                <p className="truncate text-[11px] text-text-muted italic">
                                  &ldquo;{rev.quote}&rdquo;
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {scoreLabel && (
                                <span className="rounded-md bg-brand/15 px-2 py-0.5 font-mono text-[11px] font-bold text-brand">
                                  {scoreLabel}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => startEditReview(rev)}
                                className="rounded-md border border-border bg-surface-2 px-2 py-1 text-[10px] font-semibold text-text-secondary hover:text-text-primary cursor-pointer"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right: Compact Editorial Identity Card */}
                <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-border bg-surface p-5">
                  <div>
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        className="group relative shrink-0 cursor-pointer"
                        title="Change Avatar"
                      >
                        {critic.avatar_url ? (
                          <img
                            src={critic.avatar_url}
                            alt={critic.name}
                            className="h-14 w-14 rounded-xl border border-border object-cover"
                          />
                        ) : (
                          <div className="grid h-14 w-14 place-items-center rounded-xl border border-border bg-surface-2 text-lg font-black text-brand">
                            {(critic.name || 'C').slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/70 opacity-0 transition group-hover:opacity-100">
                          <Icon icon="solar:camera-bold" width="16" className="text-brand" />
                        </span>
                      </button>

                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-text-primary">{critic.name}</h3>
                        <p className="truncate text-xs font-medium text-brand">
                          {critic.title || `${coverageLabel} Critic`}
                        </p>
                        {critic.publication && (
                          <p className="mt-0.5 truncate text-[11px] text-text-muted">{critic.publication}</p>
                        )}
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-text-muted line-clamp-2">
                      {critic.bio || 'Add an editorial biography and coverage beats so readers and producers can discover your work.'}
                    </p>
                  </div>

                  <div className="mt-4 pt-4 border-t border-hairline space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-text-muted">Public Creator Link</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          isCreatorLinkPublished
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-surface-2 text-text-muted'
                        }`}
                      >
                        {isCreatorLinkPublished ? `LIVE · /critic/@${critic.slug}` : 'Not published yet'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        className="rounded-xl border border-border bg-surface-2 py-2 text-xs font-semibold text-text-primary transition hover:border-brand/40 cursor-pointer"
                      >
                        Edit Bio
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('shop')}
                        className="rounded-xl border border-border bg-surface-2 py-2 text-xs font-semibold text-text-primary transition hover:border-brand/40 cursor-pointer"
                      >
                        Press Shop
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('creator_link')}
                        className="rounded-xl bg-brand py-2 text-xs font-black text-black transition hover:brightness-110 cursor-pointer"
                      >
                        Creator Link
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Studio Summary Strip (Notion-style divided list matching ProDashboard) */}
              <div className="rounded-2xl border border-border bg-surface overflow-hidden">
                <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <Icon icon="solar:checklist-minimalistic-linear" width="16" className="text-text-muted" />
                    <h3 className="text-sm font-bold text-text-primary">Studio Summary</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetComposer();
                      setActiveTab('reviews');
                    }}
                    className="rounded-lg border border-border bg-surface-2 px-3 py-1 text-xs font-semibold text-text-primary hover:border-brand/40 transition cursor-pointer"
                  >
                    + Publish Review
                  </button>
                </div>

                <div className="divide-y divide-hairline">
                  {[
                    {
                      dot: 'bg-brand',
                      title: 'Published Critiques',
                      meta: `${coverage.filmCount} film · ${coverage.playCount} stage play reviews`,
                      pill: `${reviews.length} reviews`,
                      pillColor: 'bg-brand/15 text-brand',
                      tab: 'reviews',
                    },
                    {
                      dot: 'bg-amber-400',
                      title: 'Average Critic Score',
                      meta: avgRating ? `Detected ${ratingScale}-point grading scale` : 'Score titles to build an average',
                      pill: avgRating ? `${avgRating}/${ratingScale}` : 'Unscored',
                      pillColor: 'bg-amber-500/15 text-amber-400',
                      tab: 'reviews',
                    },
                    {
                      dot: 'bg-emerald-400',
                      title: 'Press & Coverage Shop',
                      meta: 'Commissioned reviews, press junkets & paid features',
                      pill: `${form.services.length} services`,
                      pillColor: 'bg-emerald-500/15 text-emerald-400',
                      tab: 'shop',
                    },
                    {
                      dot: 'bg-sky-400',
                      title: 'Editorial Beats & Profile',
                      meta: form.beats.length ? form.beats.slice(0, 3).join(' · ') : 'Select the cinema & stage beats you cover',
                      pill: `${form.beats.length} beats`,
                      pillColor: 'bg-sky-500/15 text-sky-400',
                      tab: 'profile',
                    },
                  ].map((row) => (
                    <button
                      key={row.title}
                      type="button"
                      onClick={() => setActiveTab(row.tab)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-surface-2/50 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`h-2 w-2 rounded-full shrink-0 ${row.dot}`} />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-text-primary">{row.title}</p>
                          <p className="truncate text-[11px] text-text-muted">{row.meta}</p>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${row.pillColor}`}>
                        {row.pill}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: Publish & Manage Reviews */}
          {activeTab === 'reviews' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Composer */}
              <form
                onSubmit={handlePublishReview}
                className="lg:col-span-5 rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-text-primary">
                      {editingReviewId ? 'Edit Published Review' : 'Publish a New Review'}
                    </h2>
                    <p className="text-[11px] text-text-muted">
                      Goes live immediately — no editorial gatekeeping.
                    </p>
                  </div>
                  {editingReviewId && (
                    <button
                      type="button"
                      onClick={resetComposer}
                      className="text-xs text-text-muted hover:text-text-primary underline cursor-pointer"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>

                {/* Film / Play Search */}
                {!selectedTitle ? (
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-text-secondary">
                      Search film or stage play
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={titleQuery}
                        onChange={(e) => setTitleQuery(e.target.value)}
                        placeholder="e.g. Anikulapo, Jagun Jagun, King of Boys..."
                        className={`${fieldClass} pr-9`}
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted">
                        {titleSearching ? (
                          <Icon icon="svg-spinners:ring-resize" width="16" className="text-brand" />
                        ) : (
                          <Icon icon="solar:magnifer-linear" width="16" />
                        )}
                      </div>
                    </div>

                    {titleSearching && (
                      <div className="space-y-2 pt-1">
                        <div className="h-12 rounded-xl bg-surface-2 animate-pulse" />
                        <div className="h-12 rounded-xl bg-surface-2 animate-pulse" />
                      </div>
                    )}

                    {!titleSearching && titleQuery.trim().length >= 2 && titleResults.length === 0 && (
                      <p className="text-xs text-text-muted rounded-xl border border-border bg-surface-2/60 p-3">
                        No matching film or play found yet.{' '}
                        <Link to="/submit-film" className="text-brand underline font-semibold">
                          Add the title first
                        </Link>{' '}
                        if it&apos;s missing from MuviDB.
                      </p>
                    )}

                    {titleResults.length > 0 && (
                      <div className="max-h-60 overflow-y-auto space-y-1.5 rounded-xl border border-border bg-surface-2 p-1.5">
                        {titleResults.map((item) => (
                          <button
                            key={`${item.kind}-${item.id}`}
                            type="button"
                            onClick={() => {
                              setSelectedTitle(item);
                              setTitleResults([]);
                              setTitleQuery('');
                            }}
                            className="w-full flex items-center gap-3 rounded-lg p-2 text-left hover:bg-surface transition cursor-pointer"
                          >
                            <div className="w-9 h-12 rounded bg-black/30 overflow-hidden shrink-0 border border-border">
                              {item.poster_url && (
                                <img src={item.poster_url} alt={item.title} className="w-full h-full object-cover" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-text-primary truncate">{item.title}</p>
                              <p className="text-[11px] text-text-muted">
                                {item.kind === 'play' ? 'Stage Play' : 'Film'} {item.year ? `· ${item.year}` : ''}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-3 rounded-xl border border-brand/30 bg-brand/10 p-3">
                    <div className="w-10 h-14 rounded-lg overflow-hidden bg-black/30 shrink-0 border border-border">
                      {selectedTitle.poster_url && (
                        <img src={selectedTitle.poster_url} alt={selectedTitle.title} className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-text-primary truncate">{selectedTitle.title}</p>
                      <p className="text-[11px] text-brand font-semibold">
                        {selectedTitle.kind === 'play' ? 'Stage Play' : 'Film'} {selectedTitle.year ? `(${selectedTitle.year})` : ''}
                      </p>
                    </div>
                    {!editingReviewId && (
                      <button
                        type="button"
                        onClick={() => setSelectedTitle(null)}
                        className="text-xs text-text-muted hover:text-text-primary underline cursor-pointer"
                      >
                        Change
                      </button>
                    )}
                  </div>
                )}

                {/* Score & Format */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">
                      Score (0 – 10 or /5)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.5"
                      value={rating}
                      onChange={(e) => setRating(e.target.value)}
                      placeholder="e.g. 4.0 or 8.5"
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">
                      Format
                    </label>
                    <select
                      value={reviewType}
                      onChange={(e) => setReviewType(e.target.value)}
                      className={fieldClass}
                    >
                      {REVIEW_TYPES.map((rt) => (
                        <option key={rt.value} value={rt.value}>
                          {rt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Verdict Quote */}
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">
                    Your Critique / Pull Quote *
                  </label>
                  <textarea
                    rows={4}
                    value={quote}
                    onChange={(e) => setQuote(e.target.value)}
                    placeholder="Share your honest take — pacing, performances, cinematography, or what worked on stage..."
                    className={fieldClass}
                  />
                </div>

                {/* Video Critique Upload OR Full Article Link */}
                {reviewType === 'video' ? (
                  <MediaUploadField
                    label="Video Essay / Critique (Optional)"
                    value={reviewUrl}
                    onChange={setReviewUrl}
                    accept="video"
                    scope="critic-videos"
                    previewVariant="video"
                    onUploadingChange={setUploadingMedia}
                    placeholder="https://youtube.com/... or upload MP4/MOV"
                  />
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">
                      Full Article / Thread URL (optional)
                    </label>
                    <input
                      type="url"
                      value={reviewUrl}
                      onChange={(e) => setReviewUrl(e.target.value)}
                      placeholder="https://substack.com/... or publication URL"
                      className={fieldClass}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={publishing || uploadingMedia}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand hover:brightness-110 disabled:opacity-50 text-black font-black text-sm py-3 transition cursor-pointer"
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
                  <h2 className="text-base font-bold text-text-primary">Your Published Reviews ({reviews.length})</h2>
                  <span className="text-[11px] text-text-muted">Appears on film &amp; stage pages &amp; your Critic Desk</span>
                </div>

                {normalizedReviews.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border bg-surface/50 p-10 text-center space-y-2">
                    <Icon icon="solar:document-add-linear" width="32" className="mx-auto text-text-muted" />
                    <p className="text-sm font-bold text-text-primary">No reviews published yet</p>
                    <p className="text-xs text-text-muted max-w-sm mx-auto">
                      Pick any film or stage play on the left to publish your first critique directly to MuviDB.
                    </p>
                  </div>
                ) : (
                  normalizedReviews.map((rev) => {
                    const targetInfo = getReviewTarget(rev);
                    const target = targetInfo.target;
                    const targetHref = targetInfo.href;
                    const formattedRating = formatScaleRating(rev.rating, ratingScale);
                    return (
                      <article
                        key={rev.id}
                        className="rounded-2xl border border-border bg-surface p-4 flex items-start gap-3.5 hover:border-brand/30 transition"
                      >
                        <div className="w-12 h-16 rounded-lg overflow-hidden border border-border bg-black/30 shrink-0">
                          {target?.poster_url && (
                            <img src={target.poster_url} alt={target.title} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              {targetHref ? (
                                <Link to={targetHref} className="text-sm font-bold text-text-primary hover:text-brand">
                                  {target?.title} {target?.year ? `(${target.year})` : ''}
                                </Link>
                              ) : (
                                <span className="text-sm font-bold text-text-primary">{target?.title || 'Reviewed Title'}</span>
                              )}
                              <p className="text-[11px] text-text-muted capitalize">
                                {targetInfo.kindLabel} · {rev.review_type || 'article'}
                                {rev.created_at ? ` · ${new Date(rev.created_at).toLocaleDateString()}` : ''}
                              </p>
                            </div>
                            {formattedRating && (
                              <span className="rounded-lg bg-brand/15 border border-brand/30 px-2 py-0.5 font-mono text-xs font-black text-brand shrink-0">
                                {formattedRating}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-text-secondary leading-relaxed italic font-serif">
                            &ldquo;{rev.quote}&rdquo;
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            {rev.review_url ? (
                              <a
                                href={rev.review_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline"
                              >
                                <span>Open Attached Review</span>
                                <Icon icon="solar:arrow-right-up-linear" width="12" />
                              </a>
                            ) : (
                              <span className="text-[11px] text-text-muted">Direct MuviDB Critique</span>
                            )}
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => startEditReview(rev)}
                                className="text-[11px] font-bold text-text-secondary hover:text-text-primary cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === rev.id}
                                onClick={() => handleDeleteReview(rev)}
                                className="text-[11px] font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
                              >
                                {deletingId === rev.id ? 'Removing...' : 'Delete'}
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

          {/* TAB 2: Creator Link Builder (With Live Mobile Phone Preview) */}
          {activeTab === 'creator_link' && (
            <form
              onSubmit={(e) => handleSaveProfile(e, { creator_link_published: true })}
              className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
            >
              <div className="xl:col-span-7 rounded-2xl border border-border bg-surface p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-text-primary">
                      {isCreatorLinkPublished ? 'Customize Your Critic Creator Link' : 'Create Your Critic Creator Link'}
                    </h2>
                    <p className="text-xs text-text-muted mt-0.5">
                      Pick your custom handle and editorial skin — opens as a standalone mobile press page.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBioImport(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-brand/35 bg-brand/10 px-3.5 py-2 text-xs font-bold text-brand hover:bg-brand/15 cursor-pointer"
                    >
                      <Icon icon="solar:import-bold" width="14" />
                      <span>Import from Linktree</span>
                    </button>
                    {isCreatorLinkPublished && creatorPath && (
                      <Link
                        to={creatorPath}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary hover:border-brand/40"
                      >
                        <span>Open Live Link</span>
                        <Icon icon="solar:arrow-right-up-linear" width="14" />
                      </Link>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">Custom Handle *</label>
                    <div className="flex items-center rounded-xl border border-border bg-surface-2 overflow-hidden">
                      <span className="px-3 text-xs font-mono text-text-muted border-r border-border">muvidb.com/critic/@</span>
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
                        className="w-full bg-transparent px-3 py-2.5 text-sm text-text-primary focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">Masthead Headline / Tagline</label>
                    <input
                      type="text"
                      value={form.tagline}
                      onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                      placeholder="Sharp Nollywood cinema reviews & festival dispatches"
                      className={fieldClass}
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-text-secondary">Select Theme Skin</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {DESK_THEMES.map((theme) => {
                      const selected = (form.desk_theme || 'heritage') === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, desk_theme: theme.id }))}
                          className={`rounded-2xl border overflow-hidden text-left transition cursor-pointer ${
                            selected ? 'border-brand ring-2 ring-brand/40' : 'border-border hover:border-brand/40'
                          }`}
                        >
                          <div className="h-14 w-full bg-zinc-900 relative overflow-hidden">
                            <img src={theme.preview} alt={theme.name} className="w-full h-full object-cover opacity-80" />
                            <span
                              className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 rounded-full border border-white/50"
                              style={{ backgroundColor: theme.accent }}
                            />
                          </div>
                          <div className="p-2.5 bg-surface-2">
                            <p className="text-[11px] font-bold text-text-primary truncate">{theme.name}</p>
                            <p className="text-[10px] text-text-muted truncate">{theme.tag}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-text-secondary">Featured Links (Substack, Podcast, Press Kit)</label>
                    <button
                      type="button"
                      onClick={addCustomLink}
                      className="text-xs font-bold text-brand hover:underline cursor-pointer"
                    >
                      + Add Link
                    </button>
                  </div>
                  {form.custom_links.length === 0 ? (
                    <p className="text-[11px] text-text-muted">Optional: add external review newsletters, podcasts, or media kits.</p>
                  ) : (
                    form.custom_links.map((lnk, idx) => (
                      <div key={lnk.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={lnk.title}
                          onChange={(e) => updateCustomLink(idx, 'title', e.target.value)}
                          placeholder="Link title"
                          className="sm:col-span-5 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                        />
                        <input
                          type="url"
                          value={lnk.url}
                          onChange={(e) => updateCustomLink(idx, 'url', e.target.value)}
                          placeholder="https://..."
                          className="sm:col-span-6 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                        />
                        <button
                          type="button"
                          onClick={() => removeCustomLink(idx)}
                          className="sm:col-span-1 text-xs text-rose-400 hover:text-rose-300 font-bold cursor-pointer"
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
                    className="inline-flex items-center gap-2 rounded-xl bg-brand hover:brightness-110 disabled:opacity-50 text-black font-black text-xs px-6 py-3 transition cursor-pointer"
                  >
                    <Icon icon="solar:rocket-2-bold" width="16" />
                    <span>
                      {savingProfile
                        ? 'Publishing...'
                        : isCreatorLinkPublished
                          ? 'Save & Update Creator Link'
                          : 'Create & Publish Creator Link'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Right: Live Mobile Card Preview */}
              <div className="xl:col-span-5 flex flex-col items-center">
                <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">
                  Live Creator Link Preview
                </p>
                <div
                  className="w-full max-w-[330px] rounded-[34px] border border-white/15 p-4 text-white shadow-2xl space-y-3.5 relative overflow-hidden"
                  style={{ backgroundColor: activePreviewTheme.hexBg }}
                >
                  <div
                    className="rounded-2xl border p-4 space-y-2.5"
                    style={{
                      backgroundColor: activePreviewTheme.cardBg,
                      borderColor: `${activePreviewTheme.accent}40`,
                    }}
                  >
                    <div className="flex items-center gap-3">
                      {form.avatar_url ? (
                        <img
                          src={form.avatar_url}
                          alt={form.name}
                          className="w-12 h-12 rounded-xl object-cover border border-white/20 shrink-0"
                        />
                      ) : (
                        <div className="grid w-12 h-12 rounded-xl border border-white/20 bg-white/5 place-items-center text-sm font-black shrink-0">
                          {(form.name || 'C').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <span
                          className="inline-block rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider mb-0.5"
                          style={{ backgroundColor: `${activePreviewTheme.accent}22`, color: activePreviewTheme.accent }}
                        >
                          {tierLabel}
                        </span>
                        <h4 className="text-sm font-black truncate">{form.name || critic.name}</h4>
                        <p className="text-[11px] text-zinc-400 truncate">{form.title || `${coverageLabel} Critic`}</p>
                      </div>
                    </div>
                    {(form.tagline || form.bio) && (
                      <p
                        className="text-[11px] text-zinc-300 italic font-serif pl-2.5 border-l-2 line-clamp-2"
                        style={{ borderColor: activePreviewTheme.accent }}
                      >
                        {form.tagline || form.bio}
                      </p>
                    )}
                  </div>

                  <div className={`grid ${form.services.length > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-center`}>
                    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2">
                      <span className="text-[9px] font-mono uppercase text-zinc-400 block">Reviews</span>
                      <span className="text-sm font-black font-mono">{reviews.length}</span>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2">
                      <span className="text-[9px] font-mono uppercase text-zinc-400 block">Avg</span>
                      <span className="text-sm font-black font-mono" style={{ color: activePreviewTheme.accent }}>
                        {avgRating ? `${avgRating}/${ratingScale}` : '—'}
                      </span>
                    </div>
                    {form.services.length > 0 && (
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2">
                        <span className="text-[9px] font-mono uppercase text-zinc-400 block">Shop</span>
                        <span className="text-sm font-black font-mono text-emerald-300">{form.services.length}</span>
                      </div>
                    )}
                  </div>

                  <div className="rounded-full border border-white/10 bg-black/50 p-1 flex text-[10px] font-bold">
                    <span
                      className="flex-1 text-center py-1.5 rounded-full text-black"
                      style={{ backgroundColor: activePreviewTheme.accent }}
                    >
                      Reviews ({reviews.length})
                    </span>
                    {form.services.length > 0 && (
                      <span className="flex-1 text-center py-1.5 text-zinc-400">
                        Shop ({form.services.length})
                      </span>
                    )}
                    <span className="flex-1 text-center py-1.5 text-zinc-400">Links</span>
                  </div>

                  {form.custom_links.filter((l) => l.title?.trim()).slice(0, 2).map((lnk, idx) => (
                    <div key={lnk.id || idx} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold flex items-center justify-between">
                      <span className="truncate">{lnk.title}</span>
                      <Icon icon="solar:arrow-right-up-linear" width="13" className="text-zinc-400 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            </form>
          )}

          {/* TAB 3: Press & Services Shop */}
          {activeTab === 'shop' && (
            <form onSubmit={handleSaveProfile} className="space-y-6">
              <div className="rounded-2xl border border-border bg-surface p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-text-primary">Press &amp; Coverage Shop</h2>
                    <p className="text-xs text-text-muted mt-0.5">
                      Let filmmakers, theatre producers, and festivals book you for screenings, opening nights, or commissioned reviews.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addService()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand hover:brightness-110 text-black px-3.5 py-2 text-xs font-black transition cursor-pointer"
                  >
                    <Icon icon="solar:add-circle-bold" width="15" />
                    <span>Add Custom Service</span>
                  </button>
                </div>

                {/* Quick presets */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-text-muted">Quick add:</span>
                  {SERVICE_PRESETS.map((preset) => (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() => addService(preset)}
                      className="rounded-full border border-border bg-surface-2 hover:border-brand/40 px-3 py-1 text-[11px] font-semibold text-text-primary transition cursor-pointer"
                    >
                      + {preset.title.split('&')[0].trim()}
                    </button>
                  ))}
                </div>

                {/* Booking Channels */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">
                      Press Desk / Booking Email
                    </label>
                    <input
                      type="email"
                      value={form.booking_email}
                      onChange={(e) => setForm((p) => ({ ...p, booking_email: e.target.value }))}
                      placeholder="press@yourpublication.com"
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">
                      Booking WhatsApp Number
                    </label>
                    <input
                      type="text"
                      value={form.booking_whatsapp}
                      onChange={(e) => setForm((p) => ({ ...p, booking_whatsapp: e.target.value }))}
                      placeholder="+234 800 000 0000"
                      className={fieldClass}
                    />
                  </div>
                </div>

                {/* Service cards */}
                <div className="space-y-3">
                  {form.services.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-border bg-surface-2/40 p-6 text-center text-xs text-text-muted">
                      No services listed yet. Click a quick preset above or &ldquo;Add Custom Service&rdquo; to set up your shop.
                    </div>
                  ) : (
                    form.services.map((svc, idx) => (
                      <div key={svc.id || idx} className="rounded-2xl border border-border bg-surface-2/60 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono uppercase text-text-muted">Service #{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => removeService(idx)}
                            className="text-xs font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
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
                            className="sm:col-span-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                          />
                          <input
                            type="text"
                            value={svc.price_text}
                            onChange={(e) => updateService(idx, 'price_text', e.target.value)}
                            placeholder="Rate (e.g. ₦75k / Free Press)"
                            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={svc.description}
                            onChange={(e) => updateService(idx, 'description', e.target.value)}
                            placeholder="What filmmakers / producers get..."
                            className="sm:col-span-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text-primary"
                          />
                          <input
                            type="text"
                            value={svc.turnaround}
                            onChange={(e) => updateService(idx, 'turnaround', e.target.value)}
                            placeholder="Turnaround (e.g. 48 hours)"
                            className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text-primary"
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
                    className="inline-flex items-center gap-2 rounded-xl bg-brand hover:brightness-110 disabled:opacity-50 text-black font-black text-xs px-6 py-3 transition cursor-pointer"
                  >
                    {savingProfile ? 'Saving...' : 'Save Press Shop'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 4: Bio, Avatar, Beats & Socials */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="rounded-2xl border border-border bg-surface p-6 space-y-6">
              <div>
                <h2 className="text-base font-bold text-text-primary">Editorial Identity, Avatar &amp; Beats</h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Powers your public archive and Critic Desk at{' '}
                  <code className="text-brand">{creatorPath || '/critic/@handle'}</code>
                </p>
              </div>

              <MediaUploadField
                label="Critic / Publication Avatar"
                value={form.avatar_url}
                onChange={(url) => setForm((p) => ({ ...p, avatar_url: url }))}
                accept="image"
                scope="critic-avatar"
                onUploadingChange={setUploadingMedia}
                placeholder="https://..."
                hint="Upload a portrait or publication logo directly to Cloudflare, or paste an image link."
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Display Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Publication / Channel</label>
                  <input
                    type="text"
                    value={form.publication}
                    onChange={(e) => setForm((p) => ({ ...p, publication: e.target.value }))}
                    placeholder="e.g. Independent, What Kept Me Up, Pulse"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Byline Title</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Film or Theatre Critic"
                    className={fieldClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Editorial Tagline</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                  placeholder="Sharp Nollywood & stage theatre dispatches from Lagos"
                  className={fieldClass}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Editorial Bio</label>
                <textarea
                  rows={3}
                  value={form.bio}
                  onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                  placeholder="Tell producers, directors, and readers what kind of film or theatre you cover..."
                  className={fieldClass}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-2">Coverage Beats</label>
                <div className="flex flex-wrap gap-2">
                  {BEAT_OPTIONS.map((beat) => {
                    const active = form.beats.includes(beat);
                    return (
                      <button
                        key={beat}
                        type="button"
                        onClick={() => toggleBeat(beat)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-brand text-black border-brand'
                            : 'bg-surface-2 text-text-secondary border-border hover:border-brand/40'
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
                  <label className="block text-xs font-bold text-text-secondary mb-1">Instagram URL</label>
                  <input
                    type="url"
                    value={form.instagram_url}
                    onChange={(e) => setForm((p) => ({ ...p, instagram_url: e.target.value }))}
                    placeholder="https://instagram.com/..."
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">X / Twitter URL</label>
                  <input
                    type="url"
                    value={form.twitter_url}
                    onChange={(e) => setForm((p) => ({ ...p, twitter_url: e.target.value }))}
                    placeholder="https://x.com/..."
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">YouTube URL</label>
                  <input
                    type="url"
                    value={form.youtube_url}
                    onChange={(e) => setForm((p) => ({ ...p, youtube_url: e.target.value }))}
                    placeholder="https://youtube.com/@..."
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">TikTok URL</label>
                  <input
                    type="url"
                    value={form.tiktok_url}
                    onChange={(e) => setForm((p) => ({ ...p, tiktok_url: e.target.value }))}
                    placeholder="https://tiktok.com/@..."
                    className={fieldClass}
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile || uploadingMedia}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand hover:brightness-110 disabled:opacity-50 text-black font-black text-xs px-6 py-3 transition cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Editorial Profile'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      <BioLinkImportModal
        isOpen={showBioImport}
        onClose={() => setShowBioImport(false)}
        onApply={handleApplyBioImport}
        mode="critic"
        existing={{
          bio: form.bio,
          avatar: form.avatar_url,
          email: form.booking_email,
          whatsapp: form.booking_whatsapp,
          instagram_url: form.instagram_url,
          twitter_url: form.twitter_url,
          youtube_url: form.youtube_url,
          tiktok_url: form.tiktok_url,
          profile_url: form.profile_url,
          urls: (form.custom_links || []).map((l) => l.url).filter(Boolean),
        }}
      />
    </main>
  );
}
