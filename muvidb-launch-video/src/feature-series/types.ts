export type FeatureLayout = "vertical" | "square" | "landscape";

export type CaptionCue = {
  readonly text: string;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly startMs: number;
  readonly endMs: number;
};

export type FeatureVideoProps = {
  readonly layout: FeatureLayout;
  readonly muted: boolean;
  readonly captions: boolean;
  readonly eyebrow: string;
  readonly hookHeadline: string;
  readonly hookSub: string;
  readonly ctaUrl: string;
  readonly ctaTagline: string;
  readonly pill1: string;
  readonly pill2: string;
  readonly pill3: string;
};

export const FEATURE_FPS = 30;
export const FEATURE_DURATION_FRAMES = 1980; // 66 seconds @ 30fps

export const FEATURE_DIMENSIONS: Record<
  FeatureLayout,
  { readonly width: number; readonly height: number }
> = {
  vertical: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1920, height: 1080 },
};
