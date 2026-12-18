import { describe, it, expect, vi } from 'vitest';
import {
  extractInstagramHandle,
  honorificFromGender,
  industryLabelFromNationality,
  evaluateOutreachEligibility,
} from './outreach_generator';

vi.mock('./ai_service.js', () => ({
  generateAIContent: vi.fn().mockResolvedValue({
    text: 'Good day Ma,\n\nGreetings from all of us at MuviDB. We hope you\'re doing well.\n\nWe genuinely appreciate your contributions to Nollywood and African cinema featuring credits including The Bride Price.\n\nWhenever you have a moment, we\'d love to invite you to review your credits and claim your profile here: https://muvidb.com/people/shammah-agah\n\nWarm regards,\nTeam MuviDB',
  }),
}));

describe('outreach_generator', () => {
  it('extracts clean instagram handles from diverse URLs and raw strings', () => {
    expect(extractInstagramHandle('https://www.instagram.com/shammugah/')).toBe('@shammugah');
    expect(extractInstagramHandle('https://instagram.com/king_ybmm?igshid=123')).toBe('@king_ybmm');
    expect(extractInstagramHandle('http://instagram.com/realleoewuzie/?hl=en')).toBe('@realleoewuzie');
    expect(extractInstagramHandle('@sonnymcdon')).toBe('@sonnymcdon');
    expect(extractInstagramHandle('sonnymcdon')).toBe('@sonnymcdon');
    expect(extractInstagramHandle('')).toBe('');
  });

  it('resolves respectful Sir/Ma honorifics and industry labels', () => {
    expect(honorificFromGender('Male')).toBe('Sir');
    expect(honorificFromGender('female')).toBe('Ma');
    expect(honorificFromGender(null)).toBe('Sir/Ma');
    expect(honorificFromGender('Prefer not to say')).toBe('Sir/Ma');
    expect(industryLabelFromNationality('Nigerian')).toBe('Nollywood');
    expect(industryLabelFromNationality('Ghanaian')).toBe('Ghanaian');
  });

  it('generates personalized pitch with respectful greeting and profile link', async () => {
    const { generatePersonalizedPitch } = await import('./outreach_generator');
    const pitch = await generatePersonalizedPitch({
      name: 'Shammah Agah',
      gender: 'Female',
      department: 'Actor',
      highlightFilms: ['The Bride Price', 'Blood Sister'],
      profileUrl: 'https://muvidb.com/people/shammah-agah',
      claimUrl: 'https://muvidb.com/claim/shammah-agah',
    });

    expect(pitch).toBeDefined();
    expect(pitch.length).toBeGreaterThan(30);
    expect(pitch).toContain('Good day Ma,');
    expect(pitch).toContain('https://muvidb.com/people/shammah-agah');
  });

  it('filters out one-timers, honorific academics/doctors, and non-film primary professions', () => {
    expect(
      evaluateOutreachEligibility({
        name: 'Kafayat Oluwatoyin Shafau',
        bio: 'Kafayat Oluwatoyin Shafau, popularly known as Kaffy, is a Nigerian dancer, choreographer, dance instructor and fitness coach.',
        known_for_department: 'Acting',
        film_count: 1,
      }),
    ).toEqual({ eligible: false, reason: 'Only 1 film credit(s); minimum is 2' });

    expect(
      evaluateOutreachEligibility({
        name: 'Kaffy Dance',
        bio: 'Kaffy is a Nigerian dancer, choreographer and Guinness World Record holder.',
        known_for_department: 'Acting',
        film_count: 2,
      }),
    ).toEqual({ eligible: false, reason: 'Lead bio describes a non-film profession' });

    expect(
      evaluateOutreachEligibility({
        name: 'Prof. Wole Example',
        bio: 'Professor of dramatic literature with two guest appearances.',
        known_for_department: 'Acting',
        film_count: 2,
      }),
    ).toEqual({ eligible: false, reason: 'Honorific title with fewer than 5 film credits' });

    expect(
      evaluateOutreachEligibility({
        name: 'Bimbo Ademoye',
        bio: 'Bimbo Ademoye is a Nigerian actress known for Anikulapo and Jagun Jagun.',
        known_for_department: 'Acting',
        film_count: 4,
      }),
    ).toEqual({ eligible: true });
  });
});
