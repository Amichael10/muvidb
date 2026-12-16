import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  bucketHits: 0,
  lastAlertAt: null as string | null,
  telegramCalls: [] as any[],
  blockCalls: [] as any[],
}));

vi.mock('./supabase.js', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      const chain: any = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        maybeSingle: vi.fn(async () => {
          if (table === 'scrape_ip_buckets') {
            return { data: { hits: state.bucketHits, sample_paths: ['/films/a'] }, error: null };
          }
          if (table === 'scrape_alert_log') {
            return { data: state.lastAlertAt ? { last_alert_at: state.lastAlertAt } : null, error: null };
          }
          return { data: null, error: null };
        }),
        upsert: vi.fn(async () => ({ error: null })),
      };
      return chain;
    }),
  },
}));

vi.mock('./telegram.js', () => ({
  telegramConfigured: vi.fn(() => true),
  sendTelegramMessage: vi.fn(async (payload: any) => {
    state.telegramCalls.push(payload);
    return { ok: true };
  }),
}));

vi.mock('./ip_blocklist.js', () => ({
  isIpAllowlisted: vi.fn(async () => false),
  isIpBlocked: vi.fn(async () => false),
  blockIp: vi.fn(async (opts: any) => {
    state.blockCalls.push(opts);
    return { ok: true };
  }),
}));

import { trackPageHit } from './scrape_guard.js';

describe('scrape_guard auto-redirect & Telegram false-data button', () => {
  beforeEach(() => {
    state.bucketHits = 0;
    state.lastAlertAt = null;
    state.telegramCalls = [];
    state.blockCalls = [];
  });

  it('sends a single Redirect to False Data button at 50 hits/5m threshold', async () => {
    state.bucketHits = 49; // next hit crosses 50
    trackPageHit(
      { headers: { 'cf-connecting-ip': '35.209.90.187', 'user-agent': 'Mozilla/5.0 Chrome/131.0.0.0' } },
      '/films/sample-1',
      'page',
    );
    await new Promise((r) => setTimeout(r, 30));

    expect(state.blockCalls).toHaveLength(0);
    expect(state.telegramCalls).toHaveLength(1);
    const call = state.telegramCalls[0];
    expect(call.text).toContain('35.209.90.187');
    expect(call.replyMarkup.inline_keyboard).toEqual([
      [{ text: '🎭 Redirect to False Data', callback_data: 'block:35.209.90.187' }],
    ]);
  });

  it('auto-redirects high-rate scrapers to false data at 75 hits/5m', async () => {
    state.bucketHits = 74; // next hit reaches 75
    state.lastAlertAt = new Date().toISOString(); // even within alert cooldown
    trackPageHit(
      { headers: { 'cf-connecting-ip': '35.209.90.187', 'user-agent': 'Mozilla/5.0 Chrome/131.0.0.0' } },
      '/films/sample-75',
      'page',
    );
    await new Promise((r) => setTimeout(r, 30));

    expect(state.blockCalls).toHaveLength(1);
    expect(state.blockCalls[0]).toMatchObject({
      ip: '35.209.90.187',
      blockedBy: 'auto_guard',
    });
    expect(state.telegramCalls).toHaveLength(1);
    expect(state.telegramCalls[0].text).toContain('Auto-redirected scraper to false data');
    expect(state.telegramCalls[0].replyMarkup.inline_keyboard[0][0].callback_data).toBe('allow:35.209.90.187');
  });
});
