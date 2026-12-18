import { supabase as serviceSupabase } from './db';
import { resolveKnownAlias } from './nollywood_aliases';
export { serviceSupabase };

export type RawCandidate = {
  name: string;
  role?: string | null;
  creditType: 'actor' | 'crew';
  confidence: number;
  frameIndex?: number;
  frameSec?: number;
  videoSec?: number;
  frameSupport?: number;
  evidenceText?: string;
  sourceWorker: 'worker1' | 'worker2' | 'metadata';
};

export type VerifiedCredit = {
  personId: string;
  personName: string;
  role: 'actor' | 'producer' | 'director' | 'writer' | 'cinematographer' | 'editor' | 'sound' | 'costume' | 'makeup' | 'crew';
  characterName: string | null;
  billingOrder: number;
  consensusScore: number;
  verifiedSources: string[];
};

// Common Nollywood honorifics / titles to strip
const HONORIFICS = /^(?:Chief|Alhaja|Alhaji|Dr\.?|Doctor|Prof\.?|Professor|Pastor|Evang\.?|Evangelist|Otunba|Prince|Princess|King|Queen|Sir|Lady|Engr\.?|Amb\.?|Hon\.?)\s+/i;

// Roles / characters commonly OCR-glued as prefixes
const ROLE_PREFIXES = /^(?:Receptionist|Decedtionist|Stillphotographer|Still\s+Photographer|Bestboy|Best\s+Boy|Second\s+Unit(?:\s+Cameraman)?|Delivery\s+Man|Warder|Officer|Police(?:\s+Officer)?|Big\s+Lion|Armed\s+Robber|Dit|Subtitle|Costumier|Costume\s+Assts?|Costumer|Makeup(?:\s+Asst)?|Special\s+Effects|Cam\s+Tech|Props?\s+Sets?|Welfare|Security|Sound(?:\s+Recordist)?|Head\s+Of\s+Lights|Focus\s+Puller|Script(?:\s*supervisor)?|Artsist|Artist|Actor|Actress|Cast|Crew|Tattoo\s+Guy|Mama\s+Blessing|Board\s+Members?|Guests?|City\s+Guests?|Ity\s+Guests?)\s*[-:–]?\s+/i;

// Roles / characters commonly OCR-glued as suffixes
const ROLE_SUFFIXES = /\s+[-:–]?\s*(?:Scriptwriter|Script\s+Supervisor|Delivery\s+Man|Police\s+Officer|Stoneboy|Receptionist|Makeup|Set\s+Designer|Video\s+Bts|Spark|Costumier|Prop|Location|Continuity|Sound|Lights|Focus\s+Puller|Cam\s+Asst)$/i;

// Channel / watermark suffixes commonly attached to names
const WATERMARK_SUFFIXES = /\s+[-:–]?\s*(?:YT|YouTube|TV|Television|Channel)$/i;

// Post-nominal titles like (MON), (OON), (MFR), (JP)
const POST_NOMINALS = /\s*\((?:MON|OON|MFR|CFR|GCFR|CON|JP|SAN|OFR|FNA)\)/gi;

// Noise filtering for non-person strings
export const NOISE_WORDS = [
  'COMING SOON', 'NEXT WEEK', 'NOW SHOWING', 'SUBSCRIBE', 'LIKE AND SHARE',
  'COPYRIGHT', 'PRODUCTIONS', 'ENTERTAINMENT', 'PICTURES', 'STUDIOS', 'LIMITED',
  'SPECIAL THANKS', 'LOCATION', 'LOGISTICS', 'CAMERA ASSISTANT', 'LIGHTS',
  'CATERING', 'SECURITY', 'TRANSPORT', 'GENERATOR', 'WELFARE', 'MEDIA', 'GRAPHICS',
  'CLICK HERE', 'ALL RIGHTS RESERVED', 'THE END', 'CAST', 'CREW', 'FULL MOVIE',
  'SOUND MAN', 'PROP SET', 'PROPS SET', 'SET PROPS', 'ASS RF GAFFER', 'CAMERA ASST', 'FOCUS PULLER',
  'WE WOULD FOR YOU TO STAY CONNECTED', 'TILL DEATH', 'VOICE OVER ARTISTS',
  'BTS STILL PHOTOS', 'DATA WRANGLER', 'EXECUTIVE PRODUCERS', 'PRODUCER EXECUTIVE PRODUCER',
  'GRANDISH GLOBAL COMPANY', 'SEASON 3', 'NOLLYWOODMOVIES', 'NIGERIANMOVIES',
  'HOST OF OTHERS', 'AND MANY MORE', 'AND UNEXPECTED', 'AND INTENSE', 'AND STRONG',
  'HIDDEN BATTLES', 'THE MOVIE', 'LATEST MOVIE', 'OFFICIAL TRAILER', 'TEASER', 'SEASON',
  'PART 1', 'PART 2', 'PART 3', 'EPISODE', 'BLOCKBUSTER', 'RELOADED', 'UNCUT',
  'YANKID MEDIA PRO', 'JOYVISUAL', 'BOARD MEMBERS', 'BOARD MEMBER',
  'ITY GUESTS', 'CITY GUESTS', 'BIG FISH', 'MEDIA PRO'
];

export function normalizePersonName(raw: string): string {
  if (!raw) return '';
  let name = raw
    .replace(POST_NOMINALS, '')
    .replace(/\s*\([^)]*\)/g, ''); // strip any brackets

  // Strip multiple leading honorifics (e.g. "Chief Dr. Pete Edochie")
  while (HONORIFICS.test(name)) {
    name = name.replace(HONORIFICS, '').trim();
  }

  // Strip glued role prefixes and suffixes
  while (ROLE_PREFIXES.test(name)) {
    name = name.replace(ROLE_PREFIXES, '').trim();
  }
  while (ROLE_SUFFIXES.test(name)) {
    name = name.replace(ROLE_SUFFIXES, '').trim();
  }
  while (WATERMARK_SUFFIXES.test(name)) {
    name = name.replace(WATERMARK_SUFFIXES, '').trim();
  }

  name = name
    .replace(/[^\p{L}\p{N}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip trailing/leading punctuation
  name = name.replace(/^[.\s'-]+|[.\s'-]+$/g, '').trim();

  // Title case each word
  return name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export function canonicalNameKey(name: string): string {
  const norm = normalizePersonName(name).toLowerCase();
  return norm.replace(/[^a-z0-9]/g, '');
}

/** Levenshtein edit distance between two strings */
export function levenshtein(a: string, b: string): number {
  const an = a.length;
  const bn = b.length;
  if (an === 0) return bn;
  if (bn === 0) return an;
  const matrix = Array.from({ length: bn + 1 }, () => new Array(an + 1).fill(0));
  for (let i = 0; i <= an; i++) matrix[0][i] = i;
  for (let j = 0; j <= bn; j++) matrix[j][0] = j;

  for (let j = 1; j <= bn; j++) {
    for (let i = 1; i <= an; i++) {
      if (a[i - 1] === b[j - 1]) {
        matrix[j][i] = matrix[j - 1][i - 1];
      } else {
        matrix[j][i] = Math.min(
          matrix[j - 1][i - 1] + 1, // substitution
          matrix[j][i - 1] + 1,     // insertion
          matrix[j - 1][i] + 1      // deletion
        );
      }
    }
  }
  return matrix[bn][an];
}

/** Name similarity ratio between 0.0 and 1.0 (with token subset overlap check) */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizePersonName(a).toLowerCase();
  const nb = normalizePersonName(b).toLowerCase();
  if (na === nb) return 1.0;

  const ka = canonicalNameKey(a);
  const kb = canonicalNameKey(b);
  if (ka === kb) return 1.0;

  // Check word token overlap (e.g. "Femi Adebayo" vs "Femi Adebayo Salami")
  const wordsA = na.split(/\s+/).filter(w => w.length > 2);
  const wordsB = nb.split(/\s+/).filter(w => w.length > 2);
  if (wordsA.length >= 2 && wordsB.length >= 2) {
    const isASubsetOfB = wordsA.every(w => wordsB.includes(w));
    const isBSubsetOfA = wordsB.every(w => wordsA.includes(w));
    if (isASubsetOfB || isBSubsetOfA) {
      return 0.92; // High confidence alias/short-name match
    }
  }

  const maxLen = Math.max(ka.length, kb.length);
  if (maxLen === 0) return 1.0;
  const dist = levenshtein(ka, kb);
  return 1 - dist / maxLen;
}

export function normalizeRole(rawRole: string | null | undefined, creditType: 'actor' | 'crew'): VerifiedCredit['role'] {
  if (creditType === 'actor') return 'actor';
  if (!rawRole) return 'crew';

  const r = rawRole.toLowerCase();
  if (/director|directed\s+by/i.test(r) && !/photography|art\s+director|costume/i.test(r)) return 'director';
  if (/producer|produced\s+by|executive\s+producer/i.test(r)) return 'producer';
  if (/writer|screenplay|script|story/i.test(r)) return 'writer';
  if (/cinematograph|d\.?o\.?p\.?|director\s+of\s+photography|camera/i.test(r)) return 'cinematographer';
  if (/editor|editing|edited\s+by/i.test(r)) return 'editor';
  if (/sound|audio|boom/i.test(r)) return 'sound';
  if (/costume|wardrobe/i.test(r)) return 'costume';
  if (/makeup|make-up/i.test(r)) return 'makeup';

  return 'crew';
}

import { validateCreditsWithAi } from './ai_credit_validator';

// Group labels the credit-roll parser attaches to actors that are NOT characters.
const GENERIC_CAST_LABEL = /^(?:actor|actress|cast|casts|cast list|main cast|lead cast|supporting cast|additional cast|other cast|extra|extras|cameo|special appearance|guest|guests|featuring|artiste|artistes|artist|artists)$/i;

// Crowd/group labels a credit roll hangs over several un-named actors. These are
// not characters: committing "as Prisoners" is wrong for every actor it touches.
const GROUP_LABEL = /^(?:prisoners?|inmates?|guards?|warders?|soldiers?|police(?:men|man)?|officers?|villagers?|crowd|mob|thugs?|cultists?|dancers?|singers?|students?|pupils?|nurses?|doctors?|patients?|customers?|traders?|passengers?|mourners?|congregation|church\s+members?|board\s+members?|members?|others?|friends?|neighbours?|neighbors?|family|kids|children|twins)$/i;

// Crew job descriptors that reach the character slot when the roll's columns are
// misread. normalizeRole() only recognises the canonical departments, so these
// slip through as plausible-looking "characters".
const CREW_DESCRIPTOR = /\b(?:assistant|asst|operator|gaffer|grip|best\s+boy|continuity|colou?rist|subtitler|translator|dop|focus\s+puller|wrangler|runner|production|unit|location|logistics|welfare|catering|publicist|still|stills|bts|graphics?|poster|art\s+director|set\s+design|wardrobe|costumier|props?|armou?rer|driver|security)\b/i;

/**
 * For an actor observation the parser stores the character in `role`. Decide
 * whether a given value is usable as a character name rather than a group
 * heading or a crew job title.
 */
export function characterCandidate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed.length > 60) return null;
  if (GENERIC_CAST_LABEL.test(trimmed)) return null;
  if (GROUP_LABEL.test(trimmed)) return null;
  if (CREW_DESCRIPTOR.test(trimmed)) return null;
  // A crew job title is never a character name.
  if (normalizeRole(trimmed, 'crew') !== 'crew') return null;
  if (NOISE_WORDS.some((nw) => trimmed.toUpperCase().includes(nw))) return null;
  return trimmed;
}

export type CharacterSplitKind = 'explicit' | 'positional' | 'none';

const CHARACTER_HINT = /\b(?:MR|MRS|MISS|MS|DR|DOCTOR|PROF|PROFESSOR|PRINCIPAL|TEACHER|KING|QUEEN|CHIEF|PRINCE|PRINCESS|PASTOR|IMAM|ALFA|BABA|MAMA|MOTHER|FATHER|OFFICER|POLICE|INSPECTOR|LAWYER|BARRISTER|NURSE|JUDGE|ELDER|LANDLORD|LANDLADY|CHAIRMAN|MADAM|SIR|MAID|GUARD|GATEMAN|GATE MAN|BOSS|DRIVER|WIFE|HUSBAND|SON|DAUGHTER|FRIEND|NEIGHBOUR|NEIGHBOR|CUSTOMER|VENDOR|VILLAGER|CHILD|RECEPTIONIST|BESTIE|GIRLFRIEND|BOYFRIEND|EXTRA|LADY)\b/i;

export function extractCharacterFromName(
  raw: string,
): { name: string; characterName: string | null; split: CharacterSplitKind } {
  if (!raw) return { name: '', characterName: null, split: 'none' };
  const clean = raw.trim();

  // 1. Explicit separators: "Rhoda Inaju as Kemi", "Rhoda Inaju - Kemi", "Rhoda Inaju (Kemi)"
  const asMatch = clean.match(/^(.+?)\s+(?:as|AS|role\s+of|featuring\s+as)\s+(.+)$/i);
  if (asMatch) {
    return { name: asMatch[1].trim(), characterName: asMatch[2].trim(), split: 'explicit' };
  }

  const dashMatch = clean.match(/^(.+?)\s+[-–:]\s+(.+)$/);
  if (dashMatch) {
    return { name: dashMatch[1].trim(), characterName: dashMatch[2].trim(), split: 'explicit' };
  }

  const parenMatch = clean.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (parenMatch) {
    return { name: parenMatch[1].trim(), characterName: parenMatch[2].trim(), split: 'explicit' };
  }

  // 2. Multi-word string splitting (3 to 5 words):
  // E.g. "MARTINS SAM Sunny", "Martins Sam Sunny", "RHODA INAJU Kemi", "Rhoda Inaju Kemi", "ADEBAYO AYODIMEJI Camera Man"
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 3 && words.length <= 5) {
    const actorName = `${words[0]} ${words[1]}`;
    const characterName = words.slice(2).join(' ');
    // Positional guess only: with no separator this is indistinguishable from a
    // three-part personal name ("Issa Lateef Fesemule", "Mercy Johnson Okojie").
    // Callers must corroborate before trusting the character half.
    return {
      name: actorName,
      characterName: characterName,
      split: 'positional',
    };
  }

  return { name: clean, characterName: null, split: 'none' };
}

/**
 * Fuzzy search for an existing person in Lumi's people database.
 * 1. Full string match check (to preserve existing legitimate 3-word stars like "Mercy Johnson Okojie")
 * 2. Extract embedded character roles (e.g. "Rhoda Inaju Kemi" -> Rhoda Inaju + Kemi)
 * 3. Alias dictionary resolution (e.g. Erekere -> Michael Olalekan Adeyemi)
 * 4. Exact case-insensitive match on 2-word actor name (prioritizing stars by film_count)
 * 5. Surname / First name search prioritized by film_count with Levenshtein similarity >= 85%
 * 6. Prefix sub-slice search (e.g. "Rhoda Inaju Kemi" -> Rhoda Inaju match in DB)
 */
export async function findPersonWithFuzzyMatch(name: string): Promise<{ id: string; name: string; characterName?: string } | null> {
  if (!name || name.trim().length < 2) return null;

  const rawClean = normalizePersonName(name);
  if (!rawClean || rawClean.length < 2) return null;

  // 1. Direct search on full candidate name FIRST
  // (Preserves existing 3-word star entries in DB like "Mercy Johnson Okojie", "Yomi Fash Lanso")
  const { data: fullDirectHits } = await serviceSupabase
    .from('people')
    .select('id, name, film_count')
    .ilike('name', rawClean)
    .order('film_count', { ascending: false, nullsFirst: false })
    .limit(1);

  if (fullDirectHits && fullDirectHits.length > 0) {
    return { ...fullDirectHits[0] };
  }

  const extracted = extractCharacterFromName(name);
  let detectedCharacter = extracted.characterName;

  // Check known aliases first (e.g. Erekere -> Michael Olalekan Adeyemi, MC Lively -> Michael Sani Amanesi)
  const aliasResolved = resolveKnownAlias(extracted.name || name);
  const targetName = normalizePersonName(aliasResolved || extracted.name || name);
  if (!targetName || targetName.length < 2) return null;

  // 2. Direct ILIKE on target 2-word actor name ordered by film_count
  const { data: directFind } = await serviceSupabase
    .from('people')
    .select('id, name, film_count')
    .ilike('name', targetName)
    .order('film_count', { ascending: false, nullsFirst: false })
    .limit(1);

  const directHit = directFind && directFind.length > 0 ? directFind[0] : null;
  // If exact match has > 0 films, return immediately
  if (directHit && (directHit.film_count || 0) > 0) {
    return { ...directHit, characterName: detectedCharacter || undefined };
  }

  // 3. Token search & Surname fallback search (ordered by film_count)
  const parts = targetName.split(/\s+/).filter(w => w.length > 2);
  if (parts.length >= 2) {
    const surname = parts[parts.length - 1];
    const { data: surnameHits } = await serviceSupabase
      .from('people')
      .select('id, name, film_count')
      .ilike('name', `%${surname}%`)
      .order('film_count', { ascending: false, nullsFirst: false })
      .limit(30);

    if (surnameHits && surnameHits.length > 0) {
      for (const hit of surnameHits) {
        const sim = nameSimilarity(hit.name, targetName);
        if (sim >= 0.85) {
          return { ...hit, characterName: detectedCharacter || undefined };
        }
      }
    }

    const firstName = parts[0];
    if (firstName.length >= 4) {
      const { data: firstHits } = await serviceSupabase
        .from('people')
        .select('id, name, film_count')
        .ilike('name', `%${firstName}%`)
        .order('film_count', { ascending: false, nullsFirst: false })
        .limit(20);

      if (firstHits && firstHits.length > 0) {
        for (const hit of firstHits) {
          const sim = nameSimilarity(hit.name, targetName);
          if (sim >= 0.85) {
            return { ...hit, characterName: detectedCharacter || undefined };
          }
        }
      }
    }
  }

  // 4. Prefix sub-slice search for multi-word candidate strings (e.g. "Rhoda Inaju Kemi")
  if (parts.length >= 3) {
    for (let len = parts.length - 1; len >= 2; len--) {
      const prefixCandidate = parts.slice(0, len).join(' ');
      const characterCandidate = parts.slice(len).join(' ');

      const { data: prefixHits } = await serviceSupabase
        .from('people')
        .select('id, name, film_count')
        .ilike('name', prefixCandidate)
        .order('film_count', { ascending: false, nullsFirst: false })
        .limit(1);

      if (prefixHits && prefixHits.length > 0) {
        return {
          id: prefixHits[0].id,
          name: prefixHits[0].name,
          characterName: detectedCharacter || characterCandidate,
        };
      }

      // Token search on prefixCandidate
      const pParts = prefixCandidate.split(/\s+/).filter(w => w.length > 2);
      if (pParts.length >= 2) {
        const { data: pHits } = await serviceSupabase
          .from('people')
          .select('id, name, film_count')
          .ilike('name', `%${pParts[0]}%${pParts[pParts.length - 1]}%`)
          .order('film_count', { ascending: false, nullsFirst: false })
          .limit(5);

        if (pHits && pHits.length > 0) {
          for (const hit of pHits) {
            if (nameSimilarity(hit.name, prefixCandidate) >= 0.85) {
              return {
                id: hit.id,
                name: hit.name,
                characterName: detectedCharacter || characterCandidate,
              };
            }
          }
        }
      }
    }
  }

  // Fallback to direct hit if found
  if (directHit) {
    return { ...directHit, characterName: detectedCharacter || undefined };
  }

  return null;
}

/**
 * Worker 3: The Consensus & Reconciliation Engine
 */
export async function reconcileAndVerifyCredits(
  filmId: string,
  worker1Candidates: RawCandidate[],
  worker2Candidates: RawCandidate[],
  metadataCandidates: RawCandidate[] = [],
  filmTitle: string = 'Film'
): Promise<VerifiedCredit[]> {
  const allRaw = [...worker1Candidates, ...worker2Candidates, ...metadataCandidates];

  if (!allRaw.length) return [];

  // Group raw observations by canonical name clusters
  type NameCluster = {
    canonicalName: string;
    variants: string[];
    observations: RawCandidate[];
    maxConfidence: number;
    frameSupport: number;
    roles: Set<string>;
    creditType: 'actor' | 'crew';
    characterNames: Set<string>;
    // For actors the parser puts the CHARACTER in `role`; count every reading so
    // the most-supported spelling wins instead of the arbitrary first one.
    characterVotes: Map<string, number>;
    sources: Set<string>;
  };

  const clusters: NameCluster[] = [];

  for (const obs of allRaw) {
    const aliasMatch = resolveKnownAlias(obs.name);
    const resolvedRaw = aliasMatch || obs.name;
    const extracted = extractCharacterFromName(resolvedRaw);
    const cleanName = normalizePersonName(extracted.name);
    if (!cleanName || cleanName.length < 3 || cleanName.split(' ').length < 2) continue;

    // Ignore character roles turned into people
    if (/^(?:brother|bro|sister|sis|uncle|aunty|aunt|mama|baba|papa|pappy|omo|elegbon|olori|pastor|officer|police|inspector|board|members?|guests?|extras?|dancers?|tattoo|ghost|big\s+fish)\b/i.test(cleanName)) {
      continue;
    }
    // Ignore corporate / business entities / departments
    if (/\b(?:agency|ventures|enterprises|properties|limited|ltd|holdings|services|company|studio|studios|productions?|props?|costumes|media(?:\s*pro)?|visuals?|concepts?|pictures|channel|network|tv|board\s*members?|ity\s*guests?|city\s*guests?|props?\s*sets?|set\s*props?)\b/i.test(cleanName)) {
      continue;
    }

    const isNoise = NOISE_WORDS.some(nw => cleanName.toUpperCase().includes(nw));
    if (isNoise) continue;

    let matchedCluster = clusters.find(c => nameSimilarity(c.canonicalName, cleanName) >= 0.88);

    if (!matchedCluster) {
      matchedCluster = {
        canonicalName: cleanName,
        variants: [cleanName],
        observations: [],
        maxConfidence: 0,
        frameSupport: 0,
        roles: new Set(),
        creditType: obs.creditType,
        characterNames: new Set(),
        characterVotes: new Map(),
        sources: new Set(),
      };
      if (extracted.characterName) {
        matchedCluster.characterNames.add(extracted.characterName);
      }
      clusters.push(matchedCluster);
    } else {
      if (!matchedCluster.variants.includes(cleanName)) {
        matchedCluster.variants.push(cleanName);
      }
      if (extracted.characterName) {
        matchedCluster.characterNames.add(extracted.characterName);
      }
      // Prefer clean 2-to-3 word names over longer contaminated strings with glued roles/characters
      const incomingWordCount = cleanName.split(' ').length;
      const canonicalWordCount = matchedCluster.canonicalName.split(' ').length;
      if (canonicalWordCount > 3 && incomingWordCount >= 2 && incomingWordCount <= 3) {
        matchedCluster.canonicalName = cleanName;
      } else if (canonicalWordCount < 2 && incomingWordCount >= 2) {
        matchedCluster.canonicalName = cleanName;
      }
    }

    matchedCluster.observations.push(obs);
    matchedCluster.maxConfidence = Math.max(matchedCluster.maxConfidence, obs.confidence);
    matchedCluster.frameSupport += (obs.frameSupport || 1);
    matchedCluster.sources.add(obs.sourceWorker);

    if (obs.role) {
      matchedCluster.roles.add(obs.role);
    }

    // Collect character readings for actors, weighted by how many frames backed
    // this observation, so a one-frame misread loses to a repeated one.
    if (obs.creditType === 'actor') {
      const frames = Math.max(1, obs.frameSupport || 1);

      // A positional split had no separator to go on, so on a single frame it is
      // just as likely to be slicing a three-part personal name. This is how the
      // Gaffer Assistant "Issa Lateef Fesemule" became an actor playing his own
      // surname. Require a second frame before such a reading may vote at all;
      // explicit "X as Y" splits need no corroboration.
      const positionalUncorroborated = extracted.split === 'positional' && frames < 2;

      const readings: Array<string | null | undefined> = [
        positionalUncorroborated ? null : extracted.characterName,
        obs.role,
      ];

      for (const raw of readings) {
        const character = characterCandidate(raw);
        if (!character) continue;
        matchedCluster.characterVotes.set(
          character,
          (matchedCluster.characterVotes.get(character) || 0) + frames,
        );
      }
    }
  }

  if (!clusters.length) return [];

  const verifiedCredits: VerifiedCredit[] = [];
  const processedActorIds = new Set<string>(); // GUARANTEE 0 DUPLICATE ACTORS IN BATCH
  const processedPairs = new Set<string>();

  // 1. First Pass: Check which candidates are ALREADY verified in Lumi's people directory
  const unresolvedClusters: typeof clusters = [];
  const resolvedDbPeople = new Map<string, { id: string; name: string }>();

  for (const cluster of clusters) {
    const dbPerson = await findPersonWithFuzzyMatch(cluster.canonicalName);
    if (dbPerson) {
      resolvedDbPeople.set(cluster.canonicalName.toLowerCase(), dbPerson);
    } else {
      unresolvedClusters.push(cluster);
    }
  }

  if (resolvedDbPeople.size > 0) {
    console.log(`   📚 DB Directory: Auto-approved ${resolvedDbPeople.size} known persons from database`);
  }

  // 2. Second Pass: Consult AI Validation Gate ONLY for candidates NOT in the database
  const aiResultLookup = new Map<string, any>();
  if (unresolvedClusters.length > 0) {
    console.log(`   🤖 AI Validation Gate: Checking ${unresolvedClusters.length} unverified candidates...`);
    const candidatesForAi = unresolvedClusters.map(c => ({
      raw: c.canonicalName,
      role: Array.from(c.roles)[0] || (c.creditType === 'actor' ? 'actor' : 'crew'),
      creditType: c.creditType,
    }));

    const aiValidations = await validateCreditsWithAi(filmTitle, candidatesForAi);
    for (const res of aiValidations) {
      aiResultLookup.set(res.raw.toLowerCase(), res);
    }
  } else {
    console.log(`   ✨ All candidates already matched verified database people (AI gate call not needed).`);
  }

  let billingOrder = 1;

  for (const cluster of clusters) {
    let dbPerson = resolvedDbPeople.get(cluster.canonicalName.toLowerCase()) || null;
    let aiCheck = aiResultLookup.get(cluster.canonicalName.toLowerCase());

    // If not directly found in DB, check AI validation
    if (!dbPerson) {
      if (aiCheck && (!aiCheck.isValidHumanName || aiCheck.confidence < 85)) {
        console.log(`      🗑️  AI Rejected: "${cluster.canonicalName}" (${aiCheck.rejectionReason || 'Invalid name/role'})`);
        continue;
      }

      // If AI suggested a corrected name (e.g. fixed OCR typo), check DB again
      if (aiCheck?.cleanName && aiCheck.cleanName !== cluster.canonicalName) {
        dbPerson = await findPersonWithFuzzyMatch(aiCheck.cleanName);
      }
    }

    const isKnownStar = dbPerson !== null;
    let personId = dbPerson?.id;
    let finalPersonName = dbPerson?.name || aiCheck?.cleanName || cluster.canonicalName;

    // Only create a person if:
    // 1. Not found via fuzzy match in entire Lumi directory
    // 2. AND AI confirmed with >= 80% confidence or multi-source/frame support
    if (!personId) {
      const isHighConfidence = aiCheck && aiCheck.isValidHumanName && aiCheck.confidence >= 80;
      const isMultiSource = cluster.sources.size >= 2 || cluster.frameSupport >= 2;
      if (isHighConfidence || (aiCheck?.isValidHumanName && isMultiSource)) {
        const baseSlug = finalPersonName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
        const { data: created, error: pErr } = await serviceSupabase
          .from('people')
          .insert({
            name: finalPersonName,
            slug: `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`,
            known_for_department: cluster.creditType === 'actor' ? 'Acting' : 'Directing',
          })
          .select('id, name')
          .single();

        if (pErr) {
          console.error(`Error auto-creating verified person ${finalPersonName}:`, pErr.message);
          continue;
        }
        personId = created.id;
        finalPersonName = created.name;
        console.log(`      ✨ Verified New Person Added to Directory: "${finalPersonName}"`);
      } else {
        console.log(`      ⏭️  Skipped (Uncertain / Not in DB): "${cluster.canonicalName}"`);
        continue;
      }
    }

    if (!personId) continue;

    // ZERO-DUPLICATE ACTOR RULE
    if (cluster.creditType === 'actor') {
      if (processedActorIds.has(personId)) {
        continue;
      }
      processedActorIds.add(personId);
    }

    const roleString = aiCheck?.normalizedRole || Array.from(cluster.roles)[0] || (cluster.creditType === 'actor' ? 'actor' : 'crew');
    const normalizedRole = normalizeRole(roleString, cluster.creditType);

    const pairKey = `${personId}:${normalizedRole}`;
    if (processedPairs.has(pairKey)) {
      continue;
    }
    processedPairs.add(pairKey);

    let consensusScore = isKnownStar ? 0.95 : (aiCheck?.confidence ? aiCheck.confidence / 100 : 0.85);

    // Best-supported character reading, then anything the name string carried,
    // then whatever the DB lookup recovered. Previously this only ever used the
    // DB value, so every newly-created actor was committed with no character.
    const bestCharacter = cluster.creditType === 'actor'
      ? ([...cluster.characterVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
        ?? characterCandidate([...cluster.characterNames][0])
        ?? (dbPerson as any)?.characterName
        ?? null)
      : null;

    verifiedCredits.push({
      personId,
      personName: finalPersonName,
      role: normalizedRole,
      characterName: bestCharacter,
      billingOrder: billingOrder++,
      consensusScore: Number(consensusScore.toFixed(2)),
      verifiedSources: Array.from(cluster.sources),
    });
  }

  return verifiedCredits;
}

/**
 * Commits verified credits directly into Supabase `credits` table.
 * Strictly guarantees ZERO duplicate actor credits and zero duplicate (person, role) pairs.
 */
export async function commitVerifiedCredits(filmId: string, credits: VerifiedCredit[]): Promise<number> {
  if (!credits.length) return 0;

  // Fetch all existing credits for this film to prevent duplicates
  const [{ data: existingCredits }, { data: suppressions }] = await Promise.all([
    serviceSupabase
      .from('credits')
      .select('person_id, role')
      .eq('film_id', filmId),
    serviceSupabase
      .from('actor_credit_suppressions')
      .select('person_id, role')
      .eq('film_id', filmId),
  ]);

  const suppressedPairSet = new Set<string>(
    ((suppressions || []) as any[]).map(
      (sup) => `${sup.person_id}:${String(sup.role || 'actor').trim().toLowerCase()}`,
    ),
  );

  const existingPairSet = new Set<string>();
  const existingActors = new Set<string>();
  for (const ex of (existingCredits || []) as any[]) {
    existingPairSet.add(`${ex.person_id}:${ex.role}`);
    if (ex.role === 'actor') {
      existingActors.add(ex.person_id);
    }
  }

  let inserted = 0;
  const batchInsertedPairs = new Set<string>();
  const batchInsertedActors = new Set<string>();

  for (const c of credits) {
    const pairKey = `${c.personId}:${c.role}`;

    // 0. Respect credits explicitly removed by the verified profile owner
    if (suppressedPairSet.has(`${c.personId}:${String(c.role || 'actor').trim().toLowerCase()}`)) {
      continue;
    }

    // 1. Never add the same person twice for the same role under the same movie
    if (existingPairSet.has(pairKey) || batchInsertedPairs.has(pairKey)) {
      continue;
    }

    // 2. Never add multiple actor credits for the same person under the same movie
    if (c.role === 'actor' && (existingActors.has(c.personId) || batchInsertedActors.has(c.personId))) {
      continue;
    }

    const { error } = await serviceSupabase.from('credits').insert({
      film_id: filmId,
      person_id: c.personId,
      role: c.role,
      character_name: c.characterName,
      billing_order: c.billingOrder,
      source: 'harvest_consensus',
    });

    if (!error) {
      inserted++;
      existingPairSet.add(pairKey);
      batchInsertedPairs.add(pairKey);
      if (c.role === 'actor') {
        existingActors.add(c.personId);
        batchInsertedActors.add(c.personId);
      }
    } else {
      console.error(`  -> Failed to insert credit for ${c.personName}:`, error.message);
    }
  }

  return inserted;
}
