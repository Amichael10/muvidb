import { supabase } from './supabase.js';

export type PlayStatus = 'upcoming' | 'currently_running' | 'archived';

/**
 * Derive date-accurate status for a play
 */
export function derivePlayStatus(
  play: { run_start_date?: string | null; run_end_date?: string | null; year?: number | null; status?: string | null },
  refDate: Date = new Date()
): PlayStatus {
  const todayStr = refDate.toISOString().slice(0, 10);
  const currentYear = refDate.getFullYear();

  const start = play?.run_start_date ? String(play.run_start_date).slice(0, 10) : null;
  const end = play?.run_end_date ? String(play.run_end_date).slice(0, 10) : null;

  if (start && end) {
    if (end < todayStr) return 'archived';
    if (start <= todayStr && end >= todayStr) return 'currently_running';
    return 'upcoming';
  }

  if (start && !end) {
    if (start < todayStr) return 'archived';
    if (start === todayStr) return 'currently_running';
    return 'upcoming';
  }

  if (!start && end) {
    if (end < todayStr) return 'archived';
    return 'currently_running';
  }

  if (play?.year && Number(play.year) < currentYear) {
    return 'archived';
  }

  return (play?.status as PlayStatus) || 'archived';
}

/**
 * Sweep and update all plays in the database to ensure their `status` column
 * matches their run dates. Moves plays from `upcoming` -> `archived` or `currently_running`
 * when their dates arrive or pass.
 */
export async function sweepAndUpdatePlayStatuses(): Promise<{
  total: number;
  updated: number;
  archived: number;
  running: number;
  upcoming: number;
}> {
  const { data: plays, error } = await supabase
    .from('plays')
    .select('id, title, slug, run_start_date, run_end_date, year, status');

  if (error) {
    console.error('[theatre_service] Error fetching plays for status sweep:', error.message);
    throw error;
  }

  let updatedCount = 0;
  let archivedCount = 0;
  let runningCount = 0;
  let upcomingCount = 0;

  const now = new Date();
  const playsToUpdate: { id: string; title: string; slug: string; oldStatus: string; newStatus: string }[] = [];

  for (const play of plays || []) {
    const derived = derivePlayStatus(play, now);

    if (derived === 'archived') archivedCount++;
    else if (derived === 'currently_running') runningCount++;
    else if (derived === 'upcoming') upcomingCount++;

    if (play.status !== derived) {
      playsToUpdate.push({
        id: play.id,
        title: play.title,
        slug: play.slug,
        oldStatus: play.status,
        newStatus: derived,
      });
    }
  }

  // Update in parallel batches of 10 for speed
  const BATCH_SIZE = 10;
  for (let i = 0; i < playsToUpdate.length; i += BATCH_SIZE) {
    const batch = playsToUpdate.slice(i, i + BATCH_SIZE);
    await Promise.allSettled(
      batch.map(async (item) => {
        const { error: updErr } = await supabase
          .from('plays')
          .update({ status: item.newStatus, updated_at: now.toISOString() })
          .eq('id', item.id);

        if (!updErr) {
          updatedCount++;
          console.log(`[theatre_service] Transitioned play "${item.title}" (${item.slug}): ${item.oldStatus} -> ${item.newStatus}`);
        } else {
          console.error(`[theatre_service] Failed to update play status for "${item.title}":`, updErr.message);
        }
      })
    );
  }

  return {
    total: (plays || []).length,
    updated: updatedCount,
    archived: archivedCount,
    running: runningCount,
    upcoming: upcomingCount,
  };
}

/**
 * Sync Utopia Theatre productions and verify status & box office records
 */
export async function syncUtopiaTheatreProductions(): Promise<{
  success: boolean;
  total_productions: number;
  updated_count: number;
  productions: string[];
}> {
  const { data: plays, error } = await supabase
    .from('plays')
    .select('id, title, slug, run_start_date, run_end_date, year, status, box_office_domestic, box_office_currency')
    .or('producer.ilike.%utopia%,venue.ilike.%crucible%,venue.ilike.%belgrade%');

  if (error) {
    console.error('[theatre_service] Failed to query Utopia Theatre productions:', error.message);
    throw error;
  }

  const now = new Date();
  let updatedCount = 0;
  const productionTitles: string[] = [];

  for (const play of plays || []) {
    productionTitles.push(play.title);
    const derivedStatus = derivePlayStatus(play, now);
    if (play.status !== derivedStatus) {
      const { error: updErr } = await supabase
        .from('plays')
        .update({ status: derivedStatus, updated_at: now.toISOString() })
        .eq('id', play.id);

      if (!updErr) {
        updatedCount++;
        console.log(`[theatre_service] Updated Utopia play "${play.title}": ${play.status} -> ${derivedStatus}`);
      }
    }
  }

  return {
    success: true,
    total_productions: (plays || []).length,
    updated_count: updatedCount,
    productions: productionTitles,
  };
}

/**
 * Sync PartyVerse / PVRsvp live ticketing box office and admissions
 */
export async function syncPartyVerseTicketingBoxOffice(): Promise<{
  synced: number;
  results: { slug: string; tickets_sold: number; gross: number }[];
}> {
  const { data: plays, error } = await supabase
    .from('plays')
    .select('id, title, slug, source_url, box_office_metrics, venue')
    .ilike('source_url', '%pv.rsvp%');

  if (error || !plays) return { synced: 0, results: [] };

  const results: { slug: string; tickets_sold: number; gross: number }[] = [];

  for (const play of plays) {
    try {
      let eventId = play.box_office_metrics?.event_id;
      if (!eventId) {
        const match = (play.source_url || '').match(/pv\.rsvp\/([a-zA-Z0-9_-]+)/);
        if (match) {
          const detailRes = await fetch(`https://pv.rsvp/api/getEventDetails?eventSlug=${match[1]}`);
          if (detailRes.ok) {
            const detailJson = await detailRes.json();
            eventId = detailJson.data?.id;
          }
        }
      }

      if (!eventId) continue;

      const shopRes = await fetch(`https://pv.rsvp/api/getShopItems?eventId=${eventId}`);
      if (!shopRes.ok) continue;

      const shopJson = await shopRes.json();
      const items = shopJson?.data?.items || [];
      if (!items.length) continue;

      // Only record verified platform data — NEVER invent gross or sales figures from assumptions
      await supabase
        .from('plays')
        .update({
          box_office_metrics: {
            ...(play.box_office_metrics || {}),
            source: 'PartyVerse (pv.rsvp)',
            event_id: eventId,
            tier_pricing: items.reduce((acc: any, it: any) => {
              acc[it.name] = { price: Number(it.price || 0) };
              return acc;
            }, {}),
            raw_inventory: {
              total_capacity_stated: play.box_office_metrics?.total_capacity || 800,
              quantity_available: items.reduce((acc: any, it: any) => {
                acc[it.name] = Number(it.quantityAvailable || 0);
                return acc;
              }, {})
            },
            last_synced_at: new Date().toISOString(),
            note: 'Platform does not publish direct total sales amounts. Figures left unconfirmed.'
          }
        })
        .eq('id', play.id);

      results.push({ slug: play.slug, tickets_sold: 0, gross: 0 });
    } catch (e: any) {
      console.error(`[theatre_service] Error syncing play ${play.slug}:`, e.message);
    }
  }

  return { synced: results.length, results };
}

const EKO_BASE44_API_BASE = 'https://tickets.ekohotels.com/api/apps/6a0eff8db5f0e9c43b50be0c/entities';

export interface EkoEventRecord {
  id: string;
  title?: string;
  start_date?: string | null;
  end_date?: string | null;
  start_time?: string | null;
  venue?: string | null;
  status?: string | null;
}

export interface EkoSessionRecord {
  id: string;
  session_date?: string | null;
  session_time?: string | null;
  capacity?: number | null;
  status?: string | null;
}

export interface EkoTicketCategoryRecord {
  id: string;
  session_id?: string | null;
  name: string;
  price: number;
  quantity_total?: number | null;
  quantity_sold?: number | null;
  is_active?: boolean;
}

/**
 * Add calendar days to an ISO YYYY-MM-DD date string in UTC.
 */
export function addUtcDays(isoDate: string | null | undefined, days: number): string | null {
  if (!isoDate) return null;
  const match = String(isoDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(dt.getTime())) return null;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Compute the inclusive monitoring cutoff date: one day after the last scheduled show.
 */
export function computeEkoMonitorUntil(
  runStartDate?: string | null,
  runEndDate?: string | null,
  extraDays = 1
): string | null {
  const lastShowDate = runEndDate || runStartDate;
  return addUtcDays(lastShowDate, extraDays);
}

/**
 * Build normalized box office totals and daily snapshot history from Eko Hotels Base44 entities.
 */
export function buildEkoHotelsBoxOfficeSnapshot(params: {
  eventId: string;
  event?: EkoEventRecord | null;
  sessions: EkoSessionRecord[];
  categories: EkoTicketCategoryRecord[];
  existingMetrics?: any;
  monitorUntil: string | null;
  now?: Date;
}) {
  const now = params.now || new Date();
  const nowIso = now.toISOString();
  const todayStr = nowIso.slice(0, 10);

  let ticketsSold = 0;
  let grossDomesticNgn = 0;
  let totalCapacity = 0;

  const tierBreakdown = params.categories.map((cat) => {
    const priceNgn = Number(cat.price || 0);
    const total = Number(cat.quantity_total || 0);
    const sold = Number(cat.quantity_sold || 0);
    const remaining = Math.max(0, total - sold);
    const grossNgn = sold * priceNgn;

    ticketsSold += sold;
    grossDomesticNgn += grossNgn;
    totalCapacity += total;

    return {
      type: cat.name,
      priceNgn,
      sold,
      total,
      remaining,
      grossNgn,
    };
  });

  const sessions = params.sessions.map((s) => ({
    session_id: s.id,
    date: s.session_date || null,
    time: s.session_time || null,
    capacity: Number(s.capacity || 0),
  }));

  const distinctDates = new Set(sessions.map((s) => s.date).filter(Boolean));
  const prevHistory: Array<{ date: string; tickets_sold: number; gross_ngn: number }> = Array.isArray(
    params.existingMetrics?.sales_history
  )
    ? params.existingMetrics.sales_history
    : [];

  const filteredHistory = prevHistory.filter((entry) => entry && entry.date !== todayStr);
  filteredHistory.push({
    date: todayStr,
    tickets_sold: ticketsSold,
    gross_ngn: grossDomesticNgn,
  });
  filteredHistory.sort((a, b) => a.date.localeCompare(b.date));

  return {
    ticketsSold,
    grossDomesticNgn,
    boxOfficeMetrics: {
      ...(params.existingMetrics || {}),
      source: 'Eko Events & Tickets',
      event_id: params.eventId,
      monitor_until: params.monitorUntil,
      harvested_at: nowIso,
      tickets_sold: ticketsSold,
      gross_domestic_ngn: grossDomesticNgn,
      total_capacity: totalCapacity,
      distinct_dates_count: distinctDates.size || sessions.length,
      performance_slots_count: sessions.length,
      tier_breakdown: tierBreakdown,
      sessions,
      sales_history: filteredHistory.slice(-60),
    },
  };
}

/**
 * Sync live ticket sales and gross box office for Eko Hotels stage plays
 * (`tickets.ekohotels.com/events/<id>`) until one day after each play's last show.
 */
export async function syncEkoHotelsTicketingBoxOffice(options?: {
  client?: typeof supabase;
  dryRun?: boolean;
  force?: boolean;
  refDate?: Date;
}): Promise<{
  synced: number;
  skipped: number;
  results: Array<{
    slug: string;
    event_id: string;
    tickets_sold: number;
    gross: number;
    monitor_until: string | null;
    action: 'synced' | 'dry_run' | 'window_closed' | 'error';
    message?: string;
  }>;
}> {
  const client = options?.client || supabase;
  const now = options?.refDate || new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const { data: plays, error } = await client
    .from('plays')
    .select('id, title, slug, source_url, run_start_date, run_end_date, year, status, box_office_domestic, box_office_tickets_sold, box_office_metrics')
    .ilike('source_url', '%tickets.ekohotels.com/events/%');

  if (error || !plays) {
    if (error) console.error('[theatre_service] Failed to query Eko Hotels plays:', error.message);
    return { synced: 0, skipped: 0, results: [] };
  }

  let synced = 0;
  let skipped = 0;
  const results: Array<{
    slug: string;
    event_id: string;
    tickets_sold: number;
    gross: number;
    monitor_until: string | null;
    action: 'synced' | 'dry_run' | 'window_closed' | 'error';
    message?: string;
  }> = [];

  for (const play of plays) {
    const urlMatch = String(play.source_url || '').match(/tickets\.ekohotels\.com\/events\/([a-f0-9]+)/i);
    const eventId = urlMatch?.[1] || play.box_office_metrics?.event_id;
    if (!eventId) {
      skipped++;
      continue;
    }

    const storedMonitorUntil = computeEkoMonitorUntil(play.run_start_date, play.run_end_date, 1);
    if (storedMonitorUntil && todayStr > storedMonitorUntil && !options?.force) {
      skipped++;
      results.push({
        slug: play.slug,
        event_id: eventId,
        tickets_sold: Number(play.box_office_tickets_sold || 0),
        gross: Number(play.box_office_domestic || 0),
        monitor_until: storedMonitorUntil,
        action: 'window_closed',
        message: `Monitoring ended after ${storedMonitorUntil}`,
      });
      continue;
    }

    try {
      const [evRes, sessRes, catRes] = await Promise.all([
        fetch(`${EKO_BASE44_API_BASE}/Event?q=${encodeURIComponent(JSON.stringify({ id: eventId }))}`, {
          signal: AbortSignal.timeout(15000),
        }),
        fetch(
          `${EKO_BASE44_API_BASE}/EventSession?q=${encodeURIComponent(JSON.stringify({ event_id: eventId }))}&sort=session_date&limit=50`,
          { signal: AbortSignal.timeout(15000) }
        ),
        fetch(
          `${EKO_BASE44_API_BASE}/TicketCategory?q=${encodeURIComponent(JSON.stringify({ event_id: eventId }))}&limit=50`,
          { signal: AbortSignal.timeout(15000) }
        ),
      ]);

      if (!evRes.ok || !sessRes.ok || !catRes.ok) {
        throw new Error(`HTTP ${evRes.status}/${sessRes.status}/${catRes.status}`);
      }

      const [events, sessions, categories] = (await Promise.all([
        evRes.json(),
        sessRes.json(),
        catRes.json(),
      ])) as [EkoEventRecord[], EkoSessionRecord[], EkoTicketCategoryRecord[]];

      const event = Array.isArray(events) ? events[0] : null;
      const runStart = event?.start_date || play.run_start_date || null;
      const runEnd = event?.end_date || play.run_end_date || runStart;
      const monitorUntil = computeEkoMonitorUntil(runStart, runEnd, 1);

      if (monitorUntil && todayStr > monitorUntil && !options?.force) {
        skipped++;
        results.push({
          slug: play.slug,
          event_id: eventId,
          tickets_sold: Number(play.box_office_tickets_sold || 0),
          gross: Number(play.box_office_domestic || 0),
          monitor_until: monitorUntil,
          action: 'window_closed',
          message: `Monitoring ended after ${monitorUntil}`,
        });
        continue;
      }

      const snapshot = buildEkoHotelsBoxOfficeSnapshot({
        eventId,
        event,
        sessions: Array.isArray(sessions) ? sessions : [],
        categories: Array.isArray(categories) ? categories : [],
        existingMetrics: play.box_office_metrics,
        monitorUntil,
        now,
      });

      if (options?.dryRun) {
        results.push({
          slug: play.slug,
          event_id: eventId,
          tickets_sold: snapshot.ticketsSold,
          gross: snapshot.grossDomesticNgn,
          monitor_until: monitorUntil,
          action: 'dry_run',
        });
        continue;
      }

      const derivedStatus = derivePlayStatus(
        {
          run_start_date: runStart,
          run_end_date: runEnd,
          year: play.year,
          status: play.status,
        },
        now
      );

      const { error: updErr } = await client
        .from('plays')
        .update({
          run_start_date: runStart,
          run_end_date: runEnd,
          status: derivedStatus,
          box_office_domestic: snapshot.grossDomesticNgn,
          box_office_tickets_sold: snapshot.ticketsSold,
          box_office_currency: 'NGN',
          box_office_source: 'Eko Events & Tickets',
          box_office_updated_at: now.toISOString(),
          box_office_metrics: snapshot.boxOfficeMetrics,
          updated_at: now.toISOString(),
        })
        .eq('id', play.id);

      if (updErr) throw new Error(updErr.message);

      synced++;
      results.push({
        slug: play.slug,
        event_id: eventId,
        tickets_sold: snapshot.ticketsSold,
        gross: snapshot.grossDomesticNgn,
        monitor_until: monitorUntil,
        action: 'synced',
      });
    } catch (err: any) {
      skipped++;
      console.error(`[theatre_service] Error syncing Eko Hotels play ${play.slug}:`, err?.message || err);
      results.push({
        slug: play.slug,
        event_id: eventId,
        tickets_sold: Number(play.box_office_tickets_sold || 0),
        gross: Number(play.box_office_domestic || 0),
        monitor_until: storedMonitorUntil,
        action: 'error',
        message: err?.message || String(err),
      });
    }
  }

  return { synced, skipped, results };
}
