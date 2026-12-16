export type RankedStar = {
  readonly rank: number;
  readonly name: string;
  readonly count: number;
  readonly photo: string | null;
};

export type RatedHitItem = {
  readonly rank: number;
  readonly title: string;
  readonly rating: number;
  readonly liked: number | null;
  readonly views: number;
  readonly file: string;
};

export type UcheNancy2026Props = {
  readonly channelName: string;
  readonly channelHandle: string;
  readonly channelAvatar: string;
  readonly founderName: string;
  readonly founderPhoto: string;
  readonly year: number;
  readonly movieCount: number;
  readonly totalViews: number;
  readonly totalReviews: number;
  readonly meanRating: number;
  readonly genreSummary: string;
  readonly topStars: readonly RankedStar[];
  readonly topHits: readonly RatedHitItem[];
};
