import { describe, it, expect } from 'vitest';
import {
  JOURNAL_ANGLES,
  pickNextAngle,
  pickNextCategory,
  slugifyTitle,
  formatNaira,
  buildJournalPrompt,
} from './journal_generator';

describe('journal_generator', () => {
  it('avoids recently used angle keys when rotating editorial voice', () => {
    const recent = JOURNAL_ANGLES.slice(0, 5).map((a) => a.key);
    for (let i = 0; i < 20; i++) {
      const picked = pickNextAngle(recent, () => (i % 3) / 3);
      expect(recent).not.toContain(picked.key);
    }
  });

  it('rotates category away from the most recent post', () => {
    const monday = new Date('2026-12-21T09:00:00Z'); // Monday -> box_office
    expect(pickNextCategory([], monday)).toBe('box_office');
    expect(pickNextCategory(['box_office'], monday)).toBe('streaming');
  });

  it('slugifies headlines cleanly with optional suffix', () => {
    expect(slugifyTitle("Why Lagos's December Box Office Feels Like a Derby!")).toBe(
      'why-lagoss-december-box-office-feels-like-a-derby'
    );
    expect(slugifyTitle('A Fresh Look at Nollywood', 'abc123')).toBe(
      'a-fresh-look-at-nollywood-abc123'
    );
  });

  it('formats Nigerian Naira figures accurately', () => {
    expect(formatNaira(1_250_000_000)).toBe('₦1.25B');
    expect(formatNaira(45_600_000)).toBe('₦45.6M');
    expect(formatNaira(850_000)).toBe('₦850,000');
    expect(formatNaira(0)).toBe('');
  });

  it('builds a non-templated prompt with recent titles, analogy rule, and internal links', () => {
    const angle = JOURNAL_ANGLES[0];
    const prompt = buildJournalPrompt({
      angle,
      recentTitles: ['Previous Headline One', 'Previous Headline Two'],
      factPack: {
        category: 'box_office',
        topicLabel: 'Nigerian Box Office',
        dateLabel: '19 December 2026',
        coverImageUrl: null,
        facts: { titles: [{ title: 'Test Film', domestic_gross: '₦12.4M' }] },
        entities: [],
        internalLinks: [
          { label: 'Test Film', path: '/films/test-film' },
          { label: 'MuviDB Box Office', path: '/box-office' },
        ],
      },
    });

    expect(prompt).toContain(angle.label);
    expect(prompt).toContain(angle.analogyPrompt);
    expect(prompt).toContain('Previous Headline One');
    expect(prompt).toContain('[Test Film](/films/test-film)');
    expect(prompt).toContain('Do NOT use cookie-cutter headings');
  });
});
