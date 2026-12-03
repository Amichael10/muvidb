import { describe, expect, it } from 'vitest';
import {
  PLATFORM_CAPTION_LIMITS,
  buildVariantContent,
  renderFullCaption,
  toHashtag,
  truncateAtWord,
} from './caption-builder';
import { buildActorSpotlightSnapshot, buildUpcomingMovieSnapshot, formatWatchAvailability } from './snapshots';
import { SOCIAL_PLATFORMS } from '../domain/platform-types';

const CAPTURED_AT = '2026-07-30T21:00:00.000Z';

it('quotes Instagram @handles as "Name @handle" on Instagram and uses names only when missing or on other platforms', () => {
  const snapshot = buildUpcomingMovieSnapshot({ capturedAt: CAPTURED_AT,
    film: { id: 'film', title: 'Example', synopsis: 'Two sisters return home to settle an inheritance.', youtube_watch_url: 'https://youtube.com/watch?v=abc' },
    credits: [
      { role: 'actor', people: { id: 'one', name: 'Godspower Nwogwugwu', instagram_url: 'https://instagram.com/geepay', tiktok_url: 'https://www.tiktok.com/@actor.tt' } },
      { role: 'actor', people: { id: 'no-ig', name: 'Adaeze Okonkwo' } },
      { role: 'director', people: { id: 'two', name: 'Director Two' } },
    ],
  });
  const instagram = buildVariantContent({ snapshot, platform: 'instagram' }).caption;
  const tiktok = buildVariantContent({ snapshot, platform: 'tiktok' }).caption;
  const facebook = buildVariantContent({ snapshot, platform: 'facebook' }).caption;
  expect(instagram).toContain('Godspower Nwogwugwu @geepay');
  expect(instagram).toContain('Adaeze Okonkwo');
  expect(instagram).not.toContain('Adaeze Okonkwo @');
  expect(tiktok).toContain('Godspower Nwogwugwu');
  expect(tiktok).not.toContain('@geepay');
  expect(tiktok).not.toContain('@actor.ig');
  expect(facebook).toContain('Godspower Nwogwugwu');
  expect(facebook).not.toContain('@geepay');
  expect(instagram).toContain('Director Two');
  expect(instagram).toContain('inheritance');
});

const actorSnapshot = buildActorSpotlightSnapshot({
  capturedAt: CAPTURED_AT,
  person: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Adésúwà Etomi',
    slug: 'adesuwa-etomi',
    photo_url: 'https://cdn.example/p.jpg',
    nationality: 'Nigerian',
    known_for_department: 'Acting',
    bio: 'An award-winning actress.',
  },
  credits: [
    { character_name: 'Ada', films: { id: 'f1', title: 'King of Boys', slug: 'king-of-boys', year: 2018 } },
    { character_name: null, films: { id: 'f2', title: 'The Wedding Party', slug: 'twp', release_date: '2016-12-16' } },
  ],
});

const movieSnapshot = buildUpcomingMovieSnapshot({
  capturedAt: CAPTURED_AT,
  film: {
    id: '22222222-2222-4222-8222-222222222222',
    title: 'Jagun Jagun',
    slug: 'jagun-jagun',
    poster_url: 'https://cdn.example/poster.jpg',
    release_date: '2026-09-01',
    tagline: 'A warrior never kneels.',
    genres: ['Action', 'Drama'],
    coming_soon: true,
    is_published: true,
  },
  credits: [{ character_name: 'Ogundiji', people: { id: 'p1', name: 'Femi Adebayo' } }],
});

describe('toHashtag', () => {
  it('folds accents rather than splitting the word', () => {
    expect(toHashtag('Adésúwà Etomi')).toBe('AdesuwaEtomi');
  });

  it('strips punctuation and pascal-cases', () => {
    expect(toHashtag('the wedding party!')).toBe('TheWeddingParty');
  });

  it('rejects tags that would start with a digit', () => {
    expect(toHashtag('93 Days')).toBeNull();
  });

  it('rejects empty and symbol-only input', () => {
    expect(toHashtag('   ')).toBeNull();
    expect(toHashtag('!!!')).toBeNull();
  });
});

describe('truncateAtWord', () => {
  it('leaves short strings untouched', () => {
    expect(truncateAtWord('short', 20)).toBe('short');
  });

  it('never exceeds the limit', () => {
    const out = truncateAtWord('a'.repeat(50), 10);
    expect(out.length).toBeLessThanOrEqual(10);
  });

  it('breaks on a word boundary and trims trailing punctuation', () => {
    expect(truncateAtWord('the quick brown fox jumps', 16)).toBe('the quick brown…');
  });
});

describe('buildVariantContent', () => {
  it('builds an actor spotlight caption from the snapshot', () => {
    const content = buildVariantContent({ snapshot: actorSnapshot, platform: 'instagram' });
    expect(content.caption).toContain('Star Spotlight: Adésúwà Etomi 🌟');
    expect(content.caption).toContain('King of Boys and The Wedding Party');
    expect(content.caption).toContain('What is your favorite Adésúwà Etomi movie of all time?');
    expect(content.hashtags).toContain('MuviDB');
    expect(content.hashtags).toContain('AdesuwaEtomi');
  });

  it('builds an upcoming movie caption with cast and tagline', () => {
    const content = buildVariantContent({ snapshot: movieSnapshot, platform: 'instagram' });
    expect(content.caption).toContain('New Look at Jagun Jagun (2026) 🎬');
    expect(content.caption).toContain('A warrior never kneels.');
    expect(content.caption).toContain('Starring:\nFemi Adebayo');
    expect(content.caption).toContain('Are you adding this to your watchlist?');
    expect(content.hashtags).toContain('ComingSoon');
  });

  it('names the YouTube channel and includes cast and crew with Instagram @handles when available', () => {
    const snapshot = buildUpcomingMovieSnapshot({
      capturedAt: CAPTURED_AT,
      film: {
        id: 'yt-film',
        title: 'Direct Release',
        youtube_watch_url: 'https://youtube.com/watch?v=abc',
        youtube_channel_name: 'Example Pictures',
      },
      credits: [
        { role: 'actor', people: { id: 'a1', name: 'Actor One', instagram_url: 'https://instagram.com/actor.one' } },
        { role: 'director', people: { id: 'd1', name: 'Director One', instagram_url: 'https://instagram.com/director.one' } },
      ],
    });
    const content = buildVariantContent({ snapshot, platform: 'instagram' });

    expect(content.caption).toContain('Watch on YouTube via Example Pictures');
    expect(content.caption).toContain('Starring:\nActor One @actor.one');
    expect(content.caption).toContain('Crew:\ndirector — Director One @director.one');
  });

  it('uses the verified streaming destination before a stale YouTube URL', () => {
    expect(formatWatchAvailability({
      release_type: 'nollistream',
      streaming_links: { nollistream: 'https://nollistream.com/watch/downhill' },
      youtube_watch_url: 'https://youtube.com/watch?v=stale',
    })).toContain('NolliStream');

    expect(formatWatchAvailability({
      release_type: 'nollistream',
      streaming_links: { nollistream: 'https://nollistream.com/watch/downhill' },
      youtube_watch_url: 'https://youtube.com/watch?v=stale',
    })).not.toContain('YouTube');
  });

  it('only sets a title for TikTok', () => {
    expect(buildVariantContent({ snapshot: movieSnapshot, platform: 'tiktok' }).title).toBe('Jagun Jagun');
    expect(buildVariantContent({ snapshot: movieSnapshot, platform: 'instagram' }).title).toBeNull();
  });

  it('keeps the rendered caption within every platform limit', () => {
    const longSnapshot = buildUpcomingMovieSnapshot({
      capturedAt: CAPTURED_AT,
      film: {
        id: '33333333-3333-4333-8333-333333333333',
        title: 'A Very Long Film',
        tagline: 'word '.repeat(400),
        genres: ['Action', 'Drama', 'Thriller', 'Romance'],
        coming_soon: true,
      },
      credits: [],
    });

    for (const platform of SOCIAL_PLATFORMS) {
      const content = buildVariantContent({ snapshot: longSnapshot, platform });
      expect(renderFullCaption(content).length).toBeLessThanOrEqual(PLATFORM_CAPTION_LIMITS[platform].captionLimit);
    }
  });

  it('preserves the hashtag block when the body is truncated', () => {
    const content = buildVariantContent({
      snapshot: buildUpcomingMovieSnapshot({
        capturedAt: CAPTURED_AT,
        film: { id: 'f', title: 'Threads Test', tagline: 'word '.repeat(300), genres: ['Action'], coming_soon: true },
        credits: [],
      }),
      platform: 'threads',
    });

    expect(content.hashtags.length).toBeGreaterThan(0);
    expect(renderFullCaption(content)).toContain(`#${content.hashtags[0]}`);
  });

  it('respects each platform hashtag ceiling', () => {
    for (const platform of SOCIAL_PLATFORMS) {
      const content = buildVariantContent({ snapshot: movieSnapshot, platform });
      expect(content.hashtags.length).toBeLessThanOrEqual(PLATFORM_CAPTION_LIMITS[platform].hashtagLimit);
    }
  });

  it('does not repeat a hashtag', () => {
    const content = buildVariantContent({ snapshot: actorSnapshot, platform: 'instagram' });
    const lowered = content.hashtags.map(tag => tag.toLowerCase());
    expect(new Set(lowered).size).toBe(lowered.length);
  });
});
