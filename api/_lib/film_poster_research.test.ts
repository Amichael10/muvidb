import { describe, expect, it } from 'vitest';
import {
  detectImagePlatform,
  formatDomainLabel,
  inferSuggestedSlot,
  normalizePosterCandidateUrl,
  slugifyFilmTitle,
} from './film_poster_research.js';

describe('film_poster_research helpers', () => {
  it('upgrades cropped IMDb image URLs to UX1000 and rejects icons/lookaside shells', () => {
    expect(
      normalizePosterCandidateUrl(
        'https://m.media-amazon.com/images/M/MV5BM2Y3NzBhOGUtYzE5Yi00MjE3LThiN2EtNDhiMmZkNDU1YjNkXkEyXkFqcGc@._V1_QL75_UY281_CR18,0,190,281_.jpg',
      ),
    ).toBe(
      'https://m.media-amazon.com/images/M/MV5BM2Y3NzBhOGUtYzE5Yi00MjE3LThiN2EtNDhiMmZkNDU1YjNkXkEyXkFqcGc@._V1_FMjpg_UX1000_.jpg',
    );

    expect(
      normalizePosterCandidateUrl(
        'https://lookaside.instagram.com/seo/google_widget/crawler/?media_id=12345',
      ),
    ).toBeNull();

    expect(normalizePosterCandidateUrl('https://nollywire.com/brand/nollywire-person-placeholder.svg')).toBeNull();
    expect(normalizePosterCandidateUrl('ftp://invalid.example.com/poster.jpg')).toBeNull();
  });

  it('detects source platform cleanly across Instagram, Facebook, TMDB, IMDb, and Web', () => {
    expect(detectImagePlatform('https://scontent.cdninstagram.com/v/p123.jpg')).toBe('instagram');
    expect(detectImagePlatform('https://example.com/img.jpg', 'https://www.instagram.com/p/ABC/')).toBe('instagram');
    expect(detectImagePlatform('https://scontent.fbcdn.net/v/p456.jpg')).toBe('facebook');
    expect(detectImagePlatform('https://image.tmdb.org/t/p/w780/abc.jpg')).toBe('tmdb');
    expect(detectImagePlatform('https://m.media-amazon.com/images/M/abc.jpg')).toBe('imdb');
    expect(detectImagePlatform('https://img.goldposter.com/poster.jpg', 'https://www.goldposter.com/1/')).toBe('web');
  });

  it('infers poster vs backdrop slot from dimensions or URL hints', () => {
    expect(inferSuggestedSlot(800, 1200)).toBe('poster');
    expect(inferSuggestedSlot(1080, 1350)).toBe('poster');
    expect(inferSuggestedSlot(1280, 720)).toBe('backdrop');
    expect(inferSuggestedSlot(null, null, 'https://example.com/webbanners/hero-landscape.jpg')).toBe('backdrop');
    expect(inferSuggestedSlot(null, null, 'https://example.com/poster.jpg')).toBe('poster');
  });

  it('formats domain labels and slugs predictably', () => {
    expect(formatDomainLabel('https://www.goldposter.com/movie/123')).toBe('GoldPoster');
    expect(formatDomainLabel('https://thenollywoodreporter.com/film/test')).toBe('Nollywood Reporter');
    expect(slugifyFilmTitle('Àrìnfesèsí: A Day of Misfortune')).toBe('arinfesesi-a-day-of-misfortune');
  });
});
