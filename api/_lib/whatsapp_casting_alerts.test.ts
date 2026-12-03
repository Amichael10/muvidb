import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ from: vi.fn(), send: vi.fn(), configured: vi.fn() }));
vi.mock('./supabase.js', () => ({ supabase: { from: mocks.from } }));
vi.mock('./meta_whatsapp.js', () => ({
  sendMetaWhatsAppTemplate: mocks.send,
  isWhatsAppConfigured: mocks.configured,
  normalizeWhatsAppNumber: (phone: string) => phone,
}));

import {
  buildCastingAlertTemplateParams,
  dispatchCastingWhatsAppAlerts,
  isCastingOpportunityEligible,
  matchesCastingSubscription,
  normalizeCastingCategories,
  normalizeCastingLocations,
} from './whatsapp_casting_alerts';

function query(data: unknown, error: unknown = null) {
  const q: any = { then: (resolve: any) => Promise.resolve({ data, error }).then(resolve) };
  for (const method of ['select', 'eq', 'in', 'gte', 'lte', 'not', 'order', 'limit', 'upsert', 'maybeSingle']) {
    q[method] = vi.fn(() => q);
  }
  return q;
}

const now = Date.parse('2026-12-02T12:00:00Z');
const baseOpp = {
  id: 'opp-1',
  slug: 'untitled-lagos-feature-2026',
  title: 'Lead & Supporting Roles — Untitled Lagos Feature',
  category: 'casting_call',
  discipline: 'acting',
  production_type: 'feature_film',
  company_name: 'Nollywood Pictures',
  poster_url: 'https://muvidb.com/posters/cast.jpg',
  country: 'Nigeria',
  city: 'Lagos',
  work_arrangement: 'on_location',
  compensation_type: 'paid',
  status: 'published',
  moderation_status: 'approved',
  published_at: '2026-12-02T11:00:00Z',
  expires_at: null,
  application_deadline: '2026-12-20T23:59:59Z',
  created_at: '2026-12-02T11:00:00Z',
};

describe('WhatsApp casting call alerts', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.configured.mockReturnValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('normalizes selected casting categories and drops unknown values', () => {
    expect(normalizeCastingCategories(['casting_call', 'INVALID', 'theatre', 'casting_call'])).toEqual([
      'casting_call',
      'theatre',
    ]);
  });

  it('validates opportunity eligibility for publishing status, approval, deadline, and freshness', () => {
    expect(isCastingOpportunityEligible(baseOpp, now)).toBe(true);
    expect(isCastingOpportunityEligible({ ...baseOpp, status: 'draft' }, now)).toBe(false);
    expect(isCastingOpportunityEligible({ ...baseOpp, moderation_status: 'pending_review' }, now)).toBe(false);
    expect(isCastingOpportunityEligible({ ...baseOpp, application_deadline: '2026-12-01T00:00:00Z' }, now)).toBe(false);
    expect(isCastingOpportunityEligible({ ...baseOpp, published_at: '2026-11-01T00:00:00Z' }, now)).toBe(false);
  });

  it('matches subscriptions across multi-state locations, Abuja (FCT), remote flag, and paid_only', () => {
    expect(normalizeCastingLocations(['Lagos', 'lagos', ' Remote ', 'Abuja (FCT)'])).toEqual([
      'Lagos',
      'Remote',
      'Abuja (FCT)',
    ]);

    const sub = {
      enabled: true,
      categories: ['casting_call', 'commercial'],
      locations: ['Lagos', 'Abuja (FCT)', 'Remote'],
      paid_only: true,
    };
    expect(matchesCastingSubscription(sub, baseOpp)).toBe(true);
    expect(matchesCastingSubscription(sub, { ...baseOpp, city: 'Abuja' })).toBe(true);
    expect(matchesCastingSubscription(sub, { ...baseOpp, city: 'Port Harcourt', work_arrangement: 'remote' })).toBe(true);
    expect(matchesCastingSubscription(sub, { ...baseOpp, category: 'crew_job' })).toBe(false);
    expect(matchesCastingSubscription(sub, { ...baseOpp, compensation_type: 'stipend' })).toBe(false);
    expect(matchesCastingSubscription(sub, { ...baseOpp, city: 'Enugu', work_arrangement: 'on_location' })).toBe(false);
  });

  it('builds 5 Utility template parameters and respects WHATSAPP_CASTING_HEADER_MODE', () => {
    const withImage = buildCastingAlertTemplateParams(baseOpp);
    expect(withImage.headerImageUrl).toBe('https://muvidb.com/posters/cast.jpg');
    expect(withImage.bodyParameters).toEqual([
      'Casting Call',
      'Lead & Supporting Roles — Untitled Lagos Feature',
      'Nollywood Pictures · Feature Film',
      'Lagos, Nigeria · Paid',
      'untitled-lagos-feature-2026',
    ]);

    vi.stubEnv('WHATSAPP_CASTING_HEADER_MODE', 'none');
    const textOnly = buildCastingAlertTemplateParams(baseOpp);
    expect(textOnly.headerImageUrl).toBeUndefined();
  });

  it('dispatches casting alerts idempotently and enforces daily user caps', async () => {
    const upsertLog = query(null);
    const queries = [
      query({ ...baseOpp, published_at: new Date().toISOString() }),
      query([
        { user_id: 'u1', enabled: true, categories: ['casting_call'], location_filter: null, paid_only: false, max_per_day: 3 },
        { user_id: 'u2', enabled: true, categories: ['casting_call'], location_filter: null, paid_only: false, max_per_day: 2 },
        { user_id: 'u3', enabled: true, categories: ['casting_call'], location_filter: null, paid_only: false, max_per_day: 3 },
      ]),
      query([
        { id: 'u1', whatsapp_phone: '2348011111111', whatsapp_enabled: true },
        { id: 'u2', whatsapp_phone: '2348022222222', whatsapp_enabled: true },
        { id: 'u3', whatsapp_phone: '2348033333333', whatsapp_enabled: true },
      ]),
      query([{ user_id: 'u3', status: 'delivered', attempts: 1 }]), // u3 already notified
      query([{ user_id: 'u2' }, { user_id: 'u2' }]), // u2 already hit max_per_day=2
      upsertLog,
    ];
    for (const q of queries) mocks.from.mockReturnValueOnce(q);
    mocks.send.mockResolvedValue({ ok: true, messageId: 'wamid-cast-1' });

    const res = await dispatchCastingWhatsAppAlerts('opp-1');
    expect(res.sentCount).toBe(1);
    expect(res.skippedAlreadyNotified).toBe(1);
    expect(res.skippedRateLimited).toBe(1);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: '2348011111111',
        templateName: 'muvidb_saved_tracker_v2',
      }),
    );
    expect(upsertLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'u1',
        opportunity_id: 'opp-1',
        matched_category: 'casting_call',
        status: 'sent',
      }),
      { onConflict: 'user_id,opportunity_id' },
    );
  });
});
