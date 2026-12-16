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
import { brand } from "../actor-alert/styles/brand";
import { fontFamilies } from "./lib/fonts";
import audioTimings from "./audioTimings.json";
import type { CaptionCue, FeatureLayout, FeatureVideoProps } from "./types";
import {
  ClosingBrandScene,
  EditorialBackdrop,
  EyebrowPill,
  GlassCard,
  SceneHeading,
  SyncedCaptions,
  TapPulse,
  TopBrandBar,
} from "./components/StagePrimitives";

const CUES = audioTimings.feature3.cues as readonly CaptionCue[];

const ClaimCreditsScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const isWide = layout === "landscape";
  const claimed = frame >= 92;

  const credits = [
    { title: "Seven Doors", role: "Lead Actor · Director", year: "2024", badge: "1 Clean Row" },
    { title: "Jagun Jagun", role: "Executive Producer · Actor", year: "2023", badge: "Character Synced" },
    { title: "King of Thieves", role: "Lead Actor", year: "2022", badge: "Verified Credit" },
  ];

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: layout === "vertical" ? "150px 64px 290px" : "70px 80px 110px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: isWide ? "row" : "column",
          alignItems: "center",
          gap: isWide ? 56 : 28,
          width: "100%",
          maxWidth: isWide ? 1680 : 920,
        }}
      >
        <div style={{ flex: isWide ? 0.9 : undefined, width: "100%" }}>
          <SceneHeading
            title="CLAIM PROFILE. ZERO DUPLICATES."
            subtitle="Take control of your official page on /claim — clean filmography, real characters, zero messy repeats."
            size={layout === "square" ? 66 : 76}
            align={isWide ? "left" : "center"}
            accentWord="ZERO DUPLICATES."
          />
        </div>

        <div style={{ flex: isWide ? 1.15 : undefined, width: "100%", position: "relative" }}>
          <GlassCard delayFrames={10} highlight={claimed} style={{ padding: 28 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                <Img
                  src={staticFile("assets/actors/femi-adebayo.jpg")}
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: 22,
                    objectFit: "cover",
                    border: `2px solid ${claimed ? brand.orange : "rgba(255,255,255,0.2)"}`,
                  }}
                />
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontFamily: fontFamilies.title, fontSize: 40, color: brand.white, letterSpacing: 1 }}>
                      FEMI ADEBAYO
                    </span>
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        backgroundColor: claimed ? "#10B981" : brand.orange,
                        color: brand.white,
                        fontFamily: fontFamilies.label,
                        fontSize: 17,
                        fontWeight: 700,
                      }}
                    >
                      {claimed ? "✓ VERIFIED PRO" : "CLAIMABLE"}
                    </span>
                  </div>
                  <div style={{ fontFamily: fontFamilies.body, fontSize: 22, color: brand.textMuted }}>
                    Actor · Director · Producer · muvidb.com/pro-dashboard
                  </div>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 22, display: "flex", flexDirection: "column", gap: 12 }}>
              {credits.map((c, idx) => (
                <GlassCard
                  key={c.title}
                  delayFrames={24 + idx * 12}
                  style={{
                    padding: "16px 20px",
                    borderRadius: 16,
                    backgroundColor: "rgba(255,255,255,0.04)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontFamily: fontFamilies.body, fontSize: 25, fontWeight: 700, color: brand.white }}>
                      {c.title} <span style={{ color: brand.textMuted, fontWeight: 500 }}>({c.year})</span>
                    </div>
                    <div style={{ fontFamily: fontFamilies.body, fontSize: 20, color: brand.textMuted }}>
                      {c.role}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      backgroundColor: "rgba(16, 185, 129, 0.14)",
                      border: "1px solid rgba(16, 185, 129, 0.45)",
                      color: "#34D399",
                      fontFamily: fontFamilies.label,
                      fontSize: 18,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {c.badge}
                  </span>
                </GlassCard>
              ))}
            </div>

            <div
              style={{
                marginTop: 20,
                padding: "14px 22px",
                borderRadius: 14,
                background: claimed
                  ? "linear-gradient(135deg, #10B981, #059669)"
                  : `linear-gradient(135deg, ${brand.orange}, ${brand.orangeDeep})`,
                textAlign: "center",
                fontFamily: fontFamilies.label,
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: 1.4,
                color: brand.white,
              }}
            >
              {claimed ? "PROFILE CLAIMED · PRO DASHBOARD ACTIVE" : "CLAIM VERIFIED PROFILE →"}
            </div>
          </GlassCard>
          <TapPulse atFrame={88} x="52%" y="91%" />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const TalentsPortfolioScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const isWide = layout === "landscape";
  const talents = [
    { name: "Odunlade Adekola", role: "Actor · Director", img: "assets/wrap-2026/actors/odunlade-adekola.jpg" },
    { name: "Anike Ami", role: "Actress · Producer", img: "assets/wrap-2026/actors/anike-ami.jpg" },
    { name: "Maurice Sam", role: "Lead Actor", img: "assets/wrap-2026/actors/maurice-sam.jpg" },
    { name: "Ayo Olaiya", role: "Actor · Filmmaker", img: "assets/wrap-2026/actors/ayo-olaiya-2.jpg" },
  ];
  const posters = [
    "assets/wrap-2026/posters/poster_01.jpg",
    "assets/wrap-2026/posters/poster_02.jpg",
    "assets/wrap-2026/posters/poster_03.jpg",
    "assets/wrap-2026/posters/poster_04.jpg",
  ];

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: layout === "vertical" ? "150px 64px 290px" : "70px 80px 110px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: layout === "square" ? 22 : 28,
          width: "100%",
          maxWidth: isWide ? 1600 : 940,
        }}
      >
        <SceneHeading
          title="DISCOVERABLE TALENTS. SHAREABLE PORTFOLIOS."
          subtitle="Stand out in /talents and send casting directors one clean link: muvidb.com/portfolio/you."
          size={layout === "square" ? 64 : 74}
          accentWord="PORTFOLIOS."
        />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isWide ? "repeat(4, 1fr)" : "repeat(2, 1fr)",
            gap: 16,
            width: "100%",
          }}
        >
          {talents.map((t, idx) => (
            <GlassCard key={t.name} delayFrames={14 + idx * 10} highlight={idx === 0} style={{ padding: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <Img
                  src={staticFile(t.img)}
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 16,
                    objectFit: "cover",
                  }}
                />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: fontFamilies.body,
                      fontSize: 22,
                      fontWeight: 700,
                      color: brand.white,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {t.name}
                  </div>
                  <div style={{ fontFamily: fontFamilies.body, fontSize: 18, color: brand.orange }}>
                    ✓ Verified · {t.role}
                  </div>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>

        <GlassCard delayFrames={46} style={{ width: "100%", padding: 22 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <span style={{ fontFamily: fontFamilies.label, fontSize: 22, letterSpacing: 1.4, color: brand.orange }}>
              PRESS KIT & FILMOGRAPHY REEL · /PORTFOLIO/:HANDLE
            </span>
            <span style={{ fontFamily: fontFamilies.body, fontSize: 20, color: brand.textMuted }}>
              1-Click Share
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14 }}>
            {posters.map((src) => (
              <Img
                key={src}
                src={staticFile(src)}
                style={{
                  width: "100%",
                  height: layout === "square" ? 150 : 190,
                  borderRadius: 14,
                  objectFit: "cover",
                  border: "1px solid rgba(255,255,255,0.14)",
                }}
              />
            ))}
          </div>
        </GlassCard>
      </div>
    </AbsoluteFill>
  );
};

// Deterministic 9x9 matrix mimicking a clean high-contrast QR Career Passport
const QR_PATTERN = [
  [1, 1, 1, 0, 1, 0, 1, 1, 1],
  [1, 0, 1, 1, 0, 1, 1, 0, 1],
  [1, 1, 1, 0, 1, 0, 1, 1, 1],
  [0, 1, 0, 1, 1, 1, 0, 1, 0],
  [1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 1, 0, 1, 0, 0, 1, 1],
  [1, 1, 1, 0, 1, 1, 1, 0, 1],
  [1, 0, 1, 1, 0, 0, 1, 1, 0],
  [1, 1, 1, 0, 1, 1, 0, 1, 1],
];

const QrPassportAndCompanyScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isWide = layout === "landscape";
  const scanY = interpolate(frame % 75, [0, 74], [8, 172]);
  const companyShift = spring({
    frame: Math.max(0, frame - 290),
    fps,
    config: { damping: 18, mass: 0.8, stiffness: 130 },
  });

  const showCompanySolo = !isWide && frame >= 290;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: layout === "vertical" ? "150px 64px 290px" : "70px 80px 110px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: isWide ? "row" : "column",
          alignItems: "center",
          gap: isWide ? 44 : 28,
          width: "100%",
          maxWidth: isWide ? 1680 : 920,
        }}
      >
        {!showCompanySolo ? (
          <div style={{ flex: 1, width: "100%", display: "flex", flexDirection: "column", gap: 22 }}>
            <SceneHeading
              title="SCANNABLE QR CAREER PASSPORT"
              subtitle="One scan opens your verified MuviDB bio, headshot, and vetted credits on set or at film festivals."
              size={layout === "square" ? 60 : 68}
              align={isWide ? "left" : "center"}
              accentWord="CAREER PASSPORT"
            />

            <GlassCard delayFrames={14} highlight style={{ padding: 28 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: fontFamilies.label, fontSize: 20, letterSpacing: 1.5, color: brand.orange }}>
                    OFFICIAL INDUSTRY PASSPORT
                  </div>
                  <div style={{ fontFamily: fontFamilies.title, fontSize: 44, color: brand.white, marginTop: 4 }}>
                    MUVIDB VERIFIED CREATOR
                  </div>
                  <div style={{ fontFamily: fontFamilies.body, fontSize: 22, color: brand.textMuted, marginTop: 8, lineHeight: 1.35 }}>
                    Verified Headshot · Clean Credits · Direct Producer Contact
                  </div>
                  <div
                    style={{
                      marginTop: 14,
                      display: "inline-block",
                      padding: "8px 14px",
                      borderRadius: 10,
                      backgroundColor: "rgba(255,255,255,0.08)",
                      fontFamily: fontFamilies.label,
                      fontSize: 20,
                      color: brand.white,
                    }}
                  >
                    SCAN TO VERIFY IN PERSON
                  </div>
                </div>

                <div
                  style={{
                    position: "relative",
                    width: 184,
                    height: 184,
                    padding: 14,
                    borderRadius: 20,
                    backgroundColor: brand.white,
                    flexShrink: 0,
                    overflow: "hidden",
                    boxShadow: `0 12px 32px ${brand.orange}33`,
                  }}
                >
                  <svg viewBox="0 0 9 9" width="100%" height="100%" shapeRendering="crispEdges">
                    {QR_PATTERN.map((row, r) =>
                      row.map((cell, c) =>
                        cell ? (
                          <rect key={`${r}-${c}`} x={c} y={r} width={0.94} height={0.94} fill={brand.black} rx={0.12} />
                        ) : null,
                      ),
                    )}
                  </svg>
                  <div
                    style={{
                      position: "absolute",
                      left: 6,
                      right: 6,
                      top: scanY,
                      height: 4,
                      borderRadius: 99,
                      background: brand.orange,
                      boxShadow: `0 0 18px 4px ${brand.orange}`,
                    }}
                  />
                </div>
              </div>
            </GlassCard>
          </div>
        ) : null}

        {isWide || showCompanySolo ? (
          <div
            style={{
              flex: 1,
              width: "100%",
              display: "flex",
              flexDirection: "column",
              gap: 22,
              opacity: isWide ? 1 : companyShift,
            }}
          >
            <SceneHeading
              title="STUDIO & COMPANY DASHBOARD"
              subtitle="Production houses & labels claim /company/dashboard to manage their official slate, crew credits, and metrics."
              size={layout === "square" ? 60 : 68}
              align={isWide ? "left" : "center"}
              accentWord="DASHBOARD"
            />

            <GlassCard delayFrames={isWide ? 36 : 8} style={{ padding: 26 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <span style={{ fontFamily: fontFamilies.title, fontSize: 34, color: brand.white }}>
                  STUDIO SLATE CONSOLE
                </span>
                <span style={{ fontFamily: fontFamilies.label, fontSize: 19, color: "#34D399" }}>
                  ● VERIFIED PRODUCTION HOUSE
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                {[
                  { label: "Verified Titles", value: "28 Films", sub: "Cinema + Streaming" },
                  { label: "Crew Roster", value: "142 Credits", sub: "0 Duplicate Rows" },
                  { label: "Audience Reach", value: "1.4M Views", sub: "Trailer & Showtimes" },
                  { label: "Active Casting", value: "3 Open Roles", sub: "Verified Applicants" },
                ].map((m) => (
                  <div
                    key={m.label}
                    style={{
                      padding: 16,
                      borderRadius: 16,
                      backgroundColor: "rgba(255,255,255,0.05)",
                      border: "1px solid rgba(255,255,255,0.08)",
                    }}
                  >
                    <div style={{ fontFamily: fontFamilies.label, fontSize: 18, color: brand.textMuted, textTransform: "uppercase" }}>
                      {m.label}
                    </div>
                    <div style={{ fontFamily: fontFamilies.title, fontSize: 38, color: brand.white, marginTop: 2 }}>
                      {m.value}
                    </div>
                    <div style={{ fontFamily: fontFamilies.body, fontSize: 17, color: brand.orange }}>
                      {m.sub}
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export const Feature3ProPassport: React.FC<FeatureVideoProps> = ({
  layout = "vertical",
  muted = false,
  captions = true,
  eyebrow,
  hookHeadline,
  hookSub,
  ctaUrl,
  ctaTagline,
  pill1,
  pill2,
  pill3,
}) => {
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill style={{ backgroundColor: brand.black }}>
      {!muted ? (
        <Audio src={staticFile("assets/features/audio/feature3-mix.wav")} />
      ) : null}

      <EditorialBackdrop src="assets/features/illus-pro-passport.jpg" accentColor="#FFB020" />

      <Sequence durationInFrames={9 * fps}>
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: layout === "vertical" ? "160px 68px 280px" : "80px 96px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 28, maxWidth: 920 }}>
            <EyebrowPill text={eyebrow} delayFrames={8} accentColor="#FFB020" />
            <SceneHeading
              title={hookHeadline}
              subtitle={hookSub}
              size={layout === "square" ? 84 : 102}
              delayFrames={20}
              accentWord="BUILD YOUR LEGACY."
            />
          </div>
        </AbsoluteFill>
      </Sequence>

      <Sequence from={9 * fps} durationInFrames={13 * fps}>
        <ClaimCreditsScene layout={layout} />
      </Sequence>

      <Sequence from={22 * fps} durationInFrames={13 * fps}>
        <TalentsPortfolioScene layout={layout} />
      </Sequence>

      <Sequence from={35 * fps} durationInFrames={20.5 * fps}>
        <QrPassportAndCompanyScene layout={layout} />
      </Sequence>

      <Sequence from={55.5 * fps} durationInFrames={10.5 * fps}>
        <ClosingBrandScene
          pills={[pill1, pill2, pill3]}
          tagline={ctaTagline}
          ctaUrl={ctaUrl}
          layout={layout}
        />
      </Sequence>

      <TopBrandBar sectionTag="Pro Passport · Portfolios · Studio" layout={layout} />
      {captions ? <SyncedCaptions cues={CUES} layout={layout} /> : null}
    </AbsoluteFill>
  );
};
