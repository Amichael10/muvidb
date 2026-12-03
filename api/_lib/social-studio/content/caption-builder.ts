import type { SocialPlatform } from '../domain/platform-types.js';
import type { ActorSpotlightSnapshot, BirthdaySpotlightSnapshot, SnapshotCastMember, SnapshotCreditedPerson, SocialSourceSnapshot, TheatrePlaySnapshot, UpcomingMovieSnapshot } from './snapshots.js';
import { firstUsableCopy } from './copy-quality.js';

export type PlatformCaptionLimits = {
  /** Hard character ceiling the platform enforces on the caption body. */
  captionLimit: number;
  /** Maximum hashtags to append. Platform ceilings differ from good practice. */
  hashtagLimit: number;
  /** TikTok is the only surface that carries a separate post title. */
  usesTitle: boolean;
};

export const PLATFORM_CAPTION_LIMITS: Record<string, PlatformCaptionLimits> = {
  instagram: { captionLimit: 2200, hashtagLimit: 12, usesTitle: false },
  facebook: { captionLimit: 2000, hashtagLimit: 4, usesTitle: false },
  threads: { captionLimit: 500, hashtagLimit: 3, usesTitle: false },
  tiktok: { captionLimit: 2200, hashtagLimit: 8, usesTitle: true },
  x: { captionLimit: 280, hashtagLimit: 3, usesTitle: false },
  twitter: { captionLimit: 280, hashtagLimit: 3, usesTitle: false },
  linkedin: { captionLimit: 3000, hashtagLimit: 5, usesTitle: false },
  youtube: { captionLimit: 5000, hashtagLimit: 15, usesTitle: true },
};

export type VariantContent = {
  title: string | null;
  caption: string;
  hashtags: string[];
};

/** `#` is added at render time, so tags are stored bare and deduplicated case-insensitively. */
export function toHashtag(value: string): string | null {
  const cleaned = value
    .normalize('NFKD')
    // Strip combining marks left by NFKD so "Adé" folds to "Ade", not "Ade ".
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim();
  if (!cleaned) return null;

  const tag = cleaned
    .split(/\s+/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  return /^[0-9]/.test(tag) ? null : tag || null;
}

function dedupeHashtags(values: (string | null)[], limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= limit) break;
  }
  return out;
}

/** Truncate on a word boundary so captions never end mid-word. */
export function truncateAtWord(value: string, limit: number): string {
  if (limit <= 0) return '';
  if (value.length <= limit) return value;

  const hard = value.slice(0, limit - 1);
  const lastSpace = hard.lastIndexOf(' ');
  const body = (lastSpace > limit * 0.6 ? hard.slice(0, lastSpace) : hard).replace(/[\s,.;:!-]+$/, '');
  return `${body}…`;
}

function joinTitles(titles: string[]): string {
  if (titles.length <= 1) return titles[0] || '';
  if (titles.length === 2) return `${titles[0]} and ${titles[1]}`;
  return `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildViralNarrative(
  tagline: string | null,
  synopsis: string | null,
  title: string,
  isComingSoon: boolean
): { hookText: string; debateQuestion: string } {
  const usableTagline = firstUsableCopy(tagline);
  const usableSynopsis = firstUsableCopy(synopsis);

  if (usableTagline && usableTagline.length <= 140) {
    const question = deriveDebateQuestion(usableTagline + ' ' + (usableSynopsis || ''), isComingSoon);
    return { hookText: usableTagline, debateQuestion: question };
  }

  if (!usableSynopsis) {
    return {
      hookText: '',
      debateQuestion: isComingSoon
        ? 'Are you seated for this one? Drop a 🍿 if this is on your watchlist! 👇'
        : 'Have you watched this yet? Drop your ratings and honest thoughts below! 👇',
    };
  }

  // Clean raw boilerplate
  const clean = usableSynopsis
    .replace(new RegExp(`^${escapeRegex(title)}\\s*(\\([^)]*\\))?\\s*(is a [^.]+film that\\s*)?(follows|revolves around|tells the story of|centers on|chronicles)\\s+`, 'i'), '')
    .replace(/^(This movie|This film|The story|An upcoming production that|A powerful story that)\s+(follows|revolves around|tells the story of|centers on|is about)\s+/i, '')
    .trim();

  // If already short or teaser-like (e.g. <= 130 chars or already phrased as a question)
  const isAlreadyShortTeaser = clean.length <= 130 || clean.includes('?') || /^(what|how|can|would|when|why)\b/i.test(clean);
  if (isAlreadyShortTeaser) {
    const question = deriveDebateQuestion(clean, isComingSoon);
    return { hookText: clean.charAt(0).toUpperCase() + clean.slice(1), debateQuestion: question };
  }

  // Generate punchy 2-sentence teaser without clunky narrative bulk
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);

  const teaserBody = (sentences.length > 2 ? sentences.slice(0, 2) : sentences).join(' ');
  const capitalized = teaserBody.charAt(0).toUpperCase() + teaserBody.slice(1);
  const question = deriveDebateQuestion(clean, isComingSoon);

  return { hookText: capitalized, debateQuestion: question };
}

function pickQuestion(options: string[], seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const idx = Math.abs(hash) % options.length;
  return options[idx];
}

function deriveDebateQuestion(text: string, isComingSoon: boolean): string {
  const lower = text.toLowerCase();

  // 1. Check if the synopsis already contains an author-crafted question
  const directQMatch = text.match(/([A-Z][^.!?]*\?)/);
  if (directQMatch && directQMatch[1].length >= 25 && directQMatch[1].length <= 140) {
    return directQMatch[1].trim();
  }

  // 2. Faith, Hardship & Survival (e.g. Ire Ati Ayo)
  if (/faith|survival|survive|injustice|poverty|financial ruin|hardship|destitute|struggle/i.test(lower)) {
    return pickQuestion([
      'When life pushes someone to their absolute breaking point, what keeps hope alive?',
      'In a battle between personal survival and staying true to your values, which one wins?',
      'When faith and financial hardship collide, what is the one line you would never cross?',
      'How far would you go to protect the people you love when all the odds are stacked against you?',
    ], text);
  }

  // 3. Royal, Succession & Chieftaincy
  if (/royal|prince|king|palace|throne|monarch|chieftaincy|crown/i.test(lower)) {
    return pickQuestion([
      'If your family gave you an ultimatum between royal inheritance and true love, which one are you picking?',
      'When the crown demands everything, is power ever truly worth the personal sacrifice?',
      'When ancient tradition clashes with freedom of choice, which one should prevail?',
    ], text);
  }

  // 4. Marriage, Affairs & Infidelity
  if (/marriage|husband|wife|affair|infidelity|cheat|unfaithful|mistress/i.test(lower)) {
    return pickQuestion([
      'Can a marriage ever truly heal after a forbidden affair, or does a scar always remain?',
      'What is the one boundary in a relationship that can never be forgiven once crossed?',
      'When hidden secrets begin to fracture a home, can complete honesty still save it?',
    ], text);
  }

  // 5. Revenge, Retribution & Vengeance
  if (/revenge|vengeance|payback|retribution|avenge/i.test(lower)) {
    return pickQuestion([
      'When pushed to the absolute edge, how far is too far for revenge?',
      'Does getting even ever truly bring peace, or does it just dig another grave?',
      'Where do you draw the line between justice and personal payback?',
    ], text);
  }

  // 6. Wealth, Greed & Money
  if (/money|greed|wealth|inherit|inheritance|billionaire|fortune|property/i.test(lower)) {
    return pickQuestion([
      'Does money expose who people truly are, or does it change them completely?',
      'When wealth enters the picture, can family bonds survive the test?',
      'What matters more when everything is on the line: securing the bag or keeping your peace?',
    ], text);
  }

  // 7. Crime, Underworld & Gangs
  if (/crime|cartel|underworld|gang|cartel|heist|syndicate|detective|cop\b|police/i.test(lower)) {
    return pickQuestion([
      'In a world where one wrong move could cost your life, who can you really trust?',
      'When survival means breaking the rules, what would your next move be?',
      'Once you step into the dark side to survive, can you ever truly walk back out clean?',
    ], text);
  }

  // 8. Betrayal & Deceit (strict betrayal/backstabbing, excluding generic "secret")
  if (/betray|backstab|treachery|double[- ]cross/i.test(lower)) {
    return pickQuestion([
      'Can trust ever truly be rebuilt once someone you love betrays you?',
      'When the person you trust most hides the truth, is forgiveness ever an option?',
      'How do you move forward when betrayal comes from the last person you suspected?',
    ], text);
  }

  // 9. Secrets & Hidden Truths
  if (/darkest secret|buried past|hidden truth|unravel|scandal/i.test(lower)) {
    return pickQuestion([
      'How long can a dangerous secret stay buried before it destroys everything around it?',
      'Would you rather live with a painful truth or a comfortable lie?',
      'When the past catches up with you, can running away ever truly protect the people you love?',
    ], text);
  }

  // 10. Family & Sibling Loyalty
  if (/mother|father|family|daughter|son|brother|sister|sibling/i.test(lower)) {
    return pickQuestion([
      'How far should family loyalty go when someone crosses the line?',
      'How much would you sacrifice to shield your family from the harsh realities of the world?',
      'When blood and personal morality clash, whose side do you take?',
    ], text);
  }

  // 11. Romance & Love
  if (/romance|romantic|heartbreak|soulmate|fall in love|passion/i.test(lower)) {
    return pickQuestion([
      'Can true love survive when societal expectations and family disapproval stand in the way?',
      'What is the hardest sacrifice you have ever had to make for love?',
      'When your heart wants one thing but reality demands another, which do you follow?',
    ], text);
  }

  return isComingSoon
    ? 'Are you adding this to your watchlist? Tell us what you think of the premise below! 👇'
    : 'If you were in their shoes, what would your next move be? Sound off below! 👇';
}

export function buildMovieHook(tagline: string | null, synopsis: string | null, title: string): string {
  const { hookText } = buildViralNarrative(tagline, synopsis, title, false);
  return hookText;
}

/**
 * Format a person credit as "Name @handle" when a handle is available for the
 * target platform, falling back to only their name when unavailable.
 */
export function formatPersonWithHandle(
  name: string,
  handle?: string | null,
  platform?: SocialPlatform
): string {
  const cleanName = String(name || '').trim();
  if (!cleanName) return '';
  if (platform && platform !== 'instagram') return cleanName;
  const rawHandle = String(handle || '').trim();
  if (!rawHandle) return cleanName;
  const normalized = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
  if (!/^@[a-zA-Z0-9._]+$/.test(normalized)) return cleanName;
  if (cleanName.toLowerCase().includes(normalized.toLowerCase())) return cleanName;
  return `${cleanName} ${normalized}`;
}

function formatCastList(cast: SnapshotCastMember[], platform: SocialPlatform): string {
  if (!cast.length) return '';
  const handlesOrNames = cast.map(c => formatPersonWithHandle(c.name, c.handle, platform));
  return `Starring:\n${handlesOrNames.join('\n')}`;
}

function formatCrewList(credits: SnapshotCreditedPerson[], platform: SocialPlatform, maxCrew = 5): string {
  const crew = credits.filter(credit => credit.role !== 'actor');
  if (!crew.length) return '';
  const prioritizedRoles = ['director', 'producer', 'writer', 'screenplay', 'cinematographer', 'director_of_photography', 'editor', 'sound', 'composer'];
  const sortedCrew = [...crew].sort((a, b) => {
    const aIdx = prioritizedRoles.indexOf(a.role.toLowerCase());
    const bIdx = prioritizedRoles.indexOf(b.role.toLowerCase());
    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
    if (aIdx !== -1) return -1;
    if (bIdx !== -1) return 1;
    return 0;
  });
  const picked = sortedCrew.slice(0, maxCrew);
  return `Crew:\n${picked.map(credit => `${credit.role.replace(/_/g, ' ')} — ${formatPersonWithHandle(credit.name, credit.instagramHandle, platform)}`).join('\n')}`;
}

function actorBody(snapshot: ActorSpotlightSnapshot, contentType?: string | null, platform?: SocialPlatform): string[] {
  const lines: string[] = [];
  const igHandle = snapshot.instagramHandle !== undefined ? snapshot.instagramHandle : snapshot.handle;
  const displaySubject = formatPersonWithHandle(snapshot.name, igHandle, platform);
  const isBehindCamera = contentType === 'behind_the_camera' || (snapshot.knownForDepartment && !['Acting', 'Actor', 'Actress'].includes(snapshot.knownForDepartment));
  const header = isBehindCamera
    ? `🎬 Industry Spotlight: Celebrating ${displaySubject} – The Creative Mind Behind the Magic 🌟`
    : `Star Spotlight: ${displaySubject} 🌟`;
  lines.push(header);

  const intro = isBehindCamera
    ? `Ever wondered about the creative forces that shape unforgettable cinematic stories? Meet ${displaySubject}, a powerhouse in Nollywood screen culture.`
    : null;
  if (intro) lines.push(intro);

  const titles = snapshot.knownFor.map(film => film.title).filter(Boolean);
  if (titles.length) {
    const dept = (snapshot.knownForDepartment || '').toLowerCase();
    const verb = dept.includes('writ') ? 'penning' : (dept.includes('direct') ? 'directing' : 'crafting');
    lines.push(
      isBehindCamera
        ? `From ${verb} standout hits like ${joinTitles(titles)}, ${snapshot.name} continues to deliver unforgettable Nollywood cinema.`
        : `From standout performances in ${joinTitles(titles)}, ${snapshot.name} continues to deliver unforgettable Nollywood cinema.`
    );
  }

  const bio = firstUsableCopy(snapshot.bio);
  if (bio) {
    lines.push(bio);
  }

  lines.push(`What is your favorite ${snapshot.name} movie of all time? Drop your top picks in the comments! 👇`);
  return lines;
}

function birthdayBody(snapshot: BirthdaySpotlightSnapshot, platform?: SocialPlatform): string[] {
  const lines: string[] = [];
  const igHandle = snapshot.instagramHandle !== undefined ? snapshot.instagramHandle : snapshot.handle;
  const handleOrName = formatPersonWithHandle(snapshot.name, igHandle, platform);
  lines.push(
    snapshot.age === null
      ? `Happy Birthday to the incredible ${handleOrName}! 🎂🎉✨`
      : `Happy Birthday to the incredible ${handleOrName} — celebrating ${snapshot.age} golden years today! 🎂🎉✨`
  );

  const titles = snapshot.knownFor.map(film => film.title).filter(Boolean);
  if (titles.length) {
    lines.push(`Celebrating a true Nollywood icon known for unforgettable roles in ${joinTitles(titles)}.`);
  }

  lines.push(`Join us in celebrating this star today! Drop your warm birthday wishes and favorite roles below! 🥳👇`);
  return lines;
}

function movieBody(snapshot: UpcomingMovieSnapshot, platform: SocialPlatform): string[] {
  const lines: string[] = [];
  const yearSuffix = snapshot.year ? ` (${snapshot.year})` : '';

  // 1. Engaging Announcement Header
  lines.push(
    snapshot.comingSoon
      ? `New Look at ${snapshot.title}${yearSuffix} 🎬`
      : `${snapshot.title}${yearSuffix} 🎬`
  );

  // 2. Watch Platform / Where to Watch line
  if (snapshot.watchAvailability) {
    lines.push(snapshot.watchAvailability.startsWith('Where to Watch') ? snapshot.watchAvailability : `Where to Watch: ${snapshot.watchAvailability}`);
  } else if (snapshot.releaseDate) {
    lines.push(snapshot.comingSoon ? `Coming Soon • ${snapshot.releaseDate} 🍿` : `Released ${snapshot.releaseDate} 🍿`);
  }

  // 3. Punchy narrative teaser / viral hook (NOT dry textbook synopsis!)
  const { hookText, debateQuestion } = buildViralNarrative(snapshot.tagline, snapshot.synopsis, snapshot.title, Boolean(snapshot.comingSoon));
  if (hookText) {
    lines.push(hookText);
  }

  // 4. Cast (with Instagram @handle when available, name only when not).
  const castBlock = formatCastList(snapshot.topCast.slice(0, 6), platform);
  if (castBlock) {
    lines.push(castBlock);
  }

  // 5. Crew line-by-line (4-5 main crew)
  const crewBlock = formatCrewList(snapshot.creditedPeople || [], platform, 5);
  if (crewBlock) {
    lines.push(crewBlock);
  }

  // 6. High-engagement question CTA to spark comments
  const cta = debateQuestion.endsWith('👇') ? debateQuestion : `${debateQuestion} Drop your thoughts below! 👇`;
  lines.push(cta);

  return lines;
}

function formatShortNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

function audiencePulseBody(snapshot: UpcomingMovieSnapshot, platform: SocialPlatform = 'instagram'): string[] {
  const lines: string[] = [];
  const yearSuffix = snapshot.year ? ` (${snapshot.year})` : '';
  const liked = snapshot.likedPercent ? `${Math.round(snapshot.likedPercent)}%` : null;
  const comments = (snapshot.audienceComments || []).slice(0, 3);
  const cast = (snapshot.topCast || []).slice(0, 3);

  // 1. Header Hook
  lines.push(`🍿 AUDIENCE PULSE | ${snapshot.title.toUpperCase()}${yearSuffix}`);

  // 2. Views / Viral Momentum
  if (snapshot.viewCount && snapshot.viewCount >= 1000) {
    const viewCountFormatted = formatShortNumber(snapshot.viewCount).toUpperCase();
    lines.push(`Over ${viewCountFormatted} views and counting! 🔥🎬`);
  } else {
    lines.push(`The audience verdict is in, and Nollywood fans are tuned in! 🔥🎬`);
  }

  // 3. Creator / Lead Actor anchor
  const channelName = snapshot.youtubeChannelName?.replace(/\s*(?:tv|movies|channel)$/i, '').trim();
  const leadActor = cast[0]?.name;
  const anchorName = channelName || leadActor;

  if (platform === 'threads') {
    const threadLines: string[] = [];
    threadLines.push(`🍿 AUDIENCE PULSE | ${snapshot.title.toUpperCase()}${yearSuffix}`);
    if (snapshot.viewCount && snapshot.viewCount >= 1000) {
      const viewCountFormatted = formatShortNumber(snapshot.viewCount).toUpperCase();
      threadLines.push(`Over ${viewCountFormatted} views and counting! 🔥🎬`);
    }
    if (anchorName) {
      threadLines.push(`${anchorName} is back with *${snapshot.title}*, and the love from viewers is pouring in! ❤️`);
    }
    if (liked) {
      threadLines.push(`📊 ${liked} liked the film, according to MuviDB's analysis of YouTube viewer comments.`);
    }
    threadLines.push(`🍿 Have you seen *${snapshot.title}* yet? Who stole the show for you? 👇`);
    return threadLines;
  }

  if (anchorName) {
    lines.push(`${anchorName} is back with *${snapshot.title}*, and the love from viewers is pouring in! ❤️`);
  }

  // 4. Cast Performance Highlights
  if (cast.length >= 2) {
    const actor1 = formatPersonWithHandle(cast[0].name, cast[0].handle, platform);
    const actor2 = formatPersonWithHandle(cast[1].name, cast[1].handle, platform);
    const actor3 = cast[2] ? formatPersonWithHandle(cast[2].name, cast[2].handle, platform) : null;
    if (actor3) {
      lines.push(`From ${actor1}'s performance to ${actor2} and ${actor3}'s charm, the cast is giving audiences plenty to talk about.`);
    } else {
      lines.push(`From ${actor1}'s standout delivery to ${actor2}'s performance, the cast is giving audiences plenty to talk about.`);
    }
  } else if (comments.length > 0) {
    const quotes = comments
      .filter(c => c.body && c.body.length >= 10)
      .slice(0, 2)
      .map(c => `🗣️ “${c.body.trim()}” — ${c.author}`)
      .join('\n\n');
    if (quotes) {
      lines.push(`Here is what viewers are saying:\n\n${quotes}`);
    }
  }

  // 5. Verified Metric Callout
  if (liked) {
    lines.push(`📊 **${liked} liked the film**, according to MuviDB's analysis of YouTube viewer comments.`);
    lines.push(`And judging by the reactions, the cast deserves their flowers! 💐👏`);
  }

  // 6. Availability Callout
  if (snapshot.youtubeChannelName) {
    lines.push(`📺 Now showing on ${snapshot.youtubeChannelName} on YouTube.`);
  } else if (snapshot.watchAvailability) {
    lines.push(snapshot.watchAvailability.startsWith('Where to Watch') ? snapshot.watchAvailability : `📺 ${snapshot.watchAvailability}`);
  }

  // 7. Interactive Conversation Trigger
  lines.push(`🍿 Have you seen *${snapshot.title}* yet? Do you agree with what viewers are saying? Who stole the show for you?\n\n👇 Let's hear your thoughts!`);

  // 8. Discovery Footer
  lines.push(`🔗 Discover more African films on **muvidb.com**`);

  return lines;
}

function criticsBody(snapshot: UpcomingMovieSnapshot): string[] {
  const review = snapshot.criticReview;
  const critic = review?.criticName || 'our critics';
  const quote = review?.quote?.trim();
  return [
    `Hear what ${critic} thinks about ${snapshot.title} 🎬`,
    quote ? `“${quote}”` : 'A fresh critic take on the performances, story, and craft.',
    'Do you agree with this verdict? Share your take below 👇',
  ];
}

function theatreBody(snapshot: TheatrePlaySnapshot, platform: SocialPlatform = 'instagram'): string[] {
  const lines: string[] = [];
  const location = [snapshot.venue, snapshot.city].filter(Boolean).join(', ') || 'Venue TBA';
  
  // 1. Title Header
  lines.push(`${snapshot.title} 🎭 (Upcoming Live Stage Production)`);

  // 2. Time & Date & Venue
  const dateParts: string[] = [];
  if (snapshot.runStartDate || snapshot.runEndDate) {
    const start = snapshot.runStartDate || '';
    const end = snapshot.runEndDate && snapshot.runEndDate !== snapshot.runStartDate ? ` – ${snapshot.runEndDate}` : '';
    dateParts.push(`📅 Dates: ${start}${end}`);
  }
  if (snapshot.performanceTime) {
    dateParts.push(`⏰ Time: ${snapshot.performanceTime}`);
  }
  dateParts.push(`📍 Venue: ${location}`);
  lines.push(dateParts.join('\n'));

  // 2b. Verified Critic Review (if available)
  if (snapshot.criticReview?.quote) {
    const critic = snapshot.criticReview.criticName || snapshot.criticReview.publication || 'The critics';
    const stars = snapshot.criticReview.rating ? ` (${snapshot.criticReview.rating}/5 ⭐)` : '';
    lines.push(`💬 What the critics are saying:\n"${snapshot.criticReview.quote.trim()}" — ${critic}${stars}`);
  }

  // 3. Punchy Viral Stage Hook
  const { hookText, debateQuestion } = buildViralNarrative(null, snapshot.synopsis, snapshot.title, true);
  if (hookText) {
    lines.push(hookText);
  }

  // 4. Cast (5-6 cast if available)
  if (snapshot.topCast && snapshot.topCast.length > 0) {
    const castBlock = formatCastList(snapshot.topCast.slice(0, 6), platform);
    if (castBlock) lines.push(castBlock);
  }

  // 5. Crew (Playwright, Director, Producer, or stage crew)
  const crewLines: string[] = [];
  if (snapshot.playwright) crewLines.push(`Playwright — ${snapshot.playwright}`);
  if (snapshot.director) crewLines.push(`Director — ${snapshot.director}`);
  if (snapshot.producer) crewLines.push(`Producer — ${snapshot.producer}`);
  if (snapshot.creditedPeople && snapshot.creditedPeople.length > 0) {
    const otherCrew = snapshot.creditedPeople.filter(c => c.role !== 'actor' && c.name !== snapshot.director && c.name !== snapshot.playwright && c.name !== snapshot.producer);
    for (const c of otherCrew.slice(0, 3)) {
      crewLines.push(`${c.role.replace(/_/g, ' ')} — ${c.name}`);
    }
  }
  if (crewLines.length > 0) {
    lines.push(`Crew:\n${crewLines.slice(0, 5).join('\n')}`);
  }

  // 6. Where to purchase tickets
  const ticketLine = snapshot.ticketUrl
    ? `🎟️ Where to Purchase Tickets:\nGet tickets here: ${snapshot.ticketUrl}`
    : '🎟️ Where to Purchase Tickets:\nTickets available via link in bio / visit MuviDB';
  lines.push(ticketLine);

  // 7. CTA
  const cta = debateQuestion.includes('seated') || debateQuestion.includes('ticket')
    ? debateQuestion
    : `${debateQuestion} Save the date and tell us who you are going with! 👇`;
  lines.push(cta);

  return lines;
}

function weekendWatchlistBody(snapshot: UpcomingMovieSnapshot, platform: SocialPlatform = 'instagram'): string[] {
  const picks = snapshot.watchlistPicks?.length ? snapshot.watchlistPicks : [snapshot];
  const totalPicks = picks.length;

  if (platform === 'threads') {
    const threadLines: string[] = [];
    threadLines.push(`🍿 WEEKEND WATCHLIST (${totalPicks} FILMS)`);
    const quickList = picks.map((film, idx) => {
      const dest = film.youtubeChannelName ? `YouTube (${film.youtubeChannelName})` : (film.watchAvailability || 'Streaming');
      return `${idx + 1}. ${film.title}${film.year ? ` (${film.year})` : ''} — ${dest}`;
    }).join('\n');
    threadLines.push(quickList);
    threadLines.push(`Which one are you streaming first this weekend? Let us know below! 👇`);
    return threadLines;
  }

  const lines: string[] = [];
  lines.push(`🍿 WEEKEND WATCHLIST | ${totalPicks} FILMS TO STREAM THIS WEEKEND`);
  lines.push(`Looking for something great to watch? We've curated ${totalPicks} standout African cinema titles across streaming platforms and cinemas:`);

  const filmBlocks = picks.map((film, idx) => {
    const yearStr = film.year ? ` (${film.year})` : '';
    const platformStr = film.youtubeChannelName 
      ? `YouTube (${film.youtubeChannelName})` 
      : (film.watchAvailability || 'Streaming platforms / Cinemas');
    const hook = buildMovieHook(film.tagline, film.synopsis, film.title) || film.synopsis || 'A compelling African story to add to your watchlist.';
    const cleanHook = hook.replace(/\s+/g, ' ').slice(0, 160).trim();
    return `${idx + 1}️⃣ **${film.title.toUpperCase()}${yearStr}**\n📺 Available on: ${platformStr}\n💡 ${cleanHook}`;
  });
  lines.push(filmBlocks.join('\n\n'));

  lines.push(`Which of these ${totalPicks} titles are you pressing play on first? Or what else are you watching this weekend? Drop your picks below! 👇`);
  lines.push(`🔗 Explore full cast, crew, and verified credits on **muvidb.com**`);

  return lines;
}

function baseHashtags(snapshot: SocialSourceSnapshot, contentType?: string | null): (string | null)[] {
  if (snapshot.kind === 'actor_spotlight' || snapshot.kind === 'birthday_spotlight') {
    return [
      'MuviDB',
      toHashtag(snapshot.name),
      snapshot.kind === 'birthday_spotlight' ? 'HappyBirthday' : 'ActorSpotlight',
      snapshot.nationality ? toHashtag(snapshot.nationality) : null,
      ...snapshot.knownFor.map(film => toHashtag(film.title)),
      'Nollywood',
    ];
  }

  if (snapshot.kind === 'whats_on_stage') {
    return [
      'MuviDB',
      toHashtag(snapshot.title),
      'Theatre',
      'NigerianTheatre',
      snapshot.city ? toHashtag(snapshot.city) : null,
      'Nollywood',
    ];
  }

  if (contentType === 'weekend_watchlist') {
    const picks = (snapshot as UpcomingMovieSnapshot).watchlistPicks || [];
    return [
      'MuviDB',
      'WeekendWatchlist',
      'AfricanCinema',
      'Nollywood',
      'WhatToWatch',
      ...picks.slice(0, 4).map(p => toHashtag(p.title)),
    ];
  }

  if (contentType === 'audience_pulse') {
    return [
      'MuviDB',
      toHashtag(snapshot.title),
      'AudiencePulse',
      'RealViewerVerdict',
      ...snapshot.genres.map(genre => toHashtag(genre)),
      ...snapshot.topCast.map(member => toHashtag(member.name)),
      'Nollywood',
    ];
  }

  return [
    'MuviDB',
    toHashtag(snapshot.title),
    snapshot.comingSoon ? 'ComingSoon' : 'NowShowing',
    ...snapshot.genres.map(genre => toHashtag(genre)),
    ...snapshot.topCast.map(member => toHashtag(member.name)),
    'Nollywood',
  ];
}

/**
 * Builds the caption for one platform.
 *
 * Threads is far shorter than the rest, so the body is trimmed to whatever the
 * platform allows after reserving room for the hashtag block. Reserving first
 * keeps the tags intact instead of letting a long synopsis push them out.
 */
export function buildVariantContent(input: {
  snapshot: SocialSourceSnapshot;
  platform: SocialPlatform;
  contentType?: string | null;
}): VariantContent {
  const limits = PLATFORM_CAPTION_LIMITS[input.platform];
  const hashtags = dedupeHashtags(baseHashtags(input.snapshot, input.contentType), limits.hashtagLimit);

  const lines =
    input.snapshot.kind === 'birthday_spotlight'
      ? birthdayBody(input.snapshot, input.platform)
      : input.snapshot.kind === 'actor_spotlight'
        ? actorBody(input.snapshot, input.contentType, input.platform)
        : input.snapshot.kind === 'whats_on_stage'
          ? theatreBody(input.snapshot, input.platform)
                    : input.snapshot.kind === 'upcoming_movie' && input.contentType === 'weekend_watchlist'
            ? weekendWatchlistBody(input.snapshot, input.platform)
            : input.snapshot.kind === 'upcoming_movie' && input.contentType === 'audience_pulse'
            ? audiencePulseBody(input.snapshot, input.platform)
            : input.snapshot.kind === 'upcoming_movie' && input.snapshot.criticReview
              ? criticsBody(input.snapshot)
              : movieBody(input.snapshot, input.platform);
  const body = lines.filter(Boolean).join('\n\n');

  const hashtagBlock = hashtags.map(tag => `#${tag}`).join(' ');
  const reserved = hashtagBlock ? hashtagBlock.length + 2 : 0;
  const caption = truncateAtWord(body, Math.max(0, limits.captionLimit - reserved));

  const title = limits.usesTitle
    ? truncateAtWord(
        input.snapshot.kind === 'actor_spotlight' || input.snapshot.kind === 'birthday_spotlight'
          ? `Spotlight: ${input.snapshot.name}`
          : input.snapshot.kind === 'whats_on_stage'
            ? input.snapshot.title
          : input.snapshot.title,
        100,
      )
    : null;

  return { title, caption, hashtags };
}

/** The stored caption plus its hashtag block, i.e. what would actually be posted. */
export function renderFullCaption(content: VariantContent): string {
  const block = content.hashtags.map(tag => `#${tag}`).join(' ');
  return block ? `${content.caption}\n\n${block}` : content.caption;
}
