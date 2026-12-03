import { describe, expect, it, vi } from 'vitest';
import { canonicalizeReleaseFilms, SPOTLIGHT_SERIES_SLUGS, getWeekKey, planRollingSocialCalendar } from './monthly_planner.js';

describe('canonicalizeReleaseFilms', () => {
  it('keeps one post for duplicate title/date records and prefers the complete record', () => {
    const result = canonicalizeReleaseFilms([
      { id: 'thin', title: 'Five Figurines', release_date: '2026-11-13', poster_url: 'poster' },
      { id: 'complete', title: 'Five Figurines', release_date: '2026-11-13', poster_url: 'poster', backdrop_url: 'backdrop', synopsis: 'Story' },
      { id: 'other', title: 'Another Film', release_date: '2026-11-13', poster_url: 'poster' },
    ]);
    expect(result.map(film => film.id).sort()).toEqual(['complete', 'other']);
  });

  it('guarantees SPOTLIGHT_SERIES_SLUGS definitions and week key consistency', () => {
    expect(SPOTLIGHT_SERIES_SLUGS.has('actor_spotlight')).toBe(true);
    expect(SPOTLIGHT_SERIES_SLUGS.has('you_know_the_face')).toBe(true);
    expect(SPOTLIGHT_SERIES_SLUGS.has('behind_the_camera')).toBe(true);
    expect(SPOTLIGHT_SERIES_SLUGS.has('filmography')).toBe(true);
    expect(SPOTLIGHT_SERIES_SLUGS.has('where_to_watch')).toBe(false);
    expect(SPOTLIGHT_SERIES_SLUGS.has('new_and_upcoming')).toBe(false);

    // Same calendar week (Mon 2026-11-09 to Sun 2026-11-15) returns identical week key
    expect(getWeekKey('2026-11-09')).toBe(getWeekKey('2026-11-15'));
  });

  it('preserves skipped base slots so the planner does not re-enable a skipped spotlight', async () => {
    const seriesRows = [
      { id: 's-pulse', slug: 'audience_pulse' },
      { id: 's-stage', slug: 'whats_on_stage' },
      { id: 's-watch', slug: 'where_to_watch' },
      { id: 's-face', slug: 'you_know_the_face' },
      { id: 's-conv', slug: 'film_conversation' },
      { id: 's-up', slug: 'new_and_upcoming' },
    ];
    const skippedSpotlight = {
      planner_key: 'base:2026-12-04:4',
      status: 'skipped',
      selection_locked: true,
      scheduled_date: '2026-12-04',
      series_id: 's-face',
      social_content_series: { slug: 'you_know_the_face' },
    };

    const makeBuilder = (table: string, state: { likePrefix?: string } = {}) => {
      const b: any = {
        select: vi.fn(() => b),
        eq: vi.fn(() => b),
        gte: vi.fn(() => b),
        lte: vi.fn(() => b),
        lt: vi.fn(() => b),
        not: vi.fn(() => b),
        in: vi.fn(() => b),
        like: vi.fn((_col: string, prefix: string) => {
          state.likePrefix = prefix;
          return b;
        }),
        order: vi.fn(() => b),
        then: (resolve: any) => {
          if (table === 'social_content_series') return resolve({ data: seriesRows, error: null });
          if (table === 'social_calendar' && state.likePrefix === 'base:%') {
            return resolve({ data: [skippedSpotlight], error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return b;
    };

    const mockClient = {
      from: (table: string) => makeBuilder(table),
    } as any;

    const res = await planRollingSocialCalendar({
      start: new Date('2026-12-04T00:00:00Z'),
      days: 1,
      dryRun: true,
      client: mockClient,
    });
    expect(res.rows.some((r: any) => r.planner_key === 'base:2026-12-04:4')).toBe(false);
  });
});

