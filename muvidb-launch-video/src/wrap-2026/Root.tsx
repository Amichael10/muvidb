import React from 'react';
import { Composition, Folder, Still } from 'remotion';
import { Wrap2026Cover, Wrap2026Video } from './Wrap2026Video';
import { WRAP_FPS, WRAP_HEIGHT, WRAP_TOTAL_FRAMES, WRAP_WIDTH } from './scenes';

export const Wrap2026Compositions: React.FC = () => (
  <Folder name="Wrap2026">
    <Composition
      id="MuviDB2026Wrap"
      component={Wrap2026Video}
      durationInFrames={WRAP_TOTAL_FRAMES}
      fps={WRAP_FPS}
      width={WRAP_WIDTH}
      height={WRAP_HEIGHT}
      defaultProps={{
        year: 2026,
        movieCount: 3661,
        totalEntriesCount: 3961,
        nollywoodCount: 3755,
        seriesCount: 296,
        youtubeCount: 2868,
        cinemaCount: 572,
        taggedMoviesCount: 2622,
        totalActorCredits: 27079,
        uniqueActorsCount: 12175,
        topGenres: [
          { name: 'Drama', count: 2485 },
          { name: 'Romance', count: 457 },
          { name: 'Comedy', count: 224 },
          { name: 'Thriller', count: 212 },
          { name: 'Family', count: 211 },
          { name: 'Action', count: 170 },
        ],
        secondaryGenresNote: 'Also big in 2026: Epic 110 · Crime 81 · Mystery 71 · Juju & Supernatural 60',
        topActors: [
          { rank: 1, name: 'Odunlade Adekola', count: 135, photo: 'assets/wrap-2026/actors/odunlade-adekola.jpg' },
          { rank: 2, name: 'Ayo Olaiya', count: 127, photo: 'assets/wrap-2026/actors/ayo-olaiya-2.jpg', tied: true },
          { rank: 2, name: 'Anike Ami', count: 127, photo: 'assets/wrap-2026/actors/anike-ami.jpg', tied: true },
          { rank: 4, name: 'Saliu Gbolagade', count: 120, photo: 'assets/wrap-2026/actors/saliu-gbolagade-ogboluke.jpg', tied: true },
          { rank: 4, name: 'Habeeb Alagbe', count: 120, photo: 'assets/wrap-2026/actors/habeeb-alagbe.jpg', tied: true },
        ],
        runnerUpActorsNote: 'Next up: #6 Maurice Sam (100) · #7 Juliet Jatto (92) · #8 Toyin Oladiran (91)',
        posters: [
          { title: 'My 30th Wedding', file: 'assets/wrap-2026/posters/poster_01.jpg' },
          { title: 'Beyond Blood', file: 'assets/wrap-2026/posters/poster_02.jpg' },
          { title: 'Sibe (The Movie)', file: 'assets/wrap-2026/posters/poster_03.jpg' },
          { title: 'Second Chances', file: 'assets/wrap-2026/posters/poster_04.jpg' },
          { title: "Mother's Bargain", file: 'assets/wrap-2026/posters/poster_05.jpg' },
          { title: 'Class Character', file: 'assets/wrap-2026/posters/poster_06.jpg' },
          { title: 'Love Me Twice', file: 'assets/wrap-2026/posters/poster_07.jpg' },
          { title: 'Blood Not Sisters', file: 'assets/wrap-2026/posters/poster_08.jpg' },
          { title: 'Just Before Forever', file: 'assets/wrap-2026/posters/poster_09.jpg' },
          { title: '7 Years Silence', file: 'assets/wrap-2026/posters/poster_10.jpg' },
          { title: "Mother's Bargain 2", file: 'assets/wrap-2026/posters/poster_11.jpg' },
          { title: 'Koleoso Part 11', file: 'assets/wrap-2026/posters/poster_12.jpg' },
        ],
      }}
    />
    <Still
      id="MuviDB2026WrapCover"
      component={Wrap2026Cover}
      width={WRAP_WIDTH}
      height={WRAP_HEIGHT}
      defaultProps={{
        year: 2026,
        movieCount: 3661,
        totalEntriesCount: 3961,
        nollywoodCount: 3755,
        seriesCount: 296,
        youtubeCount: 2868,
        cinemaCount: 572,
        taggedMoviesCount: 2622,
        totalActorCredits: 27079,
        uniqueActorsCount: 12175,
        topGenres: [
          { name: 'Drama', count: 2485 },
          { name: 'Romance', count: 457 },
          { name: 'Comedy', count: 224 },
          { name: 'Thriller', count: 212 },
          { name: 'Family', count: 211 },
          { name: 'Action', count: 170 },
        ],
        secondaryGenresNote: 'Also big in 2026: Epic 110 · Crime 81 · Mystery 71 · Juju & Supernatural 60',
        topActors: [
          { rank: 1, name: 'Odunlade Adekola', count: 135, photo: 'assets/wrap-2026/actors/odunlade-adekola.jpg' },
          { rank: 2, name: 'Ayo Olaiya', count: 127, photo: 'assets/wrap-2026/actors/ayo-olaiya-2.jpg', tied: true },
          { rank: 2, name: 'Anike Ami', count: 127, photo: 'assets/wrap-2026/actors/anike-ami.jpg', tied: true },
          { rank: 4, name: 'Saliu Gbolagade', count: 120, photo: 'assets/wrap-2026/actors/saliu-gbolagade-ogboluke.jpg', tied: true },
          { rank: 4, name: 'Habeeb Alagbe', count: 120, photo: 'assets/wrap-2026/actors/habeeb-alagbe.jpg', tied: true },
        ],
        runnerUpActorsNote: 'Next up: #6 Maurice Sam (100) · #7 Juliet Jatto (92) · #8 Toyin Oladiran (91)',
        posters: [
          { title: 'My 30th Wedding', file: 'assets/wrap-2026/posters/poster_01.jpg' },
          { title: 'Beyond Blood', file: 'assets/wrap-2026/posters/poster_02.jpg' },
          { title: 'Sibe (The Movie)', file: 'assets/wrap-2026/posters/poster_03.jpg' },
          { title: 'Second Chances', file: 'assets/wrap-2026/posters/poster_04.jpg' },
          { title: "Mother's Bargain", file: 'assets/wrap-2026/posters/poster_05.jpg' },
          { title: 'Class Character', file: 'assets/wrap-2026/posters/poster_06.jpg' },
          { title: 'Love Me Twice', file: 'assets/wrap-2026/posters/poster_07.jpg' },
          { title: 'Blood Not Sisters', file: 'assets/wrap-2026/posters/poster_08.jpg' },
          { title: 'Just Before Forever', file: 'assets/wrap-2026/posters/poster_09.jpg' },
          { title: '7 Years Silence', file: 'assets/wrap-2026/posters/poster_10.jpg' },
          { title: "Mother's Bargain 2", file: 'assets/wrap-2026/posters/poster_11.jpg' },
          { title: 'Koleoso Part 11', file: 'assets/wrap-2026/posters/poster_12.jpg' },
        ],
      }}
    />
  </Folder>
);
