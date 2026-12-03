/**
 * Casting Call Follow Subscriptions & Deduplicated WhatsApp Alert Engine
 *
 * Mirrors MuviDB's film-release WhatsApp pipeline:
 * 1. Actors subscribe to specific casting/opportunity categories (casting_call,
 *    commercial, voice_over, theatre, crew_job, etc.) with optional city/paid filters.
 * 2. Guarantees idempotent delivery per (user_id, opportunity_id) and enforces
 *    a per-user 24-hour send cap so batch approvals never spam subscribers.
 * 3. Formats parameters strictly for Meta's Utility template guidelines.
 */

import { supabase } from './supabase.js';
import { sendMetaWhatsAppTemplate, isWhatsAppConfigured, normalizeWhatsAppNumber } from './meta_whatsapp.js';
import { whatsappRetryAt, MAX_WHATSAPP_ATTEMPTS } from './whatsapp_retry_policy.js';

export const CASTING_ALERT_CATEGORIES = [
  { value: 'casting_call', label: 'Casting Call', group: 'acting' },
  { value: 'commercial', label: 'Commercial / Brand Shoot', group: 'acting' },
  { value: 'voice_over', label: 'Voice-Over / Dubbing', group: 'acting' },
  { value: 'theatre', label: 'Stage & Theatre Audition', group: 'acting' },
  { value: 'crew_job', label: 'Crew Job', group: 'crew' },
  { value: 'collaboration', label: 'Creative Collaboration', group: 'crew' },
  { value: 'workshop', label: 'Training / Workshop', group: 'program' },
  { value: 'fellowship', label: 'Fellowship / Residency', group: 'program' },
  { value: 'grant', label: 'Film Grant / Funding', group: 'program' },
  { value: 'festival', label: 'Film Festival Submission', group: 'program' },
] as const;

export type CastingAlertCategory = (typeof CASTING_ALERT_CATEGORIES)[number]['value'];

export const DEFAULT_CASTING_CATEGORIES: CastingAlertCategory[] = [
  'casting_call',
  'commercial',
  'voice_over',
  'theatre',
];

const CATEGORY_LABEL_MAP = new Map<string, string>(
  CASTING_ALERT_CATEGORIES.map((c) => [c.value, c.label]),
);

const DEFAULT_HEADER_FALLBACK = 'https://muvidb.com/images/MuviDB%20Brand/Wordmark.png';
const CASTING_LOOKBACK_MS = Number(process.env.WHATSAPP_CASTING_LOOKBACK_DAYS || 7) * 86_400_000;
const CASTING_BACKFILL_LIMIT = Number(process.env.WHATSAPP_CASTING_BACKFILL_LIMIT || 20);

export interface CastingOpportunityRecord {
  id: string;
  slug?: string | null;
  title: string;
  category: string;
  discipline?: string | null;
  production_type?: string | null;
  company_name?: string | null;
  poster_url?: string | null;
  country?: string | null;
  city?: string | null;
  work_arrangement?: string | null;
  compensation_type?: string | null;
  status: string;
  moderation_status: string;
  published_at?: string | null;
  expires_at?: string | null;
  application_deadline?: string | null;
  created_at?: string | null;
}

export interface CastingSubscriptionRecord {
  user_id: string;
  enabled: boolean;
  categories: string[];
  locations?: string[] | null;
  location_filter?: string | null;
  paid_only?: boolean;
  max_per_day?: number | null;
}

/** Normalizes multi-select locations/states (array or comma-separated string). */
export function normalizeCastingLocations(input: unknown): string[] {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const clean = String(item || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}

export interface CastingAlertDispatchResult {
  totalEligibleUsers: number;
  sentCount: number;
  skippedAlreadyNotified: number;
  skippedRateLimited: number;
  failedCount: number;
  skippedNotReachable: number;
  unloggedSends: number;
  ineligibleReason?: string;
  errors: Array<{ userId: string; error: string }>;
}

/** Filters raw input categories to valid marketplace opportunity categories. */
export function normalizeCastingCategories(input: unknown): CastingAlertCategory[] {
  if (!Array.isArray(input)) return [...DEFAULT_CASTING_CATEGORIES];
  const valid = new Set<string>(CASTING_ALERT_CATEGORIES.map((c) => c.value));
  const picked = Array.from(
    new Set(
      input
        .map((value) => String(value || '').trim().toLowerCase())
        .filter((value): value is CastingAlertCategory => valid.has(value)),
    ),
  );
  return picked;
}

export function getCastingCategoryLabel(category: string | null | undefined): string {
  return CATEGORY_LABEL_MAP.get(String(category || '').trim()) || 'Casting Call';
}

function formatCompensationLabel(compensationType: string | null | undefined): string {
  switch (compensationType) {
    case 'paid':
      return 'Paid';
    case 'stipend':
      return 'Stipend';
    case 'unpaid':
      return 'Unpaid';
    default:
      return '';
  }
}

function formatProductionType(productionType: string | null | undefined): string {
  const clean = String(productionType || '').replace(/_/g, ' ').trim();
  if (!clean) return '';
  return clean.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Verifies an opportunity is active, approved, unexpired, and recently published. */
export function isCastingOpportunityEligible(
  opp: Pick<
    CastingOpportunityRecord,
    'status' | 'moderation_status' | 'published_at' | 'expires_at' | 'application_deadline' | 'created_at'
  >,
  now = Date.now(),
): boolean {
  if (opp.status !== 'published' || opp.moderation_status !== 'approved') return false;

  for (const deadline of [opp.expires_at, opp.application_deadline]) {
    if (!deadline) continue;
    const ms = Date.parse(deadline);
    if (Number.isFinite(ms) && ms < now) return false;
  }

  const publishedSource = opp.published_at || opp.created_at;
  if (!publishedSource) return false;
  const publishedMs = Date.parse(publishedSource);
  if (!Number.isFinite(publishedMs)) return false;

  return publishedMs >= now - CASTING_LOOKBACK_MS && publishedMs <= now + 5 * 60_000;
}

/** Evaluates whether an opportunity matches a subscriber's saved filter preferences. */
export function matchesCastingSubscription(
  sub: Pick<CastingSubscriptionRecord, 'enabled' | 'categories' | 'locations' | 'location_filter' | 'paid_only'>,
  opp: Pick<CastingOpportunityRecord, 'category' | 'compensation_type' | 'city' | 'country' | 'work_arrangement'>,
): boolean {
  if (!sub.enabled) return false;

  const categories = Array.isArray(sub.categories) ? sub.categories : [];
  if (categories.length > 0 && !categories.includes(opp.category)) return false;

  if (sub.paid_only && opp.compensation_type !== 'paid') return false;

  const targetLocations = Array.isArray(sub.locations) && sub.locations.length > 0
    ? sub.locations
    : normalizeCastingLocations(sub.location_filter);

  if (targetLocations.length > 0) {
    const haystack = [
      opp.city || '',
      opp.country || '',
      opp.work_arrangement === 'remote' ? 'remote' : '',
    ]
      .join(' ')
      .toLowerCase();

    const matchedAny = targetLocations.some((rawLoc) => {
      const loc = rawLoc.trim().toLowerCase();
      if (!loc) return false;
      if (loc === 'remote') {
        return opp.work_arrangement === 'remote' || haystack.includes('remote');
      }
      if (loc.includes('abuja') || loc === 'fct') {
        return haystack.includes('abuja') || haystack.includes('fct');
      }
      // Handle "City, Country" like "London, UK" or plain Nigerian states like "Lagos"
      const primary = loc.split(',')[0].trim();
      return haystack.includes(loc) || (primary.length >= 3 && haystack.includes(primary));
    });
    if (!matchedAny) return false;
  }

  return true;
}

/**
 * Builds Meta Utility template parameters for `muvidb_saved_tracker_v2` / `v3`:
 * {{1}} category label (e.g. "Casting Call")
 * {{2}} listing title
 * {{3}} studio / production context without duplicating category (e.g. "Dashing Films · Short Film")
 * {{4}} clean location & pay summary (e.g. "Lagos, Nigeria · Paid" or "Lagos, Nigeria")
 * {{5}} opportunity slug for inline https://muvidb.com/casting-calls/{{5}} link
 */
export function buildCastingAlertTemplateParams(opp: CastingOpportunityRecord) {
  const categoryLabel = getCastingCategoryLabel(opp.category);
  const listingTitle = String(opp.title || 'Open Casting Opportunity').replace(/\s+/g, ' ').trim().slice(0, 140);
  const prodLabel = formatProductionType(opp.production_type);
  const companyLabel = String(opp.company_name || '').trim();
  const contextDetail = (
    companyLabel && prodLabel && companyLabel.toLowerCase() !== prodLabel.toLowerCase()
      ? `${companyLabel} · ${prodLabel}`
      : (companyLabel || prodLabel || categoryLabel)
  ).slice(0, 120);

  const locParts = [
    opp.work_arrangement === 'remote' ? 'Remote' : null,
    opp.city ? String(opp.city).trim() : null,
    opp.country ? String(opp.country).trim() : 'Nigeria',
  ].filter(Boolean);
  const uniqueLoc = Array.from(new Set(locParts)).join(', ');
  const compLabel = formatCompensationLabel(opp.compensation_type);
  const locationAndPay = (compLabel ? `${uniqueLoc} · ${compLabel}` : uniqueLoc).slice(0, 120);
  const slugOrId = String(opp.slug || opp.id).trim();

  const headerMode = String(process.env.WHATSAPP_CASTING_HEADER_MODE || 'image').trim().toLowerCase();
  const headerImageUrl = headerMode === 'none'
    ? undefined
    : (String(opp.poster_url || '').trim() || DEFAULT_HEADER_FALLBACK);

  return {
    categoryLabel,
    headerImageUrl,
    bodyParameters: [categoryLabel, listingTitle, contextDetail, locationAndPay, slugOrId],
  };
}

async function writeCastingAlertLog(payload: Record<string, unknown>): Promise<string | null> {
  let last = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { error } = await supabase
      .from('whatsapp_casting_alert_log')
      .upsert(payload, { onConflict: 'user_id,opportunity_id' });
    if (!error) return null;
    last = error.message;
    if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 250));
  }
  return last;
}

/** Queues a published, approved casting/crew opportunity for WhatsApp dispatch. */
export async function enqueueCastingWhatsAppAlert(opportunityId: string) {
  const { error } = await supabase
    .from('whatsapp_casting_alert_queue')
    .upsert(
      {
        opportunity_id: opportunityId,
        queued_at: new Date().toISOString(),
        available_at: new Date().toISOString(),
      },
      { onConflict: 'opportunity_id' },
    );
  if (error) throw new Error(`Cannot queue casting WhatsApp alert: ${error.message}`);
}

/** Dispatches WhatsApp alerts to matching casting-alert subscribers for one opportunity. */
export async function dispatchCastingWhatsAppAlerts(
  opportunityId: string,
): Promise<CastingAlertDispatchResult> {
  const result: CastingAlertDispatchResult = {
    totalEligibleUsers: 0,
    sentCount: 0,
    skippedAlreadyNotified: 0,
    skippedRateLimited: 0,
    failedCount: 0,
    skippedNotReachable: 0,
    unloggedSends: 0,
    errors: [],
  };

  if (!isWhatsAppConfigured()) {
    throw new Error('Meta WhatsApp API is not configured');
  }

  const { data: opp, error: oppErr } = await supabase
    .from('marketplace_opportunities')
    .select(
      'id,slug,title,category,discipline,production_type,company_name,poster_url,country,city,work_arrangement,compensation_type,status,moderation_status,published_at,expires_at,application_deadline,created_at',
    )
    .eq('id', opportunityId)
    .maybeSingle();

  if (oppErr) throw new Error(`Cannot read casting opportunity: ${oppErr.message}`);
  if (!opp) {
    result.ineligibleReason = 'Opportunity not found';
    return result;
  }
  if (!isCastingOpportunityEligible(opp)) {
    result.ineligibleReason = 'Opportunity is unpublished, unapproved, expired, or outside lookback window';
    return result;
  }

  const { data: subscriptions, error: subErr } = await supabase
    .from('casting_alert_subscriptions')
    .select('user_id,enabled,categories,locations,location_filter,paid_only,max_per_day')
    .eq('enabled', true);

  if (subErr) throw new Error(`Cannot read casting alert subscriptions: ${subErr.message}`);
  const matchingSubs = (subscriptions || []).filter((sub) => matchesCastingSubscription(sub, opp));
  if (!matchingSubs.length) return result;

  const userIds = matchingSubs.map((s) => s.user_id);
  const subByUser = new Map<string, CastingSubscriptionRecord>(
    matchingSubs.map((s) => [s.user_id, s]),
  );

  const { data: users, error: userErr } = await supabase
    .from('users')
    .select('id,whatsapp_phone,whatsapp_enabled')
    .in('id', userIds);

  if (userErr) throw new Error(`Cannot read subscriber WhatsApp preferences: ${userErr.message}`);
  if (!users || users.length === 0) return result;

  result.totalEligibleUsers = users.length;

  const { data: existingLogs, error: logReadError } = await supabase
    .from('whatsapp_casting_alert_log')
    .select('user_id,status,attempts,next_retry_at,created_at')
    .eq('opportunity_id', opportunityId)
    .in('user_id', userIds);

  if (logReadError) throw new Error(`Cannot read casting alert history: ${logReadError.message}`);

  const alreadyHandledIds = new Set(
    (existingLogs || [])
      .filter((log) => {
        if (['sent', 'delivered', 'read'].includes(log.status)) return true;
        return (
          log.status === 'failed' &&
          (!log.next_retry_at ||
            Date.parse(log.next_retry_at) > Date.now() ||
            log.attempts >= MAX_WHATSAPP_ATTEMPTS)
        );
      })
      .map((log) => log.user_id),
  );

  const since24h = new Date(Date.now() - 86_400_000).toISOString();
  const { data: recentUserLogs, error: rateErr } = await supabase
    .from('whatsapp_casting_alert_log')
    .select('user_id')
    .in('user_id', userIds)
    .in('status', ['sent', 'delivered', 'read'])
    .gte('created_at', since24h);

  if (rateErr) throw new Error(`Cannot check casting alert daily caps: ${rateErr.message}`);
  const dailyCounts = new Map<string, number>();
  for (const row of recentUserLogs || []) {
    dailyCounts.set(row.user_id, (dailyCounts.get(row.user_id) || 0) + 1);
  }

  const templateName = process.env.WHATSAPP_CASTING_ALERT_TEMPLATE || 'muvidb_saved_tracker_v2';
  const templateParams = buildCastingAlertTemplateParams(opp);

  for (const userRow of users) {
    const uId = userRow.id;
    if (alreadyHandledIds.has(uId)) {
      result.skippedAlreadyNotified++;
      continue;
    }

    if (!userRow.whatsapp_enabled || !userRow.whatsapp_phone) {
      result.skippedNotReachable++;
      continue;
    }

    const phone = normalizeWhatsAppNumber(userRow.whatsapp_phone);
    if (!phone || phone.length < 9) {
      result.skippedNotReachable++;
      continue;
    }

    const sub = subByUser.get(uId);
    const maxPerDay = Math.max(1, Number(sub?.max_per_day || 3));
    if ((dailyCounts.get(uId) || 0) >= maxPerDay) {
      result.skippedRateLimited++;
      continue;
    }

    const existingLog = existingLogs?.find((l) => l.user_id === uId);
    const attempts = (existingLog?.attempts || 0) + 1;
    const attemptedAt = new Date().toISOString();

    const sendRes = await sendMetaWhatsAppTemplate({
      to: phone,
      templateName,
      headerImageUrl: templateParams.headerImageUrl,
      bodyParameters: templateParams.bodyParameters,
    });

    if (sendRes.ok) {
      result.sentCount++;
      dailyCounts.set(uId, (dailyCounts.get(uId) || 0) + 1);
      const logError = await writeCastingAlertLog({
        user_id: uId,
        opportunity_id: opportunityId,
        phone,
        matched_category: opp.category,
        message_id: sendRes.messageId || null,
        status: 'sent',
        attempts,
        last_attempt_at: attemptedAt,
        next_retry_at: null,
        error_code: null,
        issue_notified_at: null,
        error_message: null,
      });
      if (logError) {
        result.unloggedSends++;
        result.errors.push({
          userId: uId,
          error: `Message sent but casting alert history could not be saved: ${logError}`,
        });
      }
    } else {
      result.failedCount++;
      result.errors.push({ userId: uId, error: sendRes.error || 'Failed to send' });
      const logError = await writeCastingAlertLog({
        user_id: uId,
        opportunity_id: opportunityId,
        phone,
        matched_category: opp.category,
        status: 'failed',
        message_id: null,
        error_message: sendRes.error || 'Failed to send',
        attempts,
        last_attempt_at: attemptedAt,
        error_code: sendRes.details?.code || null,
        next_retry_at: whatsappRetryAt(
          sendRes.details?.code,
          attempts,
          Date.now(),
          existingLog?.created_at,
        ),
        issue_notified_at: null,
      });
      if (logError) {
        result.errors.push({ userId: uId, error: `Cannot save casting alert failure: ${logError}` });
      }
    }
  }

  return result;
}

/** Finds recently published opportunities that still have un-notified subscribers and enqueues them. */
export async function backfillCastingWhatsAppAlertQueue() {
  const result = { activeSubscribers: 0, candidateOpportunities: 0, enqueued: 0, alreadyQueued: 0 };

  const { data: subs, error: subErr } = await supabase
    .from('casting_alert_subscriptions')
    .select('user_id,categories,locations,location_filter,paid_only')
    .eq('enabled', true);

  if (subErr) throw new Error(`Cannot read casting alert subscriptions: ${subErr.message}`);
  if (!subs?.length) return result;

  const { data: reachableUsers, error: userErr } = await supabase
    .from('users')
    .select('id')
    .in('id', subs.map((s) => s.user_id))
    .eq('whatsapp_enabled', true)
    .not('whatsapp_phone', 'is', null);

  if (userErr) throw new Error(`Cannot read WhatsApp-enabled casting subscribers: ${userErr.message}`);
  const reachableIds = new Set((reachableUsers || []).map((u) => u.id));
  const activeSubs = subs.filter((s) => reachableIds.has(s.user_id));
  result.activeSubscribers = activeSubs.length;
  if (!activeSubs.length) return result;

  const earliestIso = new Date(Date.now() - CASTING_LOOKBACK_MS).toISOString();
  const { data: opps, error: oppErr } = await supabase
    .from('marketplace_opportunities')
    .select('id,category,compensation_type,city,country,work_arrangement,status,moderation_status,published_at,expires_at,application_deadline,created_at')
    .eq('status', 'published')
    .eq('moderation_status', 'approved')
    .gte('published_at', earliestIso)
    .order('published_at', { ascending: false })
    .limit(40);

  if (oppErr) throw new Error(`Cannot scan casting opportunities: ${oppErr.message}`);
  const eligibleOpps = (opps || []).filter((opp) => isCastingOpportunityEligible(opp));
  result.candidateOpportunities = eligibleOpps.length;
  if (!eligibleOpps.length) return result;

  const oppIds = eligibleOpps.map((o) => o.id);
  const { data: queuedRows, error: qErr } = await supabase
    .from('whatsapp_casting_alert_queue')
    .select('opportunity_id')
    .in('opportunity_id', oppIds);
  if (qErr) throw new Error(`Cannot read casting alert queue: ${qErr.message}`);
  const queuedIds = new Set((queuedRows || []).map((r) => r.opportunity_id));

  const { data: sentRows, error: sentErr } = await supabase
    .from('whatsapp_casting_alert_log')
    .select('opportunity_id,user_id')
    .in('opportunity_id', oppIds);
  if (sentErr) throw new Error(`Cannot read casting alert log: ${sentErr.message}`);

  const loggedByOpp = new Map<string, Set<string>>();
  for (const row of sentRows || []) {
    if (!loggedByOpp.has(row.opportunity_id)) loggedByOpp.set(row.opportunity_id, new Set());
    loggedByOpp.get(row.opportunity_id)!.add(row.user_id);
  }

  for (const opp of eligibleOpps) {
    const done = loggedByOpp.get(opp.id);
    const hasPendingSubscriber = activeSubs.some(
      (sub) => matchesCastingSubscription({ ...sub, enabled: true }, opp) && !done?.has(sub.user_id),
    );
    if (!hasPendingSubscriber) continue;
    if (queuedIds.has(opp.id)) {
      result.alreadyQueued++;
      continue;
    }
    if (result.enqueued >= CASTING_BACKFILL_LIMIT) break;
    await enqueueCastingWhatsAppAlert(opp.id);
    result.enqueued++;
  }

  return result;
}

/** Claims and processes queued casting alerts via Postgres SKIP LOCKED leases. */
export async function runCastingWhatsAppAlertQueue() {
  const result = { processed: 0, sent: 0, failed: 0, deferred: 0, skippedRateLimited: 0 };
  const deadline = Date.now() + 90_000;

  while (result.processed < 20 && Date.now() < deadline) {
    const { data, error } = await supabase.rpc('claim_whatsapp_casting_alert');
    if (error) throw new Error(`Cannot claim casting WhatsApp alert: ${error.message}`);
    const job = data?.[0];
    if (!job) break;
    result.processed++;

    let retryError: string | null = null;
    const retryDelay = 10 * 60_000;

    try {
      const dispatch = await dispatchCastingWhatsAppAlerts(job.opportunity_id);
      result.sent += dispatch.sentCount;
      result.skippedRateLimited += dispatch.skippedRateLimited;
      if (dispatch.failedCount > 0) {
        throw new Error(dispatch.errors.map((e) => e.error).join('; '));
      }
    } catch (err: any) {
      result.failed++;
      retryError = err instanceof Error ? err.message : String(err);
    }

    if (retryError) {
      const { error: updErr } = await supabase
        .from('whatsapp_casting_alert_queue')
        .update({
          locked_until: null,
          available_at: new Date(Date.now() + retryDelay).toISOString(),
          last_error: retryError,
        })
        .eq('opportunity_id', job.opportunity_id)
        .eq('locked_until', job.locked_until);
      if (updErr) throw new Error(updErr.message);
    } else {
      const { error: delErr } = await supabase
        .from('whatsapp_casting_alert_queue')
        .delete()
        .eq('opportunity_id', job.opportunity_id)
        .eq('queued_at', job.queued_at);
      if (delErr) throw new Error(delErr.message);

      const { error: unlockErr } = await supabase
        .from('whatsapp_casting_alert_queue')
        .update({ locked_until: null })
        .eq('opportunity_id', job.opportunity_id)
        .eq('locked_until', job.locked_until);
      if (unlockErr) throw new Error(unlockErr.message);
    }
  }

  return result;
}
