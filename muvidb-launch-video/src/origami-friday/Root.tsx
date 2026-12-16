import React from "react";
import { Composition, Folder } from "remotion";
import { OrigamiFridayReel } from "./OrigamiFridayReel";

const ORIGAMI_DURATION = 1800; // 60.0s @ 30fps

export const OrigamiSeriesCompositions: React.FC = () => {
  return (
    <Folder name="OrigamiSeries">
      <Composition
        id="OrigamiFridayVertical"
        component={OrigamiFridayReel}
        durationInFrames={ORIGAMI_DURATION}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          layout: "vertical",
          captions: true,
          muted: false,
        }}
      />
      <Composition
        id="OrigamiFridaySquare"
        component={OrigamiFridayReel}
        durationInFrames={ORIGAMI_DURATION}
        fps={30}
        width={1080}
        height={1080}
        defaultProps={{
          layout: "square",
          captions: true,
          muted: false,
        }}
      />
      <Composition
        id="OrigamiFridayLandscape"
        component={OrigamiFridayReel}
        durationInFrames={ORIGAMI_DURATION}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{
          layout: "landscape",
          captions: true,
          muted: false,
        }}
      />
    </Folder>
  );
};
