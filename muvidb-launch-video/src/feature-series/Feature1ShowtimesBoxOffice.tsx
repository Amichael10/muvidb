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

const CUES = audioTimings.feature1.cues as readonly CaptionCue[];

const HookScene: React.FC<{
  readonly eyebrow: string;
  readonly hookHeadline: string;
  readonly hookSub: string;
  readonly layout: FeatureLayout;
}> = ({ eyebrow, hookHeadline, hookSub, layout }) => (
  <AbsoluteFill
    style={{
      justifyContent: "center",
      alignItems: "center",
      padding: layout === "vertical" ? "160px 68px 280px" : "80px 96px",
    }}
  >
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 28,
        maxWidth: 920,
      }}
    >
      <EyebrowPill text={eyebrow} delayFrames={8} />
      <SceneHeading
        title={hookHeadline}
        subtitle={hookSub}
        size={layout === "square" ? 86 : 104}
        delayFrames={20}
        accentWord="SOLVED."
      />
    </div>
  </AbsoluteFill>
);

const CinemaChainsScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const chains = [
    { name: "Filmhouse", city: "Lagos · Ibadan · Akure · Benin", halls: "11 Locations", active: true },
    { name: "Silverbird", city: "Abuja · Ikeja · Kaduna", halls: "4 Locations", active: true },
    { name: "Viva Cinemas", city: "Ikeja · Ibadan · Enugu · Ota", halls: "5 Locations", active: true },
    { name: "Genesis Cinemas", city: "PH · Lekki · Benin · Warri", halls: "9 Locations", active: false },
    { name: "EbonyLife Cinema", city: "Victoria Island, Lagos", halls: "Luxury Screens", active: true },
    { name: "Ozone & Nile", city: "Yaba · Maitama · Gwarinpa", halls: "Live Feeds", active: false },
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
          flexDirection: isWide ? "row" : "column",
          alignItems: "center",
          gap: isWide ? 60 : 34,
          width: "100%",
          maxWidth: isWide ? 1680 : 940,
        }}
      >
        <div style={{ flex: isWide ? 0.95 : undefined, width: "100%" }}>
          <SceneHeading
            title="EVERY CINEMA CHAIN IN ONE PLACE"
            subtitle="Filter live Nigerian cinema schedules by city, chain, format, or movie."
            size={layout === "square" ? 68 : 78}
            align={isWide ? "left" : "center"}
            accentWord="ONE PLACE"
          />
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: isWide ? "flex-start" : "center",
              gap: 10,
              marginTop: 24,
            }}
          >
            {["Lagos", "Abuja", "Ibadan", "Port Harcourt", "Enugu"].map((city, i) => (
              <GlassCard
                key={city}
                delayFrames={24 + i * 7}
                highlight={i === 0}
                style={{ padding: "10px 20px", borderRadius: 999 }}
              >
                <span
                  style={{
                    fontFamily: fontFamilies.body,
                    fontSize: 23,
                    fontWeight: 600,
                    color: i === 0 ? brand.orange : brand.white,
                  }}
                >
                  {city}
                </span>
              </GlassCard>
            ))}
          </div>
        </div>

        <div
          style={{
            flex: isWide ? 1.15 : undefined,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 16,
            width: "100%",
            position: "relative",
          }}
        >
          {chains.map((c, idx) => (
            <GlassCard
              key={c.name}
              delayFrames={36 + idx * 10}
              highlight={idx === 0}
              style={{ padding: layout === "square" ? "18px 20px" : "22px 24px" }}
            >
              <div
                style={{
                  fontFamily: fontFamilies.label,
                  fontSize: 30,
                  fontWeight: 700,
                  color: brand.white,
                  letterSpacing: 0.5,
                }}
              >
                {c.name}
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontFamily: fontFamilies.body,
                  fontSize: 20,
                  color: brand.textMuted,
                }}
              >
                {c.city}
              </div>
              <div
                style={{
                  marginTop: 10,
                  display: "inline-block",
                  padding: "4px 12px",
                  borderRadius: 999,
                  backgroundColor: "rgba(255, 90, 31, 0.16)",
                  color: brand.orange,
                  fontFamily: fontFamilies.label,
                  fontSize: 19,
                  fontWeight: 700,
                  letterSpacing: 0.8,
                }}
              >
                {c.halls}
              </div>
            </GlassCard>
          ))}
          <TapPulse atFrame={145} x="25%" y="18%" />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const ShowtimeBookingScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isWide = layout === "landscape";

  const selectedPulse = spring({
    frame: Math.max(0, frame - 140),
    fps,
    config: { damping: 14, mass: 0.6, stiffness: 180 },
  });

  const slots = [
    { time: "1:30 PM", fmt: "Standard" },
    { time: "4:15 PM", fmt: "VIP" },
    { time: "6:45 PM", fmt: "IMAX" },
    { time: "9:20 PM", fmt: "VIP" },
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
          gap: isWide ? 64 : 34,
          width: "100%",
          maxWidth: isWide ? 1640 : 900,
        }}
      >
        <div style={{ flex: isWide ? 0.9 : undefined, width: "100%" }}>
          <SceneHeading
            title="SPOT VIP & IMAX TIMES INSTANTLY"
            subtitle="Real-time screening times with direct ticket links — before seats fill up."
            size={layout === "square" ? 66 : 76}
            align={isWide ? "left" : "center"}
            accentWord="INSTANTLY"
          />
        </div>

        <GlassCard
          delayFrames={12}
          style={{
            flex: isWide ? 1.1 : undefined,
            width: "100%",
            padding: layout === "square" ? 24 : 30,
            position: "relative",
          }}
        >
          <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
            <Img
              src={staticFile("assets/wrap-2026/posters/poster_02.jpg")}
              style={{
                width: layout === "square" ? 118 : 138,
                height: layout === "square" ? 166 : 196,
                borderRadius: 14,
                objectFit: "cover",
                border: "1px solid rgba(255,255,255,0.16)",
              }}
            />
            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontFamily: fontFamilies.label,
                  fontSize: 20,
                  color: brand.orange,
                  letterSpacing: 1.8,
                  textTransform: "uppercase",
                }}
              >
                Now Playing Today · Lagos
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontFamily: fontFamilies.title,
                  fontSize: 46,
                  color: brand.white,
                  lineHeight: 1.0,
                }}
              >
                BEYOND BLOOD
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontFamily: fontFamilies.body,
                  fontSize: 21,
                  color: brand.textMuted,
                }}
              >
                Filmhouse IMAX Lekki · EbonyLife VI
              </div>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 14,
              marginTop: 24,
            }}
          >
            {slots.map((s, i) => {
              const isSelected = i === 2;
              return (
                <div
                  key={s.time}
                  style={{
                    padding: "16px 18px",
                    borderRadius: 16,
                    backgroundColor:
                      isSelected && selectedPulse > 0.3
                        ? "rgba(255, 90, 31, 0.22)"
                        : "rgba(255, 255, 255, 0.05)",
                    border: `1.5px solid ${
                      isSelected && selectedPulse > 0.3
                        ? brand.orange
                        : "rgba(255, 255, 255, 0.1)"
                    }`,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    scale:
                      isSelected && selectedPulse > 0.3
                        ? interpolate(selectedPulse, [0, 1], [1, 1.03])
                        : 1,
                  }}
                >
                  <span
                    style={{
                      fontFamily: fontFamilies.body,
                      fontSize: 26,
                      fontWeight: 700,
                      color: brand.white,
                    }}
                  >
                    {s.time}
                  </span>
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: 8,
                      backgroundColor: isSelected ? brand.orange : "rgba(255,255,255,0.1)",
                      fontFamily: fontFamilies.label,
                      fontSize: 19,
                      fontWeight: 700,
                      color: brand.white,
                    }}
                  >
                    {s.fmt}
                  </span>
                </div>
              );
            })}
          </div>

          <div
            style={{
              marginTop: 22,
              padding: "16px 24px",
              borderRadius: 14,
              background: `linear-gradient(135deg, ${brand.orange}, ${brand.orangeDeep})`,
              textAlign: "center",
              fontFamily: fontFamilies.label,
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: 1.4,
              color: brand.white,
              opacity: interpolate(selectedPulse, [0, 1], [0.7, 1]),
            }}
          >
            BOOK TICKETS AT CINEMA →
          </div>

          <TapPulse atFrame={136} x="30%" y="67%" />
        </GlassCard>
      </div>
    </AbsoluteFill>
  );
};

const BoxOfficeAndPlaysScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isWide = layout === "landscape";

  const bars = [
    { title: "Agbara Nla: The Return", gross: "₦543.6M", pct: 0.96, weeks: "13 wks" },
    { title: "Baba Segi's Wives", gross: "₦413.1M", pct: 0.76, weeks: "3 wks · 53% occ" },
    { title: "Five Figurines", gross: "₦361.1M", pct: 0.66, weeks: "8 wks" },
  ];

  const plays = [
    { name: "Terra Kulture Arena", tag: "Live Lagos Stage Plays" },
    { name: "MUSON Centre & BAP", tag: "Dates, Venues & Box Office" },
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
          gap: layout === "square" ? 22 : 30,
          width: "100%",
          maxWidth: isWide ? 1400 : 920,
        }}
      >
        <SceneHeading
          title="LIVE BOX OFFICE & STAGE THEATRE"
          subtitle="Weekly Naira rankings, daily cinema ticket admissions, and live stage plays."
          size={layout === "square" ? 64 : 76}
          accentWord="BOX OFFICE"
        />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isWide ? "1.35fr 0.95fr" : "1fr",
            gap: 20,
          }}
        >
          <GlassCard delayFrames={16} highlight style={{ padding: "24px 26px" }}>
            <div
              style={{
                fontFamily: fontFamilies.label,
                fontSize: 22,
                letterSpacing: 1.8,
                color: brand.orange,
                textTransform: "uppercase",
                marginBottom: 16,
              }}
            >
              Nigerian Box Office Tracker · muvidb.com/box-office
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {bars.map((b, i) => {
                const fill = spring({
                  frame: Math.max(0, frame - (32 + i * 14)),
                  fps,
                  config: { damping: 20, mass: 0.8, stiffness: 130 },
                });
                return (
                  <div key={b.title}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontFamily: fontFamilies.body,
                        fontSize: 22,
                        fontWeight: 600,
                        color: brand.white,
                        marginBottom: 6,
                      }}
                    >
                      <span>
                        #{i + 1} {b.title}
                      </span>
                      <span style={{ color: brand.orange }}>{b.gross}</span>
                    </div>
                    <div
                      style={{
                        height: 16,
                        borderRadius: 99,
                        backgroundColor: "rgba(255,255,255,0.08)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${(b.pct * fill * 100).toFixed(1)}%`,
                          height: "100%",
                          borderRadius: 99,
                          background: `linear-gradient(90deg, ${brand.orange}, #FFB020)`,
                        }}
                      />
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        fontFamily: fontFamilies.body,
                        fontSize: 18,
                        color: brand.textMuted,
                      }}
                    >
                      {b.weeks}
                    </div>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          <GlassCard delayFrames={48} style={{ padding: "24px 26px" }}>
            <div
              style={{
                fontFamily: fontFamilies.label,
                fontSize: 22,
                letterSpacing: 1.8,
                color: "#FFB020",
                textTransform: "uppercase",
                marginBottom: 14,
              }}
            >
              Stage & Theatre · /plays
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {plays.map((p) => (
                <div
                  key={p.name}
                  style={{
                    padding: "16px 18px",
                    borderRadius: 16,
                    backgroundColor: "rgba(255,255,255,0.05)",
                    border: "1px solid rgba(255,255,255,0.08)",
                  }}
                >
                  <div
                    style={{
                      fontFamily: fontFamilies.body,
                      fontSize: 24,
                      fontWeight: 700,
                      color: brand.white,
                    }}
                  >
                    {p.name}
                  </div>
                  <div
                    style={{
                      marginTop: 4,
                      fontFamily: fontFamilies.body,
                      fontSize: 19,
                      color: brand.textMuted,
                    }}
                  >
                    {p.tag}
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Feature1ShowtimesBoxOffice: React.FC<FeatureVideoProps> = ({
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
        <Audio src={staticFile("assets/features/audio/feature1-mix.wav")} />
      ) : null}

      <EditorialBackdrop src="assets/features/illus-cinema-boxoffice.jpg" />

      <Sequence durationInFrames={8.5 * fps}>
        <HookScene
          eyebrow={eyebrow}
          hookHeadline={hookHeadline}
          hookSub={hookSub}
          layout={layout}
        />
      </Sequence>

      <Sequence from={8.5 * fps} durationInFrames={11.5 * fps}>
        <CinemaChainsScene layout={layout} />
      </Sequence>

      <Sequence from={20 * fps} durationInFrames={13.8 * fps}>
        <ShowtimeBookingScene layout={layout} />
      </Sequence>

      <Sequence from={33.8 * fps} durationInFrames={20.4 * fps}>
        <BoxOfficeAndPlaysScene layout={layout} />
      </Sequence>

      <Sequence from={54.2 * fps} durationInFrames={11.8 * fps}>
        <ClosingBrandScene
          pills={[pill1, pill2, pill3]}
          tagline={ctaTagline}
          ctaUrl={ctaUrl}
          layout={layout}
        />
      </Sequence>

      <TopBrandBar sectionTag="Showtimes · Box Office · Plays" layout={layout} />
      {captions ? <SyncedCaptions cues={CUES} layout={layout} /> : null}
    </AbsoluteFill>
  );
};
