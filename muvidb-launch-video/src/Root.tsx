import "./index.css";
import { MyComposition } from "./Composition";
import { ActorAlertCompositions } from "./actor-alert/Root";
import { RewindCompositions } from "./rewind/Root";
import { Wrap2026Compositions } from "./wrap-2026/Root";
import { UcheNancy2026Compositions } from "./uche-nancy-2026/Root";
import { FeatureSeriesCompositions } from "./feature-series/Root";
import { OrigamiSeriesCompositions } from "./origami-friday/Root";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
      <ActorAlertCompositions />
      <RewindCompositions />
      <Wrap2026Compositions />
      <UcheNancy2026Compositions />
      <FeatureSeriesCompositions />
      <OrigamiSeriesCompositions />
    </>
  );
};
