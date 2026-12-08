import { canonicalizeRole, CREW_ROLES, normalizeRole } from './creditRoles';
import {
  foldPersonText,
  matchesCompositeIdentity,
  matchesPersonAlias,
  namesLookSame,
  namesNearMatch,
  personAliasKey,
  personNameTokens,
  pickAutoMatch,
  rankPersonMatch,
  sortedNameKey,
} from './personNameMatch';

const KNOWN_CREW_VALUES = new Set(CREW_ROLES.map((r) => r.value));

const CREW_ROLE_KEYWORDS = [
  'director', 'producer', 'executive producer', 'line producer', 'writer', 'written by',
  'screenplay', 'story', 'script supervisor', 'continuity', 'cinematographer',
  'director of photography', 'dop', 'd o p', 'camera', 'focus puller', '1st ac', '2nd ac',
  'dit', 'data wrangler', 'data management', 'editor', 'colorist', 'colourist', 'vfx',
  'visual effects', 'motion graphics', 'sound', 'boom', 'foley', 'dialogue', 'final mix',
  'music', 'score', 'composer', 'gaffer', 'best boy', 'grip', 'dolly', 'swing', 'lighting',
  'art director', 'production designer', 'set designer', 'set dresser', 'props', 'property',
  'costume', 'costumier', 'wardrobe', 'makeup', 'make up', 'hair', 'barber', 'wigs',
  'prosthetics', 'sfx', 'driver', 'truck', 'medic', 'medical', 'caterer', 'catering',
  'welfare', 'logistics', 'chaperone', 'chapereone', 'runner', 'production assistant',
  'production manager', 'unit production', 'assistant director', 'casting', 'locations',
  'location', 'bts', 'videographer', 'photographer', 'content creator', 'stills', 'stunt',
  'stunts', 'subtitle', 'subtitles', 'sanitation', 'voice over', 'general counsel',
  'post production', 'finishing', 'additional footage', 'management team', 'coordinator',
  'co-ordinator', 'supervising', 'supervisor', 'technician', 'cam tech',
];

const CREW_HEADING_KEYWORDS = [
  'crew', 'department', 'dept', 'production', 'post production', 'camera', 'sound',
  'costume', 'costumier', 'makeup', 'hair', 'grip', 'lighting', 'art', 'property',
  'script', 'ad department', 'sound dept', 'technical', 'for ', 'music', 'editorial',
];

const CAST_HEADING_KEYWORDS = ['cast', 'actors', 'starring', 'performers', 'characters'];

const GENERIC_EMPTY_ROLES = new Set([
  '', 'cast', 'crew', 'staff', 'member', 'other', 'uncredited', 'unknown', 'tbd', 'n/a', 'na',
]);

const GENERIC_EMPTY_CHARACTERS = new Set([
  '', 'actor', 'actress', 'cast', 'extra', 'role', 'character', 'uncredited', 'unknown', 'tbd', 'n/a', 'na',
]);

const ORGANIZATION_TOKENS = new Set([
  'studio', 'studios', 'media', 'production', 'productions', 'films', 'film',
  'pictures', 'entertainment', 'concepts', 'concept', 'services', 'rentals',
  'rental', 'casting', 'collective', 'concierge', 'catering', 'house', 'records',
  'agency', 'group', 'limited', 'ltd', 'inc', 'llc',
]);

const ROLE_ACRONYMS = new Set([
  'pa', 'ac', 'dp', 'dop', 'dit', 'sfx', 'vfx', 'gfx', 'bts', 'mc', 'dj', 'aig', 'ad', 'upm',
]);

const PERSON_GUILD_TAGS = new Set([
  'cdgn', 'css', 'dgn', 'amp', 'agn', 'tampan', 'vfx', 'bts', 'pa', 'dop', 'dp', 'dir', 'sic',
]);

const EDITORIAL_PAREN_RE = /\((?:spelled|misspelled|credited\s+as|not\s+listed|uncredited|as\s+credited|sic|typo)[^)]*\)/gi;
const EDITORIAL_BRACKET_RE = /\[(?:spelled|misspelled|credited\s+as|not\s+listed|uncredited|as\s+credited|sic|typo)[^\]]*\]/gi;
const PLACEHOLDER_NAME_RE = /^(?:—|–|-|\.|n\/a|na|none|nil|tbd|unknown|anonymous|uncredited|not\s+listed(?:\s+in\s+credits)?|not\s+credited|not\s+specified|\?+)$/i;

export function stripEditorialAnnotations(value) {
  return stripMarkdownInline(value)
    .replace(EDITORIAL_PAREN_RE, ' ')
    .replace(EDITORIAL_BRACKET_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isPlaceholderPersonName(value) {
  const cleaned = stripEditorialAnnotations(value)
    .replace(/^[()[\]\s]+|[()[\]\s]+$/g, '')
    .trim();
  return !cleaned || PLACEHOLDER_NAME_RE.test(cleaned);
}

/** Strip markdown emphasis (**bold**, *italic*, __bold__, _italic_). */
export function stripMarkdownInline(value) {
  let out = String(value || '').trim();
  // Remove paired emphasis repeatedly so nested markdown drops cleanly
  for (let i = 0; i < 3; i += 1) {
    out = out
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/__([^_\n]+)__/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, '$1$2');
  }
  return out.replace(/\s+/g, ' ').trim();
}

function smartTitleCaseToken(word, wordIndex = 0) {
  if (!word) return '';
  if (/^[A-Z]\.(?:[A-Z]\.)+$/.test(word)) return word.toUpperCase();
  return word
    .split('-')
    .map((part, partIdx) => {
      if (!part) return '';
      const lower = part.toLowerCase();
      if (wordIndex > 0 && partIdx === 0 && (lower === 'aka' || lower === 'for')) return lower;
      if (part.includes("'")) {
        const [head, ...rest] = lower.split("'");
        const capHead = head ? head.charAt(0).toUpperCase() + head.slice(1) : '';
        return [capHead, ...rest.map((r) => (r.length <= 2 ? r : r.charAt(0).toUpperCase() + r.slice(1)))].join("'");
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('-');
}

/**
 * Clean a raw person name into a human-friendly display name while preserving
 * authentic mixed-case inputs and normalizing ALL CAPS + stray hyphen spaces.
 */
export function formatDisplayName(rawName) {
  const cleaned = stripMarkdownInline(rawName)
    .replace(/(^|\s)[0-9]{1,3}[.)]\s+/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const letters = cleaned.replace(/[^a-zA-Z]/g, '');
  const isAllCaps = Boolean(letters && letters === letters.toUpperCase());
  const isAllLower = Boolean(letters && letters === letters.toLowerCase());
  if (!isAllCaps && !isAllLower) return cleaned;

  return cleaned
    .split(' ')
    .map((tok, idx) => {
      if (/^\(.+\)$/.test(tok)) {
        const inner = tok.slice(1, -1);
        if (PERSON_GUILD_TAGS.has(inner.toLowerCase())) return `(${inner.toUpperCase()})`;
        return `(${inner.split(' ').map((t, subIdx) => smartTitleCaseToken(t, subIdx)).join(' ')})`;
      }
      return smartTitleCaseToken(tok, idx);
    })
    .join(' ');
}

export function formatCharacterLabel(rawCharacter) {
  const cleaned = stripMarkdownInline(rawCharacter).replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const letters = cleaned.replace(/[^a-zA-Z]/g, '');
  const isAllCaps = Boolean(letters && letters === letters.toUpperCase());
  if (!isAllCaps) return cleaned;

  return cleaned
    .split(' ')
    .map((word) => {
      const bare = word.toLowerCase().replace(/[^a-z]/g, '');
      if (ROLE_ACRONYMS.has(bare)) return word.toUpperCase();
      return smartTitleCaseToken(word);
    })
    .join(' ');
}

/**
 * Detect whether a name is a studio / vendor entity rather than an individual,
 * and strip trailing "FOR <STUDIO>" notes from individual names.
 */
export function normalizeParsedPersonEntry(rawEntry) {
  let working = stripEditorialAnnotations(rawEntry)
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  if (!working || isPlaceholderPersonName(working)) {
    return {
      raw: rawEntry,
      displayName: '',
      baseName: '',
      aliases: [],
      companyNote: '',
      isOrganization: false,
      searchQueries: [],
    };
  }

  let companyNote = '';
  // e.g. "SOMTOCHUKWU ONUBOGU FOR SCHUCKS MEDIA" or "Annick Reifer for Cottage Collective"
  const forMatch = working.match(/^(.+?)\s+\bfor\s+([A-Za-z0-9&'.\-\s]+)$/i);
  if (forMatch && forMatch[1].trim().split(/\s+/).length >= 2) {
    working = forMatch[1].trim();
    companyNote = formatDisplayName(forMatch[2].trim());
  }

  const aliases = [];
  // Extract *(aka Foo Bar)*, (Nickname), or [Tom City] tags cleanly before stripping parens/brackets
  const bracketMatches = [...working.matchAll(/\(([^)]+)\)|\[([^\]]+)\]/g)];
  for (const match of bracketMatches) {
    const rawInner = match[1] ?? match[2] ?? '';
    const inner = stripMarkdownInline(rawInner)
      .replace(/^a\.?k\.?a\.?:?\s+/i, '')
      .replace(/^[_\s]+|[_\s]+$/g, '')
      .trim();
    if (!inner) continue;
    if (PERSON_GUILD_TAGS.has(inner.toLowerCase())) continue;
    if (/^\d+$/.test(inner)) continue;
    if (inner.length >= 2) {
      aliases.push(formatDisplayName(inner));
    }
  }

  const strippedBase = working
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  // Handle un-parenthesized "Name aka Moniker"
  let baseNameRaw = strippedBase;
  const inlineAka = strippedBase.match(/^(.+?)\s+a\.?k\.?a\.?\s+(.+)$/i);
  if (inlineAka) {
    baseNameRaw = inlineAka[1].trim();
    aliases.push(formatDisplayName(inlineAka[2].trim()));
  }

  const baseName = formatDisplayName(baseNameRaw || working);
  const dedupedAliases = [...new Set(aliases.filter((a) => foldPersonText(a) && foldPersonText(a) !== foldPersonText(baseName)))];

  const baseTokens = foldPersonText(baseName)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const isOrganization =
    /^for\s+/i.test(working) ||
    baseTokens.some((t) => ORGANIZATION_TOKENS.has(t));

  const searchQueries = [];
  if (baseName) searchQueries.push(baseName);
  for (const alias of dedupedAliases) {
    // Only search standalone alias when it looks like a distinct stage name/moniker (>= 3 chars)
    if (alias.replace(/[^a-zA-Z0-9]/g, '').length >= 3) {
      searchQueries.push(alias);
    }
  }

  return {
    raw: stripMarkdownInline(rawEntry),
    displayName: baseName,
    baseName,
    aliases: dedupedAliases,
    companyNote,
    isOrganization,
    searchQueries: [...new Set(searchQueries)],
  };
}

/** Split comma/semicolon-separated person names outside parentheses. */
export function splitPeopleNames(rawValue) {
  const input = String(rawValue || '').trim();
  if (!input) return [];

  const parts = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '(' || ch === '[') depth += 1;
    else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;

    if (depth === 0 && (ch === ',' || ch === ';')) {
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

/** Determine whether a label clearly refers to a film crew department/function. */
export function isLikelyCrewRole(label) {
  const cleaned = stripMarkdownInline(label);
  const norm = normalizeRole(cleaned);
  if (!norm) return false;

  const canon = canonicalizeRole(cleaned);
  if (KNOWN_CREW_VALUES.has(canon) && canon !== 'actor') return true;

  // Ambiguous role names inside Cast ("Chef", "Lawyer", "President", "Newscaster", "Hunter")
  // must stay characters when inside a Cast section; this function only answers whether
  // the label looks like a crew/technical role.
  return CREW_ROLE_KEYWORDS.some((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\b)${escaped}(?:$|\\b|s\\b)`, 'i').test(norm);
  });
}

const IGNORED_HEADING_KEYWORDS = [
  'notes', 'note', 'trivia', 'synopsis', 'summary', 'disclaimer', 'references', 'sources',
];

function classifyHeadingSection(headingText, currentSection) {
  const clean = stripMarkdownInline(headingText).toLowerCase();
  if (!clean) return { section: currentSection, departmentHint: '' };

  if (IGNORED_HEADING_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(clean))) {
    return { section: 'ignore', departmentHint: stripMarkdownInline(headingText) };
  }
  if (CAST_HEADING_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(clean)) && !clean.includes('chaperone')) {
    return { section: 'cast', departmentHint: stripMarkdownInline(headingText) };
  }
  if (
    /^for\s+/i.test(clean) ||
    CREW_HEADING_KEYWORDS.some((kw) => {
      const k = kw.trim();
      const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(clean);
    })
  ) {
    return { section: 'crew', departmentHint: stripMarkdownInline(headingText) };
  }
  return { section: currentSection, departmentHint: stripMarkdownInline(headingText) };
}

function extractTitleMetadata(headingText, filename = '') {
  const raw = stripMarkdownInline(headingText || filename.replace(/\.(md|txt)$/i, '').replace(/[_-]+/g, ' '));
  if (!raw) return { title: '', year: null, typeHint: null };

  const isSeries = /\bseries\b/i.test(raw);
  const yearMatch = raw.match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  const stripped = raw
    .replace(/\s*[—–-]\s*(?:full\s+)?(?:cast\s*(?:and|&)\s*crew|cast\s*list|crew\s*list|credits).*$/i, '')
    .replace(/\((?:19\d{2}|20\d{2})(?:\s+series)?\)/gi, '')
    .replace(/\(\s*series\s*\)/gi, '')
    .replace(/\bcast\s*(?:and|&)\s*crew\b/gi, '')
    .replace(/\bcast\s*list\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: stripped || raw,
    year,
    typeHint: isSeries ? 'series' : null,
  };
}

function parseTableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => stripMarkdownInline(c));
  return cells.length >= 2 ? cells : null;
}

function isMarkdownTableSeparator(cells) {
  return Array.isArray(cells) && cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s+/g, '')));
}

function inferTableLayout(headerCells, currentSection) {
  const normalized = (headerCells || []).map((h) => String(h || '').trim().toLowerCase());

  const isOrderHeader = (h) =>
    /^(?:#|no\.?|order|billing|billing\s*order|pos|position|rank|seq|sequence|s\/n)$/i.test(h) ||
    /\b(billing\s*order|s\/n|serial)\b/i.test(h);
  const isNameHeader = (h) =>
    /\b(actor|actress|cast|name|talent|person|performer|artist|member|crew\s*member)\b/i.test(h);
  const isRoleHeader = (h) =>
    !isOrderHeader(h) &&
    /\b(role|character|part|department|function|credit|job|title|position)\b/i.test(h);

  let orderCol = normalized.findIndex(isOrderHeader);
  let nameCol = normalized.findIndex((h, idx) => idx !== orderCol && isNameHeader(h));
  let roleCol = normalized.findIndex((h, idx) => idx !== orderCol && idx !== nameCol && isRoleHeader(h));

  // Sensible fallbacks for partially labeled tables (including 3-col Order | Name | Role tables)
  if (nameCol < 0) {
    nameCol = normalized.findIndex((_, idx) => idx !== orderCol && idx !== roleCol);
    if (nameCol < 0) nameCol = 0;
  }
  if (roleCol < 0) {
    roleCol = normalized.findIndex((_, idx) => idx !== orderCol && idx !== nameCol);
    if (roleCol < 0) roleCol = nameCol === 0 ? 1 : 0;
  }

  let section = currentSection;
  const headerBlob = normalized.join(' ');
  if (!section) {
    if (/\b(actor|actress|character|cast)\b/i.test(headerBlob)) section = 'cast';
    else if (/\b(department|crew|position|function)\b/i.test(headerBlob)) section = 'crew';
  }

  return { orderCol, nameCol, roleCol, section: section || 'cast' };
}

function parseKeyValueLine(rawLine) {
  let line = rawLine.trim();
  if (!line) return null;
  // Ignore HTML comments / horizontal rules
  if (/^<!--/.test(line) || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) return null;

  // Strip bullet or ordered-list prefix
  line = line.replace(/^(?:[*+-]|[0-9]{1,3}[.)])\s+/, '').trim();
  if (!line) return null;

  // Format A: **Label:** Value  or  **Label**: Value
  const boldColon = line.match(/^\*\*([^*\n]+?)\*\*\s*:?\s*(.*)$/);
  if (boldColon && (line.includes(':') || boldColon[1].endsWith(':'))) {
    const left = boldColon[1].replace(/:$/, '').trim();
    const right = boldColon[2].replace(/^:\s*/, '').trim();
    if (left && right) return { left, right };
  }

  // Format B: Plain Label: Value
  const colonIdx = line.indexOf(':');
  if (colonIdx > 0 && colonIdx < 80) {
    const left = stripMarkdownInline(line.slice(0, colonIdx));
    const right = stripMarkdownInline(line.slice(colonIdx + 1));
    if (left && right && !/^https?$/i.test(left)) {
      return { left, right };
    }
  }

  // Format C: Label — Value or Label - Value (spaced dash)
  const dashMatch = line.match(/^(.{2,60}?)\s+[—–-]\s+(.+)$/);
  if (dashMatch) {
    const left = stripMarkdownInline(dashMatch[1]);
    const right = stripMarkdownInline(dashMatch[2]);
    if (left && right) return { left, right };
  }

  return null;
}

/**
 * Parse Markdown (.md) cast & crew document into normalized structured entries.
 * Determines cast vs crew, role vs person name, splits comma-separated names,
 * extracts (aka ...) aliases, and deduplicates exact repeated entries in-file.
 */
export function parseCreditsMarkdown(markdownText, { filename = '' } = {}) {
  const lines = String(markdownText || '').split(/\r?\n/);

  let docHeading = '';
  let section = null; // 'cast' | 'crew' | null
  let departmentHint = '';
  let tableLayout = null;
  let expectingTableSeparator = false;

  const entries = [];
  let castOrder = 1;
  let crewOrder = 100;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      tableLayout = null;
      expectingTableSeparator = false;
      continue;
    }

    // Markdown Heading (#, ##, ###)
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      tableLayout = null;
      expectingTableSeparator = false;
      const level = hMatch[1].length;
      const headingText = stripMarkdownInline(hMatch[2]);
      if (level === 1 && !docHeading) {
        docHeading = headingText;
      }
      const next = classifyHeadingSection(headingText, section);
      section = next.section;
      if (level >= 2) departmentHint = next.departmentHint;
      continue;
    }

    // Ignore non-credit notes/summary sections cleanly
    if (section === 'ignore') {
      continue;
    }

    // Markdown Table row
    const cells = parseTableCells(trimmed);
    if (cells) {
      if (expectingTableSeparator && isMarkdownTableSeparator(cells)) {
        expectingTableSeparator = false;
        continue;
      }
      if (!tableLayout) {
        // Treat first row with pipes as header if next line is separator OR it looks like headers
        const nextCells = parseTableCells(lines[i + 1] || '');
        if (nextCells && isMarkdownTableSeparator(nextCells)) {
          tableLayout = inferTableLayout(cells, section);
          expectingTableSeparator = true;
          continue;
        }
        const firstIsNumericOrder = cells.length >= 3 && /^(?:\d+|—|-)$/.test(cells[0].trim());
        tableLayout = firstIsNumericOrder
          ? { orderCol: 0, nameCol: 1, roleCol: 2, section: section || 'cast' }
          : { orderCol: -1, nameCol: 0, roleCol: 1, section: section || 'cast' };
      }
      if (isMarkdownTableSeparator(cells)) continue;

      const rawOrderCell = tableLayout.orderCol >= 0 ? (cells[tableLayout.orderCol] || '').trim() : '';
      const explicitBillingOrder = /^\d+$/.test(rawOrderCell) ? Number(rawOrderCell) : null;
      const rawNamesCell = cells[tableLayout.nameCol] || '';
      const rawRoleCell = stripEditorialAnnotations(cells[tableLayout.roleCol] || '');
      const rowNames = splitPeopleNames(rawNamesCell);
      const effectiveType = tableLayout.section === 'crew' || (section !== 'cast' && isLikelyCrewRole(rawRoleCell))
        ? 'crew'
        : 'cast';

      for (const personChunk of rowNames) {
        const parsedPerson = normalizeParsedPersonEntry(personChunk);
        if (!parsedPerson.displayName) continue;
        if (effectiveType === 'cast') {
          entries.push({
            index: entries.length,
            lineNumber: i + 1,
            creditType: 'cast',
            role: 'actor',
            characterName: formatCharacterLabel(rawRoleCell),
            rawRoleLabel: rawRoleCell,
            departmentHint: '',
            billingOrder: explicitBillingOrder ?? castOrder++,
            person: parsedPerson,
          });
        } else {
          const canon = canonicalizeRole(rawRoleCell) || normalizeRole(rawRoleCell);
          entries.push({
            index: entries.length,
            lineNumber: i + 1,
            creditType: 'crew',
            role: canon,
            characterName: null,
            rawRoleLabel: rawRoleCell,
            departmentHint,
            billingOrder: explicitBillingOrder ?? crewOrder++,
            person: parsedPerson,
          });
        }
      }
      continue;
    }

    tableLayout = null;
    expectingTableSeparator = false;

    // Bullet or Key: Value row
    const kv = parseKeyValueLine(trimmed);
    if (!kv) continue;

    let rawRole = kv.left;
    let rawNamesText = kv.right;
    let effectiveType = section;

    // Reversed line guard: "* **Kayode Kasum:** Director"
    const leftIsCrew = isLikelyCrewRole(kv.left);
    const rightIsSingleCrew = !kv.right.includes(',') && KNOWN_CREW_VALUES.has(canonicalizeRole(kv.right));
    if (!leftIsCrew && rightIsSingleCrew) {
      rawRole = kv.right;
      rawNamesText = kv.left;
      effectiveType = 'crew';
    } else if (!effectiveType) {
      effectiveType = leftIsCrew ? 'crew' : 'cast';
    }

    const rowNames = splitPeopleNames(rawNamesText);
    for (const personChunk of rowNames) {
      const parsedPerson = normalizeParsedPersonEntry(personChunk);
      if (!parsedPerson.displayName) continue;

      if (effectiveType === 'cast') {
        entries.push({
          index: entries.length,
          lineNumber: i + 1,
          creditType: 'cast',
          role: 'actor',
          characterName: formatCharacterLabel(rawRole),
          rawRoleLabel: stripMarkdownInline(rawRole),
          departmentHint: '',
          billingOrder: castOrder++,
          person: parsedPerson,
        });
      } else {
        const canon = canonicalizeRole(rawRole) || normalizeRole(rawRole);
        entries.push({
          index: entries.length,
          lineNumber: i + 1,
          creditType: 'crew',
          role: canon,
          characterName: null,
          rawRoleLabel: stripMarkdownInline(rawRole),
          departmentHint,
          billingOrder: crewOrder++,
          person: parsedPerson,
        });
      }
    }
  }

  // Deduplicate identical intra-file rows (e.g. same person appearing twice for same role/character)
  const deduped = [];
  const seen = new Set();
  for (const entry of entries) {
    const nameKey = sortedNameKey(entry.person.baseName) || foldPersonText(entry.person.baseName);
    const roleKey = entry.creditType === 'cast'
      ? `cast|${foldPersonText(entry.characterName || '')}`
      : `crew|${normalizeRole(entry.role)}`;
    const compositeKey = `${nameKey}|${roleKey}`;
    if (seen.has(compositeKey)) continue;
    seen.add(compositeKey);
    deduped.push(entry);
  }

  const meta = extractTitleMetadata(docHeading, filename);
  return {
    title: meta.title,
    year: meta.year,
    typeHint: meta.typeHint,
    entries: deduped,
    stats: {
      total: deduped.length,
      castCount: deduped.filter((e) => e.creditType === 'cast').length,
      crewCount: deduped.filter((e) => e.creditType === 'crew').length,
      duplicatesRemoved: entries.length - deduped.length,
    },
  };
}

/** Determine if a parsed person entry matches a DB person object with high confidence. */
export function matchParsedPersonToRecord(parsedPerson, personRecord) {
  if (!parsedPerson || !personRecord) return false;
  const queries = parsedPerson.searchQueries?.length
    ? parsedPerson.searchQueries
    : [parsedPerson.baseName || parsedPerson.displayName];

  for (const q of queries) {
    if (!q) continue;
    if (namesLookSame(q, personRecord.name)) return true;
    if (matchesPersonAlias(q, personRecord)) return true;
    if (matchesCompositeIdentity(q, personRecord)) return true;
    if (namesNearMatch(q, personRecord.name)) return true;
    if ((personRecord.aliases || []).some((a) => namesLookSame(q, a) || namesNearMatch(q, a))) return true;
  }
  return false;
}

/**
 * Evaluate DB candidates returned for a parsed person and classify into:
 * - 'matched': unambiguous auto-link (plus optional match reason)
 * - 'review': plausible DB candidates found, admin should pick or confirm new
 * - 'new': no plausible DB candidates found
 */
export function evaluatePersonMatchCandidates(parsedPerson, rawCandidates = []) {
  const dedupedMap = new Map();
  for (const c of rawCandidates || []) {
    if (!c?.id) continue;
    const prev = dedupedMap.get(c.id);
    dedupedMap.set(c.id, {
      ...prev,
      ...c,
      aliases: [...new Set([...(prev?.aliases || []), ...(c.aliases || [])])],
    });
  }
  const candidates = [...dedupedMap.values()];
  if (!candidates.length) {
    return { status: 'new', match: null, reason: null, candidates: [] };
  }

  const queries = parsedPerson.searchQueries?.length
    ? parsedPerson.searchQueries
    : [parsedPerson.baseName || parsedPerson.displayName];

  for (let qi = 0; qi < queries.length; qi += 1) {
    const q = queries[qi];
    const auto = pickAutoMatch(q, candidates);
    if (auto) {
      let reason = qi > 0 ? 'alias_moniker' : 'name_match';
      if (foldPersonText(q) === foldPersonText(auto.name)) reason = qi > 0 ? 'alias_moniker' : 'exact';
      else if (sortedNameKey(q) && sortedNameKey(q) === sortedNameKey(auto.name)) reason = 'name_swap';
      else if (matchesPersonAlias(q, auto)) reason = 'db_alias';
      return {
        status: 'matched',
        match: auto,
        reason,
        candidates: [auto, ...candidates.filter((c) => c.id !== auto.id)].slice(0, 6),
      };
    }
  }

  // No high-confidence auto-link — check if any plausible candidates should be surfaced for review
  const baseTokens = personNameTokens(parsedPerson.baseName || parsedPerson.displayName);
  const queryAliasKeys = [parsedPerson.baseName, ...(parsedPerson.aliases || [])]
    .map(personAliasKey)
    .filter(Boolean);

  const plausible = candidates
    .filter((c) => {
      const cTokens = personNameTokens(c.name);
      const sharedTokens = baseTokens.filter((t) => t.length >= 3 && cTokens.includes(t));
      if (baseTokens.length >= 2 && sharedTokens.length >= 2) return true;
      if (baseTokens.length === 1 && sharedTokens.length >= 1) return true;
      if (queryAliasKeys.some((ak) => (c.aliases || []).some((a) => personAliasKey(a) === ak))) return true;
      if (queries.some((q) => matchesPersonAlias(q, c) || namesNearMatch(q, c.name))) return true;
      if (c._suggested && Number(c.score || 0) >= 0.45) return true;
      // Single rare token shared (>= 5 chars) when top candidate has same last/first name
      if (baseTokens.length >= 2 && sharedTokens.some((t) => t.length >= 5)) return true;
      return false;
    })
    .sort(rankPersonMatch)
    .slice(0, 5);

  if (plausible.length > 0) {
    return { status: 'review', match: null, reason: 'ambiguous_or_partial', candidates: plausible };
  }

  return { status: 'new', match: null, reason: null, candidates: [] };
}

const NUMERIC_OR_DASH_RE = /^(?:\d+|—|–|-)+$/;

function isGenericOrNumericRole(role) {
  const normRole = normalizeRole(role);
  return GENERIC_EMPTY_ROLES.has(normRole) || NUMERIC_OR_DASH_RE.test(normRole);
}

function isGenericOrNumericCharacter(characterName) {
  const normChar = normalizeRole(characterName);
  return GENERIC_EMPTY_CHARACTERS.has(normChar) || NUMERIC_OR_DASH_RE.test(normChar);
}

export function isBlankOrGenericCreditRole(role, creditType, characterName = '') {
  if (isGenericOrNumericRole(role)) return true;
  if (creditType === 'cast' && canonicalizeRole(role) === 'actor') {
    return isGenericOrNumericCharacter(characterName);
  }
  return false;
}

/**
 * Reconcile a single parsed credit row + resolved personId against existing `credits` rows
 * for the target film so existing people/roles are updated in-place instead of duplicated.
 *
 * Returns { syncAction, existingCreditId, existingRole, existingCharacterName, note }:
 * - 'already_exists': exact credit/role already present (skip by default)
 * - 'update_credit': updates an existing credit row in-place (fills empty/generic role or character_name)
 * - 'add_credit': inserts a credit row (using existing personId or creating a new person if unmatched)
 */
export function planFilmCreditReconciliation(entry, personId, existingFilmCredits = []) {
  if (!personId) {
    return {
      syncAction: 'add_credit',
      existingCreditId: null,
      existingRole: '',
      existingCharacterName: '',
      note: 'New person profile + credit',
    };
  }

  const personCredits = (existingFilmCredits || []).filter((c) => c.person_id === personId);
  if (!personCredits.length) {
    return {
      syncAction: 'add_credit',
      existingCreditId: null,
      existingRole: '',
      existingCharacterName: '',
      note: 'Links existing person to film',
    };
  }

  const targetRole = entry.creditType === 'cast' ? 'actor' : normalizeRole(entry.role);
  const targetChar = entry.creditType === 'cast' ? String(entry.characterName || '').trim() : '';

  if (entry.creditType === 'cast') {
    // Zero-Duplicate Actor Guarantee: prefer existing 'actor' credit, then any blank-role credit
    const actorCredit = personCredits.find((c) => canonicalizeRole(c.role) === 'actor');
    const blankRoleCredit = personCredits.find((c) => isGenericOrNumericRole(c.role));
    const target = actorCredit || blankRoleCredit;

    if (target) {
      const curChar = String(target.character_name || '').trim();
      const curRoleBlank = isGenericOrNumericRole(target.role);
      const curCharBlank = isGenericOrNumericCharacter(curChar);

      if (!targetChar && !curRoleBlank) {
        return {
          syncAction: 'already_exists',
          existingCreditId: target.id,
          existingRole: target.role || '',
          existingCharacterName: curChar,
          note: curChar ? `Already cast as ${curChar}` : 'Already listed in cast',
        };
      }

      if (curRoleBlank || curCharBlank) {
        return {
          syncAction: 'update_credit',
          existingCreditId: target.id,
          existingRole: target.role || '',
          existingCharacterName: curChar,
          note: curRoleBlank
            ? `Fills missing role -> actor${targetChar ? ` (${targetChar})` : ''}`
            : `Fills missing character -> ${targetChar}`,
        };
      }

      if (foldPersonText(curChar) === foldPersonText(targetChar)) {
        return {
          syncAction: 'already_exists',
          existingCreditId: target.id,
          existingRole: target.role || 'actor',
          existingCharacterName: curChar,
          note: `Already cast as ${curChar}`,
        };
      }

      // Actor already has a distinct non-empty character name — never duplicate the actor row
      return {
        syncAction: 'already_exists',
        existingCreditId: target.id,
        existingRole: target.role || 'actor',
        existingCharacterName: curChar,
        note: `Already cast as "${curChar}"`,
      };
    }

    // Person exists on film solely as crew (e.g. director/producer), adding actor role cleanly
    return {
      syncAction: 'add_credit',
      existingCreditId: null,
      existingRole: personCredits[0]?.role || '',
      existingCharacterName: '',
      note: 'Adds cast role to existing crew member',
    };
  }

  // Crew credit reconciliation
  const exactCrew = personCredits.find((c) => {
    const cRole = canonicalizeRole(c.role) || normalizeRole(c.role);
    return cRole === targetRole || normalizeRole(c.role) === normalizeRole(entry.rawRoleLabel);
  });
  if (exactCrew) {
    return {
      syncAction: 'already_exists',
      existingCreditId: exactCrew.id,
      existingRole: exactCrew.role || '',
      existingCharacterName: exactCrew.character_name || '',
      note: `Already credited as ${exactCrew.role}`,
    };
  }

  // Existing credit on film has blank / missing / generic / numeric role ("", null, "crew", "15")
  const blankCrew = personCredits.find((c) => isGenericOrNumericRole(c.role));
  if (blankCrew) {
    return {
      syncAction: 'update_credit',
      existingCreditId: blankCrew.id,
      existingRole: blankCrew.role || '',
      existingCharacterName: blankCrew.character_name || '',
      note: `Updates blank role -> ${targetRole}`,
    };
  }

  return {
    syncAction: 'add_credit',
    existingCreditId: null,
    existingRole: '',
    existingCharacterName: '',
    note: `Adds ${targetRole} credit`,
  };
}
