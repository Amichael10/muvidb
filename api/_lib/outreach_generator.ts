import { supabase as serviceSupabase } from './supabase.js';
import { generateAIContent } from './ai_service.js';

export interface OutreachCandidate {
  id: string;
  person_id: string;
  name: string;
  gender?: string | null;
  nationality?: string | null;
  instagram_url: string;
  instagram_handle: string;
  known_for_department: string;
  film_count: number;
  highlight_films: string[];
  profile_url: string;
  claim_url: string;
  message: string;
  status: 'pending' | 'queued' | 'sent' | 'replied' | 'skipped';
  contacted_at?: string | null;
  created_at?: string;
}

/**
 * Extract clean Instagram handle from URL or raw handle string
 */
export function extractInstagramHandle(urlOrHandle: string): string {
  if (!urlOrHandle) return '';
  let clean = urlOrHandle.trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!clean) return '';

  const igIndex = clean.toLowerCase().indexOf('instagram.com/');
  if (igIndex !== -1) {
    clean = clean.substring(igIndex + 'instagram.com/'.length);
  }

  const segments = clean.split('/').map((s) => s.trim()).filter(Boolean);
  let candidate = segments[0] || '';
  candidate = candidate.replace(/^@/, '').trim();

  const reserved = ['p', 'reel', 'reels', 'stories', 'explore', 'direct', 'accounts'];
  if (reserved.includes(candidate.toLowerCase()) && segments[1]) {
    candidate = segments[1].replace(/^@/, '').trim();
  }

  if (
    /^[a-zA-Z0-9._]{1,30}$/.test(candidate) &&
    candidate.toLowerCase() !== 'instagram.com' &&
    !candidate.startsWith('http')
  ) {
    return `@${candidate}`;
  }
  return '';
}

/**
 * Fetch top 1-2 film titles a person has credits for
 */
export async function getHighlightFilms(personId: string): Promise<string[]> {
  const { data: credits, error } = await serviceSupabase
    .from('credits')
    .select('film_id, role, films(id, title, year)')
    .eq('person_id', personId)
    .limit(4);

  if (error || !credits || credits.length === 0) return [];

  const titles: string[] = [];
  for (const c of credits) {
    const film = c.films as any;
    if (film?.title && !titles.includes(film.title)) {
      titles.push(film.title);
      if (titles.length >= 2) break;
    }
  }
  return titles;
}

export function honorificFromGender(gender?: string | null): 'Sir' | 'Ma' | 'Sir/Ma' {
  const g = String(gender || '').trim().toLowerCase();
  if (g === 'male' || g === 'm') return 'Sir';
  if (g === 'female' || g === 'f') return 'Ma';
  return 'Sir/Ma';
}

export function industryLabelFromNationality(nationality?: string | null): string {
  const nat = String(nationality || '').trim();
  if (!nat || /niger/i.test(nat)) return 'Nollywood';
  return nat;
}

/**
 * Generate a personalized, human-feeling Instagram DM
 */
export async function generatePersonalizedPitch(params: {
  name: string;
  gender?: string | null;
  nationality?: string | null;
  department?: string | null;
  highlightFilms: string[];
  profileUrl: string;
  claimUrl: string;
}): Promise<string> {
  const { name, highlightFilms, profileUrl } = params;
  const honorific = honorificFromGender(params.gender);
  const industry = industryLabelFromNationality(params.nationality);
  const creditsClause = highlightFilms.length > 0
    ? ` featuring credits including ${highlightFilms.map(f => f.trim()).join(' and ')}`
    : '';
  const filmMention = highlightFilms.length > 0
    ? highlightFilms.map(f => f.trim()).join(' and ')
    : `${industry} projects`;

  const prompt = `You are writing a short, warm, respectful Instagram DM to a ${industry} / African cinema talent on behalf of Team MuviDB (always speak as "we", never "I").

Recipient Full Name: ${name}
Preferred Respectful Greeting: Good day ${honorific},
Cinema / Industry Context: ${industry} and African cinema
Department / Craft: ${params.department || 'Film & Theatre'}
Highlighted Real Credits: ${filmMention}
Official MuviDB Profile URL: ${profileUrl}

Strict rules:
- Always open with "Good day ${honorific}," (do NOT address them by first name or say "Hey").
- Keep it warm, polite, genuine, and concise (4 short paragraphs max, similar in tone to the reference below).
- Refer to "${industry} and African cinema" (never label a non-Nigerian talent as Nollywood if their context is not Nollywood).
- NEVER say "see card attached", "attached here", or mention a Spotlight Share Card — do NOT reference attachments.
- NEVER use markdown formatting (such as *italics* or **bold**) anywhere in the DM — plain text only.
- NEVER tell them to reply with their email address or tell them to search Google instead of using their profile link.
- Express genuine appreciation for their contributions to ${industry} and African cinema.
- Mention 1-2 of their real film/stage credits (${filmMention}) naturally when provided.
- Warmly invite them to review their credits and claim their profile at ${profileUrl} whenever convenient.

Reference template (match this warmth, clarity, and rhythm — vary wording slightly so every DM feels human and personal):
"Good day ${honorific},

Greetings from all of us at MuviDB. We hope you're doing well.

We genuinely appreciate your contributions to ${industry} and African cinema. As part of our work to archive and celebrate the industry's talent, we've put together a dedicated filmography profile for you on MuviDB${creditsClause}.

Whenever you have a moment, we'd love to invite you to review your credits and claim your profile here: ${profileUrl}

Warm regards,
Team MuviDB"

Output ONLY the final message text. Do not wrap in extra quotes.`;

  try {
    const aiResponse = await generateAIContent(prompt);
    const rawText = (aiResponse as any)?.text || (typeof aiResponse === 'string' ? aiResponse : '');
    let message = rawText.trim().replace(/^["']|["']$/g, '');
    if (!message || message.length < 20) {
      throw new Error('AI generated empty response');
    }
    return message;
  } catch (err) {
    return `Good day ${honorific},\n\nGreetings from all of us at MuviDB. We hope you're doing well.\n\nWe genuinely appreciate your contributions to ${industry} and African cinema. As part of our work to archive and celebrate the industry's talent, we've put together a dedicated filmography profile for you on MuviDB${creditsClause}.\n\nWhenever you have a moment, we'd love to invite you to review your credits and claim your profile here: ${profileUrl}\n\nWarm regards,\nTeam MuviDB`;
  }
}

export interface OutreachEligibilityResult {
  eligible: boolean;
  reason?: string;
}

const NON_FILM_HONORIFIC_RE =
  /^(?:prof\.?|professor|dr\.?|doctor|pastor|evang\.?|evangelist|rev\.?|reverend|bishop|archbishop|apostle|imam|sheikh|justice|judge|hon\.?|sen\.?|senator|gov\.?|governor|hrh)\b/i;

const NON_FILM_DEPARTMENT_RE =
  /\b(?:dancer|choreographer|musician|singer|athlete|footballer|politician|academic|professor|doctor|medical|clergy|pastor|journalist|radio|presenter|chef|model|influencer)\b/i;

const FILM_IDENTITY_RE =
  /\b(?:actor|actress|filmmaker|film\s+director|movie\s+director|screenwriter|scriptwriter|cinematographer|film\s+producer|nollywood\s+(?:actor|actress|director|producer|star|filmmaker)|theatre\s+(?:actor|actress|director|playwright)|stunt\s+performer)\b/i;

const NON_FILM_BIO_PROFESSION_RE =
  /\b(?:dancer|choreographer|dance\s+instructor|fitness\s+coach|professor|lecturer|academic|vice[\s-]chancellor|medical\s+doctor|physician|surgeon|cardiologist|dentist|pharmacist|pastor|cleric|bishop|evangelist|imam|footballer|soccer\s+player|boxer|athlete|olympian|politician|governor|senator|commissioner|minister|monarch|traditional\s+ruler|lawyer|barrister|judge|journalist|news\s+anchor|broadcaster|on-air\s+personality|oap|chef|restaurateur|musician|afrobeats\s+artist|singer|rapper|disc\s+jockey)\b/i;

const CAMEO_ONLY_RE = /\b(?:cameo|one-time|guest\s+appearance|special\s+appearance)\b/i;

/**
 * Determines whether a person profile represents an active film/theatre practitioner
 * rather than an outside public figure (professor, doctor, dancer, cleric, politician, etc.)
 * with a one-off cameo or credit.
 */
export function evaluateOutreachEligibility(
  person: {
    name?: string | null;
    bio?: string | null;
    known_for_department?: string | null;
    film_count?: number | null;
    outreach_excluded?: boolean | null;
  },
  options: { minFilms?: number } = {},
): OutreachEligibilityResult {
  if (person?.outreach_excluded) {
    return { eligible: false, reason: 'Excluded from outreach' };
  }

  const minFilms = options.minFilms ?? 2;
  const filmCount = Number(person?.film_count || 0);
  if (filmCount < minFilms) {
    return { eligible: false, reason: `Only ${filmCount} film credit(s); minimum is ${minFilms}` };
  }

  const name = String(person?.name || '').trim();
  if (NON_FILM_HONORIFIC_RE.test(name) && filmCount < 5) {
    return { eligible: false, reason: 'Honorific title with fewer than 5 film credits' };
  }

  const dept = String(person?.known_for_department || '').trim();
  if (dept && NON_FILM_DEPARTMENT_RE.test(dept) && filmCount < 4) {
    return { eligible: false, reason: `Primary department "${dept}" is outside film/theatre` };
  }

  const bio = String(person?.bio || '').trim();
  if (bio) {
    const leadSentence = bio.split(/(?<=[.!?])\s+/)[0]?.slice(0, 280) || bio.slice(0, 280);
    const hasFilmIdentity = FILM_IDENTITY_RE.test(leadSentence);
    const hasNonFilmProfession = NON_FILM_BIO_PROFESSION_RE.test(leadSentence);
    if (hasNonFilmProfession && !hasFilmIdentity && filmCount < 5) {
      return { eligible: false, reason: 'Lead bio describes a non-film profession' };
    }
    if (filmCount <= 2 && CAMEO_ONLY_RE.test(bio) && !hasFilmIdentity) {
      return { eligible: false, reason: 'Appears to be a cameo / one-time guest appearance' };
    }
  }

  return { eligible: true };
}

export interface FetchCandidatesOptions {
  limit?: number;
  offset?: number;
  minFilms?: number;
  maxFilms?: number;
  craft?: string | null;
}

/**
 * Build candidate list from DB with optional film count and craft filters
 */
export async function fetchOutreachCandidates(options?: FetchCandidatesOptions | number): Promise<OutreachCandidate[]> {
  const opts: FetchCandidatesOptions = typeof options === 'number' ? { limit: options } : (options || {});
  const limit = opts.limit ?? 25;
  const offset = opts.offset ?? 0;
  const minFilms = opts.minFilms ?? 2;
  const maxFilms = opts.maxFilms ?? 10;
  const craft = opts.craft && opts.craft !== 'all' ? opts.craft.trim() : null;

  // 1. Fetch Nigerian people with instagram_url who haven't been claimed or excluded
  let query = serviceSupabase
    .from('people')
    .select('id, name, slug, bio, outreach_excluded, instagram_url, known_for_department, film_count, claimed_by, nationality, gender')
    .not('instagram_url', 'is', null)
    .neq('instagram_url', '')
    .neq('outreach_excluded', true)
    .is('claimed_by', null)
    .ilike('nationality', '%niger%')
    .gte('film_count', minFilms);

  if (maxFilms) {
    query = query.lte('film_count', maxFilms);
  }
  if (craft) {
    query = query.ilike('known_for_department', `%${craft}%`);
  }

  const { data: people, error } = await query
    .order('film_count', { ascending: true })
    .range(offset, offset + limit * 8 - 1);

  if (error || !people) {
    console.error('Error fetching outreach candidates:', error);
    return [];
  }

  // 2. Fetch existing outreach statuses from artist_outreach
  const personIds = people.map(p => p.id);
  const { data: existingRecords } = await serviceSupabase
    .from('artist_outreach')
    .select('person_id, status, last_message, contacted_at, created_at')
    .in('person_id', personIds);

  const existingMap = new Map((existingRecords || []).map(r => [r.person_id, r]));

  // 3. Filter out already sent/skipped and one-timers/non-film professions
  const candidates: OutreachCandidate[] = [];

  for (const p of people) {
    const existing = existingMap.get(p.id);
    if (existing && (existing.status === 'sent' || existing.status === 'skipped' || existing.status === 'replied')) {
      continue;
    }

    const eligibility = evaluateOutreachEligibility(p, { minFilms });
    if (!eligibility.eligible) {
      continue;
    }

    const igHandle = extractInstagramHandle(p.instagram_url);
    if (!igHandle || igHandle === '@') continue;

    const personSlug = p.slug || p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const profileUrl = `https://muvidb.com/people/${personSlug}`;
    const claimUrl = `https://muvidb.com/claim?person=${encodeURIComponent(personSlug)}`;

    candidates.push({
      id: p.id,
      person_id: p.id,
      name: p.name,
      gender: p.gender || null,
      nationality: p.nationality || null,
      instagram_url: p.instagram_url,
      instagram_handle: igHandle,
      known_for_department: p.known_for_department || 'Crew / Actor',
      film_count: p.film_count || 0,
      highlight_films: [],
      profile_url: profileUrl,
      claim_url: claimUrl,
      message: existing?.last_message || '',
      status: (existing?.status as any) || 'pending',
      contacted_at: existing?.contacted_at || null,
      created_at: existing?.created_at || new Date().toISOString(),
    });

    if (candidates.length >= limit) break;
  }

  return candidates;
}

/**
 * Generate queue batch with personalized AI messages and store in DB
 */
export async function generateQueueBatch(options?: FetchCandidatesOptions | number): Promise<{ queued: number; candidates: OutreachCandidate[] }> {
  const candidates = await fetchOutreachCandidates(options);
  const results: OutreachCandidate[] = [];

  for (const candidate of candidates) {
    // 1. Fetch highlight films
    const highlightFilms = await getHighlightFilms(candidate.person_id);
    candidate.highlight_films = highlightFilms;

    // 2. Generate personalized AI pitch if not already generated
    if (!candidate.message || candidate.status === 'pending') {
      const pitch = await generatePersonalizedPitch({
        name: candidate.name,
        gender: candidate.gender,
        nationality: candidate.nationality,
        department: candidate.known_for_department,
        highlightFilms,
        profileUrl: candidate.profile_url,
        claimUrl: candidate.claim_url,
      });
      candidate.message = pitch;
    }

    candidate.status = 'queued';

    // 3. Upsert into artist_outreach table
    await serviceSupabase
      .from('artist_outreach')
      .upsert({
        person_id: candidate.person_id,
        status: 'queued',
        last_message: candidate.message,
        notes: `Target: ${candidate.known_for_department} (${candidate.film_count} credits)`,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'person_id' });

    results.push(candidate);
  }

  return { queued: results.length, candidates: results };
}
