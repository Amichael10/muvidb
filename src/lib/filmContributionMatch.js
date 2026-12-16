import { supabase } from './supabase';

/** Normalise a comma/newline-separated list of titles into unique trimmed strings. */
export function parseFilmTitleList(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,;\n]/);
  const out = [];
  for (const item of list) {
    const clean = String(item ?? '').trim();
    if (clean && !out.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      out.push(clean);
    }
  }
  return out;
}

/**
 * Attach director & top billed cast snippet to film rows via one batched `credits` query.
 * Kept resilient: if `credits` join fails or returns empty, films still render cleanly.
 */
export async function enrichFilmsWithCredits(films = []) {
  if (!films.length) return [];
  const filmIds = [...new Set(films.map((f) => f.id).filter(Boolean))];
  if (!filmIds.length) return films;

  try {
    const { data: creditRows } = await supabase
      .from('credits')
      .select('film_id, role, billing_order, people(name)')
      .in('film_id', filmIds)
      .order('billing_order', { ascending: true })
      .limit(filmIds.length * 8);

    const byFilm = new Map();
    for (const row of creditRows || []) {
      const personName = row.people?.name;
      if (!row.film_id || !personName) continue;
      if (!byFilm.has(row.film_id)) {
        byFilm.set(row.film_id, { directors: [], cast: [] });
      }
      const bucket = byFilm.get(row.film_id);
      const role = String(row.role || '').toLowerCase();
      if (role.includes('director') && !bucket.directors.includes(personName)) {
        bucket.directors.push(personName);
      } else if (!bucket.cast.includes(personName) && bucket.cast.length < 4) {
        bucket.cast.push(personName);
      }
    }

    return films.map((film) => {
      const ctx = byFilm.get(film.id);
      return {
        ...film,
        directors: ctx?.directors || [],
        topCast: ctx?.cast || [],
      };
    });
  } catch (err) {
    console.warn('Failed to enrich matched films with credits:', err);
    return films;
  }
}

/**
 * Search the MuviDB `films` catalogue for one query string and include cast/director context
 * so duplicate-title entries (e.g. two different "Chasing Shadows") are instantly distinguishable.
 */
export async function searchFilmsWithContext(query, { limit = 10 } = {}) {
  const clean = String(query || '').trim();
  if (clean.length < 2) return [];

  const { data, error } = await supabase
    .from('films')
    .select('id, title, slug, year, poster_url, release_type, content_type, synopsis')
    .ilike('title', `%${clean}%`)
    .order('year', { ascending: false })
    .limit(limit);

  if (error || !data?.length) return [];
  return enrichFilmsWithCredits(data);
}

/**
 * Resolve every free-text title in a submitted `films` field against `public.films`.
 * Returns `{ query, matches }[]` in query order.
 */
export async function findMatchesForSubmittedTitles(rawTitles) {
  const queries = parseFilmTitleList(rawTitles);
  if (!queries.length) return [];

  const settled = await Promise.all(
    queries.slice(0, 8).map(async (q) => ({
      query: q,
      matches: await searchFilmsWithContext(q, { limit: 8 }),
    }))
  );
  return settled;
}

/** Infer default credit role (`actor` / `director` / `producer` / `writer`) from department string. */
export function defaultCreditRole(department = '') {
  const d = String(department || '').toLowerCase();
  if (d.includes('direct')) return 'director';
  if (d.includes('produc')) return 'producer';
  if (d.includes('writ')) return 'writer';
  if (d.includes('cinemat') || d.includes('camera')) return 'cinematographer';
  if (d.includes('edit')) return 'editor';
  return 'actor';
}
