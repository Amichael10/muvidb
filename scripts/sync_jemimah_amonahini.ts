import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY!;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const FIRECRAWL_KEYS = [
  process.env.FIRECRAWL_API_KEY,
  process.env.FIRECRAWL_API_KEY_2,
  process.env.FIRECRAWL_API_KEY_3,
].filter(Boolean) as string[];

const GEMINI_KEYS = [
  process.env.GEMINI_API_KEY,
  process.env.GEMINI_API_KEY_2,
  process.env.GEMINI_API_KEY_3,
  process.env.GEMINI_API_KEY_4,
].filter(Boolean) as string[];

function toSlug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[:\-–—]/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function upgradeImdbImage(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  if (!url.includes('m.media-amazon.com/images/')) return null;
  // Strip _V1_... resize parameters to get high-res original
  return url.replace(/\._V1_[^.]+\./, '._V1_.');
}

async function firecrawlScrape(url: string): Promise<{ markdown: string; html: string }> {
  let lastErr = 'No Firecrawl keys configured';
  for (const key of FIRECRAWL_KEYS) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ url, formats: ['markdown', 'html'] }),
      });
      const data: any = await res.json();
      if (res.ok && data?.success) {
        return { markdown: data.data?.markdown || '', html: data.data?.html || '' };
      }
      lastErr = data?.error || `HTTP ${res.status}`;
    } catch (e: any) {
      lastErr = e.message;
    }
  }
  throw new Error(`Firecrawl failed for ${url}: ${lastErr}`);
}

async function geminiJson<T>(prompt: string): Promise<T> {
  let lastErr = 'No Gemini keys configured';
  for (const key of GEMINI_KEYS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
          }),
        }
      );
      const data: any = await res.json();
      if (res.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
        return JSON.parse(data.candidates[0].content.parts[0].text) as T;
      }
      lastErr = data?.error?.message || `HTTP ${res.status}`;
    } catch (e: any) {
      lastErr = e.message;
    }
  }
  throw new Error(`Gemini failed: ${lastErr}`);
}

interface ParsedFilm {
  title: string;
  year: number | null;
  release_date: string | null;
  runtime_minutes: number | null;
  genres: string[];
  synopsis: string | null;
  content_type: 'movie' | 'series';
  imdb_rating: number | null;
  countries: string[];
  languages: string[];
  poster_url: string | null;
  backdrop_url: string | null;
  credits: Array<{
    name: string;
    imdb_id: string | null;
    role: string;
    character_name: string | null;
    billing_order: number | null;
  }>;
}

async function upsertPerson(params: {
  name: string;
  imdb_id?: string | null;
  known_for_department?: string | null;
  bio?: string | null;
  photo_url?: string | null;
  nationality?: string | null;
}): Promise<string> {
  const cleanName = params.name.trim();
  let existing: any = null;

  if (params.imdb_id) {
    const { data } = await supabase
      .from('people')
      .select('id, name, imdb_id, bio, photo_url, known_for_department, nationality')
      .eq('imdb_id', params.imdb_id)
      .limit(1)
      .maybeSingle();
    existing = data;
  }

  if (!existing) {
    const { data } = await supabase
      .from('people')
      .select('id, name, imdb_id, bio, photo_url, known_for_department, nationality')
      .ilike('name', cleanName)
      .limit(1)
      .maybeSingle();
    existing = data;
  }

  if (existing) {
    const patch: Record<string, any> = {};
    if (params.imdb_id && !existing.imdb_id) patch.imdb_id = params.imdb_id;
    if (params.bio && (!existing.bio || existing.bio.length < 40)) patch.bio = params.bio;
    if (params.photo_url && !existing.photo_url) patch.photo_url = params.photo_url;
    if (params.known_for_department && !existing.known_for_department) patch.known_for_department = params.known_for_department;
    if (params.nationality && !existing.nationality) patch.nationality = params.nationality;
    if (Object.keys(patch).length > 0) {
      patch.updated_at = new Date().toISOString();
      await supabase.from('people').update(patch).eq('id', existing.id);
    }
    return existing.id;
  }

  const baseSlug = toSlug(cleanName) || 'person';
  const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;
  const { data: created, error } = await supabase
    .from('people')
    .insert({
      name: cleanName,
      slug,
      imdb_id: params.imdb_id || null,
      known_for_department: params.known_for_department || 'Acting',
      bio: params.bio || null,
      photo_url: params.photo_url || null,
      nationality: params.nationality || 'Nigerian',
    })
    .select('id')
    .single();
  if (error) throw error;
  return created.id;
}

async function syncCredit(
  filmId: string,
  personId: string,
  role: string,
  characterName: string | null,
  billingOrder: number | null
) {
  const normalizedRole = role.trim().toLowerCase();
  const { data: existingList } = await supabase
    .from('credits')
    .select('id, role, character_name, billing_order')
    .eq('film_id', filmId)
    .eq('person_id', personId);

  const match = (existingList || []).find((c) => (c.role || '').toLowerCase() === normalizedRole);
  if (match) {
    const patch: Record<string, any> = {};
    if (characterName && !match.character_name) patch.character_name = characterName;
    if (billingOrder != null && match.billing_order == null) patch.billing_order = billingOrder;
    if (Object.keys(patch).length > 0) {
      await supabase.from('credits').update(patch).eq('id', match.id);
    }
    return 'updated';
  }

  const { error } = await supabase.from('credits').insert({
    film_id: filmId,
    person_id: personId,
    role: normalizedRole,
    character_name: characterName || null,
    billing_order: billingOrder,
    source: 'imdb',
  });
  if (error) throw error;
  return 'inserted';
}

async function main() {
  console.log('1) Scraping Jemimah Amonahini (nm16554300)...');
  const [ov, bioPage] = await Promise.all([
    firecrawlScrape('https://www.imdb.com/name/nm16554300/'),
    firecrawlScrape('https://www.imdb.com/name/nm16554300/bio/'),
  ]);

  const ttIds = [...new Set([...ov.html.matchAll(/\/title\/(tt\d+)/g)].map((m) => m[1]))];
  console.log(`Found ${ttIds.length} IMDb titles:`, ttIds);

  // Extract headshot from overview markdown if present (exclude poster/amazon pixel)
  const bioText =
    bioPage.markdown
      .match(/\[?\*\*Mini bio\*\*\]?[\s\S]*?\n-\s+([^\n]+)/i)?.[1]
      ?.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim() ||
    'Nigerian screenwriter known for Saintly Affection (2024), Heart Impossible (2024), and Papa\'s Princess (2024).';

  const jemimahId = await upsertPerson({
    name: 'Jemimah Amonahini',
    imdb_id: 'nm16554300',
    known_for_department: 'Writing',
    bio: bioText,
    nationality: 'Nigerian',
  });
  console.log(`✅ Person ready: Jemimah Amonahini (${jemimahId})`);

  let filmsCreated = 0;
  let filmsEnriched = 0;
  let creditsLinked = 0;

  for (let i = 0; i < ttIds.length; i++) {
    const ttId = ttIds[i];
    console.log(`\n[${i + 1}/${ttIds.length}] Scraping ${ttId}...`);
    const [titlePage, creditsPage] = await Promise.all([
      firecrawlScrape(`https://www.imdb.com/title/${ttId}/`),
      firecrawlScrape(`https://www.imdb.com/title/${ttId}/fullcredits/`),
    ]);

    const prompt = `Extract structured film/series metadata and full cast & crew from these two IMDb pages (${ttId}).
Rules:
- Return strict JSON matching:
{
  "title": string,
  "year": number | null,
  "release_date": "YYYY-MM-DD" | null,
  "runtime_minutes": number | null,
  "genres": string[],
  "synopsis": string | null,
  "content_type": "movie" | "series",
  "imdb_rating": number | null,
  "countries": string[],
  "languages": string[],
  "poster_url": string | null,
  "backdrop_url": string | null,
  "credits": [
    { "name": string, "imdb_id": "nm..." | null, "role": "actor" | "director" | "writer" | "producer" | "cinematographer" | "editor", "character_name": string | null, "billing_order": number | null }
  ]
}
- For poster_url and backdrop_url, pick the actual m.media-amazon.com image URLs belonging to THIS title from the markdown (not unrelated "More to explore" or Amazon tracking pixels).
- Include ALL cast & crew members from the fullcredits markdown, preserving character names for cast and billing_order (1, 2, 3...).

=== TITLE PAGE MARKDOWN ===
${titlePage.markdown.slice(0, 14000)}

=== FULLCREDITS PAGE MARKDOWN ===
${creditsPage.markdown.slice(0, 14000)}`;

    const parsed = await geminiJson<ParsedFilm>(prompt);
    const posterUrl = upgradeImdbImage(parsed.poster_url);
    const backdropUrl = upgradeImdbImage(parsed.backdrop_url) || posterUrl;

    // Reconcile existing film by imdb_id OR normalized title
    let { data: existingFilm } = await supabase
      .from('films')
      .select('*')
      .eq('imdb_id', ttId)
      .limit(1)
      .maybeSingle();

    if (!existingFilm && parsed.title) {
      const { data: candidates } = await supabase
        .from('films')
        .select('*')
        .ilike('title', parsed.title.trim())
        .limit(5);
      const norm = normTitle(parsed.title);
      existingFilm =
        (candidates || []).find(
          (f) => normTitle(f.title) === norm && (!parsed.year || !f.year || Math.abs(f.year - parsed.year) <= 1)
        ) || null;
    }

    let filmId: string;
    if (existingFilm) {
      const patch: Record<string, any> = {
        imdb_id: existingFilm.imdb_id || ttId,
        updated_at: new Date().toISOString(),
      };
      if (!existingFilm.synopsis && parsed.synopsis) patch.synopsis = parsed.synopsis;
      if (!existingFilm.poster_url && posterUrl) patch.poster_url = posterUrl;
      if (!existingFilm.backdrop_url && backdropUrl) patch.backdrop_url = backdropUrl;
      if (!existingFilm.backdrop && backdropUrl) patch.backdrop = backdropUrl;
      if (!existingFilm.release_date && parsed.release_date) patch.release_date = parsed.release_date;
      if (!existingFilm.year && parsed.year) patch.year = parsed.year;
      if (!existingFilm.runtime_minutes && parsed.runtime_minutes) patch.runtime_minutes = parsed.runtime_minutes;
      if ((!existingFilm.genres || existingFilm.genres.length === 0) && parsed.genres?.length) patch.genres = parsed.genres;
      if (!existingFilm.imdb_rating && parsed.imdb_rating) patch.imdb_rating = parsed.imdb_rating;
      if ((!existingFilm.countries || existingFilm.countries.length === 0) && parsed.countries?.length) patch.countries = parsed.countries;
      if ((!existingFilm.languages || existingFilm.languages.length === 0) && parsed.languages?.length) patch.languages = parsed.languages;

      await supabase.from('films').update(patch).eq('id', existingFilm.id);
      filmId = existingFilm.id;
      filmsEnriched++;
      console.log(`  🔄 Enriched existing film: ${existingFilm.title} (${ttId})`);
    } else {
      const baseSlug = toSlug(parsed.title || ttId);
      const slug = parsed.year ? `${baseSlug}-${parsed.year}` : `${baseSlug}-${ttId}`;
      const { data: inserted, error } = await supabase
        .from('films')
        .insert({
          title: parsed.title,
          slug,
          imdb_id: ttId,
          year: parsed.year,
          release_date: parsed.release_date,
          runtime_minutes: parsed.runtime_minutes,
          genres: parsed.genres || [],
          synopsis: parsed.synopsis,
          content_type: parsed.content_type || 'movie',
          imdb_rating: parsed.imdb_rating,
          countries: parsed.countries?.length ? parsed.countries : ['Nigeria'],
          languages: parsed.languages?.length ? parsed.languages : ['English'],
          poster_url: posterUrl,
          backdrop_url: backdropUrl,
          backdrop: backdropUrl,
          is_published: true,
          is_nollywood: true,
          status: 'released',
          source: 'imdb',
        })
        .select('id')
        .single();
      if (error) {
        console.warn(`  ⚠️ Insert failed for ${parsed.title} (${ttId}):`, error.message);
        continue;
      }
      filmId = inserted.id;
      filmsCreated++;
      console.log(`  ➕ Created film: ${parsed.title} (${parsed.year || 'N/A'}, ${ttId})`);
    }

    // Sync full ensemble credits
    for (const c of parsed.credits || []) {
      if (!c.name) continue;
      const dept =
        c.role === 'director'
          ? 'Directing'
          : c.role === 'writer'
          ? 'Writing'
          : c.role === 'producer'
          ? 'Production'
          : c.role === 'cinematographer'
          ? 'Camera'
          : c.role === 'editor'
          ? 'Editing'
          : 'Acting';
      const personId =
        c.imdb_id === 'nm16554300' || c.name.toLowerCase() === 'jemimah amonahini'
          ? jemimahId
          : await upsertPerson({ name: c.name, imdb_id: c.imdb_id, known_for_department: dept });
      const res = await syncCredit(filmId, personId, c.role || 'actor', c.character_name, c.billing_order);
      if (res === 'inserted') creditsLinked++;
    }
    console.log(`  👥 Synced ${parsed.credits?.length || 0} ensemble credits`);
  }

  console.log('\n=== SUMMARY ===');
  console.log(`Person: Jemimah Amonahini (${jemimahId})`);
  console.log(`Films created: ${filmsCreated}`);
  console.log(`Films enriched: ${filmsEnriched}`);
  console.log(`New credits linked: ${creditsLinked}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
