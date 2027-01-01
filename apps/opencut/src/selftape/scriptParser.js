export const SAMPLE_SCRIPT = `INT. VICTORIA ISLAND ROOFTOP - NIGHT

City lights shimmer across Lagos Lagoon. The breeze lifts Amaka's scarf.

KEMI
You said you were done with him. That was three months ago.

AMAKA
(quietly, looking out over the water)
I thought I was. Then he called right before my audition and asked if I still kept the key.

KEMI
Please tell me you threw it away.

AMAKA
(turns, steady)
I didn't throw it away, Kemi. I just stopped pretending I didn't want to hear his voice.`;

export const SAMPLE_BRIEF = `CASTING NOTICE — "AFTER THE RAIN" (Feature Film)
Role: Amaka (Lead, 24–32, Lagos)
Frame: Vertical 9:16 OR Landscape 16:9 (waist-up / medium close-up)
Slate: Name, height, location, and role before scene
Wardrobe: Smart casual, solid dark tone (avoid busy patterns)
Lighting: Soft front key light, quiet room, clean plain wall
Deadline: Friday, 6:00 PM WAT`;

function isCharacterCue(line) {
  const clean = line.trim();
  if (!clean || clean.length > 36) return false;
  if (/^(INT\.|EXT\.|INT\/EXT\.|FADE|CUT TO|SMASH CUT|DISSOLVE|SCENE\s+\d)/i.test(clean)) return false;
  if (/[.!?]$/.test(clean) && clean.split(/\s+/).length > 2) return false;
  // Match ALL-CAPS character name (with optional (V.O.) / (O.S.) / (CONT'D))
  const stripped = clean.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  if (!stripped || stripped.length < 2) return false;
  return /^[A-Z][A-Z0-9 .'\-]{1,30}$/.test(stripped) && /[A-Z]{2}/.test(stripped);
}

export function parseScript(rawText) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let currentChar = null;
  let currentParen = null;
  let buffer = [];

  const flush = () => {
    if (buffer.length > 0 && currentChar) {
      blocks.push({
        id: `b-${blocks.length}`,
        type: 'dialogue',
        character: currentChar,
        parenthetical: currentParen,
        text: buffer.join(' ').replace(/\s+/g, ' ').trim(),
      });
    } else if (buffer.length > 0) {
      blocks.push({
        id: `b-${blocks.length}`,
        type: 'action',
        character: null,
        parenthetical: null,
        text: buffer.join(' ').replace(/\s+/g, ' ').trim(),
      });
    }
    buffer = [];
    currentParen = null;
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      flush();
      currentChar = null;
      continue;
    }

    if (/^(INT\.|EXT\.|INT\/EXT\.|FADE\s|CUT TO:|SCENE\s+\d)/i.test(trimmed)) {
      flush();
      currentChar = null;
      blocks.push({
        id: `b-${blocks.length}`,
        type: 'heading',
        character: null,
        parenthetical: null,
        text: trimmed,
      });
      continue;
    }

    if (isCharacterCue(trimmed)) {
      flush();
      currentChar = trimmed.replace(/\s*\([^)]*\)\s*$/g, '').trim();
      continue;
    }

    if (currentChar && /^\(.*\)$/.test(trimmed) && buffer.length === 0) {
      currentParen = trimmed;
      continue;
    }

    buffer.push(trimmed);
  }
  flush();

  const charCounts = new Map();
  for (const b of blocks) {
    if (b.type === 'dialogue' && b.character) {
      charCounts.set(b.character, (charCounts.get(b.character) || 0) + 1);
    }
  }
  const characters = Array.from(charCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));

  return { blocks, characters };
}

/** Parse Final Draft (.fdx) XML cleanly into plain screenplay text */
export function parseFdxXml(xmlText) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const paras = Array.from(doc.querySelectorAll('Paragraph'));
    if (!paras.length) return xmlText;
    const out = [];
    for (const p of paras) {
      const type = (p.getAttribute('Type') || '').toLowerCase();
      const text = Array.from(p.querySelectorAll('Text'))
        .map((t) => t.textContent || '')
        .join('')
        .trim();
      if (!text) continue;
      if (type === 'character') out.push(`\n${text.toUpperCase()}`);
      else if (type === 'scene heading') out.push(`\n${text.toUpperCase()}\n`);
      else if (type === 'parenthetical') out.push(text.startsWith('(') ? text : `(${text})`);
      else out.push(text);
    }
    return out.join('\n').trim();
  } catch {
    return xmlText;
  }
}

/** Transform a dialogue line for Dream-to-Take memorization modes */
export function transformForMemoryMode(text, mode) {
  if (!text || mode === 'full') return text;
  if (mode === 'offbook') return '• • •  (Deliver from memory — hold Peek to reveal)';
  const words = text.split(/(\s+)/);
  if (mode === 'firstletters') {
    return words
      .map((token) => {
        if (/^\s+$/.test(token)) return token;
        const m = token.match(/^([^A-Za-z0-9]*)([A-Za-z0-9])([A-Za-z0-9'’-]*)([^A-Za-z0-9]*)$/);
        if (!m) return token;
        const [, pre, first, rest, post] = m;
        return `${pre}${first}${'_'.repeat(Math.min(Math.max(rest.length, 0), 3))}${post}`;
      })
      .join('');
  }
  if (mode === 'hints') {
    let idx = 0;
    return words
      .map((token) => {
        if (/^\s+$/.test(token)) return token;
        const isImportant = idx === 0 || idx % 3 === 0 || token.length >= 7 || /[?!.,]$/.test(token);
        idx += 1;
        if (isImportant) return token;
        return '—'.repeat(Math.min(Math.max(token.length, 2), 5));
      })
      .join('');
  }
  return text;
}

/** Decode a pasted casting brief into structured notes & checklist items */
export function parseCastingBrief(text) {
  const raw = String(text || '').trim();
  if (!raw) return { summary: {}, checklist: [] };

  const pick = (regex) => {
    const m = raw.match(regex);
    return m && m[1] ? m[1].trim() : null;
  };

  const role = pick(/role\s*[:\-–]\s*([^\n]+)/i);
  const frame = pick(/(?:frame|framing|aspect|ratio|orientation)\s*[:\-–]\s*([^\n]+)/i);
  const slate = pick(/slate\s*[:\-–]\s*([^\n]+)/i);
  const deadline = pick(/(?:deadline|due)\s*[:\-–]\s*([^\n]+)/i);
  const wardrobe = pick(/(?:wardrobe|outfit|wear)\s*[:\-–]\s*([^\n]+)/i);
  const lighting = pick(/(?:lighting|light|background|audio)\s*[:\-–]\s*([^\n]+)/i);

  const checklist = [];
  if (frame) checklist.push({ id: 'chk-frame', label: `Framing: ${frame}`, done: false });
  else checklist.push({ id: 'chk-frame', label: 'Confirm aspect ratio (9:16 vertical or 16:9 horizontal)', done: false });
  if (slate) checklist.push({ id: 'chk-slate', label: `Slate: ${slate}`, done: false });
  else checklist.push({ id: 'chk-slate', label: 'Record slate (Name, height, location, role)', done: false });
  if (wardrobe) checklist.push({ id: 'chk-wardrobe', label: `Wardrobe: ${wardrobe}`, done: false });
  if (lighting) checklist.push({ id: 'chk-light', label: `Lighting & Room: ${lighting}`, done: false });
  else checklist.push({ id: 'chk-light', label: 'Soft key light / Ring Light on & quiet room check', done: false });
  checklist.push({ id: 'chk-eyes', label: 'Eyeline just beside lens (not straight into script)', done: false });
  if (deadline) checklist.push({ id: 'chk-deadline', label: `Submit before ${deadline}`, done: false });

  return {
    summary: { role, frame, slate, deadline, wardrobe, lighting },
    checklist,
  };
}

/** Convert structured script blocks back into clean screenplay text */
export function blocksToScriptText(blocks) {
  return (blocks || [])
    .map((b) => {
      if (b.type === 'heading') return `${b.text}\n`;
      if (b.type === 'action') return `${b.text}\n`;
      const parts = [b.character || 'CHARACTER'];
      if (b.parenthetical) parts.push(b.parenthetical.startsWith('(') ? b.parenthetical : `(${b.parenthetical})`);
      parts.push(b.text);
      return parts.join('\n') + '\n';
    })
    .join('\n')
    .trim();
}

