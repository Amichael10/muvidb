import { describe, expect, it, vi } from 'vitest';

vi.mock('./plays', () => ({
  fetchPersonStageCredits: vi.fn(async () => []),
}));

import {
  DEFAULT_OUTREACH_TEMPLATE,
  SPOTLIGHT_OPT_OUT_TAG,
  applySpotlightNoteFlag,
  buildInstantOutreachCommand,
  fillOutreachTemplate,
  honorificFromPerson,
  industryLabelFromPerson,
  isSpotlightAttached,
  parseInstagramHandle,
} from './outreach';

describe('outreach helpers', () => {
  it('parses Instagram handles from handles and profile URLs cleanly', () => {
    expect(parseInstagramHandle('@bimboademoye')).toBe('bimboademoye');
    expect(parseInstagramHandle('https://www.instagram.com/lateefadedimeji/?hl=en')).toBe('lateefadedimeji');
    expect(parseInstagramHandle('https://instagram.com/reel/abc')).toBeNull();
  });

  it('toggles and detects Spotlight attachment flag inside notes', () => {
    expect(isSpotlightAttached('')).toBe(true);
    expect(isSpotlightAttached('Instant Send')).toBe(true);
    const disabled = applySpotlightNoteFlag('Instant Send', false);
    expect(disabled).toContain(SPOTLIGHT_OPT_OUT_TAG);
    expect(isSpotlightAttached(disabled)).toBe(false);
    const reEnabled = applySpotlightNoteFlag(disabled, true);
    expect(reEnabled).toBe('Instant Send');
    expect(isSpotlightAttached(reEnabled)).toBe(true);
  });

  it('builds Instant Send npx commands with or without --no-spotlight', () => {
    expect(
      buildInstantOutreachCommand({
        person: { id: 'p-1', slug: 'bimbo-ademoye', instagram_url: 'https://instagram.com/bimboademoye' },
        handle: '@bimboademoye',
        attachSpotlight: true,
      }),
    ).toBe('npx tsx scripts/instagram_outreach_worker.ts --person "bimbo-ademoye"');

    expect(
      buildInstantOutreachCommand({
        person: { id: 'p-2' },
        handle: '@actor_handle',
        attachSpotlight: false,
      }),
    ).toBe('npx tsx scripts/instagram_outreach_worker.ts --person "p-2" --no-spotlight');
  });

  it('fills outreach pitch placeholders with honorific, name, claim URL, and IG handle', () => {
    expect(honorificFromPerson({ gender: 'Male' })).toBe('Sir');
    expect(honorificFromPerson({ gender: 'Female' })).toBe('Ma');
    expect(honorificFromPerson({ gender: null })).toBe('Sir/Ma');

    const femaleOut = fillOutreachTemplate(DEFAULT_OUTREACH_TEMPLATE, {
      name: 'Bimbo Ademoye',
      gender: 'Female',
      slug: 'bimbo-ademoye',
      instagram_url: 'https://instagram.com/bimboademoye',
    });
    expect(femaleOut.startsWith('Good day Ma,')).toBe(true);
    expect(femaleOut).toContain('https://muvidb.com/people/bimbo-ademoye');

    const unknownOut = fillOutreachTemplate(DEFAULT_OUTREACH_TEMPLATE, {
      name: 'New Filmmaker',
      slug: 'new-filmmaker',
    });
    expect(unknownOut.startsWith('Good day Sir/Ma,')).toBe(true);
    expect(unknownOut).toContain('Nollywood and African cinema');

    expect(industryLabelFromPerson({ nationality: 'Nigerian' })).toBe('Nollywood');
    expect(industryLabelFromPerson({ nationality: 'Ghanaian' })).toBe('Ghanaian');
    const ghanaOut = fillOutreachTemplate(DEFAULT_OUTREACH_TEMPLATE, {
      name: 'Vanita Ayirebi',
      gender: 'Female',
      nationality: 'Ghanaian',
      slug: 'vanita-ayirebi',
    });
    expect(ghanaOut.startsWith('Good day Ma,')).toBe(true);
    expect(ghanaOut).toContain('Ghanaian and African cinema');
    expect(ghanaOut).not.toContain('Nollywood');

    const out = fillOutreachTemplate('Hi {first_name} ({name}) {claim_url} {instagram}', {
      name: 'Bimbo Ademoye',
      slug: 'bimbo-ademoye',
      instagram_url: 'https://instagram.com/bimboademoye',
    });
    expect(out).toBe(
      'Hi Bimbo (Bimbo Ademoye) https://muvidb.com/claim?person=bimbo-ademoye @bimboademoye',
    );
  });
});
