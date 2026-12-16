export type WrapGenreItem = {
  readonly name: string;
  readonly count: number;
};

export type WrapActorItem = {
  readonly rank: number;
  readonly name: string;
  readonly count: number;
  readonly photo: string;
  readonly tied?: boolean;
};

export type WrapPosterItem = {
  readonly title: string;
  readonly file: string;
};

export type Wrap2026Props = {
  readonly year: number;
  readonly movieCount: number;
  readonly totalEntriesCount: number;
  readonly nollywoodCount: number;
  readonly seriesCount: number;
  readonly youtubeCount: number;
  readonly cinemaCount: number;
  readonly taggedMoviesCount: number;
  readonly totalActorCredits: number;
  readonly uniqueActorsCount: number;
  readonly topGenres: readonly WrapGenreItem[];
  readonly secondaryGenresNote: string;
  readonly topActors: readonly WrapActorItem[];
  readonly runnerUpActorsNote: string;
  readonly posters: readonly WrapPosterItem[];
};
