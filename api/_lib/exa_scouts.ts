import { generateAIContent, parseJSON } from './ai_service.js';
import { exaSearch, formatExaExcerpt, hasExaKey, type ExaSearchResult } from './exa.js';
import { supabase } from './supabase.js';

export type MediaScoutFocus = 'plays' | 'box_office' | 'editorial';

const VALID_DISCIPLINES = new Set(['acting', 'crew', 'mixed', 'training', 'grant', 'festival']);
const VALID_CATEGORIES = new Set([
  'casting_call',
  'crew_job',
  'voice_over',
  'commercial',
  'theatre',
  'collaboration',
  'internship',
  'workshop',
  'fellowship',
  'grant',
  'festival',
]);

function slugify(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'opportunity';
}

function normalizeTitleKey(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sanitizeHttpUrl(raw: any): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  return /^https?:\/\//i.test(s) ? s : null;
}

function clampDiscipline(raw: any): string {
  const v = String(raw || '').trim().toLowerCase();
  return VALID_DISCIPLINES.has(v) ? v : 'acting';
}

function clampCategory(raw: any): string {
  const v = String(raw || '').trim().toLowerCase();
  return VALID_CATEGORIES.has(v) ? v : 'casting_call';
}

function buildExaDocsPromptBlock(results: ExaSearchResult[]): string {
  return results
    .map((r, i) => {
      const body = (r.text || formatExaExcerpt(r, 1200)).slice(0, 2200);
      return `[DOC ${i + 1}]
TITLE: ${r.title}
URL: ${r.url}
PUBLISHED: ${r.publishedDate || 'unknown'}
HIGHLIGHTS: ${r.highlights.join(' | ') || 'none'}
TEXT:
${body}`;
    })
    .join('\n\n---\n\n');
}

/**
 * Scout casting calls, crew jobs, labs, fellowships, and film grants using Exa,
 * then stage valid matches STRICTLY as unpublished pending_review drafts in marketplace_opportunities.
 */
export async function scoutCastingCallsWithExa(input: {
  query?: string;
  limit?: number;
  userId?: string | null;
}) {
  if (!hasExaKey()) {
    throw new Error('EXA_API_KEY is not configured');
  }

  const effectiveQuery =
    String(input.query || '').trim() ||
    'Nigeria Nollywood African film casting call audition OR film grant fellowship lab 2026';
  const numResults = Math.min(Math.max(Number(input.limit || 8), 1), 15);

  const searchRes = await exaSearch({
    query: effectiveQuery,
    numResults,
    includeText: true,
    includeHighlights: true,
    maxCharacters: 3000,
    livecrawl: 'fallback',
  });

  if (searchRes.results.length === 0) {
    return {
      scoutedCount: 0,
      insertedCount: 0,
      skippedDuplicates: 0,
      searchQuery: effectiveQuery,
      items: [],
      sources: [],
    };
  }

  const byUrl = new Map<string, ExaSearchResult>();
  for (const r of searchRes.results) {
    byUrl.set(r.url, r);
  }

  const prompt = `You are a MuviDB Casting & Film Industry Research Editor reviewing Exa web search results.
Extract ONLY genuine, actionable casting calls, auditions, crew jobs, film grants, fellowships, labs, workshops, or festival open calls relevant to Nigeria / Africa / Nollywood / theatre.

UNTRUSTED DATA RULE:
Only extract opportunities explicitly described in the documents below. Every item MUST cite its exact document URL from the list below. Skip listicles, closed opportunities clearly from prior years, spam, or vague gossip.

DOCUMENTS:
${buildExaDocsPromptBlock(searchRes.results)}

Return STRICT JSON only:
{
  "opportunities": [
    {
      "title": "Concise clear listing title",
      "discipline": "acting|crew|mixed|training|grant|festival",
      "category": "casting_call|crew_job|voice_over|commercial|theatre|collaboration|internship|workshop|fellowship|grant|festival",
      "company_name": "Studio/organization name or null",
      "production_title": "Project/festival name or null",
      "city": "Lagos, Abuja, etc. or null",
      "country": "Nigeria or specific country",
      "description": "2-4 factual sentences summarizing eligibility, roles, or grant details strictly from the doc.",
      "application_deadline": "YYYY-MM-DD or null if unclear",
      "audition_dates": "Text date summary or null",
      "external_apply_url": "https://... or null",
      "apply_email": "email@example.com or null",
      "source_url": "MUST match an exact URL from DOC 1..N",
      "evidence_quote": "1 verbatim quote from the document proving this opportunity exists"
    }
  ]
}`;

  const { text } = await generateAIContent(prompt);
  const parsed = parseJSON(text) || {};
  const candidates: any[] = Array.isArray(parsed?.opportunities) ? parsed.opportunities : [];

  // Load recent existing source_urls and titles to avoid inserting duplicates
  const { data: existingRows } = await supabase
    .from('marketplace_opportunities')
    .select('id, title, source_url')
    .order('created_at', { ascending: false })
    .limit(400);

  const existingUrls = new Set(
    (existingRows || [])
      .map((r: any) => String(r.source_url || '').trim().toLowerCase())
      .filter(Boolean),
  );
  const existingTitles = new Set(
    (existingRows || [])
      .map((r: any) => normalizeTitleKey(r.title))
      .filter(Boolean),
  );

  const insertedItems: any[] = [];
  let skippedDuplicates = 0;

  for (const item of candidates) {
    const title = String(item?.title || '').trim();
    const sourceUrl = sanitizeHttpUrl(item?.source_url);
    if (!title || !sourceUrl || !byUrl.has(sourceUrl)) continue;

    const titleKey = normalizeTitleKey(title);
    if (existingUrls.has(sourceUrl.toLowerCase()) || existingTitles.has(titleKey)) {
      skippedDuplicates += 1;
      continue;
    }

    const doc = byUrl.get(sourceUrl)!;
    const applyEmail = String(item?.apply_email || '').trim() || null;
    const applyUrl = sanitizeHttpUrl(item?.external_apply_url) || sourceUrl;
    const evidenceQuote = String(item?.evidence_quote || '').trim() || formatExaExcerpt(doc, 240);
    const originalText = [
      `Exa Scout Query: ${effectiveQuery}`,
      doc.publishedDate ? `Published: ${doc.publishedDate}` : null,
      evidenceQuote ? `Evidence Quote: "${evidenceQuote}"` : null,
      `Source Excerpt: ${formatExaExcerpt(doc, 550)}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    let deadlineIso: string | null = null;
    if (item?.application_deadline && /^\d{4}-\d{2}-\d{2}/.test(String(item.application_deadline).trim())) {
      const parsedDate = new Date(String(item.application_deadline).trim());
      if (!Number.isNaN(parsedDate.getTime())) {
        deadlineIso = parsedDate.toISOString();
      }
    }

    const uniqueSuffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const slug = `${slugify(title)}-${uniqueSuffix}`;

    const insertPayload = {
      slug,
      title: title.slice(0, 180),
      discipline: clampDiscipline(item?.discipline),
      category: clampCategory(item?.category),
      source_type: 'external',
      source_url: sourceUrl,
      source_platform: 'exa',
      original_text: originalText,
      description: String(item?.description || '').trim() || formatExaExcerpt(doc, 320),
      production_title: String(item?.production_title || '').trim() || null,
      company_name: String(item?.company_name || '').trim() || null,
      recruiter_name: String(item?.company_name || '').trim() || 'External Source (Exa)',
      created_by: input.userId || null,
      country: String(item?.country || '').trim() || 'Nigeria',
      city: String(item?.city || '').trim() || null,
      work_arrangement: 'on_location',
      compensation_type: 'undisclosed',
      application_deadline: deadlineIso,
      audition_dates: String(item?.audition_dates || '').trim() || null,
      application_method: applyEmail && !sanitizeHttpUrl(item?.external_apply_url) ? 'email' : 'external_url',
      external_apply_url: applyUrl,
      apply_email: applyEmail,
      is_verified: false,
      moderation_status: 'pending_review',
      status: 'draft',
      published_at: null,
    };

    const { data: inserted, error } = await supabase
      .from('marketplace_opportunities')
      .insert(insertPayload)
      .select('id, slug, title, discipline, category, source_url, source_platform, status, moderation_status')
      .single();

    if (error) {
      console.warn('[exa_scouts] Failed to stage casting draft:', error.message);
      continue;
    }

    existingUrls.add(sourceUrl.toLowerCase());
    existingTitles.add(titleKey);
    insertedItems.push(inserted);
  }

  return {
    scoutedCount: candidates.length,
    insertedCount: insertedItems.length,
    skippedDuplicates,
    searchQuery: effectiveQuery,
    items: insertedItems,
    sources: searchRes.results.map((r) => ({
      title: r.title,
      url: r.url,
      publishedDate: r.publishedDate,
      excerpt: formatExaExcerpt(r, 260),
    })),
  };
}

/**
 * Search Stage Plays, Box Office Reports, or Editorial News via Exa into STAGED REVIEW cards ONLY.
 * Never writes anything to plays/films tables — admins inspect citations and manually load into forms.
 */
export async function scoutMediaWithExa(input: {
  focus?: MediaScoutFocus;
  query?: string;
  limit?: number;
}) {
  if (!hasExaKey()) {
    throw new Error('EXA_API_KEY is not configured');
  }

  const focus: MediaScoutFocus =
    input.focus === 'box_office' || input.focus === 'editorial' ? input.focus : 'plays';

  const defaultQueries: Record<MediaScoutFocus, string> = {
    plays: 'Nigeria Lagos Abuja stage play theatre production premiere 2025 2026 Terra Kulture Muson National Theatre',
    box_office: 'Nollywood Nigerian box office gross weekend CEAN FilmOne cinema 2025 2026',
    editorial: 'Nollywood Nigerian cinema film premiere review festival AMVCA AFRIFF 2025 2026',
  };

  const effectiveQuery = String(input.query || '').trim() || defaultQueries[focus];
  const numResults = Math.min(Math.max(Number(input.limit || 8), 1), 15);

  const searchRes = await exaSearch({
    query: effectiveQuery,
    numResults,
    includeText: true,
    includeHighlights: true,
    maxCharacters: 2800,
    livecrawl: 'fallback',
  });

  if (searchRes.results.length === 0) {
    return { focus, searchQuery: effectiveQuery, candidates: [], sources: [] };
  }

  const byUrl = new Map<string, ExaSearchResult>();
  for (const r of searchRes.results) byUrl.set(r.url, r);

  const prompt =
    focus === 'plays'
      ? `Extract genuine Nigerian / African STAGE PLAYS or THEATRE PRODUCTIONS from these Exa documents.
DOCUMENTS:
${buildExaDocsPromptBlock(searchRes.results)}

Return STRICT JSON only:
{
  "items": [
    {
      "title": "Play title",
      "venue": "Theatre / venue name or null",
      "city": "Lagos / Abuja / London / etc.",
      "year": 2026,
      "dates": "Performance run dates or null",
      "director": "Director name or null",
      "playwright": "Writer/playwright or null",
      "company": "Production house/theatre troupe or null",
      "cast_names": ["Actor 1", "Actor 2"],
      "synopsis": "Concise factual 1-3 sentence synopsis from doc",
      "ticket_url": "https://... or null",
      "source_url": "MUST match exact URL from DOC 1..N",
      "evidence_quote": "1 verbatim quote from the doc"
    }
  ]
}`
      : `Extract concrete Nigerian / Nollywood ${focus === 'box_office' ? 'BOX OFFICE reports, film grosses, and theatrical numbers' : 'FILM / EDITORIAL news, premieres, and critic highlights'} from these Exa documents.
DOCUMENTS:
${buildExaDocsPromptBlock(searchRes.results)}

Return STRICT JSON only:
{
  "items": [
    {
      "title": "Film title or concise headline",
      "film_title": "Specific film title if centered on a film, or null",
      "year": 2026,
      "summary": "Factual 2-3 sentence summary strictly grounded in the doc",
      "key_facts": ["Fact 1 (figures/dates/platform)", "Fact 2"],
      "source_url": "MUST match exact URL from DOC 1..N",
      "evidence_quote": "1 verbatim quote from the doc"
    }
  ]
}`;

  const { text } = await generateAIContent(prompt);
  const parsed = parseJSON(text) || {};
  const rawItems: any[] = Array.isArray(parsed?.items) ? parsed.items : [];

  // Duplicate check against MuviDB plays and films (read-only!)
  const [{ data: existingPlays }, { data: existingFilms }] = await Promise.all([
    supabase.from('plays').select('id, title, slug, year').limit(500),
    supabase.from('films').select('id, title, slug, year').limit(800),
  ]);

  const playMap = new Map<string, any>();
  for (const p of existingPlays || []) {
    const k = normalizeTitleKey(p.title);
    if (k && !playMap.has(k)) playMap.set(k, p);
  }
  const filmMap = new Map<string, any>();
  for (const f of existingFilms || []) {
    const k = normalizeTitleKey(f.title);
    if (k && !filmMap.has(k)) filmMap.set(k, f);
  }

  const candidates = rawItems
    .map((item, idx) => {
      const sourceUrl = sanitizeHttpUrl(item?.source_url);
      if (!sourceUrl || !byUrl.has(sourceUrl)) return null;
      const doc = byUrl.get(sourceUrl)!;
      const title = String(item?.title || '').trim();
      if (!title) return null;

      const lookupKey = normalizeTitleKey(item?.film_title || title);
      const matchedPlay = focus === 'plays' ? playMap.get(lookupKey) || null : null;
      const matchedFilm = focus !== 'plays' ? filmMap.get(lookupKey) || null : null;
      const existingMatch = matchedPlay || matchedFilm;

      return {
        id: `exa-${focus}-${idx}-${Date.now().toString(36)}`,
        focus,
        title,
        filmTitle: item?.film_title ? String(item.film_title).trim() : null,
        venue: item?.venue ? String(item.venue).trim() : null,
        city: item?.city ? String(item.city).trim() : null,
        year: Number(item?.year) || new Date().getFullYear(),
        dates: item?.dates ? String(item.dates).trim() : null,
        director: item?.director ? String(item.director).trim() : null,
        playwright: item?.playwright ? String(item.playwright).trim() : null,
        company: item?.company ? String(item.company).trim() : null,
        castNames: Array.isArray(item?.cast_names) ? item.cast_names.map((n: any) => String(n).trim()).filter(Boolean) : [],
        synopsis: String(item?.synopsis || item?.summary || '').trim() || formatExaExcerpt(doc, 260),
        keyFacts: Array.isArray(item?.key_facts) ? item.key_facts.map((k: any) => String(k).trim()).filter(Boolean) : [],
        ticketUrl: sanitizeHttpUrl(item?.ticket_url),
        sourceUrl,
        sourceTitle: doc.title,
        publishedDate: doc.publishedDate,
        evidenceQuote: String(item?.evidence_quote || '').trim() || formatExaExcerpt(doc, 240),
        evidenceExcerpt: formatExaExcerpt(doc, 380),
        alreadyInDb: Boolean(existingMatch),
        existingRecord: existingMatch
          ? { id: existingMatch.id, title: existingMatch.title, slug: existingMatch.slug, year: existingMatch.year }
          : null,
      };
    })
    .filter(Boolean);

  return {
    focus,
    searchQuery: effectiveQuery,
    candidates,
    sources: searchRes.results.map((r) => ({
      title: r.title,
      url: r.url,
      publishedDate: r.publishedDate,
      excerpt: formatExaExcerpt(r, 260),
    })),
  };
}

/**
 * Read-only editorial fact finder for Social Studio & editorial review:
 * returns cited Exa quotes + clickable URLs without mutating any DB state.
 */
export async function researchEditorialFactsWithExa(input: {
  topic?: string;
  entityName?: string;
  entityType?: string;
  numResults?: number;
}) {
  if (!hasExaKey()) {
    throw new Error('EXA_API_KEY is not configured');
  }

  const parts = [
    String(input.entityName || '').trim(),
    String(input.topic || '').trim(),
    'Nigeria Nollywood',
  ].filter(Boolean);
  const query = parts.join(' ').trim();
  if (!query) {
    throw new Error('Provide an entityName or topic to research with Exa');
  }

  const searchRes = await exaSearch({
    query,
    numResults: Math.min(Math.max(Number(input.numResults || 5), 1), 10),
    includeText: true,
    includeHighlights: true,
    maxCharacters: 2200,
  });

  if (searchRes.results.length === 0) {
    return { query, facts: [], sources: [] };
  }

  const byUrl = new Map<string, ExaSearchResult>();
  for (const r of searchRes.results) byUrl.set(r.url, r);

  const prompt = `Summarize verified, quotable editorial facts (critics, box office, milestones, awards, streaming platform, theatre dates) strictly from these Exa search results for "${input.entityName || input.topic}" (${input.entityType || 'cinema'}).
DOCUMENTS:
${buildExaDocsPromptBlock(searchRes.results)}

Return STRICT JSON only:
{
  "facts": [
    {
      "claim": "Crisp verified factual sentence suitable for editorial review",
      "quote": "Short verbatim excerpt from the source",
      "source_url": "MUST match exact URL from DOC 1..N"
    }
  ]
}`;

  const { text } = await generateAIContent(prompt);
  const parsed = parseJSON(text) || {};
  const facts = (Array.isArray(parsed?.facts) ? parsed.facts : [])
    .map((f: any) => {
      const url = sanitizeHttpUrl(f?.source_url);
      if (!url || !byUrl.has(url)) return null;
      const doc = byUrl.get(url)!;
      return {
        claim: String(f?.claim || '').trim(),
        quote: String(f?.quote || '').trim() || formatExaExcerpt(doc, 180),
        sourceUrl: url,
        sourceTitle: doc.title,
        publishedDate: doc.publishedDate,
      };
    })
    .filter((f: any) => f && f.claim);

  return {
    query,
    facts,
    sources: searchRes.results.map((r) => ({
      title: r.title,
      url: r.url,
      publishedDate: r.publishedDate,
      excerpt: formatExaExcerpt(r, 260),
    })),
  };
}
