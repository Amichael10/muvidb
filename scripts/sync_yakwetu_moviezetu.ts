import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import * as cheerio from 'cheerio';

dotenv.config({ path: '.env.local' });
dotenv.config();

const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36' };

function slugify(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

async function ensureCompany(name: string, opts: { slug?: string; company_type?: string; website?: string; headquarters?: string; logo_url?: string } = {}): Promise<string | null> {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length < 2) return null;
  const targetSlug = opts.slug || slugify(cleanName);

  const { data: existing } = await supabase
    .from('companies')
    .select('id')
    .or(`slug.eq.${targetSlug},name.ilike.${cleanName.replace(/,/g, ' ')}`)
    .limit(1)
    .maybeSingle();

  if (existing?.id) return existing.id;

  const { data: created, error } = await supabase
    .from('companies')
    .insert({
      name: cleanName,
      slug: targetSlug,
      company_type: opts.company_type || 'production',
      website: opts.website || null,
      headquarters: opts.headquarters || 'Nairobi, Kenya',
      logo_url: opts.logo_url || null,
    })
    .select('id')
    .single();

  if (error) {
    console.warn(`  [Company] Could not insert "${cleanName}": ${error.message}`);
    return null;
  }
  return created.id;
}

async function linkFilmCompany(filmId: string, companyId: string | null, role: 'production' | 'distributor') {
  if (!filmId || !companyId) return;
  const { data: existing } = await supabase
    .from('film_companies')
    .select('id')
    .eq('film_id', filmId)
    .eq('company_id', companyId)
    .eq('role', role)
    .maybeSingle();
  if (!existing) {
    await supabase.from('film_companies').insert({ film_id: filmId, company_id: companyId, role });
  }
}

async function ensurePerson(name: string, department = 'Acting'): Promise<string | null> {
  const clean = name.trim();
  if (!clean || clean.length < 2) return null;
  const { data: existing } = await supabase
    .from('people')
    .select('id')
    .ilike('name', clean)
    .limit(1)
    .maybeSingle();
  if (existing?.id) return existing.id;

  const slug = `${slugify(clean)}-${Math.random().toString(36).slice(2, 6)}`;
  const { data: created, error } = await supabase
    .from('people')
    .insert({
      name: clean,
      slug,
      known_for_department: department,
    })
    .select('id')
    .single();
  if (error) return null;
  return created.id;
}

async function upsertCredit(filmId: string, personId: string | null, role: string, characterName: string | null, billingOrder: number) {
  if (!filmId || !personId) return;
  const { data: existing } = await supabase
    .from('credits')
    .select('id, character_name')
    .eq('film_id', filmId)
    .eq('person_id', personId)
    .maybeSingle();

  if (existing) {
    if (characterName && !existing.character_name) {
      await supabase.from('credits').update({ character_name: characterName }).eq('id', existing.id);
    }
    return;
  }

  await supabase.from('credits').insert({
    film_id: filmId,
    person_id: personId,
    role,
    character_name: characterName,
    billing_order: billingOrder,
  });
}

async function findOrUpsertFilm(payload: {
  title: string;
  year?: number | null;
  synopsis?: string | null;
  runtime?: number | null;
  genres?: string[] | null;
  language?: string | null;
  country?: string | null;
  poster_url?: string | null;
  trailer_youtube_id?: string | null;
  trailer_url?: string | null;
  trailer_external_url?: string | null;
  certification?: string | null;
  release_date?: string | null;
  platformKey: 'yakwetu' | 'moviezetu';
  platformUrl: string;
}): Promise<string | null> {
  const cleanTitle = payload.title.trim();
  if (!cleanTitle) return null;

  let query = supabase.from('films').select('id, streaming_links, synopsis, poster_url, runtime_minutes, genres, trailer_youtube_id').ilike('title', cleanTitle);
  if (payload.year) query = query.eq('year', payload.year);
  const { data: existing } = await query.limit(1).maybeSingle();

  const mergedLinks = {
    ...(existing?.streaming_links && typeof existing.streaming_links === 'object' ? existing.streaming_links : {}),
    [payload.platformKey]: payload.platformUrl,
  };

  if (existing?.id) {
    const patch: Record<string, any> = { streaming_links: mergedLinks };
    if (!existing.synopsis && payload.synopsis) patch.synopsis = payload.synopsis;
    if (!existing.poster_url && payload.poster_url) patch.poster_url = payload.poster_url;
    if (!existing.runtime_minutes && payload.runtime) patch.runtime_minutes = payload.runtime;
    if ((!existing.genres || existing.genres.length === 0) && payload.genres?.length) patch.genres = payload.genres;
    if (!existing.trailer_youtube_id && payload.trailer_youtube_id) {
      patch.trailer_youtube_id = payload.trailer_youtube_id;
      patch.trailer_source = 'youtube';
    }
    await supabase.from('films').update(patch).eq('id', existing.id);
    return existing.id;
  }

  const baseSlug = slugify(cleanTitle) + (payload.year ? `-${payload.year}` : '');
  const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;

  const { data: created, error } = await supabase
    .from('films')
    .insert({
      title: cleanTitle,
      slug,
      year: payload.year || null,
      synopsis: payload.synopsis || null,
      runtime_minutes: payload.runtime || null,
      genres: payload.genres?.length ? payload.genres : null,
      language: payload.language || null,
      countries: payload.country ? payload.country.split(',').map((c) => c.trim()).filter(Boolean) : ['Kenya'],
      poster_url: payload.poster_url || null,
      trailer_youtube_id: payload.trailer_youtube_id || null,
      trailer_external_url: payload.trailer_external_url || null,
      trailer_source: payload.trailer_youtube_id ? 'youtube' : 'external',
      nfvcb_rating: ['G', 'PG', '12', '12A', '15', '18'].includes(String(payload.certification || '').toUpperCase())
        ? String(payload.certification).toUpperCase()
        : null,
      release_date: payload.release_date || null,
      distributor: payload.platformKey === 'yakwetu' ? 'YAKWETU™' : 'Moviezetu',
      streaming_links: mergedLinks,
      is_published: true,
      status: 'released',
    })
    .select('id')
    .single();

  if (error) {
    console.warn(`  [Film] Could not insert "${cleanTitle}": ${error.message}`);
    return null;
  }
  return created.id;
}

async function syncYakwetu(yakwetuCompanyId: string | null) {
  console.log('\n=== 1. SYNCING YAKWETU™ ===');
  const res = await fetch('https://www.yakwetu.africa/movies', { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  const html = await res.text();
  const i = html.indexOf('__NEXT_DATA__');
  if (i === -1) {
    console.warn('No __NEXT_DATA__ found on yakwetu.africa/movies');
    return;
  }
  const s = html.indexOf('{', i);
  const e = html.indexOf('</script>', s);
  const parsed = JSON.parse(html.slice(s, e));
  const movies: any[] = parsed?.props?.pageProps?.movies || [];
  console.log(`Found ${movies.length} titles on YAKWETU™.`);

  let synced = 0;
  for (const m of movies) {
    const title = String(m.title || '').trim();
    if (!title) continue;
    let genres: string[] = [];
    try {
      genres = typeof m.genres === 'string' ? JSON.parse(m.genres) : Array.isArray(m.genres) ? m.genres : [];
    } catch {
      genres = [];
    }
    const ytId = /^[a-zA-Z0-9_-]{11}$/.test(String(m.trailer_url || '').trim()) ? String(m.trailer_url).trim() : null;
    const yearNum = m.year ? parseInt(String(m.year), 10) : null;
    const runtimeNum = m.duration ? parseInt(String(m.duration), 10) : null;
    const relDate = m.premiereDate && /^\d{4}-\d{2}-\d{2}/.test(m.premiereDate) ? m.premiereDate.slice(0, 10) : null;

    const filmId = await findOrUpsertFilm({
      title,
      year: Number.isFinite(yearNum) ? yearNum : null,
      synopsis: m.synopsis ? String(m.synopsis).trim() : null,
      runtime: Number.isFinite(runtimeNum) ? runtimeNum : null,
      genres,
      language: m.language || null,
      country: m.countries || 'Kenya',
      trailer_youtube_id: ytId,
      certification: m.classification || null,
      release_date: relDate,
      platformKey: 'yakwetu',
      platformUrl: 'https://www.yakwetu.africa/movies',
    });

    if (filmId) {
      await linkFilmCompany(filmId, yakwetuCompanyId, 'distributor');
      synced++;
    }
  }
  console.log(`YAKWETU™ synced: ${synced}/${movies.length}`);
}

async function syncMoviezetu(moviezetuCompanyId: string | null) {
  console.log('\n=== 2. SYNCING MOVIEZETU ===');
  const smRes = await fetch('https://moviezetu.com/sitemap.xml', { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  const smXml = await smRes.text();
  const locs = [...smXml.matchAll(/<loc>(https:\/\/moviezetu\.com\/movie\/[^<]+)<\/loc>/gi)].map((m) => m[1]);
  console.log(`Found ${locs.length} movie URLs in Moviezetu sitemap.`);

  let synced = 0;
  for (const url of locs) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      const html = await res.text();
      const $ = cheerio.load(html);

      let movieLd: any = null;
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const parsed = JSON.parse($(el).text());
          if (parsed?.['@type'] === 'Movie') movieLd = parsed;
        } catch {}
      });

      const title = movieLd?.name || $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content') || '';
      if (!title) continue;

      const synopsis = movieLd?.description || $('meta[property="og:description"]').attr('content') || null;
      const poster = $('meta[property="og:image"]').attr('content') || $('img[src*="api.moviezetu.com/media/movies/posters"]').first().attr('src') || null;
      const prodName = movieLd?.productionCompany?.name || null;

      // Parse year from dateCreated e.g. "Jul, 2026"
      const dateStr = String(movieLd?.dateCreated || '');
      const yearMatch = dateStr.match(/\b(19|20)\d{2}\b/);
      const yearNum = yearMatch ? parseInt(yearMatch[0], 10) : null;

      // Parse runtime e.g. "10 mins 9 secs" or "95 mins"
      const bodyText = $('body').text().replace(/\s+/g, ' ');
      const rtMatch = bodyText.match(/(\d+)\s*mins?/i);
      const runtimeNum = rtMatch ? parseInt(rtMatch[1], 10) : null;

      const ageMatch = bodyText.match(/\b(18\+|16\+|13\+|PG|G|R)\b/);
      const certification = ageMatch ? ageMatch[1] : null;

      const filmId = await findOrUpsertFilm({
        title,
        year: yearNum,
        synopsis,
        runtime: runtimeNum,
        country: 'Kenya',
        poster_url: poster,
        certification,
        platformKey: 'moviezetu',
        platformUrl: url,
      });

      if (filmId) {
        await linkFilmCompany(filmId, moviezetuCompanyId, 'distributor');
        if (prodName) {
          const prodId = await ensureCompany(prodName, { company_type: 'production', headquarters: 'Kenya' });
          await linkFilmCompany(filmId, prodId, 'production');
        }

        // Parse Cast & Crew section
        const castMatch = bodyText.match(/Director\s+([A-Za-zÀ-ÿ'’.\- ]+?)\s+Starring Cast/i);
        if (castMatch?.[1]) {
          const dirId = await ensurePerson(castMatch[1].trim(), 'Directing');
          await upsertCredit(filmId, dirId, 'Director', null, 0);
        }

        // Extract "Actor Name as Character" pairs
        const starringSection = bodyText.split(/Starring Cast/i)[1] || '';
        const rolePairs = [...starringSection.matchAll(/([A-Z][A-Za-zÀ-ÿ'’.\-]+(?:\s+[A-Z][A-Za-zÀ-ÿ'’.\-]+){0,3})\s+as\s+([A-Za-zÀ-ÿ0-9'’.\-{}\[\] ]+?)(?=\s+[A-Z][a-z]+\s+as\s+|\s*$)/g)];
        let order = 1;
        for (const rp of rolePairs) {
          const actorName = rp[1].trim();
          const charName = rp[2].trim();
          const personId = await ensurePerson(actorName, 'Acting');
          await upsertCredit(filmId, personId, 'Actor', charName, order++);
        }

        synced++;
        console.log(`  ✓ ${title} (${yearNum || '?'}) — prod: ${prodName || '—'}, cast: ${rolePairs.length}`);
      }
    } catch (err: any) {
      console.warn(`  ✗ Error on ${url}:`, err.message);
    }
  }
  console.log(`Moviezetu synced: ${synced}/${locs.length}`);
}

async function main() {
  const yakwetuId = await ensureCompany('YAKWETU™', {
    slug: 'yakwetu',
    company_type: 'distributor',
    website: 'https://www.yakwetu.africa',
    headquarters: 'Nairobi, Kenya',
    logo_url: 'https://www.yakwetu.africa/logo.png',
  });
  const moviezetuId = await ensureCompany('Moviezetu', {
    slug: 'moviezetu',
    company_type: 'distributor',
    website: 'https://moviezetu.com',
    headquarters: 'Nairobi, Kenya',
    logo_url: 'https://moviezetu.com/m-logo.avif',
  });

  await syncYakwetu(yakwetuId);
  await syncMoviezetu(moviezetuId);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
