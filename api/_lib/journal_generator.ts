import { supabase } from './supabase.js';
import { generateAIContent, parseJSON } from './ai_service.js';
import { sendTelegramMessage } from './telegram.js';

export type JournalCategory =
  | 'box_office'
  | 'streaming'
  | 'cinema'
  | 'spotlight'
  | 'stage'
  | 'news';

export interface JournalAngle {
  key: string;
  label: string;
  voiceBrief: string;
  structureHint: string;
  analogyPrompt: string;
}

export const JOURNAL_ANGLES: JournalAngle[] = [
  {
    key: 'stadium_match_report',
    label: 'Match Report Energy',
    voiceBrief:
      'Write with the sharp, observant rhythm of a seasoned football commentator breaking down a big derby — brisk sentences, tension, momentum shifts, who pressed early and who held their nerve.',
    structureHint:
      'Open mid-action on the biggest result or mover, then weave through the challengers and finish with what next weekend looks like.',
    analogyPrompt:
      'Use one vivid sports or stadium analogy (e.g., midfield control, injury-time winner, league table climb) to explain why a title or trend stands out.',
  },
  {
    key: 'street_corner_chat',
    label: 'Lagos Café Conversation',
    voiceBrief:
      'Sound like two film-obsessed friends catching up over suya or coffee — candid, witty, grounded in everyday Nigerian observation, zero corporate stiffness.',
    structureHint:
      'Open with a relatable question or observation people actually argue about, unpack the evidence smoothly, and end with a memorable takeaway.',
    analogyPrompt:
      'Use one grounded everyday analogy (traffic, market bargaining, neighbourhood gist, party jollof) that makes the film news click instantly.',
  },
  {
    key: 'kitchen_table_analogy',
    label: 'Everyday Analogy Explainer',
    voiceBrief:
      'Warm, lucid, human journalism that translates industry patterns into pictures anyone can feel — like a smart columnist explaining cinema to a curious cousin.',
    structureHint:
      'Anchor the whole piece around one unexpected central metaphor introduced early and echoed gently at the close.',
    analogyPrompt:
      'Use a fresh domestic or craft analogy (tailoring agbada, cooking Sunday stew, running a corner shop, tuning a band) — make it specific and vivid, never cliché.',
  },
  {
    key: 'business_case_study',
    label: 'Film Business Breakdown',
    voiceBrief:
      'Crisp, curious trade reporter tone — think Variety meets an insider Lagos producer memo. Clear-eyed about screens, windows, and audience pull without drowning in jargon.',
    structureHint:
      'Pose the central strategic puzzle first, lay out the real database numbers as clues, then point out the lesson for filmmakers and exhibitors.',
    analogyPrompt:
      'Compare a release window or audience pattern to a tangible real-world business trade-off (pop-up stall vs flagship shop, album drop vs live tour).',
  },
  {
    key: 'behind_the_curtain',
    label: 'Craft & People Lens',
    voiceBrief:
      'Intimate, appreciative editorial writing focused on the actors, directors, and stage ensembles whose quiet consistency builds an industry.',
    structureHint:
      'Zoom in on a single human detail or career arc before panning out to the wider body of work and what viewers should revisit.',
    analogyPrompt:
      'Use a craftsmanship metaphor (architecture, drumming, tailoring, rehearsal room) to illustrate why the featured body of work endures.',
  },
  {
    key: 'weekend_planner',
    label: 'Opinionated Weekend Guide',
    voiceBrief:
      'Decisive, generous cultural curator who helps a tired Friday-evening reader pick something genuinely worth their time without reading like an ad.',
    structureHint:
      'Frame around moods or company ("watching solo", "with family", "loud group cinema night") rather than a flat bulleted list.',
    analogyPrompt:
      'Compare choosing a film or play to picking the right meal or playlist for the exact kind of weekend you have had.',
  },
  {
    key: 'contrarian_take',
    label: 'Fresh Counter-Angle',
    voiceBrief:
      'Thoughtful, calm essayist who spots what everyone else scrolled past — willing to disagree with the obvious headline while staying completely fair and fact-based.',
    structureHint:
      'State the common assumption cleanly, gently flip it using actual facts from the catalog, and land on a sharper way to read the moment.',
    analogyPrompt:
      'Use an analogy about appearances versus reality (a loud trailer vs word-of-mouth, a flashy storefront vs loyal regulars).',
  },
  {
    key: 'numbers_tell_a_story',
    label: 'One-Number Detective Story',
    voiceBrief:
      'Curious investigative storyteller following a single surprising figure or cluster of releases like a breadcrumb trail.',
    structureHint:
      'Start with the single most intriguing verified fact, ask why it matters, follow 2–3 supporting titles or names, and close with the broader picture.',
    analogyPrompt:
      'Frame the numbers like clues on a map, a weather forecast, or a thermometer reading the mood of Nigerian audiences.',
  },
];

const CATEGORY_ORDER: JournalCategory[] = [
  'box_office',
  'streaming',
  'cinema',
  'stage',
  'spotlight',
];

export interface RelatedEntity {
  type: 'film' | 'person' | 'play';
  id: string;
  slug: string;
  title: string;
  path: string;
  image_url?: string | null;
}

export interface JournalFactPack {
  category: JournalCategory;
  topicLabel: string;
  dateLabel: string;
  coverImageUrl: string | null;
  facts: Record<string, any>;
  entities: RelatedEntity[];
  internalLinks: { label: string; path: string }[];
}

export interface GeneratedArticle {
  title: string;
  subtitle: string;
  excerpt: string;
  content_markdown: string;
  seo_title: string;
  seo_description: string;
}

/**
 * Selects a fresh editorial angle while avoiding recently used angle keys.
 */
export function pickNextAngle(
  recentAngleKeys: string[],
  randomFn: () => number = Math.random
): JournalAngle {
  const recentSet = new Set(recentAngleKeys.slice(0, Math.min(5, JOURNAL_ANGLES.length - 1)));
  const candidates = JOURNAL_ANGLES.filter((a) => !recentSet.has(a.key));
  const pool = candidates.length > 0 ? candidates : JOURNAL_ANGLES;
  const idx = Math.floor(randomFn() * pool.length);
  return pool[Math.max(0, Math.min(pool.length - 1, idx))];
}

/**
 * Picks a category rotated away from the most recent post so the Journal feels varied.
 */
export function pickNextCategory(
  recentCategories: string[],
  now: Date = new Date()
): JournalCategory {
  const last = recentCategories[0];
  // Use weekday as a gentle anchor, then step forward if it repeats the last post
  const weekdayMap: Record<number, JournalCategory> = {
    0: 'spotlight',
    1: 'box_office',
    2: 'streaming',
    3: 'spotlight',
    4: 'cinema',
    5: 'stage',
    6: 'streaming',
  };
  let chosen = weekdayMap[now.getUTCDay()] || 'news';
  if (chosen === last) {
    const idx = CATEGORY_ORDER.indexOf(chosen);
    chosen = CATEGORY_ORDER[(idx + 1) % CATEGORY_ORDER.length];
  }
  return chosen;
}

export function slugifyTitle(title: string, suffix?: string): string {
  const base = String(title || 'muvidb-journal')
    .toLowerCase()
    .replace(/[’'"`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/g, '');
  const cleanSuffix = suffix
    ? `-${String(suffix).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 8)}`
    : '';
  return `${base || 'muvidb-journal'}${cleanSuffix}`;
}

export function formatNaira(amount: number | null | undefined): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num >= 1_000_000_000) return `₦${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `₦${(num / 1_000_000).toFixed(1)}M`;
  return `₦${Math.round(num).toLocaleString('en-NG')}`;
}

function cleanSnippet(text: unknown, maxLen = 220): string {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen - 1).trim()}…` : s;
}

/**
 * Fetches live database facts for the chosen category.
 */
export async function buildFactPack(category: JournalCategory): Promise<JournalFactPack> {
  const dateLabel = new Date().toLocaleDateString('en-GB', {
    timeZone: 'Africa/Lagos',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const entities: RelatedEntity[] = [];
  const internalLinks: { label: string; path: string }[] = [];
  let coverImageUrl: string | null = null;
  let topicLabel = 'Nigerian Cinema & Stage';
  let facts: Record<string, any> = {};

  if (category === 'box_office') {
    topicLabel = 'Nigerian Box Office';
    const { data: films } = await supabase
      .from('films')
      .select('id, slug, title, year, box_office_domestic, box_office_opening_weekend, poster_url, backdrop_url, synopsis, release_type')
      .eq('is_published', true)
      .not('box_office_domestic', 'is', null)
      .gt('box_office_domestic', 0)
      .order('updated_at', { ascending: false })
      .limit(12);

    const rows = (films || []).sort(
      (a: any, b: any) => Number(b.box_office_domestic || 0) - Number(a.box_office_domestic || 0)
    );
    const featured = rows.slice(0, 7);
    coverImageUrl = featured.find((f: any) => f.backdrop_url)?.backdrop_url
      || featured.find((f: any) => f.poster_url)?.poster_url
      || null;

    for (const f of featured) {
      const slug = f.slug || f.id;
      const path = `/films/${slug}`;
      entities.push({
        type: 'film',
        id: f.id,
        slug,
        title: f.title,
        path,
        image_url: f.poster_url || f.backdrop_url || null,
      });
      internalLinks.push({ label: f.title, path });
    }
    internalLinks.push({ label: 'MuviDB Box Office', path: '/box-office' });

    facts = {
      titles: featured.map((f: any) => ({
        title: f.title,
        year: f.year,
        path: `/films/${f.slug || f.id}`,
        domestic_gross: formatNaira(f.box_office_domestic),
        opening_weekend: formatNaira(f.box_office_opening_weekend),
        synopsis_note: cleanSnippet(f.synopsis, 140),
      })),
    };
  } else if (category === 'streaming') {
    topicLabel = 'New on Streaming';
    const { data: films } = await supabase
      .from('films')
      .select('id, slug, title, year, release_type, poster_url, backdrop_url, synopsis, created_at')
      .eq('is_published', true)
      .in('release_type', ['netflix', 'prime_video', 'youtube', 'kava', 'nollistream', 'circuits', 'ebonylife', 'docuth', 'showmax'])
      .order('created_at', { ascending: false })
      .limit(10);

    const featured = (films || []).slice(0, 7);
    coverImageUrl = featured.find((f: any) => f.backdrop_url)?.backdrop_url
      || featured.find((f: any) => f.poster_url)?.poster_url
      || null;

    const platformSet = new Set<string>();
    for (const f of featured) {
      const slug = f.slug || f.id;
      const path = `/films/${slug}`;
      entities.push({
        type: 'film',
        id: f.id,
        slug,
        title: f.title,
        path,
        image_url: f.poster_url || f.backdrop_url || null,
      });
      internalLinks.push({ label: f.title, path });
      if (f.release_type) platformSet.add(f.release_type);
    }
    for (const plat of Array.from(platformSet).slice(0, 3)) {
      internalLinks.push({ label: plat.replace(/_/g, ' '), path: `/watch/${plat}` });
    }

    facts = {
      releases: featured.map((f: any) => ({
        title: f.title,
        year: f.year,
        platform: String(f.release_type || '').replace(/_/g, ' '),
        path: `/films/${f.slug || f.id}`,
        synopsis_note: cleanSnippet(f.synopsis, 160),
      })),
    };
  } else if (category === 'cinema') {
    topicLabel = 'In Cinemas & Showtimes';
    const { data: films } = await supabase
      .from('films')
      .select('id, slug, title, year, poster_url, backdrop_url, synopsis, box_office_domestic, updated_at')
      .eq('is_published', true)
      .eq('release_type', 'cinema')
      .order('updated_at', { ascending: false })
      .limit(8);

    const featured = (films || []).slice(0, 6);
    coverImageUrl = featured.find((f: any) => f.backdrop_url)?.backdrop_url
      || featured.find((f: any) => f.poster_url)?.poster_url
      || null;

    for (const f of featured) {
      const slug = f.slug || f.id;
      const path = `/films/${slug}`;
      entities.push({
        type: 'film',
        id: f.id,
        slug,
        title: f.title,
        path,
        image_url: f.poster_url || f.backdrop_url || null,
      });
      internalLinks.push({ label: f.title, path });
    }
    internalLinks.push({ label: 'Showtimes', path: '/showtimes' });
    internalLinks.push({ label: 'Cinemas', path: '/cinemas' });

    facts = {
      cinema_titles: featured.map((f: any) => ({
        title: f.title,
        year: f.year,
        path: `/films/${f.slug || f.id}`,
        domestic_gross: formatNaira(f.box_office_domestic) || undefined,
        synopsis_note: cleanSnippet(f.synopsis, 160),
      })),
    };
  } else if (category === 'stage') {
    topicLabel = 'African Stage & Theatre';
    const { data: plays } = await supabase
      .from('plays')
      .select('id, slug, title, synopsis, poster_url, venue, city, status, updated_at')
      .order('updated_at', { ascending: false })
      .limit(8);

    const featured = (plays || []).slice(0, 6);
    coverImageUrl = featured.find((p: any) => p.poster_url)?.poster_url || null;

    for (const p of featured) {
      const slug = p.slug || p.id;
      const path = `/plays/${slug}`;
      entities.push({
        type: 'play',
        id: p.id,
        slug,
        title: p.title,
        path,
        image_url: p.poster_url || null,
      });
      internalLinks.push({ label: p.title, path });
    }
    internalLinks.push({ label: 'Stage & Theatre on MuviDB', path: '/plays' });

    facts = {
      stage_plays: featured.map((p: any) => ({
        title: p.title,
        venue: p.venue || undefined,
        city: p.city || undefined,
        status: p.status || undefined,
        path: `/plays/${p.slug || p.id}`,
        synopsis_note: cleanSnippet(p.synopsis, 160),
      })),
    };
  } else {
    topicLabel = 'Filmmaker & Actor Spotlight';
    const { data: people } = await supabase
      .from('people')
      .select('id, slug, name, bio, photo_url, known_for_department, film_count')
      .or('is_spotlight.eq.true,is_verified.eq.true')
      .not('photo_url', 'is', null)
      .gte('film_count', 3)
      .order('film_count', { ascending: false })
      .limit(20);

    const pool = people || [];
    const person: any = pool.length
      ? pool[Math.floor(Math.random() * pool.length)]
      : null;

    if (person) {
      const pSlug = person.slug || person.id;
      coverImageUrl = person.photo_url || null;
      entities.push({
        type: 'person',
        id: person.id,
        slug: pSlug,
        title: person.name,
        path: `/people/${pSlug}`,
        image_url: person.photo_url || null,
      });
      internalLinks.push({ label: person.name, path: `/people/${pSlug}` });

      const { data: credits } = await supabase
        .from('credits')
        .select('role, character_name, films:film_id (id, slug, title, year, poster_url, backdrop_url, release_type)')
        .eq('person_id', person.id)
        .limit(8);

      const filmsList = (credits || [])
        .map((c: any) => ({ ...c.films, role: c.role, character_name: c.character_name }))
        .filter((f: any) => f && f.title)
        .slice(0, 6);

      for (const f of filmsList) {
        const fSlug = f.slug || f.id;
        entities.push({
          type: 'film',
          id: f.id,
          slug: fSlug,
          title: f.title,
          path: `/films/${fSlug}`,
          image_url: f.poster_url || null,
        });
        internalLinks.push({ label: f.title, path: `/films/${fSlug}` });
      }

      facts = {
        person: {
          name: person.name,
          path: `/people/${pSlug}`,
          department: person.known_for_department || 'Acting',
          film_count: person.film_count,
          bio_note: cleanSnippet(person.bio, 300),
        },
        selected_credits: filmsList.map((f: any) => ({
          title: f.title,
          year: f.year,
          role: f.role,
          character_name: f.character_name || undefined,
          platform: f.release_type || undefined,
          path: `/films/${f.slug || f.id}`,
        })),
      };
    }
    internalLinks.push({ label: 'People on MuviDB', path: '/people' });
  }

  return {
    category,
    topicLabel,
    dateLabel,
    coverImageUrl,
    facts,
    entities,
    internalLinks,
  };
}

/**
 * Builds the non-templated AI prompt forcing fresh voice, structure, and human analogy.
 */
export function buildJournalPrompt(params: {
  factPack: JournalFactPack;
  angle: JournalAngle;
  recentTitles: string[];
}): string {
  const { factPack, angle, recentTitles } = params;

  const recentTitlesBlock = recentTitles.length
    ? recentTitles.map((t, i) => `${i + 1}. "${t}"`).join('\n')
    : '(None yet — this is the debut post.)';

  const linksList = factPack.internalLinks
    .slice(0, 12)
    .map((l) => `- [${l.label}](${l.path})`)
    .join('\n');

  return `You are a sharp, human cultural journalist writing for MuviDB Journal (muvidb.com) — the leading database for Nollywood, African cinema, streaming releases, box office, and stage theatre.

TODAY'S TOPIC: ${factPack.topicLabel} (${factPack.dateLabel})
CREATIVE ANGLE FOR THIS PIECE: ${angle.label}
VOICE BRIEF: ${angle.voiceBrief}
STRUCTURE HINT: ${angle.structureHint}
ANALOGY REQUIREMENT: ${angle.analogyPrompt}

RECENT ARTICLES — DO NOT COPY THEIR HEADLINE SHAPE, OPENING LINE, OR SECTION LABELS:
${recentTitlesBlock}

STRICT ANTI-TEMPLATE & ACCURACY RULES:
1. Write a genuinely fresh article from scratch. Do NOT use cookie-cutter headings like "Introduction", "Key Takeaways", "Conclusion", or "Top 5 Picks".
2. Never start with "In the ever-evolving world of Nollywood", "This week in", "When it comes to", or "From ... to ...".
3. Include at least ONE vivid, human analogy that helps an everyday reader *feel* what is happening.
4. ONLY state facts, numbers, titles, venues, and credits present in the FACT PACK below. NEVER invent grosses, release dates, ratings, or quotes.
5. Weave 4 to 7 natural inline markdown links using the EXACT relative URLs from the AVAILABLE INTERNAL LINKS list (e.g. [Title](/films/slug)).
6. Length: 550–850 words of crisp, readable prose broken into short paragraphs, with 2–4 bespoke subheadings (## ...). Avoid filler and hype words ("groundbreaking", "masterpiece", "game-changer", "must-watch").

FACT PACK (real MuviDB database records):
${JSON.stringify(factPack.facts, null, 2)}

AVAILABLE INTERNAL LINKS (use exact paths):
${linksList}

Return ONLY valid JSON with these exact keys (no markdown fences, no commentary outside JSON):
{
  "title": "Sharp, original, human headline (50–78 chars, no clickbait)",
  "subtitle": "One natural deck sentence that expands the angle (max 140 chars)",
  "excerpt": "Concise summary for cards and social previews (120–190 chars)",
  "seo_title": "Search-friendly title under 62 chars (include Nollywood/African film/box office naturally)",
  "seo_description": "Meta description 135–158 chars with clear reader benefit",
  "content_markdown": "Full article in clean markdown using ## subheadings, short paragraphs, optional > pull-quote or short bullet list, and inline [Label](/path) links."
}`;
}

/**
 * Sends a draft preview to Telegram with 1-tap Publish / Skip buttons.
 */
export async function sendJournalDraftToTelegram(
  post: {
    id: string;
    slug: string;
    title: string;
    subtitle?: string | null;
    excerpt: string;
    category: string;
    angle_key: string;
  },
  overrideChatId?: string | number
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const chatId = overrideChatId
    ? String(overrideChatId)
    : (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!chatId) {
    return { ok: false, error: 'TELEGRAM_CHAT_ID is not configured' };
  }

  const siteUrl = (
    process.env.VITE_PUBLIC_SITE_URL ||
    process.env.PUBLIC_SITE_URL ||
    'https://muvidb.com'
  ).replace(/\/$/, '');

  const angleLabel = JOURNAL_ANGLES.find((a) => a.key === post.angle_key)?.label || post.angle_key;
  const catLabel = post.category.replace(/_/g, ' ').toUpperCase();

  const text = [
    `📝 *New MuviDB Journal Draft*`,
    `Category: *${catLabel}* | Voice: _${angleLabel}_`,
    '',
    `*${post.title}*`,
    post.subtitle ? `_${post.subtitle}_` : '',
    '',
    post.excerpt,
    '',
    `Draft URL once published:`,
    `${siteUrl}/journal/${post.slug}`,
  ]
    .filter((line) => line !== '')
    .join('\n');

  try {
    const res: any = await sendTelegramMessage({
      chatId,
      text,
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '✅ Publish Live', callback_data: `journal_pub:${post.id}` },
            { text: '❌ Skip', callback_data: `journal_skip:${post.id}` },
          ],
          [{ text: '🛠 Review in Admin', url: `${siteUrl}/admin/editorial` }],
        ],
      },
    });
    const messageId = res?.result?.message_id ?? res?.message_id;
    return { ok: true, messageId };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * Generates a fresh, non-templated Journal draft from live DB data,
 * saves it to `blog_posts`, and sends a 1-tap Telegram approval preview.
 */
export async function generateJournalDraft(options?: {
  category?: JournalCategory;
  notifyTelegram?: boolean;
  publishImmediately?: boolean;
}) {
  const { data: recentPosts } = await supabase
    .from('blog_posts')
    .select('title, angle_key, category')
    .order('created_at', { ascending: false })
    .limit(10);

  const recentTitles = (recentPosts || []).map((p: any) => p.title).filter(Boolean);
  const recentAngles = (recentPosts || []).map((p: any) => p.angle_key).filter(Boolean);
  const recentCategories = (recentPosts || []).map((p: any) => p.category).filter(Boolean);

  const category = options?.category || pickNextCategory(recentCategories);
  const angle = pickNextAngle(recentAngles);
  const factPack = await buildFactPack(category);

  const prompt = buildJournalPrompt({ factPack, angle, recentTitles });
  const aiRes = await generateAIContent(prompt);
  const aiEngine = aiRes.telemetry?.engine || aiRes.telemetry?.provider || 'unknown';
  const parsed = parseJSON(aiRes.text) as Partial<GeneratedArticle>;

  if (!parsed || typeof parsed !== 'object' || !parsed.title || !parsed.content_markdown) {
    throw new Error(`Journal AI returned invalid article payload (${aiEngine})`);
  }

  const uniqueSuffix = Date.now().toString(36).slice(-5);
  const slug = slugifyTitle(parsed.title, uniqueSuffix);
  const status = options?.publishImmediately ? 'published' : 'draft';
  const nowIso = new Date().toISOString();

  const insertPayload = {
    slug,
    title: String(parsed.title).trim(),
    subtitle: parsed.subtitle ? String(parsed.subtitle).trim() : null,
    excerpt: String(parsed.excerpt || parsed.subtitle || parsed.title).trim(),
    content_markdown: String(parsed.content_markdown).trim(),
    category,
    angle_key: angle.key,
    cover_image_url: factPack.coverImageUrl,
    seo_title: String(parsed.seo_title || parsed.title).trim().slice(0, 70),
    seo_description: String(parsed.seo_description || parsed.excerpt || parsed.title)
      .trim()
      .slice(0, 165),
    source_facts: factPack.facts,
    related_entities: factPack.entities,
    status,
    published_at: status === 'published' ? nowIso : null,
    updated_at: nowIso,
  };

  const { data: post, error } = await supabase
    .from('blog_posts')
    .insert(insertPayload)
    .select('*')
    .single();

  if (error) {
    throw new Error(`Failed to save blog_posts draft: ${error.message}`);
  }

  let telegram: { ok: boolean; messageId?: number; error?: string } | null = null;
  if (options?.notifyTelegram !== false && status === 'draft') {
    telegram = await sendJournalDraftToTelegram(post);
    if (telegram?.messageId) {
      await supabase
        .from('blog_posts')
        .update({ telegram_message_id: telegram.messageId })
        .eq('id', post.id);
    }
  }

  return {
    ok: true,
    engine: aiEngine,
    angle: angle.key,
    category,
    post,
    telegram,
  };
}
