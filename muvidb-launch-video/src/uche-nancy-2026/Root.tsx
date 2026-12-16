import React from 'react';
import { Composition, Folder, Still } from 'remotion';
import { UcheNancyCover, UcheNancyVideo } from './UcheNancyVideo';
import { RECAP_FPS, RECAP_HEIGHT, RECAP_TOTAL_FRAMES, RECAP_WIDTH } from './scenes';

export const UcheNancy2026Compositions: React.FC = () => (
  <Folder name="UcheNancy2026">
    <Composition
      id="UcheNancy2026Recap"
      component={UcheNancyVideo}
      durationInFrames={RECAP_TOTAL_FRAMES}
      fps={RECAP_FPS}
      width={RECAP_WIDTH}
      height={RECAP_HEIGHT}
      defaultProps={{
        channelName: 'Uche Nancy Update Tv',
        channelHandle: '@UcheNancyUpdateTv',
        channelAvatar: 'assets/uche-nancy-2026/channel-avatar.jpg',
        founderName: 'Uche Nancy',
        founderPhoto: 'assets/uche-nancy-2026/actors/uche-nancy.webp',
        year: 2026,
        movieCount: 40,
        totalViews: 104142031,
        totalReviews: 762,
        meanRating: 8.31,
        genreSummary: '2026 Genre Split: Drama 26 · Romance 7 · Family 7 · Thriller 3 · Comedy 2',
        topStars: [
          { rank: 1, name: 'Chinenye Nnebe', count: 11, photo: 'assets/uche-nancy-2026/actors/chinenye-nnebe.webp' },
          { rank: 2, name: 'Victory Michael', count: 10, photo: 'assets/uche-nancy-2026/actors/victory-michael.jpg' },
          { rank: 3, name: 'Samuel Onot', count: 9, photo: null },
          { rank: 4, name: 'Chioma Nwosu', count: 8, photo: 'assets/uche-nancy-2026/actors/chioma-nwosu.jpg' },
          { rank: 5, name: 'Nadia Buari', count: 7, photo: 'assets/uche-nancy-2026/actors/nadia-buari.webp' },
        ],
        topHits: [
          { rank: 1, title: 'The Promise', rating: 8.9, liked: 59, views: 1627306, file: 'assets/uche-nancy-2026/posters/poster_01.jpg' },
          { rank: 2, title: 'Less Than Lovers', rating: 8.9, liked: 44, views: 666718, file: 'assets/uche-nancy-2026/posters/poster_02.jpg' },
          { rank: 3, title: 'Mama the Feminist', rating: 8.8, liked: 61, views: 1328672, file: 'assets/uche-nancy-2026/posters/poster_03.jpg' },
          { rank: 4, title: 'Cheap Wife Wanted', rating: 8.8, liked: 67, views: 1718474, file: 'assets/uche-nancy-2026/posters/poster_04.jpg' },
          { rank: 5, title: 'Love and Wahala', rating: 8.7, liked: 72, views: 3235529, file: 'assets/uche-nancy-2026/posters/poster_05.jpg' },
          { rank: 6, title: 'Love That Stays', rating: 8.7, liked: 67, views: 1554011, file: 'assets/uche-nancy-2026/posters/poster_06.jpg' },
          { rank: 7, title: 'Under This Roof', rating: 8.7, liked: 61, views: 2715515, file: 'assets/uche-nancy-2026/posters/poster_07.jpg' },
          { rank: 8, title: 'Between Dad & Us', rating: 8.7, liked: 69, views: 891970, file: 'assets/uche-nancy-2026/posters/poster_08.jpg' },
          { rank: 9, title: 'Broken Cradle', rating: 8.7, liked: 61, views: 1254849, file: 'assets/uche-nancy-2026/posters/poster_09.webp' },
          { rank: 10, title: 'Twins and Tangle', rating: 8.6, liked: 35, views: 3221378, file: 'assets/uche-nancy-2026/posters/poster_10.jpg' },
          { rank: 11, title: 'Desperate Chic', rating: 8.6, liked: 59, views: 2828480, file: 'assets/uche-nancy-2026/posters/poster_11.jpg' },
          { rank: 12, title: 'Surprise Package', rating: 8.6, liked: 61, views: 2063682, file: 'assets/uche-nancy-2026/posters/poster_12.jpg' },
        ],
      }}
    />
    <Still
      id="UcheNancy2026RecapCover"
      component={UcheNancyCover}
      width={RECAP_WIDTH}
      height={RECAP_HEIGHT}
      defaultProps={{
        channelName: 'Uche Nancy Update Tv',
        channelHandle: '@UcheNancyUpdateTv',
        channelAvatar: 'assets/uche-nancy-2026/channel-avatar.jpg',
        founderName: 'Uche Nancy',
        founderPhoto: 'assets/uche-nancy-2026/actors/uche-nancy.webp',
        year: 2026,
        movieCount: 40,
        totalViews: 104142031,
        totalReviews: 762,
        meanRating: 8.31,
        genreSummary: '2026 Genre Split: Drama 26 · Romance 7 · Family 7 · Thriller 3 · Comedy 2',
        topStars: [
          { rank: 1, name: 'Chinenye Nnebe', count: 11, photo: 'assets/uche-nancy-2026/actors/chinenye-nnebe.webp' },
          { rank: 2, name: 'Victory Michael', count: 10, photo: 'assets/uche-nancy-2026/actors/victory-michael.jpg' },
          { rank: 3, name: 'Samuel Onot', count: 9, photo: null },
          { rank: 4, name: 'Chioma Nwosu', count: 8, photo: 'assets/uche-nancy-2026/actors/chioma-nwosu.jpg' },
          { rank: 5, name: 'Nadia Buari', count: 7, photo: 'assets/uche-nancy-2026/actors/nadia-buari.webp' },
        ],
        topHits: [
          { rank: 1, title: 'The Promise', rating: 8.9, liked: 59, views: 1627306, file: 'assets/uche-nancy-2026/posters/poster_01.jpg' },
          { rank: 2, title: 'Less Than Lovers', rating: 8.9, liked: 44, views: 666718, file: 'assets/uche-nancy-2026/posters/poster_02.jpg' },
          { rank: 3, title: 'Mama the Feminist', rating: 8.8, liked: 61, views: 1328672, file: 'assets/uche-nancy-2026/posters/poster_03.jpg' },
          { rank: 4, title: 'Cheap Wife Wanted', rating: 8.8, liked: 67, views: 1718474, file: 'assets/uche-nancy-2026/posters/poster_04.jpg' },
          { rank: 5, title: 'Love and Wahala', rating: 8.7, liked: 72, views: 3235529, file: 'assets/uche-nancy-2026/posters/poster_05.jpg' },
          { rank: 6, title: 'Love That Stays', rating: 8.7, liked: 67, views: 1554011, file: 'assets/uche-nancy-2026/posters/poster_06.jpg' },
          { rank: 7, title: 'Under This Roof', rating: 8.7, liked: 61, views: 2715515, file: 'assets/uche-nancy-2026/posters/poster_07.jpg' },
          { rank: 8, title: 'Between Dad & Us', rating: 8.7, liked: 69, views: 891970, file: 'assets/uche-nancy-2026/posters/poster_08.jpg' },
          { rank: 9, title: 'Broken Cradle', rating: 8.7, liked: 61, views: 1254849, file: 'assets/uche-nancy-2026/posters/poster_09.webp' },
          { rank: 10, title: 'Twins and Tangle', rating: 8.6, liked: 35, views: 3221378, file: 'assets/uche-nancy-2026/posters/poster_10.jpg' },
          { rank: 11, title: 'Desperate Chic', rating: 8.6, liked: 59, views: 2828480, file: 'assets/uche-nancy-2026/posters/poster_11.jpg' },
          { rank: 12, title: 'Surprise Package', rating: 8.6, liked: 61, views: 2063682, file: 'assets/uche-nancy-2026/posters/poster_12.jpg' },
        ],
      }}
    />
  </Folder>
);
