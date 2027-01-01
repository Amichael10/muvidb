import React, { useEffect, useMemo, useRef, useState } from 'react';

const clampBucket = (n) => {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.max(1, Math.min(10, Math.round(num)));
};

export const matchesScoreFilter = (score, filter) => {
  if (!filter) return true;
  const b = clampBucket(score);
  if (b == null) return false;
  if (filter.type === 'exact') return b === filter.value;
  if (filter.type === 'band') {
    if (filter.value === 'loved') return b >= 8;
    if (filter.value === 'mixed') return b >= 5 && b <= 7;
    if (filter.value === 'critical') return b <= 4;
  }
  return true;
};

/**
 * Animated Letterboxd-style Liquid Glass Rating Distribution Histogram.
 * - Bars grow upward with staggered spring-like easing when scrolled into view.
 * - Average score counts up smoothly (respects prefers-reduced-motion).
 * - Sentiment split bar expands smoothly left-to-right.
 * - Automatically stays hidden when fewer than `minCount` scored ratings exist.
 */
export default function RatingHistogram({
  reviews = [],
  externalReviews = [],
  activeFilter = null,
  onFilterChange,
  minCount = 3,
}) {
  const cardRef = useRef(null);
  const [entered, setEntered] = useState(false);
  const [displayAvg, setDisplayAvg] = useState(0);

  const stats = useMemo(() => {
    const buckets = Array(10).fill(0);
    let total = 0;
    let sum = 0;
    let communityCount = 0;
    let audienceCount = 0;

    for (const r of reviews) {
      const b = clampBucket(r?.rating);
      if (b == null) continue;
      buckets[b - 1] += 1;
      total += 1;
      sum += Number(r.rating);
      communityCount += 1;
    }

    for (const r of externalReviews) {
      const b = clampBucket(r?.sentiment_score);
      if (b == null) continue;
      buckets[b - 1] += 1;
      total += 1;
      sum += Number(r.sentiment_score);
      audienceCount += 1;
    }

    if (total < minCount) return null;

    const maxBucket = Math.max(...buckets, 1);
    const avg = sum / total;
    const loved = buckets[7] + buckets[8] + buckets[9];
    const mixed = buckets[4] + buckets[5] + buckets[6];
    const critical = buckets[0] + buckets[1] + buckets[2] + buckets[3];

    // Largest-remainder rounding so Loved + Mixed + Critical always sum to 100%
    const raw = [
      (loved / total) * 100,
      (mixed / total) * 100,
      (critical / total) * 100,
    ];
    const floors = raw.map(Math.floor);
    let rem = 100 - floors.reduce((a, b) => a + b, 0);
    raw
      .map((v, i) => ({ i, frac: v - floors[i] }))
      .sort((a, b) => b.frac - a.frac)
      .slice(0, rem)
      .forEach(({ i }) => {
        floors[i] += 1;
      });
    const [lovedPct, mixedPct, criticalPct] = floors;

    return {
      buckets,
      maxBucket,
      total,
      avg,
      loved,
      mixed,
      critical,
      communityCount,
      audienceCount,
      lovedPct,
      mixedPct,
      criticalPct,
    };
  }, [reviews, externalReviews, minCount]);

  // Trigger entrance animation once when scrolled into view
  useEffect(() => {
    if (!stats) return;
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !('IntersectionObserver' in window)) {
      setEntered(true);
      setDisplayAvg(stats.avg);
      return;
    }

    const node = cardRef.current;
    if (!node) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setEntered(true);
          obs.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, [stats]);

  // Smooth count-up for average score once entered
  useEffect(() => {
    if (!entered || !stats) return;
    const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayAvg(stats.avg);
      return;
    }

    let rafId = null;
    const duration = 680;
    const start = performance.now();
    const target = stats.avg;

    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayAvg(target * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayAvg(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  }, [entered, stats]);

  if (!stats) return null;

  const toggleExact = (score) => {
    if (!onFilterChange) return;
    if (activeFilter?.type === 'exact' && activeFilter.value === score) {
      onFilterChange(null);
    } else {
      onFilterChange({ type: 'exact', value: score });
    }
  };

  const toggleBand = (band) => {
    if (!onFilterChange) return;
    if (activeFilter?.type === 'band' && activeFilter.value === band) {
      onFilterChange(null);
    } else {
      onFilterChange({ type: 'band', value: band });
    }
  };

  const filterLabel =
    activeFilter?.type === 'exact'
      ? `Showing ${activeFilter.value}/10 ratings`
      : activeFilter?.type === 'band'
        ? activeFilter.value === 'loved'
          ? 'Showing Loved (8–10)'
          : activeFilter.value === 'mixed'
            ? 'Showing Mixed (5–7)'
            : 'Showing Critical (1–4)'
        : null;

  return (
    <div
      ref={cardRef}
      className="rounded-3xl liquid-glass p-4 sm:p-5 space-y-4 overflow-hidden"
    >
      <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6">
        {/* Left: Bold Animated Average Score */}
        <div className="flex sm:flex-col items-baseline sm:items-start justify-between sm:justify-end gap-2 shrink-0 sm:min-w-[112px]">
          <div className="flex items-baseline gap-1">
            <span className="font-heading font-black text-4xl sm:text-5xl leading-none tracking-tight text-text-primary tabular-nums">
              {(entered ? displayAvg : 0).toFixed(1)}
            </span>
            <span className="text-xs font-bold text-text-muted">/10</span>
          </div>
          <div className="text-right sm:text-left">
            <div className="flex items-center sm:justify-start justify-end gap-0.5 text-amber-400">
              {[1, 2, 3, 4, 5].map((i) => {
                const filled = stats.avg / 2 >= i - 0.25;
                return (
                  <svg
                    key={i}
                    viewBox="0 0 24 24"
                    className={`w-3.5 h-3.5 transition-all duration-300 ${
                      filled ? 'fill-amber-400' : 'fill-text-muted/25'
                    } ${entered ? 'opacity-100 scale-100' : 'opacity-0 scale-50'}`}
                    style={{ transitionDelay: `${140 + i * 55}ms` }}
                    aria-hidden="true"
                  >
                    <path d="M12 2.5l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7L12 17.7 6.1 20.9l1.2-6.7-4.9-4.7 6.7-.9L12 2.5z" />
                  </svg>
                );
              })}
            </div>
            <p className="text-[11px] font-semibold text-text-muted mt-1 tabular-nums">
              {stats.total.toLocaleString()} rating{stats.total !== 1 ? 's' : ''}
            </p>
          </div>
        </div>

        {/* Right: Staggered Animated 1–10 Vertical Bar Histogram */}
        <div className="flex-1 min-w-0">
          <div
            className="h-[76px] sm:h-[88px] flex items-end gap-1.5 sm:gap-2"
            role="group"
            aria-label="Rating distribution from 1 to 10"
          >
            {stats.buckets.map((count, idx) => {
              const score = idx + 1;
              const isPeak = count > 0 && count === stats.maxBucket;
              const isSelected = activeFilter?.type === 'exact' && activeFilter.value === score;
              const isDimmed =
                activeFilter != null &&
                !matchesScoreFilter(score, activeFilter);
              const pct = count > 0 ? Math.max(10, Math.round((count / stats.maxBucket) * 100)) : 4;

              return (
                <button
                  key={score}
                  type="button"
                  disabled={count === 0}
                  onClick={() => toggleExact(score)}
                  title={`${score}/10 — ${count} rating${count !== 1 ? 's' : ''}`}
                  aria-label={`${score} out of 10: ${count} ratings`}
                  className={`group flex-1 h-full flex flex-col items-center justify-end gap-1 transition-opacity ${
                    count === 0 ? 'cursor-default' : 'cursor-pointer'
                  } ${isDimmed ? 'opacity-30' : 'opacity-100'}`}
                >
                  <span
                    className={`text-[9px] font-black tabular-nums leading-none transition-all duration-300 ${
                      isSelected || isPeak
                        ? entered
                          ? 'opacity-100 translate-y-0 text-text-primary'
                          : 'opacity-0 translate-y-1 text-text-primary'
                        : 'opacity-0 group-hover:opacity-100 text-text-muted'
                    }`}
                    style={{ transitionDelay: `${300 + idx * 40}ms` }}
                  >
                    {count > 0 ? count : ''}
                  </span>
                  <div
                    className={`w-full rounded-t-[6px] rounded-b-[2px] ${
                      isSelected
                        ? 'bg-brand shadow-[0_0_16px_rgba(255,90,31,0.55)]'
                        : isPeak
                          ? 'bg-brand/85 group-hover:bg-brand'
                          : count > 0
                            ? 'bg-text-primary/25 group-hover:bg-brand/60'
                            : 'bg-text-primary/8'
                    }`}
                    style={{
                      height: entered ? `${pct}%` : '0%',
                      transition: `height 620ms cubic-bezier(0.22, 1, 0.36, 1) ${idx * 40}ms, background-color 200ms ease, box-shadow 200ms ease`,
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 mt-1.5">
            {stats.buckets.map((_, idx) => (
              <span
                key={idx}
                className={`flex-1 text-center text-[9px] font-bold tabular-nums ${
                  activeFilter?.type === 'exact' && activeFilter.value === idx + 1
                    ? 'text-brand'
                    : 'text-text-muted'
                }`}
              >
                {idx + 1}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Hairline Animated Sentiment Split Bar (Tap to filter) */}
      <div className="space-y-2 pt-3 border-t border-border/50">
        <div className="h-2 rounded-full overflow-hidden flex gap-0.5 bg-surface-2/60">
          {stats.lovedPct > 0 && (
            <button
              type="button"
              onClick={() => toggleBand('loved')}
              aria-label={`Filter loved ratings (${stats.lovedPct}%)`}
              className="h-full bg-emerald-400/90 hover:bg-emerald-400 cursor-pointer"
              style={{
                width: entered ? `${stats.lovedPct}%` : '0%',
                transition: 'width 700ms cubic-bezier(0.22, 1, 0.36, 1) 240ms',
              }}
            />
          )}
          {stats.mixedPct > 0 && (
            <button
              type="button"
              onClick={() => toggleBand('mixed')}
              aria-label={`Filter mixed ratings (${stats.mixedPct}%)`}
              className="h-full bg-amber-400/90 hover:bg-amber-400 cursor-pointer"
              style={{
                width: entered ? `${stats.mixedPct}%` : '0%',
                transition: 'width 700ms cubic-bezier(0.22, 1, 0.36, 1) 360ms',
              }}
            />
          )}
          {stats.criticalPct > 0 && (
            <button
              type="button"
              onClick={() => toggleBand('critical')}
              aria-label={`Filter critical ratings (${stats.criticalPct}%)`}
              className="h-full bg-rose-400/90 hover:bg-rose-400 cursor-pointer"
              style={{
                width: entered ? `${stats.criticalPct}%` : '0%',
                transition: 'width 700ms cubic-bezier(0.22, 1, 0.36, 1) 480ms',
              }}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => toggleBand('loved')}
              className={`inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
                activeFilter?.type === 'band' && activeFilter.value === 'loved' ? 'text-emerald-400' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Loved {stats.lovedPct}%</span>
            </button>
            <button
              type="button"
              onClick={() => toggleBand('mixed')}
              className={`inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
                activeFilter?.type === 'band' && activeFilter.value === 'mixed' ? 'text-amber-400' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>Mixed {stats.mixedPct}%</span>
            </button>
            <button
              type="button"
              onClick={() => toggleBand('critical')}
              className={`inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
                activeFilter?.type === 'band' && activeFilter.value === 'critical' ? 'text-rose-400' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              <span>Critical {stats.criticalPct}%</span>
            </button>
          </div>

          {filterLabel ? (
            <button
              type="button"
              onClick={() => onFilterChange?.(null)}
              className="px-2.5 py-0.5 rounded-full bg-brand/15 text-brand font-bold cursor-pointer hover:bg-brand/25 transition-colors"
            >
              {filterLabel} · Clear ×
            </button>
          ) : (
            <span className="text-text-muted font-semibold">
              {[
                stats.communityCount > 0 && `MuviDB (${stats.communityCount})`,
                stats.audienceCount > 0 && `YouTube (${stats.audienceCount})`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
