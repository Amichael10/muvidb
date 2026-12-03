import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../supabase.js', () => {
  const queryBuilder: any = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    like: vi.fn().mockReturnThis(),
    ilike: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    then: (resolve: any) => resolve({ data: [], error: null }),
  };
  return {
    supabase: {
      from: vi.fn(() => queryBuilder),
    },
  };
});

vi.mock('../social_studio.js', () => ({
  approveEditorialSlot: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('./candidate_service.js', () => ({
  fetchSeriesCandidates: vi.fn(),
  getPublishedEntityIds: vi.fn().mockResolvedValue(new Set()),
}));

vi.mock('./social_preflight.js', () => ({
  preflightFilm: vi.fn(),
  inspectArtwork: vi.fn().mockResolvedValue({ orientation: 'portrait' }),
}));

import { autoScheduleDueCalendarSlots } from './auto_scheduler.js';
import { fetchSeriesCandidates } from './candidate_service.js';
import { preflightFilm } from './social_preflight.js';
import { approveEditorialSlot } from '../social_studio.js';
import { supabase } from '../supabase.js';

describe('autoScheduleDueCalendarSlots candidate fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('replaces an invalid pre-assigned candidate (missing crew) with the next eligible candidate instead of skipping the slot', async () => {
    // 1. Mock slots query to return one slot with an invalid movie
    const mockSlot = {
      id: 'slot-1',
      scheduled_date: '2026-10-26',
      scheduled_time: '08:00:00',
      status: 'planned',
      priority: 'urgent',
      subject_entity_type: 'movie',
      subject_entity_id: 'film-invalid-crew',
      planner_key: 'release:film-invalid-crew:2026-10-26',
      social_content_series: { id: 's-1', name: 'New & Upcoming', slug: 'new_and_upcoming' },
    };

    const fromMock = vi.mocked(supabase.from);
    fromMock.mockImplementation((table: string) => {
      if (table === 'social_calendar') {
        const query: any = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          like: vi.fn().mockReturnThis(),
          gte: vi.fn().mockReturnThis(),
          lt: vi.fn().mockReturnThis(),
          lte: vi.fn().mockReturnThis(),
          not: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [mockSlot], error: null }),
          update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
          then: (resolve: any) => resolve({ data: [], error: null }),
        };
        return query;
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        not: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        single: vi.fn().mockResolvedValue({ data: null, error: null }),
        then: (resolve: any) => resolve({ data: [], error: null }),
      } as any;
    });

    // 2. Mock preflight: film-invalid-crew fails with missing crew
    // replacement candidate film-valid passes!
    vi.mocked(preflightFilm).mockImplementation(async (filmId: string) => {
      if (filmId === 'film-invalid-crew') {
        return {
          ready: false,
          reasons: ['missing_director_or_crew'],
          artwork: { orientation: 'portrait' as const },
        } as any;
      }
      if (filmId === 'film-landscape') {
        return {
          ready: true,
          reasons: [],
          artwork: { orientation: 'landscape' as const },
        } as any;
      }
      if (filmId === 'film-valid') {
        return {
          ready: true,
          reasons: [],
          artwork: { orientation: 'portrait' as const },
          title: 'Qualified Nollywood Hit',
        } as any;
      }
      return { ready: false, reasons: ['not_found'] } as any;
    });

    // 3. Mock candidate_service returning a list where first is landscape, second is valid
    vi.mocked(fetchSeriesCandidates).mockResolvedValue([
      {
        id: 'film-landscape',
        type: 'movie',
        name: 'Landscape Movie',
        imageUrl: 'https://example.com/landscape.jpg',
        completenessScore: 0.9,
        data: {},
      },
      {
        id: 'film-valid',
        type: 'movie',
        name: 'Qualified Nollywood Hit',
        imageUrl: 'https://example.com/portrait.jpg',
        completenessScore: 0.95,
        data: {},
      },
    ]);

    const result = await autoScheduleDueCalendarSlots(new Date('2026-10-26T07:00:00Z'));

    // The slot should NOT be skipped!
    expect(result.skipped).toHaveLength(0);
    expect(result.scheduled).toContain('slot-1');

    // approveEditorialSlot should have been called with film-valid
    expect(approveEditorialSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        slotId: 'slot-1',
        candidateId: 'film-valid',
        candidateType: 'movie',
      }),
      expect.any(Object),
    );
  });

  it('replaces a stage play with square artwork with an eligible behind_the_camera candidate', async () => {
    const mockPlaySlot = {
      id: 'slot-stage-1',
      scheduled_date: '2026-10-26',
      scheduled_time: '12:00:00',
      status: 'planned',
      priority: 'normal',
      subject_entity_type: 'play',
      subject_entity_id: 'play-square-artwork',
      planner_key: 'base:2026-10-26:2',
      social_content_series: { id: 's-stage', name: "What's On Stage", slug: 'whats_on_stage' },
    };

    const fromMock = vi.mocked(supabase.from);
    fromMock.mockImplementation((table: string) => {
      if (table === 'social_calendar') {
        const query: any = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          like: vi.fn().mockReturnThis(),
          gte: vi.fn().mockReturnThis(),
          lt: vi.fn().mockReturnThis(),
          lte: vi.fn().mockReturnThis(),
          not: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [mockPlaySlot], error: null }),
          update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
          then: (resolve: any) => resolve({ data: [], error: null }),
        };
        return query;
      }
      if (table === 'plays') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: 'play-square-artwork',
              title: 'Square Play',
              status: 'published',
              poster_url: 'https://example.com/square.png',
            },
            error: null,
          }),
        } as any;
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        not: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        single: vi.fn().mockResolvedValue({ data: null, error: null }),
        then: (resolve: any) => resolve({ data: [], error: null }),
      } as any;
    });

    const { inspectArtwork } = await import('./social_preflight.js');
    vi.mocked(inspectArtwork).mockImplementation(async (url: any) => {
      if (url?.includes('square')) return { orientation: 'square' as const, url, width: 1080, height: 1080 };
      return { orientation: 'portrait' as const, url, width: 1080, height: 1350 };
    });

    vi.mocked(fetchSeriesCandidates).mockImplementation(async (seriesSlug: string) => {
      if (seriesSlug === 'whats_on_stage') return [];
      if (seriesSlug === 'behind_the_camera') {
        return [
          {
            id: 'director-omoruyi',
            type: 'person',
            name: 'Omoruyi Efosa Emmanuel',
            imageUrl: 'https://example.com/omoruyi.webp',
            completenessScore: 0.95,
            data: {},
          },
        ];
      }
      return [];
    });

    const result = await autoScheduleDueCalendarSlots(new Date('2026-10-26T11:00:00Z'));
    expect(result.skipped).toHaveLength(0);
    expect(result.scheduled).toContain('slot-stage-1');
    expect(approveEditorialSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        slotId: 'slot-stage-1',
        candidateId: 'director-omoruyi',
        candidateType: 'person',
      }),
      expect.any(Object),
    );
  });

  it('skips a selection-locked release movie with a landscape poster instead of generating a reel', async () => {
    const lockedSlot = {
      id: 'slot-locked-landscape',
      scheduled_date: '2026-10-26',
      scheduled_time: '08:00:00',
      status: 'subject_selected',
      priority: 'urgent',
      selection_locked: true,
      subject_entity_type: 'movie',
      subject_entity_id: 'film-locked-landscape',
      planner_key: 'release:film-locked-landscape:2026-10-26',
      social_content_series: { id: 's-1', name: 'New & Upcoming', slug: 'new_and_upcoming' },
    };

    const updateSpy = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    const fromMock = vi.mocked(supabase.from);
    fromMock.mockImplementation((table: string) => {
      if (table === 'social_calendar') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          like: vi.fn().mockReturnThis(),
          gte: vi.fn().mockReturnThis(),
          lt: vi.fn().mockReturnThis(),
          lte: vi.fn().mockReturnThis(),
          not: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [lockedSlot], error: null }),
          update: updateSpy,
          then: (resolve: any) => resolve({ data: [], error: null }),
        } as any;
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        not: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        single: vi.fn().mockResolvedValue({ data: null, error: null }),
        then: (resolve: any) => resolve({ data: [], error: null }),
      } as any;
    });

    vi.mocked(preflightFilm).mockResolvedValue({
      ready: false,
      reasons: ['landscape_poster'],
      artwork: { orientation: 'landscape' as const },
      title: 'Landscape Release',
    } as any);

    const result = await autoScheduleDueCalendarSlots(new Date('2026-10-26T07:00:00Z'));
    expect(result.scheduled).toHaveLength(0);
    expect(result.skipped).toEqual([
      { slotId: 'slot-locked-landscape', reason: 'no_eligible_candidate_new_and_upcoming' },
    ]);
    expect(approveEditorialSlot).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 'skipped', preflight_status: 'blocked' }));
  });
});
