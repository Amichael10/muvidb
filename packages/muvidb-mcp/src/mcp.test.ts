import { describe, it, expect } from 'vitest';
import { createMcpServer } from '../../../api/_lib/mcp/index.js';
import { searchFilms, getFilmCredits, getWhereToWatch } from '../../../api/_lib/mcp/tools/films.js';
import { searchPeople, getPersonFilmography } from '../../../api/_lib/mcp/tools/people.js';
import { getAwardsAndNominations } from '../../../api/_lib/mcp/tools/awards.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const hasLiveSupabase =
  Boolean(supabaseUrl) &&
  !/localhost|127\.0\.0\.1|example\.com|placeholder/i.test(supabaseUrl);

describe('MuviDB MCP Server', () => {
  it('instantiates the MCP server with all 8 read-only annotated tools registered', () => {
    const server = createMcpServer() as any;
    expect(server).toBeDefined();

    const registered = server._registeredTools || {};
    const names = Object.keys(registered);
    expect(names).toEqual([
      'search_films',
      'get_film_details',
      'get_film_credits',
      'get_where_to_watch',
      'search_people',
      'get_person_filmography',
      'get_awards_and_nominations',
      'get_box_office_rankings',
    ]);

    for (const name of names) {
      expect(registered[name].annotations?.readOnlyHint).toBe(true);
      expect(registered[name].annotations?.destructiveHint).toBe(false);
    }
  });

  describe.skipIf(!hasLiveSupabase)('live database queries', () => {
  it('searches films in MuviDB database', async () => {
    const res = await searchFilms({ query: 'Jenifa', limit: 2 });
    expect(res).toBeDefined();
    expect(res.results_count).toBeGreaterThan(0);
    expect(res.films[0].title).toBeDefined();
  }, 15000);

  it('fetches verified film credits with character roles', async () => {
    const res = await getFilmCredits({ title: "Jenifa's Diary" });
    expect(res).toBeDefined();
    expect(res.cast_count).toBeGreaterThan(0);
    expect(res.cast[0].name).toBeDefined();
  }, 15000);

  it('fetches where to watch streaming data', async () => {
    const res = await getWhereToWatch({ title: 'Love and New Notes' });
    expect(res).toBeDefined();
    expect(res.title).toBeDefined();
    expect(res.streaming).toBeDefined();
  }, 15000);

  it('searches people and retrieves verified filmography', async () => {
    const pRes = await searchPeople({ query: 'Funke Akindele', limit: 1 });
    expect(pRes.results_count).toBeGreaterThan(0);
    const person = pRes.people[0];

    const fRes = await getPersonFilmography({ person_id: person.id });
    expect(fRes.name).toBe(person.name);
    expect(fRes.filmography).toBeDefined();
    expect(fRes.filmography.acting.length).toBeGreaterThan(0);
  }, 15000);

  it('retrieves awards and nominations for 2026', async () => {
    const res = await getAwardsAndNominations({ year: 2026, limit: 5 });
    expect(res).toBeDefined();
    expect(res.awards.length).toBeGreaterThan(0);
    expect(typeof res.awards[0].organization).toBe('string');
  }, 15000);
  });
});
