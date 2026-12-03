import { describe, expect, it, vi } from 'vitest';
import { classifyArtworkOrientation, preflightFilm } from './social_preflight.js';

describe('classifyArtworkOrientation', () => {
  it('identifies YouTube landscape thumbnails for rejection', () => {
    expect(classifyArtworkOrientation(480, 360)).toBe('landscape');
  });

  it('accepts portrait posters and distinguishes square artwork', () => {
    expect(classifyArtworkOrientation(500, 750)).toBe('portrait');
    expect(classifyArtworkOrientation(1000, 1000)).toBe('square');
  });

  it('marks films with landscape/thumbnail posters as not ready in preflightFilm', async () => {
    const mockFilm = {
      id: 'film-yt',
      title: 'Landscape Test Film',
      poster_url: 'https://i.ytimg.com/vi/abc123/maxresdefault.jpg',
      synopsis: 'A sufficiently long synopsis describing the African cinema plot in detail for validation.',
      status: 'upcoming',
      year: 2026,
      liked_percent: 85,
      updated_at: '2026-12-01T00:00:00Z',
      credits: [
        { role: 'actor', people: { id: 'p1', name: 'Actor One' } },
        { role: 'director', people: { id: 'p2', name: 'Director One' } },
      ],
    };

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network disabled in unit test')) as any;
    const mockClient = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: mockFilm, error: null }),
      })),
    } as any;

    try {
      const result = await preflightFilm('film-yt', mockClient);
      expect(result.ready).toBe(false);
      expect(result.reasons).toContain('landscape_poster');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
