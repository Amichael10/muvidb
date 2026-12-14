/**
 * Daily Stealth Ticket Ingestion Engine: Reach Cinema (Fusion Intel)
 *
 * Pulls yesterday's completed showtimes across all 25 Reach Cinema branches,
 * extracting live ticket admissions (seatsSold), estimated revenue, and hall occupancy.
 *
 * Safety / Anti-Ban:
 * - Runs once daily.
 * - Jittered 600ms - 900ms delay between branch requests.
 * - Entire nationwide scan takes under 25 seconds.
 */

import fs from 'fs';
import path from 'path';
import { supabase } from './lib/db.js';
import { startSyncLog } from './lib/sync.js';
import { cinemaFetch } from '../api/_lib/cinema-adapters/cinema-fetch.js';
import { cleanCinemaListingTitle } from '../api/_lib/cinema-adapters/index.js';

const DEFAULT_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiQ2luZW1hQXBpIiwiQ2luZW1hSWQiOiJ2aXYtMjdmZDQxZGMiLCJuYmYiOjE3NzAzOTkwNjAsImV4cCI6MTgwMTkzNTA2MCwiaWF0IjoxNzcwMzk5MDYwLCJpc3MiOiJodHRwczovL2Z1c2lvbmludGVsLmlvIiwiYXVkIjoiVXNlciJ9.BivgaldX_3fh-iwGNlbGeIHcC4TF9QmlT7-nGfjHoEs';
const JWT = process.env.REACH_CINEMA_JWT || DEFAULT_JWT;

const BASE = 'https://max-api-readonly.fusionintel.io/api/v1';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchReachShowtimes(url: string, branchJwt: string): Promise<Response> {
  const tokens = [...new Set([branchJwt, JWT, DEFAULT_JWT].filter(Boolean))];
  let lastErr: Error | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const token = tokens[Math.min(attempt, tokens.length - 1)];
    try {
      const res = await cinemaFetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
        timeoutMs: 18000,
      });
      if (res.ok) return res;
      if ((res.status === 401 || res.status === 403) && attempt === 0 && tokens.length > 1) {
        continue;
      }
      return res;
    } catch (err: any) {
      lastErr = err;
      await sleep(800);
    }
  }
  throw lastErr || new Error('Reach ticket fetch failed');
}

function getTargetDateRange(): { dateFrom: string; dateTo: string; yesterdayStr: string } {
  // Query yesterday through today in Africa/Lagos (WAT, UTC+1)
  const lagosNow = new Date(Date.now() + 60 * 60 * 1000);
  const lagosYesterday = new Date(lagosNow.getTime() - 24 * 60 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  const yesterdayStr = fmt(lagosYesterday);
  const todayStr = fmt(lagosNow);

  return {
    dateFrom: yesterdayStr,
    dateTo: todayStr,
    yesterdayStr,
  };
}

export async function syncReachTicketSales() {
  console.log('---------------------------------------------------------');
  console.log('🎟️ REACH CINEMA DAILY TICKET & ADMISSION SYNC 🇳🇬');
  console.log(`Started at: ${new Date().toISOString()}`);
  console.log('---------------------------------------------------------');

  const { dateFrom, dateTo, yesterdayStr } = getTargetDateRange();
  console.log(`Auditing ticket sales window: ${dateFrom} to ${dateTo}...`);

  // Load mapped branches: first from Supabase cinemas table, with fallback to local catalogue
  const branches: Array<{ id: string; name: string; jwt: string }> = [];

  try {
    const { data: dbCinemas } = await supabase
      .from('cinemas')
      .select('id, name, scrape_config')
      .eq('scrape_adapter', 'reach_cinema')
      .eq('scrape_enabled', true);

    if (dbCinemas && dbCinemas.length > 0) {
      for (const c of dbCinemas) {
        const extId = c.scrape_config?.externalCinemaId;
        if (extId) {
          branches.push({
            id: extId,
            name: c.name,
            jwt: c.scrape_config?.jwt || JWT,
          });
        }
      }
    }
  } catch (err: any) {
    console.warn('⚠️ Could not load branches from Supabase:', err.message);
  }

  if (branches.length === 0) {
    const catPath = path.join(process.cwd(), 'scratch', 'reach-catalogue.json');
    if (fs.existsSync(catPath)) {
      const cat = JSON.parse(fs.readFileSync(catPath, 'utf8'));
      for (const [_, v] of Object.entries<any>(cat)) {
        if (v.branches) {
          for (const b of v.branches) {
            if (b.id && b.isActive !== false) {
              branches.push({ id: b.id, name: b.name, jwt: b.jwt || v.jwt || JWT });
            }
          }
        }
      }
    }
  }

  if (branches.length === 0) {
    console.error('❌ No active Reach Cinema branches found to sync!');
    return;
  }

  console.log(`Loaded ${branches.length} active Reach branches.`);

  interface LocationStats {
    ticketsSold: number;
    estimatedRevenue: number;
    screeningsCount: number;
  }

  interface FilmDailyAggregate {
    filmTitle: string;
    ticketsSold: number;
    totalCapacity: number;
    estimatedRevenue: number;
    screeningsCount: number;
    activeBranches: Set<string>;
    locationBreakdown: Record<string, LocationStats>;
    avgTicketPrice: number;
  }

  const syncLog = await startSyncLog('reach_ticket_sales', `Syncing Reach Cinema admissions (${dateFrom}..${dateTo})...`);
  const filmMap = new Map<string, FilmDailyAggregate>();

  let successfulBranches = 0;
  let failedBranches = 0;

  for (const branch of branches) {
    const url = `${BASE}/Showtimes/get-showtimes?cinemaId=${encodeURIComponent(
      branch.id
    )}&DateFrom=${dateFrom}&DateTo=${dateTo}`;

    try {
      const res = await fetchReachShowtimes(url, branch.jwt || JWT);

      if (res.ok) {
        const json = await res.json();
        const rows: any[] = json.data || [];

        for (const row of rows) {
          const rawFilm = (row.film || '').trim();
          if (!rawFilm) continue;

          const sold = Number(row.seatsSold || 0);
          const capacity = Number(row.totalSeats || 0);

          // Get minimum ticket price
          const tickets: any[] = row.priceCard?.tickets || [];
          const prices = tickets
            .map((t) => Number(t.price))
            .filter((p) => !isNaN(p) && p > 0);
          const basePrice = prices.length > 0 ? Math.min(...prices) : 5000;

          if (!filmMap.has(rawFilm)) {
            filmMap.set(rawFilm, {
              filmTitle: rawFilm,
              ticketsSold: 0,
              totalCapacity: 0,
              estimatedRevenue: 0,
              screeningsCount: 0,
              activeBranches: new Set(),
              locationBreakdown: {},
              avgTicketPrice: basePrice,
            });
          }

          const entry = filmMap.get(rawFilm)!;
          entry.screeningsCount++;
          entry.ticketsSold += sold;
          entry.totalCapacity += capacity;
          entry.estimatedRevenue += sold * basePrice;
          if (sold > 0) {
            entry.activeBranches.add(branch.name);
            if (!entry.locationBreakdown[branch.name]) {
              entry.locationBreakdown[branch.name] = {
                ticketsSold: 0,
                estimatedRevenue: 0,
                screeningsCount: 0,
              };
            }
            entry.locationBreakdown[branch.name].ticketsSold += sold;
            entry.locationBreakdown[branch.name].estimatedRevenue += sold * basePrice;
            entry.locationBreakdown[branch.name].screeningsCount += 1;
          }
        }
        successfulBranches++;
      } else {
        failedBranches++;
        console.warn(`  ⚠️ ${branch.name} (${branch.id}) returned HTTP ${res.status}`);
      }
    } catch (err: any) {
      failedBranches++;
      console.warn(`  ⚠️ ${branch.name} (${branch.id}) failed: ${err?.message || err}`);
    }

    // Stealth jitter delay: 600ms - 900ms
    await sleep(600 + Math.random() * 300);
  }

  console.log(`\nCompleted scan across ${successfulBranches}/${branches.length} branches (${failedBranches} failed).`);

  if (successfulBranches === 0) {
    await syncLog.fail(new Error(`All ${branches.length} Reach branches failed during ticket admissions scan.`));
    process.exitCode = 1;
    return;
  }

  // Save/Update in Database
  let updatedFilms = 0;

  for (const [rawTitle, stats] of filmMap.entries()) {
    if (stats.ticketsSold === 0) continue;
    syncLog.counters.processed++;

    // Fuzzy look up in films (strip format/screening suffixes first)
    const stripped = cleanCinemaListingTitle(rawTitle) || rawTitle;
    const cleanSearch = stripped.replace(/^(agbara\s*nla).*/i, '$1').trim();
    const { data: matchedFilms } = await supabase
      .from('films')
      .select('id, title, year, streaming_links')
      .ilike('title', `%${cleanSearch}%`)
      .limit(1);

    if (!matchedFilms || matchedFilms.length === 0) continue;

    const film = matchedFilms[0];
    const currentLinks = film.streaming_links || {};
    const bo = currentLinks.box_office || {};

    // Get reach metrics
    const reachData = bo.reach_metrics || {
      cumulative_reach_tickets: 0,
      cumulative_reach_revenue: 0,
      daily_history: [],
    };

    const occupancyRate =
      stats.totalCapacity > 0
        ? parseFloat(((stats.ticketsSold / stats.totalCapacity) * 100).toFixed(1))
        : 0;

    const dailyEntry = {
      date: yesterdayStr,
      ticketsSold: stats.ticketsSold,
      estimatedRevenue: stats.estimatedRevenue,
      screeningsCount: stats.screeningsCount,
      activeLocations: stats.activeBranches.size,
      occupancyRate,
      avgTicketPrice: Math.round(stats.estimatedRevenue / (stats.ticketsSold || 1)),
      locations: stats.locationBreakdown,
    };

    // Deduplicate daily history by date
    const hist = reachData.daily_history || [];
    const existingIdx = hist.findIndex((h: any) => h.date === yesterdayStr);
    if (existingIdx >= 0) {
      hist[existingIdx] = dailyEntry;
    } else {
      hist.push(dailyEntry);
    }

    // Recalculate cumulative reach ticket counts & revenue
    let totalReachTickets = 0;
    let totalReachRevenue = 0;
    for (const h of hist) {
      totalReachTickets += h.ticketsSold || 0;
      totalReachRevenue += h.estimatedRevenue || 0;
    }

    reachData.cumulative_reach_tickets = totalReachTickets;
    reachData.cumulative_reach_revenue = totalReachRevenue;
    reachData.daily_history = hist.slice(-30); // Keep last 30 days
    reachData.latest_occupancy = occupancyRate;
    reachData.updated_at = new Date().toISOString();

    const updatedLinks = {
      ...currentLinks,
      box_office: {
        ...bo,
        reach_metrics: reachData,
      },
    };

    const { error: updErr } = await supabase
      .from('films')
      .update({
        streaming_links: updatedLinks,
        updated_at: new Date().toISOString(),
      })
      .eq('id', film.id);

    if (!updErr) {
      updatedFilms++;
      syncLog.counters.updated++;
      console.log(
        `  ✓ ${film.title}: +${stats.ticketsSold} tickets sold (₦${stats.estimatedRevenue.toLocaleString()} est. revenue, ${occupancyRate}% occupancy)`
      );
    } else {
      syncLog.counters.failed++;
    }
  }

  syncLog.counters.failed += failedBranches;
  await syncLog.finish(
    `Reach admissions sync complete (${yesterdayStr}): ${updatedFilms} films updated across ${successfulBranches}/${branches.length} branches.`,
    { dateFrom, dateTo, successfulBranches, failedBranches, filmsWithSales: filmMap.size }
  );
  console.log(`\n🎉 Finished! Synced Reach ticket metrics for ${updatedFilms} films.`);
}

if (process.argv[1]?.includes('sync_reach_ticket_sales')) {
  syncReachTicketSales().catch((err) => {
    console.error('Fatal error:', err);
    process.exitCode = 1;
  });
}
