import { supabase } from './supabase.js';
import { generateAIContent } from './ai_service.js';
import { exaSearch, formatExaExcerpt, hasExaKey, type ExaSearchResult } from './exa.js';
import {
  discoverInstagramProfile,
  fetchInstagramAccountMedia,
  normalizeInstagramHandle,
  type DiscoveredProfile,
} from './instagram_person_lookup.js';
import { mirrorImageToStorage, isOwnUrl } from './image_mirror.js';
import { resolveImageTarget } from './safe_image_download.js';

const GEMINI_KEYS = (() => {
  const raw: (string | undefined)[] = [process.env.GEMINI_API_KEY];
  for (let i = 2; i <= 10; i += 1) raw.push(process.env[`GEMINI_API_KEY_${i}`]);
  return [
    ...new Set(
      raw.filter(Boolean).flatMap((k) => k!.split(',')).map((k) => k.trim()).filter(Boolean),
    ),
  ];
})();

const FIRECRAWL_KEYS = (() => {
  const raw: (string | undefined)[] = [process.env.FIRECRAWL_API_KEY];
  for (let i = 2; i <= 5; i += 1) raw.push(process.env[`FIRECRAWL_API_KEY_${i}`]);
  return [
    ...new Set(
      raw.filter(Boolean).flatMap((k) => k!.split(',')).map((k) => k.trim()).filter(Boolean),
    ),
  ];
})();

const TMDB_API_KEY = process.env.VITE_TMDB_API_KEY || process.env.TMDB_API_KEY || '';
const TMDB_ACCESS_TOKEN = process.env.TMDB_ACCESS_TOKEN || '';

let geminiKeyIdx = 0;
let firecrawlKeyIdx = 0;
const deadGeminiKeys = new Set<string>();
const GEMINI_GROUNDING_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest'];

const RESERVED_IG_SEGMENTS = new Set([
  'p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'tv', 'tags', 'directory', 'about', 'legal', 'privacy',
]);

const RESERVED_FB_SEGMENTS = new Set([
  'login', 'sharer', 'share', 'watch', 'marketplace', 'groups', 'events', 'gaming', 'help', 'policies', 'privacy', 'posts',
]);

function isRateLimitError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return err?.status === 429 || /quota|resource_exhausted|rate limit|too many requests|\b429\b/.test(msg);
}

function isDeadKeyError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return err?.status === 401 || err?.status === 403 || /api key not valid|invalid.?api.?key|unauthorized|permission.?denied/.test(msg);
}

function parseJsonObject(text: string): Record<string, any> {
  const cleaned = String(text || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('AI response did not contain JSON');
  return JSON.parse(match[0]);
}

function slugifyName(name: string): string {
  return String(name || 'person')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'person';
}

function normalizeFacebookUrl(raw?: string | null): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase();
    if (!host.includes('facebook.com') && !host.includes('fb.com')) return null;
    const segments = url.pathname.split('/').filter(Boolean);
    if (!segments.length) return null;
    if (RESERVED_FB_SEGMENTS.has(segments[0].toLowerCase())) return null;
    url.hash = '';
    if (segments[0].toLowerCase() === 'profile.php') {
      const id = url.searchParams.get('id');
      return id ? `https://www.facebook.com/profile.php?id=${encodeURIComponent(id)}` : null;
    }
    url.search = '';
    const keepSegments = segments[1] && ['videos', 'posts', 'photos', 'reels'].includes(segments[1].toLowerCase())
      ? segments.slice(0, 1)
      : segments.slice(0, 2);
    return `https://www.facebook.com/${keepSegments.join('/')}`;
  } catch {
    return null;
  }
}

function cleanHttpUrl(raw?: string | null): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function isUsableIgHandle(handle: string | null): handle is string {
  return Boolean(handle && !RESERVED_IG_SEGMENTS.has(handle.toLowerCase()));
}

const IGNORED_HANDLES = new Set([
  'meta', 'instagram', 'facebook', 'youtube', 'tiktok', 'twitter', 'gmail', 'yahoo', 'imdb', 'wikipedia',
]);

function extractHandlesFromText(text: string): string[] {
  const out: string[] = [];
  const matches = String(text || '').matchAll(/(?:instagram\.com\/|@)([a-zA-Z0-9][a-zA-Z0-9._]{1,29})/g);
  for (const m of matches) {
    const candidate = m[1];
    if (/_v1_/i.test(candidate) || /\.(jpg|jpeg|png|webp|gif|com|org|net)$/i.test(candidate)) continue;
    const norm = normalizeInstagramHandle(candidate);
    if (isUsableIgHandle(norm) && !IGNORED_HANDLES.has(norm)) out.push(norm);
  }
  return out;
}

async function firecrawlSearchRaw(payload: Record<string, unknown>): Promise<any | null> {
  if (!FIRECRAWL_KEYS.length) return null;
  for (let attempt = 0; attempt < FIRECRAWL_KEYS.length; attempt += 1) {
    const key = FIRECRAWL_KEYS[firecrawlKeyIdx % FIRECRAWL_KEYS.length];
    try {
      const res = await fetch('https://api.firecrawl.dev/v2/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) return await res.json();
      if ([401, 402, 403, 429].includes(res.status)) {
        firecrawlKeyIdx = (firecrawlKeyIdx + 1) % FIRECRAWL_KEYS.length;
        continue;
      }
      return null;
    } catch {
      firecrawlKeyIdx = (firecrawlKeyIdx + 1) % FIRECRAWL_KEYS.length;
    }
  }
  return null;
}

async function fetchWikipediaResearch(name: string) {
  try {
    const slug = encodeURIComponent(name.trim().replace(/\s+/g, '_'));
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
      headers: { 'User-Agent': 'MuviDB/1.0 (https://muvidb.com)' },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const text = `${data?.description || ''} ${data?.extract || ''}`;
    if (!/actor|actress|filmmaker|director|producer|screenwriter|nollywood|nigerian|ghanaian|cinema|film/i.test(text)) {
      return null;
    }
    return {
      title: String(data.title || name),
      url: String(data?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${slug}`),
      extract: String(data.extract || '').trim(),
      imageUrl: cleanHttpUrl(data?.originalimage?.source || data?.thumbnail?.source),
    };
  } catch {
    return null;
  }
}

async function tmdbFetch(path: string) {
  if (!TMDB_ACCESS_TOKEN && !TMDB_API_KEY) return null;
  const separator = path.includes('?') ? '&' : '?';
  const url = TMDB_ACCESS_TOKEN
    ? `https://api.themoviedb.org/3${path}`
    : `https://api.themoviedb.org/3${path}${separator}api_key=${encodeURIComponent(TMDB_API_KEY)}`;
  const headers: Record<string, string> = TMDB_ACCESS_TOKEN
    ? { Authorization: `Bearer ${TMDB_ACCESS_TOKEN}` }
    : {};
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchTmdbResearch(name: string, tmdbId?: string | number | null) {
  let id = tmdbId ? String(tmdbId).trim() : '';
  if (!id) {
    const search = await tmdbFetch(`/search/person?query=${encodeURIComponent(name)}&include_adult=false`);
    const match = (search?.results || [])[0];
    if (!match?.id) return null;
    id = String(match.id);
  }
  const detail = await tmdbFetch(`/person/${id}?append_to_response=images`);
  if (!detail?.id) return null;
  const profiles: string[] = [];
  if (detail.profile_path) {
    profiles.push(`https://image.tmdb.org/t/p/w500${detail.profile_path}`);
  }
  for (const img of (detail.images?.profiles || []).slice(0, 3)) {
    if (img?.file_path) {
      profiles.push(`https://image.tmdb.org/t/p/w500${img.file_path}`);
    }
  }
  return {
    id: String(detail.id),
    name: String(detail.name || name),
    biography: String(detail.biography || '').trim() || null,
    birthday: detail.birthday || null,
    placeOfBirth: detail.place_of_birth || null,
    images: [...new Set(profiles)],
    url: `https://www.themoviedb.org/person/${detail.id}`,
  };
}

async function fetchActorContext(input: {
  personId?: string;
  name?: string;
  knownFor?: string;
  nationality?: string;
  birthDate?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  currentBio?: string;
  credits?: Array<{ title?: string; year?: string | number | null; role?: string | null; character_name?: string | null }>;
}) {
  let person: Record<string, any> | null = null;
  if (input.personId) {
    const { data } = await supabase
      .from('people')
      .select(
        'id,name,slug,bio,photo_url,date_of_birth,birthplace,nationality,gender,known_for_department,instagram_url,facebook_url,twitter_url,tiktok_url,youtube_handle,tmdb_id',
      )
      .eq('id', input.personId)
      .maybeSingle();
    person = data || null;
  }

  let creditDetails: Array<{ title: string; year?: string | number | null; role?: string | null; character?: string | null }> = [];
  let companies: string[] = [];

  if (person?.id || input.personId) {
    const targetId = person?.id || input.personId;
    const { data: creditRows } = await supabase
      .from('credits')
      .select('role,character_name,film_id,films(id,title,year)')
      .eq('person_id', targetId)
      .limit(20);

    const filmIds: string[] = [];
    for (const row of creditRows || []) {
      const film = Array.isArray((row as any).films) ? (row as any).films[0] : (row as any).films;
      if (film?.id) filmIds.push(film.id);
      if (film?.title) {
        creditDetails.push({
          title: String(film.title),
          year: film.year ?? null,
          role: (row as any).role || null,
          character: (row as any).character_name || null,
        });
      }
    }

    if (filmIds.length) {
      const { data: companyRows } = await supabase
        .from('film_companies')
        .select('companies(name)')
        .in('film_id', [...new Set(filmIds)].slice(0, 15));
      companies = [...new Set(
        (companyRows || [])
          .map((row: any) => (Array.isArray(row.companies) ? row.companies[0]?.name : row.companies?.name))
          .filter(Boolean),
      )] as string[];
    }
  } else if (Array.isArray(input.credits)) {
    creditDetails = input.credits
      .filter((c) => c?.title)
      .slice(0, 15)
      .map((c) => ({
        title: String(c.title),
        year: c.year ?? null,
        role: c.role || null,
        character: c.character_name || null,
      }));
  }

  const resolvedName = String(input.name || person?.name || '').trim();
  if (!resolvedName) {
    throw new Error('Actor name is required');
  }

  return {
    person,
    name: resolvedName,
    knownFor: String(input.knownFor || person?.known_for_department || 'Actor').trim(),
    nationality: String(input.nationality || person?.nationality || 'Nigerian').trim(),
    birthDate: String(input.birthDate || person?.date_of_birth || '').trim() || null,
    birthplace: person?.birthplace || null,
    tmdbId: person?.tmdb_id || null,
    instagramUrl: String(input.instagramUrl || person?.instagram_url || '').trim() || null,
    facebookUrl: String(input.facebookUrl || person?.facebook_url || '').trim() || null,
    twitterUrl: person?.twitter_url || null,
    currentBio: String(input.currentBio ?? person?.bio ?? '').trim() || null,
    photoUrl: person?.photo_url || null,
    creditDetails,
    companies,
  };
}

async function runGeminiGroundedSearch(prompt: string) {
  if (!GEMINI_KEYS.length) throw new Error('GEMINI_API_KEY is not configured');
  const { GoogleGenAI } = await import('@google/genai/node');

  let lastError: any;
  for (const model of GEMINI_GROUNDING_MODELS) {
    for (let step = 0; step < GEMINI_KEYS.length; step += 1) {
      const idx = (geminiKeyIdx + step) % GEMINI_KEYS.length;
      const apiKey = GEMINI_KEYS[idx];
      if (deadGeminiKeys.has(apiKey)) continue;

      try {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0.2,
            tools: [{ googleSearch: {} }],
          },
        });

        geminiKeyIdx = idx;
        const candidate = response.candidates?.[0] || {};
        const groundingMetadata = (candidate as any).groundingMetadata || {};
        const chunks = Array.isArray(groundingMetadata.groundingChunks) ? groundingMetadata.groundingChunks : [];
        const sources = chunks
          .map((ch: any) => ch?.web)
          .filter((w: any) => w?.uri)
          .map((w: any) => ({ title: String(w.title || w.uri), url: String(w.uri) }));

        return {
          text: response.text || '',
          searchQueries: Array.isArray(groundingMetadata.webSearchQueries)
            ? groundingMetadata.webSearchQueries.map(String)
            : [],
          sources,
        };
      } catch (err: any) {
        lastError = err;
        if (isDeadKeyError(err)) {
          deadGeminiKeys.add(apiKey);
          continue;
        }
        if (isRateLimitError(err)) {
          continue;
        }
        break;
      }
    }
  }

  throw lastError || new Error('Gemini grounding unavailable');
}

function buildQuickSearchLinks(name: string, topFilm?: string) {
  const filmPart = topFilm ? ` "${topFilm}"` : '';
  const nollywoodQuery = `${name} Nollywood${filmPart}`.trim();
  return {
    instagramGoogle: `https://www.google.com/search?q=${encodeURIComponent(`site:instagram.com "${name}" Nollywood`)}`,
    instagramDirect: `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(name)}`,
    facebookPeople: `https://www.facebook.com/search/people/?q=${encodeURIComponent(name)}`,
    facebookGoogle: `https://www.google.com/search?q=${encodeURIComponent(`site:facebook.com "${name}" Nollywood`)}`,
    googleImages: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(nollywoodQuery)}`,
  };
}

function buildWebGroundedBioPrompt(
  ctx: Awaited<ReturnType<typeof fetchActorContext>>,
  webContext: {
    wikiExtract?: string | null;
    tmdbBio?: string | null;
    tmdbBirthDate?: string | null;
    tmdbBirthplace?: string | null;
    firecrawlSnippets: string[];
  },
) {
  const creditLines = ctx.creditDetails.slice(0, 12).map((c) => (
    `- ${c.title}${c.year ? ` (${c.year})` : ''}${c.role ? ` — ${c.role}` : ''}${c.character ? ` as ${c.character}` : ''}`
  )).join('\n') || '- Credits listed on MuviDB';

  const webResearchBlock = [
    webContext.wikiExtract ? `WIKIPEDIA SUMMARY:\n${webContext.wikiExtract.slice(0, 1800)}` : '',
    webContext.tmdbBio ? `TMDB BIOGRAPHY:\n${webContext.tmdbBio.slice(0, 1200)}` : '',
    webContext.firecrawlSnippets.length
      ? `LIVE WEB SEARCH RESULTS:\n${webContext.firecrawlSnippets.join('\n\n').slice(0, 4500)}`
      : '',
  ].filter(Boolean).join('\n\n');

  return `You are a senior editor writing an IMDb-style Mini Biography for MuviDB (the African/Nollywood cinema database).

SUBJECT:
- Name: ${ctx.name}
- Craft: ${ctx.knownFor}
- Nationality: ${ctx.nationality}
${ctx.birthDate || webContext.tmdbBirthDate ? `- Birth date: ${ctx.birthDate || webContext.tmdbBirthDate}` : ''}
${ctx.birthplace || webContext.tmdbBirthplace ? `- Birthplace: ${ctx.birthplace || webContext.tmdbBirthplace}` : ''}
${ctx.companies.length ? `- Production Studios: ${ctx.companies.join(', ')}` : ''}
- MuviDB Filmography:
${creditLines}

${webResearchBlock || '(No external biography articles were retrieved — stay strictly factual using only verified info.)'}

WRITING RULES:
1. Write 2 crisp, authoritative paragraphs (4–6 sentences total) in classic third-person IMDb Mini Biography style.
2. Prioritize REAL biographical facts from the Wikipedia / TMDB / Live Web Search sections above: early life/origin/education, career beginnings, breakthrough roles, awards/recognitions, and producing/directing milestones, weaving in notable MuviDB credits cleanly.
3. Do NOT write generic filler like "has established themselves as a dynamic force" when concrete facts exist above. If web research gives concrete years, hometowns, universities, breakthrough films, or awards, include them!
4. Keep strictly factual: do not invent birthdates, family details, awards, or film titles not present above.
5. Return ONLY JSON: {"bio": "..."}`;
}

export async function lookupPersonSocialAndBio(input: {
  personId?: string;
  name?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  knownFor?: string;
  nationality?: string;
  currentBio?: string;
}) {
  const ctx = await fetchActorContext(input);
  const topFilm = ctx.creditDetails[0]?.title;
  const quickSearchLinks = buildQuickSearchLinks(ctx.name, topFilm);
  const searchEnginesUsed: string[] = [];

  // Run Exa (neural web search), Firecrawl (socials + bio/images), Wikipedia, and TMDB in parallel!
  const exaEnabled = hasExaKey();
  const [exaSocialRes, exaBioRes, fcSocialsRes, fcBioRes, wikiRes, tmdbRes] = await Promise.all([
    exaEnabled
      ? exaSearch({
          query: `"${ctx.name}" Nollywood instagram OR facebook profile interview`,
          numResults: 6,
          includeText: true,
          includeHighlights: true,
          maxCharacters: 1200,
        }).catch((err: any) => {
          console.warn('[actor_social_research] Exa social search failed:', err?.message);
          return null;
        })
      : Promise.resolve(null),
    exaEnabled
      ? exaSearch({
          query: `"${ctx.name}" Nigerian Nollywood actor filmmaker biography career awards${topFilm ? ` "${topFilm}"` : ''}`,
          numResults: 5,
          includeText: true,
          includeHighlights: true,
          maxCharacters: 2000,
        }).catch((err: any) => {
          console.warn('[actor_social_research] Exa bio search failed:', err?.message);
          return null;
        })
      : Promise.resolve(null),
    firecrawlSearchRaw({
      query: `"${ctx.name}" instagram OR facebook Nollywood`,
      limit: 8,
      sources: ['web'],
    }),
    firecrawlSearchRaw({
      query: `"${ctx.name}" Nollywood actor biography imdb OR wikipedia`,
      limit: 6,
      sources: ['web', 'images'],
    }),
    fetchWikipediaResearch(ctx.name),
    fetchTmdbResearch(ctx.name, ctx.tmdbId),
  ]);

  const exaCombined: ExaSearchResult[] = [
    ...(exaSocialRes?.results || []),
    ...(exaBioRes?.results || []),
  ];
  const exaUniqueMap = new Map<string, ExaSearchResult>();
  for (const item of exaCombined) {
    if (item?.url && !exaUniqueMap.has(item.url)) exaUniqueMap.set(item.url, item);
  }
  const exaUnique = [...exaUniqueMap.values()];

  if (exaUnique.length > 0) searchEnginesUsed.push('Exa Neural Search');
  if (fcSocialsRes?.success || fcBioRes?.success) searchEnginesUsed.push('Firecrawl Web & Images');
  if (wikiRes) searchEnginesUsed.push('Wikipedia');
  if (tmdbRes) searchEnginesUsed.push('TMDB');

  // Collect web results, snippets, and images from Exa + Firecrawl
  const fcSocialWeb: any[] = fcSocialsRes?.data?.web || [];
  const fcBioWeb: any[] = fcBioRes?.data?.web || [];
  const fcImages: any[] = fcBioRes?.data?.images || [];
  const exaAsWeb = exaUnique.map((item) => ({
    url: item.url,
    title: item.title,
    description: formatExaExcerpt(item, 420),
    markdown: item.text || '',
    publishedDate: item.publishedDate,
    _engine: 'Exa',
  }));
  const combinedWeb = [...exaAsWeb, ...fcSocialWeb, ...fcBioWeb];

  const firecrawlSnippets: string[] = combinedWeb
    .slice(0, 10)
    .map((item) => {
      const tag = item?._engine === 'Exa' ? '[Exa] ' : '';
      return `${tag}[${item.title || item.url}] (${item.url}): ${item.description || item.markdown?.slice(0, 400) || ''}`;
    })
    .filter(Boolean);

  // Also optionally run Gemini Google Search Grounding (bonus social/bio if free quota is available)
  let geminiParsed: Record<string, any> = {};
  let geminiSources: Array<{ title: string; url: string }> = [];
  let groundingError: string | null = null;

  if (GEMINI_KEYS.length) {
    try {
      const creditHint = ctx.creditDetails.slice(0, 6).map((c) => c.title).join(', ');
      const geminiPrompt = `Find the Instagram handle, Facebook URL, and key biography facts for Nollywood ${ctx.knownFor} "${ctx.name}"${creditHint ? ` (credits include: ${creditHint})` : ''}.
Return STRICT JSON:
{
  "instagram_candidates": [{"handle": "username", "url": "https://www.instagram.com/...", "reason": "..."}],
  "facebook_candidates": [{"url": "https://www.facebook.com/...", "label": "...", "reason": "..."}],
  "twitter_url": "https://x.com/... or null",
  "tiktok_url": "https://www.tiktok.com/... or null",
  "youtube_url": "https://www.youtube.com/... or null",
  "photo_candidates": [{"url": "https://...", "source_label": "...", "source_page": "https://..."}]
}`;
      const grounded = await runGeminiGroundedSearch(geminiPrompt);
      geminiSources = grounded.sources;
      geminiParsed = parseJsonObject(grounded.text);
      searchEnginesUsed.push('Gemini Google Grounding');
    } catch (err: any) {
      groundingError = isRateLimitError(err)
        ? 'Gemini Search Grounding quota limit reached — using Firecrawl, Wikipedia, TMDB & IG API.'
        : (err?.message || 'Gemini Search Grounding skipped');
    }
  }

  // Synthesize rich IMDb-style biography using ALL retrieved web context + MuviDB credits
  let imdbBio = '';
  try {
    const bioPrompt = buildWebGroundedBioPrompt(ctx, {
      wikiExtract: wikiRes?.extract,
      tmdbBio: tmdbRes?.biography,
      tmdbBirthDate: tmdbRes?.birthday,
      tmdbBirthplace: tmdbRes?.placeOfBirth,
      firecrawlSnippets,
    });
    const { text, telemetry } = await generateAIContent(bioPrompt);
    const bioJson = parseJsonObject(text);
    imdbBio = String(bioJson.bio || '').trim();
    if (imdbBio) {
      searchEnginesUsed.push(`AI Bio (${telemetry?.engine || 'gemini/groq'})`);
    }
  } catch (bioErr: any) {
    console.warn('[actor_social_research] Bio synthesis failed:', bioErr?.message);
    imdbBio = wikiRes?.extract || tmdbRes?.biography || '';
  }

  // Aggregate candidate Instagram handles from: saved profile + Firecrawl results + Gemini + grounding
  const handleReasons = new Map<string, string>();
  const orderedHandles: string[] = [];

  const registerHandle = (raw: string | null | undefined, reason: string) => {
    const normalized = normalizeInstagramHandle(raw);
    if (!isUsableIgHandle(normalized)) return;
    if (!handleReasons.has(normalized)) {
      handleReasons.set(normalized, reason);
      orderedHandles.push(normalized);
    }
  };

  registerHandle(ctx.instagramUrl, 'Saved on MuviDB profile');

  for (const item of combinedWeb) {
    const urlStr = String(item?.url || '');
    const blob = `${item?.title || ''} ${item?.description || ''}`;
    const engineLabel = item?._engine === 'Exa' ? 'Exa web search' : 'Firecrawl web search';
    if (/instagram\.com\//i.test(urlStr)) {
      registerHandle(urlStr, `${engineLabel}: ${item?.title || urlStr}`);
    }
    for (const h of extractHandlesFromText(blob)) {
      registerHandle(h, `Mentioned in search result: ${item?.title || urlStr}`);
    }
  }

  if (Array.isArray(geminiParsed.instagram_candidates)) {
    for (const item of geminiParsed.instagram_candidates.slice(0, 5)) {
      registerHandle(item?.url || item?.handle, String(item?.reason || 'Found via Gemini Grounding'));
    }
  }

  for (const src of geminiSources) {
    if (/instagram\.com\//i.test(src.url)) {
      registerHandle(src.url, `Grounded Google link: ${src.title}`);
    }
  }

  // Query live Instagram Business Discovery (@muvidb_) for up to 5 handles
  const handlesToQuery = orderedHandles.slice(0, 5);
  const igLookups = await Promise.allSettled(
    handlesToQuery.map(async (handle): Promise<{ handle: string; profile: DiscoveredProfile | null }> => ({
      handle,
      profile: await discoverInstagramProfile(handle),
    })),
  );

  const hasIgApiMatch = igLookups.some((r) => r.status === 'fulfilled' && Boolean(r.value.profile));
  if (hasIgApiMatch) searchEnginesUsed.push('Instagram Graph API');

  const nameTokens = ctx.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
  const scoreNameMatch = (text: string) => {
    const lower = String(text || '').toLowerCase();
    return nameTokens.reduce((acc, tok) => acc + (lower.includes(tok) ? 1 : 0), 0);
  };
  const ACTOR_BIO_RE = /\b(actor|actress|nollywood|filmmaker|film\s*maker|director|producer|thespian|screenwriter|cinematographer|cinema|movies?|tv\s*personality)\b/i;

  const instagramMatches = igLookups.map((res, idx) => {
    const fallbackHandle = handlesToQuery[idx];
    const handle = res.status === 'fulfilled' ? res.value.handle : fallbackHandle;
    const profile = res.status === 'fulfilled' ? res.value.profile : null;
    const biography = profile?.biography || null;
    const looksLikeActorBio = Boolean(biography && ACTOR_BIO_RE.test(biography));
    const score =
      scoreNameMatch(`${handle} ${profile?.name || ''}`) * 10 +
      (looksLikeActorBio ? 25 : 0) +
      (profile?.profilePictureUrl ? 3 : 0);
    return {
      handle,
      url: `https://www.instagram.com/${handle}/`,
      name: profile?.name || null,
      biography,
      looksLikeActorBio,
      followers: profile?.followers ?? null,
      profilePictureUrl: profile?.profilePictureUrl || null,
      verifiedByBusinessDiscovery: Boolean(profile),
      reason: handleReasons.get(handle) || 'Discovered via search',
      _score: score,
    };
  })
    .filter((ig) => ig._score > 0 || ig.verifiedByBusinessDiscovery || ig.handle === normalizeInstagramHandle(ctx.instagramUrl))
    .sort((a, b) => b._score - a._score)
    .map(({ _score, ...rest }) => rest);

  // Aggregate Facebook URLs
  const fbMap = new Map<string, { url: string; label: string; reason: string }>();
  const registerFb = (raw: string | null | undefined, label: string, reason: string) => {
    const normalized = normalizeFacebookUrl(raw);
    if (!normalized || fbMap.has(normalized)) return;
    fbMap.set(normalized, { url: normalized, label: label || ctx.name, reason });
  };

  registerFb(ctx.facebookUrl, 'Saved Facebook URL', 'Saved on MuviDB profile');
  for (const item of combinedWeb) {
    if (/facebook\.com\/|fb\.com\//i.test(String(item?.url || ''))) {
      registerFb(
        item.url,
        String(item.title || ctx.name),
        item?._engine === 'Exa' ? 'Exa web search' : 'Firecrawl web search',
      );
    }
  }
  if (Array.isArray(geminiParsed.facebook_candidates)) {
    for (const item of geminiParsed.facebook_candidates.slice(0, 5)) {
      registerFb(item?.url, String(item?.label || ctx.name), String(item?.reason || 'Gemini Grounding'));
    }
  }
  for (const src of geminiSources) {
    if (/facebook\.com\//i.test(src.url)) {
      registerFb(src.url, src.title, 'Grounded Google link');
    }
  }

  // Collect photo candidates (IG DP -> TMDB -> Wikipedia -> Firecrawl Images -> Gemini -> Current)
  const seenPhotoUrls = new Set<string>();
  const photoCandidates: Array<{
    url: string;
    label: string;
    sourceLabel: string;
    sourcePage: string | null;
    kind: 'instagram' | 'tmdb' | 'wikipedia' | 'web' | 'existing';
  }> = [];

  const addPhoto = (
    rawUrl: string | null | undefined,
    meta: { label: string; sourceLabel: string; sourcePage?: string | null; kind: 'instagram' | 'tmdb' | 'wikipedia' | 'web' | 'existing' },
  ) => {
    const url = cleanHttpUrl(rawUrl);
    if (!url || seenPhotoUrls.has(url)) return;
    seenPhotoUrls.add(url);
    photoCandidates.push({
      url,
      label: meta.label,
      sourceLabel: meta.sourceLabel,
      sourcePage: cleanHttpUrl(meta.sourcePage) || null,
      kind: meta.kind,
    });
  };

  for (const ig of instagramMatches) {
    if (ig.profilePictureUrl) {
      addPhoto(ig.profilePictureUrl, {
        label: ig.name ? `${ig.name} (@${ig.handle})` : `@${ig.handle}`,
        sourceLabel: 'Instagram Profile Pic',
        sourcePage: ig.url,
        kind: 'instagram',
      });
    }
  }

  if (tmdbRes?.images?.length) {
    for (const tmdbImg of tmdbRes.images) {
      addPhoto(tmdbImg, {
        label: tmdbRes.name,
        sourceLabel: 'TMDB Headshot',
        sourcePage: tmdbRes.url,
        kind: 'tmdb',
      });
    }
  }

  if (wikiRes?.imageUrl) {
    addPhoto(wikiRes.imageUrl, {
      label: wikiRes.title,
      sourceLabel: 'Wikipedia Portrait',
      sourcePage: wikiRes.url,
      kind: 'wikipedia',
    });
  }

  for (const img of fcImages.slice(0, 8)) {
    addPhoto(img?.imageUrl || img?.url, {
      label: String(img?.title || ctx.name),
      sourceLabel: 'Web Search Image',
      sourcePage: img?.url,
      kind: 'web',
    });
  }

  if (Array.isArray(geminiParsed.photo_candidates)) {
    for (const p of geminiParsed.photo_candidates.slice(0, 6)) {
      addPhoto(p?.url, {
        label: ctx.name,
        sourceLabel: String(p?.source_label || 'Web Image'),
        sourcePage: p?.source_page,
        kind: 'web',
      });
    }
  }

  if (ctx.photoUrl) {
    addPhoto(ctx.photoUrl, {
      label: ctx.name,
      sourceLabel: 'Current MuviDB Photo',
      kind: 'existing',
    });
  }

  const allSources: Array<{ title: string; url: string }> = [
    ...(wikiRes ? [{ title: `Wikipedia: ${wikiRes.title}`, url: wikiRes.url }] : []),
    ...(tmdbRes ? [{ title: `TMDB: ${tmdbRes.name}`, url: tmdbRes.url }] : []),
    ...exaUnique.slice(0, 5).map((e) => ({ title: `[Exa] ${e.title}`, url: e.url })),
    ...combinedWeb.slice(0, 6).map((w) => ({ title: String(w.title || w.url), url: String(w.url) })),
    ...geminiSources,
  ];
  const uniqueSources = [...new Map(allSources.map((s) => [s.url, s])).values()].slice(0, 10);

  return {
    person: {
      id: ctx.person?.id || null,
      name: ctx.name,
      slug: ctx.person?.slug || slugifyName(ctx.name),
      existingPhotoUrl: ctx.photoUrl,
      existingBio: ctx.currentBio,
      existingInstagramUrl: ctx.instagramUrl,
      existingFacebookUrl: ctx.facebookUrl,
    },
    creditsSummary: ctx.creditDetails.slice(0, 8),
    instagramMatches,
    facebookMatches: [...fbMap.values()].sort((a, b) => {
      const aScore = nameTokens.reduce((acc, tok) => acc + (`${a.url} ${a.label}`.toLowerCase().includes(tok) ? 1 : 0), 0);
      const bScore = nameTokens.reduce((acc, tok) => acc + (`${b.url} ${b.label}`.toLowerCase().includes(tok) ? 1 : 0), 0);
      return bScore - aScore;
    }),
    otherSocials: {
      twitter_url: cleanHttpUrl(geminiParsed.twitter_url),
      tiktok_url: cleanHttpUrl(geminiParsed.tiktok_url),
      youtube_url: cleanHttpUrl(geminiParsed.youtube_url),
    },
    photoCandidates,
    imdbBio,
    searchEnginesUsed,
    sources: uniqueSources,
    exaSources: exaUnique.slice(0, 6).map((item) => ({
      title: item.title,
      url: item.url,
      publishedDate: item.publishedDate,
      excerpt: formatExaExcerpt(item, 320),
    })),
    quickSearchLinks,
    groundingWarning: groundingError,
  };
}

export async function generatePersonImdbBio(input: {
  personId?: string;
  name?: string;
  knownFor?: string;
  nationality?: string;
  birthDate?: string;
  currentBio?: string;
  credits?: Array<{ title?: string; year?: string | number | null; role?: string | null; character_name?: string | null }>;
}) {
  const ctx = await fetchActorContext(input);

  // Pull real web biography facts (Exa + Firecrawl + Wikipedia + TMDB) before asking AI to write IMDb prose
  const [exaBioRes, fcBioRes, wikiRes, tmdbRes] = await Promise.all([
    hasExaKey()
      ? exaSearch({
          query: `"${ctx.name}" Nigerian Nollywood actor biography early life career awards`,
          numResults: 5,
          includeText: true,
          includeHighlights: true,
          maxCharacters: 2000,
        }).catch((err: any) => {
          console.warn('[actor_social_research] Exa bio lookup failed:', err?.message);
          return null;
        })
      : Promise.resolve(null),
    firecrawlSearchRaw({
      query: `"${ctx.name}" Nollywood actor biography early life career imdb wikipedia`,
      limit: 5,
      sources: ['web'],
    }),
    fetchWikipediaResearch(ctx.name),
    fetchTmdbResearch(ctx.name, ctx.tmdbId),
  ]);

  const exaResults = exaBioRes?.results || [];
  const fcWeb: any[] = fcBioRes?.data?.web || [];
  const firecrawlSnippets = [
    ...exaResults.slice(0, 4).map((item) => `[Exa: ${item.title}] (${item.url}): ${formatExaExcerpt(item, 500)}`),
    ...fcWeb
      .slice(0, 5)
      .map((item) => `[${item.title || item.url}] (${item.url}): ${item.description || item.markdown?.slice(0, 450) || ''}`),
  ].filter(Boolean);

  const prompt = buildWebGroundedBioPrompt(ctx, {
    wikiExtract: wikiRes?.extract,
    tmdbBio: tmdbRes?.biography,
    tmdbBirthDate: tmdbRes?.birthday,
    tmdbBirthplace: tmdbRes?.placeOfBirth,
    firecrawlSnippets,
  });

  const { text } = await generateAIContent(prompt);
  const parsed = parseJsonObject(text);
  const bio = String(parsed.bio || '').trim();
  if (!bio) throw new Error('Could not generate biography');

  const sources = [
    ...(wikiRes ? [{ title: `Wikipedia: ${wikiRes.title}`, url: wikiRes.url }] : []),
    ...(tmdbRes ? [{ title: `TMDB: ${tmdbRes.name}`, url: tmdbRes.url }] : []),
    ...exaResults.slice(0, 4).map((e) => ({ title: `[Exa] ${e.title}`, url: e.url })),
    ...fcWeb.slice(0, 4).map((w) => ({ title: String(w.title || w.url), url: String(w.url) })),
  ];

  return { bio, sources };
}

export async function fetchPersonInstagramPhotos(input: {
  handleOrUrl?: string;
  name?: string;
  limit?: number;
}) {
  const handle = normalizeInstagramHandle(input.handleOrUrl);
  if (!handle) {
    throw new Error('A valid Instagram handle or URL is required');
  }

  const accountMedia = await fetchInstagramAccountMedia(handle, input.limit || 12);
  if (!accountMedia) {
    return {
      handle,
      profile: null,
      photos: [],
      note: 'Instagram Business Discovery can only fetch posts for Business or Creator accounts (this may be a personal/private account).',
    };
  }

  const igUrl = `https://www.instagram.com/${accountMedia.profile.username}/`;
  const photos: Array<{
    url: string;
    label: string;
    sourceLabel: string;
    sourcePage: string | null;
    kind: 'instagram';
  }> = [];

  if (accountMedia.profile.profilePictureUrl) {
    photos.push({
      url: accountMedia.profile.profilePictureUrl,
      label: accountMedia.profile.name
        ? `${accountMedia.profile.name} (@${accountMedia.profile.username})`
        : `@${accountMedia.profile.username}`,
      sourceLabel: 'IG Profile Pic',
      sourcePage: igUrl,
      kind: 'instagram',
    });
  }

  for (const post of accountMedia.photos) {
    photos.push({
      url: post.imageUrl,
      label: post.caption || `@${accountMedia.profile.username}`,
      sourceLabel: post.mediaType === 'VIDEO' ? 'IG Reel Frame' : 'IG Feed Post',
      sourcePage: post.permalink || igUrl,
      kind: 'instagram',
    });
  }

  return {
    handle: accountMedia.profile.username,
    profile: accountMedia.profile,
    photos,
    note: photos.length === 0 ? 'No public posts found on this Instagram account.' : null,
  };
}

export async function mirrorPersonPhoto(input: {
  imageUrl?: string;
  personId?: string;
  name?: string;
}) {
  const rawUrl = cleanHttpUrl(input.imageUrl);
  if (!rawUrl) {
    throw new Error('A valid http/https image URL is required');
  }
  if (isOwnUrl(rawUrl)) {
    return { photoUrl: rawUrl, mirrored: false };
  }

  await resolveImageTarget(new URL(rawUrl));

  const fileSlug = `${slugifyName(input.name || 'person')}-${Date.now()}.jpg`;
  const mirroredUrl = await mirrorImageToStorage(rawUrl, 'people', fileSlug);
  if (!mirroredUrl) {
    throw new Error('Could not download that image (the source blocked access or it is not a valid image). Try downloading it and using Upload Saved File.');
  }
  return { photoUrl: mirroredUrl, mirrored: true };
}
