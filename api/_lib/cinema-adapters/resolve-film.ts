import type { SupabaseClient } from '@supabase/supabase-js';
import type { ScrapedShowtime } from './types.js';

export interface CinemaResolvedFilm {
  id: string;
  title: string;
  poster_url: string | null;
  backdrop_url: string | null;
  is_in_cinemas: boolean;
  synopsis: string | null;
  runtime_minutes: number | null;
  genres: string[] | null;
  year: number | null;
  nfvcb_rating: string | null;
  trailer_external_url: string | null;
}

const AFRICAN_ISO_TO_NAME: Record<string, string> = {
  DZ: 'Algeria', AO: 'Angola', BJ: 'Benin', BW: 'Botswana', BF: 'Burkina Faso',
  BI: 'Burundi', CV: 'Cabo Verde', CM: 'Cameroon', CF: 'Central African Republic',
  TD: 'Chad', KM: 'Comoros', CG: 'Congo', CD: 'Congo (DRC)', CI: 'Ivory Coast',
  DJ: 'Djibouti', EG: 'Egypt', GQ: 'Equatorial Guinea', ER: 'Eritrea',
  SZ: 'Eswatini', ET: 'Ethiopia', GA: 'Gabon', GM: 'Gambia', GH: 'Ghana',
  GN: 'Guinea', GW: 'Guinea-Bissau', KE: 'Kenya', LS: 'Lesotho', LR: 'Liberia',
  LY: 'Libya', MG: 'Madagascar', MW: 'Malawi', ML: 'Mali', MR: 'Mauritania',
  MU: 'Mauritius', MA: 'Morocco', MZ: 'Mozambique', NA: 'Namibia', NE: 'Niger',
  NG: 'Nigeria', RW: 'Rwanda', ST: 'Sao Tome and Principe', SN: 'Senegal',
  SC: 'Seychelles', SL: 'Sierra Leone', SO: 'Somalia', ZA: 'South Africa',
  SS: 'South Sudan', SD: 'Sudan', TZ: 'Tanzania', TG: 'Togo', TN: 'Tunisia',
  UG: 'Uganda', ZM: 'Zambia', ZW: 'Zimbabwe',
};

const FILM_SELECT =
  'id,title,poster_url,backdrop_url,is_in_cinemas,is_nollywood,countries,synopsis,runtime_minutes,genres,year,nfvcb_rating,trailer_external_url,tmdb_id,needs_review';

const resolutionCache = new Map<string, Promise<CinemaResolvedFilm | null>>();

export function resetCinemaResolutionCache(): void {
  resolutionCache.clear();
}

function normalizedTitle(value: string): string {
  return (value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02BC']/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Prevent inserting duplicate cinema rows when the film already exists under
 * the same `tmdb_id` or normalized title (for example with `is_in_cinemas = false`
 * or `source = 'manual'`).
 */
async function findExistingCatalogFilm(
  supabase: SupabaseClient,
  options: { tmdbId?: number | null; titles: Array<string | null | undefined>; backfillTmdbId?: number | null },
): Promise<CinemaResolvedFilm | null> {
  if (options.tmdbId) {
    const { data: byTmdb } = await supabase
      .from('films')
      .select(FILM_SELECT)
      .eq('tmdb_id', options.tmdbId)
      .order('needs_review', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(5);

    if (byTmdb?.length) {
      return byTmdb[0] as CinemaResolvedFilm;
    }
  }

  const candidateTitles = [...new Set(
    options.titles.map((t) => String(t || '').trim()).filter((t) => t.length >= 2),
  )];
  const expectedNorms = new Set(candidateTitles.map(normalizedTitle).filter(Boolean));
  const expectedNoThe = new Set([...expectedNorms].map((n) => n.replace(/^the /, '')));

  for (const rawTitle of candidateTitles) {
    const { data: fastHits } = await supabase.rpc('search_films_fast', {
      q: rawTitle,
      lim: 15,
    });
    const rows = Array.isArray(fastHits) && fastHits.length
      ? fastHits
      : (await supabase.from('films').select(FILM_SELECT).ilike('title', rawTitle).limit(5)).data || [];

    const matched = rows.find((row: any) => {
      const norm = normalizedTitle(row?.title || '');
      if (!norm) return false;
      return expectedNorms.has(norm) || expectedNoThe.has(norm.replace(/^the /, ''));
    });

    if (matched?.id) {
      if (options.backfillTmdbId && !matched.tmdb_id) {
        await supabase
          .from('films')
          .update({ tmdb_id: options.backfillTmdbId })
          .eq('id', matched.id)
          .is('tmdb_id', null);
      }
      return matched as CinemaResolvedFilm;
    }
  }

  return null;
}

function imageUrl(path: string | null | undefined, size: 'w500' | 'w1280'): string | null {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
}

function trailerUrl(videos: any): string | null {
  const video = videos?.results?.find(
    (item: any) => item.site === 'YouTube' && item.type === 'Trailer' && item.official,
  ) ?? videos?.results?.find((item: any) => item.site === 'YouTube' && item.type === 'Trailer');
  return video?.key ? `https://www.youtube.com/watch?v=${video.key}` : null;
}

async function resolveFromTmdb(
  supabase: SupabaseClient,
  title: string,
  source: string,
): Promise<CinemaResolvedFilm | null> {
  const apiKey = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY;
  if (!apiKey) return null;

  try {
    const search = await fetch(
      `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(title)}`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!search.ok) return null;

    const searchData = await search.json() as { results?: any[] };
    const expected = normalizedTitle(title);
    const expectedNoThe = expected.replace(/^the /, '');
    const candidate = (searchData.results || []).slice(0, 8).find((item) => {
      const tNorm = normalizedTitle(item.title || '');
      const oNorm = normalizedTitle(item.original_title || '');
      return (
        tNorm === expected ||
        oNorm === expected ||
        tNorm.replace(/^the /, '') === expectedNoThe ||
        oNorm.replace(/^the /, '') === expectedNoThe
      );
    });
    if (!candidate?.id) return null;

    const detailsResponse = await fetch(
      `https://api.themoviedb.org/3/movie/${candidate.id}?api_key=${encodeURIComponent(apiKey)}&append_to_response=videos`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!detailsResponse.ok) return null;

    const details = await detailsResponse.json() as any;
    const prodCountries: Array<{ iso_3166_1?: string; name?: string }> = details.production_countries || [];
    const africanCodes = prodCountries
      .map((c) => String(c.iso_3166_1 || '').toUpperCase())
      .filter((code) => Boolean(AFRICAN_ISO_TO_NAME[code]));
    if (africanCodes.length === 0) return null;

    const isNigerian = africanCodes.includes('NG');
    const resolvedCountries = prodCountries
      .map((c) => {
        const code = String(c.iso_3166_1 || '').toUpperCase();
        return AFRICAN_ISO_TO_NAME[code] || c.name || code;
      })
      .filter(Boolean);

    const existing = await findExistingCatalogFilm(supabase, {
      tmdbId: details.id,
      titles: [title, details.title, details.original_title],
      backfillTmdbId: details.id,
    });
    if (existing) return existing;

    const releaseYear = details.release_date ? Number(details.release_date.slice(0, 4)) : null;
    const payload = {
      title: details.title || title,
      original_title: details.original_title || null,
      synopsis: details.overview || null,
      year: Number.isFinite(releaseYear) ? releaseYear : null,
      release_date: details.release_date || null,
      poster_url: imageUrl(details.poster_path, 'w500'),
      backdrop_url: imageUrl(details.backdrop_path, 'w1280'),
      runtime_minutes: details.runtime || null,
      genres: details.genres?.map((genre: any) => genre.name).filter(Boolean) || null,
      countries: resolvedCountries.length ? resolvedCountries : ['Nigeria'],
      languages: details.spoken_languages?.map((language: any) => language.english_name).filter(Boolean) || null,
      tmdb_id: details.id,
      tmdb_rating: details.vote_average || null,
      tmdb_vote_count: details.vote_count || 0,
      trailer_external_url: trailerUrl(details.videos),
      trailer_source: 'youtube',
      source: `tmdb-cinema:${source}`,
      release_type: 'cinema',
      status: 'released',
      is_nollywood: isNigerian,
      is_in_cinemas: true,
      coming_soon: false,
      is_published: true,
      needs_review: true,
    };

  const { data, error } = await supabase
    .from('films')
    .insert(payload)
    .select('id,title,poster_url,backdrop_url,is_in_cinemas,synopsis,runtime_minutes,genres,year,nfvcb_rating,trailer_external_url')
    .single();

  if (!error && data) return data as CinemaResolvedFilm;

  if (error?.code === '23505') {
    const { data: existing } = await supabase
      .from('films')
      .select('id,title,poster_url,backdrop_url,is_in_cinemas,synopsis,runtime_minutes,genres,year,nfvcb_rating,trailer_external_url')
      .eq('tmdb_id', details.id)
      .limit(1);
    return (existing?.[0] as CinemaResolvedFilm | undefined) ?? null;
  }

    console.error(`[cinema-resolver] Could not create "${title}":`, error?.message);
    return null;
  } catch (err: any) {
    console.warn(`[cinema-resolver] TMDB lookup failed for "${title}":`, err.message);
    return null;
  }
}

export async function resolveFromMeta(
  supabase: SupabaseClient,
  title: string,
  source: string,
  meta?: ScrapedShowtime['filmMeta'],
): Promise<CinemaResolvedFilm | null> {
  if (!meta?.isNollywood) return null;

  const existing = await findExistingCatalogFilm(supabase, { titles: [title] });
  if (existing) return existing;

  const payload = {
    title,
    synopsis: meta.synopsis || null,
    year: meta.releaseYear || new Date().getFullYear(),
    poster_url: meta.posterUrl || null,
    backdrop_url: meta.backdropUrl || null,
    runtime_minutes: meta.runtimeMinutes || null,
    genres: meta.genres?.length ? meta.genres : ['Drama'],
    nfvcb_rating: meta.rating && ['G', 'PG', 'PG-13', '12A', '12', '15', '18'].includes(meta.rating.trim().toUpperCase()) ? meta.rating.trim().toUpperCase() : null,
    source: `cinema-enrichment:${source}`,
    release_type: 'cinema',
    status: 'released',
    is_nollywood: true,
    is_in_cinemas: true,
    coming_soon: false,
    is_published: true,
    needs_review: true,
  };

  const { data, error } = await supabase
    .from('films')
    .insert(payload)
    .select('id,title,poster_url,backdrop_url,is_in_cinemas,synopsis,runtime_minutes,genres,year,nfvcb_rating,trailer_external_url')
    .single();

  if (!error && data) return data as CinemaResolvedFilm;
  return null;
}

export function resolveMissingNollywoodFilm(
  supabase: SupabaseClient,
  title: string,
  source: string,
  meta?: ScrapedShowtime['filmMeta'],
): Promise<CinemaResolvedFilm | null> {
  const key = normalizedTitle(title);
  if (!resolutionCache.has(key)) {
    resolutionCache.set(key, (async () => {
      const fromTmdb = await resolveFromTmdb(supabase, title, source).catch((error) => {
        console.error(`[cinema-resolver] TMDB lookup failed for "${title}":`, error);
        return null;
      });
      if (fromTmdb) return fromTmdb;
      if (meta?.isNollywood) {
        return resolveFromMeta(supabase, title, source, meta).catch((error) => {
          console.error(`[cinema-resolver] Meta lookup failed for "${title}":`, error);
          return null;
        });
      }
      return null;
    })());
  }
  return resolutionCache.get(key)!;
}

export function scrapedFilmUpdates(
  film: CinemaResolvedFilm,
  meta?: ScrapedShowtime['filmMeta'],
): Record<string, unknown> {
  if (!meta) return {};

  const updates: Record<string, unknown> = {};
  if (!film.synopsis && meta.synopsis) updates.synopsis = meta.synopsis;
  if (!film.runtime_minutes && meta.runtimeMinutes && meta.runtimeMinutes >= 20 && meta.runtimeMinutes <= 600) {
    updates.runtime_minutes = meta.runtimeMinutes;
  }
  if ((!film.genres || film.genres.length === 0) && meta.genres?.length) updates.genres = meta.genres;
  if (!film.year && meta.releaseYear) updates.year = meta.releaseYear;
  if (!film.trailer_external_url && meta.trailerUrl) updates.trailer_external_url = meta.trailerUrl;

  const rating = meta.rating?.trim().toUpperCase();
  if (!film.nfvcb_rating && rating && ['G', 'PG', 'PG-13', '12A', '12', '15', '18'].includes(rating)) {
    updates.nfvcb_rating = rating;
  }

  return updates;
}

