import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Icon } from '@iconify/react';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'react-hot-toast';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

function formatCompact(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString();
}

function pct(part, total) {
  if (!total) return 0;
  return Math.min(100, Math.round((part / total) * 100));
}

function formatDayLabel(date) {
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5 shadow-xl text-xs">
      <p className="font-bold text-text-primary mb-1.5">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-text-secondary">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-bold text-text-primary tabular-nums">
              {Number(entry.value || 0).toLocaleString()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminOverview() {
  const { user } = useAuth();
  const isLimitedAdmin = user?.role === 'admin_limited';
  const [queueCounts, setQueueCounts] = useState({
    claimCount: 0,
    cinemaCount: 0,
    marketplaceCount: 0,
    actorCreditCount: 0,
    contributionCount: 0,
    totalCount: 0,
  });

  const [isLoading, setIsLoading] = useState(true);
  const [chartSeries, setChartSeries] = useState('all'); // 'all' | 'catalog' | 'actions'
  const [trendData, setTrendData] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [apiStatus, setApiStatus] = useState({ tmdb: 'checking', youtube: 'checking' });

  const [metrics, setMetrics] = useState({
    // Totals
    films: 0,
    people: 0,
    credits: 0,
    companies: 0,
    filmMedia: 0,
    reviews: 0,
    critics: 0,
    criticReviews: 0,
    plays: 0,
    cinemas: 0,
    showtimesTotal: 0,
    channels: 0,
    channelVideosTotal: 0,
    openOpportunities: 0,
    applicationsTotal: 0,
    socialDrafts: 0,
    apiKeysActive: 0,
    verifiedPeople: 0,

    // Countries
    ngFilms: 0,
    ghFilms: 0,
    keFilms: 0,
    zaFilms: 0,

    // Completeness
    filmsWithPoster: 0,
    filmsWithBackdrop: 0,
    filmsWithSynopsis: 0,
    peopleWithPhoto: 0,
    peopleWithBio: 0,

    // Daily (24h) & Weekly (7d) pulse
    films24h: 0,
    films7d: 0,
    people24h: 0,
    people7d: 0,
    reviews24h: 0,
    reviews7d: 0,
    actions24h: 0,
    videos24h: 0,
    showtimes24h: 0,
    lastVideoSync: null,
    lastShowtimeSync: null,

    // Sub-admin stats
    myFilms: 0,
    myPeople: 0,
    myCredits: 0,
    myCompanies: 0,
    myUpdates: 0,
    myTotalActions: 0,
  });

  useEffect(() => {
    if (!user) return;
    let active = true;

    const loadLimitedAdmin = async () => {
      try {
        const [{ data: userStats }, { data: actions }] = await Promise.all([
          supabase.from('admin_actions').select('action_type, entity_type').eq('user_id', user.id),
          supabase.from('admin_actions').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(12),
        ]);
        if (!active) return;

        const stats = userStats || [];
        setMetrics((prev) => ({
          ...prev,
          myFilms: stats.filter((s) => s.action_type === 'create' && s.entity_type === 'film').length,
          myPeople: stats.filter((s) => s.action_type === 'create' && s.entity_type === 'person').length,
          myCredits: stats.filter((s) => s.action_type === 'create' && s.entity_type === 'credit').length,
          myCompanies: stats.filter((s) => s.action_type === 'create' && s.entity_type === 'company').length,
          myUpdates: stats.filter((s) => s.action_type === 'update').length,
          myTotalActions: stats.length,
        }));

        setRecentActivity(
          (actions || []).map((a) => ({
            type: a.entity_type,
            action: a.action_type,
            text: `${a.action_type === 'create' ? 'Created' : a.action_type === 'delete' ? 'Deleted' : 'Updated'} ${
              a.entity_type === 'film' ? 'movie' : a.entity_type
            }: ${a.entity_name || 'Record'}`,
            time: new Date(a.created_at).toLocaleString(),
          }))
        );
      } catch (err) {
        console.error('Limited overview error:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    const loadSuperAdmin = async () => {
      try {
        const now = Date.now();
        const iso24h = new Date(now - 24 * 60 * 60 * 1000).toISOString();
        const iso7d = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

        // Build 7 daily buckets (6 days ago -> today UTC/local)
        const days = Array.from({ length: 7 }, (_, i) => {
          const d = new Date();
          d.setHours(0, 0, 0, 0);
          d.setDate(d.getDate() - (6 - i));
          const next = new Date(d);
          next.setDate(next.getDate() + 1);
          return {
            label: formatDayLabel(d).split(',')[0] + ' ' + d.getDate(),
            fullDate: formatDayLabel(d),
            start: d.toISOString(),
            end: next.toISOString(),
          };
        });

        const safeHead = (promise) => promise.then((r) => (r.error ? 0 : r.count || 0)).catch(() => 0);

        const [
          films,
          people,
          credits,
          companies,
          filmMedia,
          reviews,
          critics,
          criticReviews,
          plays,
          cinemas,
          showtimesTotal,
          channels,
          channelVideosTotal,
          openOpportunities,
          applicationsTotal,
          socialDrafts,
          apiKeysActive,
          verifiedPeople,
          ngFilms,
          ghFilms,
          keFilms,
          zaFilms,
          filmsWithPoster,
          filmsWithBackdrop,
          filmsWithSynopsis,
          peopleWithPhoto,
          peopleWithBio,
          films24h,
          films7d,
          people24h,
          people7d,
          reviews24h,
          reviews7d,
          actions24h,
          videos24h,
          showtimes24h,
          lastChRes,
          lastCinRes,
          recentActionsRes,
          qCinema,
          qActorClaims,
          qCriticClaims,
          qActorCredits,
          qContribs,
          qMedia,
          qMarketOpps,
        ] = await Promise.all([
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('people').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('credits').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('companies').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('film_media').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('reviews').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('critics').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('critic_reviews').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('plays').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('cinemas').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('showtimes').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('channels').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('channel_videos').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('marketplace_opportunities').select('id', { count: 'exact', head: true }).eq('status', 'published')),
          safeHead(supabase.from('marketplace_applications').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('social_drafts').select('id', { count: 'exact', head: true })),
          safeHead(supabase.from('api_keys').select('id', { count: 'exact', head: true }).eq('is_active', true)),
          safeHead(supabase.from('people').select('id', { count: 'exact', head: true }).eq('is_verified', true)),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).contains('countries', ['Nigeria'])),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).contains('countries', ['Ghana'])),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).contains('countries', ['Kenya'])),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).contains('countries', ['South Africa'])),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).not('poster_url', 'is', null)),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).not('backdrop_url', 'is', null)),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).not('synopsis', 'is', null)),
          safeHead(supabase.from('people').select('id', { count: 'exact', head: true }).not('photo_url', 'is', null)),
          safeHead(supabase.from('people').select('id', { count: 'exact', head: true }).not('bio', 'is', null)),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).gte('created_at', iso24h)),
          safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).gte('created_at', iso7d)),
          safeHead(supabase.from('people').select('id', { count: 'exact', head: true }).gte('created_at', iso24h)),
          safeHead(supabase.from('people').select('id', { count: 'exact', head: true }).gte('created_at', iso7d)),
          safeHead(supabase.from('reviews').select('id', { count: 'exact', head: true }).gte('created_at', iso24h)),
          safeHead(supabase.from('reviews').select('id', { count: 'exact', head: true }).gte('created_at', iso7d)),
          safeHead(supabase.from('admin_actions').select('id', { count: 'exact', head: true }).gte('created_at', iso24h)),
          safeHead(supabase.from('channel_videos').select('id', { count: 'exact', head: true }).gte('created_at', iso24h)),
          safeHead(supabase.from('showtimes').select('id', { count: 'exact', head: true }).gte('created_at', iso24h)),
          supabase.from('channels').select('videos_last_fetched_at').order('videos_last_fetched_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('cinemas').select('showtimes_last_fetched_at').order('showtimes_last_fetched_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('admin_actions').select('*').order('created_at', { ascending: false }).limit(10),
          safeHead(supabase.from('pending_cinema_films').select('id', { count: 'exact', head: true }).is('admin_decision', null)),
          safeHead(supabase.from('profile_claims').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
          safeHead(supabase.from('critic_claims').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
          safeHead(supabase.from('actor_credit_requests').select('id', { count: 'exact', head: true }).in('status', ['submitted', 'in_review', 'needs_information'])),
          safeHead(supabase.from('contributions').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
          safeHead(supabase.from('person_media').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
          safeHead(supabase.from('marketplace_opportunities').select('id', { count: 'exact', head: true }).eq('moderation_status', 'pending_review')),
        ]);

        // 7-day trend buckets using lightweight HEAD count queries
        const daySeries = await Promise.all(
          days.map(async (b) => {
            const [dFilms, dPeople, dActions, dReviews] = await Promise.all([
              safeHead(supabase.from('films').select('id', { count: 'exact', head: true }).gte('created_at', b.start).lt('created_at', b.end)),
              safeHead(supabase.from('people').select('id', { count: 'exact', head: true }).gte('created_at', b.start).lt('created_at', b.end)),
              safeHead(supabase.from('admin_actions').select('id', { count: 'exact', head: true }).gte('created_at', b.start).lt('created_at', b.end)),
              safeHead(supabase.from('reviews').select('id', { count: 'exact', head: true }).gte('created_at', b.start).lt('created_at', b.end)),
            ]);
            return {
              day: b.label,
              fullDate: b.fullDate,
              films: dFilms,
              people: dPeople,
              actions: dActions,
              reviews: dReviews,
            };
          })
        );

        if (!active) return;

        setMetrics((prev) => ({
          ...prev,
          films,
          people,
          credits,
          companies,
          filmMedia,
          reviews,
          critics,
          criticReviews,
          plays,
          cinemas,
          showtimesTotal,
          channels,
          channelVideosTotal,
          openOpportunities,
          applicationsTotal,
          socialDrafts,
          apiKeysActive,
          verifiedPeople,
          ngFilms,
          ghFilms,
          keFilms,
          zaFilms,
          filmsWithPoster,
          filmsWithBackdrop,
          filmsWithSynopsis,
          peopleWithPhoto,
          peopleWithBio,
          films24h,
          films7d,
          people24h,
          people7d,
          reviews24h,
          reviews7d,
          actions24h,
          videos24h,
          showtimes24h,
          lastVideoSync: lastChRes?.data?.videos_last_fetched_at || null,
          lastShowtimeSync: lastCinRes?.data?.showtimes_last_fetched_at || null,
        }));

        setTrendData(daySeries);
        const claimCount = qActorClaims + qCriticClaims;
        const contributionCount = qContribs + qMedia;
        setQueueCounts({
          claimCount,
          cinemaCount: qCinema,
          marketplaceCount: qMarketOpps,
          actorCreditCount: qActorCredits,
          contributionCount,
          totalCount: claimCount + qCinema + qMarketOpps + qActorCredits + contributionCount,
        });

        const actions = recentActionsRes?.data || [];
        if (actions.length > 0) {
          setRecentActivity(
            actions.map((a) => ({
              type: a.entity_type,
              action: a.action_type,
              text: `${a.action_type === 'create' ? 'Created' : a.action_type === 'delete' ? 'Deleted' : 'Updated'} ${
                a.entity_type === 'film' ? 'movie' : a.entity_type
              }: ${a.entity_name || 'Record'}`,
              time: new Date(a.created_at).toLocaleString(),
            }))
          );
        } else {
          const [fRes, rRes] = await Promise.all([
            supabase.from('films').select('title, created_at').order('created_at', { ascending: false }).limit(5),
            supabase.from('reviews').select('body, rating, created_at').order('created_at', { ascending: false }).limit(5),
          ]);
          if (!active) return;
          setRecentActivity(
            [
              ...(fRes.data || []).map((f) => ({
                type: 'film',
                text: `New film indexed: ${f.title}`,
                time: new Date(f.created_at).toLocaleString(),
                ts: new Date(f.created_at).getTime(),
              })),
              ...(rRes.data || []).map((r) => ({
                type: 'review',
                text: `New ${r.rating}★ review: "${(r.body || '').slice(0, 42)}..."`,
                time: new Date(r.created_at).toLocaleString(),
                ts: new Date(r.created_at).getTime(),
              })),
            ]
              .sort((a, b) => b.ts - a.ts)
              .slice(0, 8)
          );
        }
      } catch (err) {
        console.error('Overview load error:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    const checkApiHealth = () => {
      ['tmdb', 'youtube'].forEach(async (provider) => {
        try {
          const res = await fetch(`/api/health?service=${provider}`);
          if (active) setApiStatus((prev) => ({ ...prev, [provider]: res.ok ? 'active' : 'error' }));
        } catch {
          if (active) setApiStatus((prev) => ({ ...prev, [provider]: 'error' }));
        }
      });
    };

    if (isLimitedAdmin) {
      loadLimitedAdmin();
    } else {
      loadSuperAdmin();
      checkApiHealth();
    }

    return () => {
      active = false;
    };
  }, [user, isLimitedAdmin]);

  const handleRunScript = async (scriptName) => {
    const promise = (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const headers = { Authorization: `Bearer ${session?.access_token || ''}` };
      return fetch(`/api/cron/${scriptName}`, { headers });
    })().then(async (res) => {
      const text = await res.text();
      if (text.includes('import ') || text.includes('export ')) {
        throw new Error('Local dev detected: Vite cannot execute .ts scripts. Use vercel dev.');
      }
      if (!res.ok) throw new Error(`Status ${res.status}`);
      return text;
    });

    toast.promise(promise, {
      loading: `Executing ${scriptName}...`,
      success: `${scriptName} executed successfully!`,
      error: (err) => err.message,
    });
  };

  const getActivityIcon = (type) => {
    switch (type) {
      case 'film': return 'solar:clapperboard-play-linear';
      case 'person': return 'solar:user-linear';
      case 'credit': return 'solar:document-text-linear';
      case 'company': return 'solar:buildings-linear';
      case 'review': return 'solar:star-linear';
      case 'sync': return 'solar:refresh-linear';
      default: return 'solar:bolt-linear';
    }
  };

  const pendingQueueItems = useMemo(() => ([
    { label: 'Identity Claims', count: queueCounts.claimCount || 0, to: '/admin/claims', icon: 'solar:user-check-rounded-linear' },
    { label: 'Cinema Matches', count: queueCounts.cinemaCount || 0, to: '/admin/cinema-films', icon: 'solar:ticket-linear' },
    { label: 'Casting & Market', count: queueCounts.marketplaceCount || 0, to: '/admin/marketplace', icon: 'solar:case-minimalistic-linear' },
    { label: 'Actor Credits', count: queueCounts.actorCreditCount || 0, to: '/admin/actor-credits', icon: 'solar:clapperboard-edit-linear' },
    { label: 'Contributions', count: queueCounts.contributionCount || 0, to: '/admin/contributions', icon: 'solar:users-group-rounded-linear' },
  ]), [queueCounts]);

  const totalPendingQueue = queueCounts.totalCount ?? pendingQueueItems.reduce((s, x) => s + x.count, 0);

  if (isLimitedAdmin) {
    const myStats = [
      { label: 'My Movies Added', value: metrics.myFilms, icon: 'solar:clapperboard-play-linear', to: '/admin/films' },
      { label: 'My People Added', value: metrics.myPeople, icon: 'solar:user-linear', to: '/admin/people' },
      { label: 'My Credits Added', value: metrics.myCredits, icon: 'solar:document-text-linear', to: '/admin/credits' },
      { label: 'My Companies Added', value: metrics.myCompanies, icon: 'solar:buildings-linear', to: '/admin/companies' },
      { label: 'Updates Performed', value: metrics.myUpdates, icon: 'solar:pen-linear', to: '/admin/films' },
      { label: 'Total Contributions', value: metrics.myTotalActions, icon: 'solar:ranking-linear', to: '/admin/people' },
    ];

    return (
      <div className="space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-brand text-xs font-bold uppercase tracking-wider mb-1">Sub-Admin Workspace</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight">My Overview</h1>
            <p className="text-text-muted text-sm mt-1">Your contribution stats, permissions, and recent edits.</p>
          </div>
          <span className="inline-flex items-center gap-2 self-start px-3 py-1.5 bg-brand/10 rounded-xl border border-brand/20 text-[11px] font-bold text-brand uppercase">
            <Icon icon="solar:shield-check-bold" />
            Role: Sub-Admin
          </span>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {myStats.map((stat) => (
            <Link key={stat.label} to={stat.to} className="card-cal p-5 border border-border hover:border-brand/40 transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-text-muted uppercase tracking-wider">{stat.label}</span>
                <Icon icon={stat.icon} className="text-xl text-brand" />
              </div>
              <div className="text-2xl font-bold text-text-primary tabular-nums">
                {isLoading ? <div className="h-8 w-16 bg-surface-2 rounded animate-pulse" /> : stat.value.toLocaleString()}
              </div>
            </Link>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 card-cal border border-border overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surface-2/40">
              <h2 className="text-base font-bold text-text-primary">My Recent Contributions</h2>
              <span className="text-[11px] font-bold text-brand">{recentActivity.length} events</span>
            </div>
            <div className="divide-y divide-border">
              {recentActivity.length === 0 ? (
                <div className="p-10 text-center text-xs text-text-muted">No edits logged yet.</div>
              ) : (
                recentActivity.map((act, i) => (
                  <div key={i} className="px-5 py-3.5 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-surface-2 border border-border flex items-center justify-center shrink-0">
                      <Icon icon={getActivityIcon(act.type)} className="text-brand" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-text-primary truncate">{act.text}</p>
                      <p className="text-[11px] text-text-muted mt-0.5">{act.time}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div className="card-cal border border-border p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-4">Workspace Shortcuts</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: 'Films', to: '/admin/films', icon: 'solar:clapperboard-play-linear' },
                  { label: 'People', to: '/admin/people', icon: 'solar:user-linear' },
                  { label: 'Credits', to: '/admin/credits', icon: 'solar:document-text-linear' },
                  { label: 'Companies', to: '/admin/companies', icon: 'solar:buildings-linear' },
                  { label: 'Critics', to: '/admin/critics', icon: 'solar:chat-round-bold-linear' },
                  { label: 'Plays', to: '/admin/plays', icon: 'solar:mask-hamsa-linear' },
                ].map((q) => (
                  <Link key={q.to} to={q.to} className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-surface-2/50 hover:border-brand/40 text-xs font-bold text-text-primary">
                    <Icon icon={q.icon} className="text-brand text-base shrink-0" />
                    <span className="truncate">{q.label}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* ── Top Command Header ── */}
      <header className="rounded-2xl border border-border bg-surface p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-brand/10 border border-brand/20 text-[10px] font-black uppercase tracking-wider text-brand">
                <Icon icon="solar:shield-up-bold" width="12" />
                Command Center
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-500">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live · {todayFormatted}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-text-primary tracking-tight">
              Platform Daily Overview
            </h1>
            <p className="text-xs sm:text-sm text-text-muted mt-1 max-w-2xl">
              Real-time African cinema catalog, enrichment health, cinema &amp; YouTube feeds, casting marketplace, and moderation queues.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/admin/films"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:brightness-110 transition shadow-sm"
            >
              <Icon icon="solar:add-circle-linear" width="15" />
              <span>Films</span>
            </Link>
            <Link
              to="/admin/credits/harvest"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface-2 text-text-primary text-xs font-bold hover:border-brand/40 transition"
            >
              <Icon icon="solar:magnifer-zoom-in-linear" width="15" className="text-brand" />
              <span>Harvest</span>
            </Link>
            <Link
              to="/admin/social"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface-2 text-text-primary text-xs font-bold hover:border-brand/40 transition"
            >
              <Icon icon="solar:magic-stick-3-linear" width="15" className="text-brand" />
              <span>Social Studio</span>
            </Link>
            <Link
              to="/admin/marketplace"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface-2 text-text-primary text-xs font-bold hover:border-brand/40 transition"
            >
              <Icon icon="solar:case-minimalistic-linear" width="15" className="text-brand" />
              <span>Casting</span>
            </Link>
          </div>
        </div>

        {/* Pending Moderation Queue Strip */}
        <div className="mt-5 pt-4 border-t border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-text-secondary shrink-0">
            <Icon
              icon={totalPendingQueue > 0 ? 'solar:bell-bing-bold' : 'solar:check-circle-bold'}
              className={totalPendingQueue > 0 ? 'text-amber-400 text-base' : 'text-emerald-500 text-base'}
            />
            <span>
              {totalPendingQueue > 0
                ? `${totalPendingQueue} Pending Moderation Item${totalPendingQueue === 1 ? '' : 's'}`
                : 'Moderation Queue Clear'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingQueueItems.map((q) => (
              <Link
                key={q.to}
                to={q.to}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition ${
                  q.count > 0
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                    : 'border-border bg-surface-2/60 text-text-muted hover:text-text-primary'
                }`}
              >
                <Icon icon={q.icon} width="13" />
                <span>{q.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                    q.count > 0 ? 'bg-amber-500 text-black font-black' : 'bg-surface text-text-muted'
                  }`}
                >
                  {q.count}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </header>

      {/* ── Row 1: Daily 24h & 7d Pulse KPIs ── */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            title: 'Catalog Films & Series',
            value: metrics.films,
            delta24h: metrics.films24h,
            delta7d: metrics.films7d,
            icon: 'solar:clapperboard-play-bold',
            sub: `${formatCompact(metrics.credits)} credits · ${formatCompact(metrics.companies)} companies`,
            to: '/admin/films',
          },
          {
            title: 'Talent & Crew Profiles',
            value: metrics.people,
            delta24h: metrics.people24h,
            delta7d: metrics.people7d,
            icon: 'solar:users-group-rounded-bold',
            sub: `${metrics.verifiedPeople.toLocaleString()} verified profiles`,
            to: '/admin/people',
          },
          {
            title: 'Cinemas & YouTube Syncs',
            value: metrics.showtimes24h + metrics.videos24h,
            valueLabel: 'In 24h',
            delta24h: metrics.actions24h,
            delta24hLabel: 'admin edits',
            icon: 'solar:refresh-circle-bold',
            sub: `${metrics.showtimes24h} showtimes · ${metrics.videos24h} videos (24h)`,
            to: '/admin/cinema-scraping',
          },
          {
            title: 'Reviews & Casting Calls',
            value: metrics.reviews,
            delta24h: metrics.reviews24h,
            delta7d: metrics.reviews7d,
            icon: 'solar:case-minimalistic-bold',
            sub: `${metrics.openOpportunities} open casting calls · ${metrics.applicationsTotal} apps`,
            to: '/admin/marketplace',
          },
        ].map((kpi) => (
          <Link
            key={kpi.title}
            to={kpi.to}
            className="rounded-2xl border border-border bg-surface p-5 hover:border-brand/40 transition-all group flex flex-col justify-between min-w-0"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted truncate">{kpi.title}</p>
                <div className="mt-2 flex items-baseline gap-2">
                  {isLoading ? (
                    <div className="h-8 w-24 bg-surface-2 rounded-lg animate-pulse" />
                  ) : (
                    <>
                      <span className="text-2xl sm:text-3xl font-extrabold text-text-primary tabular-nums tracking-tight">
                        {kpi.value.toLocaleString()}
                      </span>
                      {kpi.valueLabel && (
                        <span className="text-[10px] font-bold uppercase text-text-muted">{kpi.valueLabel}</span>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center text-brand shrink-0 group-hover:scale-105 transition-transform">
                <Icon icon={kpi.icon} width="20" />
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-text-muted truncate">{kpi.sub}</span>
              <span className="shrink-0 font-bold text-emerald-500 tabular-nums">
                +{kpi.delta24h.toLocaleString()} {kpi.delta24hLabel || '24h'}
              </span>
            </div>
          </Link>
        ))}
      </section>

      {/* ── Row 2: 7-Day Activity Chart + Data Quality Health ── */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* 7-Day Activity Chart */}
        <div className="xl:col-span-7 rounded-2xl border border-border bg-surface p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-text-primary">7-Day Platform Growth &amp; Activity</h2>
              <p className="text-xs text-text-muted mt-0.5">
                Daily ingested films, newly created people, and admin editorial actions
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-border bg-surface-2 p-1 text-[11px] font-bold">
              {[
                { id: 'all', label: 'All' },
                { id: 'catalog', label: 'Films & People' },
                { id: 'actions', label: 'Actions & Reviews' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartSeries(tab.id)}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    chartSeries === tab.id ? 'bg-brand text-white' : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[260px] w-full">
            {isLoading ? (
              <div className="h-full w-full rounded-xl bg-surface-2 animate-pulse" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradFilms" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF5A1F" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#FF5A1F" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradPeople" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradActions" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip content={<ChartTooltip />} />
                  {(chartSeries === 'all' || chartSeries === 'catalog') && (
                    <>
                      <Area type="monotone" dataKey="films" name="New Films" stroke="#FF5A1F" strokeWidth={2} fillOpacity={1} fill="url(#gradFilms)" />
                      <Area type="monotone" dataKey="people" name="New People" stroke="#38BDF8" strokeWidth={2} fillOpacity={1} fill="url(#gradPeople)" />
                    </>
                  )}
                  {(chartSeries === 'all' || chartSeries === 'actions') && (
                    <>
                      <Area type="monotone" dataKey="actions" name="Admin Actions" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#gradActions)" />
                      <Area type="monotone" dataKey="reviews" name="Reviews" stroke="#A855F7" strokeWidth={2} fillOpacity={0} />
                    </>
                  )}
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Catalog Enrichment & Quality Completeness */}
        <div className="xl:col-span-5 rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-text-primary">Catalog Enrichment Health</h2>
                <p className="text-xs text-text-muted mt-0.5">Live asset &amp; metadata coverage across MuviDB</p>
              </div>
              <Link to="/admin/people-enrichment" className="text-xs font-bold text-brand hover:underline shrink-0">
                Enrich →
              </Link>
            </div>

            <div className="space-y-3.5">
              {[
                { label: 'Films with Posters', count: metrics.filmsWithPoster, total: metrics.films, color: 'bg-brand' },
                { label: 'Films with Backdrops', count: metrics.filmsWithBackdrop, total: metrics.films, color: 'bg-sky-400' },
                { label: 'Films with Synopses', count: metrics.filmsWithSynopsis, total: metrics.films, color: 'bg-emerald-400' },
                { label: 'People with Headshots', count: metrics.peopleWithPhoto, total: metrics.people, color: 'bg-amber-400' },
                { label: 'People with Biographies', count: metrics.peopleWithBio, total: metrics.people, color: 'bg-violet-400' },
              ].map((bar) => {
                const percent = pct(bar.count, bar.total);
                return (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-text-secondary">{bar.label}</span>
                      <span className="font-bold text-text-primary tabular-nums">
                        {percent}% <span className="text-text-muted font-normal">({formatCompact(bar.count)})</span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-surface-2 overflow-hidden">
                      <div className={`h-full rounded-full ${bar.color} transition-all duration-500`} style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-border/70 grid grid-cols-4 gap-2 text-center">
            {[
              { label: 'Nigeria', val: metrics.ngFilms },
              { label: 'S. Africa', val: metrics.zaFilms },
              { label: 'Kenya', val: metrics.keFilms },
              { label: 'Ghana', val: metrics.ghFilms },
            ].map((c) => (
              <Link
                key={c.label}
                to="/admin/countries"
                className="rounded-xl bg-surface-2/70 border border-border/70 py-2 px-1 hover:border-brand/40 transition"
              >
                <div className="text-xs font-extrabold text-text-primary tabular-nums">{formatCompact(c.val)}</div>
                <div className="text-[10px] text-text-muted font-semibold">{c.label}</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── Row 3: 4 Core Domain Pillars ("What MuviDB Runs") ── */}
      <section className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4">
        {[
          {
            title: 'Catalog & Studios',
            icon: 'solar:database-bold',
            rows: [
              ['Total Films & Series', metrics.films.toLocaleString()],
              ['Companies (Prod/Dist)', metrics.companies.toLocaleString()],
              ['Media & Trailers', metrics.filmMedia.toLocaleString()],
            ],
            links: [
              { label: 'Companies', to: '/admin/companies' },
              { label: 'Deduplicator', to: '/admin/deduplicator' },
            ],
          },
          {
            title: 'Editorial, Critics & Stage',
            icon: 'solar:pen-new-square-bold',
            rows: [
              ['Verified Film Critics', metrics.critics.toLocaleString()],
              ['Critic Reviews', metrics.criticReviews.toLocaleString()],
              ['Theatre Plays', metrics.plays.toLocaleString()],
            ],
            links: [
              { label: 'Social Studio', to: '/admin/social' },
              { label: 'Awards', to: '/admin/awards' },
            ],
          },
          {
            title: 'Cinemas & Channels',
            icon: 'solar:videocamera-record-bold',
            rows: [
              ['Active Cinemas', metrics.cinemas.toLocaleString()],
              ['Total Showtimes', metrics.showtimesTotal.toLocaleString()],
              ['YouTube Channels / Videos', `${metrics.channels} / ${formatCompact(metrics.channelVideosTotal)}`],
            ],
            links: [
              { label: 'Cinema Films', to: '/admin/cinema-films' },
              { label: 'Channels', to: '/admin/channels' },
            ],
          },
          {
            title: 'Marketplace & Dev API',
            icon: 'solar:case-round-bold',
            rows: [
              ['Live Casting Calls', metrics.openOpportunities.toLocaleString()],
              ['Applications Submitted', metrics.applicationsTotal.toLocaleString()],
              ['Active API Keys / Drafts', `${metrics.apiKeysActive} / ${metrics.socialDrafts}`],
            ],
            links: [
              { label: 'Marketplace', to: '/admin/marketplace' },
              { label: 'API Keys', to: '/admin/api-keys' },
            ],
          },
        ].map((pillar) => (
          <div key={pillar.title} className="rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-bold text-text-primary">{pillar.title}</h3>
                <Icon icon={pillar.icon} className="text-brand text-lg shrink-0" />
              </div>
              <div className="space-y-2.5">
                {pillar.rows.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-text-muted truncate">{k}</span>
                    <span className="font-bold text-text-primary tabular-nums shrink-0">{isLoading ? '—' : v}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-border/60 flex items-center gap-2">
              {pillar.links.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  className="flex-1 text-center py-1.5 px-2.5 rounded-lg bg-surface-2 border border-border text-[11px] font-bold text-text-secondary hover:text-brand hover:border-brand/40 transition"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* ── Row 4: Live Activity Stream + Sync & System Controls ── */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Recent Platform Activity */}
        <div className="xl:col-span-7 rounded-2xl border border-border bg-surface overflow-hidden min-w-0">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surface-2/30">
            <div>
              <h2 className="text-base font-bold text-text-primary">Recent Platform Activity</h2>
              <p className="text-xs text-text-muted mt-0.5">Latest editorial, ingestion, and moderation events</p>
            </div>
            <Link to="/admin/logs" className="text-xs font-bold text-brand hover:underline">
              Full Logs →
            </Link>
          </div>
          <div className="divide-y divide-border">
            {recentActivity.length === 0 ? (
              <div className="p-10 text-center text-xs text-text-muted">No recent events captured yet.</div>
            ) : (
              recentActivity.map((act, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-2/40 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-surface-2 border border-border flex items-center justify-center shrink-0">
                      <Icon icon={getActivityIcon(act.type)} className="text-lg text-brand" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-text-primary truncate">{act.text}</p>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px] text-text-muted">
                        <span className="px-1.5 py-0.5 rounded bg-brand/10 text-brand font-bold uppercase">{act.type}</span>
                        <span>{act.time}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Operations, API Health & Manual Sync Triggers */}
        <div className="xl:col-span-5 space-y-4 min-w-0">
          <div className="rounded-2xl border border-border bg-surface p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-4">API Services &amp; Sync Jobs</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-2.5 mb-4">
              {[
                { name: 'Metadata Engine', status: 'active', icon: 'solar:cpu-linear' },
                { name: 'TMDB Catalog API', status: apiStatus.tmdb, icon: 'solar:clapperboard-linear' },
                { name: 'YouTube Feed API', status: apiStatus.youtube, icon: 'solar:videocamera-record-linear' },
              ].map((svc) => (
                <div key={svc.name} className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-surface-2 border border-border">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon icon={svc.icon} className="text-text-muted shrink-0" width="16" />
                    <span className="text-xs font-bold text-text-primary truncate">{svc.name}</span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold capitalize text-text-muted shrink-0">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        svc.status === 'active' ? 'bg-emerald-500' : svc.status === 'checking' ? 'bg-amber-400 animate-pulse' : 'bg-red-500'
                      }`}
                    />
                    {svc.status}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-border/70">
              {[
                { name: 'Fetch YouTube records', script: 'refresh-videos', last: metrics.lastVideoSync, count: metrics.videos24h },
                { name: 'Update cinema showtimes', script: 'refresh-showtimes', last: metrics.lastShowtimeSync, count: metrics.showtimes24h },
              ].map((job) => (
                <div key={job.script} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-2/60 border border-border">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-text-primary truncate">{job.name}</p>
                      {job.count > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-brand/15 text-brand text-[10px] font-bold">
                          +{job.count} 24h
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      {job.last ? `Last run: ${new Date(job.last).toLocaleString()}` : 'Manual cron trigger'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRunScript(job.script)}
                    className="w-9 h-9 rounded-xl bg-brand/10 border border-brand/25 text-brand flex items-center justify-center hover:bg-brand hover:text-white transition shrink-0 cursor-pointer"
                    title={`Run ${job.name}`}
                  >
                    <Icon icon="solar:play-bold" width="12" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-brand/25 bg-gradient-to-br from-brand/5 via-surface to-surface-2 p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand flex items-center gap-1.5">
                <Icon icon="solar:key-minimalistic-square-bold" />
                Developer API
              </h3>
              <span className="text-[11px] font-bold text-text-primary">{metrics.apiKeysActive} active keys</span>
            </div>
            <p className="text-xs text-text-muted mb-3">
              Manage REST API keys, Free/Pro rate limits, and endpoint permissions.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/api-keys"
                className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-brand text-white text-xs font-bold text-center hover:brightness-110 transition"
              >
                Manage API Keys
              </Link>
              <Link
                to="/developers"
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-3 rounded-xl bg-surface border border-border text-text-primary text-xs font-bold hover:border-brand/40 transition inline-flex items-center gap-1"
              >
                <span>Docs</span>
                <Icon icon="solar:arrow-right-up-linear" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
