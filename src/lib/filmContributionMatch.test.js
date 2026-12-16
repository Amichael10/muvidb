import { describe, expect, it, vi } from 'vitest';
import {
  defaultCreditRole,
  enrichFilmsWithCredits,
  parseFilmTitleList,
} from './filmContributionMatch';

vi.mock('./supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        in: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(async () => ({
              data: [
                { film_id: 'f1', role: 'director', billing_order: 1, people: { name: 'Kunle Afolayan' } },
                { film_id: 'f1', role: 'actor', billing_order: 2, people: { name: 'Gabriel Afolayan' } },
                { film_id: 'f2', role: 'actor', billing_order: 1, people: { name: 'Femi Adebayo' } },
              ],
            })),
          })),
        })),
      })),
    })),
  },
}));

describe('filmContributionMatch', () => {
  it('parses comma, semicolon, and newline separated titles cleanly without duplicates', () => {
    expect(
      parseFilmTitleList('Chasing Shadows, chasing shadows;\nHouse of Ga\'a\n')
    ).toEqual(['Chasing Shadows', "House of Ga'a"]);
  });

  it('maps department strings to canonical credit roles', () => {
    expect(defaultCreditRole('Directing')).toBe('director');
    expect(defaultCreditRole('Executive Producer')).toBe('producer');
    expect(defaultCreditRole('Screenplay / Writer')).toBe('writer');
    expect(defaultCreditRole('Cinematographer')).toBe('cinematographer');
    expect(defaultCreditRole('Acting')).toBe('actor');
  });

  it('enriches same-title film candidates with director and top cast context', async () => {
    const out = await enrichFilmsWithCredits([
      { id: 'f1', title: 'Chasing Shadows', year: 2024 },
      { id: 'f2', title: 'Chasing Shadows', year: 2019 },
    ]);

    expect(out[0].directors).toEqual(['Kunle Afolayan']);
    expect(out[0].topCast).toEqual(['Gabriel Afolayan']);
    expect(out[1].directors).toEqual([]);
    expect(out[1].topCast).toEqual(['Femi Adebayo']);
  });
});
