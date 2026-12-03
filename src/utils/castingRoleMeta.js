/**
 * Shared parser/serializer for optional casting role metadata & monologues.
 * Stores optional fields (gender, roleType, monologueNote, monologue) inside
 * marketplace_opportunity_roles.description so it stays 100% compatible with
 * the live Postgres table schema without needing ad-hoc DDL migrations.
 */

const META_DIVIDER = '\n\n---\n';

export function parseRoleMeta(rawDescription) {
  const raw = String(rawDescription || '').replace(/\r\n/g, '\n');
  if (!raw.trim()) {
    return {
      breakdown: '',
      gender: '',
      roleType: '',
      monologueNote: '',
      monologue: '',
    };
  }

  const markerMatch = raw.match(/\n{1,2}---\n(?=\[(?:GENDER|ROLE_TYPE|MONOLOGUE_NOTE|MONOLOGUE)\])/);
  if (!markerMatch) {
    // Check if the entire string starts directly with metadata markers (no breakdown text)
    if (!/^\[(?:GENDER|ROLE_TYPE|MONOLOGUE_NOTE|MONOLOGUE)\]/.test(raw.trim())) {
      return {
        breakdown: raw.trim(),
        gender: '',
        roleType: '',
        monologueNote: '',
        monologue: '',
      };
    }
  }

  const splitIdx = markerMatch ? markerMatch.index : -1;
  const breakdown = splitIdx >= 0 ? raw.slice(0, splitIdx).trim() : '';
  const metaBlock = splitIdx >= 0 ? raw.slice(splitIdx + markerMatch[0].length) : raw;

  let gender = '';
  let roleType = '';
  let monologueNote = '';
  let monologue = '';

  const monoHeaderMatch = metaBlock.match(/(?:^|\n)\[MONOLOGUE\]\n?/);
  const headerPart = monoHeaderMatch
    ? metaBlock.slice(0, monoHeaderMatch.index)
    : metaBlock;

  if (monoHeaderMatch) {
    monologue = metaBlock
      .slice(monoHeaderMatch.index + monoHeaderMatch[0].length)
      .trim();
  }

  for (const line of headerPart.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[GENDER]:')) {
      gender = trimmed.slice('[GENDER]:'.length).trim();
    } else if (trimmed.startsWith('[ROLE_TYPE]:')) {
      roleType = trimmed.slice('[ROLE_TYPE]:'.length).trim();
    } else if (trimmed.startsWith('[MONOLOGUE_NOTE]:')) {
      monologueNote = trimmed.slice('[MONOLOGUE_NOTE]:'.length).trim();
    }
  }

  return {
    breakdown,
    gender,
    roleType,
    monologueNote,
    monologue,
  };
}

export function serializeRoleMeta({
  breakdown,
  description,
  gender,
  roleType,
  monologueNote,
  monologue,
} = {}) {
  const cleanBreakdown = String(breakdown ?? description ?? '').trim();
  const cleanGender = String(gender || '').trim();
  const cleanRoleType = String(roleType || '').trim();
  const cleanNote = String(monologueNote || '').trim();
  const cleanMonologue = String(monologue || '').trim();

  const metaLines = [];
  if (cleanGender) metaLines.push(`[GENDER]: ${cleanGender}`);
  if (cleanRoleType) metaLines.push(`[ROLE_TYPE]: ${cleanRoleType}`);
  if (cleanNote) metaLines.push(`[MONOLOGUE_NOTE]: ${cleanNote}`);
  if (cleanMonologue) metaLines.push(`[MONOLOGUE]\n${cleanMonologue}`);

  if (metaLines.length === 0) {
    return cleanBreakdown || null;
  }

  const metaString = metaLines.join('\n');
  if (!cleanBreakdown) {
    return metaString;
  }
  return `${cleanBreakdown}${META_DIVIDER}${metaString}`;
}

export function estimateMonologueStats(text) {
  const clean = String(text || '').trim();
  if (!clean) return { words: 0, readLabel: '' };
  const words = clean.split(/\s+/).filter(Boolean).length;
  // Dramatic audition pace is roughly 125-140 words per minute
  const totalSeconds = Math.max(15, Math.round((words / 130) * 60));
  const readLabel =
    totalSeconds >= 60
      ? `~${Math.round(totalSeconds / 60)} min read`
      : `~${Math.round(totalSeconds / 5) * 5}s read`;
  return { words, readLabel };
}

export function formatClosingDateMeta(deadlineValue) {
  if (!deadlineValue) return null;
  const raw = String(deadlineValue).trim();
  // Interpret bare YYYY-MM-DD in local end-of-day so "closing today" counts cleanly
  const dateObj = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T23:59:59`)
    : new Date(raw);
  if (Number.isNaN(dateObj.getTime())) return null;

  const formattedDate = dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMidnight = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()).getTime();
  const diffDays = Math.round((targetMidnight - todayMidnight) / (1000 * 60 * 60 * 24));

  let isClosed = false;
  let statusLabel = '';
  let urgencyTone = 'open';

  if (diffDays < 0) {
    isClosed = true;
    statusLabel = 'Closed';
    urgencyTone = 'closed';
  } else if (diffDays === 0) {
    statusLabel = 'Closes today';
    urgencyTone = 'urgent';
  } else if (diffDays === 1) {
    statusLabel = '1 day left';
    urgencyTone = 'urgent';
  } else if (diffDays <= 7) {
    statusLabel = `${diffDays} days left`;
    urgencyTone = 'soon';
  } else {
    statusLabel = `${diffDays} days left`;
    urgencyTone = 'open';
  }

  return {
    formattedDate,
    daysRemaining: diffDays,
    isClosed,
    statusLabel,
    urgencyTone,
  };
}
