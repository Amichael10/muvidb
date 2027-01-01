import React from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import ImageWithFallback from '../ui/ImageWithFallback';
import { formatFilmTitle, formatNaira, formatViews } from '../../utils/format';
import { getFilmPoster } from '../../lib/filmImages';

const fmtCompactNaira = (n) => {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return `₦${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `₦${(num / 1_000_000).toFixed(1)}M`;
  return formatNaira(num);
};

export default function MobileBoxOfficeView({
  activeSection = 'cinema',
  onSectionChange,
  cinemaTab = 'all',
  setCinemaTab,
  playsTab = 'all',
  setPlaysTab,
  youtubeTab = 'all',
  setYoutubeTab,
  cinemaTabs = [],
  playsTabs = [],
  youtubeTabs = [],
  searchQuery = '',
  setSearchQuery,
  filteredFilms = [],
  filteredPlays = [],
  filteredYoutube = [],
  totalCinemaGross = 0,
  totalPlaysGross = 0,
  billionClubCount = 0,
  totalTicketsSold = 0,
  totalYoutubeViews = 0,
  tenMillionCount = 0,
  loading = false,
  onSelectFilm,
  onSelectYoutubeFilm,
}) {
  const sectionMeta = {
    cinema: { accent: 'text-brand', bar: 'bg-brand', title: 'Cinema Charts', label: 'Theatrical Box Office' },
    plays: { accent: 'text-purple-400', bar: 'bg-purple-500', title: 'Stage Charts', label: 'Live Theatre Gross' },
    youtube: { accent: 'text-red-500', bar: 'bg-red-500', title: 'YouTube Charts', label: 'Most-Viewed Films' },
  }[activeSection] || { accent: 'text-brand', bar: 'bg-brand', title: 'Box Office', label: 'Charts' };

  const subTabs = activeSection === 'cinema' ? cinemaTabs : activeSection === 'plays' ? playsTabs : youtubeTabs;
  const activeSubTab = activeSection === 'cinema' ? cinemaTab : activeSection === 'plays' ? playsTab : youtubeTab;
  const setSubTab = activeSection === 'cinema' ? setCinemaTab : activeSection === 'plays' ? setPlaysTab : setYoutubeTab;

  const list = activeSection === 'cinema' ? filteredFilms : activeSection === 'plays' ? filteredPlays : filteredYoutube;
  const maxVal =
    activeSection === 'youtube'
      ? Number(list[0]?.view_count || 1)
      : Number(list[0]?.box_office_domestic || 1);

  return (
    <div className="md:hidden w-full bg-bg text-text-primary pb-28">
      {/* Compact Hero */}
      <div className="px-4 pt-5 pb-3">
        <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${sectionMeta.accent}`}>
          {sectionMeta.label}
        </p>
        <h1 className="font-heading text-2xl font-black tracking-tight mt-0.5">{sectionMeta.title}</h1>
      </div>

      {/* Sticky Liquid Glass Switcher */}
      <div className="sticky top-[72px] z-30 liquid-glass-bar px-3.5 py-2.5 space-y-2.5">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full liquid-glass-pill">
          {[
            { id: 'cinema', label: 'Cinema' },
            { id: 'plays', label: 'Stage' },
            { id: 'youtube', label: 'YouTube' },
          ].map((sec) => {
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onSectionChange?.(sec.id)}
                className={`py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  active
                    ? sec.id === 'plays'
                      ? 'liquid-glass-active text-purple-400'
                      : sec.id === 'youtube'
                        ? 'liquid-glass-active text-red-500'
                        : 'liquid-glass-active text-brand'
                    : 'text-text-muted'
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Icon
              icon="solar:magnifer-linear"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
              width="14"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeSection}...`}
              className="w-full h-9 pl-8 pr-7 rounded-full liquid-glass-tile text-xs text-text-primary placeholder:text-text-muted outline-none focus:ring-2 focus:ring-brand/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted"
              >
                <Icon icon="solar:close-circle-bold" width="14" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          {subTabs.map((t) => {
            const active = activeSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold transition active:scale-95 cursor-pointer ${
                  active ? `${sectionMeta.bar} text-white shadow-sm` : 'liquid-glass-tile text-text-secondary'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hairline KPI Strip */}
      <div className="mx-4 mt-4 rounded-2xl liquid-glass py-3 px-2 flex items-center justify-around text-center">
        {activeSection === 'cinema' && (
          <>
            <div className="flex-1">
              <p className="text-base font-black font-heading text-brand tabular-nums">
                {fmtCompactNaira(totalCinemaGross)}
              </p>
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Cinema Total</p>
            </div>
            <div className="w-px h-7 bg-border/60" />
            <div className="flex-1">
              <p className="text-base font-black font-heading text-text-primary tabular-nums">{billionClubCount}</p>
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">₦1B Club</p>
            </div>
            <div className="w-px h-7 bg-border/60" />
            <div className="flex-1">
              <p className="text-base font-black font-heading text-text-primary tabular-nums">{filteredFilms.length}</p>
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Titles</p>
            </div>
          </>
        )}
        {activeSection === 'plays' && (
          <>
            <div className="flex-1">
              <p className="text-base font-black font-heading text-purple-400 tabular-nums">
                {fmtCompactNaira(totalPlaysGross)}
              </p>
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Stage Total</p>
            </div>
            <div className="w-px h-7 bg-border/60" />
            <div className="flex-1">
              <p className="text-base font-black font-heading text-text-primary tabular-nums">
                {totalTicketsSold.toLocaleString()}
              </p>
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Tickets</p>
            </div>
          </>
        )}
        {activeSection === 'youtube' && (
          <>
            <div className="flex-1">
              <p className="text-base font-black font-heading text-red-500 tabular-nums">
                {formatViews(totalYoutubeViews)}
              </p>
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">Total Views</p>
            </div>
            <div className="w-px h-7 bg-border/60" />
            <div className="flex-1">
              <p className="text-base font-black font-heading text-text-primary tabular-nums">{tenMillionCount}</p>
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mt-0.5">10M+ Club</p>
            </div>
          </>
        )}
      </div>

      {/* Ranked Leaderboard */}
      <div className="px-4 pt-4 space-y-2.5">
        {loading ? (
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-[78px] rounded-2xl bg-surface-2 animate-pulse" />
          ))
        ) : list.length > 0 ? (
          list.map((item, idx) => {
            const rank = idx + 1;
            const val = activeSection === 'youtube' ? Number(item.view_count || 0) : Number(item.box_office_domestic || 0);
            const pct = Math.max(4, Math.min(100, (val / maxVal) * 100));
            const metric =
              activeSection === 'youtube' ? formatViews(item.view_count) : fmtCompactNaira(item.box_office_domestic);
            const href =
              activeSection === 'plays'
                ? `/plays/${item.slug || item.id}`
                : activeSection === 'cinema'
                  ? `/films/${item.slug || item.id}/box-office`
                  : `/films/${item.slug || item.id}`;
            const poster = activeSection === 'plays' ? item.poster_url || item.banner_url : getFilmPoster(item);

            return (
              <div
                key={item.id || idx}
                className="rounded-2xl liquid-glass p-3 flex items-center gap-3 active:scale-[0.99] transition-transform"
              >
                <span
                  className={`w-7 text-center font-heading font-black text-base tabular-nums shrink-0 ${
                    rank === 1
                      ? 'text-amber-400'
                      : rank === 2
                        ? 'text-slate-300'
                        : rank === 3
                          ? 'text-amber-700'
                          : 'text-text-muted'
                  }`}
                >
                  {rank}
                </span>

                <Link to={href} className="w-11 aspect-[2/3] rounded-xl overflow-hidden bg-surface-2 shrink-0">
                  <ImageWithFallback
                    src={poster}
                    alt={item.title}
                    fallbackType="film"
                    name={item.title}
                    className="w-full h-full object-cover"
                    width={100}
                  />
                </Link>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={href} className="min-w-0">
                      <p className="text-sm font-bold text-text-primary line-clamp-1 leading-tight">
                        {formatFilmTitle(item.title)}
                      </p>
                      <p className="text-[10px] text-text-muted line-clamp-1 mt-0.5">
                        {activeSection === 'plays'
                          ? [item.venue, item.year].filter(Boolean).join(' · ')
                          : [item.year, item.distributor || item.genres?.[0]].filter(Boolean).join(' · ')}
                      </p>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeSection === 'cinema') onSelectFilm?.(item);
                        else if (activeSection === 'youtube') onSelectYoutubeFilm?.(item);
                      }}
                      className={`shrink-0 text-right font-heading font-black text-sm tabular-nums ${sectionMeta.accent} ${
                        activeSection !== 'plays' ? 'cursor-pointer' : 'pointer-events-none'
                      }`}
                    >
                      {metric}
                    </button>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                    <div className={`h-full rounded-full ${sectionMeta.bar}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="rounded-3xl liquid-glass p-10 text-center text-xs font-bold text-text-muted">
            No matching titles in this chart.
          </div>
        )}
      </div>
    </div>
  );
}
