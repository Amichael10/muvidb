import { describe, expect, it } from 'vitest';
import {
  classifyCriticCoverage,
  formatScaleRating,
  getCriticCoverageLabel,
  getReviewTarget,
  inferRatingScale,
} from './critics';

describe('critics classification and formatting helpers', () => {
  it('classifies play-only critics as Stage & Theatre even when beats are empty', () => {
    const res = classifyCriticCoverage({
      beats: [],
      reviews: [{ play_id: 'p1', play: { id: 'p1', title: 'Oba Esigie' } }],
    });

    expect(res.coverageType).toBe('theatre');
    expect(res.isStageFocused).toBe(true);
    expect(res.hasBothMedia).toBe(false);
    expect(res.playCount).toBe(1);
    expect(res.filmCount).toBe(0);
    expect(getCriticCoverageLabel(res.coverageType)).toBe('Stage & Theatre');
  });

  it('classifies mixed film and play critics as Film & Theatre', () => {
    const res = classifyCriticCoverage({
      beats: [],
      reviews: [
        { film_id: 'f1', film: { id: 'f1', title: 'A Tribe Called Judah' } },
        { play_id: 'p1', play: { id: 'p1', title: 'Hear Word!' } },
      ],
    });

    expect(res.coverageType).toBe('both');
    expect(res.isStageFocused).toBe(false);
    expect(res.hasBothMedia).toBe(true);
    expect(getCriticCoverageLabel(res.coverageType)).toBe('Film & Theatre');
  });

  it('falls back to Stage & Theatre beats when a critic has no reviews yet', () => {
    const res = classifyCriticCoverage({
      beats: ['Stage & Theatre'],
      reviews: [],
    });

    expect(res.coverageType).toBe('theatre');
    expect(res.isStageFocused).toBe(true);
  });

  it('resolves review targets cleanly for both plays and films', () => {
    const playTarget = getReviewTarget({
      play: { id: 'p1', title: 'Saro The Musical', slug: 'saro-the-musical', year: null },
    });
    expect(playTarget.isPlay).toBe(true);
    expect(playTarget.shortLabel).toBe('Play');
    expect(playTarget.href).toBe('/plays/saro-the-musical');

    const filmTarget = getReviewTarget({
      film: { id: 'f1', title: 'Gangs of Lagos', slug: 'gangs-of-lagos', year: 2023 },
    });
    expect(filmTarget.isPlay).toBe(false);
    expect(filmTarget.shortLabel).toBe('Film');
    expect(filmTarget.href).toBe('/films/gangs-of-lagos');
  });

  it('infers 5-point vs 10-point rating scale and formats consistently', () => {
    const fivePointScale = inferRatingScale([{ rating: 4.5 }, { rating: 2 }, { rating: 3.5 }]);
    expect(fivePointScale).toBe(5);
    expect(formatScaleRating(4.5, fivePointScale)).toBe('4.5/5');
    expect(formatScaleRating(2, fivePointScale)).toBe('2/5');

    const tenPointScale = inferRatingScale([{ rating: 8.5 }, { rating: 4 }]);
    expect(tenPointScale).toBe(10);
    expect(formatScaleRating(4, tenPointScale)).toBe('4/10');
    expect(formatScaleRating(8.5, tenPointScale)).toBe('8.5/10');
  });
});
