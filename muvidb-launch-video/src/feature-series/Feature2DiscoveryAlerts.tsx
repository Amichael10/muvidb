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

const CUES = audioTimings.feature2.cues as readonly CaptionCue[];

const PlatformsScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const platforms = [
    "Netflix",
    "Prime Video",
    "YouTube",
    "Kava",
    "Circuits.tv",
    "EbonyLife ON+",
    "NolliStream",
    "HomiTV",
    "Docuth",
    "Filmporte",
    "In Cinemas",
  ];
  const isWide = layout === "landscape";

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
          gap: layout === "square" ? 24 : 32,
          width: "100%",
          maxWidth: isWide ? 1400 : 920,
        }}
      >
        <SceneHeading
          title="10+ PLATFORMS. ONE SEARCH."
          subtitle="Find exactly where any Nollywood or African title is streaming right now."
          size={layout === "square" ? 68 : 78}
          accentWord="ONE SEARCH."
        />

        <GlassCard delayFrames={14} style={{ width: "100%", padding: "20px 26px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span style={{ fontSize: 28, color: brand.orange }}>⌕</span>
            <span
              style={{
                fontFamily: fontFamilies.body,
                fontSize: 28,
                fontWeight: 600,
                color: brand.white,
              }}
            >
              Where to watch Nollywood films tonight...
            </span>
          </div>
        </GlassCard>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 14,
            width: "100%",
          }}
        >
          {platforms.map((name, idx) => (
            <GlassCard
              key={name}
              delayFrames={24 + idx * 6}
              highlight={idx < 3}
              style={{ padding: "14px 22px", borderRadius: 16 }}
            >
              <span
                style={{
                  fontFamily: fontFamilies.body,
                  fontSize: 24,
                  fontWeight: 700,
                  color: idx < 3 ? brand.orange : brand.white,
                }}
              >
                {name}
              </span>
            </GlassCard>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const WhatsAppAlertScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isWide = layout === "landscape";

  const followed = frame >= 150;
  const bubbleIn = spring({
    frame: Math.max(0, frame - 295),
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 160 },
  });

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
          maxWidth: isWide ? 1640 : 900,
        }}
      >
        <div style={{ flex: isWide ? 0.95 : undefined, width: "100%" }}>
          <SceneHeading
            title="FOLLOW STARS. GET WHATSAPP ALERTS."
            subtitle="Follow an actor once. Get notified on WhatsApp the moment their new movie drops."
            size={layout === "square" ? 64 : 74}
            align={isWide ? "left" : "center"}
            accentWord="WHATSAPP ALERTS."
          />

          <GlassCard delayFrames={16} style={{ marginTop: 22, padding: 20, position: "relative" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <Img
                src={staticFile("assets/wrap-2026/actors/odunlade-adekola.jpg")}
                style={{
                  width: 82,
                  height: 82,
                  borderRadius: "50%",
                  objectFit: "cover",
                  border: `2px solid ${brand.orange}`,
                }}
              />
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    fontFamily: fontFamilies.body,
                    fontSize: 26,
                    fontWeight: 700,
                    color: brand.white,
                  }}
                >
                  Odunlade Adekola
                </div>
                <div style={{ fontFamily: fontFamilies.body, fontSize: 19, color: brand.textMuted }}>
                  Actor · Director · Producer
                </div>
              </div>
              <div
                style={{
                  padding: "12px 22px",
                  borderRadius: 999,
                  backgroundColor: followed ? brand.whatsapp.green : brand.orange,
                  fontFamily: fontFamilies.label,
                  fontSize: 24,
                  fontWeight: 700,
                  color: brand.white,
                }}
              >
                {followed ? "FOLLOWING ✓" : "+ FOLLOW"}
              </div>
            </div>
            <TapPulse atFrame={146} x="84%" y="50%" color={brand.whatsapp.green} />
          </GlassCard>
        </div>

        <div
          style={{
            flex: isWide ? 1.05 : undefined,
            width: "100%",
            opacity: bubbleIn,
            translate: `0px ${interpolate(bubbleIn, [0, 1], [34, 0])}px`,
            scale: interpolate(bubbleIn, [0, 1], [0.94, 1]),
          }}
        >
          <div
            style={{
              borderRadius: 24,
              backgroundColor: brand.whatsapp.chatBg,
              border: `1.5px solid ${brand.whatsapp.green}66`,
              overflow: "hidden",
              boxShadow: "0 24px 60px rgba(0,0,0,0.65)",
            }}
          >
            <div
              style={{
                padding: "14px 20px",
                backgroundColor: brand.whatsapp.headerDark,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span
                style={{
                  fontFamily: fontFamilies.body,
                  fontSize: 22,
                  fontWeight: 700,
                  color: brand.white,
                }}
              >
                MuviDB Star Alerts
              </span>
              <span
                style={{
                  fontFamily: fontFamilies.label,
                  fontSize: 18,
                  color: brand.whatsapp.green,
                }}
              >
                WHATSAPP OFFICIAL
              </span>
            </div>

            <div style={{ padding: 20 }}>
              <div
                style={{
                  backgroundColor: brand.whatsapp.bubbleIn,
                  borderRadius: 18,
                  padding: 18,
                  display: "flex",
                  gap: 16,
                  alignItems: "center",
                }}
              >
                <Img
                  src={staticFile("assets/wrap-2026/posters/poster_01.jpg")}
                  style={{
                    width: 84,
                    height: 118,
                    borderRadius: 10,
                    objectFit: "cover",
                  }}
                />
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontFamily: fontFamilies.body,
                      fontSize: 22,
                      fontWeight: 700,
                      color: brand.white,
                    }}
                  >
                    New Release Alert 🎬
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      fontFamily: fontFamilies.body,
                      fontSize: 19,
                      color: brand.text,
                      lineHeight: 1.35,
                    }}
                  >
                    Odunlade Adekola stars in a new release now streaming on YouTube & Netflix.
                  </div>
                  <div
                    style={{
                      marginTop: 8,
                      fontFamily: fontFamilies.body,
                      fontSize: 19,
                      fontWeight: 600,
                      color: brand.whatsapp.link,
                    }}
                  >
                    muvidb.com/films/watch-now →
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const PulseAndReviewsScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const gauge = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: { damping: 20, mass: 0.9, stiffness: 120 },
  });
  const pct = Math.round(92 * gauge);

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
          gap: layout === "square" ? 22 : 30,
          width: "100%",
          maxWidth: layout === "landscape" ? 1360 : 900,
        }}
      >
        <SceneHeading
          title="AUDIENCE PULSE & CRITIC REVIEWS"
          subtitle="Real viewer sentiment paired with accredited African film & stage critics."
          size={layout === "square" ? 64 : 74}
          accentWord="AUDIENCE PULSE"
        />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: layout === "landscape" ? "1fr 1fr" : "1fr",
            gap: 20,
          }}
        >
          <GlassCard delayFrames={12} highlight style={{ padding: "26px 28px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div
                  style={{
                    fontFamily: fontFamilies.label,
                    fontSize: 20,
                    color: brand.orange,
                    letterSpacing: 1.6,
                  }}
                >
                  AUDIENCE PULSE
                </div>
                <div
                  style={{
                    fontFamily: fontFamilies.title,
                    fontSize: 78,
                    color: brand.white,
                    lineHeight: 0.95,
                  }}
                >
                  {pct}% LIKED
                </div>
              </div>
              <div
                style={{
                  padding: "10px 18px",
                  borderRadius: 999,
                  backgroundColor: "rgba(37,211,102,0.16)",
                  color: brand.whatsapp.green,
                  fontFamily: fontFamilies.label,
                  fontSize: 22,
                  fontWeight: 700,
                }}
              >
                VERIFIED SENTIMENT
              </div>
            </div>
            <div
              style={{
                marginTop: 14,
                fontFamily: fontFamilies.body,
                fontSize: 21,
                color: brand.textMuted,
              }}
            >
              Mined from authentic viewer reactions with engagement-bait filtered out.
            </div>
          </GlassCard>

          <GlassCard delayFrames={36} style={{ padding: "26px 28px" }}>
            <div
              style={{
                fontFamily: fontFamilies.label,
                fontSize: 20,
                color: "#FFB020",
                letterSpacing: 1.6,
              }}
            >
              WHAT THE CRITICS SAY · muvidb.com/critics
            </div>
            <div
              style={{
                marginTop: 10,
                fontFamily: fontFamilies.body,
                fontSize: 24,
                fontWeight: 600,
                color: brand.white,
                lineHeight: 1.35,
              }}
            >
              “Sharp pacing, standout ensemble chemistry, and rich Lagos atmosphere.”
            </div>
            <div
              style={{
                marginTop: 10,
                fontFamily: fontFamilies.body,
                fontSize: 20,
                color: brand.textMuted,
              }}
            >
              ★★★★★ Accredited Film & Stage Critics Lounge
            </div>
          </GlassCard>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Feature2DiscoveryAlerts: React.FC<FeatureVideoProps> = ({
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
        <Audio src={staticFile("assets/features/audio/feature2-mix.wav")} />
      ) : null}

      <EditorialBackdrop
        src="assets/features/illus-discovery-alerts.jpg"
        accentColor={brand.whatsapp.green}
      />

      <Sequence durationInFrames={8.5 * fps}>
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: layout === "vertical" ? "160px 68px 280px" : "80px 96px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 28, maxWidth: 920 }}>
            <EyebrowPill text={eyebrow} delayFrames={8} accentColor={brand.whatsapp.green} />
            <SceneHeading
              title={hookHeadline}
              subtitle={hookSub}
              size={layout === "square" ? 84 : 102}
              delayFrames={20}
              accentWord="NOLLYWOOD DROP."
            />
          </div>
        </AbsoluteFill>
      </Sequence>

      <Sequence from={8.5 * fps} durationInFrames={13 * fps}>
        <PlatformsScene layout={layout} />
      </Sequence>

      <Sequence from={21.5 * fps} durationInFrames={21.5 * fps}>
        <WhatsAppAlertScene layout={layout} />
      </Sequence>

      <Sequence from={43 * fps} durationInFrames={11.8 * fps}>
        <PulseAndReviewsScene layout={layout} />
      </Sequence>

      <Sequence from={54.8 * fps} durationInFrames={11.2 * fps}>
        <ClosingBrandScene
          pills={[pill1, pill2, pill3]}
          tagline={ctaTagline}
          ctaUrl={ctaUrl}
          layout={layout}
        />
      </Sequence>

      <TopBrandBar sectionTag="Streaming · Alerts · Pulse" layout={layout} />
      {captions ? <SyncedCaptions cues={CUES} layout={layout} /> : null}
    </AbsoluteFill>
  );
};
