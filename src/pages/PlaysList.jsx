import React, { useEffect, useState, useMemo, useRef } from 'react';
import { Link, useLoaderData } from 'react-router';
import ViewAllLink from '../components/ui/ViewAllLink';
import { Icon } from '@iconify/react';
import { fetchPlays, getPlayDateLabel } from '../lib/plays';
import SEO from '../components/SEO';
import ImageWithFallback from '../components/ui/ImageWithFallback';
import MobilePlaysListView from '../components/plays/mobile/MobilePlaysListView';
import DesktopPlayCard from '../components/plays/desktop/DesktopPlayCard';
import PageHeader from '../components/ui/PageHeader';

export default function PlaysList() {
  const loaderData = useLoaderData();
  const seeded = !!loaderData?.seeded && (loaderData.plays?.length ?? 0) > 0;
  const [plays, setPlays] = useState(loaderData?.plays ?? []);
  const [loading, setLoading] = useState(!seeded);
  const skipInitialFetch = useRef(seeded);
  const [activeTab, setActiveTab] = useState('all');
  const [selectedCity, setSelectedCity] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    async function load() {
      const data = await fetchPlays();
      setPlays(data);
      setLoading(false);
    }
    load();
  }, []);

  const counts = useMemo(() => {
    return plays.reduce(
      (acc, play) => {
        acc.all += 1;
        acc[play.status] = (acc[play.status] || 0) + 1;
        if (Number(play.box_office_domestic) > 0) acc.box_office += 1;
        return acc;
      },
      { all: 0, currently_running: 0, upcoming: 0, archived: 0, box_office: 0 }
    );
  }, [plays]);

  // Extract popular theatre cities
  const popularCities = useMemo(() => {
    const cityCounts = new Map();
    for (const p of plays) {
      if (!p.city) continue;
      const primaryCity = p.city.split('&')[0].split('/')[0].trim();
      if (primaryCity) {
        cityCounts.set(primaryCity, (cityCounts.get(primaryCity) || 0) + 1);
      }
    }
    const sorted = Array.from(cityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
    return ['all', ...sorted];
  }, [plays]);

  // Filter plays
  const filtered = useMemo(() => {
    const list = plays.filter((play) => {
      const statusMatch =
        activeTab === 'all'
          ? true
          : activeTab === 'box_office'
            ? Number(play.box_office_domestic) > 0
            : play.status === activeTab;
      
      const cityMatch =
        selectedCity === 'all' ||
        (play.city && play.city.toLowerCase().includes(selectedCity.toLowerCase())) ||
        (play.venue && play.venue.toLowerCase().includes(selectedCity.toLowerCase()));

      const q = search.trim().toLowerCase();
      const searchMatch =
        !q ||
        [play.title, play.playwright, play.director, play.venue, play.city, play.genre]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(q));

      return statusMatch && cityMatch && searchMatch;
    });

    if (activeTab === 'box_office') {
      return [...list].sort((a, b) => (Number(b.box_office_domestic) || 0) - (Number(a.box_office_domestic) || 0));
    }
    return list;
  }, [plays, activeTab, selectedCity, search]);

  // Segmentation buckets
  const runningPlays = useMemo(() => filtered.filter((p) => p.status === 'currently_running'), [filtered]);
  const upcomingPlays = useMemo(() => filtered.filter((p) => p.status === 'upcoming'), [filtered]);
  const archivedPlays = useMemo(() => filtered.filter((p) => p.status === 'archived'), [filtered]);

  // Featured spotlight: Prioritize running or upcoming plays, fallback to key productions
  const featuredPlay = useMemo(() => {
    return (
      plays.find((p) => p.status === 'currently_running') ||
      plays.find((p) => p.status === 'upcoming') ||
      plays.find((p) => p.poster_url && p.title.toLowerCase().includes('dear kaffy')) ||
      plays.find((p) => p.poster_url && p.title.toLowerCase().includes('fela')) ||
      plays[0]
    );
  }, [plays]);

  return (
    <div className="min-h-screen bg-bg text-text-primary pb-24">
      <SEO
        title="Stage & Theatre Plays Index | MuviDB"
        description="Explore Nigerian and African stage plays, theatrical productions, musicals, and live performances worldwide. Track actor stage credits, upcoming runs, and theatre archives."
      />

      {/* Mobile-First Repertoire View (< md) */}
      <MobilePlaysListView
        plays={plays}
        loading={loading}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        selectedCity={selectedCity}
        setSelectedCity={setSelectedCity}
        search={search}
        setSearch={setSearch}
        counts={counts}
        popularCities={popularCities}
        filtered={filtered}
        featuredPlay={featuredPlay}
      />

      {/* Desktop Repertoire View (>= md) */}
      <div className="hidden md:block">
        <PageHeader
          icon="solar:masks-bold"
          eyebrow="Stage Plays & Repertoire"
          title="Stage Plays & Musicals"
          description="Discover live theatrical performances across Lagos, London, Abuja and beyond. Browse active runs at MUSON Centre, Terra Kulture and the National Theatre, upcoming tours, and historic stage archives."
          count={counts.all}
          countLabel="stage productions"
          actions={
            featuredPlay ? (
              <Link
                to={`/plays/${featuredPlay.slug || featuredPlay.id}`}
                className="group block w-full md:w-[380px] lg:w-[420px] border border-border/90 hover:border-brand/70 bg-surface overflow-hidden rounded-2xl shadow-xl shadow-black/20 transition-all duration-300 hover:-translate-y-0.5"
              >
                <div className="grid grid-cols-[120px_1fr] min-h-[180px]">
                  <div className="relative bg-surface-2 overflow-hidden">
                    <ImageWithFallback
                      src={featuredPlay.poster_url || featuredPlay.banner_url}
                      alt={featuredPlay.title}
                      fallbackType="film"
                      name={featuredPlay.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      width={280}
                      sizes="120px"
                    />
                    <span className="absolute left-2 top-2 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-brand text-white shadow-md">
                      Spotlight
                    </span>
                  </div>
                  <div className="p-4 flex flex-col justify-between min-w-0">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-[0.2em] text-brand block mb-1">
                        {featuredPlay.genre || 'Stage Production'}
                      </span>
                      <h2 className="text-base font-black font-heading tracking-tight text-text-primary group-hover:text-brand transition-colors line-clamp-2 leading-snug">
                        {featuredPlay.title}
                      </h2>
                      {(featuredPlay.director || featuredPlay.playwright) && (
                        <p className="text-[11px] text-text-muted mt-1 truncate font-medium">
                          {featuredPlay.director ? `Dir. ${featuredPlay.director}` : `By ${featuredPlay.playwright}`}
                        </p>
                      )}
                    </div>
                    <div className="pt-3 mt-2 border-t border-border/40 flex flex-wrap gap-1.5 text-[10px] font-bold text-text-muted">
                      <span className="border border-border bg-bg/80 px-2 py-0.5 rounded-md flex items-center gap-1 text-text-secondary">
                        <Icon icon="solar:calendar-minimalistic-bold" className="text-brand text-xs" />
                        {getPlayDateLabel(featuredPlay, 'Date TBA')}
                      </span>
                      <span className="border border-border bg-bg/80 px-2 py-0.5 rounded-md flex items-center gap-1 text-text-secondary truncate max-w-[170px]">
                        <Icon icon="solar:map-point-bold" className="text-brand text-xs shrink-0" />
                        <span className="truncate">{featuredPlay.venue || featuredPlay.city || 'Venue TBA'}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            ) : null
          }
        >
          {/* Status Segment Tabs */}
          <div className="grid grid-cols-5 border border-border bg-surface divide-x divide-border rounded-2xl overflow-hidden shadow-lg shadow-black/10 max-w-2xl">
            {[
              { id: 'all', label: 'All Plays', count: counts.all },
              { id: 'currently_running', label: 'On Stage', count: counts.currently_running, highlight: 'emerald' },
              { id: 'upcoming', label: 'Upcoming', count: counts.upcoming, highlight: 'blue' },
              { id: 'box_office', label: 'Box Office', count: counts.box_office, highlight: 'amber' },
              { id: 'archived', label: 'Archive', count: counts.archived },
            ].map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`px-3.5 py-3 text-left transition-all duration-200 cursor-pointer select-none ${
                    isActive ? 'bg-brand text-white shadow-xs' : 'hover:bg-surface-2 text-text-primary'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="block text-xl font-black font-heading leading-none">
                      {item.count || 0}
                    </span>
                    {item.highlight === 'emerald' && (
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    )}
                    {item.highlight === 'blue' && (
                      <span className="h-2 w-2 rounded-full bg-blue-400" />
                    )}
                    {item.highlight === 'amber' && (
                      <span className="h-2 w-2 rounded-full bg-amber-400" />
                    )}
                  </div>
                  <span
                    className={`mt-1 block text-[10px] font-black uppercase tracking-[0.14em] ${
                      isActive ? 'text-white/80' : 'text-text-muted'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </PageHeader>

        <section className="relative">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-x border-border">
          </div>
        </section>

        {/* Discovery & Search Bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
            {/* City / Venue Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none flex-1">
              <span className="text-xs font-bold text-text-muted mr-1.5 shrink-0 flex items-center gap-1">
                <Icon icon="solar:map-point-bold" className="text-brand" />
                City:
              </span>
              {popularCities.map((c) => {
                const isSelected = selectedCity === c;
                return (
                  <button
                    key={c}
                    onClick={() => setSelectedCity(c)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold capitalize whitespace-nowrap transition-colors cursor-pointer select-none ${
                      isSelected
                        ? 'bg-brand text-white shadow-xs'
                        : 'bg-surface border border-border text-text-muted hover:text-text-primary hover:border-brand/40'
                    }`}
                  >
                    {c === 'all' ? 'All Locations' : c}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative w-full md:w-80 group">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-brand transition-colors text-base"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search play, venue, playwright..."
                className="w-full h-11 bg-surface border border-border rounded-xl pl-10 pr-4 text-xs sm:text-sm text-text-primary outline-none placeholder:text-text-muted focus:border-brand transition-colors shadow-xs"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-28">
              <div className="w-10 h-10 border-4 border-brand border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-24 bg-surface/40 border-2 border-dashed border-border rounded-3xl mt-8">
              <div className="w-16 h-16 rounded-2xl bg-brand/10 border border-brand/20 flex items-center justify-center text-brand mx-auto mb-4">
                <Icon icon="solar:masks-linear" className="w-8 h-8 opacity-60" />
              </div>
              <h3 className="text-xl font-bold text-text-primary mb-1">No theatrical productions found</h3>
              <p className="text-xs text-text-muted max-w-sm mx-auto leading-relaxed">
                No stage plays match your search query or location filter.
              </p>
              {(search || selectedCity !== 'all' || activeTab !== 'all') && (
                <button
                  onClick={() => {
                    setSearch('');
                    setSelectedCity('all');
                    setActiveTab('all');
                  }}
                  className="mt-5 px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-brand/20 cursor-pointer"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          ) : search.trim() || activeTab !== 'all' ? (
            /* Filtered View: Active category or search query */
            <div className="pt-8">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.24em] text-brand mb-1">
                    {search.trim() ? 'Search Results' : activeTab === 'currently_running' ? 'Active Stage Runs' : activeTab === 'upcoming' ? 'Opening Soon' : activeTab === 'box_office' ? 'Theatrical Box Office Rankings' : 'Classic Archive'}
                  </p>
                  <h2 className="font-heading text-2xl sm:text-3xl font-black text-text-primary">
                    {filtered.length} {filtered.length === 1 ? 'Production' : 'Productions'} Found
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                {filtered.map((play) => (
                  <DesktopPlayCard key={play.id} play={play} />
                ))}
              </div>
            </div>
          ) : (
            /* Segmented Overview View */
            <div className="space-y-16 pt-8">
              {/* 1. Currently on Stage / Live Runs Section */}
              <section>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                      </span>
                      <p className="text-[10px] font-black uppercase tracking-[0.24em] text-emerald-400">
                        Live on Stage
                      </p>
                    </div>
                    <h2 className="font-heading text-2xl sm:text-3xl font-black text-text-primary">
                      Currently Running Productions
                    </h2>
                  </div>
                  <ViewAllLink
                    onClick={() => setActiveTab('currently_running')}
                    total={counts.currently_running}
                    shown={runningPlays.length}
                    label={(_remaining, total) => `View all on stage (${total})`}
                  />
                </div>

                {runningPlays.length === 0 ? (
                  <div className="bg-surface/60 border border-border/80 rounded-2xl p-8 text-center">
                    <Icon icon="solar:ticket-bold" className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-40" />
                    <p className="text-sm font-bold text-text-primary">No productions live on stage this week</p>
                    <p className="text-xs text-text-muted mt-1">Check the upcoming productions below for dates and venue announcements.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                    {runningPlays.map((play) => (
                      <DesktopPlayCard key={play.id} play={play} />
                    ))}
                  </div>
                )}
              </section>

              {/* 2. Upcoming Productions Section */}
              <section>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Icon icon="solar:calendar-bold" className="text-blue-400 text-sm" />
                      <p className="text-[10px] font-black uppercase tracking-[0.24em] text-blue-400">
                        Opening Soon
                      </p>
                    </div>
                    <h2 className="font-heading text-2xl sm:text-3xl font-black text-text-primary">
                      Upcoming Stage Productions
                    </h2>
                  </div>
                  <ViewAllLink
                    onClick={() => setActiveTab('upcoming')}
                    total={counts.upcoming}
                    shown={upcomingPlays.length}
                    label={(_remaining, total) => `View all upcoming (${total})`}
                  />
                </div>

                {upcomingPlays.length === 0 ? (
                  <div className="bg-surface/60 border border-border/80 rounded-2xl p-8 text-center">
                    <Icon icon="solar:calendar-linear" className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-40" />
                    <p className="text-sm font-bold text-text-primary">No upcoming productions scheduled yet</p>
                    <p className="text-xs text-text-muted mt-1">New dates are continuously added as theatre companies announce tours.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                    {upcomingPlays.map((play) => (
                      <DesktopPlayCard key={play.id} play={play} />
                    ))}
                  </div>
                )}
              </section>

              {/* 3. Repertoire & Classic Archive Section */}
              <section>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Icon icon="solar:archive-bold" className="text-brand text-sm" />
                      <p className="text-[10px] font-black uppercase tracking-[0.24em] text-brand">
                        Theatrical Heritage
                      </p>
                    </div>
                    <h2 className="font-heading text-2xl sm:text-3xl font-black text-text-primary">
                      Stage Archive &amp; Historic Works
                    </h2>
                  </div>
                  <button
                    onClick={() => setActiveTab('archived')}
                    className="text-xs font-bold text-brand hover:text-brand-hover flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    Explore full archive ({counts.archived})
                    <Icon icon="solar:arrow-right-linear" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                  {archivedPlays.slice(0, 15).map((play) => (
                    <DesktopPlayCard key={play.id} play={play} />
                  ))}
                </div>

                {archivedPlays.length > 15 && (
                  <div className="text-center pt-8">
                    <button
                      onClick={() => setActiveTab('archived')}
                      className="px-6 py-3 rounded-xl bg-surface border border-border hover:border-brand text-text-primary font-bold text-xs transition-all hover:shadow-lg inline-flex items-center gap-2 cursor-pointer"
                    >
                      View All {archivedPlays.length} Archive Productions
                      <Icon icon="solar:arrow-right-linear" />
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
