import { describe, expect, it } from 'vitest';
import { sortPersonCreditsByRole } from './filmographySort';

describe('sortPersonCreditsByRole', () => {
  it('keeps newer years first, prioritizes portrait posters within the same year, and lets cinema lead/box-office or viral views lead', () => {
    const credits = [
      {
        id: 'yt-low',
        role: 'actor',
        billing_order: 1,
        films: {
          id: 'f-yt-low',
          title: 'Small YouTube Flick',
          year: 2026,
          poster_url: 'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
          release_type: 'youtube',
          view_count: 15000,
        },
      },
      {
        id: 'portrait-std',
        role: 'actor',
        billing_order: 4,
        films: {
          id: 'f-portrait',
          title: 'Clean Portrait Release',
          year: 2026,
          poster_url: 'https://image.tmdb.org/t/p/w500/poster.jpg',
          release_type: 'netflix',
          view_count: 1000,
        },
      },
      {
        id: 'cinema-lead',
        role: 'actor',
        billing_order: 1,
        films: {
          id: 'f-cinema',
          title: 'Big Cinema Feature',
          year: 2026,
          poster_url: null,
          release_type: 'cinema',
          is_in_cinemas: true,
          box_office_domestic: 120000000,
          box_office_source: 'CEAN',
        },
      },
      {
        id: 'yt-viral',
        role: 'actor',
        billing_order: 2,
        films: {
          id: 'f-yt-viral',
          title: 'Viral 1.2M YouTube Hit',
          year: 2026,
          poster_url: 'https://i.ytimg.com/vi/xyz789/hqdefault.jpg',
          release_type: 'youtube',
          view_count: 1200000,
        },
      },
      {
        id: 'older-portrait',
        role: 'actor',
        billing_order: 1,
        films: {
          id: 'f-2025',
          title: '2025 Portrait Hit',
          year: 2025,
          poster_url: 'https://image.tmdb.org/t/p/w500/old.jpg',
          release_type: 'cinema',
          box_office_domestic: 500000000,
          box_office_source: 'CEAN',
        },
      },
    ];

    const sorted = sortPersonCreditsByRole(credits, 'actor');
    expect(sorted.map((c) => c.id)).toEqual([
      'cinema-lead',
      'yt-viral',
      'portrait-std',
      'yt-low',
      'older-portrait',
    ]);
  });

  it('respects explicit custom filmography rearrangement order above year sorting', () => {
    const credits = [
      { id: 'c1', film_id: 'f1', role: 'actor', billing_order: 1, films: { id: 'f1', year: 2026, poster_url: 'https://x/a.jpg' } },
      { id: 'c2', film_id: 'f2', role: 'actor', billing_order: 1, films: { id: 'f2', year: 2023, poster_url: null } },
      { id: 'c3', film_id: 'f3', role: 'actor', billing_order: 1, films: { id: 'f3', year: 2025, poster_url: 'https://x/b.jpg' } },
    ];

    const sorted = sortPersonCreditsByRole(credits, 'actor', ['f2', 'f3']);
    expect(sorted.map((c) => c.id)).toEqual(['c2', 'c3', 'c1']);
  });
});
