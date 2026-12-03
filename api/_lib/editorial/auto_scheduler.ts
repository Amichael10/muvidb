import { supabase } from '../supabase.js';
import { approveEditorialSlot } from '../social_studio.js';
import { fetchSeriesCandidates, CandidateEntity, getPublishedEntityIds } from './candidate_service.js';
import { preflightFilm, inspectArtwork } from './social_preflight.js';

const LAGOS_OFFSET_HOURS = 1;

function getLagosNow(baseDate = new Date()): { dateStr: string; timeStr: string; nowMs: number } {
  const lagosTime = new Date(baseDate.getTime() + LAGOS_OFFSET_HOURS * 3600_000);
  const dateStr = lagosTime.toISOString().slice(0, 10);
  const timeStr = lagosTime.toISOString().slice(11, 19);
  return { dateStr, timeStr, nowMs: baseDate.getTime() };
}

const SYSTEM_ACTOR = {
  id: '6e985a31-ca3b-42f2-80cc-faa2b7d3fb37',
  email: 'amichaelwale@gmail.com',
  role: 'admin' as const,
};

/**
 * Finds the next eligible candidate for a slot.
 * If candidate is a movie, ensures preflight is ready and artwork is portrait.
 * If the pre-assigned candidate fails preflight (missing crew, landscape poster, etc.),
 * it searches candidate pools and upcoming films for the next latest eligible movie
 * so that no slot is ever wasted.
 */
export async function resolveEligibleCandidate(options: {
  slot: any;
  seriesSlug: string;
  claimedCandidateIds: Set<string>;
  referenceDateStr: string;
}): Promise<{
  candidateId: string;
  candidateType: 'movie' | 'person' | 'play';
  candidateName: string;
  preflight?: any;
  wasReplaced?: boolean;
} | null> {
  const { slot, seriesSlug, claimedCandidateIds, referenceDateStr } = options;
  const initialId = slot.subject_entity_id;
  const initialType = (slot.subject_entity_type as 'movie' | 'person' | 'play') || 'movie';

  // 0. If the slot is locked by an admin or user, respect the choice — except movies
  // still must have a verified portrait poster (never auto-create a reel from landscape artwork).
  if (slot.selection_locked && initialId) {
    if (initialType === 'movie') {
      const preflight = await preflightFilm(initialId).catch(() => null);
      const hasPosterIssue =
        !preflight ||
        preflight.artwork?.orientation !== 'portrait' ||
        preflight.reasons?.some((r: string) => /poster/i.test(r));
      if (hasPosterIssue) {
        console.warn(`[auto_scheduler] Locked movie ${initialId} for slot ${slot.id} lacks a portrait poster (${preflight?.artwork?.orientation || 'unknown'}). Skipping until portrait poster is added.`);
        return null;
      }
      return {
        candidateId: initialId,
        candidateType: 'movie',
        candidateName: preflight.title || initialId,
        preflight,
        wasReplaced: false,
      };
    }
    return {
      candidateId: initialId,
      candidateType: initialType,
      candidateName: initialId,
      wasReplaced: false,
    };
  }

  // 1. If subject is already set, validate it first
  if (initialId && !claimedCandidateIds.has(initialId)) {
    if (initialType === 'movie') {
      const preflight = await preflightFilm(initialId).catch(() => null);
      if (preflight && preflight.ready && preflight.artwork?.orientation === 'portrait') {
        return {
          candidateId: initialId,
          candidateType: 'movie',
          candidateName: preflight.title || initialId,
          preflight,
          wasReplaced: false,
        };
      }
      const reason = !preflight
        ? 'preflight_error'
        : preflight.artwork?.orientation !== 'portrait'
          ? `non_portrait_poster_${preflight.artwork?.orientation || 'unknown'}`
          : preflight.reasons.join(', ');
      console.warn(`[auto_scheduler] Pre-assigned movie ${initialId} for slot ${slot.id} failed preflight (${reason}). Finding next latest replacement movie...`);
      claimedCandidateIds.add(initialId);
    } else if (initialType === 'play') {
      const { data: play } = await supabase
        .from('plays')
        .select('id, title, status, run_start_date, run_end_date, poster_url')
        .eq('id', initialId)
        .maybeSingle();

      const { derivePlayStatus } = await import('../theatre_service.js').catch(() => ({ derivePlayStatus: () => 'archived' }));
      const isArchived = !play || play.status === 'archived' || derivePlayStatus(play, new Date()) === 'archived';
      const artwork = play?.poster_url ? await inspectArtwork(play.poster_url).catch(() => null) : null;
      const isPortrait = artwork?.orientation === 'portrait';

      if (play && !isArchived && isPortrait) {
        return {
          candidateId: initialId,
          candidateType: 'play',
          candidateName: play.title,
          wasReplaced: false,
        };
      }
      const reason = !play ? 'play_not_found' : isArchived ? 'play_archived' : !artwork ? 'missing_poster' : `poster_${artwork.orientation}`;
      console.warn(`[auto_scheduler] Pre-assigned play ${initialId} ("${play?.title || initialId}") rejected (${reason}). Finding replacement candidate...`);
      claimedCandidateIds.add(initialId);
    } else if (initialType === 'person') {
      const { data: person } = await supabase
        .from('people')
        .select('id, name, photo_url, photo_cutout_url, bio, film_count')
        .eq('id', initialId)
        .maybeSingle();

      if (person && (person.photo_url || person.photo_cutout_url)) {
        return {
          candidateId: initialId,
          candidateType: 'person',
          candidateName: person.name,
          wasReplaced: false,
        };
      }
      console.warn(`[auto_scheduler] Pre-assigned person ${initialId} rejected: missing photo. Finding replacement candidate...`);
      claimedCandidateIds.add(initialId);
    }
  }

  // 2. Fetch candidates from candidate_service for this series
  const candidates: CandidateEntity[] = await fetchSeriesCandidates(seriesSlug, 30).catch(() => []);

  for (const c of candidates) {
    if (!c.imageUrl || claimedCandidateIds.has(c.id)) continue;
    if (c.imageUrl.includes('i.ytimg.com') && !c.imageUrl.includes('maxresdefault')) continue;
    if ((c.completenessScore || 0) < 0.5) continue;

    if (c.type === 'movie') {
      const preflight = await preflightFilm(c.id).catch(() => null);
      if (!preflight || !preflight.ready) {
        console.warn(`[auto_scheduler] Candidate movie "${c.name}" (${c.id}) failed preflight:`, preflight?.reasons);
        continue;
      }
      if (preflight.artwork?.orientation !== 'portrait') {
        console.warn(`[auto_scheduler] Candidate movie "${c.name}" (${c.id}) rejected: ${preflight.artwork?.orientation || 'unknown'} poster`);
        continue;
      }
      return {
        candidateId: c.id,
        candidateType: 'movie',
        candidateName: c.name,
        preflight,
        wasReplaced: Boolean(initialId),
      };
    } else if (c.type === 'play') {
      if (!c.imageUrl) continue;
      const art = await inspectArtwork(c.imageUrl).catch(() => null);
      if (!art || art.orientation !== 'portrait') {
        console.warn(`[auto_scheduler] Candidate play "${c.name}" (${c.id}) rejected: poster is ${art?.orientation || 'unreadable'}`);
        continue;
      }
      return {
        candidateId: c.id,
        candidateType: 'play',
        candidateName: c.name,
        wasReplaced: Boolean(initialId),
      };
    } else {
      return {
        candidateId: c.id,
        candidateType: c.type as any,
        candidateName: c.name,
        wasReplaced: Boolean(initialId),
      };
    }
  }

  // 3. Fallback: If candidates for the series are exhausted, find an eligible alternative
  console.log(`[auto_scheduler] Series candidates exhausted for ${seriesSlug}. Evaluating fallbacks...`);

  // Fallback A: For stage play slots or empty series, try Behind The Camera / Talent candidates
  if (seriesSlug === 'whats_on_stage' || initialType === 'play') {
    const btlCandidates = await fetchSeriesCandidates('behind_the_camera', 10).catch(() => []);
    for (const btl of btlCandidates) {
      if (claimedCandidateIds.has(btl.id) || !btl.imageUrl) continue;
      console.log(`[auto_scheduler] Selected Behind The Camera candidate "${btl.name}" (${btl.id}) as replacement for slot ${slot.id}`);
      return {
        candidateId: btl.id,
        candidateType: 'person',
        candidateName: btl.name,
        wasReplaced: true,
      };
    }
  }

  // Fallback B: Query upcoming films (ordered by release date)
  const { data: upcomingFilms } = await supabase
    .from('films')
    .select('id, title, poster_url, release_date')
    .eq('is_published', true)
    .not('poster_url', 'is', null)
    .gte('release_date', referenceDateStr)
    .order('release_date', { ascending: true })
    .limit(30);

  for (const f of upcomingFilms || []) {
    if (!f.poster_url || claimedCandidateIds.has(f.id)) continue;
    const preflight = await preflightFilm(f.id).catch(() => null);
    if (!preflight || !preflight.ready) continue;
    if (preflight.artwork?.orientation !== 'portrait') continue;

    console.log(`[auto_scheduler] Selected upcoming film "${f.title}" (${f.id}) as replacement for slot ${slot.id}`);
    return {
      candidateId: f.id,
      candidateType: 'movie',
      candidateName: f.title,
      preflight,
      wasReplaced: true,
    };
  }

  // Fallback C: Query fresh releases from past 1 to 7 days
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const { data: recentFilms } = await supabase
    .from('films')
    .select('id, title, poster_url, release_date')
    .eq('is_published', true)
    .not('poster_url', 'is', null)
    .gte('release_date', sevenDaysAgo)
    .order('release_date', { ascending: false })
    .limit(30);

  for (const f of recentFilms || []) {
    if (!f.poster_url || claimedCandidateIds.has(f.id)) continue;
    const preflight = await preflightFilm(f.id).catch(() => null);
    if (!preflight || !preflight.ready) continue;
    if (preflight.artwork?.orientation !== 'portrait') continue;

    console.log(`[auto_scheduler] Selected recent film "${f.title}" (${f.id}) as replacement for slot ${slot.id}`);
    return {
      candidateId: f.id,
      candidateType: 'movie',
      candidateName: f.title,
      preflight,
      wasReplaced: true,
    };
  }

  return null;
}

/**
 * Automatically inspects due or upcoming calendar slots for today, selects top
 * verified candidates, validates portrait posters and metadata, and approves them
 * directly into scheduled status so they publish without manual intervention.
 * If a candidate fails validation, it replaces it with the next qualified candidate.
 */
export async function autoScheduleDueCalendarSlots(now = new Date(), options: { maxLookaheadMinutes?: number; forceAll?: boolean } = {}): Promise<{
  processed: number;
  scheduled: string[];
  skipped: Array<{ slotId: string; reason: string }>;
}> {
  const { dateStr, timeStr } = getLagosNow(now);
  const nowMinutes = (() => {
    const [h, m] = timeStr.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  })();
  const maxMinutes = options.forceAll ? Infinity : nowMinutes + (options.maxLookaheadMinutes ?? 90);

  // 0. Roll forward any stranded/un-drafted release slots from the last 48 hours to today
  const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  const { data: strandedReleases } = await supabase
    .from('social_calendar')
    .select('id, scheduled_date, scheduled_time, planner_key, subject_entity_id')
    .like('planner_key', 'release:%')
    .lt('scheduled_date', dateStr)
    .gte('scheduled_date', twoDaysAgo)
    .in('status', ['planned', 'subject_selected'])
    .is('draft_id', null);

  if (strandedReleases && strandedReleases.length > 0) {
    console.log(`[auto_scheduler] Rolling forward ${strandedReleases.length} stranded release slots to today (${dateStr})...`);
    for (const r of strandedReleases) {
      await supabase
        .from('social_calendar')
        .update({
          scheduled_date: dateStr,
          notes: `Rolled forward to ${dateStr} from ${r.scheduled_date} to prevent late ingestion orphan.`,
        })
        .eq('id', r.id);
    }
  }

  // 1. Fetch unapproved slots for today in WAT
  const { data: slots, error } = await supabase
    .from('social_calendar')
    .select(`
      id, scheduled_date, scheduled_time, status, priority, subject_entity_type, subject_entity_id, selection_locked, planner_key, draft_id,
      social_content_series (id, name, slug)
    `)
    .eq('scheduled_date', dateStr)
    .in('status', ['planned', 'subject_selected', 'draft_ready'])
    .order('scheduled_time', { ascending: true });

  if (error) {
    console.error('[auto_scheduler] Failed to query social_calendar:', error);
    throw error;
  }

  const scheduledSlots: string[] = [];
  const skippedSlots: Array<{ slotId: string; reason: string }> = [];

  // Track claimed candidate IDs across recent past days, within this batch, and all historically published entities
  // to ensure already-published or scheduled entities from earlier days are NEVER chosen again.
  const claimedCandidateIds = new Set<string>();
  const publishedIds = await getPublishedEntityIds().catch(() => new Set<string>());
  for (const id of publishedIds) {
    claimedCandidateIds.add(id);
  }

  const recentCutoff = new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
  const { data: recentSlots } = await supabase
    .from('social_calendar')
    .select('subject_entity_id')
    .gte('scheduled_date', recentCutoff)
    .lte('scheduled_date', dateStr) // Exclude items published or approved on past days and today
    .not('subject_entity_id', 'is', null)
    .in('status', ['published', 'approved']);

  for (const row of recentSlots || []) {
    if (row.subject_entity_id) claimedCandidateIds.add(row.subject_entity_id);
  }

  // Also query active/scheduled/published content items to prevent duplicate posts across series
  const recentItemsCutoff = new Date(now.getTime() - 14 * 86_400_000).toISOString();
  const { data: activeContentRows } = await supabase
    .from('social_content_items')
    .select('source_entity_id')
    .gte('created_at', recentItemsCutoff)
    .in('status', ['published', 'publishing', 'scheduled', 'approved', 'draft_ready'])
    .not('source_entity_id', 'is', null);

  for (const r of activeContentRows || []) {
    if (r.source_entity_id) claimedCandidateIds.add(r.source_entity_id);
  }

  // Prioritize urgent slots over routine slots so breaking news / new releases never wait
  const sortedSlots = [...(slots || [])].sort((a, b) => {
    if (a.priority === 'urgent' && b.priority !== 'urgent') return -1;
    if (b.priority === 'urgent' && a.priority !== 'urgent') return 1;
    return String(a.scheduled_time || '').localeCompare(String(b.scheduled_time || ''));
  });

  for (const slot of sortedSlots) {
    const slotMinutes = (() => {
      const [h, m] = (slot.scheduled_time || '00:00:00').split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    })();

    // Defer auto-drafting of far-future evening slots so they don't block immediate publications or time out crons
    if (slotMinutes > maxMinutes) {
      continue;
    }

    // Zero-Duplicate Guarantee: If slot already has an approved/scheduled draft, do not regenerate
    if ((slot as any).draft_id) {
      const { data: existingDraft } = await supabase
        .from('social_content_items')
        .select('id, status, source_entity_id')
        .eq('id', (slot as any).draft_id)
        .maybeSingle();

      if (existingDraft && ['approved', 'scheduled', 'publishing', 'published'].includes(existingDraft.status)) {
        console.log(`[auto_scheduler] Slot ${slot.id} already has active draft ${existingDraft.id} (${existingDraft.status}). Marking slot approved.`);
        await supabase.from('social_calendar').update({ status: 'approved' }).eq('id', slot.id);
        if (existingDraft.source_entity_id) claimedCandidateIds.add(existingDraft.source_entity_id);
        scheduledSlots.push(slot.id);
        continue;
      }
    }

    try {
      const series = (slot as any).social_content_series;
      const seriesSlug = series?.slug || (slot.planner_key?.startsWith('release:') ? 'new_and_upcoming' : 'spotlight');

      // Resolve eligible candidate with automatic fallback
      const resolved = await resolveEligibleCandidate({
        slot,
        seriesSlug,
        claimedCandidateIds,
        referenceDateStr: dateStr,
      });

      if (!resolved) {
        console.warn(`[auto_scheduler] No eligible replacement candidate found for slot ${slot.id} (${seriesSlug})`);
        await supabase
          .from('social_calendar')
          .update({
            status: 'skipped',
            notes: `Auto-schedule skipped: No eligible replacement candidate found for ${seriesSlug}`,
            preflight_checked_at: new Date().toISOString(),
            preflight_status: 'blocked',
          })
          .eq('id', slot.id);

        skippedSlots.push({ slotId: slot.id, reason: `no_eligible_candidate_${seriesSlug}` });
        continue;
      }

      const { candidateId, candidateType, candidateName, preflight, wasReplaced } = resolved;

      // If the subject was replaced, update the social_calendar slot
      if (wasReplaced) {
        console.log(`[auto_scheduler] Slot ${slot.id} candidate updated to "${candidateName}" (${candidateId})`);
        await supabase
          .from('social_calendar')
          .update({
            subject_entity_id: candidateId,
            subject_entity_type: candidateType,
            notes: `Auto-scheduled: replaced invalid candidate with "${candidateName}" (${candidateId})`,
            preflight_checked_at: new Date().toISOString(),
            preflight_status: 'ready',
            preflight_json: preflight || null,
          })
          .eq('id', slot.id);
      }

      // Automatically approve and schedule the slot into social_publish_jobs
      console.log(`[auto_scheduler] Auto-approving slot ${slot.id} (${slot.scheduled_time}) for ${candidateType} ${candidateId} ("${candidateName}")...`);
      await approveEditorialSlot(
        {
          slotId: slot.id,
          candidateId,
          candidateType,
          scheduledDate: slot.scheduled_date,
          scheduledTime: slot.scheduled_time,
        },
        SYSTEM_ACTOR,
      );

      scheduledSlots.push(slot.id);
      claimedCandidateIds.add(candidateId);
    } catch (err: any) {
      console.error(`[auto_scheduler] Failed to auto-schedule slot ${slot.id}:`, err?.message || err);
      try {
        await supabase
          .from('social_calendar')
          .update({
            status: 'failed',
            notes: `Auto-schedule failed: ${err?.message || 'unknown_error'}`,
            preflight_checked_at: new Date().toISOString(),
            preflight_status: 'blocked',
          })
          .eq('id', slot.id);
      } catch {
        // Ignore fallback update failure
      }
      skippedSlots.push({ slotId: slot.id, reason: err?.message || 'unknown_error' });
    }
  }

  return {
    processed: (slots || []).length,
    scheduled: scheduledSlots,
    skipped: skippedSlots,
  };
}
