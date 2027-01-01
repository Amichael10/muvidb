/**
 * Automatic acting-emotion detection, voice delivery modulation,
 * and deterministic SetSnitch-style script breakdown fallback.
 */

export const EMOTIONS = [
  {
    id: 'neutral',
    label: 'Grounded',
    color: '#94a3b8',
    bg: 'rgba(148,163,184,0.14)',
    el: { stability: 0.55, style: 0.25, speedMult: 1.0 },
    browser: { rateMult: 1.0, pitch: 1.0 },
    tint: ['#1e293b', '#0f172a'],
  },
  {
    id: 'quiet',
    label: 'Quiet',
    color: '#67e8f9',
    bg: 'rgba(103,232,249,0.14)',
    el: { stability: 0.68, style: 0.22, speedMult: 0.88 },
    browser: { rateMult: 0.88, pitch: 0.94 },
    tint: ['#0f2e3a', '#0a1620'],
  },
  {
    id: 'warm',
    label: 'Warm',
    color: '#fbbf24',
    bg: 'rgba(251,191,36,0.16)',
    el: { stability: 0.52, style: 0.42, speedMult: 0.96 },
    browser: { rateMult: 0.95, pitch: 1.04 },
    tint: ['#3b2410', '#16110d'],
  },
  {
    id: 'sad',
    label: 'Vulnerable',
    color: '#818cf8',
    bg: 'rgba(129,140,248,0.16)',
    el: { stability: 0.42, style: 0.55, speedMult: 0.85 },
    browser: { rateMult: 0.86, pitch: 0.9 },
    tint: ['#1e1b4b', '#0c0d1f'],
  },
  {
    id: 'angry',
    label: 'Intense',
    color: '#f87171',
    bg: 'rgba(248,113,113,0.18)',
    el: { stability: 0.28, style: 0.78, speedMult: 1.08 },
    browser: { rateMult: 1.1, pitch: 0.96 },
    tint: ['#3b1212', '#170a0a'],
  },
  {
    id: 'fearful',
    label: 'Tense',
    color: '#c084fc',
    bg: 'rgba(192,132,252,0.16)',
    el: { stability: 0.32, style: 0.62, speedMult: 1.06 },
    browser: { rateMult: 1.08, pitch: 1.08 },
    tint: ['#2b1340', '#110a1a'],
  },
  {
    id: 'excited',
    label: 'Energized',
    color: '#34d399',
    bg: 'rgba(52,211,153,0.16)',
    el: { stability: 0.36, style: 0.68, speedMult: 1.1 },
    browser: { rateMult: 1.12, pitch: 1.12 },
    tint: ['#0c3528', '#071712'],
  },
  {
    id: 'sarcastic',
    label: 'Wry',
    color: '#fb923c',
    bg: 'rgba(251,146,60,0.16)',
    el: { stability: 0.46, style: 0.58, speedMult: 0.98 },
    browser: { rateMult: 0.96, pitch: 1.02 },
    tint: ['#3b1f0d', '#160f0a'],
  },
];

export const EMOTION_MAP = Object.fromEntries(EMOTIONS.map((e) => [e.id, e]));

export function getEmotionMeta(id) {
  return EMOTION_MAP[id] || EMOTION_MAP.neutral;
}

export function nextEmotionId(currentId) {
  const idx = EMOTIONS.findIndex((e) => e.id === currentId);
  return EMOTIONS[(idx + 1) % EMOTIONS.length].id;
}

/** Infer acting emotion automatically from parenthetical direction, action cue, and dialogue text */
export function detectEmotion(block, prevActionText = '') {
  if (!block) return 'neutral';
  const paren = String(block.parenthetical || '').toLowerCase();
  const text = String(block.text || '').toLowerCase();
  const ctx = `${paren} ${prevActionText}`.toLowerCase();

  const score = (id, regex, weight) => (regex.test(id === 'ctx' ? ctx : `${paren} ${text}`) ? weight : 0);

  const candidates = {
    quiet:
      score('ctx', /\b(quiet|quietly|soft|softly|whisper|whispering|low voice|under breath|gentle|gently|calm|still|murmur|hush)\b/, 4) +
      score('txt', /\b(quietly|whisper|listen closely|don't tell)\b/, 1),
    angry:
      score('ctx', /\b(angr|shout|yell|scream|snap|furious|glare|slam|storm|sharp|bitter|coldly|fierce|rage|firm|defiant|steady)\b/, 4) +
      score('txt', /\b(get out|shut up|enough|liar|how dare|never again|don't touch|damn|hell|stop lying|leave me)\b/, 2) +
      (text.includes('!') && text.length < 90 ? 1.5 : 0),
    sad:
      score('ctx', /\b(cry|crying|tear|sob|choke|broken|hurt|sorrow|sigh|look(?:s|ing)? down|grief|mourn|plead|beg)\b/, 4) +
      score('txt', /\b(sorry|miss you|gone|lost|alone|hurts|heartbreak|forgive|goodbye|can't do this|please tell me)\b/, 2) +
      (text.includes('...') ? 1 : 0),
    fearful:
      score('ctx', /\b(fear|afraid|scare|panic|trembl|nervous|anxious|breathless|hesitat|glance|frantic|terrifi|shock)\b/, 4) +
      score('txt', /\b(please no|run|hide|what was that|heard something|don't move|help|wait—|wait\.\.\.)\b/, 2),
    excited:
      score('ctx', /\b(laugh|grin|smil|beam|excit|rush|thrill|cheer|jump|bright|joy|happily|eager)\b/, 4) +
      score('txt', /\b(yes!|we did it|i got it|amazing|oh my god|congrat|finally|can't wait|brilliant)\b/, 2) +
      (text.match(/!/g)?.length >= 2 ? 1.5 : 0),
    sarcastic:
      score('ctx', /\b(smirk|eye ?roll|sarcas|dry|dryly|deadpan|mock|scoff|ironic|wry|raises? (?:an )?eyebrow)\b/, 4) +
      score('txt', /\b(oh really|sure you did|right\.|of course|bravo|hilarious|big deal|yeah right)\b/, 2),
    warm:
      score('ctx', /\b(warm|warmly|tender|fond|hug|embrace|kind|sincere|comfort|soft smile|reassur|love)\b/, 4) +
      score('txt', /\b(proud of you|i love you|always here|thank you|trust me|you're safe|my dear)\b/, 2),
  };

  let best = 'neutral';
  let bestScore = 1.2;
  for (const [id, s] of Object.entries(candidates)) {
    if (s > bestScore) {
      bestScore = s;
      best = id;
    }
  }
  return best;
}

/** Deterministic SetSnitch-style category dictionary for fast zero-API breakdown */
const PROP_TERMS = [
  'key', 'keys', 'phone', 'letter', 'bag', 'scarf', 'gun', 'knife', 'bottle',
  'glass', 'cup', 'book', 'photo', 'photograph', 'ring', 'envelope', 'folder',
  'money', 'cash', 'watch', 'cigarette', 'camera', 'laptop', 'ticket', 'umbrella',
  'chair', 'table', 'mirror', 'flower', 'flowers', 'hat', 'box', 'card', 'passport',
];
const WARDROBE_TERMS = [
  'scarf', 'suit', 'dress', 'jacket', 'coat', 'shirt', 'hat', 'boots', 'heels',
  'gown', 'uniform', 'ankara', 'agbada', 'wrapper', 'glasses', 'uniform', 'jeans', 'robe',
];
const VEHICLE_TERMS = ['car', 'taxi', 'bus', 'okada', 'bike', 'boat', 'ferry', 'truck', 'van', 'suv', 'uber', 'danfo', 'jeep'];
const SFX_TERMS = ['rain', 'thunder', 'lightning', 'smoke', 'fire', 'explosion', 'wind', 'breeze', 'shimmer', 'siren', 'gunshot', 'slam', 'crash', 'water', 'storm'];

function pickTerms(text, list) {
  const lower = String(text || '').toLowerCase();
  return list.filter((w) => new RegExp(`\\b${w}s?\\b`, 'i').test(lower));
}

function titleCase(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Zero-key instant script breakdown (scenes, trade-color tags, and shot list beats) */
export function buildScriptBreakdownLocal(blocks = []) {
  const scenes = [];
  let current = null;

  const ensureScene = (heading = 'INT. SCENE 1 - DAY') => {
    if (!current) {
      const m = heading.match(/^(INT\.?|EXT\.?|INT\/EXT\.?)\s+(.+?)(?:\s*[-–]\s*(DAY|NIGHT|DAWN|DUSK|MORNING|EVENING|CONTINUOUS))?$/i);
      current = {
        id: `sc-${scenes.length + 1}`,
        number: scenes.length + 1,
        heading,
        intExt: m ? m[1].replace(/\./g, '').toUpperCase() : 'INT',
        location: m ? m[2].trim() : heading,
        timeOfDay: m && m[3] ? m[3].toUpperCase() : 'DAY',
        rawBlocks: [],
      };
      scenes.push(current);
    }
    return current;
  };

  for (const b of blocks) {
    if (b.type === 'heading') {
      current = null;
      ensureScene(b.text);
    } else {
      ensureScene();
      current.rawBlocks.push(b);
    }
  }

  return scenes.map((sc) => {
    const allText = sc.rawBlocks.map((b) => `${b.parenthetical || ''} ${b.text || ''}`).join(' ');
    const cast = Array.from(new Set(sc.rawBlocks.filter((b) => b.type === 'dialogue' && b.character).map((b) => b.character)));
    const props = Array.from(new Set(pickTerms(allText, PROP_TERMS).map(titleCase)));
    const wardrobe = Array.from(new Set(pickTerms(allText, WARDROBE_TERMS).map(titleCase)));
    const vehicles = Array.from(new Set(pickTerms(allText, VEHICLE_TERMS).map(titleCase)));
    const sfx = Array.from(new Set(pickTerms(allText, SFX_TERMS).map(titleCase)));

    const shots = [];
    let lastAction = '';
    const shotRotation = ['WS', 'OTS', 'MS', 'CU', 'ECU', 'MCU'];
    const lensMap = { WS: '24mm', OTS: '50mm', MS: '35mm', CU: '85mm', MCU: '65mm', ECU: '100mm' };
    const moveMap = {
      WS: 'Slow Establishing Pan',
      OTS: 'Locked Over-the-Shoulder',
      MS: 'Gentle Push-In',
      CU: 'Static Emotional Hold',
      MCU: 'Subtle Handheld Drift',
      ECU: 'Rack Focus Detail',
    };

    sc.rawBlocks.forEach((b, i) => {
      if (b.type === 'action') {
        lastAction = b.text;
        shots.push({
          id: `${sc.id}-sh-${shots.length + 1}`,
          shotNumber: `${sc.number}${String.fromCharCode(65 + (shots.length % 26))}`,
          shotType: shots.length === 0 ? 'WS' : 'MS',
          lens: shots.length === 0 ? '24mm' : '35mm',
          cameraMove: shots.length === 0 ? 'Slow Establishing Pan' : 'Tracking Drift',
          character: null,
          dialogue: '',
          action: b.text,
          emotion: 'neutral',
          visualPrompt: `${sc.timeOfDay.toLowerCase()} ${sc.intExt.toLowerCase()} cinematic frame of ${sc.location.toLowerCase()}, ${b.text}`.slice(0, 200),
          imageUrl: null,
        });
        return;
      }

      const emo = detectEmotion(b, lastAction);
      const isStrong = emo === 'angry' || emo === 'sad' || emo === 'fearful';
      const shotType = shots.length === 0 ? 'WS' : isStrong ? 'CU' : shotRotation[(i + 1) % shotRotation.length];
      shots.push({
        id: `${sc.id}-sh-${shots.length + 1}`,
        shotNumber: `${sc.number}${String.fromCharCode(65 + (shots.length % 26))}`,
        shotType,
        lens: lensMap[shotType] || '50mm',
        cameraMove: moveMap[shotType] || 'Locked Frame',
        character: b.character,
        dialogue: b.text,
        action: b.parenthetical ? `${b.parenthetical} — ${b.text.slice(0, 90)}` : b.text.slice(0, 90),
        emotion: emo,
        visualPrompt: `${shotType} shot, ${sc.timeOfDay.toLowerCase()} ${sc.intExt.toLowerCase()} ${sc.location.toLowerCase()}, ${emo} mood, ${b.parenthetical || 'character speaking'}`.slice(0, 200),
        imageUrl: null,
      });
    });

    const summary = sc.rawBlocks
      .filter((b) => b.type === 'action')
      .map((b) => b.text)
      .join(' ')
      .slice(0, 140) || `${cast.join(' & ') || 'Scene'} at ${sc.location}.`;

    return {
      id: sc.id,
      number: sc.number,
      heading: sc.heading,
      intExt: sc.intExt,
      location: sc.location,
      timeOfDay: sc.timeOfDay,
      summary,
      elements: { cast, props, wardrobe, vehicles, sfx, locations: [titleCase(sc.location)] },
      shots: shots.slice(0, 12),
    };
  });
}
