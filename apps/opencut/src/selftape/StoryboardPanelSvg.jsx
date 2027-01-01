import React from 'react';
import { getEmotionMeta } from './emotionDetector.js';

/**
 * Stylized illustrated panel renderer supporting 4 book aesthetics:
 * - sketch: classic monochrome director's pencil storyboard
 * - anime: crisp manga/anime ink panel with speed-lines & speech bubble
 * - comic: bold amber/indigo graphic novel frame with halftone shading
 * - lookbook: cinematic color-graded frame tinted by detected emotion
 *
 * When `shot.imageUrl` is present (e.g. from Gemini Imagen), it displays
 * the real AI artwork seamlessly inside the matching book style frame!
 */
export default function StoryboardPanelSvg({ shot, styleMode = 'anime', sceneMeta = {} }) {
  const emo = getEmotionMeta(shot?.emotion || 'neutral');
  const isNight = /night|dusk|evening/i.test(sceneMeta?.timeOfDay || '');
  const isWide = shot?.shotType === 'WS';
  const isClose = shot?.shotType === 'CU' || shot?.shotType === 'ECU';
  const isOts = shot?.shotType === 'OTS';
  const hasAction = Boolean(shot?.dialogue && (shot?.emotion === 'angry' || shot?.emotion === 'fearful' || shot?.emotion === 'excited'));

  // Palette per book style
  const theme = {
    sketch: {
      paper: '#f5f2ea',
      bgTop: isNight ? '#d8d4ca' : '#ece8de',
      bgBot: isNight ? '#b9b4a8' : '#dcd6c8',
      ink: '#2b2926',
      accent: '#d97706',
      border: '#3f3a32',
      bubbleBg: '#fffdf7',
      bubbleInk: '#1f1d1a',
    },
    anime: {
      paper: '#ffffff',
      bgTop: isNight ? '#1b2038' : '#f1f5f9',
      bgBot: isNight ? '#0e1120' : '#cbd5e1',
      ink: isNight ? '#f8fafc' : '#0f172a',
      accent: '#ff5c00',
      border: '#09090b',
      bubbleBg: '#ffffff',
      bubbleInk: '#09090b',
    },
    comic: {
      paper: '#12101a',
      bgTop: emo.tint[0],
      bgBot: emo.tint[1],
      ink: '#fef3c7',
      accent: '#fbbf24',
      border: '#000000',
      bubbleBg: '#fef9c3',
      bubbleInk: '#111827',
    },
    lookbook: {
      paper: '#0b0d12',
      bgTop: emo.tint[0],
      bgBot: emo.tint[1],
      ink: '#f8fafc',
      accent: emo.color,
      border: 'rgba(255,255,255,0.18)',
      bubbleBg: 'rgba(10,12,18,0.82)',
      bubbleInk: '#f8fafc',
    },
  }[styleMode] || null;

  const palette = theme || {
    paper: '#ffffff', bgTop: '#f1f5f9', bgBot: '#cbd5e1', ink: '#0f172a',
    accent: '#ff5c00', border: '#09090b', bubbleBg: '#fff', bubbleInk: '#09090b',
  };

  // Real AI-rendered frame wrapped in matching comic/storyboard chrome
  if (shot?.imageUrl) {
    return (
      <div
        className={`relative aspect-[16/9] w-full overflow-hidden ${
          styleMode === 'anime' || styleMode === 'comic' ? 'border-[3px] rounded-sm' : 'border rounded-xl'
        }`}
        style={{ borderColor: palette.border, background: palette.paper }}
      >
        <img
          src={shot.imageUrl}
          alt={shot.visualPrompt || shot.shotNumber}
          className={`h-full w-full object-cover ${styleMode === 'sketch' ? 'grayscale contrast-125' : ''}`}
        />
        <span
          className="absolute left-2 top-2 rounded px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider"
          style={{ background: palette.border, color: '#fff' }}
        >
          {shot.shotNumber} · {shot.shotType} · {shot.lens}
        </span>
        {shot.dialogue && (
          <div
            className="absolute bottom-2 left-2 right-2 rounded-lg px-2.5 py-1.5 text-[10px] font-bold leading-snug shadow-md line-clamp-2"
            style={{ background: palette.bubbleBg, color: palette.bubbleInk, border: `1.5px solid ${palette.border}` }}
          >
            {shot.character ? `${shot.character}: ` : ''}{shot.dialogue}
          </div>
        )}
      </div>
    );
  }

  // Deterministic variation per shot number
  const hash = Array.from(String(shot?.id || '1')).reduce((a, c) => a + c.charCodeAt(0), 0);
  const flip = hash % 2 === 1;
  const gradId = `g-${styleMode}-${hash}`;
  const dotId = `d-${styleMode}-${hash}`;

  return (
    <div
      className={`relative aspect-[16/9] w-full overflow-hidden select-none ${
        styleMode === 'anime' || styleMode === 'comic' ? 'border-[3px] rounded-sm shadow-[4px_4px_0_rgba(0,0,0,0.45)]' : 'border rounded-xl'
      }`}
      style={{ borderColor: palette.border, background: palette.paper }}
    >
      <svg viewBox="0 0 320 180" className="h-full w-full" aria-label={`Panel ${shot?.shotNumber}`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.bgTop} />
            <stop offset="100%" stopColor={palette.bgBot} />
          </linearGradient>
          <pattern id={dotId} width="8" height="8" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r={styleMode === 'comic' ? 1.25 : 0.9} fill={palette.ink} opacity="0.14" />
          </pattern>
        </defs>

        {/* Background wash */}
        <rect width="320" height="180" fill={`url(#${gradId})`} />

        {/* Screentone / halftone overlay for anime & comic */}
        {(styleMode === 'anime' || styleMode === 'comic') && (
          <rect width="320" height="180" fill={`url(#${dotId})`} />
        )}

        {/* Night sky moon / city skyline silhouette */}
        {isNight && (
          <>
            <circle cx={flip ? 58 : 262} cy="40" r="14" fill={palette.accent} opacity={styleMode === 'sketch' ? 0.25 : 0.72} />
            <path d="M0,124 L35,124 L35,104 L60,104 L60,128 L88,128 L88,92 L120,92 L120,122 L175,122 L175,100 L215,100 L215,126 L260,126 L260,96 L295,96 L295,120 L320,120 L320,180 L0,180 Z" fill={palette.ink} opacity="0.14" />
          </>
        )}

        {/* Anime diagonal speed lines for intense beats */}
        {(styleMode === 'anime' || styleMode === 'sketch') && hasAction && (
          <g stroke={palette.accent} strokeWidth="1.2" opacity="0.45">
            {Array.from({ length: 14 }).map((_, i) => {
              const angle = (i / 14) * Math.PI * 2;
              const cx = flip ? 110 : 210;
              const cy = 92;
              return (
                <line
                  key={i}
                  x1={cx + Math.cos(angle) * 58}
                  y1={cy + Math.sin(angle) * 44}
                  x2={cx + Math.cos(angle) * 190}
                  y2={cy + Math.sin(angle) * 140}
                />
              );
            })}
          </g>
        )}

        {/* Horizon / floor perspective line */}
        {!isClose && (
          <line x1="0" y1="130" x2="320" y2="130" stroke={palette.ink} strokeWidth="1" opacity="0.22" strokeDasharray={styleMode === 'sketch' ? '4 3' : undefined} />
        )}

        {/* Character Framing Composition (WS / MS / CU / OTS) */}
        {isWide ? (
          <g transform={`translate(${flip ? 112 : 162}, 86)`} fill={palette.ink} opacity="0.8">
            <circle cx="0" cy="-18" r="7" />
            <path d="M-9,-9 Q0,-12 9,-9 L12,26 L-12,26 Z" />
            <circle cx={flip ? 58 : -58} cy="-16" r="6.5" opacity="0.6" />
            <path d={`M${flip ? 50 : -66},-8 Q${flip ? 58 : -58},-11 ${flip ? 66 : -50},-8 L${flip ? 68 : -48},24 L${flip ? 48 : -68},24 Z`} opacity="0.6" />
          </g>
        ) : isClose ? (
          <g transform={`translate(${flip ? 132 : 188}, 102)`}>
            {/* Close-up bust silhouette with expressive rim highlight */}
            <path d="M-54,84 C-52,30 -28,16 0,16 C28,16 52,30 54,84 Z" fill={palette.ink} opacity="0.86" />
            <circle cx="0" cy="-14" r="28" fill={palette.ink} opacity="0.92" />
            <path d="M-26,-16 A28,28 0 0,1 14,-38" fill="none" stroke={palette.accent} strokeWidth="3" strokeLinecap="round" opacity="0.85" />
          </g>
        ) : isOts ? (
          <g>
            {/* Foreground shoulder (out of focus) */}
            <path d={flip ? 'M225,180 C235,96 270,74 320,76 L320,180 Z' : 'M0,76 C50,74 85,96 95,180 L0,180 Z'} fill={palette.ink} opacity="0.34" />
            {/* Subject facing camera */}
            <g transform={`translate(${flip ? 124 : 196}, 96)`} fill={palette.ink} opacity="0.88">
              <circle cx="0" cy="-20" r="18" />
              <path d="M-32,84 C-30,22 -16,6 0,6 C16,6 30,22 32,84 Z" />
            </g>
          </g>
        ) : (
          <g transform={`translate(${flip ? 126 : 194}, 96)`} fill={palette.ink} opacity="0.85">
            <circle cx="0" cy="-22" r="20" />
            <path d="M-36,84 C-32,20 -18,6 0,6 C18,6 32,20 36,84 Z" />
            <path d="M-19,-22 A20,20 0 0,1 12,-38" fill="none" stroke={palette.accent} strokeWidth="2.2" opacity="0.8" />
          </g>
        )}

        {/* Director's rule-of-thirds + camera move arrow for Sketch mode */}
        {styleMode === 'sketch' && (
          <g stroke={palette.ink} strokeWidth="0.6" opacity="0.22">
            <line x1="106.6" y1="0" x2="106.6" y2="180" />
            <line x1="213.3" y1="0" x2="213.3" y2="180" />
            <line x1="0" y1="60" x2="320" y2="60" />
            <line x1="0" y1="120" x2="320" y2="120" />
            {/* Motion arrow */}
            <path d="M250,36 L292,36 M285,30 L292,36 L285,42" stroke={palette.accent} strokeWidth="2" opacity="0.7" fill="none" />
          </g>
        )}

        {/* Cinematic letterbox bars for Lookbook mode */}
        {styleMode === 'lookbook' && (
          <>
            <rect width="320" height="16" fill="#000" opacity="0.78" />
            <rect y="164" width="320" height="16" fill="#000" opacity="0.78" />
          </>
        )}

        {/* Top-left shot slate badge */}
        <g>
          <rect x="8" y="8" width="88" height="17" rx="3" fill={palette.border} opacity="0.88" />
          <text x="14" y="20" fill="#fff" fontSize="8.5" fontFamily="monospace" fontWeight="700">
            {shot?.shotNumber} · {shot?.shotType} · {shot?.lens}
          </text>
        </g>

        {/* Top-right emotion pill */}
        <g>
          <rect x="242" y="8" width="70" height="17" rx="8.5" fill={emo.color} opacity="0.92" />
          <text x="277" y="19.5" textAnchor="middle" fill="#09090b" fontSize="8" fontFamily="sans-serif" fontWeight="800">
            {emo.label.toUpperCase()}
          </text>
        </g>

        {/* Comic / Manga dialogue speech bubble */}
        {shot?.dialogue && (styleMode === 'anime' || styleMode === 'comic') && (
          <g>
            <rect x="10" y="132" width="300" height="38" rx={styleMode === 'anime' ? 10 : 4} fill={palette.bubbleBg} stroke={palette.border} strokeWidth="2" />
            <text x="18" y="146" fill={palette.accent} fontSize="8" fontFamily="monospace" fontWeight="800">
              {shot.character || 'ACTION'}
            </text>
            <text x="18" y="160" fill={palette.bubbleInk} fontSize="9.5" fontFamily="sans-serif" fontWeight="600">
              {shot.dialogue.length > 52 ? `${shot.dialogue.slice(0, 50)}…` : shot.dialogue}
            </text>
          </g>
        )}

        {/* Clean caption strip for Sketch / Lookbook */}
        {shot?.dialogue && (styleMode === 'sketch' || styleMode === 'lookbook') && (
          <g>
            <rect x="10" y="141" width="300" height="28" rx="5" fill={palette.bubbleBg} opacity={styleMode === 'lookbook' ? 0.86 : 0.9} />
            <text x="18" y="159" fill={palette.bubbleInk} fontSize="9.5" fontFamily="sans-serif" fontWeight="600">
              <tspan fill={palette.accent} fontWeight="800">{shot.character}: </tspan>
              {shot.dialogue.length > 46 ? `${shot.dialogue.slice(0, 44)}…` : shot.dialogue}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
