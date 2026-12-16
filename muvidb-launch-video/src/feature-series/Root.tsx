import React from "react";
import { Composition, Folder } from "remotion";
import { Feature1ShowtimesBoxOffice } from "./Feature1ShowtimesBoxOffice";
import { Feature2DiscoveryAlerts } from "./Feature2DiscoveryAlerts";
import { Feature3ProPassport } from "./Feature3ProPassport";
import { Feature4MarketplaceCritics } from "./Feature4MarketplaceCritics";
import {
  FEATURE_DIMENSIONS,
  FEATURE_DURATION_FRAMES,
  FEATURE_FPS,
} from "./types";

export const FeatureSeriesCompositions: React.FC = () => {
  return (
    <Folder name="FeatureSeries">
      {/* Feature 1: Cinema Showtimes, Live Nigerian Box Office & Stage Plays */}
      <Composition
        id="Feature1CinemaVertical"
        component={Feature1ShowtimesBoxOffice}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.vertical.width}
        height={FEATURE_DIMENSIONS.vertical.height}
        defaultProps={{
          layout: "vertical",
          muted: false,
          captions: true,
          eyebrow: "FOR MOVIEGOERS · CINEMAS & STAGE",
          hookHeadline: "NOLLYWOOD NIGHT OUT. SOLVED.",
          hookSub: "Live showtimes, weekly Naira box office charts, and stage plays in one place.",
          ctaUrl: "muvidb.com/showtimes",
          ctaTagline: "Every Cinema. Every Box Office Week. Every Stage Play.",
          pill1: "Live Cinema Showtimes",
          pill2: "Weekly Box Office Charts",
          pill3: "Stage Plays & Theatre",
        }}
      />
      <Composition
        id="Feature1CinemaSquare"
        component={Feature1ShowtimesBoxOffice}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.square.width}
        height={FEATURE_DIMENSIONS.square.height}
        defaultProps={{
          layout: "square",
          muted: false,
          captions: true,
          eyebrow: "FOR MOVIEGOERS · CINEMAS & STAGE",
          hookHeadline: "NOLLYWOOD NIGHT OUT. SOLVED.",
          hookSub: "Live showtimes, weekly Naira box office charts, and stage plays in one place.",
          ctaUrl: "muvidb.com/showtimes",
          ctaTagline: "Every Cinema. Every Box Office Week. Every Stage Play.",
          pill1: "Live Cinema Showtimes",
          pill2: "Weekly Box Office Charts",
          pill3: "Stage Plays & Theatre",
        }}
      />
      <Composition
        id="Feature1CinemaLandscape"
        component={Feature1ShowtimesBoxOffice}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.landscape.width}
        height={FEATURE_DIMENSIONS.landscape.height}
        defaultProps={{
          layout: "landscape",
          muted: false,
          captions: true,
          eyebrow: "FOR MOVIEGOERS · CINEMAS & STAGE",
          hookHeadline: "NOLLYWOOD NIGHT OUT. SOLVED.",
          hookSub: "Live showtimes, weekly Naira box office charts, and stage plays in one place.",
          ctaUrl: "muvidb.com/showtimes",
          ctaTagline: "Every Cinema. Every Box Office Week. Every Stage Play.",
          pill1: "Live Cinema Showtimes",
          pill2: "Weekly Box Office Charts",
          pill3: "Stage Plays & Theatre",
        }}
      />

      {/* Feature 2: Streaming Discovery, WhatsApp Actor Alerts & Audience Pulse */}
      <Composition
        id="Feature2DiscoveryVertical"
        component={Feature2DiscoveryAlerts}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.vertical.width}
        height={FEATURE_DIMENSIONS.vertical.height}
        defaultProps={{
          layout: "vertical",
          muted: false,
          captions: true,
          eyebrow: "FOR FANS · STREAMING & ALERTS",
          hookHeadline: "NEVER MISS A NOLLYWOOD DROP.",
          hookSub: "Search 10+ streaming platforms, get WhatsApp alerts for favourite stars, and check Audience Pulse.",
          ctaUrl: "muvidb.com/browse",
          ctaTagline: "Instant Alerts. Verified Streaming Links. Real Reviews.",
          pill1: "10+ Streaming Platforms",
          pill2: "WhatsApp Actor Alerts",
          pill3: "Audience Pulse & Critics",
        }}
      />
      <Composition
        id="Feature2DiscoverySquare"
        component={Feature2DiscoveryAlerts}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.square.width}
        height={FEATURE_DIMENSIONS.square.height}
        defaultProps={{
          layout: "square",
          muted: false,
          captions: true,
          eyebrow: "FOR FANS · STREAMING & ALERTS",
          hookHeadline: "NEVER MISS A NOLLYWOOD DROP.",
          hookSub: "Search 10+ streaming platforms, get WhatsApp alerts for favourite stars, and check Audience Pulse.",
          ctaUrl: "muvidb.com/browse",
          ctaTagline: "Instant Alerts. Verified Streaming Links. Real Reviews.",
          pill1: "10+ Streaming Platforms",
          pill2: "WhatsApp Actor Alerts",
          pill3: "Audience Pulse & Critics",
        }}
      />
      <Composition
        id="Feature2DiscoveryLandscape"
        component={Feature2DiscoveryAlerts}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.landscape.width}
        height={FEATURE_DIMENSIONS.landscape.height}
        defaultProps={{
          layout: "landscape",
          muted: false,
          captions: true,
          eyebrow: "FOR FANS · STREAMING & ALERTS",
          hookHeadline: "NEVER MISS A NOLLYWOOD DROP.",
          hookSub: "Search 10+ streaming platforms, get WhatsApp alerts for favourite stars, and check Audience Pulse.",
          ctaUrl: "muvidb.com/browse",
          ctaTagline: "Instant Alerts. Verified Streaming Links. Real Reviews.",
          pill1: "10+ Streaming Platforms",
          pill2: "WhatsApp Actor Alerts",
          pill3: "Audience Pulse & Critics",
        }}
      />

      {/* Feature 3: Pro Profile, Clean Credits, QR Career Passport & Studio Console */}
      <Composition
        id="Feature3ProVertical"
        component={Feature3ProPassport}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.vertical.width}
        height={FEATURE_DIMENSIONS.vertical.height}
        defaultProps={{
          layout: "vertical",
          muted: false,
          captions: true,
          eyebrow: "FOR TALENT & STUDIOS · PRO PASSPORT",
          hookHeadline: "OWN YOUR CREDITS. BUILD YOUR LEGACY.",
          hookSub: "Claim your verified page, remove duplicate rows, and carry a scannable QR Career Passport.",
          ctaUrl: "muvidb.com/claim",
          ctaTagline: "Your Verified Filmography. Your Portfolio. Your Career Passport.",
          pill1: "Claim Verified Profile",
          pill2: "QR Career Passport",
          pill3: "Studio Slate Console",
        }}
      />
      <Composition
        id="Feature3ProSquare"
        component={Feature3ProPassport}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.square.width}
        height={FEATURE_DIMENSIONS.square.height}
        defaultProps={{
          layout: "square",
          muted: false,
          captions: true,
          eyebrow: "FOR TALENT & STUDIOS · PRO PASSPORT",
          hookHeadline: "OWN YOUR CREDITS. BUILD YOUR LEGACY.",
          hookSub: "Claim your verified page, remove duplicate rows, and carry a scannable QR Career Passport.",
          ctaUrl: "muvidb.com/claim",
          ctaTagline: "Your Verified Filmography. Your Portfolio. Your Career Passport.",
          pill1: "Claim Verified Profile",
          pill2: "QR Career Passport",
          pill3: "Studio Slate Console",
        }}
      />
      <Composition
        id="Feature3ProLandscape"
        component={Feature3ProPassport}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.landscape.width}
        height={FEATURE_DIMENSIONS.landscape.height}
        defaultProps={{
          layout: "landscape",
          muted: false,
          captions: true,
          eyebrow: "FOR TALENT & STUDIOS · PRO PASSPORT",
          hookHeadline: "OWN YOUR CREDITS. BUILD YOUR LEGACY.",
          hookSub: "Claim your verified page, remove duplicate rows, and carry a scannable QR Career Passport.",
          ctaUrl: "muvidb.com/claim",
          ctaTagline: "Your Verified Filmography. Your Portfolio. Your Career Passport.",
          pill1: "Claim Verified Profile",
          pill2: "QR Career Passport",
          pill3: "Studio Slate Console",
        }}
      />

      {/* Feature 4: Casting Calls, Equipment Rentals, Submissions, Critics & API/MCP */}
      <Composition
        id="Feature4EcosystemVertical"
        component={Feature4MarketplaceCritics}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.vertical.width}
        height={FEATURE_DIMENSIONS.vertical.height}
        defaultProps={{
          layout: "vertical",
          muted: false,
          captions: true,
          eyebrow: "FOR INDUSTRY & BUILDERS · ECOSYSTEM",
          hookHeadline: "CAST CREWS. RENT GEAR. BUILD WITH API.",
          hookSub: "Verified casting calls, film equipment rentals, title submissions, and AI-ready Nollywood APIs.",
          ctaUrl: "muvidb.com/marketplace",
          ctaTagline: "Cast Faster. Rent Smarter. Build On African Cinema Data.",
          pill1: "Casting & Crew Gigs",
          pill2: "Equipment Rentals",
          pill3: "Critics Lounge & API",
        }}
      />
      <Composition
        id="Feature4EcosystemSquare"
        component={Feature4MarketplaceCritics}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.square.width}
        height={FEATURE_DIMENSIONS.square.height}
        defaultProps={{
          layout: "square",
          muted: false,
          captions: true,
          eyebrow: "FOR INDUSTRY & BUILDERS · ECOSYSTEM",
          hookHeadline: "CAST CREWS. RENT GEAR. BUILD WITH API.",
          hookSub: "Verified casting calls, film equipment rentals, title submissions, and AI-ready Nollywood APIs.",
          ctaUrl: "muvidb.com/marketplace",
          ctaTagline: "Cast Faster. Rent Smarter. Build On African Cinema Data.",
          pill1: "Casting & Crew Gigs",
          pill2: "Equipment Rentals",
          pill3: "Critics Lounge & API",
        }}
      />
      <Composition
        id="Feature4EcosystemLandscape"
        component={Feature4MarketplaceCritics}
        durationInFrames={FEATURE_DURATION_FRAMES}
        fps={FEATURE_FPS}
        width={FEATURE_DIMENSIONS.landscape.width}
        height={FEATURE_DIMENSIONS.landscape.height}
        defaultProps={{
          layout: "landscape",
          muted: false,
          captions: true,
          eyebrow: "FOR INDUSTRY & BUILDERS · ECOSYSTEM",
          hookHeadline: "CAST CREWS. RENT GEAR. BUILD WITH API.",
          hookSub: "Verified casting calls, film equipment rentals, title submissions, and AI-ready Nollywood APIs.",
          ctaUrl: "muvidb.com/marketplace",
          ctaTagline: "Cast Faster. Rent Smarter. Build On African Cinema Data.",
          pill1: "Casting & Crew Gigs",
          pill2: "Equipment Rentals",
          pill3: "Critics Lounge & API",
        }}
      />
    </Folder>
  );
};
