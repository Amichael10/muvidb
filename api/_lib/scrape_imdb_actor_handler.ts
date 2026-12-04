import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import * as cheerio from 'cheerio';
import { attachGenresBatch } from './film_enrichment.js';

function getSupabase() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
  return createClient(url, key, { auth: { persistSession: false } });
}

const FIRECRAWL_KEYS = (() => {
  const raw: (string | undefined)[] = [
    process.env.FIRECRAWL_API_KEY,
    process.env.VITE_FIRECRAWL_API_KEY,
  ];
  for (let i = 2; i <= 5; i += 1) raw.push(process.env[`FIRECRAWL_API_KEY_${i}`]);
  return [
    ...new Set(
      raw.filter(Boolean).flatMap((k) => k!.split(',')).map((k) => k.trim()).filter(Boolean),
    ),
  ];
})();

let fcKeyIdx = 0;

const TMDB_KEY = process.env.VITE_TMDB_API_KEY || process.env.TMDB_API_KEY || '';
const TMDB_TOKEN = process.env.TMDB_ACCESS_TOKEN || '';
const OMDB_KEY = process.env.OMDb_API || process.env.OMDB_API_KEY || '';

function slugify(text: string): string {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'untitled';
}

function toHighResImdbImage(url?: string | null, maxWidth = 1000): string | null {
  if (!url) return null;
  const clean = String(url).trim();
  if (!clean || clean.includes('nopicture') || clean.includes('default_avatar')) return null;
  if (clean.includes('._V1_')) {
    return clean.replace(/\._V1_.*?\.(jpg|jpeg|png|webp)/i, `._V1_QL75_UX${maxWidth}_.$1`);
  }
  return clean;
}

function formatImdbDateObj(d?: { year?: number | null; month?: number | null; day?: number | null } | null): string | null {
  if (!d?.year) return null;
  if (!d.month || !d.day) return null;
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

function parseReadableDate(raw?: string | null): string | null {
  if (!raw || raw === 'N/A') return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function normalizeCreditRole(rawRole?: string | null, defaultRole = 'actor'): string {
  const r = String(rawRole || '').toLowerCase();
  if (/director of photography|cinematograph/i.test(r)) return 'cinematographer';
  if (/direct/i.test(r)) return 'director';
  if (/writer|screenplay|story|creator/i.test(r)) return 'writer';
  if (/produc|executive produc/i.test(r)) return 'producer';
  if (/editor/i.test(r)) return 'editor';
  if (/compos|music/i.test(r)) return 'composer';
  if (/actress|actor|cast|self/i.test(r)) return 'actor';
  return defaultRole;
}

function parseNextData(rawHtml: string): Record<string, any> | null {
  if (!rawHtml) return null;
  try {
    const $ = cheerio.load(rawHtml);
    const nextText = $('#__NEXT_DATA__').html();
    if (nextText) return JSON.parse(nextText);
  } catch {}
  return null;
}

function parseJsonLd(rawHtml: string): Record<string, any> | null {
  if (!rawHtml) return null;
  try {
    const $ = cheerio.load(rawHtml);
    const ldText = $('script[type="application/ld+json"]').first().html();
    if (ldText) return JSON.parse(ldText);
  } catch {}
  return null;
}

async function scrapeWithFirecrawl(url: string): Promise<{ rawHtml: string; markdown: string }> {
  if (!FIRECRAWL_KEYS.length) {
    throw new Error('Missing FIRECRAWL_API_KEY');
  }

  let lastError = 'Firecrawl scrape failed';
  for (let attempt = 0; attempt < FIRECRAWL_KEYS.length * 2; attempt += 1) {
    const apiKey = FIRECRAWL_KEYS[fcKeyIdx % FIRECRAWL_KEYS.length];
    try {
      const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url,
          formats: ['rawHtml', 'markdown'],
          onlyMainContent: false,
        }),
        signal: AbortSignal.timeout(20_000),
      });

      if (res.ok) {
        const json: any = await res.json();
        if (json?.success && json?.data) {
          return {
            rawHtml: json.data.rawHtml || json.data.html || '',
            markdown: json.data.markdown || '',
          };
        }
      }

      const errText = await res.text().catch(() => '');
      lastError = `Firecrawl (${res.status}): ${errText.slice(0, 180)}`;
      if ([401, 402, 403, 429].includes(res.status)) {
        fcKeyIdx = (fcKeyIdx + 1) % FIRECRAWL_KEYS.length;
        continue;
      }
      throw new Error(lastError);
    } catch (err: any) {
      lastError = err?.message || String(err);
      fcKeyIdx = (fcKeyIdx + 1) % FIRECRAWL_KEYS.length;
    }
  }

  throw new Error(lastError);
}

async function safeScrape(url: string): Promise<{ rawHtml: string; markdown: string } | null> {
  try {
    return await scrapeWithFirecrawl(url);
  } catch (err: any) {
    console.warn(`[imdb-scrape] skipped ${url}: ${err?.message}`);
    return null;
  }
}

async function tmdbFetch(path: string) {
  if (!TMDB_TOKEN && !TMDB_KEY) return null;
  const sep = path.includes('?') ? '&' : '?';
  const url = TMDB_TOKEN
    ? `https://api.themoviedb.org/3${path}`
    : `https://api.themoviedb.org/3${path}${sep}api_key=${encodeURIComponent(TMDB_KEY)}`;
  const headers: Record<string, string> = TMDB_TOKEN ? { Authorization: `Bearer ${TMDB_TOKEN}` } : {};
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(6_000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchOmdbByImdbId(imdbId: string) {
  if (!OMDB_KEY || !imdbId) return null;
  try {
    const res = await fetch(
      `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&plot=full&apikey=${encodeURIComponent(OMDB_KEY)}`,
      { signal: AbortSignal.timeout(5_000) },
    );
    if (!res.ok) return null;
    const data: any = await res.json();
    if (data?.Response === 'False') return null;
    return data;
  } catch {
    return null;
  }
}

interface ExtractedActorCredit {
  title: string;
  year: number | null;
  role: string;
  character: string;
  imdbId: string;
  contentType?: 'movie' | 'series';
}

interface FilmCreditPerson {
  name: string;
  role: string;
  character?: string | null;
  photoUrl?: string | null;
  billingOrder: number;
}

interface FilmAwardItem {
  organization: string;
  year: number | null;
  category: string | null;
  recipients: string[];
  won: boolean;
}

interface EnrichedTitlePayload {
  imdbId: string;
  title: string;
  year: number | null;
  releaseDate: string | null;
  runtimeMinutes: number | null;
  synopsis: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  contentType: 'movie' | 'series';
  tmdbId: string | null;
  tmdbRating: number | null;
  productionCompanies: string[];
  distributionCompanies: string[];
  awards: FilmAwardItem[];
  credits: FilmCreditPerson[];
}

function parseActorFilmography(rawHtml: string, markdown: string, defaultRole: string): ExtractedActorCredit[] {
  const byImdbId = new Map<string, ExtractedActorCredit>();
  const nd = parseNextData(rawHtml);
  const main = nd?.props?.pageProps?.mainColumnData || {};

  const groups = [
    ...(Array.isArray(main?.released?.edges) ? main.released.edges : []),
    ...(Array.isArray(main?.groupings?.edges) ? main.groupings.edges : []),
  ];

  for (const grpEdge of groups) {
    const grp = grpEdge?.node;
    const grpRole = normalizeCreditRole(grp?.grouping?.text, defaultRole);
    const creditEdges = grp?.credits?.edges || [];
    for (const cEdge of creditEdges) {
      const node = cEdge?.node;
      const t = node?.title;
      const imdbId = t?.id;
      const rawTitle = String(t?.titleText?.text || t?.originalTitleText?.text || '').trim();
      if (!imdbId || !/^tt\d+$/.test(imdbId) || !rawTitle) continue;
      const typeId = String(t?.titleType?.id || '').toLowerCase();
      if (typeId.includes('videogame') || typeId.includes('podcast')) continue;
      const year = t?.releaseYear?.year ? Number(t.releaseYear.year) : null;
      const chars = (node?.creditedRoles?.edges || [])
        .flatMap((re: any) => (re?.node?.characters?.edges || []).map((ce: any) => ce?.node?.name))
        .filter(Boolean);
      const existing = byImdbId.get(imdbId);
      if (!existing) {
        byImdbId.set(imdbId, {
          imdbId,
          title: rawTitle,
          year: Number.isFinite(year) ? year : null,
          role: grpRole,
          character: chars.join(' / '),
          contentType: /series/i.test(typeId) ? 'series' : 'movie',
        });
      } else if (!existing.character && chars.length) {
        existing.character = chars.join(' / ');
      }
    }
  }

  // Fallback: extract any additional IMDb title links in markdown with nearby year when present
  const creditMatches = markdown.matchAll(/\[([^\]]+)\]\(https?:\/\/www\.imdb\.com\/title\/(tt\d+)[^)]*\)([^\n]{0,80})/g);
  for (const match of creditMatches) {
    const imdbId = match[2];
    if (byImdbId.has(imdbId)) continue;
    let title = match[1].replace(/\s*\(\d{4}\)$/, '').replace(/^[A-Za-z\s]+ in /, '').trim();
    if (!title || /Release calendar|Top 250|IMDbPro|See all|Known for|Photo|Trailer/i.test(title)) continue;
    const yearHit = (match[1] + ' ' + (match[3] || '')).match(/\b(19\d{2}|20\d{2})\b/);
    byImdbId.set(imdbId, {
      imdbId,
      title,
      year: yearHit ? Number(yearHit[1]) : null,
      role: defaultRole,
      character: '',
      contentType: 'movie',
    });
  }

  return [...byImdbId.values()];
}

function extractMainPageTitleData(
  seed: ExtractedActorCredit,
  rawHtml: string,
  markdown: string,
): { payload: EnrichedTitlePayload; companiesCount: number; awardsCount: number } {
  const nd = parseNextData(rawHtml);
  const ld = parseJsonLd(rawHtml);
  const $ = rawHtml ? cheerio.load(rawHtml) : null;
  const above = nd?.props?.pageProps?.aboveTheFoldData || {};
  const main = nd?.props?.pageProps?.mainColumnData || {};

  const title = String(
    above?.titleText?.text ||
    above?.originalTitleText?.text ||
    ld?.name ||
    seed.title,
  ).trim();

  const relObj = above?.releaseDate || main?.releaseDate;
  const releaseDate = formatImdbDateObj(relObj) || parseReadableDate(ld?.datePublished) || null;
  const year = Number(above?.releaseYear?.year || relObj?.year || (releaseDate ? releaseDate.slice(0, 4) : seed.year || 0)) || null;

  const runtimeSecs = Number(above?.runtime?.seconds || main?.runtime?.seconds || 0);
  const runtimeMinutes = runtimeSecs > 0 ? Math.round(runtimeSecs / 60) : null;

  const synopsis = String(
    above?.plot?.plotText?.plainText ||
    ld?.description ||
    ($ ? $('[data-testid="plot-xl"], [data-testid="plot-l"]').first().text() : '') ||
    '',
  ).trim() || null;

  const posterUrl = toHighResImdbImage(
    above?.primaryImage?.url || main?.primaryImage?.url || ld?.image || null,
    800,
  );

  let backdropUrl: string | null = null;
  const mainImages = main?.titleMainImages?.edges || above?.images?.edges || [];
  for (const edge of mainImages) {
    const img = edge?.node;
    if (img?.url && img?.width && img?.height && img.width > img.height * 1.15) {
      backdropUrl = toHighResImdbImage(img.url, 1280);
      break;
    }
  }
  if (!backdropUrl) {
    const vidThumb = above?.primaryVideos?.edges?.[0]?.node?.thumbnail?.url;
    if (vidThumb) backdropUrl = toHighResImdbImage(vidThumb, 1280);
  }

  const genreSet = new Set<string>();
  for (const g of above?.genres?.genres || above?.titleGenres?.genres || []) {
    const text = g?.text || g?.genre?.text;
    if (text) genreSet.add(String(text).trim());
  }
  if (Array.isArray(ld?.genre)) {
    for (const g of ld.genre) genreSet.add(String(g).trim());
  }

  const typeId = String(above?.titleType?.id || seed.contentType || 'movie').toLowerCase();
  const contentType: 'movie' | 'series' = /series/i.test(typeId) ? 'series' : 'movie';

  const productionSet = new Set<string>();
  for (const edge of main?.production?.edges || above?.production?.edges || []) {
    const coName = edge?.node?.company?.companyText?.text;
    if (coName) productionSet.add(String(coName).trim());
  }

  // Extract cast & crew ensemble from castV2 / crewV2 / principalCredits
  const credits: FilmCreditPerson[] = [];
  const seenCreditKeys = new Set<string>();

  const pushCredit = (p: FilmCreditPerson) => {
    const cleanName = String(p.name || '').trim();
    if (!cleanName || cleanName.length < 2) return;
    const key = `${cleanName.toLowerCase()}::${p.role}`;
    if (seenCreditKeys.has(key)) return;
    seenCreditKeys.add(key);
    credits.push({ ...p, name: cleanName });
  };

  let castOrder = 1;
  for (const group of main?.castV2 || above?.castV2 || []) {
    for (const c of (group?.credits || []).slice(0, 30)) {
      const personName = c?.name?.nameText?.text;
      const chars = (c?.creditedRoles?.edges || [])
        .flatMap((re: any) => (re?.node?.characters?.edges || []).map((ce: any) => ce?.node?.name))
        .filter(Boolean);
      const photo = toHighResImdbImage(c?.name?.primaryImage?.url, 500);
      pushCredit({
        name: personName,
        role: 'actor',
        character: chars.join(' / ') || null,
        photoUrl: photo,
        billingOrder: castOrder++,
      });
    }
  }

  for (const group of main?.crewV2 || above?.crewV2 || []) {
    const role = normalizeCreditRole(group?.grouping?.text, 'crew');
    for (const c of (group?.credits || []).slice(0, 10)) {
      pushCredit({
        name: c?.name?.nameText?.text,
        role,
        character: null,
        photoUrl: toHighResImdbImage(c?.name?.primaryImage?.url, 500),
        billingOrder: role === 'director' ? 0 : 99,
      });
    }
  }

  // Fallback to principalCredits / JSON-LD if castV2 was absent
  if (credits.length === 0) {
    for (const pc of main?.principalCredits || []) {
      const role = normalizeCreditRole(pc?.category?.text, 'actor');
      for (const c of pc?.credits || []) {
        pushCredit({
          name: c?.name?.nameText?.text,
          role,
          character: (c?.characters || []).map((ch: any) => ch?.name).filter(Boolean).join(' / ') || null,
          photoUrl: toHighResImdbImage(c?.name?.primaryImage?.url, 500),
          billingOrder: role === 'director' ? 0 : castOrder++,
        });
      }
    }
    if (Array.isArray(ld?.director)) {
      for (const d of ld.director) if (d?.name) pushCredit({ name: d.name, role: 'director', billingOrder: 0 });
    }
    if (Array.isArray(ld?.actor)) {
      for (const a of ld.actor) if (a?.name) pushCredit({ name: a.name, role: 'actor', billingOrder: castOrder++ });
    }
  }

  // Ensure the searched actor themselves is included with their credit/character
  const awardsCount = Number(main?.wins?.total || 0) + Number(main?.nominationsExcludeWins?.total || 0);
  const companiesCount = Number(main?.companies?.total || 0);

  return {
    payload: {
      imdbId: seed.imdbId,
      title,
      year,
      releaseDate,
      runtimeMinutes,
      synopsis,
      posterUrl,
      backdropUrl,
      genres: [...genreSet],
      contentType,
      tmdbId: null,
      tmdbRating: null,
      productionCompanies: [...productionSet],
      distributionCompanies: [],
      awards: [],
      credits,
    },
    companiesCount,
    awardsCount,
  };
}

function parseCompanyCredits(rawHtml: string): { production: string[]; distribution: string[] } {
  const production: string[] = [];
  const distribution: string[] = [];
  const nd = parseNextData(rawHtml);
  const categories = nd?.props?.pageProps?.contentData?.categories || [];
  for (const cat of categories) {
    const id = String(cat?.id || '').toLowerCase();
    const names = (cat?.section?.items || [])
      .map((item: any) => String(item?.rowTitle || '').trim())
      .filter(Boolean);
    if (id === 'production') production.push(...names);
    else if (id === 'distribution') distribution.push(...names);
  }
  return {
    production: [...new Set(production)],
    distribution: [...new Set(distribution)],
  };
}

function parseTitleAwards(rawHtml: string): FilmAwardItem[] {
  const awards: FilmAwardItem[] = [];
  const nd = parseNextData(rawHtml);
  const categories = nd?.props?.pageProps?.contentData?.categories || [];
  for (const orgCat of categories) {
    const org = String(orgCat?.name || 'Award').trim();
    for (const item of orgCat?.section?.items || []) {
      const rowTitle = String(item?.rowTitle || '').trim();
      const yearMatch = rowTitle.match(/\b(19\d{2}|20\d{2})\b/);
      const year = yearMatch ? Number(yearMatch[1]) : null;
      const won = /\bwinner\b/i.test(rowTitle);
      const catText =
        item?.listContent?.map((lc: any) => lc?.text).filter(Boolean).join(' · ') ||
        item?.rowSubTitle ||
        null;
      const recipients = (item?.subListContent || [])
        .map((sc: any) => String(sc?.text || '').trim())
        .filter(Boolean);
      awards.push({
        organization: org,
        year,
        category: catText ? String(catText).trim() : null,
        recipients,
        won,
      });
    }
  }
  return awards.slice(0, 30);
}

async function enrichSingleFilm(
  seed: ExtractedActorCredit,
  targetActorName: string,
): Promise<EnrichedTitlePayload> {
  const imdbUrl = `https://www.imdb.com/title/${seed.imdbId}/`;
  const [imdbPage, tmdbFind, omdbData] = await Promise.all([
    safeScrape(imdbUrl),
    tmdbFetch(`/find/${encodeURIComponent(seed.imdbId)}?external_source=imdb_id`),
    fetchOmdbByImdbId(seed.imdbId),
  ]);

  const { payload, companiesCount, awardsCount } = extractMainPageTitleData(
    seed,
    imdbPage?.rawHtml || '',
    imdbPage?.markdown || '',
  );

  // Merge TMDB full movie/tv detail if matched
  const tmdbMovieHit = tmdbFind?.movie_results?.[0] || tmdbFind?.tv_results?.[0];
  const tmdbMediaType = tmdbFind?.tv_results?.[0] ? 'tv' : 'movie';
  if (tmdbMovieHit?.id) {
    const tmdbDetail = await tmdbFetch(`/${tmdbMediaType}/${tmdbMovieHit.id}?append_to_response=credits,images`);
    if (tmdbDetail?.id) {
      payload.tmdbId = String(tmdbDetail.id);
      if (tmdbDetail.vote_average) payload.tmdbRating = Number(tmdbDetail.vote_average);
      if (!payload.synopsis && tmdbDetail.overview) payload.synopsis = String(tmdbDetail.overview).trim();
      if (!payload.posterUrl && tmdbDetail.poster_path) {
        payload.posterUrl = `https://image.tmdb.org/t/p/w780${tmdbDetail.poster_path}`;
      }
      if (!payload.backdropUrl && tmdbDetail.backdrop_path) {
        payload.backdropUrl = `https://image.tmdb.org/t/p/w1280${tmdbDetail.backdrop_path}`;
      }
      if (!payload.runtimeMinutes && tmdbDetail.runtime) {
        payload.runtimeMinutes = Number(tmdbDetail.runtime) || null;
      }
      if (!payload.releaseDate && (tmdbDetail.release_date || tmdbDetail.first_air_date)) {
        payload.releaseDate = tmdbDetail.release_date || tmdbDetail.first_air_date;
      }
      if (!payload.year && payload.releaseDate) {
        payload.year = Number(payload.releaseDate.slice(0, 4)) || null;
      }
      for (const g of tmdbDetail.genres || []) {
        if (g?.name && !payload.genres.includes(g.name)) payload.genres.push(g.name);
      }
      for (const co of tmdbDetail.production_companies || []) {
        if (co?.name && !payload.productionCompanies.includes(co.name)) {
          payload.productionCompanies.push(co.name);
        }
      }

      const existingKeys = new Set(payload.credits.map((c) => `${c.name.toLowerCase()}::${c.role}`));
      for (const [idx, c] of (tmdbDetail.credits?.cast || []).slice(0, 25).entries()) {
        if (!c?.name) continue;
        const key = `${String(c.name).toLowerCase()}::actor`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          payload.credits.push({
            name: String(c.name).trim(),
            role: 'actor',
            character: c.character ? String(c.character).trim() : null,
            photoUrl: c.profile_path ? `https://image.tmdb.org/t/p/w500${c.profile_path}` : null,
            billingOrder: idx + 1,
          });
        }
      }
      for (const c of (tmdbDetail.credits?.crew || []).slice(0, 15)) {
        if (!c?.name) continue;
        const role = normalizeCreditRole(c.job || c.department, 'crew');
        if (!['director', 'writer', 'producer', 'cinematographer', 'editor'].includes(role)) continue;
        const key = `${String(c.name).toLowerCase()}::${role}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          payload.credits.push({
            name: String(c.name).trim(),
            role,
            photoUrl: c.profile_path ? `https://image.tmdb.org/t/p/w500${c.profile_path}` : null,
            billingOrder: role === 'director' ? 0 : 99,
          });
        }
      }
    }
  }

  // Fetch IMDb /companycredits/ & /awards/ conditionally in parallel when needed
  const subFetches: Promise<void>[] = [];
  if (companiesCount > 0) {
    subFetches.push(
      safeScrape(`${imdbUrl}companycredits/`).then((compPage) => {
        if (!compPage?.rawHtml) return;
        const parsed = parseCompanyCredits(compPage.rawHtml);
        for (const p of parsed.production) {
          if (!payload.productionCompanies.includes(p)) payload.productionCompanies.push(p);
        }
        for (const d of parsed.distribution) {
          if (!payload.distributionCompanies.includes(d)) payload.distributionCompanies.push(d);
        }
      }),
    );
  }
  if (awardsCount > 0) {
    subFetches.push(
      safeScrape(`${imdbUrl}awards/`).then((awPage) => {
        if (!awPage?.rawHtml) return;
        payload.awards = parseTitleAwards(awPage.rawHtml);
      }),
    );
  }
  if (subFetches.length) await Promise.all(subFetches);

  // Fill any remaining gaps from OMDb
  if (omdbData) {
    if (!payload.synopsis && omdbData.Plot && omdbData.Plot !== 'N/A') payload.synopsis = omdbData.Plot;
    if (!payload.posterUrl && omdbData.Poster && omdbData.Poster !== 'N/A') payload.posterUrl = omdbData.Poster;
    if (!payload.runtimeMinutes && omdbData.Runtime && /\d+/.test(omdbData.Runtime)) {
      payload.runtimeMinutes = parseInt(omdbData.Runtime, 10) || null;
    }
    if (!payload.releaseDate && omdbData.Released && omdbData.Released !== 'N/A') {
      payload.releaseDate = parseReadableDate(omdbData.Released);
    }
    if (!payload.year && omdbData.Year && /\d{4}/.test(omdbData.Year)) {
      payload.year = parseInt(omdbData.Year.match(/\d{4}/)![0], 10);
    }
    if (!payload.genres.length && omdbData.Genre && omdbData.Genre !== 'N/A') {
      payload.genres = String(omdbData.Genre).split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  // Always guarantee the scraped target actor is present in ensemble with their credit/character
  const targetKey = `${targetActorName.toLowerCase()}::${seed.role}`;
  if (!payload.credits.some((c) => `${c.name.toLowerCase()}::${c.role}` === targetKey)) {
    payload.credits.unshift({
      name: targetActorName,
      role: seed.role,
      character: seed.character || null,
      billingOrder: seed.role === 'director' ? 0 : 1,
    });
  }

  return payload;
}

async function resolveOrCreateCompany(supabase: ReturnType<typeof getSupabase>, name: string, role: 'production' | 'distribution'): Promise<string | null> {
  const cleanName = String(name || '').trim();
  if (!cleanName) return null;

  const { data: existing } = await supabase
    .from('companies')
    .select('id')
    .ilike('name', cleanName)
    .limit(1)
    .maybeSingle();
  if (existing?.id) return existing.id;

  const baseSlug = slugify(cleanName);
  let slug = baseSlug;
  const { data: slugConflict } = await supabase
    .from('companies')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
  if (slugConflict) {
    slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const { data: created, error } = await supabase
    .from('companies')
    .insert({
      name: cleanName,
      slug,
      company_type: role === 'distribution' ? 'distributor' : 'production',
      verified: false,
    })
    .select('id')
    .single();
  if (error) return null;
  return created?.id || null;
}

async function resolvePersonId(
  supabase: ReturnType<typeof getSupabase>,
  personCache: Map<string, string>,
  name: string,
  photoUrl?: string | null,
): Promise<string | null> {
  const clean = String(name || '').trim();
  if (!clean) return null;
  const cacheKey = clean.toLowerCase();
  if (personCache.has(cacheKey)) return personCache.get(cacheKey)!;

  const aliasKey = clean.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (aliasKey) {
    const { data: aliasRow } = await supabase
      .from('person_aliases')
      .select('person_id')
      .eq('alias_key', aliasKey)
      .limit(1)
      .maybeSingle();
    if (aliasRow?.person_id) {
      personCache.set(cacheKey, aliasRow.person_id);
      return aliasRow.person_id;
    }
  }

  const { data: rpcId, error } = await supabase.rpc('upsert_person_by_name', {
    p_name: clean,
    p_extra: {
      nationality: 'Nigerian',
      source: 'imdb_scrape',
      ...(photoUrl ? { photo_url: photoUrl } : {}),
    },
  });
  if (!error && rpcId) {
    const pid = rpcId as unknown as string;
    personCache.set(cacheKey, pid);
    if (photoUrl) {
      await supabase
        .from('people')
        .update({ photo_url: photoUrl })
        .eq('id', pid)
        .is('photo_url', null);
    }
    return pid;
  }

  const { data: existing } = await supabase
    .from('people')
    .select('id, photo_url')
    .ilike('name', clean)
    .limit(1)
    .maybeSingle();
  if (existing?.id) {
    personCache.set(cacheKey, existing.id);
    if (photoUrl && !existing.photo_url) {
      await supabase.from('people').update({ photo_url: photoUrl }).eq('id', existing.id);
    }
    return existing.id;
  }

  return null;
}

async function persistEnrichedFilm(
  supabase: ReturnType<typeof getSupabase>,
  enriched: EnrichedTitlePayload,
  targetPersonId: string | null,
  targetActorName: string,
  personCache: Map<string, string>,
) {
  const cleanTitle = enriched.title.trim();
  const filmSlug = slugify(`${cleanTitle}-${enriched.year || 'nollywood'}`);

  // Prefer explicit IMDb ID match first, then slug/title (protecting unrelated YouTube uploads)
  let { data: existingFilm } = await supabase
    .from('films')
    .select('id, title, year, synopsis, poster_url, backdrop_url, runtime_minutes, release_date, imdb_id, tmdb_id, awards, distributor, source, youtube_watch_url, source_video_id')
    .eq('imdb_id', enriched.imdbId)
    .limit(1)
    .maybeSingle();

  if (!existingFilm) {
    const { data: byTitle } = await supabase
      .from('films')
      .select('id, title, year, synopsis, poster_url, backdrop_url, runtime_minutes, release_date, imdb_id, tmdb_id, awards, distributor, source, youtube_watch_url, source_video_id')
      .or(`slug.eq.${filmSlug},title.ilike.${cleanTitle.replace(/[%_,()]/g, ' ')}`)
      .limit(1)
      .maybeSingle();
    if (byTitle) {
      const isYoutube = byTitle.source === 'youtube' || Boolean(byTitle.youtube_watch_url || byTitle.source_video_id);
      if (!isYoutube || byTitle.imdb_id === enriched.imdbId || (enriched.tmdbId && byTitle.tmdb_id === enriched.tmdbId)) {
        existingFilm = byTitle;
      }
    }
  }

  const distributorJoined = enriched.distributionCompanies.length
    ? enriched.distributionCompanies.join(', ')
    : null;

  let filmId: string | null = existingFilm?.id || null;
  let wasCreated = false;
  let wasUpdated = false;

  if (existingFilm) {
    const updates: Record<string, any> = {};
    const isShellSynopsis = !existingFilm.synopsis || /is a notable production featuring/i.test(existingFilm.synopsis);
    if (isShellSynopsis && enriched.synopsis) updates.synopsis = enriched.synopsis;
    if (!existingFilm.poster_url && enriched.posterUrl) updates.poster_url = enriched.posterUrl;
    if (!existingFilm.backdrop_url && enriched.backdropUrl) updates.backdrop_url = enriched.backdropUrl;
    if (!existingFilm.runtime_minutes && enriched.runtimeMinutes) updates.runtime_minutes = enriched.runtimeMinutes;
    if (!existingFilm.release_date && enriched.releaseDate) updates.release_date = enriched.releaseDate;
    if (enriched.year && (!existingFilm.year || existingFilm.source === 'imdb_scrape')) updates.year = enriched.year;
    if (!existingFilm.imdb_id && enriched.imdbId) updates.imdb_id = enriched.imdbId;
    if (!existingFilm.tmdb_id && enriched.tmdbId) updates.tmdb_id = Number(enriched.tmdbId) || existingFilm.tmdb_id;
    if ((!Array.isArray(existingFilm.awards) || !existingFilm.awards.length) && enriched.awards.length) {
      updates.awards = enriched.awards;
    }
    if (!existingFilm.distributor && distributorJoined) updates.distributor = distributorJoined;

    if (Object.keys(updates).length) {
      await supabase.from('films').update(updates).eq('id', existingFilm.id);
      wasUpdated = true;
    }
  } else {
    const insertPayload: Record<string, any> = {
      title: cleanTitle,
      slug: filmSlug,
      year: enriched.year || new Date().getFullYear(),
      release_date: enriched.releaseDate,
      runtime_minutes: enriched.runtimeMinutes,
      synopsis: enriched.synopsis || `${cleanTitle} is a Nigerian production featuring ${targetActorName}.`,
      poster_url: enriched.posterUrl,
      backdrop_url: enriched.backdropUrl,
      imdb_id: enriched.imdbId,
      tmdb_id: enriched.tmdbId ? Number(enriched.tmdbId) || null : null,
      tmdb_rating: enriched.tmdbRating,
      distributor: distributorJoined,
      content_type: enriched.contentType,
      awards: enriched.awards,
      genres: enriched.genres.length ? enriched.genres : ['Drama'],
      source: 'imdb_scrape',
      status: 'released',
      is_published: true,
      is_nollywood: true,
    };

    const { data: created, error: fErr } = await supabase
      .from('films')
      .insert(insertPayload)
      .select('id')
      .single();

    if (fErr) {
      const uniqueSlug = `${filmSlug}-${enriched.imdbId}`;
      const { data: retryCreated } = await supabase
        .from('films')
        .insert({ ...insertPayload, slug: uniqueSlug })
        .select('id')
        .single();
      filmId = retryCreated?.id || null;
    } else {
      filmId = created?.id || null;
    }
    if (filmId) wasCreated = true;
  }

  if (!filmId) return { wasCreated: false, wasUpdated: false, creditsAdded: 0, companiesLinked: 0, awardsCount: 0 };

  // 1. Sync Genres
  if (enriched.genres.length) {
    await attachGenresBatch([{ filmId, genres: enriched.genres }]).catch(() => 0);
  }

  // 2. Sync Production & Distribution Companies
  let companiesLinked = 0;
  const { data: existingLinks } = await supabase
    .from('film_companies')
    .select('company_id, role')
    .eq('film_id', filmId);
  const existingLinkSet = new Set((existingLinks || []).map((l: any) => `${l.company_id}::${l.role || 'production'}`));

  const companyPairs: Array<{ name: string; role: 'production' | 'distribution' }> = [
    ...enriched.productionCompanies.map((name) => ({ name, role: 'production' as const })),
    ...enriched.distributionCompanies.map((name) => ({ name, role: 'distribution' as const })),
  ];

  const toInsertCompanies: Array<{ film_id: string; company_id: string; role: string }> = [];
  for (const item of companyPairs) {
    const cid = await resolveOrCreateCompany(supabase, item.name, item.role);
    if (!cid) continue;
    const key = `${cid}::${item.role}`;
    if (!existingLinkSet.has(key)) {
      existingLinkSet.add(key);
      toInsertCompanies.push({ film_id: filmId, company_id: cid, role: item.role });
    }
  }
  if (toInsertCompanies.length) {
    const { error: compErr } = await supabase.from('film_companies').insert(toInsertCompanies);
    if (!compErr) companiesLinked = toInsertCompanies.length;
  }

  // 3. Sync Full Ensemble Credits (Zero-Duplicate Guarantee: enrich existing rows in-place)
  const { data: existingCredits } = await supabase
    .from('credits')
    .select('id, person_id, role, character_name, billing_order')
    .eq('film_id', filmId);

  const existingByPersonRole = new Map<string, any>();
  for (const ec of existingCredits || []) {
    existingByPersonRole.set(`${ec.person_id}::${ec.role}`, ec);
  }

  let creditsAdded = 0;
  const toInsertCredits: Array<Record<string, any>> = [];
  for (const personCredit of enriched.credits) {
    const pid =
      personCredit.name.toLowerCase() === targetActorName.toLowerCase() && targetPersonId
        ? targetPersonId
        : await resolvePersonId(supabase, personCache, personCredit.name, personCredit.photoUrl);
    if (!pid) continue;

    const key = `${pid}::${personCredit.role}`;
    const existingRow = existingByPersonRole.get(key);
    if (existingRow) {
      const creditUpdates: Record<string, any> = {};
      if (!existingRow.character_name && personCredit.character) {
        creditUpdates.character_name = personCredit.character;
      }
      if ((existingRow.billing_order == null || existingRow.billing_order === 99) && personCredit.billingOrder != null) {
        creditUpdates.billing_order = personCredit.billingOrder;
      }
      if (Object.keys(creditUpdates).length) {
        await supabase.from('credits').update(creditUpdates).eq('id', existingRow.id);
      }
      continue;
    }

    existingByPersonRole.set(key, { person_id: pid, role: personCredit.role });
    toInsertCredits.push({
      film_id: filmId,
      person_id: pid,
      role: personCredit.role,
      character_name: personCredit.character || null,
      billing_order: personCredit.billingOrder,
      source: 'imdb_scrape',
    });
  }

  if (toInsertCredits.length) {
    const { error: credErr } = await supabase.from('credits').insert(toInsertCredits);
    if (!credErr) creditsAdded = toInsertCredits.length;
  }

  return {
    wasCreated,
    wasUpdated,
    creditsAdded,
    companiesLinked,
    awardsCount: enriched.awards.length,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const startedAt = Date.now();

  try {
    const supabase = getSupabase();
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const actorInput = String(body.actorName || '').trim();
    const offset = Math.max(0, Number(body.offset) || 0);
    const batchSize = Math.min(6, Math.max(1, Number(body.batchSize) || 5));

    if (!actorInput && !body.extractedFilms) {
      return res.status(400).json({ error: 'actorName or IMDb URL is required' });
    }

    let name = String(body.resolvedActorName || actorInput).trim();
    let personId: string | null = body.personId || null;
    let extractedFilms: ExtractedActorCredit[] = Array.isArray(body.extractedFilms) ? body.extractedFilms : [];

    // First batch (offset 0): resolve & upsert person + extract full IMDb filmography list
    if (offset === 0 || !extractedFilms.length) {
      console.log(`🎬 Scrape IMDb Actor started for: "${actorInput}"`);

      let nmId = (actorInput.match(/(nm\d+)/) || [])[1] || '';
      if (!nmId) {
        // Fast IMDb Suggest JSON lookup first, then /find fallback
        try {
          const suggestRes = await fetch(
            `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(actorInput)}.json`,
            { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6_000) },
          );
          if (suggestRes.ok) {
            const suggestJson: any = await suggestRes.json();
            const hit = (suggestJson?.d || []).find((item: any) => String(item?.id || '').startsWith('nm'));
            if (hit?.id) nmId = hit.id;
          }
        } catch {}
      }

      if (!nmId) {
        const searchUrl = `https://www.imdb.com/find/?q=${encodeURIComponent(actorInput)}&s=nm`;
        const searchScrape = await scrapeWithFirecrawl(searchUrl);
        const match =
          searchScrape.rawHtml.match(/\/name\/(nm\d+)\//) ||
          searchScrape.markdown.match(/\/name\/(nm\d+)\//);
        if (match) nmId = match[1];
      }

      if (!nmId) {
        return res.status(404).json({ error: `Could not find IMDb profile for "${actorInput}"` });
      }

      const targetUrl = `https://www.imdb.com/name/${nmId}/`;
      const [{ rawHtml = '', markdown = '' }, tmdbFind] = await Promise.all([
        scrapeWithFirecrawl(targetUrl),
        tmdbFetch(`/find/${encodeURIComponent(nmId)}?external_source=imdb_id`),
      ]);

      const $ = cheerio.load(rawHtml);
      const nd = parseNextData(rawHtml);
      const aboveA = nd?.props?.pageProps?.aboveTheFoldData || {};
      const mainA = nd?.props?.pageProps?.mainColumnData || {};

      const tmdbMatch = tmdbFind?.person_results?.[0];
      const tmdbPerson = tmdbMatch?.id ? await tmdbFetch(`/person/${tmdbMatch.id}`) : null;

      name = String(
        aboveA?.nameText?.text ||
        mainA?.nameText?.text ||
        $('h1[data-testid="hero__pageTitle"]').text() ||
        $('h1').first().text() ||
        tmdbPerson?.name ||
        actorInput,
      ).replace(/\s+/g, ' ').trim();

      const photoUrl = toHighResImdbImage(
        mainA?.primaryImage?.url ||
        aboveA?.primaryImage?.url ||
        $('[data-testid="hero-media__poster"] img.ipc-image').attr('src') ||
        (tmdbPerson?.profile_path ? `https://image.tmdb.org/t/p/w780${tmdbPerson.profile_path}` : null),
        900,
      );

      const bio = String(
        mainA?.bio?.text?.plainText ||
        $('[data-testid="bio-content"] .ipc-html-content-inner-div').text() ||
        tmdbPerson?.biography ||
        '',
      ).trim() || `${name} is a Nigerian film actor and filmmaker listed on IMDb.`;

      const dobMatch = rawHtml.match(/"birthDate":\s*"(\d{4}-\d{2}-\d{2})"/);
      const dateOfBirth =
        formatImdbDateObj(mainA?.birthDate?.dateComponents) ||
        (dobMatch ? dobMatch[1] : null) ||
        tmdbPerson?.birthday ||
        null;

      const birthplace = mainA?.birthLocation?.text || tmdbPerson?.place_of_birth || null;

      const professions = (mainA?.professions || aboveA?.professions || []).map((p: any) => String(p?.profession?.text || ''));
      const primaryRoleRaw = professions.find(Boolean) || (markdown.includes('Director') ? 'director' : 'actor');
      const knownForDept = /direct/i.test(primaryRoleRaw)
        ? 'Directing'
        : /writ/i.test(primaryRoleRaw)
        ? 'Writing'
        : /produc/i.test(primaryRoleRaw)
        ? 'Producing'
        : 'Acting';
      const defaultCreditRole = normalizeCreditRole(primaryRoleRaw, 'actor');

      const slug = slugify(name);
      const { data: existingPerson } = await supabase
        .from('people')
        .select('id, name, slug, photo_url, bio, birthplace, tmdb_id, film_count')
        .or(`slug.eq.${slug},name.ilike.${name.replace(/[%_,()]/g, ' ')}`)
        .limit(1)
        .maybeSingle();

      personId = existingPerson?.id || null;
      if (existingPerson) {
        const updates: Record<string, any> = { is_verified: true };
        if (!existingPerson.photo_url && photoUrl) updates.photo_url = photoUrl;
        if ((!existingPerson.bio || existingPerson.bio.length < 40) && bio) updates.bio = bio;
        if (dateOfBirth) updates.date_of_birth = dateOfBirth;
        if (!existingPerson.birthplace && birthplace) updates.birthplace = birthplace;
        if (!existingPerson.tmdb_id && tmdbPerson?.id) updates.tmdb_id = String(tmdbPerson.id);
        await supabase.from('people').update(updates).eq('id', existingPerson.id);
      } else {
        const { data: newPerson, error: pErr } = await supabase
          .from('people')
          .insert({
            name,
            slug,
            nationality: 'Nigerian',
            bio,
            photo_url: photoUrl,
            date_of_birth: dateOfBirth,
            birthplace,
            tmdb_id: tmdbPerson?.id ? String(tmdbPerson.id) : null,
            known_for_department: knownForDept,
            source: 'imdb_scrape',
            is_verified: true,
            popularity_score: 80,
          })
          .select('id')
          .single();

        if (pErr) {
          const { data: retry } = await supabase.from('people').select('id').ilike('name', name).limit(1).maybeSingle();
          personId = retry?.id || null;
        } else {
          personId = newPerson?.id || null;
        }
      }

      extractedFilms = parseActorFilmography(rawHtml, markdown, defaultCreditRole);
    }

    const totalFilms = extractedFilms.length;
    const personCache = new Map<string, string>();
    if (personId && name) personCache.set(name.toLowerCase(), personId);

    let moviesAdded = 0;
    let moviesUpdated = 0;
    let creditsAdded = 0;
    let companiesLinked = 0;
    let awardsAdded = 0;
    const processedTitles: string[] = [];

    const endIdx = Math.min(totalFilms, offset + batchSize);
    let cursor = offset;

    // Process in concurrent pairs while guarding 42s function budget so no Vercel 504 occurs
    while (cursor < endIdx) {
      if (Date.now() - startedAt > 42_000 && cursor > offset) break;
      const miniSlice = extractedFilms.slice(cursor, Math.min(endIdx, cursor + 2));
      const enrichedBatch = await Promise.all(
        miniSlice.map((seed) => enrichSingleFilm(seed, name)),
      );
      for (const enriched of enrichedBatch) {
        const stats = await persistEnrichedFilm(supabase, enriched, personId, name, personCache);
        if (stats.wasCreated) moviesAdded += 1;
        if (stats.wasUpdated) moviesUpdated += 1;
        creditsAdded += stats.creditsAdded;
        companiesLinked += stats.companiesLinked;
        awardsAdded += stats.awardsCount;
        processedTitles.push(`${enriched.title}${enriched.year ? ` (${enriched.year})` : ''}`);
      }
      cursor += miniSlice.length;
    }

    const nextOffset = cursor < totalFilms ? cursor : null;
    const done = nextOffset === null;

    if (done && personId) {
      const { count } = await supabase
        .from('credits')
        .select('id', { count: 'exact', head: true })
        .eq('person_id', personId);
      if (typeof count === 'number') {
        await supabase.from('people').update({ film_count: count }).eq('id', personId);
      }
    }

    return res.status(200).json({
      success: true,
      actor: name,
      personId,
      totalFilms,
      processedOffset: offset,
      processedCount: cursor - offset,
      nextOffset,
      done,
      moviesAdded,
      moviesUpdated,
      creditsAdded,
      companiesLinked,
      awardsAdded,
      movies: processedTitles,
      extractedFilms: done ? undefined : extractedFilms,
    });
  } catch (error: any) {
    console.error('❌ Error scraping IMDb actor:', error);
    return res.status(500).json({ error: error?.message || 'Internal server error' });
  }
}
