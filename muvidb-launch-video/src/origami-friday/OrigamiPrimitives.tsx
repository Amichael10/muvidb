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
import { fontFamilies } from "../feature-series/lib/fonts";

export const ORIGAMI_PALETTE = {
  obsidianPaper: "#161416",
  charcoalPaper: "#201D1E",
  creamPaper: "#FAF1E2",
  warmCream: "#F2E2C9",
  terracotta: "#FF5A1F",
  burntOrange: "#D84315",
  kraftTan: "#C49566",
  inkDark: "#1B1715",
  inkMuted: "#5E5148",
  goldTicket: "#E8A838",
};

export const ORIGAMI_EASE = Easing.bezier(0.22, 1, 0.36, 1);

/** Tactile macro diorama backdrop with gentle camera drift, crease vignette, and subtle paper grain. */
export const PaperDioramaStage: React.FC<{
  readonly src: string;
  readonly dim?: number;
}> = ({ src, dim = 0.42 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const zoom = interpolate(frame, [0, durationInFrames], [1.02, 1.11], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const panY = interpolate(frame, [0, durationInFrames], [0, -24], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: ORIGAMI_PALETTE.obsidianPaper, overflow: "hidden" }}>
      <Img
        src={staticFile(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          scale: zoom,
          translate: `0px ${panY}px`,
        }}
      />
      {/* Directional warm studio paper-depth scrim */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, rgba(22,20,22,${(dim + 0.16).toFixed(2)}) 0%, rgba(22,20,22,${(dim * 0.65).toFixed(2)}) 42%, rgba(22,20,22,${Math.min(0.88, dim + 0.32).toFixed(2)}) 100%)`,
        }}
      />
      {/* Subtle diagonal fold-crease light reflection */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(135deg, rgba(255,245,228,0.06) 0%, transparent 48%, rgba(0,0,0,0.18) 50%, transparent 52%)",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

/** Handcrafted origami paper-folded card that hinges open in 3D from its top crease. */
export const PaperFoldCard: React.FC<{
  readonly children: React.ReactNode;
  readonly delayFrames?: number;
  readonly variant?: "cream" | "charcoal" | "terracotta";
  readonly rotationDeg?: number;
  readonly style?: React.CSSProperties;
}> = ({
  children,
  delayFrames = 0,
  variant = "cream",
  rotationDeg = 0,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const p = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 16, mass: 0.78, stiffness: 145 },
  });

  const foldTilt = interpolate(p, [0, 1], [-38, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const bg =
    variant === "cream"
      ? ORIGAMI_PALETTE.creamPaper
      : variant === "terracotta"
        ? ORIGAMI_PALETTE.burntOrange
        : ORIGAMI_PALETTE.charcoalPaper;

  const border =
    variant === "cream"
      ? "rgba(196, 149, 102, 0.5)"
      : variant === "terracotta"
        ? "rgba(255, 212, 178, 0.45)"
        : "rgba(255, 241, 226, 0.18)";

  return (
    <div
      style={{
        position: "relative",
        backgroundColor: bg,
        border: `2px solid ${border}`,
        borderRadius: 18,
        boxShadow:
          "0 22px 45px rgba(0,0,0,0.52), 0 4px 0 rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.25)",
        transformOrigin: "top center",
        transform: `perspective(1100px) rotateX(${foldTilt}deg) rotate(${rotationDeg}deg)`,
        opacity: p,
        translate: `0px ${interpolate(p, [0, 1], [30, 0])}px`,
        scale: interpolate(p, [0, 1], [0.94, 1]),
        overflow: "hidden",
        ...style,
      }}
    >
      {/* Folded top-right cardstock corner dog-ear triangle */}
      <div
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          width: 28,
          height: 28,
          background:
            variant === "cream"
              ? "linear-gradient(225deg, #2B2523 50%, #DEC7A6 50%)"
              : "linear-gradient(225deg, #161416 50%, rgba(255,255,255,0.16) 50%)",
          boxShadow: "-2px 2px 6px rgba(0,0,0,0.22)",
          pointerEvents: "none",
        }}
      />
      {children}
    </div>
  );
};

/** Bookmark-style notched cardstock eyebrow ribbon. */
export const PaperRibbonBadge: React.FC<{
  readonly text: string;
  readonly delayFrames?: number;
}> = ({ text, delayFrames = 4 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 155 },
  });

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "11px 24px",
        borderRadius: 10,
        backgroundColor: ORIGAMI_PALETTE.terracotta,
        boxShadow: "0 10px 24px rgba(0,0,0,0.4), inset 0 2px 0 rgba(255,255,255,0.3)",
        opacity: p,
        scale: interpolate(p, [0, 1], [0.88, 1]),
      }}
    >
      <div style={{ width: 9, height: 9, borderRadius: 2, transform: "rotate(45deg)", backgroundColor: ORIGAMI_PALETTE.creamPaper }} />
      <span
        style={{
          fontFamily: fontFamilies.label,
          fontSize: 23,
          fontWeight: 700,
          letterSpacing: 2,
          textTransform: "uppercase",
          color: ORIGAMI_PALETTE.creamPaper,
        }}
      >
        {text}
      </span>
    </div>
  );
};

/** Tactile cardstock top bar showing MuviDB craft stamp & timeline fold progress. */
export const PaperTopBar: React.FC<{ readonly tag: string }> = ({ tag }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const pct = Math.min(100, (frame / durationInFrames) * 100);

  return (
    <div
      style={{
        position: "absolute",
        top: 84,
        left: 60,
        right: 60,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        zIndex: 35,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "8px 16px",
          borderRadius: 12,
          backgroundColor: "rgba(250, 241, 226, 0.94)",
          boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
        }}
      >
        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: 7,
            backgroundColor: ORIGAMI_PALETTE.terracotta,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: fontFamilies.title,
            fontSize: 22,
            color: ORIGAMI_PALETTE.creamPaper,
          }}
        >
          M
        </div>
        <span
          style={{
            fontFamily: fontFamilies.title,
            fontSize: 28,
            letterSpacing: 1.5,
            color: ORIGAMI_PALETTE.inkDark,
          }}
        >
          MUVI<span style={{ color: ORIGAMI_PALETTE.terracotta }}>DB</span>
        </span>
      </div>

      <div
        style={{
          padding: "8px 16px",
          borderRadius: 12,
          backgroundColor: "rgba(32, 29, 30, 0.9)",
          border: "1.5px solid rgba(250, 241, 226, 0.25)",
          fontFamily: fontFamilies.label,
          fontSize: 19,
          fontWeight: 700,
          letterSpacing: 1.6,
          textTransform: "uppercase",
          color: ORIGAMI_PALETTE.creamPaper,
          boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
        }}
      >
        {tag}
      </div>

      {/* Creased progress ruler */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: -14,
          height: 4,
          borderRadius: 99,
          backgroundColor: "rgba(250, 241, 226, 0.16)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${pct.toFixed(2)}%`,
            height: "100%",
            backgroundColor: ORIGAMI_PALETTE.terracotta,
          }}
        />
      </div>
    </div>
  );
};

export type OrigamiCue = {
  readonly text: string;
  readonly startFrame: number;
  readonly endFrame: number;
};

/** Synced cream-cardstock caption strip positioned comfortably inside mobile safe areas. */
export const OrigamiCaptions: React.FC<{ readonly cues: readonly OrigamiCue[] }> = ({ cues }) => {
  const frame = useCurrentFrame();
  const active = cues.find((c) => frame >= c.startFrame && frame <= c.endFrame + 6);
  if (!active) return null;

  const opacity = interpolate(
    frame,
    [active.startFrame, active.startFrame + 6, active.endFrame, active.endFrame + 6],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <div
      style={{
        position: "absolute",
        left: 56,
        right: 56,
        bottom: 148,
        display: "flex",
        justifyContent: "center",
        zIndex: 40,
        pointerEvents: "none",
        opacity,
        translate: `0px ${interpolate(opacity, [0, 1], [8, 0])}px`,
      }}
    >
      <div
        style={{
          maxWidth: 940,
          padding: "16px 26px",
          borderRadius: 16,
          backgroundColor: "rgba(250, 241, 226, 0.96)",
          border: "2px solid rgba(196, 149, 102, 0.65)",
          boxShadow: "0 16px 36px rgba(0,0,0,0.6), 0 4px 0 rgba(0,0,0,0.22)",
          textAlign: "center",
          fontFamily: fontFamilies.body,
          fontSize: 34,
          fontWeight: 700,
          lineHeight: 1.28,
          color: ORIGAMI_PALETTE.inkDark,
        }}
      >
        {active.text}
      </div>
    </div>
  );
};
