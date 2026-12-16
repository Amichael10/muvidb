import React from "react";
import {
  AbsoluteFill,
  Audio,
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

const CUES = audioTimings.feature4.cues as readonly CaptionCue[];

const CastingAndGearScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const isWide = layout === "landscape";
  const showGear = !isWide && frame >= 330;

  const castingCalls = [
    { title: "Lead Actress (Ages 24–32)", project: "Eko Heritage Drama · Lagos", tag: "Paid · Verified" },
    { title: "Director of Photography (DP)", project: "18-Day Feature Shoot · Abuja", tag: "Crew Gig" },
    { title: "Production Sound Mixer", project: "Studio Series · Surulere", tag: "Apply Now" },
  ];

  const equipment = [
    { item: "ARRI Alexa Mini LF Cinema Kit", rate: "₦380,000 / day", hub: "Lekki Phase 1 · Insured" },
    { item: "Cooke Anamorphic Prime Lens Set", rate: "₦240,000 / day", hub: "Ikeja · Verified Vendor" },
    { item: "Aputure 1200D + SkyPanel Lighting", rate: "₦95,000 / day", hub: "Victoria Island" },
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
          gap: isWide ? 44 : 28,
          width: "100%",
          maxWidth: isWide ? 1680 : 920,
        }}
      >
        {!showGear ? (
          <div style={{ flex: 1, width: "100%", display: "flex", flexDirection: "column", gap: 22, position: "relative" }}>
            <SceneHeading
              title="CASTING CALLS & CREW GIGS"
              subtitle="Apply directly on /casting-calls and /marketplace/opportunities using your verified MuviDB credits."
              size={layout === "square" ? 64 : 74}
              align={isWide ? "left" : "center"}
              accentWord="CREW GIGS"
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {castingCalls.map((c, idx) => (
                <GlassCard key={c.title} delayFrames={14 + idx * 12} highlight={idx === 0} style={{ padding: 22 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                    <div>
                      <div style={{ fontFamily: fontFamilies.body, fontSize: 27, fontWeight: 700, color: brand.white }}>
                        {c.title}
                      </div>
                      <div style={{ marginTop: 4, fontFamily: fontFamilies.body, fontSize: 21, color: brand.textMuted }}>
                        {c.project}
                      </div>
                    </div>
                    <span
                      style={{
                        padding: "9px 16px",
                        borderRadius: 999,
                        backgroundColor: idx === 0 ? brand.orange : "rgba(255,255,255,0.1)",
                        color: brand.white,
                        fontFamily: fontFamilies.label,
                        fontSize: 19,
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.tag}
                    </span>
                  </div>
                </GlassCard>
              ))}
            </div>
            <TapPulse atFrame={96} x="82%" y="56%" />
          </div>
        ) : null}

        {isWide || showGear ? (
          <div style={{ flex: 1, width: "100%", display: "flex", flexDirection: "column", gap: 22 }}>
            <SceneHeading
              title="EQUIPMENT RENTALS MARKETPLACE"
              subtitle="Book cameras, lenses, lighting, and sound gear from trusted houses via /marketplace/equipment."
              size={layout === "square" ? 62 : 72}
              align={isWide ? "left" : "center"}
              accentWord="EQUIPMENT RENTALS"
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {equipment.map((g, idx) => (
                <GlassCard key={g.item} delayFrames={isWide ? 30 + idx * 12 : 8 + idx * 12} highlight={idx === 0} style={{ padding: 22 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                    <div>
                      <div style={{ fontFamily: fontFamilies.body, fontSize: 26, fontWeight: 700, color: brand.white }}>
                        {g.item}
                      </div>
                      <div style={{ marginTop: 4, fontFamily: fontFamilies.body, fontSize: 20, color: brand.textMuted }}>
                        {g.hub}
                      </div>
                    </div>
                    <span
                      style={{
                        fontFamily: fontFamilies.title,
                        fontSize: 34,
                        color: brand.orange,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {g.rate}
                    </span>
                  </div>
                </GlassCard>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

const SubmitWizardScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const activeStep = frame < 90 ? 1 : frame < 180 ? 2 : 3;
  const isWide = layout === "landscape";

  const steps = [
    { step: 1, label: "Film & Poster Upload", detail: "Title, synopsis, runtime, language & 4K artwork" },
    { step: 2, label: "Cast & Crew Verification", detail: "Link real actors & crew with clean role hierarchy" },
    { step: 3, label: "Cinema & Streaming URLs", detail: "Instant indexing across search & follower alerts" },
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
          maxWidth: isWide ? 1660 : 920,
        }}
      >
        <div style={{ flex: isWide ? 0.9 : undefined, width: "100%" }}>
          <SceneHeading
            title="GET YOUR FILM ON MUVIDB FAST"
            subtitle="Filmmakers & indie studios submit upcoming features, shorts, and stage plays directly at /submit."
            size={layout === "square" ? 66 : 76}
            align={isWide ? "left" : "center"}
            accentWord="ON MUVIDB"
          />
        </div>

        <GlassCard delayFrames={10} style={{ flex: isWide ? 1.15 : undefined, width: "100%", padding: 28 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <span style={{ fontFamily: fontFamilies.title, fontSize: 34, color: brand.white }}>
              MUVIDB SUBMIT WIZARD
            </span>
            <span style={{ fontFamily: fontFamilies.label, fontSize: 20, color: brand.orange }}>
              STEP {activeStep} OF 3
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {steps.map((s) => {
              const done = s.step <= activeStep;
              return (
                <div
                  key={s.step}
                  style={{
                    padding: "18px 20px",
                    borderRadius: 16,
                    backgroundColor: done ? "rgba(255, 90, 31, 0.14)" : "rgba(255,255,255,0.04)",
                    border: `1.5px solid ${done ? brand.orange : "rgba(255,255,255,0.08)"}`,
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                  }}
                >
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 99,
                      backgroundColor: done ? brand.orange : "rgba(255,255,255,0.12)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: fontFamilies.title,
                      fontSize: 26,
                      color: brand.white,
                      flexShrink: 0,
                    }}
                  >
                    {done ? "✓" : s.step}
                  </div>
                  <div>
                    <div style={{ fontFamily: fontFamilies.body, fontSize: 24, fontWeight: 700, color: brand.white }}>
                      {s.label}
                    </div>
                    <div style={{ fontFamily: fontFamilies.body, fontSize: 19, color: brand.textMuted }}>
                      {s.detail}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      </div>
    </AbsoluteFill>
  );
};

const CriticsAndApiScene: React.FC<{ readonly layout: FeatureLayout }> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isWide = layout === "landscape";
  const pulse = interpolate(Math.sin(frame * 0.14), [-1, 1], [0.55, 1]);
  const enter = spring({ frame: Math.max(0, frame - 10), fps, config: { damping: 18, stiffness: 140 } });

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
          gap: layout === "square" ? 20 : 26,
          width: "100%",
          maxWidth: isWide ? 1620 : 920,
        }}
      >
        <SceneHeading
          title="CRITICS LOUNGE + DEVELOPER API & MCP"
          subtitle="Accredited journalism on /critics plus real-time Nollywood APIs and AI MCP connectors for builders."
          size={layout === "square" ? 60 : 70}
          accentWord="API & MCP"
        />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isWide ? "1fr 1.15fr" : "1fr",
            gap: 20,
            width: "100%",
            opacity: enter,
          }}
        >
          <GlassCard delayFrames={14} style={{ padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontFamily: fontFamilies.label, fontSize: 20, color: brand.orange, letterSpacing: 1.4 }}>
                ACCREDITED CRITICS LOUNGE · /CRITICS
              </span>
              <span style={{ fontFamily: fontFamilies.title, fontSize: 30, color: "#FFB020" }}>★★★★★</span>
            </div>
            <div style={{ marginTop: 12, fontFamily: fontFamilies.body, fontSize: 24, fontWeight: 600, color: brand.white, lineHeight: 1.35 }}>
              “Verified long-form criticism with real box office and theatrical context across Nigerian cinema.”
            </div>
            <div style={{ marginTop: 10, fontFamily: fontFamilies.body, fontSize: 19, color: brand.textMuted }}>
              Apply for Verified Critic Badge · Publish Featured Reviews
            </div>
          </GlassCard>

          <GlassCard delayFrames={24} highlight style={{ padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <span style={{ fontFamily: fontFamilies.label, fontSize: 20, color: brand.orange, letterSpacing: 1.4 }}>
                MUVIDB DEVELOPER API & MCP SERVER
              </span>
              <span style={{ fontFamily: fontFamilies.label, fontSize: 18, color: "#34D399" }}>
                /DEVELOPERS · /MCP
              </span>
            </div>

            <svg viewBox="0 0 740 160" width="100%" height={150}>
              <rect x="8" y="26" width="196" height="106" rx="16" fill="#18181F" stroke={brand.orange} strokeWidth="2.5" />
              <text x="106" y="70" fill="#FFFFFF" fontSize="21" fontWeight="700" textAnchor="middle" fontFamily="sans-serif">
                MUVIDB GRAPH
              </text>
              <text x="106" y="98" fill="#A1A1AA" fontSize="15" textAnchor="middle" fontFamily="sans-serif">
                Films · Cast · Cinemas
              </text>

              <line x1="204" y1="79" x2="270" y2="79" stroke={brand.orange} strokeWidth="3" strokeDasharray="6 6" opacity={pulse} />

              <rect x="270" y="20" width="200" height="118" rx="16" fill="#23140E" stroke="#FFB020" strokeWidth="2.5" />
              <text x="370" y="68" fill="#FFFFFF" fontSize="21" fontWeight="700" textAnchor="middle" fontFamily="sans-serif">
                REST + MCP
              </text>
              <text x="370" y="96" fill="#FFB020" fontSize="15" textAnchor="middle" fontFamily="sans-serif">
                JSON API & Tools
              </text>

              <line x1="470" y1="79" x2="536" y2="79" stroke="#34D399" strokeWidth="3" strokeDasharray="6 6" opacity={pulse} />

              <rect x="536" y="26" width="196" height="106" rx="16" fill="#0F1F18" stroke="#34D399" strokeWidth="2.5" />
              <text x="634" y="70" fill="#FFFFFF" fontSize="21" fontWeight="700" textAnchor="middle" fontFamily="sans-serif">
                AI & APPS
              </text>
              <text x="634" y="98" fill="#A1A1AA" fontSize="15" textAnchor="middle" fontFamily="sans-serif">
                Claude · Custom Sites
              </text>
            </svg>
          </GlassCard>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Feature4MarketplaceCritics: React.FC<FeatureVideoProps> = ({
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
        <Audio src={staticFile("assets/features/audio/feature4-mix.wav")} />
      ) : null}

      <EditorialBackdrop src="assets/features/illus-marketplace-casting.jpg" />

      <Sequence durationInFrames={9.7 * fps}>
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: layout === "vertical" ? "160px 68px 280px" : "80px 96px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 28, maxWidth: 920 }}>
            <EyebrowPill text={eyebrow} delayFrames={8} />
            <SceneHeading
              title={hookHeadline}
              subtitle={hookSub}
              size={layout === "square" ? 84 : 102}
              delayFrames={20}
              accentWord="BUILD WITH API."
            />
          </div>
        </AbsoluteFill>
      </Sequence>

      <Sequence from={9.7 * fps} durationInFrames={23.8 * fps}>
        <CastingAndGearScene layout={layout} />
      </Sequence>

      <Sequence from={33.5 * fps} durationInFrames={10.5 * fps}>
        <SubmitWizardScene layout={layout} />
      </Sequence>

      <Sequence from={44 * fps} durationInFrames={11.5 * fps}>
        <CriticsAndApiScene layout={layout} />
      </Sequence>

      <Sequence from={55.5 * fps} durationInFrames={10.5 * fps}>
        <ClosingBrandScene
          pills={[pill1, pill2, pill3]}
          tagline={ctaTagline}
          ctaUrl={ctaUrl}
          layout={layout}
        />
      </Sequence>

      <TopBrandBar sectionTag="Marketplace · Submit · API" layout={layout} />
      {captions ? <SyncedCaptions cues={CUES} layout={layout} /> : null}
    </AbsoluteFill>
  );
};
