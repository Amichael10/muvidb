import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exaGetContents, exaSearch, formatExaExcerpt, getExaKeys, hasExaKey } from './exa.js';

describe('api/_lib/exa', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.EXA_API_KEY;
    delete process.env.exa_api_key;
    delete process.env.EXA_API_KEY_2;
    delete process.env.EXA_API_KEY_3;
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('collects uppercase and lowercase EXA_API_KEY variants without duplicates', () => {
    process.env.EXA_API_KEY = 'exa-main';
    process.env.exa_api_key = 'exa-main';
    process.env.EXA_API_KEY_2 = '"exa-backup"';

    expect(hasExaKey()).toBe(true);
    expect(getExaKeys()).toEqual(['exa-main', 'exa-backup']);
  });

  it('calls Exa /search with highlights and normalizes results', async () => {
    process.env.exa_api_key = 'exa-lower-key';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          requestId: 'req-123',
          results: [
            {
              id: 'https://example.com/article',
              url: 'https://example.com/article',
              title: 'Nollywood Casting Call 2026',
              publishedDate: '2026-11-28T00:00:00.000Z',
              text: 'Full article body with Lagos audition details.',
              highlights: ['Auditions hold in Lekki, Lagos for lead and supporting roles.'],
              score: 0.91,
            },
          ],
        }),
    });
    global.fetch = fetchMock as any;

    const res = await exaSearch({ query: 'Nollywood casting call Lagos', numResults: 5 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.exa.ai/search');
    expect(init.headers['x-api-key']).toBe('exa-lower-key');
    expect(res.requestId).toBe('req-123');
    expect(res.results).toHaveLength(1);
    expect(res.results[0].url).toBe('https://example.com/article');
    expect(formatExaExcerpt(res.results[0])).toContain('Auditions hold in Lekki');
  });

  it('rotates to backup key on 429 rate limit', async () => {
    process.env.EXA_API_KEY = 'exa-key-1';
    process.env.EXA_API_KEY_2 = 'exa-key-2';

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => JSON.stringify({ error: 'Rate limited' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            results: [{ url: 'https://example.com/play', title: 'Lagos Stage Play' }],
          }),
      });
    global.fetch = fetchMock as any;

    const results = await exaGetContents(['https://example.com/play']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Lagos Stage Play');
  });

  it('throws cleanly when no EXA_API_KEY is configured', async () => {
    expect(hasExaKey()).toBe(false);
    await expect(exaSearch({ query: 'Bimbo Ademoye' })).rejects.toThrow(/EXA_API_KEY is not configured/i);
  });
});
