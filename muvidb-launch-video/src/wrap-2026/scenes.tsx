import React from 'react';
import { Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { REWIND } from '../../../src/lib/rewind';
import { BrandLogo } from '../components/Brand';
import { DISPLAY, BODY } from '../rewind/lib/fonts';
import { fitDisplayLine, fitDisplayLines } from '../rewind/lib/fit';
import { back, clamp, inn, lerp, out, p } from '../rewind/lib/anim';
import type { Wrap2026Props } from './types';

export const WRAP_WIDTH = 1080;
export const WRAP_HEIGHT = 1920;
export const WRAP_FPS = 30;
export const WRAP_WIPE = 0.38;

/** 18.0 seconds = 540 frames @ 30fps */
export const WRAP_SCENE = {
  hook: 0,
  volume: 2.6,
  genres: 6.2,
  topActor: 9.8,
  leaderboard: 13.0,
  closing: 16.0,
  end: 18.0,
} as const;

export const WRAP_TOTAL_FRAMES = WRAP_SCENE.end * WRAP_FPS;

/** Safe area per video-layout guidelines: >= 80px horizontal, >= 100px top/bottom */
const PAD_X = 80;
const PAD_Y = 104;
const INNER = WRAP_WIDTH - PAD_X * 2; // 920px

export const useWrapSeconds = (): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / (fps || WRAP_FPS);
};

const fadeUp = (x: number, dist = 36): React.CSSProperties => ({
  opacity: x,
  translate: `0px ${((1 - x) * dist).toFixed(2)}px`,
});

const WrapShell: React.FC<{
  background: string;
  color?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ background, color = REWIND.cream, children, style }) => (
  <div
    style={{
      position: 'absolute',
      inset: 0,
      isolation: 'isolate',
      padding: `${PAD_Y}px ${PAD_X}px`,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      fontFamily: BODY,
      background,
      color,
      overflow: 'hidden',
      ...style,
    }}
  >
    {children}
  </div>
);

const WrapHeader: React.FC<{
  rightLabel: string;
  accent?: string;
  muted?: string;
  opacity?: number;
}> = ({ rightLabel, accent = REWIND.orange, muted = REWIND.mutedOnDark, opacity = 1 }) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      opacity,
      zIndex: 2,
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <Img
        src={staticFile('brand/icon.svg')}
        style={{ width: 42, height: 42, objectFit: 'contain' }}
      />
      <span
        style={{
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: 4,
          textTransform: 'uppercase',
          color: accent,
        }}
      >
        MuviDB Wrap
      </span>
    </div>
    <span
      style={{
        fontSize: 24,
        fontWeight: 700,
        letterSpacing: 4,
        textTransform: 'uppercase',
        color: muted,
      }}
    >
      {rightLabel}
    </span>
  </div>
);

const WrapFooter: React.FC<{ color?: string; opacity?: number }> = ({
  color = REWIND.mutedOnDark,
  opacity = 1,
}) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      fontSize: 24,
      fontWeight: 700,
      letterSpacing: 2,
      color,
      opacity,
      zIndex: 2,
    }}
  >
    <span>MUVIDB.COM</span>
    <span>EVERY FILM. EVERY CREDIT.</span>
  </div>
);

// ---------------------------------------------------------------------------
// 1. HOOK SCENE (0.0s - 2.6s)
// ---------------------------------------------------------------------------
export const HookScene: React.FC<{ data: Wrap2026Props }> = ({ data }) => {
  const l = useWrapSeconds() - WRAP_SCENE.hook;
  const posterSlice = data.posters.slice(0, 6);

  return (
    <WrapShell background={REWIND.ink}>
      {/* Subtle tilted ambient poster collage on the right side */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: lerp(0, 0.16, out(p(l, 0, 0.8))),
          pointerEvents: 'none',
        }}
      >
        {posterSlice.map((item, i) => {
          const col = i % 2;
          const row = Math.floor(i / 2);
          return (
            <div
              key={item.file}
              style={{
                position: 'absolute',
                left: 520 + col * 260,
                top: 140 + row * 460 + (col === 1 ? 80 : 0),
                width: 240,
                height: 340,
                borderRadius: 18,
                overflow: 'hidden',
                rotate: `${col === 0 ? -6 : 6}deg`,
                border: `2px solid ${REWIND.hairline}`,
              }}
            >
              <Img
                src={staticFile(item.file)}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          );
        })}
      </div>

      {/* Radial vignette so typography pops cleanly */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 22% 52%, rgba(18,11,7,0.88) 0%, rgba(18,11,7,0.96) 72%)',
        }}
      />

      <WrapHeader rightLabel="YEAR IN REVIEW" opacity={out(p(l, 0, 0.35))} />

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        <div
          style={{
            fontSize: 48,
            fontWeight: 700,
            letterSpacing: 3,
            color: REWIND.orange,
            textTransform: 'uppercase',
            ...fadeUp(out(p(l, 0.1, 0.55))),
          }}
        >
          African Cinema & Nollywood
        </div>

        {['MUVI DB', `${data.year}`, 'WRAPPED'].map((line, i) => {
          const reveal = out(p(l, 0.25 + i * 0.14, 0.78 + i * 0.14));
          const size = i === 1 ? 260 : 196;
          return (
            <div key={line} style={{ overflow: 'hidden' }}>
              <div
                style={{
                  fontFamily: DISPLAY,
                  textTransform: 'uppercase',
                  fontSize: size,
                  lineHeight: 0.94,
                  color: i === 1 ? REWIND.orange : REWIND.cream,
                  translate: `0px ${((1 - reveal) * 190).toFixed(2)}px`,
                }}
              >
                {line}
              </div>
            </div>
          );
        })}

        <div
          style={{
            height: 12,
            background: REWIND.orange,
            width: '100%',
            transformOrigin: 'left center',
            scale: `${out(p(l, 0.85, 1.45)).toFixed(4)} 1`,
            marginTop: 8,
          }}
        />

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
            marginTop: 12,
            ...fadeUp(out(p(l, 1.05, 1.55))),
          }}
        >
          <div
            style={{
              background: REWIND.card,
              border: `2px solid ${REWIND.hairline}`,
              borderRadius: 999,
              padding: '16px 30px',
              fontSize: 34,
              fontWeight: 700,
              color: REWIND.cream,
            }}
          >
            {data.totalEntriesCount.toLocaleString('en-US')} Total Releases
          </div>
          <div
            style={{
              background: REWIND.orange,
              borderRadius: 999,
              padding: '16px 30px',
              fontSize: 34,
              fontWeight: 700,
              color: REWIND.ink,
            }}
          >
            {data.nollywoodCount.toLocaleString('en-US')} Nollywood
          </div>
        </div>
      </div>

      <WrapFooter opacity={out(p(l, 0.8, 1.3))} />
    </WrapShell>
  );
};

// ---------------------------------------------------------------------------
// 2. VOLUME + POSTER BURST SCENE (2.6s - 6.2s)
// ---------------------------------------------------------------------------
export const VolumePostersScene: React.FC<{ data: Wrap2026Props }> = ({ data }) => {
  const l = useWrapSeconds() - WRAP_SCENE.volume;
  const posters = data.posters.slice(0, 12);
  const n = Math.max(1, posters.length);

  const deckProgress = p(l, 0.25, 2.35);
  const activeIdx = Math.min(n - 1, Math.floor(Math.pow(deckProgress, 0.85) * n));
  const countVal = Math.round(data.movieCount * out(p(l, 0.35, 2.2)));
  const pulse = p(l, 2.25, 2.55);
  const finalStr = data.movieCount.toLocaleString('en-US');
  const numSize = fitDisplayLine(finalStr, INNER, 240);

  return (
    <WrapShell background={REWIND.card}>
      <WrapHeader rightLabel="BY THE NUMBERS" opacity={out(p(l, 0, 0.3))} />

      {/* Center poster stack */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '20px 0',
        }}
      >
        {posters.map((poster, i) => {
          const shown = i <= activeIdx;
          const born = i === activeIdx ? clamp(Math.pow(deckProgress, 0.85) * n - activeIdx) : 1;
          const k = out(clamp(born * 2.1));
          const rot = (i % 2 === 0 ? -1 : 1) * (2.5 + (i % 4) * 1.4);
          return (
            <div
              key={poster.file}
              style={{
                position: 'absolute',
                width: 560,
                height: 750,
                borderRadius: 24,
                overflow: 'hidden',
                border: `4px solid ${i === activeIdx ? REWIND.orange : REWIND.hairline}`,
                boxShadow: '0 24px 70px rgba(0,0,0,0.65)',
                opacity: shown ? 1 : 0,
                rotate: `${rot}deg`,
                scale: `${lerp(1.12, 1, k).toFixed(4)}`,
              }}
            >
              <Img
                src={staticFile(poster.file)}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          );
        })}
      </div>

      {/* Bottom big number + distribution breakdown */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, zIndex: 2 }}>
        <div
          style={{
            fontSize: 44,
            fontWeight: 700,
            color: REWIND.mutedOnDark,
            ...fadeUp(out(p(l, 0.2, 0.6))),
          }}
        >
          MOVIES RELEASED IN {data.year}
        </div>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: numSize,
            lineHeight: 0.9,
            color: REWIND.orange,
            transformOrigin: 'left bottom',
            scale: `${(1 + 0.045 * Math.sin(pulse * Math.PI)).toFixed(4)}`,
          }}
        >
          {countVal.toLocaleString('en-US')}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 14,
            marginTop: 4,
            ...fadeUp(out(p(l, 1.8, 2.4))),
          }}
        >
          <span
            style={{
              padding: '12px 24px',
              borderRadius: 999,
              background: REWIND.ink,
              border: `2px solid ${REWIND.hairline}`,
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            {data.youtubeCount.toLocaleString('en-US')} YouTube
          </span>
          <span
            style={{
              padding: '12px 24px',
              borderRadius: 999,
              background: REWIND.ink,
              border: `2px solid ${REWIND.hairline}`,
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            {data.cinemaCount} Cinema
          </span>
          <span
            style={{
              padding: '12px 24px',
              borderRadius: 999,
              background: REWIND.ink,
              border: `2px solid ${REWIND.hairline}`,
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            +{data.seriesCount} Series
          </span>
        </div>
      </div>

      <WrapFooter opacity={out(p(l, 0.4, 0.9))} />
    </WrapShell>
  );
};

// ---------------------------------------------------------------------------
// 3. GENRE DOMINATION SCENE (6.2s - 9.8s)
// ---------------------------------------------------------------------------
export const GenreScene: React.FC<{ data: Wrap2026Props }> = ({ data }) => {
  const l = useWrapSeconds() - WRAP_SCENE.genres;
  const maxGenre = Math.max(1, data.topGenres[0]?.count ?? 1);
  const topGenre = data.topGenres[0];
  const heroCount = Math.round((topGenre?.count ?? 0) * out(p(l, 0.4, 1.65)));

  return (
    <WrapShell background={REWIND.orange} color={REWIND.ink}>
      <WrapHeader
        rightLabel="GENRE BREAKDOWN"
        accent={REWIND.ink}
        muted={REWIND.deepBrown}
        opacity={out(p(l, 0, 0.3))}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div
          style={{
            fontSize: 44,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: 2,
            ...fadeUp(out(p(l, 0.15, 0.55))),
          }}
        >
          #1 Genre of {data.year}
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 28, flexWrap: 'wrap' }}>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 170,
              lineHeight: 0.92,
              textTransform: 'uppercase',
              ...fadeUp(out(p(l, 0.25, 0.7))),
            }}
          >
            {topGenre?.name ?? 'DRAMA'}
          </div>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 112,
              lineHeight: 0.95,
              background: REWIND.ink,
              color: REWIND.cream,
              padding: '12px 28px',
              borderRadius: 20,
              ...fadeUp(out(p(l, 0.4, 0.95))),
            }}
          >
            {heroCount.toLocaleString('en-US')}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 12 }}>
          {data.topGenres.slice(0, 6).map((g, idx) => {
            const barAnim = out(p(l, 0.65 + idx * 0.14, 1.45 + idx * 0.14));
            const ratio = Math.max(0.08, g.count / maxGenre);
            return (
              <div
                key={g.name}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  ...fadeUp(out(p(l, 0.5 + idx * 0.12, 0.9 + idx * 0.12)), 20),
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    fontSize: 38,
                    fontWeight: 700,
                  }}
                >
                  <span>{g.name}</span>
                  <span style={{ fontFamily: DISPLAY, fontSize: 44, letterSpacing: 1 }}>
                    {Math.round(g.count * barAnim).toLocaleString('en-US')}
                  </span>
                </div>
                <div
                  style={{
                    height: 22,
                    borderRadius: 999,
                    background: 'rgba(18, 11, 7, 0.2)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${(ratio * barAnim * 100).toFixed(2)}%`,
                      borderRadius: 999,
                      background: REWIND.ink,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 10,
            padding: '18px 26px',
            borderRadius: 18,
            background: REWIND.ink,
            color: REWIND.cream,
            fontSize: 30,
            fontWeight: 700,
            lineHeight: 1.35,
            ...fadeUp(out(p(l, 1.75, 2.25))),
          }}
        >
          {data.secondaryGenresNote}
        </div>
      </div>

      <WrapFooter color={REWIND.deepBrown} opacity={out(p(l, 0.4, 0.9))} />
    </WrapShell>
  );
};

// ---------------------------------------------------------------------------
// 4. TOP ACTOR #1 SPOTLIGHT SCENE (9.8s - 13.0s)
// ---------------------------------------------------------------------------
export const TopActorSpotScene: React.FC<{ data: Wrap2026Props }> = ({ data }) => {
  const l = useWrapSeconds() - WRAP_SCENE.topActor;
  const hero = data.topActors[0];
  const { fontSize, lines } = fitDisplayLines(hero?.name ?? 'Odunlade Adekola', INNER, 126, 2);
  const portraitScale = lerp(1.08, 1, out(p(l, 0.2, 1.4)));
  const slam = inn(p(l, 0.85, 1.18));
  const actorFilmsCount = Math.round((hero?.count ?? 135) * out(p(l, 0.95, 1.8)));

  return (
    <WrapShell background={REWIND.cream} color={REWIND.ink}>
      <WrapHeader
        rightLabel="#1 STAR OF 2026"
        accent={REWIND.ink}
        muted={REWIND.mutedOnCream}
        opacity={out(p(l, 0, 0.3))}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 26, alignItems: 'flex-start' }}>
        <div
          style={{
            fontSize: 44,
            fontWeight: 700,
            color: REWIND.mutedOnCream,
            textTransform: 'uppercase',
            letterSpacing: 2,
            ...fadeUp(out(p(l, 0.12, 0.5))),
          }}
        >
          Most Featured Actor in 2026
        </div>

        {/* Hero portrait */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 680,
            borderRadius: 28,
            overflow: 'hidden',
            border: `4px solid ${REWIND.ink}`,
            boxShadow: '0 24px 60px rgba(18,11,7,0.22)',
            ...fadeUp(out(p(l, 0.2, 0.65))),
          }}
        >
          {hero?.photo ? (
            <Img
              src={staticFile(hero.photo)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center top',
                scale: `${portraitScale.toFixed(4)}`,
              }}
            />
          ) : null}
          <div
            style={{
              position: 'absolute',
              top: 28,
              left: 28,
              padding: '14px 30px',
              borderRadius: 999,
              background: REWIND.orange,
              color: REWIND.ink,
              fontFamily: DISPLAY,
              fontSize: 44,
              letterSpacing: 2,
            }}
          >
            #1 IN NOLLYWOOD
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
          {lines.map((line, i) => (
            <div
              key={`${line}-${i}`}
              style={{
                fontFamily: DISPLAY,
                textTransform: 'uppercase',
                fontSize,
                lineHeight: 0.96,
                color: REWIND.ink,
                ...fadeUp(out(p(l, 0.45 + i * 0.12, 0.85 + i * 0.12))),
              }}
            >
              {line}
            </div>
          ))}
        </div>

        {/* Slam orange pill */}
        <div
          style={{
            position: 'relative',
            padding: '18px 40px',
            borderRadius: 20,
            background: REWIND.orange,
            opacity: clamp(slam * 3),
            scale: `${lerp(1.45, 1, slam).toFixed(4)}`,
            transformOrigin: 'left center',
          }}
        >
          <span
            style={{
              fontFamily: DISPLAY,
              fontSize: 88,
              lineHeight: 1,
              color: REWIND.ink,
            }}
          >
            {actorFilmsCount} MOVIES IN {data.year}
          </span>
        </div>

        <div
          style={{
            fontSize: 34,
            fontWeight: 700,
            color: REWIND.mutedOnCream,
            ...fadeUp(out(p(l, 1.3, 1.85))),
          }}
        >
          Out of {data.totalActorCredits.toLocaleString('en-US')} actor credits across{' '}
          {data.uniqueActorsCount.toLocaleString('en-US')} performers
        </div>
      </div>

      <WrapFooter color={REWIND.mutedOnCream} opacity={out(p(l, 0.4, 0.9))} />
    </WrapShell>
  );
};

// ---------------------------------------------------------------------------
// 5. TOP 5 ACTORS LEADERBOARD SCENE (13.0s - 16.0s)
// ---------------------------------------------------------------------------
export const LeaderboardScene: React.FC<{ data: Wrap2026Props }> = ({ data }) => {
  const l = useWrapSeconds() - WRAP_SCENE.leaderboard;
  const maxActor = Math.max(1, data.topActors[0]?.count ?? 1);

  return (
    <WrapShell background={REWIND.ink}>
      <WrapHeader rightLabel="TOP PERFORMERS" opacity={out(p(l, 0, 0.3))} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 108,
            lineHeight: 0.95,
            textTransform: 'uppercase',
            color: REWIND.cream,
            ...fadeUp(out(p(l, 0.1, 0.5))),
          }}
        >
          2026’S <span style={{ color: REWIND.orange }}>BUSIEST</span> STARS
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {data.topActors.slice(0, 5).map((actor, idx) => {
            const appear = out(p(l, 0.3 + idx * 0.14, 0.75 + idx * 0.14));
            const bar = out(p(l, 0.5 + idx * 0.14, 1.35 + idx * 0.14));
            const pct = Math.max(0.25, actor.count / maxActor);
            const nameSize = fitDisplayLine(actor.name, 460, 44, BODY, 700);
            return (
              <div
                key={actor.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 22,
                  padding: '18px 24px',
                  borderRadius: 22,
                  background: idx === 0 ? '#2A160B' : REWIND.card,
                  border: `2px solid ${idx === 0 ? REWIND.orange : REWIND.hairline}`,
                  ...fadeUp(appear, 26),
                }}
              >
                <div
                  style={{
                    fontFamily: DISPLAY,
                    fontSize: 52,
                    width: 68,
                    color: idx === 0 ? REWIND.orange : REWIND.mutedOnDark,
                    textAlign: 'center',
                  }}
                >
                  #{actor.rank}
                </div>

                <div
                  style={{
                    width: 108,
                    height: 108,
                    borderRadius: 18,
                    overflow: 'hidden',
                    border: `2px solid ${idx === 0 ? REWIND.orange : REWIND.hairline}`,
                    flexShrink: 0,
                  }}
                >
                  <Img
                    src={staticFile(actor.photo)}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'center top',
                    }}
                  />
                </div>

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span
                      style={{
                        fontSize: nameSize,
                        fontWeight: 700,
                        color: REWIND.cream,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {actor.name}
                    </span>
                    <span
                      style={{
                        fontFamily: DISPLAY,
                        fontSize: 50,
                        color: REWIND.orange,
                      }}
                    >
                      {Math.round(actor.count * bar)}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 14,
                      borderRadius: 999,
                      background: 'rgba(255, 241, 228, 0.12)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${(pct * bar * 100).toFixed(2)}%`,
                        borderRadius: 999,
                        background: idx === 0 ? REWIND.orange : REWIND.cream,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            padding: '18px 26px',
            borderRadius: 18,
            background: REWIND.card,
            border: `2px solid ${REWIND.hairline}`,
            fontSize: 30,
            fontWeight: 700,
            color: REWIND.mutedOnDark,
            lineHeight: 1.35,
            ...fadeUp(out(p(l, 1.4, 1.95))),
          }}
        >
          {data.runnerUpActorsNote}
        </div>
      </div>

      <WrapFooter opacity={out(p(l, 0.4, 0.9))} />
    </WrapShell>
  );
};

// ---------------------------------------------------------------------------
// 6. CLOSING BRAND CARD (16.0s - 18.0s)
// ---------------------------------------------------------------------------
export const ClosingScene: React.FC<{ data: Wrap2026Props; settled?: boolean }> = ({
  data,
  settled = false,
}) => {
  const wrapSeconds = useWrapSeconds();
  const l = settled ? 2.0 : wrapSeconds - WRAP_SCENE.closing;
  const k = back(p(l, 0.15, 0.8));

  return (
    <WrapShell background={REWIND.ink}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 50% 44%, rgba(255,92,0,0.28) 0%, rgba(18,11,7,0.96) 66%)',
          pointerEvents: 'none',
        }}
      />

      <WrapHeader rightLabel={`${data.year} WRAP`} opacity={out(p(l, 0, 0.35))} />

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 36,
        }}
      >
        <div
          style={{
            scale: `${lerp(0.85, 1, clamp(k)).toFixed(4)}`,
            opacity: clamp(p(l, 0.05, 0.4)),
          }}
        >
          <BrandLogo variant="orange" style={{ width: 420 }} />
        </div>

        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 136,
            lineHeight: 0.96,
            textTransform: 'uppercase',
            color: REWIND.cream,
            ...fadeUp(out(p(l, 0.25, 0.75))),
          }}
        >
          EVERY FILM.
          <br />
          <span style={{ color: REWIND.orange }}>EVERY CREDIT.</span>
        </div>

        <div
          style={{
            width: '100%',
            padding: '32px 36px',
            borderRadius: 24,
            background: REWIND.card,
            border: `2px solid ${REWIND.hairline}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            fontSize: 34,
            fontWeight: 700,
            color: REWIND.cream,
            ...fadeUp(out(p(l, 0.45, 0.95))),
          }}
        >
          <div>{data.movieCount.toLocaleString('en-US')} Movies · {data.seriesCount} Series</div>
          <div style={{ color: REWIND.mutedOnDark }}>
            #1 Genre: Drama ({data.topGenres[0]?.count.toLocaleString('en-US')})
          </div>
          <div style={{ color: REWIND.orange }}>
            #1 Star: {data.topActors[0]?.name} ({data.topActors[0]?.count} films)
          </div>
        </div>

        <div
          style={{
            padding: '24px 52px',
            borderRadius: 999,
            background: REWIND.orange,
            color: REWIND.ink,
            fontFamily: DISPLAY,
            fontSize: 54,
            letterSpacing: 2,
            ...fadeUp(out(p(l, 0.65, 1.1))),
          }}
        >
          MUVIDB.COM
        </div>
      </div>

      <WrapFooter opacity={out(p(l, 0.5, 0.95))} />
    </WrapShell>
  );
};
