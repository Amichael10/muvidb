import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { fontFamilies } from "../feature-series/lib/fonts";
import timings from "./origamiTimings.json";
import {
  ORIGAMI_EASE,
  ORIGAMI_PALETTE,
  OrigamiCaptions,
  type OrigamiCue,
  PaperDioramaStage,
  PaperFoldCard,
  PaperRibbonBadge,
  PaperTopBar,
} from "./OrigamiPrimitives";

export type OrigamiLayout = "vertical" | "square" | "landscape";

export type OrigamiFridayProps = {
  readonly layout: OrigamiLayout;
  readonly captions: boolean;
  readonly muted: boolean;
};

const CUES = timings.cues as readonly OrigamiCue[];

/**
 * SHOT 1 (0s - 6.2s): Origami office desk — tent calendar flips from THU to FRIDAY
 * while the burnt-orange paper clock hands sweep cleanly to 5:30 PM.
 */
const DeskClockCalendarScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const zoom = interpolate(frame, [0, 186], [1.0, 1.07], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ORIGAMI_EASE,
  });

  // Stop-motion physical calendar frames: flat THU (0..38) -> Nano Banana curl (38..72) -> flat FRIDAY (72+)
  const deskImg =
    frame >= 38 && frame < 72
      ? "assets/origami/shot-1b-curl.jpg"
      : "assets/origami/shot-1-desk.jpg";
  const showFriday = frame >= 70;
  const thuOpacity = frame < 38 ? 1 : frame < 56 ? interpolate(frame, [38, 56], [1, 0]) : 0;

  // Clock hands sweep from 5:18 -> 5:30 smoothly as chime approaches
  const clockSweep = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: { damping: 18, mass: 1.0, stiffness: 80 },
  });
  const minuteAngle = interpolate(clockSweep, [0, 1], [108, 180]); // sweeps cleanly to 6 o'clock (30 min)
  const hourAngle = interpolate(clockSweep, [0, 1], [156, 165]); // 5:30 hour mark

  // Desk phone notification glow around frame 95
  const phonePulse = Math.max(0, Math.sin((frame - 90) * 0.16)) * (frame > 90 ? 1 : 0);

  return (
    <AbsoluteFill style={{ backgroundColor: ORIGAMI_PALETTE.obsidianPaper, overflow: "hidden" }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          transform: `scale(${zoom})`,
          transformOrigin: "48% 48%",
        }}
      >
        <Img
          src={staticFile(deskImg)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />

        {/* Animated Calendar Stamp directly mapped onto the cream origami tent calendar */}
        <div
          style={{
            position: "absolute",
            left: "21.5%",
            top: "44.2%",
            width: "25.5%",
            height: "14.5%",
            transform: "perspective(800px) rotate(-10deg) rotateY(14deg) skewX(-5deg)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          {/* Underlying revealed page: FRIDAY */}
          {showFriday ? (
            <div style={{ textAlign: "center", padding: "6px 12px" }}>
              <div
                style={{
                  fontFamily: fontFamilies.label,
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: 3,
                  color: ORIGAMI_PALETTE.terracotta,
                }}
              >
                TGIF · LAGOS
              </div>
              <div
                style={{
                  fontFamily: fontFamilies.title,
                  fontSize: 58,
                  lineHeight: 0.9,
                  color: ORIGAMI_PALETTE.inkDark,
                  letterSpacing: 1.5,
                }}
              >
                FRIDAY
              </div>
              <div
                style={{
                  marginTop: 2,
                  fontFamily: fontFamilies.label,
                  fontSize: 24,
                  fontWeight: 700,
                  color: ORIGAMI_PALETTE.inkMuted,
                }}
              >
                5:30 PM
              </div>
            </div>
          ) : null}

          {/* Outgoing THU text fading as the real physical paper curls up in shot-1b-curl */}
          {thuOpacity > 0.01 ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                opacity: thuOpacity,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  fontFamily: fontFamilies.title,
                  fontSize: 52,
                  color: ORIGAMI_PALETTE.inkMuted,
                }}
              >
                THU
              </div>
            </div>
          ) : null}
        </div>

        {/* Animated Clock Hands directly inside the octagonal desk clock */}
        <div
          style={{
            position: "absolute",
            left: "59.8%",
            top: "33.0%",
            width: "24.2%",
            height: "14.4%",
            transform: "perspective(800px) rotateY(-18deg) rotate(-3deg)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <svg viewBox="0 0 120 120" width="100%" height="100%">
            {Array.from({ length: 12 }).map((_, i) => {
              const ang = (i * 30 * Math.PI) / 180;
              const x1 = 60 + Math.sin(ang) * 44;
              const y1 = 60 - Math.cos(ang) * 44;
              const x2 = 60 + Math.sin(ang) * 50;
              const y2 = 60 - Math.cos(ang) * 50;
              return (
                <line
                  key={i}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={i % 3 === 0 ? ORIGAMI_PALETTE.terracotta : "#8B796B"}
                  strokeWidth={i % 3 === 0 ? "3" : "1.8"}
                  strokeLinecap="round"
                />
              );
            })}
            {/* Hour hand */}
            <line
              x1="60"
              y1="60"
              x2={60 + Math.sin((hourAngle * Math.PI) / 180) * 26}
              y2={60 - Math.cos((hourAngle * Math.PI) / 180) * 26}
              stroke={ORIGAMI_PALETTE.inkDark}
              strokeWidth="5"
              strokeLinecap="round"
            />
            {/* Minute hand */}
            <line
              x1="60"
              y1="60"
              x2={60 + Math.sin((minuteAngle * Math.PI) / 180) * 38}
              y2={60 - Math.cos((minuteAngle * Math.PI) / 180) * 38}
              stroke={ORIGAMI_PALETTE.terracotta}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="60" cy="60" r="4.5" fill={ORIGAMI_PALETTE.inkDark} />
          </svg>
        </div>

        {/* Soft radial screen-wake glow on the paper phone */}
        {phonePulse > 0.02 ? (
          <div
            style={{
              position: "absolute",
              left: "52%",
              top: "61%",
              width: "38%",
              height: "17%",
              background: `radial-gradient(ellipse at center, rgba(255, 90, 31, ${(0.34 * phonePulse).toFixed(2)}) 0%, transparent 68%)`,
              transform: "rotate(-26deg)",
              pointerEvents: "none",
            }}
          />
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/**
 * SHOT 2 (6.2s - 11.77s): 3-pose Nano Banana stop-motion walk cycle!
 * Hero steps out of office doors (shot-2-suit-exit) -> arms stride forward (shot-2b-stride)
 * -> steps onto sidewalk raising his origami smartphone (shot-2c-phone).
 */
const SuitExitOfficeScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const src =
    frame < 55
      ? "assets/origami/shot-2-suit-exit.jpg"
      : frame < 112
        ? "assets/origami/shot-2b-stride.jpg"
        : "assets/origami/shot-2c-phone.jpg";

  const scale = interpolate(frame, [0, 167], [1.0, 1.13], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ORIGAMI_EASE,
  });
  const panY = interpolate(frame, [0, 167], [0, -20], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const tagEnter = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 16, stiffness: 140 },
  });

  return (
    <AbsoluteFill style={{ backgroundColor: ORIGAMI_PALETTE.obsidianPaper, overflow: "hidden" }}>
      <Img
        src={staticFile(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          scale,
          translate: `0px ${panY}px`,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(22,20,22,0.45) 0%, transparent 28%, transparent 72%, rgba(22,20,22,0.75) 100%)",
          pointerEvents: "none",
        }}
      />
      {/* Compact corner paper tag so hero walking out stays completely unobstructed */}
      <div
        style={{
          position: "absolute",
          top: 175,
          left: 60,
          opacity: tagEnter,
          translate: `0px ${interpolate(tagEnter, [0, 1], [16, 0])}px`,
        }}
      >
        <PaperRibbonBadge text="OFF WORK · GREAT MOVIE · ZERO STRESS" delayFrames={8} />
      </div>
    </AbsoluteFill>
  );
};

/**
 * SHOTS 3 & 4 (11.77s - 27.80s): First-person POV origami hands holding a paper phone.
 * Camera smoothly ZOOMS straight into the held phone screen while tabs rapidly flip
 * across chaotic cinema pages + angry WhatsApp chat, then ONE swipe at 5:32 PM
 * settles into clean ONE SCREEN MuviDB showtimes before gently easing out!
 */
const PhoneHandsZoomScene: React.FC = () => {
  const frame = useCurrentFrame(); // 0 .. 481 frames (11.77s .. 27.80s)
  const { fps } = useVideoConfig();

  // Chaotic phase: 0..282f ("Normally? Six tabs...") -> Calm MuviDB phase: 282..481f ("Now picture opening one screen...")
  const inCalmPhase = frame >= 282;

  // Smooth camera zoom into the phone held by his origami hands (shifted upward slightly so bottom stays clear of captions)
  const zoomIntoPhone = interpolate(
    frame,
    [0, 52, 260, 295, 450, 481],
    [1.0, 2.04, 2.16, 2.1, 1.82, 1.55],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ORIGAMI_EASE },
  );
  const phoneShiftY = interpolate(
    frame,
    [0, 52, 450, 481],
    [0, -48, -44, -20],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ORIGAMI_EASE },
  );

  // Subtle hand micro-tilt while stressing over tabs, settling calmly at 5:32 PM
  const handSwayDeg = inCalmPhase
    ? 0
    : Math.sin(frame * 0.22) * 0.45;

  // Active tab index flickering fast during 26..275
  const chaosTabs = [
    { name: "Filmhouse Lekki", status: "7:15 PM SOLD OUT", color: "#DC2626", city: "Lekki Phase 1", badge: "0 SEATS LEFT", msg: "Waiting on server response..." },
    { name: "Silverbird Abuja", status: "SITE TIMED OUT", color: "#B91C1C", city: "Central Area", badge: "RETRY PAGE", msg: "Please switch to desktop view" },
    { name: "Surulere Cinema", status: "YESTERDAY'S TIMES", color: "#D97706", city: "Adeniran Ogunsanya", badge: "EXPIRED LIST", msg: "Check Instagram bio link?" },
    { name: "Squad Chat (47)", status: "“WHERE WE DEY GO?!”", color: "#15803D", city: "Tunde · Bimpe · Chidi", badge: "ARGUE FAST", msg: "“Back row already gone!!”" },
    { name: "IMAX Ticket Portal", status: "ERROR 404 PAGE", color: "#DC2626", city: "Victoria Island", badge: "BROKEN LINK", msg: "Redirected to main home" },
    { name: "EbonyLife VI", status: "2 FRONT SEATS ONLY", color: "#B91C1C", city: "Adetokunbo Ademola", badge: "ALMOST GONE", msg: "Neck-strain row A left" },
  ];

  const activeChaosIndex = Math.min(
    chaosTabs.length - 1,
    Math.floor(Math.max(0, frame - 26) / 42) % chaosTabs.length,
  );
  const currentTab = chaosTabs[activeChaosIndex];
  const slideOffset = ((frame - 26) % 42) < 6 ? interpolate((frame - 26) % 42, [0, 6], [60, 0]) : 0;

  const calmReveal = spring({
    frame: Math.max(0, frame - 282),
    fps,
    config: { damping: 16, mass: 0.75, stiffness: 150 },
  });

  // Animate the extracted origami paper thumb tapping over the phone screen whenever switching tabs or confirming 5:32 PM
  const tabLocal = (frame - 26) % 42;
  const tapActiveChaos = !inCalmPhase && frame >= 26 && tabLocal < 14;
  const tapActiveCalm = inCalmPhase && frame >= 278 && frame <= 306;
  const showThumbTap = tapActiveChaos || tapActiveCalm;
  const thumbPressX = tapActiveCalm
    ? interpolate(frame, [278, 290, 306], [28, 0, 26], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(tabLocal, [0, 6, 14], [24, 0, 24], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const thumbPressY = tapActiveCalm
    ? interpolate(frame, [278, 290, 306], [14, 0, 14], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(tabLocal, [0, 6, 14], [10, 0, 10], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ backgroundColor: ORIGAMI_PALETTE.obsidianPaper, overflow: "hidden" }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          transform: `translateY(${phoneShiftY}px) scale(${zoomIntoPhone}) rotate(${handSwayDeg.toFixed(2)}deg)`,
          transformOrigin: "49.5% 49.5%",
        }}
      >
        <Img
          src={staticFile("assets/origami/shot-3-phone-pov.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />

        {/* Composite interactive screen locked pixel-accurate inside the paper phone frame */}
        <div
          style={{
            position: "absolute",
            left: "33.5%",
            top: "31.1%",
            width: "33.0%",
            height: "36.8%",
            borderRadius: 10,
            overflow: "hidden",
            backgroundColor: inCalmPhase ? "#141214" : "#FAF3E8",
            boxShadow: "inset 0 0 10px rgba(0,0,0,0.14)",
            display: "flex",
            flexDirection: "column",
            padding: 12,
          }}
        >
          {!inCalmPhase ? (
            /* CHAOTIC 6-TAB BROWSER SWITCHER INSIDE HIS PHONE */
            <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 6 }}>
              {/* Top mini multi-tab strip */}
              <div style={{ display: "flex", gap: 3, overflow: "hidden" }}>
                {chaosTabs.map((t, i) => (
                  <div
                    key={t.name}
                    style={{
                      flex: 1,
                      height: 15,
                      borderRadius: "4px 4px 0 0",
                      backgroundColor: i === activeChaosIndex ? "#FF5A1F" : "#DFD2BE",
                      borderBottom: "1px solid #B5A48B",
                    }}
                  />
                ))}
              </div>

              {/* Sliding frantic webpage / group chat preview */}
              <div
                style={{
                  flex: 1,
                  padding: 10,
                  borderRadius: 8,
                  backgroundColor: "#FFFFFF",
                  border: `2px solid ${currentTab.color}`,
                  transform: `translateX(${slideOffset}px)`,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ fontFamily: fontFamilies.label, fontSize: 10, fontWeight: 700, color: "#6B5E53", textTransform: "uppercase" }}>
                    TAB {activeChaosIndex + 1} OF 6 · {currentTab.city}
                  </div>
                  <div style={{ fontFamily: fontFamilies.title, fontSize: 22, color: ORIGAMI_PALETTE.inkDark, lineHeight: 1.02, marginTop: 2 }}>
                    {currentTab.name}
                  </div>
                </div>

                {/* Fake seat / chat clutter rows */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
                  {Array.from({ length: 8 }).map((_, sIdx) => (
                    <div
                      key={sIdx}
                      style={{
                        height: 16,
                        borderRadius: 3,
                        backgroundColor: sIdx % 3 === 0 ? "#FCA5A5" : "#E5E7EB",
                        border: "1px solid #D1D5DB",
                      }}
                    />
                  ))}
                </div>

                <div
                  style={{
                    padding: "7px 8px",
                    borderRadius: 6,
                    backgroundColor: currentTab.color,
                    color: "#FFFFFF",
                    fontFamily: fontFamilies.body,
                    fontSize: 12,
                    fontWeight: 700,
                    textAlign: "center",
                  }}
                >
                  {currentTab.status}
                </div>

                <div style={{ fontFamily: fontFamilies.body, fontSize: 10, color: "#6B5E53", textAlign: "center" }}>
                  {currentTab.msg}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: fontFamilies.label, fontSize: 10, fontWeight: 700, color: currentTab.color }}>
                  <span>{currentTab.badge}</span>
                  <span>NEXT TAB →</span>
                </div>
              </div>

              <div
                style={{
                  padding: "4px 6px",
                  borderRadius: 5,
                  backgroundColor: "#FEE2E2",
                  color: "#B91C1C",
                  fontFamily: fontFamilies.label,
                  fontSize: 10,
                  fontWeight: 700,
                  textAlign: "center",
                }}
              >
                SEATS DISAPPEARING WHILE ARGUING
              </div>
            </div>
          ) : (
            /* CALM ONE-SCREEN MUVI-DB SHOWTIMES AT 5:32 PM */
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                height: "100%",
                gap: 7,
                opacity: calmReveal,
                transform: `translateY(${interpolate(calmReveal, [0, 1], [18, 0])}px)`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.12)", paddingBottom: 5 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <div style={{ width: 15, height: 15, borderRadius: 4, backgroundColor: ORIGAMI_PALETTE.terracotta, fontFamily: fontFamilies.title, fontSize: 11, color: "#FFF", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    M
                  </div>
                  <span style={{ fontFamily: fontFamilies.title, fontSize: 15, color: "#FFF", letterSpacing: 0.8 }}>
                    MUVI<span style={{ color: ORIGAMI_PALETTE.terracotta }}>DB</span>
                  </span>
                </div>
                <span style={{ padding: "2px 6px", borderRadius: 4, backgroundColor: "#10B981", fontFamily: fontFamilies.label, fontSize: 10, fontWeight: 700, color: "#FFF" }}>
                  5:32 PM ✓
                </span>
              </div>

              <div style={{ fontFamily: fontFamilies.title, fontSize: 19, color: ORIGAMI_PALETTE.creamPaper, lineHeight: 1.0 }}>
                TONIGHT NEAR YOU
              </div>

              <div style={{ display: "flex", gap: 4 }}>
                {["Lekki", "Surulere", "Abuja", "IMAX"].map((c, idx) => (
                  <span
                    key={c}
                    style={{
                      padding: "2px 6px",
                      borderRadius: 4,
                      backgroundColor: idx === 0 ? ORIGAMI_PALETTE.terracotta : "rgba(255,255,255,0.08)",
                      fontFamily: fontFamilies.label,
                      fontSize: 9,
                      fontWeight: 700,
                      color: "#FFF",
                    }}
                  >
                    {c}
                  </span>
                ))}
              </div>

              <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 4 }}>
                {[
                  { chain: "Filmhouse Lekki", time: "7:15 IMAX" },
                  { chain: "Silverbird Abuja", time: "7:30 VIP" },
                  { chain: "Genesis Cinemas", time: "8:00 2D" },
                  { chain: "EbonyLife VI", time: "8:30 VIP" },
                  { chain: "Viva Cinemas", time: "8:45 2D" },
                ].map((row) => (
                  <div
                    key={row.chain}
                    style={{
                      padding: "5px 7px",
                      borderRadius: 5,
                      backgroundColor: "rgba(255,255,255,0.07)",
                      border: "1px solid rgba(255,90,31,0.35)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span style={{ fontFamily: fontFamilies.body, fontSize: 11, fontWeight: 700, color: "#FFF" }}>
                      {row.chain}
                    </span>
                    <span style={{ fontFamily: fontFamilies.label, fontSize: 10, fontWeight: 700, color: ORIGAMI_PALETTE.terracotta }}>
                      {row.time}
                    </span>
                  </div>
                ))}
              </div>

              <div style={{ padding: "5px 7px", borderRadius: 5, backgroundColor: ORIGAMI_PALETTE.terracotta, fontFamily: fontFamilies.label, fontSize: 10, fontWeight: 700, color: "#FFF", textAlign: "center" }}>
                EVERY CINEMA · ONE SCREEN
              </div>
            </div>
          )}
        </div>

        {/* Real Nano Banana origami thumb overlay tapping cleanly ON TOP of the interactive UI screen */}
        {showThumbTap ? (
          <Img
            src={staticFile("assets/origami/thumb-overlay.png")}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `translate(${thumbPressX}px, ${thumbPressY}px)`,
              pointerEvents: "none",
            }}
          />
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/**
 * SHOT 5 (27.80s - 35.80s): Grand origami cinema auditorium + glowing screen + Box Office.
 */
const CinemaHallScreenScene: React.FC<{ readonly layout: OrigamiLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const bars = [
    { film: "House of Ga’a", gross: "₦218M", pct: 95 },
    { film: "Seven Doors", gross: "₦164M", pct: 74 },
  ];

  return (
    <AbsoluteFill>
      <PaperDioramaStage src="assets/origami/diorama-cinema-hall.jpg" dim={0.32} />
      <AbsoluteFill
        style={{
          justifyContent: "space-between",
          alignItems: "center",
          padding: layout === "vertical" ? "170px 58px 285px" : "80px 90px 100px",
        }}
      >
        <PaperFoldCard variant="cream" delayFrames={8} style={{ width: "100%", maxWidth: 900, padding: "18px 24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontFamily: fontFamilies.label, fontSize: 19, fontWeight: 700, color: ORIGAMI_PALETTE.terracotta }}>
                EXACT SCREENING TIMES · IMAX &amp; VIP
              </div>
              <div style={{ fontFamily: fontFamilies.title, fontSize: 44, color: ORIGAMI_PALETTE.inkDark, lineHeight: 1 }}>
                7:15 PM IMAX · 8:00 PM VIP LOUNGE
              </div>
            </div>
          </div>
        </PaperFoldCard>

        <PaperFoldCard variant="charcoal" delayFrames={55} style={{ width: "100%", maxWidth: 900, padding: "18px 24px" }}>
          <div style={{ fontFamily: fontFamilies.label, fontSize: 18, fontWeight: 700, color: ORIGAMI_PALETTE.terracotta }}>
            WEEKEND CROWD RADAR · NIGERIAN BOX OFFICE
          </div>
          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
            {bars.map((b, i) => {
              const p = spring({
                frame: Math.max(0, frame - (65 + i * 16)),
                fps,
                config: { damping: 18, stiffness: 120 },
              });
              return (
                <div key={b.film}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontFamily: fontFamilies.body, fontSize: 21, fontWeight: 700, color: ORIGAMI_PALETTE.creamPaper }}>
                    <span>{b.film}</span>
                    <span style={{ color: ORIGAMI_PALETTE.goldTicket }}>{b.gross}</span>
                  </div>
                  <div style={{ marginTop: 5, height: 11, borderRadius: 99, backgroundColor: "rgba(250,241,226,0.14)", overflow: "hidden" }}>
                    <div style={{ width: `${(b.pct * p).toFixed(1)}%`, height: "100%", backgroundColor: ORIGAMI_PALETTE.terracotta }} />
                  </div>
                </div>
              );
            })}
          </div>
        </PaperFoldCard>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * SHOT 6 (35.80s - 44.50s): Live theatre diorama (Terra Kulture / MUSON Centre)
 * keeping the origami performers & masks front-and-center.
 */
const TheatreStageScene: React.FC = () => (
  <AbsoluteFill>
    <PaperDioramaStage src="assets/origami/diorama-theatre-stage.jpg" dim={0.28} />
    <div
      style={{
        position: "absolute",
        top: 165,
        left: 58,
        right: 58,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <PaperFoldCard variant="cream" delayFrames={10} style={{ width: "100%", maxWidth: 920, padding: "18px 24px" }}>
        <div style={{ fontFamily: fontFamilies.label, fontSize: 19, fontWeight: 700, color: ORIGAMI_PALETTE.terracotta }}>
          LIVE STAGE THEATRE · SETTLED BEFORE TRAFFIC CLEARS
        </div>
        <div style={{ marginTop: 4, fontFamily: fontFamilies.title, fontSize: 44, color: ORIGAMI_PALETTE.inkDark, lineHeight: 1 }}>
          TERRA KULTURE · MUSON CENTRE
        </div>
      </PaperFoldCard>
    </div>
  </AbsoluteFill>
);

/**
 * SHOT 7 (44.50s - 60.0s): Same origami hero smiling in his suit inside the burnt-orange
 * recliner with fresh popcorn, transitioning cleanly to the gold ticket & MUVIDB.COM stamp.
 */
const HeroSeatedFinaleScene: React.FC = () => {
  const frame = useCurrentFrame(); // 0..465f
  const { fps } = useVideoConfig();
  const showTicketOutro = frame >= 220;

  const outroFade = spring({
    frame: Math.max(0, frame - 220),
    fps,
    config: { damping: 16, stiffness: 120 },
  });

  const stampPop = spring({
    frame: Math.max(0, frame - 245),
    fps,
    config: { damping: 14, mass: 0.75, stiffness: 155 },
  });

  const zoom = interpolate(frame, [0, 220], [1.0, 1.09], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const projectorFlicker = 0.08 + Math.sin(frame * 0.31) * 0.04 + Math.cos(frame * 0.19) * 0.03;

  return (
    <AbsoluteFill style={{ backgroundColor: ORIGAMI_PALETTE.obsidianPaper, overflow: "hidden" }}>
      <Img
        src={staticFile("assets/origami/shot-6-hero-seated.jpg")}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          scale: zoom,
        }}
      />
      {/* Subtle cinema projector light breathing warmly across his origami face */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(65% 45% at 50% 25%, rgba(255, 198, 122, ${projectorFlicker.toFixed(3)}) 0%, transparent 72%)`,
          pointerEvents: "none",
        }}
      />

      {showTicketOutro ? (
        <AbsoluteFill style={{ opacity: outroFade }}>
          <PaperDioramaStage src="assets/origami/diorama-popcorn-seat.jpg" dim={0.36} />
          <AbsoluteFill
            style={{
              justifyContent: "flex-start",
              alignItems: "center",
              padding: "175px 58px 0",
            }}
          >
            <PaperFoldCard variant="cream" delayFrames={230} style={{ width: "100%", maxWidth: 920, padding: "24px 30px", textAlign: "center" }}>
              <div style={{ fontFamily: fontFamilies.label, fontSize: 20, fontWeight: 700, letterSpacing: 2, color: ORIGAMI_PALETTE.terracotta }}>
                NO GUESSING · NO MISSED TRAILERS
              </div>
              <div style={{ marginTop: 6, fontFamily: fontFamilies.title, fontSize: 78, color: ORIGAMI_PALETTE.inkDark, lineHeight: 0.94 }}>
                PULL UP TO YOUR <span style={{ color: ORIGAMI_PALETTE.terracotta }}>SEAT.</span>
              </div>
            </PaperFoldCard>

            <div
              style={{
                marginTop: 20,
                padding: "18px 42px",
                borderRadius: 14,
                backgroundColor: ORIGAMI_PALETTE.terracotta,
                border: `2px solid ${ORIGAMI_PALETTE.creamPaper}`,
                boxShadow: "0 18px 40px rgba(0,0,0,0.58)",
                opacity: stampPop,
                scale: interpolate(stampPop, [0, 1], [0.88, 1]),
              }}
            >
              <Img
                src={staticFile("brand/wordmark-light.svg")}
                style={{ width: 280, height: "auto", objectFit: "contain" }}
              />
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

export const OrigamiFridayReel: React.FC<OrigamiFridayProps> = ({
  layout = "vertical",
  captions = true,
  muted = false,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: ORIGAMI_PALETTE.obsidianPaper }}>
      {!muted ? (
        <Sequence from={84}>
          <Audio src={staticFile("assets/origami/friday-david-vo.mp3")} />
        </Sequence>
      ) : null}

      {/* Shot 1 (0.0s - 6.2s): Desk Friday calendar flip + 5:30 PM clock */}
      <Sequence durationInFrames={186}>
        <DeskClockCalendarScene />
      </Sequence>

      {/* Shot 2 (6.2s - 11.77s): Origami character in suit leaving the office */}
      <Sequence from={186} durationInFrames={167}>
        <SuitExitOfficeScene />
      </Sequence>

      {/* Shots 3 & 4 (11.77s - 27.80s): Zoom right into held paper phone switching 6 tabs -> 1 screen */}
      <Sequence from={353} durationInFrames={481}>
        <PhoneHandsZoomScene />
      </Sequence>

      {/* Shot 5 (27.80s - 35.80s): Cinema hall origami diorama + IMAX/VIP & Box Office */}
      <Sequence from={834} durationInFrames={240}>
        <CinemaHallScreenScene layout={layout} />
      </Sequence>

      {/* Shot 6 (35.80s - 44.50s): Nigerian stage theatre origami shadow-box */}
      <Sequence from={1074} durationInFrames={261}>
        <TheatreStageScene />
      </Sequence>

      {/* Shot 7 (44.50s - 60.0s): Hero relaxed in origami recliner w/ popcorn -> MUVIDB.COM */}
      <Sequence from={1335} durationInFrames={465}>
        <HeroSeatedFinaleScene />
      </Sequence>

      <PaperTopBar tag="Origami Story · Friday 5:30 PM" />
      {captions ? <OrigamiCaptions cues={CUES} /> : null}
    </AbsoluteFill>
  );
};
