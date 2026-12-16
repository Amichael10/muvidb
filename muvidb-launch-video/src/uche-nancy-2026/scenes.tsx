import React from 'react';
import { Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { REWIND } from '../../../src/lib/rewind';
import { BrandLogo } from '../components/Brand';
import { BODY, DISPLAY } from '../rewind/lib/fonts';
import { fitDisplayLine, fitDisplayLines } from '../rewind/lib/fit';
import { back, clamp, inn, lerp, out, p } from '../rewind/lib/anim';
import type { UcheNancy2026Props } from './types';

export const RECAP_WIDTH = 1080;
export const RECAP_HEIGHT = 1920;
export const RECAP_FPS = 30;
export const RECAP_WIPE = 0.38;

/** 18.0 seconds = 540 frames @ 30fps */
export const RECAP_SCENE = {
  hook: 0,
  volume: 2.6,
  topStar: 6.2,
  leaderboard: 9.4,
  topHits: 12.6,
  closing: 16.0,
  end: 18.0,
} as const;

export const RECAP_TOTAL_FRAMES = RECAP_SCENE.end * RECAP_FPS;

const PAD_X = 80;
const PAD_Y = 104;
const INNER = RECAP_WIDTH - PAD_X * 2; // 920px

export const useRecapSeconds = (): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / (fps || RECAP_FPS);
};

const fadeUp = (x: number, dist = 36): React.CSSProperties => ({
  opacity: x,
  translate: `0px ${((1 - x) * dist).toFixed(2)}px`,
});

const formatCompactViews = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
};

const initialsFor = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

const Shell: React.FC<{
  background: string;
  color?: string;
  children: React.ReactNode;
}> = ({ background, color = REWIND.cream, children }) => (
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
    }}
  >
    {children}
  </div>
);

const Header: React.FC<{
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
      <Img src={staticFile('brand/icon.svg')} style={{ width: 42, height: 42, objectFit: 'contain' }} />
      <span
        style={{
          fontSize: 24,
          fontWeight: 700,
          letterSpacing: 4,
          textTransform: 'uppercase',
          color: accent,
        }}
      >
        MuviDB Recap
      </span>
    </div>
    <span
      style={{
        fontSize: 22,
        fontWeight: 700,
        letterSpacing: 3,
        textTransform: 'uppercase',
        color: muted,
      }}
    >
      {rightLabel}
    </span>
  </div>
);

const Footer: React.FC<{ color?: string; opacity?: number }> = ({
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
export const HookScene: React.FC<{ data: UcheNancy2026Props }> = ({ data }) => {
  const l = useRecapSeconds() - RECAP_SCENE.hook;
  const posterSlice = data.topHits.slice(0, 6);

  return (
    <Shell background={REWIND.ink}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: lerp(0, 0.17, out(p(l, 0, 0.8))),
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
              <Img src={staticFile(item.file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(circle at 24% 52%, rgba(18,11,7,0.88) 0%, rgba(18,11,7,0.96) 72%)',
        }}
      />

      <Header rightLabel={data.channelHandle} opacity={out(p(l, 0, 0.35))} />

      <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Founder / Channel identity pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            marginBottom: 8,
            ...fadeUp(out(p(l, 0.05, 0.5))),
          }}
        >
          <div
            style={{
              width: 112,
              height: 112,
              borderRadius: '50%',
              overflow: 'hidden',
              border: `4px solid ${REWIND.orange}`,
              flexShrink: 0,
            }}
          >
            <Img
              src={staticFile(data.founderPhoto)}
              style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span
              style={{
                fontSize: 30,
                fontWeight: 700,
                letterSpacing: 3,
                color: REWIND.orange,
                textTransform: 'uppercase',
              }}
            >
              Channel Spotlight
            </span>
            <span style={{ fontSize: 38, fontWeight: 700, color: REWIND.cream }}>{data.channelName}</span>
          </div>
        </div>

        {['UCHE NANCY TV', `${data.year}`, 'RECAP'].map((line, i) => {
          const reveal = out(p(l, 0.22 + i * 0.14, 0.76 + i * 0.14));
          const size = i === 1 ? 250 : i === 0 ? 156 : 190;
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
            marginTop: 10,
            ...fadeUp(out(p(l, 1.05, 1.55))),
          }}
        >
          <div
            style={{
              background: REWIND.card,
              border: `2px solid ${REWIND.hairline}`,
              borderRadius: 999,
              padding: '14px 28px',
              fontSize: 32,
              fontWeight: 700,
              color: REWIND.cream,
            }}
          >
            {data.movieCount} Movies Released
          </div>
          <div
            style={{
              background: REWIND.orange,
              borderRadius: 999,
              padding: '14px 28px',
              fontSize: 32,
              fontWeight: 700,
              color: REWIND.ink,
            }}
          >
            {formatCompactViews(data.totalViews)}+ Views
          </div>
        </div>
      </div>

      <Footer opacity={out(p(l, 0.8, 1.3))} />
    </Shell>
  );
};

// ---------------------------------------------------------------------------
// 2. VOLUME + POSTER BURST SCENE (2.6s - 6.2s)
// ---------------------------------------------------------------------------
export const VolumePostersScene: React.FC<{ data: UcheNancy2026Props }> = ({ data }) => {
  const l = useRecapSeconds() - RECAP_SCENE.volume;
  const posters = data.topHits.slice(0, 12);
  const n = Math.max(1, posters.length);

  const deckProgress = p(l, 0.25, 2.35);
  const activeIdx = Math.min(n - 1, Math.floor(Math.pow(deckProgress, 0.85) * n));
  const viewsMillions = (data.totalViews / 1_000_000) * out(p(l, 0.35, 2.2));
  const pulse = p(l, 2.25, 2.55);
  const heroStr = `${(data.totalViews / 1_000_000).toFixed(1)}M`;
  const numSize = fitDisplayLine(heroStr, INNER, 240);

  return (
    <Shell background={REWIND.card}>
      <Header rightLabel="CATALOG & REACH" opacity={out(p(l, 0, 0.3))} />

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
                width: 550,
                height: 740,
                borderRadius: 24,
                overflow: 'hidden',
                border: `4px solid ${i === activeIdx ? REWIND.orange : REWIND.hairline}`,
                boxShadow: '0 24px 70px rgba(0,0,0,0.65)',
                opacity: shown ? 1 : 0,
                rotate: `${rot}deg`,
                scale: `${lerp(1.12, 1, k).toFixed(4)}`,
              }}
            >
              <Img src={staticFile(poster.file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, zIndex: 2 }}>
        <div
          style={{
            fontSize: 42,
            fontWeight: 700,
            color: REWIND.mutedOnDark,
            ...fadeUp(out(p(l, 0.2, 0.6))),
          }}
        >
          YOUTUBE VIEWS IN {data.year}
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
          {viewsMillions.toFixed(1)}M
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
            {data.movieCount} Movies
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
            {data.meanRating.toFixed(2)} Avg Rating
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
            {data.totalReviews} Reviews
          </span>
        </div>
      </div>

      <Footer opacity={out(p(l, 1.4, 2.0))} />
    </Shell>
  );
};

// ---------------------------------------------------------------------------
// 3. TOP STAR SPOTLIGHT SCENE (6.2s - 9.4s)
// ---------------------------------------------------------------------------
export const TopStarScene: React.FC<{ data: UcheNancy2026Props }> = ({ data }) => {
  const l = useRecapSeconds() - RECAP_SCENE.topStar;
  const hero = data.topStars[0];
  const { fontSize, lines } = fitDisplayLines(hero?.name ?? 'Chinenye Nnebe', INNER, 130, 2);
  const portraitScale = lerp(1.08, 1, out(p(l, 0.2, 1.4)));
  const slam = inn(p(l, 0.85, 1.18));
  const actorCount = Math.round((hero?.count ?? 11) * out(p(l, 0.95, 1.7)));

  return (
    <Shell background={REWIND.cream} color={REWIND.ink}>
      <Header
        rightLabel="#1 STAR OF THE CHANNEL"
        accent={REWIND.ink}
        muted={REWIND.mutedOnCream}
        opacity={out(p(l, 0, 0.3))}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 26, alignItems: 'flex-start' }}>
        <div
          style={{
            fontSize: 42,
            fontWeight: 700,
            color: REWIND.mutedOnCream,
            textTransform: 'uppercase',
            letterSpacing: 2,
            ...fadeUp(out(p(l, 0.12, 0.5))),
          }}
        >
          Most Featured Actor in 2026
        </div>

        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 700,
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
              top: 24,
              left: 24,
              background: REWIND.orange,
              color: REWIND.ink,
              fontFamily: DISPLAY,
              fontSize: 40,
              padding: '10px 26px',
              borderRadius: 999,
              letterSpacing: 1.5,
            }}
          >
            #1 CAST FAVORITE
          </div>
        </div>

        <div
          style={{
            fontFamily: DISPLAY,
            fontSize,
            lineHeight: 0.94,
            textTransform: 'uppercase',
            color: REWIND.ink,
            ...fadeUp(out(p(l, 0.45, 0.95))),
          }}
        >
          {lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 18,
            padding: '18px 34px',
            borderRadius: 20,
            background: REWIND.orange,
            color: REWIND.ink,
            fontFamily: DISPLAY,
            fontSize: 64,
            lineHeight: 1,
            opacity: clamp(slam * 1.4),
            scale: `${lerp(1.5, 1, slam).toFixed(4)}`,
          }}
        >
          {actorCount} MOVIES IN {data.year}
        </div>

        <div
          style={{
            fontSize: 30,
            fontWeight: 600,
            color: REWIND.mutedOnCream,
            ...fadeUp(out(p(l, 1.35, 1.85))),
          }}
        >
          Headlined 27.5% of {data.channelName}&apos;s 2026 slate
        </div>
      </div>

      <Footer color={REWIND.mutedOnCream} opacity={out(p(l, 0.4, 0.9))} />
    </Shell>
  );
};

// ---------------------------------------------------------------------------
// 4. CAST LEADERBOARD SCENE (9.4s - 12.6s)
// ---------------------------------------------------------------------------
export const CastLeaderboardScene: React.FC<{ data: UcheNancy2026Props }> = ({ data }) => {
  const l = useRecapSeconds() - RECAP_SCENE.leaderboard;
  const stars = data.topStars.slice(0, 5);
  const topVal = Math.max(1, stars[0]?.count ?? 11);

  return (
    <Shell background={REWIND.ink}>
      <Header rightLabel="TOP PERFORMERS" opacity={out(p(l, 0, 0.3))} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 108,
            lineHeight: 0.95,
            textTransform: 'uppercase',
            color: REWIND.cream,
            ...fadeUp(out(p(l, 0.1, 0.55))),
          }}
        >
          MOST FEATURED <span style={{ color: REWIND.orange }}>STARS</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {stars.map((star, idx) => {
            const delay = 0.35 + idx * 0.16;
            const reveal = out(p(l, delay, delay + 0.55));
            const barAnim = out(p(l, delay + 0.12, delay + 0.85));
            const ratio = star.count / topVal;
            const isFirst = idx === 0;

            return (
              <div
                key={star.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 20,
                  padding: '18px 22px',
                  borderRadius: 22,
                  background: REWIND.card,
                  border: `2px solid ${isFirst ? REWIND.orange : REWIND.hairline}`,
                  ...fadeUp(reveal, 28),
                }}
              >
                <div
                  style={{
                    width: 68,
                    fontFamily: DISPLAY,
                    fontSize: 54,
                    lineHeight: 1,
                    color: isFirst ? REWIND.orange : REWIND.mutedOnDark,
                    textAlign: 'center',
                    flexShrink: 0,
                  }}
                >
                  #{star.rank}
                </div>

                <div
                  style={{
                    width: 108,
                    height: 108,
                    borderRadius: 18,
                    overflow: 'hidden',
                    background: '#2E1B11',
                    border: `2px solid ${isFirst ? REWIND.orange : REWIND.hairline}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {star.photo ? (
                    <Img
                      src={staticFile(star.photo)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
                    />
                  ) : (
                    <span style={{ fontFamily: DISPLAY, fontSize: 44, color: REWIND.orange }}>
                      {initialsFor(star.name)}
                    </span>
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
                    <span
                      style={{
                        fontSize: 38,
                        fontWeight: 700,
                        color: REWIND.cream,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {star.name}
                    </span>
                    <span style={{ fontFamily: DISPLAY, fontSize: 54, lineHeight: 1, color: REWIND.orange }}>
                      {star.count}
                    </span>
                  </div>
                  <div style={{ height: 14, borderRadius: 999, background: '#2E1B11', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${(ratio * barAnim * 100).toFixed(2)}%`,
                        borderRadius: 999,
                        background: isFirst ? REWIND.orange : REWIND.cream,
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
            marginTop: 6,
            padding: '18px 24px',
            borderRadius: 18,
            background: REWIND.card,
            border: `2px solid ${REWIND.hairline}`,
            fontSize: 28,
            fontWeight: 600,
            color: REWIND.mutedOnDark,
            lineHeight: 1.35,
            ...fadeUp(out(p(l, 1.4, 2.0))),
          }}
        >
          {data.genreSummary}
        </div>
      </div>

      <Footer opacity={out(p(l, 0.5, 1.0))} />
    </Shell>
  );
};

// ---------------------------------------------------------------------------
// 5. TOP 10 HIGHEST-RATED HITS SCENE (12.6s - 16.0s)
// ---------------------------------------------------------------------------
export const TopRatedHitsScene: React.FC<{ data: UcheNancy2026Props }> = ({ data }) => {
  const l = useRecapSeconds() - RECAP_SCENE.topHits;
  const hits = data.topHits.slice(0, 10);

  return (
    <Shell background={REWIND.orange} color={REWIND.ink}>
      <Header
        rightLabel="HIGHEST RATED"
        accent={REWIND.ink}
        muted={REWIND.deepBrown}
        opacity={out(p(l, 0, 0.3))}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            ...fadeUp(out(p(l, 0.08, 0.45))),
          }}
        >
          <span style={{ fontFamily: DISPLAY, fontSize: 102, lineHeight: 0.92, textTransform: 'uppercase' }}>
            TOP 10 MOVIES
          </span>
          <span
            style={{
              background: REWIND.ink,
              color: REWIND.cream,
              fontFamily: DISPLAY,
              fontSize: 42,
              padding: '8px 22px',
              borderRadius: 14,
            }}
          >
            OF {data.year}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {hits.map((hit, idx) => {
            const delay = 0.22 + idx * 0.08;
            const reveal = out(p(l, delay, delay + 0.42));
            const isTop3 = idx < 3;
            return (
              <div
                key={hit.title}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                  padding: '10px 16px',
                  borderRadius: 16,
                  background: isTop3 ? REWIND.ink : 'rgba(18,11,7,0.12)',
                  color: isTop3 ? REWIND.cream : REWIND.ink,
                  border: `2px solid ${isTop3 ? REWIND.ink : 'rgba(18,11,7,0.22)'}`,
                  ...fadeUp(reveal, 20),
                }}
              >
                <div
                  style={{
                    width: 46,
                    fontFamily: DISPLAY,
                    fontSize: 38,
                    lineHeight: 1,
                    color: isTop3 ? REWIND.orange : REWIND.ink,
                    textAlign: 'center',
                    flexShrink: 0,
                  }}
                >
                  #{hit.rank}
                </div>

                <div
                  style={{
                    width: 56,
                    height: 76,
                    borderRadius: 10,
                    overflow: 'hidden',
                    flexShrink: 0,
                    border: `2px solid ${isTop3 ? REWIND.orange : REWIND.ink}`,
                  }}
                >
                  <Img src={staticFile(hit.file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span
                    style={{
                      fontSize: 32,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {hit.title}
                  </span>
                  <span
                    style={{
                      fontSize: 22,
                      fontWeight: 600,
                      color: isTop3 ? REWIND.mutedOnDark : REWIND.deepBrown,
                    }}
                  >
                    {formatCompactViews(hit.views)} views{hit.liked != null ? ` · ${hit.liked}% liked` : ''}
                  </span>
                </div>

                <div
                  style={{
                    padding: '8px 18px',
                    borderRadius: 12,
                    background: isTop3 ? REWIND.orange : REWIND.ink,
                    color: isTop3 ? REWIND.ink : REWIND.cream,
                    fontFamily: DISPLAY,
                    fontSize: 38,
                    lineHeight: 1,
                    flexShrink: 0,
                  }}
                >
                  {hit.rating.toFixed(1)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Footer color={REWIND.deepBrown} opacity={out(p(l, 0.4, 0.9))} />
    </Shell>
  );
};

// ---------------------------------------------------------------------------
// 6. CLOSING SCENE (16.0s - 18.0s)
// ---------------------------------------------------------------------------
export const ClosingScene: React.FC<{ data: UcheNancy2026Props; settled?: boolean }> = ({
  data,
  settled = false,
}) => {
  const wrapSeconds = useRecapSeconds();
  const l = settled ? 2.0 : wrapSeconds - RECAP_SCENE.closing;
  const k = back(p(l, 0.15, 0.8));

  return (
    <Shell background={REWIND.ink}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 50% 42%, rgba(255,92,0,0.28) 0%, rgba(18,11,7,0.96) 66%)',
          pointerEvents: 'none',
        }}
      />

      <Header rightLabel={`${data.year} CHANNEL RECAP`} opacity={out(p(l, 0, 0.35))} />

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 32,
        }}
      >
        <div
          style={{
            scale: `${lerp(0.85, 1, clamp(k)).toFixed(4)}`,
            opacity: clamp(p(l, 0.05, 0.4)),
          }}
        >
          <BrandLogo variant="orange" style={{ width: 380 }} />
        </div>

        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 124,
            lineHeight: 0.96,
            textTransform: 'uppercase',
            color: REWIND.cream,
            ...fadeUp(out(p(l, 0.25, 0.75))),
          }}
        >
          UCHE NANCY TV
          <br />
          <span style={{ color: REWIND.orange }}>{data.year} RECAP</span>
        </div>

        <div
          style={{
            width: '100%',
            padding: '30px 34px',
            borderRadius: 24,
            background: REWIND.card,
            border: `2px solid ${REWIND.hairline}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            fontSize: 33,
            fontWeight: 700,
            color: REWIND.cream,
            ...fadeUp(out(p(l, 0.45, 0.95))),
          }}
        >
          <div>
            {data.movieCount} Movies · {formatCompactViews(data.totalViews)}+ Views
          </div>
          <div style={{ color: REWIND.mutedOnDark }}>
            #1 Star: {data.topStars[0]?.name} ({data.topStars[0]?.count} movies)
          </div>
          <div style={{ color: REWIND.orange }}>
            #1 Rated: {data.topHits[0]?.title} ({data.topHits[0]?.rating.toFixed(1)}/10)
          </div>
        </div>

        <div
          style={{
            padding: '22px 50px',
            borderRadius: 999,
            background: REWIND.orange,
            color: REWIND.ink,
            fontFamily: DISPLAY,
            fontSize: 52,
            letterSpacing: 2,
            ...fadeUp(out(p(l, 0.65, 1.1))),
          }}
        >
          MUVIDB.COM
        </div>
      </div>

      <Footer opacity={out(p(l, 0.5, 0.95))} />
    </Shell>
  );
};
