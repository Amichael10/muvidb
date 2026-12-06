import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolveFromMeta,
  resolveMissingNollywoodFilm,
  resetCinemaResolutionCache,
} from './resolve-film.js';
import { cleanCinemaListingTitle, normalizeCinemaTitle } from './upsert.js';

function makeSupabaseMock({
  byTmdb = [],
  byTitle = [],
}: {
  byTmdb?: any[];
  byTitle?: any[];
}) {
  const insertSpy = vi.fn(() => ({
    select: () => ({ single: async () => ({ data: { id: 'new-dup' }, error: null }) }),
  }));
  const updateEqIsSpy = vi.fn(async () => ({ error: null }));

  const supabase: any = {
    rpc: vi.fn(async () => ({ data: [], error: null })),
    from: vi.fn((table: string) => {
      if (table !== 'films') {
        return { select: () => ({ limit: async () => ({ data: [] }) }) };
      }
      const state: { filterCol?: string } = {};
      const chain: any = {
        select: () => chain,
        eq: (col: string) => {
          state.filterCol = col;
          return chain;
        },
        ilike: (col: string) => {
          state.filterCol = col;
          return chain;
        },
        order: () => chain,
        limit: async () => {
          if (state.filterCol === 'tmdb_id') return { data: byTmdb, error: null };
          if (state.filterCol === 'title') return { data: byTitle, error: null };
          return { data: [], error: null };
        },
        insert: insertSpy,
        update: () => ({
          eq: () => ({ is: updateEqIsSpy }),
        }),
      };
      return chain;
    }),
  };

  return { supabase, insertSpy, updateEqIsSpy };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetCinemaResolutionCache();
});

describe('cinema film deduplication guards', () => {
  it('cleans HTML entities, curly apostrophes, and dub suffixes uniformly', () => {
    expect(cleanCinemaListingTitle('The Secret Lives of Baba Segi&#39;s Wives (English Dub)'))
      .toBe("The Secret Lives of Baba Segi's Wives");
    expect(normalizeCinemaTitle("The Secret Lives of Baba Segi’s Wives"))
      .toBe('the secret lives of baba segis wives');
  });

  it('reuses existing film by tmdb_id inside resolveFromTmdb instead of inserting a duplicate', async () => {
    process.env.TMDB_API_KEY = 'test-key';
    const existingRow = {
      id: 'existing-baba-segi',
      title: "The Secret Lives of Baba Segi's Wives",
      poster_url: 'https://cdn.example/poster.jpg',
      backdrop_url: null,
      is_in_cinemas: false,
      is_nollywood: true,
      countries: ['Nigeria'],
      synopsis: 'Existing synopsis',
      runtime_minutes: 120,
      genres: ['Drama'],
      year: 2026,
      nfvcb_rating: '15',
      trailer_external_url: null,
      tmdb_id: 1744003,
      needs_review: false,
    };

    const { supabase, insertSpy } = makeSupabaseMock({ byTmdb: [existingRow] });

    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/search/movie')) {
        return {
          ok: true,
          json: async () => ({
            results: [{ id: 1744003, title: "The Secret Lives of Baba Segi's Wives" }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          id: 1744003,
          title: "The Secret Lives of Baba Segi's Wives",
          original_title: "The Secret Lives of Baba Segi's Wives",
          production_countries: [{ iso_3166_1: 'NG', name: 'Nigeria' }],
          release_date: '2026-09-18',
          genres: [{ name: 'Drama' }],
          spoken_languages: [],
        }),
      };
    }));

    const resolved = await resolveMissingNollywoodFilm(
      supabase,
      "Secret Lives of Baba Segi's Wives",
      'bluepictures',
    );

    expect(resolved?.id).toBe('existing-baba-segi');
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it('reuses existing film by normalized title inside resolveFromMeta without inserting', async () => {
    const existingRow = {
      id: 'existing-meta-film',
      title: "The Secret Lives of Baba Segi's Wives",
      poster_url: null,
      backdrop_url: null,
      is_in_cinemas: false,
      synopsis: null,
      runtime_minutes: null,
      genres: ['Drama'],
      year: 2026,
      nfvcb_rating: null,
      trailer_external_url: null,
    };

    const { supabase, insertSpy } = makeSupabaseMock({ byTitle: [existingRow] });

    const resolved = await resolveFromMeta(supabase, "Secret Lives of Baba Segi’s Wives", 'bluepictures', {
      isNollywood: true,
    });

    expect(resolved?.id).toBe('existing-meta-film');
    expect(insertSpy).not.toHaveBeenCalled();
  });
});
