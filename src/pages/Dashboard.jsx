import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { setWatchlistWatched } from '../hooks/useWatchlist';
import { toast } from 'react-hot-toast';
import FilmCard from '../components/film/FilmCard';
import SkeletonCard from '../components/ui/SkeletonCard';
import WhatsAppOptInModal from '../components/person/WhatsAppOptInModal';
import CastingAlertsFollowModal from '../components/marketplace/CastingAlertsFollowModal';
import AiAssistantTab from '../components/dashboard/AiAssistantTab';
import { validateWhatsAppPhone } from '../lib/formValidation';

function canMutateReview(createdAt) {
  if (!createdAt) return false;
  return Date.now() - new Date(createdAt).getTime() < 5 * 60 * 1000;
}

function StarRating({ rating, onChange, editable = false }) {
  const value = Number(rating) || 0;
  const stars = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <div
      className="inline-flex items-center gap-0.5 flex-wrap"
      role={editable ? 'radiogroup' : 'img'}
      aria-label={`Rating ${value} of 10`}
    >
      {stars.map((n) => {
        const filled = n <= value;
        const className = `text-[13px] leading-none transition-colors ${
          filled ? 'text-brand' : 'text-border'
        }${editable ? ' hover:text-brand/70' : ''}`;
        if (!editable) {
          return (
            <span key={n} className={className} aria-hidden="true">
              ★
            </span>
          );
        }
        return (
          <button
            key={n}
            type="button"
            onClick={() => onChange?.(n)}
            className={className}
            aria-label={`${n} of 10`}
          >
            ★
          </button>
        );
      })}
      <span className="ml-2 text-[11px] font-semibold text-text-muted tabular-nums">{value}/10</span>
    </div>
  );
}

function SectionHeader({ title, subtitle, action }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-border/70">
      <div className="space-y-1.5 min-w-0">
        <h2 className="font-heading text-3xl md:text-[2.35rem] font-bold text-text-primary tracking-tight leading-none">
          {title}
        </h2>
        {subtitle && <p className="text-sm text-text-muted leading-relaxed">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

function EmptyState({ icon, title, body, cta, to }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-20 px-6">
      <div className="w-14 h-14 rounded-2xl bg-brand/8 text-brand flex items-center justify-center mb-6">
        <Icon icon={icon} className="text-2xl" />
      </div>
      <h3 className="font-heading font-bold text-xl text-text-primary tracking-tight mb-2">{title}</h3>
      <p className="text-sm text-text-muted max-w-sm mb-8 leading-relaxed">{body}</p>
      {cta && to && (
        <Link
          to={to}
          className="inline-flex items-center gap-2 bg-brand text-white px-6 py-3 rounded-lg text-xs font-bold hover:bg-brand/90 transition-colors"
        >
          {cta}
          <Icon icon="solar:arrow-right-linear" className="text-base" />
        </Link>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { user, refreshUserProfile, updatePassword } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'watchlist');
  const [loading, setLoading] = useState(true);

  const [watchlist, setWatchlist] = useState([]);
  const [watchFilter, setWatchFilter] = useState('all');
  const [following, setFollowing] = useState([]);
  const [followFilms, setFollowFilms] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [professionalClaim, setProfessionalClaim] = useState(null);
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [editBody, setEditBody] = useState('');
  const [editRating, setEditRating] = useState(0);
  const [expandedReviewId, setExpandedReviewId] = useState(null);
  const [savingReview, setSavingReview] = useState(false);

  // Settings profile form state
  const [displayName, setDisplayName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  // Fan Artist Follow & Release Alerts banner state
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [showCastingAlertsModal, setShowCastingAlertsModal] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem('muvidb_fan_follow_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  const handleDismissBanner = () => {
    try {
      localStorage.setItem('muvidb_fan_follow_banner_dismissed', 'true');
    } catch (e) {
      // ignore
    }
    setBannerDismissed(true);
  };

  useEffect(() => {
    if (user) {
      setDisplayName(user.name || '');
      setWhatsappPhone(user.whatsapp_phone || localStorage.getItem('muvidb_user_whatsapp_phone') || '');
    }
  }, [user]);

  useEffect(() => {
    document.title = 'MuviDB | Dashboard';

    if (user?.role === 'admin' || user?.role === 'admin_limited') {
      navigate('/admin');
      return;
    }

    if (user?.role === 'professional') {
      navigate('/pro-dashboard');
      return;
    }

    if (user?.id) {
      fetchAllData();
    }
  }, [user?.id, user?.role]);

  const fetchFollowStrip = async (personIds) => {
    if (!personIds?.length) {
      setFollowFilms([]);
      return;
    }

    const { data: creditRows, error } = await supabase
      .from('credits')
      .select('film_id, created_at, films(*)')
      .in('person_id', personIds)
      .order('created_at', { ascending: false })
      .limit(48);

    if (error) {
      console.error('Follow strip load failed:', error);
      setFollowFilms([]);
      return;
    }

    const seen = new Set();
    const films = [];
    for (const row of creditRows || []) {
      const film = row.films;
      if (!film?.id || seen.has(film.id)) continue;
      seen.add(film.id);
      films.push(film);
      if (films.length >= 12) break;
    }
    setFollowFilms(films);
  };

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const [wlRes, followRes, revRes, claimRes] = await Promise.all([
        supabase
          .from('watchlist')
          .select('film_id, watched, watched_at, added_at, films(*)')
          .eq('user_id', user.id),
        supabase
          .from('follows')
          .select('person_id, followed_at, people(*)')
          .eq('user_id', user.id)
          .order('followed_at', { ascending: false }),
        supabase
          .from('reviews')
          .select('*, films(*)')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase.from('profile_claims')
          .select('id,status,verification_status,verification_code,created_at,people!profile_claims_person_id_fkey(name,slug)')
          .eq('user_id', user.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      setProfessionalClaim(claimRes.data || null);

      if (wlRes.data) {
        const rows = wlRes.data
          .filter((item) => item.films)
          .map((item) => ({
            ...item.films,
            watched: !!item.watched,
            watched_at: item.watched_at,
            added_at: item.added_at,
          }))
          .sort((a, b) => {
            if (a.watched !== b.watched) return a.watched ? 1 : -1;
            return new Date(b.added_at || 0) - new Date(a.added_at || 0);
          });
        setWatchlist(rows);
      }

      let people = (followRes.data || []).map((item) => item.people).filter(Boolean);
      if (people.length === 0 && (followRes.data || []).length > 0) {
        const pids = (followRes.data || []).map((f) => f.person_id).filter(Boolean);
        if (pids.length) {
          const { data: directPeople } = await supabase.from('people').select('*').in('id', pids);
          people = directPeople || [];
        }
      }
      setFollowing(people);
      await fetchFollowStrip(people.map((p) => p.id));

      if (revRes.data) {
        setReviews(
          revRes.data.map((r) => ({
            ...r,
            film: r.films,
          }))
        );
      }
    } catch (err) {
      console.error('Error loading dashboard:', err);
      toast.error('Could not load dashboard');
    } finally {
      setLoading(false);
    }
  };

  const toWatchCount = useMemo(() => watchlist.filter((f) => !f.watched).length, [watchlist]);
  const watchedCount = useMemo(() => watchlist.filter((f) => f.watched).length, [watchlist]);

  const filteredWatchlist = useMemo(() => {
    if (watchFilter === 'to_watch') return watchlist.filter((f) => !f.watched);
    if (watchFilter === 'watched') return watchlist.filter((f) => f.watched);
    return watchlist;
  }, [watchlist, watchFilter]);

  const handleRemoveFromWatchlist = async (film) => {
    const { error } = await supabase
      .from('watchlist')
      .delete()
      .eq('user_id', user.id)
      .eq('film_id', film.id);

    if (!error) {
      setWatchlist((prev) => prev.filter((f) => f.id !== film.id));
      toast.success('Removed from watchlist');
    } else {
      toast.error('Could not remove from watchlist');
    }
  };

  const handleToggleWatched = async (film) => {
    const next = !film.watched;
    setWatchlist((prev) =>
      prev
        .map((f) =>
          f.id === film.id
            ? { ...f, watched: next, watched_at: next ? new Date().toISOString() : null }
            : f
        )
        .sort((a, b) => {
          if (a.watched !== b.watched) return a.watched ? 1 : -1;
          return new Date(b.added_at || 0) - new Date(a.added_at || 0);
        })
    );

    const { error } = await setWatchlistWatched(user.id, film.id, next);
    if (error) {
      setWatchlist((prev) =>
        prev.map((f) =>
          f.id === film.id
            ? { ...f, watched: film.watched, watched_at: film.watched_at }
            : f
        )
      );
      toast.error('Could not update watched status');
      return;
    }
    toast.success(next ? 'Marked as watched' : 'Marked as to watch');
  };

  const handleUnfollow = async (personId) => {
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('user_id', user.id)
      .eq('person_id', personId);

    if (!error) {
      const nextPeople = following.filter((p) => p.id !== personId);
      setFollowing(nextPeople);
      await fetchFollowStrip(nextPeople.map((p) => p.id));
      toast.success('Unfollowed');
    } else {
      toast.error('Could not unfollow');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      toast.error('Display name cannot be empty.');
      return;
    }
    const phoneCheck = validateWhatsAppPhone(whatsappPhone, { required: false });
    if (!phoneCheck.valid) {
      toast.error(phoneCheck.error);
      return;
    }
    const cleanPhone = phoneCheck.formatted;

    setSavingProfile(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/whatsapp?action=update-profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone || null,
          enabled: true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to update profile');
      }

      if (cleanPhone) {
        localStorage.setItem('muvidb_user_whatsapp_phone', data.whatsapp_phone || cleanPhone);
      } else {
        localStorage.removeItem('muvidb_user_whatsapp_phone');
      }

      if (refreshUserProfile) {
        await refreshUserProfile();
      }

      toast.success('Profile and WhatsApp preferences saved!');
    } catch (err) {
      console.error('Save profile error:', err);
      toast.error(err.message || 'Could not save profile changes');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      toast.error('New password must be at least 6 characters');
      return;
    }
    setUpdatingPassword(true);
    try {
      await updatePassword(newPassword);
      toast.success('Password updated successfully!');
      setNewPassword('');
    } catch (err) {
      console.error('Password update error:', err);
      toast.error(err.message || 'Failed to update password');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const startEditReview = (review) => {
    if (!canMutateReview(review.created_at)) {
      toast.error('Reviews can only be edited within 5 minutes of posting');
      return;
    }
    setEditingReviewId(review.id);
    setEditBody(review.body || '');
    setEditRating(Number(review.rating) || 0);
    setExpandedReviewId(review.id);
  };

  const handleSaveReview = async (reviewId) => {
    const review = reviews.find((r) => r.id === reviewId);
    if (!review) return;
    if (!canMutateReview(review.created_at)) {
      toast.error('Reviews can only be edited within 5 minutes of posting');
      setEditingReviewId(null);
      return;
    }

    const rating = Math.min(10, Math.max(1, Number(editRating) || 1));
    const body = (editBody || '').trim();
    if (!body) {
      toast.error('Review text cannot be empty');
      return;
    }

    setSavingReview(true);
    const { error } = await supabase
      .from('reviews')
      .update({ body, rating })
      .eq('id', reviewId)
      .eq('user_id', user.id);

    setSavingReview(false);

    if (error) {
      toast.error(
        error.message?.includes('policy') || error.code === '42501'
          ? 'Reviews can only be edited within 5 minutes of posting'
          : 'Could not save review'
      );
      return;
    }

    setReviews((prev) =>
      prev.map((r) => (r.id === reviewId ? { ...r, body, rating } : r))
    );
    setEditingReviewId(null);
    toast.success('Review updated');
  };

  const handleDeleteReview = async (reviewId) => {
    const review = reviews.find((r) => r.id === reviewId);
    if (review && !canMutateReview(review.created_at)) {
      toast.error('Reviews can only be deleted within 5 minutes of posting');
      return;
    }

    const { error } = await supabase
      .from('reviews')
      .delete()
      .eq('id', reviewId)
      .eq('user_id', user.id);

    if (!error) {
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      toast.success('Review deleted');
    } else {
      toast.error(
        error.message?.includes('policy') || error.code === '42501'
          ? 'Reviews can only be deleted within 5 minutes of posting'
          : 'Could not delete review'
      );
    }
  };

  const firstName = (user?.name || user?.email || 'there').split(' ')[0];

  const tabs = [
    { id: 'watchlist', label: 'Watchlist', icon: 'solar:bookmark-linear', count: watchlist.length },
    { id: 'following', label: 'Following', icon: 'solar:users-group-rounded-linear', count: following.length },
    { id: 'reviews', label: 'Reviews', icon: 'solar:chat-square-like-linear', count: reviews.length },
    { id: 'ai-mcp', label: 'AI & ChatGPT', icon: 'solar:magic-stick-3-linear', badge: 'New' },
    { id: 'settings', label: 'Settings', icon: 'solar:settings-linear' },
  ];

  const filterChips = [
    { id: 'all', label: 'All', count: watchlist.length },
    { id: 'to_watch', label: 'To watch', count: toWatchCount },
    { id: 'watched', label: 'Watched', count: watchedCount },
  ];

  return (
    <div className="min-h-screen bg-bg relative">
      {/* Soft atmosphere — sits under content */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand/[0.07] via-bg to-bg"
      />

      <div className="relative max-w-7xl mx-auto border-x border-border flex pt-[72px] min-h-screen">
        {/* Sidebar */}
        <aside className="hidden md:flex w-64 lg:w-72 border-r border-border flex-col py-6 shrink-0">
          <div className="px-6 mb-8">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-text-muted mb-2">Your library</p>
            <p className="font-heading text-xl font-bold text-text-primary tracking-tight truncate">
              Hi, {firstName}
            </p>
          </div>

          <nav className="space-y-1 px-4" aria-label="Dashboard">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-[13px] font-semibold transition-all duration-200 ${
                    active
                      ? 'bg-brand text-white shadow-md shadow-brand/15'
                      : 'text-text-muted hover:text-text-primary hover:bg-surface-2/60'
                  }`}
                >
                  <Icon icon={tab.icon} className={`text-lg ${active ? 'opacity-100' : 'opacity-70'}`} />
                  <span className="flex-1 text-left">{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        active ? 'bg-white/20 text-white' : 'bg-brand/15 text-brand'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                  {typeof tab.count === 'number' && (
                    <span
                      className={`text-[10px] font-bold tabular-nums min-w-[1.25rem] text-center ${
                        active ? 'text-white/80' : 'text-text-muted/80'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto px-6 pt-8">
            <Link
              to="/browse"
              className="flex items-center gap-2 text-xs font-bold text-text-muted hover:text-brand transition-colors"
            >
              <Icon icon="solar:clapperboard-linear" className="text-base" />
              Browse catalogue
            </Link>
          </div>
        </aside>

        <main className="flex-1 min-w-0 px-4 sm:px-8 md:px-10 lg:px-12 py-5 md:py-6">
          {/* Mobile tabs */}
          <div className="md:hidden sticky top-16 z-20 -mx-4 px-4 mb-8 py-3 bg-bg/90 backdrop-blur-md border-b border-border/80">
            <div
              className="flex gap-1 overflow-x-auto scrollbar-none"
              role="tablist"
              aria-label="Dashboard sections"
            >
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[11px] font-bold transition-all ${
                      active
                        ? 'bg-brand text-white'
                        : 'bg-surface-2/50 text-text-muted border border-border/60'
                    }`}
                  >
                    <Icon icon={tab.icon} className="text-sm" />
                    <span>{tab.label}</span>
                    {tab.badge && (
                      <span
                        className={`text-[8px] font-black uppercase tracking-wider px-1 py-0.5 rounded ${
                          active ? 'bg-white/20 text-white' : 'bg-brand/20 text-brand'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="space-y-10">
              <div className="space-y-3 animate-pulse">
                <div className="h-3 w-24 bg-surface-2 rounded" />
                <div className="h-9 w-56 bg-surface-2 rounded-lg" />
                <div className="h-4 w-40 bg-surface-2 rounded" />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 md:gap-7">
                {[1, 2, 3, 4].map((i) => (
                  <SkeletonCard key={i} />
                ))}
              </div>
            </div>
          ) : (
            <div className="animate-in fade-in duration-500">
              {/* Fan Onboarding & Artist Release Alert Banner */}
              {!bannerDismissed && (
                <div className="relative overflow-hidden rounded-3xl border border-brand/30 bg-gradient-to-br from-brand/15 via-surface to-surface-2 p-6 md:p-8 mb-8 shadow-2xl shadow-brand/10 transition-all">
                  {/* Ambient Glow Effects */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/20 blur-3xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-16 -bottom-16 h-48 w-48 rounded-full bg-emerald-500/10 blur-2xl"
                  />

                  <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="flex items-start gap-4 md:gap-5 max-w-2xl">
                      <div className="w-12 h-12 md:w-16 md:h-16 rounded-2xl bg-brand text-white flex items-center justify-center shrink-0 shadow-lg shadow-brand/20 mt-1">
                        <Icon icon="solar:bell-bing-bold" className="text-2xl md:text-3xl" />
                      </div>
                      <div className="space-y-2 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                            <Icon icon="logos:whatsapp-icon" className="text-xs" />
                            WhatsApp &amp; Fan Alerts
                          </span>
                          <span className="text-xs text-text-muted hidden sm:inline">
                            · Direct to your phone
                          </span>
                        </div>
                        <h2 className="font-heading text-2xl md:text-3xl font-bold text-text-primary tracking-tight leading-tight">
                          Follow your favorite artists &amp; get notified on WhatsApp
                        </h2>
                        <p className="text-sm md:text-base text-text-muted leading-relaxed">
                          Follow your favorite artist and get notified on WhatsApp whenever they release a new movie or get featured in one.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                      <Link
                        to="/people"
                        className="inline-flex items-center justify-center gap-2 bg-brand text-white px-6 py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider shadow-lg shadow-brand/25 hover:brightness-110 active:scale-95 transition-all text-center"
                      >
                        <Icon icon="solar:users-group-rounded-bold" className="text-base" />
                        Explore Artists
                      </Link>

                      {whatsappPhone ? (
                        <button
                          type="button"
                          onClick={() => setShowWhatsAppModal(true)}
                          title="Click to update your WhatsApp phone number"
                          className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-xs font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 border border-emerald-500/20 transition-colors"
                        >
                          <Icon icon="logos:whatsapp-icon" className="text-sm" />
                          <span className="truncate max-w-[130px]">{whatsappPhone}</span>
                          <Icon icon="solar:check-circle-bold" className="text-xs text-emerald-500" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowWhatsAppModal(true)}
                          className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider shadow-lg shadow-emerald-600/20 active:scale-95 transition-all text-center"
                        >
                          <Icon icon="solar:chat-round-dots-bold" className="text-base" />
                          Get WhatsApp Alerts
                        </button>
                      )}

                      {following.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('following')}
                          className="inline-flex items-center justify-center gap-2 bg-surface border border-border px-5 py-3.5 rounded-xl text-xs font-bold text-text-primary hover:bg-surface-2 transition-colors text-center"
                        >
                          Following ({following.length})
                        </button>
                      )}
                    </div>

                    {/* Dismiss Button */}
                    <button
                      type="button"
                      onClick={handleDismissBanner}
                      aria-label="Dismiss banner"
                      title="Dismiss banner"
                      className="absolute top-0 right-0 p-2 text-text-muted hover:text-text-primary hover:bg-surface-2/80 rounded-xl transition-colors"
                    >
                      <Icon icon="solar:close-circle-linear" className="text-xl opacity-70 hover:opacity-100" />
                    </button>
                  </div>

                  {/* Quick Popular Artists Inspiration Strip */}
                  <div className="relative mt-6 pt-5 border-t border-border/60 flex items-center gap-2 overflow-x-auto scrollbar-none">
                    <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider shrink-0 flex items-center gap-1.5 mr-1">
                      <Icon icon="solar:fire-bold" className="text-amber-500 text-sm" />
                      Popular to follow:
                    </span>
                    {[
                      { name: 'Lateef Adedimeji', slug: 'lateef-adedimeji' },
                      { name: 'Bimbo Ademoye', slug: 'bimbo-ademoye' },
                      { name: 'Funke Akindele', slug: 'funke-akindele' },
                      { name: 'Kunle Afolayan', slug: 'kunle-afolayan' },
                      { name: 'Odunlade Adekola', slug: 'odunlade-adekola' },
                      { name: 'Femi Adebayo', slug: 'femi-adebayo' },
                      { name: 'Mercy Aigbe', slug: 'mercy-aigbe' },
                    ].map((artist) => (
                      <Link
                        key={artist.slug}
                        to={`/people/${artist.slug}`}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-surface/80 hover:bg-brand/15 hover:text-brand border border-border/80 hover:border-brand/40 text-text-secondary transition-all"
                      >
                        <span>{artist.name}</span>
                        <Icon icon="solar:arrow-right-up-linear" className="text-[10px] opacity-60" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {professionalClaim ? <Link to="/pro-dashboard" className="mb-8 flex flex-col gap-4 rounded-2xl border border-brand/30 bg-brand/5 p-5 transition-colors hover:border-brand sm:flex-row sm:items-center"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-white"><Icon icon="solar:verified-check-linear" width="22" /></div><div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-widest text-brand">Professional profile claim</p><h2 className="mt-1 truncate text-lg font-bold text-text-primary">{professionalClaim.people?.name || 'Professional profile'}</h2><p className="mt-1 text-xs text-text-muted">Status: {String(professionalClaim.verification_status).replaceAll('_', ' ')} · Reference {String(professionalClaim.id).slice(0, 8).toUpperCase()}</p></div><span className="sm:ml-auto text-xs font-black text-brand">Track progress →</span></Link> : <Link to="/claim" className="mb-8 flex items-center gap-4 rounded-2xl border border-border bg-surface p-5 hover:border-brand"><Icon icon="solar:clapperboard-text-linear" className="text-brand" width="26" /><div><p className="text-sm font-bold text-text-primary">Do you work in film?</p><p className="mt-1 text-xs text-text-muted">Find and claim your professional profile without creating another account.</p></div><span className="ml-auto text-xs font-black text-brand">Get started</span></Link>}
              {/* WATCHLIST */}
              {activeTab === 'watchlist' && (
                <div className="space-y-8">
                  <SectionHeader
                    title="Watchlist"
                    subtitle={
                      watchlist.length
                        ? `${toWatchCount} to watch · ${watchedCount} watched`
                        : 'Films you want to see'
                    }
                    action={
                      watchlist.length > 0 ? (
                        <div className="flex items-center gap-1 self-start sm:self-auto">
                          {filterChips.map((chip) => (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() => setWatchFilter(chip.id)}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                                watchFilter === chip.id
                                  ? 'bg-text-primary text-bg'
                                  : 'text-text-muted hover:text-text-primary hover:bg-surface-2/70'
                              }`}
                            >
                              {chip.label}
                              <span className="ml-1.5 opacity-60 tabular-nums">{chip.count}</span>
                            </button>
                          ))}
                        </div>
                      ) : null
                    }
                  />

                  {watchlist.length > 0 ? (
                    filteredWatchlist.length > 0 ? (
                      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 md:gap-7">
                        {filteredWatchlist.map((film) => (
                          <FilmCard
                            key={film.id}
                            film={film}
                            size="md"
                            actionType="remove"
                            onAction={handleRemoveFromWatchlist}
                            showWatchedToggle
                            isWatched={!!film.watched}
                            onToggleWatched={handleToggleWatched}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="py-16 text-center text-sm text-text-muted">No titles in this filter.</p>
                    )
                  ) : (
                    <EmptyState
                      icon="solar:bookmark-linear"
                      title="Your watchlist is empty"
                      body="Save films while browsing — they show up here so you can track what to watch next."
                      cta="Browse movies"
                      to="/browse"
                    />
                  )}
                </div>
              )}

              {/* FOLLOWING */}
              {activeTab === 'following' && (
                <div className="space-y-10">
                  <SectionHeader
                    title="Following"
                    subtitle={
                      following.length
                        ? `${following.length} ${following.length === 1 ? 'person' : 'people'}`
                        : 'Actors and creatives you follow'
                    }
                  />

                  {following.length > 0 ? (
                    <>
                      <section className="space-y-4">
                        <div className="flex items-end justify-between gap-4">
                          <div>
                            <h3 className="font-heading text-xl font-bold text-text-primary tracking-tight">
                              From people you follow
                            </h3>
                            <p className="text-xs text-text-muted mt-1">Recent credited films</p>
                          </div>
                        </div>

                        {followFilms.length > 0 ? (
                          <div className="relative">
                            <div className="flex gap-4 overflow-x-auto pb-3 -mx-1 px-1 snap-x scrollbar-thin">
                              {followFilms.map((film) => (
                                <div key={film.id} className="shrink-0 snap-start">
                                  <FilmCard film={film} size="sm" />
                                </div>
                              ))}
                            </div>
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-bg to-transparent hidden sm:block"
                            />
                          </div>
                        ) : (
                          <p className="text-sm text-text-muted py-8 text-center">
                            No credited films found for the people you follow yet.
                          </p>
                        )}
                      </section>

                      <section className="space-y-3">
                        <h3 className="font-heading text-xl font-bold text-text-primary tracking-tight">People</h3>
                        <ul className="divide-y divide-border/70 border-y border-border/70">
                          {following.map((person) => (
                            <li
                              key={person.id}
                              className="flex items-center gap-4 py-4 group"
                            >
                              <Link
                                to={`/people/${person.slug || person.id}`}
                                className="w-12 h-12 rounded-full overflow-hidden shrink-0 bg-surface-2 ring-1 ring-border group-hover:ring-brand/40 transition-all"
                              >
                                {person.photo_url || person.photo ? (
                                  <img
                                    src={person.photo_url || person.photo}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-text-muted text-sm font-bold">
                                    {(person.name || '?').charAt(0)}
                                  </div>
                                )}
                              </Link>
                              <div className="flex-1 min-w-0">
                                <Link
                                  to={`/people/${person.slug || person.id}`}
                                  className="font-semibold text-text-primary hover:text-brand transition-colors tracking-tight truncate block text-[15px]"
                                >
                                  {person.name}
                                </Link>
                                <p className="text-xs text-text-muted mt-0.5 truncate">
                                  {person.known_for_department || person.role || 'Filmmaker'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUnfollow(person.id)}
                                className="text-[11px] font-bold text-text-muted hover:text-red-500 transition-colors shrink-0 px-2 py-1"
                              >
                                Unfollow
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    </>
                  ) : (
                    <EmptyState
                      icon="solar:users-group-rounded-linear"
                      title="Not following anyone yet"
                      body="Follow actors and creatives on their profile pages. Their credited films will show up here."
                      cta="Explore people"
                      to="/people"
                    />
                  )}
                </div>
              )}

              {/* REVIEWS */}
              {activeTab === 'reviews' && (
                <div className="space-y-8">
                  <SectionHeader
                    title="Reviews"
                    subtitle={
                      reviews.length
                        ? `${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'}`
                        : 'Your ratings and write-ups'
                    }
                  />

                  {reviews.length > 0 ? (
                    <ul className="space-y-0 divide-y divide-border/70">
                      {reviews.map((review) => {
                        if (!review.film) return null;
                        const expanded = expandedReviewId === review.id || editingReviewId === review.id;
                        const mutable = canMutateReview(review.created_at);
                        return (
                          <li key={review.id} className="py-7 first:pt-2">
                            <div className="flex gap-4 sm:gap-5">
                              <Link
                                to={`/films/${review.film.slug || review.film.id}`}
                                className="shrink-0 w-[72px] sm:w-20 aspect-[2/3] rounded-md overflow-hidden bg-surface-2 ring-1 ring-border"
                              >
                                <img
                                  src={review.film.poster_url || review.film.poster}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              </Link>
                              <div className="flex-1 min-w-0 space-y-2.5">
                                <div className="flex justify-between items-start gap-3">
                                  <div className="min-w-0">
                                    <Link
                                      to={`/films/${review.film.slug || review.film.id}`}
                                      className="font-heading font-bold text-text-primary hover:text-brand transition-colors text-lg tracking-tight block truncate"
                                    >
                                      {review.film.title}
                                    </Link>
                                    <p className="text-xs text-text-muted mt-0.5">
                                      {[review.film.year, new Date(review.created_at).toLocaleDateString()].filter(Boolean).join(' · ')}
                                    </p>
                                  </div>
                                  {editingReviewId !== review.id && (
                                    <div className="flex items-center gap-3 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => startEditReview(review)}
                                        className={`text-[11px] font-bold transition-colors ${
                                          mutable ? 'text-text-muted hover:text-brand' : 'text-text-muted/35 cursor-not-allowed'
                                        }`}
                                        title={mutable ? 'Edit review' : 'Editable for 5 minutes after posting'}
                                      >
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteReview(review.id)}
                                        className={`text-[11px] font-bold transition-colors ${
                                          mutable ? 'text-text-muted hover:text-red-500' : 'text-text-muted/35'
                                        }`}
                                        title={mutable ? 'Delete review' : 'Deletable for 5 minutes after posting'}
                                      >
                                        Delete
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {editingReviewId === review.id ? (
                                  <StarRating rating={editRating} editable onChange={setEditRating} />
                                ) : (
                                  <StarRating rating={review.rating} />
                                )}

                                {editingReviewId === review.id ? (
                                  <div className="space-y-3 pt-1">
                                    <textarea
                                      className="w-full bg-surface border border-border rounded-xl p-4 text-text-primary focus:border-brand focus:outline-none transition-colors text-sm min-h-[120px] leading-relaxed"
                                      rows={4}
                                      value={editBody}
                                      onChange={(e) => setEditBody(e.target.value)}
                                    />
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={savingReview}
                                        onClick={() => handleSaveReview(review.id)}
                                        className="bg-brand text-white px-5 py-2 rounded-lg text-xs font-bold disabled:opacity-50"
                                      >
                                        {savingReview ? 'Saving…' : 'Save'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingReviewId(null)}
                                        className="text-text-muted px-5 py-2 rounded-lg text-xs font-bold hover:bg-surface-2/70"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div>
                                    <p
                                      className={`text-text-secondary text-sm leading-relaxed ${
                                        expanded ? '' : 'line-clamp-3'
                                      }`}
                                    >
                                      {review.body}
                                    </p>
                                    {(review.body || '').length > 160 && (
                                      <button
                                        type="button"
                                        onClick={() => setExpandedReviewId(expanded ? null : review.id)}
                                        className="mt-2 text-[11px] font-bold text-brand hover:underline"
                                      >
                                        {expanded ? 'Show less' : 'Read more'}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <EmptyState
                      icon="solar:chat-square-like-linear"
                      title="No reviews yet"
                      body="Rate and review films from their pages — your log will appear here."
                      cta="Browse movies"
                      to="/browse"
                    />
                  )}
                </div>
              )}

              {/* AI & CHATGPT (MCP) */}
              {activeTab === 'ai-mcp' && <AiAssistantTab user={user} />}

              {/* SETTINGS */}
              {activeTab === 'settings' && (
                <div className="space-y-10 max-w-2xl">
                  <SectionHeader title="Settings" subtitle="Profile and account preferences" />

                  <form onSubmit={handleSaveProfile} className="space-y-6">
                    <h3 className="text-sm font-bold text-text-primary">Profile</h3>
                    <div className="flex items-center gap-5">
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-surface-2 border-2 border-brand/40 flex items-center justify-center text-brand font-black text-2xl sm:text-3xl shadow-lg shadow-brand/10 shrink-0 overflow-hidden relative">
                        {user?.avatar_url ? (
                          <img src={user.avatar_url} alt={user?.name || 'User'} className="w-full h-full object-cover" />
                        ) : (
                          <span>{(user?.name || user?.email || 'F').charAt(0).toUpperCase()}</span>
                        )}
                        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-surface flex items-center justify-center text-[10px] text-white font-bold" title="Verified Member">
                          ✓
                        </span>
                      </div>
                      <div className="space-y-1">
                        <p className="font-bold text-sm text-text-primary">{user?.name || 'Fan Member'}</p>
                        <p className="text-xs text-text-muted">{user?.email}</p>
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-brand/10 text-brand border border-brand/20 mt-1">
                          Official Fan Account
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-text-muted">Display name</label>
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Your name"
                          className="w-full bg-surface border border-border text-text-primary rounded-lg px-4 py-3 text-sm focus:border-brand focus:outline-none transition-colors"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-text-muted">Email</label>
                        <input
                          type="email"
                          value={user?.email || ''}
                          disabled
                          className="w-full bg-surface-2/50 border border-border text-text-muted rounded-lg px-4 py-3 text-sm cursor-not-allowed"
                        />
                      </div>
                    </div>

                    {/* WhatsApp Phone Number Card */}
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.03] p-4 sm:p-5 space-y-3">
                      <div className="flex items-center gap-2.5">
                        <Icon icon="logos:whatsapp-icon" className="text-xl flex-shrink-0" />
                        <div>
                          <label htmlFor="settings-whatsapp-phone" className="text-xs font-bold text-text-primary block">
                            WhatsApp Phone Number
                          </label>
                          <p className="text-[11px] text-text-muted mt-0.5">
                            Enable instant 1-click follow. When saved, you will never have to re-enter your number to receive new release and film alerts.
                          </p>
                        </div>
                      </div>

                      <div className="relative">
                        <input
                          id="settings-whatsapp-phone"
                          type="tel"
                          value={whatsappPhone}
                          onChange={(e) => setWhatsappPhone(e.target.value)}
                          placeholder="+234 801 234 5678 or 08012345678"
                          className="w-full bg-surface border border-border text-text-primary rounded-lg px-4 py-3 text-sm focus:border-emerald-500 focus:outline-none transition-colors"
                        />
                        {whatsappPhone && (
                          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                            <Icon icon="solar:check-circle-bold" className="text-xs" />
                            Saved
                          </span>
                        )}
                      </div>

                      <div className="pt-2 border-t border-emerald-500/15 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-text-muted">
                          Choose which Casting &amp; Crew call categories trigger WhatsApp alerts.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowCastingAlertsModal(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                        >
                          <Icon icon="solar:tuning-2-bold" className="text-sm" />
                          <span>Manage Casting Alerts</span>
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-2 bg-brand text-white px-6 py-2.5 rounded-lg text-xs font-bold hover:bg-brand/90 transition-colors disabled:opacity-50"
                    >
                      {savingProfile ? (
                        <>
                          <Icon icon="solar:spinner-linear" className="text-sm animate-spin" />
                          Saving changes...
                        </>
                      ) : (
                        'Save changes'
                      )}
                    </button>
                  </form>

                  <section className="space-y-6 pt-8 border-t border-border/70">
                    <h3 className="text-sm font-bold text-text-primary">Password</h3>
                    <form onSubmit={handleUpdatePassword} className="space-y-4 max-w-md">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-text-muted">New password</label>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Min. 6 characters"
                          className="w-full bg-surface border border-border text-text-primary rounded-lg px-4 py-3 text-sm focus:border-brand focus:outline-none transition-colors"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={updatingPassword || !newPassword}
                        className="inline-flex items-center gap-2 border border-border text-text-primary px-6 py-2.5 rounded-lg text-xs font-bold hover:border-brand hover:text-brand transition-colors disabled:opacity-50"
                      >
                        {updatingPassword ? (
                          <>
                            <Icon icon="solar:spinner-linear" className="text-sm animate-spin" />
                            Updating...
                          </>
                        ) : (
                          'Update password'
                        )}
                      </button>
                    </form>
                  </section>

                  <section className="pt-8 border-t border-border/70 space-y-3">
                    <h3 className="text-sm font-bold text-red-500">Delete account</h3>
                    <p className="text-sm text-text-muted leading-relaxed max-w-md">
                      Permanently delete your account and all associated data. This cannot be undone.
                    </p>
                    <button
                      type="button"
                      className="text-red-500 border border-red-500/25 px-5 py-2.5 rounded-lg text-xs font-bold hover:bg-red-500/5 transition-colors"
                    >
                      Delete account
                    </button>
                  </section>
                </div>
              )}
            </div>
          )}
      <WhatsAppOptInModal
        isOpen={showWhatsAppModal}
        onClose={() => setShowWhatsAppModal(false)}
        personName="your favorite artists"
        user={user}
        onOptInSuccess={(phone) => {
          setWhatsappPhone(phone);
          if (refreshUserProfile) refreshUserProfile();
        }}
      />
      <CastingAlertsFollowModal
        isOpen={showCastingAlertsModal}
        onClose={() => setShowCastingAlertsModal(false)}
        user={user}
        onSubscriptionChange={() => {
          if (refreshUserProfile) refreshUserProfile();
        }}
      />
    </main>
      </div>
    </div>
  );
}
