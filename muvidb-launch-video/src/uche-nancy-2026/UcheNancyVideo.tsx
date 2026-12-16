import React from 'react';
import { AbsoluteFill } from 'remotion';
import { REWIND } from '../../../src/lib/rewind';
import { FontGate } from '../rewind/components/FontGate';
import { out, p } from '../rewind/lib/anim';
import '../rewind/lib/fonts';
import {
  CastLeaderboardScene,
  ClosingScene,
  HookScene,
  RECAP_SCENE,
  RECAP_WIPE,
  TopRatedHitsScene,
  TopStarScene,
  VolumePostersScene,
  useRecapSeconds,
} from './scenes';
import type { UcheNancy2026Props } from './types';

const Wipe: React.FC<{ start: number; children: React.ReactNode }> = ({ start, children }) => {
  const t = useRecapSeconds();
  if (start === 0) {
    return (
      <div style={{ position: 'absolute', inset: 0, isolation: 'isolate' }}>
        {children}
      </div>
    );
  }
  const w = out(p(t, start, start + RECAP_WIPE));
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        isolation: 'isolate',
        visibility: t >= start ? 'visible' : 'hidden',
        clipPath: `inset(${((1 - w) * 100).toFixed(3)}% 0 0 0)`,
      }}
    >
      {children}
    </div>
  );
};

export const UcheNancyVideo: React.FC<UcheNancy2026Props> = (props) => (
  <AbsoluteFill style={{ background: REWIND.ink }}>
    <FontGate>
      <Wipe start={RECAP_SCENE.hook}>
        <HookScene data={props} />
      </Wipe>
      <Wipe start={RECAP_SCENE.volume}>
        <VolumePostersScene data={props} />
      </Wipe>
      <Wipe start={RECAP_SCENE.topStar}>
        <TopStarScene data={props} />
      </Wipe>
      <Wipe start={RECAP_SCENE.leaderboard}>
        <CastLeaderboardScene data={props} />
      </Wipe>
      <Wipe start={RECAP_SCENE.topHits}>
        <TopRatedHitsScene data={props} />
      </Wipe>
      <Wipe start={RECAP_SCENE.closing}>
        <ClosingScene data={props} />
      </Wipe>
    </FontGate>
  </AbsoluteFill>
);

export const UcheNancyCover: React.FC<UcheNancy2026Props> = (props) => (
  <AbsoluteFill style={{ background: REWIND.ink }}>
    <FontGate>
      <ClosingScene data={props} settled />
    </FontGate>
  </AbsoluteFill>
);
