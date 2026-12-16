import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { brand } from "../../actor-alert/styles/brand";
import { fontFamilies } from "../lib/fonts";
import type { CaptionCue, FeatureLayout } from "../types";

export const FEATURE_EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

/** Smooth full-bleed atmospheric backdrop built from a custom editorial illustration. */
export const EditorialBackdrop: React.FC<{
  readonly src: string;
  readonly accentColor?: string;
  readonly dimStart?: number;
  readonly dimTarget?: number;
}> = ({
  src,
  accentColor = brand.orange,
  dimStart = 0.28,
  dimTarget = 0.72,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const dimOpacity = interpolate(frame, [0, 180, 260], [dimStart, dimStart, dimTarget], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: brand.black, overflow: "hidden" }}>
      <Img
        src={staticFile(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          scale: interpolate(frame, [0, durationInFrames], [1.02, 1.12], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: `${interpolate(frame, [0, durationInFrames], [0, -18], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}px ${interpolate(frame, [0, durationInFrames], [0, -24], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}px`,
          opacity: 0.92,
        }}
      />
      {/* Dynamic darkening overlay once UI cards step forward */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 34%, rgba(8,8,10,${(dimOpacity * 0.68).toFixed(3)}) 0%, rgba(8,8,10,${Math.min(0.95, dimOpacity + 0.14).toFixed(3)}) 85%)`,
        }}
      />
      {/* Warm brand radial aura */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(64% 42% at 50% 22%, ${accentColor}26 0%, transparent 72%)`,
          pointerEvents: "none",
        }}
      />
      {/* Top/Bottom safe readability vignette */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(8,8,10,0.72) 0%, rgba(8,8,10,0.0) 24%, rgba(8,8,10,0.0) 64%, rgba(8,8,10,0.88) 100%)",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

/** Small condensed uppercase eyebrow badge with live indicator dot. */
export const EyebrowPill: React.FC<{
  readonly text: string;
  readonly delayFrames?: number;
  readonly accentColor?: string;
}> = ({ text, delayFrames = 4, accentColor = brand.orange }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const p = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 18, mass: 0.7, stiffness: 160 },
  });

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 20px",
        borderRadius: 999,
        backgroundColor: "rgba(19, 19, 23, 0.85)",
        border: `1.5px solid ${accentColor}66`,
        backdropFilter: "blur(12px)",
        opacity: p,
        scale: interpolate(p, [0, 1], [0.9, 1]),
      }}
    >
      <div
        style={{
          width: 9,
          height: 9,
          borderRadius: 99,
          backgroundColor: accentColor,
          boxShadow: `0 0 12px ${accentColor}`,
        }}
      />
      <span
        style={{
          fontFamily: fontFamilies.label,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: 2.2,
          textTransform: "uppercase",
          color: brand.text,
        }}
      >
        {text}
      </span>
    </div>
  );
};

/** Animated Bebas Neue scene title + optional subtitle. */
export const SceneHeading: React.FC<{
  readonly title: string;
  readonly subtitle?: string;
  readonly size?: number;
  readonly align?: "center" | "left";
  readonly delayFrames?: number;
  readonly accentWord?: string;
}> = ({
  title,
  subtitle,
  size = 86,
  align = "center",
  delayFrames = 0,
  accentWord,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 20, mass: 0.85, stiffness: 145 },
  });

  const parts = accentWord && title.includes(accentWord)
    ? title.split(accentWord)
    : null;

  return (
    <div
      style={{
        textAlign: align,
        opacity: enter,
        translate: `0px ${interpolate(enter, [0, 1], [28, 0])}px`,
      }}
    >
      <div
        style={{
          fontFamily: fontFamilies.title,
          fontSize: size,
          lineHeight: 0.96,
          letterSpacing: 1.4,
          color: brand.white,
          textShadow: "0 8px 34px rgba(0,0,0,0.85)",
        }}
      >
        {parts ? (
          <>
            {parts[0]}
            <span style={{ color: brand.orange }}>{accentWord}</span>
            {parts.slice(1).join(accentWord)}
          </>
        ) : (
          title
        )}
      </div>
      {subtitle ? (
        <div
          style={{
            marginTop: 14,
            fontFamily: fontFamilies.body,
            fontSize: Math.round(size * 0.34),
            fontWeight: 500,
            lineHeight: 1.32,
            color: brand.textMuted,
            textShadow: "0 4px 20px rgba(0,0,0,0.85)",
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  );
};

/** Concentric tap ring + press dot for interactive walkthrough beats. */
export const TapPulse: React.FC<{
  readonly atFrame: number;
  readonly x: number | string;
  readonly y: number | string;
  readonly color?: string;
}> = ({ atFrame, x, y, color = brand.orange }) => {
  const frame = useCurrentFrame();
  const local = frame - atFrame;
  if (local < -4 || local > 34) return null;

  const t = Math.max(0, Math.min(1, local / 28));
  const ringScale = interpolate(t, [0, 1], [0.35, 2.3], { easing: FEATURE_EASE_OUT });
  const ringOpacity = interpolate(t, [0, 0.25, 1], [0, 0.9, 0]);

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 56,
        height: 56,
        marginLeft: -28,
        marginTop: -28,
        pointerEvents: "none",
        zIndex: 30,
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: "50%",
          border: `3px solid ${color}`,
          scale: ringScale,
          opacity: ringOpacity,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 16,
          borderRadius: "50%",
          backgroundColor: "rgba(255,255,255,0.92)",
          boxShadow: `0 0 18px ${color}`,
          opacity: local >= 0 && local <= 14 ? 1 - local / 14 : 0,
          scale: local >= 0 && local <= 14 ? 1 - (local / 14) * 0.35 : 0.8,
        }}
      />
    </div>
  );
};

/** Synced spoken captions inside safe areas so sound-off viewers read effortlessly. */
export const SyncedCaptions: React.FC<{
  readonly cues: readonly CaptionCue[];
  readonly layout: FeatureLayout;
}> = ({ cues, layout }) => {
  const frame = useCurrentFrame();
  const active = cues.find((c) => frame >= c.startFrame && frame <= c.endFrame + 10);
  if (!active) return null;

  const enter = interpolate(
    frame,
    [active.startFrame, active.startFrame + 8, active.endFrame, active.endFrame + 10],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const bottomOffset = layout === "vertical" ? 210 : layout === "square" ? 64 : 56;
  const fontSize = layout === "vertical" ? 36 : layout === "square" ? 30 : 34;

  return (
    <div
      style={{
        position: "absolute",
        left: 56,
        right: 56,
        bottom: bottomOffset,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 40,
        opacity: enter,
        translate: `0px ${interpolate(enter, [0, 1], [10, 0])}px`,
      }}
    >
      <div
        style={{
          maxWidth: layout === "landscape" ? 1180 : 920,
          padding: "16px 26px",
          borderRadius: 18,
          backgroundColor: "rgba(10, 10, 14, 0.82)",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          backdropFilter: "blur(14px)",
          textAlign: "center",
          fontFamily: fontFamilies.body,
          fontSize,
          fontWeight: 600,
          lineHeight: 1.32,
          color: brand.white,
          boxShadow: "0 14px 36px rgba(0,0,0,0.65)",
        }}
      >
        {active.text}
      </div>
    </div>
  );
};

/** Subtle top brand watermark bar present inside safe boundaries during walkthroughs. */
export const TopBrandBar: React.FC<{
  readonly sectionTag: string;
  readonly layout: FeatureLayout;
}> = ({ sectionTag, layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = Math.min(1, frame / (66 * fps));

  const topPad = layout === "vertical" ? 90 : 42;
  const sidePad = layout === "vertical" ? 64 : 64;

  return (
    <div
      style={{
        position: "absolute",
        top: topPad,
        left: sidePad,
        right: sidePad,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        zIndex: 35,
        pointerEvents: "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            background: `linear-gradient(135deg, ${brand.orange}, ${brand.orangeDeep})`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: fontFamilies.title,
            fontSize: 24,
            color: brand.white,
            boxShadow: `0 6px 18px ${brand.orange}55`,
          }}
        >
          M
        </div>
        <span
          style={{
            fontFamily: fontFamilies.title,
            fontSize: 30,
            letterSpacing: 1.5,
            color: brand.white,
          }}
        >
          MUVI<span style={{ color: brand.orange }}>DB</span>
        </span>
      </div>

      <div
        style={{
          padding: "7px 16px",
          borderRadius: 999,
          backgroundColor: "rgba(26, 26, 32, 0.86)",
          border: "1px solid rgba(255,255,255,0.12)",
          fontFamily: fontFamilies.label,
          fontSize: 20,
          letterSpacing: 1.6,
          textTransform: "uppercase",
          color: brand.textMuted,
        }}
      >
        {sectionTag}
      </div>

      {/* Slim top timeline progress bar */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: -14,
          height: 3,
          borderRadius: 99,
          backgroundColor: "rgba(255,255,255,0.1)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${(progress * 100).toFixed(2)}%`,
            height: "100%",
            background: `linear-gradient(90deg, ${brand.orange}, #FFB020)`,
          }}
        />
      </div>
    </div>
  );
};

/** Responsive dark obsidian glass card container. */
export const GlassCard: React.FC<{
  readonly children: React.ReactNode;
  readonly delayFrames?: number;
  readonly highlight?: boolean;
  readonly style?: React.CSSProperties;
}> = ({ children, delayFrames = 0, highlight = false, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const p = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 18, mass: 0.75, stiffness: 150 },
  });

  return (
    <div
      style={{
        borderRadius: 24,
        backgroundColor: highlight ? "rgba(28, 16, 12, 0.88)" : "rgba(19, 19, 23, 0.90)",
        border: `1.5px solid ${highlight ? brand.orange : "rgba(255, 255, 255, 0.11)"}`,
        backdropFilter: "blur(16px)",
        boxShadow: highlight
          ? `0 20px 50px rgba(0,0,0,0.6), 0 0 32px ${brand.orange}24`
          : "0 18px 44px rgba(0,0,0,0.55)",
        opacity: p,
        translate: `0px ${interpolate(p, [0, 1], [26, 0])}px`,
        scale: interpolate(p, [0, 1], [0.96, 1]),
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** Final closing Brand Card with 3 summary pills & CTA. */
export const ClosingBrandScene: React.FC<{
  readonly pills: readonly [string, string, string];
  readonly tagline: string;
  readonly ctaUrl: string;
  readonly layout: FeatureLayout;
}> = ({ pills, tagline, ctaUrl, layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoPop = spring({
    frame: Math.max(0, frame - 6),
    fps,
    config: { damping: 14, mass: 0.8, stiffness: 150 },
  });

  const ctaPop = spring({
    frame: Math.max(0, frame - 52),
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 160 },
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: layout === "vertical" ? "160px 68px 260px" : "80px 90px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: layout === "square" ? 24 : 34,
          width: "100%",
          maxWidth: 920,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            opacity: logoPop,
            scale: interpolate(logoPop, [0, 1], [0.85, 1]),
          }}
        >
          <div
            style={{
              width: 82,
              height: 82,
              borderRadius: 22,
              background: `linear-gradient(135deg, ${brand.orange}, ${brand.orangeDeep})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: fontFamilies.title,
              fontSize: 56,
              color: brand.white,
              boxShadow: `0 16px 40px ${brand.orange}66`,
            }}
          >
            M
          </div>
          <div
            style={{
              fontFamily: fontFamilies.title,
              fontSize: 94,
              letterSpacing: 3,
              color: brand.white,
            }}
          >
            MUVI<span style={{ color: brand.orange }}>DB</span>
          </div>
        </div>

        <div
          style={{
            fontFamily: fontFamilies.body,
            fontSize: layout === "square" ? 32 : 38,
            fontWeight: 600,
            color: brand.text,
            textAlign: "center",
            lineHeight: 1.25,
            opacity: logoPop,
          }}
        >
          {tagline}
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 14,
            width: "100%",
          }}
        >
          {pills.map((label, idx) => (
            <GlassCard
              key={label}
              delayFrames={18 + idx * 10}
              highlight={idx === 0}
              style={{
                padding: "16px 24px",
                borderRadius: 999,
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span style={{ color: brand.orange, fontSize: 24, fontWeight: 700 }}>✓</span>
              <span
                style={{
                  fontFamily: fontFamilies.body,
                  fontSize: 25,
                  fontWeight: 600,
                  color: brand.white,
                }}
              >
                {label}
              </span>
            </GlassCard>
          ))}
        </div>

        <div
          style={{
            marginTop: 10,
            padding: "22px 44px",
            borderRadius: 999,
            background: `linear-gradient(135deg, ${brand.orange}, ${brand.orangeDeep})`,
            boxShadow: `0 18px 46px ${brand.orange}55`,
            opacity: ctaPop,
            scale: interpolate(ctaPop, [0, 1], [0.9, 1]),
          }}
        >
          <span
            style={{
              fontFamily: fontFamilies.label,
              fontSize: 38,
              fontWeight: 700,
              letterSpacing: 1.8,
              color: brand.white,
            }}
          >
            {ctaUrl}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
