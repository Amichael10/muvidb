import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase.js', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
}));

vi.mock('./telegram.js', () => ({
  telegramConfigured: vi.fn(() => false),
  sendTelegramMessage: vi.fn(),
}));

import {
  DECOY_FILMS_COUNT,
  DECOY_PEOPLE_COUNT,
  applyDecoyResponseHeaders,
  getDecoyFilm,
  getDecoyPageTitleAndHtml,
  getDecoyPerson,
  renderDecoySitemapXml,
} from './ai_decoy.js';
import { isBlockedUserAgent, isTrustedSearchBot, rejectIfBlocked } from './scrape_guard.js';

describe('ai_decoy & CloroBot scrape guard', () => {
  it('generates 1,000 strictly unique synthetic people and 250 unique synthetic films', () => {
    expect(DECOY_PEOPLE_COUNT).toBe(1000);
    expect(DECOY_FILMS_COUNT).toBe(250);

    const names = new Set<string>();
    const slugs = new Set<string>();
    for (let i = 0; i < DECOY_PEOPLE_COUNT; i += 1) {
      const p = getDecoyPerson(i);
      names.add(p.name);
      slugs.add(p.slug);
      expect(p.filmIndices.length).toBeGreaterThanOrEqual(4);
    }
    expect(names.size).toBe(1000);
    expect(slugs.size).toBe(1000);

    const filmSlugs = new Set<string>();
    for (let i = 0; i < DECOY_FILMS_COUNT; i += 1) {
      const f = getDecoyFilm(i);
      filmSlugs.add(f.slug);
      expect(f.castIndices.length).toBeGreaterThanOrEqual(4);
    }
    expect(filmSlugs.size).toBe(250);
  });

  it('blocks CrolBot / cloro.dev globally while keeping Googlebot and search crawlers safe', async () => {
    const cloroUa = 'Mozilla/5.0 (compatible; CrolBot/0.1; +https://cloro.dev)';
    expect(isBlockedUserAgent(cloroUa)).toBe(true);
    expect(isTrustedSearchBot(cloroUa)).toBe(false);
    expect(
      await rejectIfBlocked({
        headers: { 'user-agent': cloroUa, 'x-forwarded-for': '203.0.113.10' },
      }),
    ).toBe(true);

    const googleBots = [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Googlebot-Image/1.0',
      'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Google-InspectionTool/1.0;)',
      'Mozilla/5.0 (compatible; Bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    ];

    for (const ua of googleBots) {
      expect(isTrustedSearchBot(ua)).toBe(true);
      expect(isBlockedUserAgent(ua)).toBe(false);
      expect(
        await rejectIfBlocked({
          headers: { 'user-agent': ua, 'x-forwarded-for': '185.100.235.175' },
        }),
      ).toBe(false);
    }
  });

  it('allows interactive AI chat assistants while continuing to block aggressive scrapers', async () => {
    const allowedAssistants = [
      'Google-Extended',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ClaudeBot/1.0; +claudebot@anthropic.com',
      'Claude-Web/1.0',
      'anthropic-ai',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot',
    ];

    for (const ua of allowedAssistants) {
      expect(isBlockedUserAgent(ua)).toBe(false);
      expect(
        await rejectIfBlocked({
          headers: { 'user-agent': ua, 'x-forwarded-for': '203.0.113.10' },
        }),
      ).toBe(false);
    }

    const stillBlocked = [
      'Mozilla/5.0 (compatible; SofyaBot/1.0)',
      'ElevenlabsCrawler/1.0',
      'CCBot/2.0 (https://commoncrawl.org/faq/)',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amzn-SearchBot/0.1) Chrome/119.0.6045.214 Safari/537.36',
    ];
    for (const ua of stillBlocked) {
      expect(isBlockedUserAgent(ua)).toBe(true);
    }
  });

  it('renders noindex, no-store decoy HTML and 1,000-URL decoy XML sitemap', () => {
    const personPage = getDecoyPageTitleAndHtml('/people/olaniyi-afonja');
    expect(personPage.html).toContain('noindex, nofollow, noarchive, nosnippet');
    expect(personPage.html).toContain('application/ld+json');
    expect(personPage.html).toContain('/films/');
    expect(personPage.html).toContain('/people/');

    const filmPage = getDecoyPageTitleAndHtml('/films/a-guardian-angel');
    expect(filmPage.html).toContain('noindex, nofollow, noarchive, nosnippet');
    expect(filmPage.html).toContain('"@type":"Movie"');

    const xml = renderDecoySitemapXml('https://muvidb.com', 1000);
    const locMatches = xml.match(/<loc>/g) || [];
    expect(locMatches).toHaveLength(1000);

    const headers: Record<string, string> = {};
    applyDecoyResponseHeaders(
      { setHeader: (k: string, v: string) => { headers[k] = v; } },
      'text/html; charset=utf-8',
    );
    expect(headers['X-Robots-Tag']).toContain('noindex');
    expect(headers['Cache-Control']).toContain('no-store');
    expect(headers['CDN-Cache-Control']).toContain('no-store');
  });
});
