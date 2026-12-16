import React from 'react';
import { AbsoluteFill } from 'remotion';
import { REWIND } from '../../../src/lib/rewind';
import { FontGate } from '../rewind/components/FontGate';
import { out, p } from '../rewind/lib/anim';
import '../rewind/lib/fonts';
import {
  ClosingScene,
  GenreScene,
  HookScene,
  LeaderboardScene,
  TopActorSpotScene,
  VolumePostersScene,
  WRAP_SCENE,
  WRAP_WIPE,
  useWrapSeconds,
} from './scenes';
import type { Wrap2026Props } from './types';

const Wipe: React.FC<{ start: number; children: React.ReactNode }> = ({ start, children }) => {
  const t = useWrapSeconds();
  if (start === 0) {
    return (
      <div style={{ position: 'absolute', inset: 0, isolation: 'isolate' }}>
        {children}
      </div>
    );
  }
  const w = out(p(t, start, start + WRAP_WIPE));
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

export const Wrap2026Video: React.FC<Wrap2026Props> = (props) => (
  <AbsoluteFill style={{ background: REWIND.ink }}>
    <FontGate>
      <Wipe start={WRAP_SCENE.hook}>
        <HookScene data={props} />
      </Wipe>
      <Wipe start={WRAP_SCENE.volume}>
        <VolumePostersScene data={props} />
      </Wipe>
      <Wipe start={WRAP_SCENE.genres}>
        <GenreScene data={props} />
      </Wipe>
      <Wipe start={WRAP_SCENE.topActor}>
        <TopActorSpotScene data={props} />
      </Wipe>
      <Wipe start={WRAP_SCENE.leaderboard}>
        <LeaderboardScene data={props} />
      </Wipe>
      <Wipe start={WRAP_SCENE.closing}>
        <ClosingScene data={props} />
      </Wipe>
    </FontGate>
  </AbsoluteFill>
);

export const Wrap2026Cover: React.FC<Wrap2026Props> = (props) => (
  <AbsoluteFill style={{ background: REWIND.ink }}>
    <FontGate>
      <ClosingScene data={props} settled />
    </FontGate>
  </AbsoluteFill>
);
