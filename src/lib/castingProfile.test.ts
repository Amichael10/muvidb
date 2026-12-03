import { describe, expect, it } from 'vitest';
import { EDUCATION_TRAINING_TYPES, normalizeEducationTraining } from './castingProfile';

describe('castingProfile education_training normalization', () => {
  it('supports academy, university, apprenticeship, and workshop entries cleanly', () => {
    expect(EDUCATION_TRAINING_TYPES.map((t) => t.value)).toEqual([
      'academy',
      'university',
      'apprenticeship',
      'workshop',
    ]);

    const normalized = normalizeEducationTraining([
      {
        id: 'e1',
        type: 'academy',
        institution_or_mentor: '  Kap Film & Television Academy ',
        company_id: 'comp-1',
        company_slug: 'kap-film-television-academy',
        program_or_focus: 'Screen Acting',
        year: '2023',
      },
      {
        id: 'e2',
        type: 'apprenticeship',
        institution_or_mentor: 'Mentored by Kunle Afolayan',
        program_or_focus: 'Camera & Set Discipline',
      },
      {
        type: 'university',
        institution_or_mentor: '   ', // blank -> dropped
      },
      {
        type: 'unknown_type',
        institution_or_mentor: 'Del-York Creative Academy',
      },
    ]);

    expect(normalized).toEqual([
      {
        id: 'e1',
        type: 'academy',
        institution_or_mentor: 'Kap Film & Television Academy',
        company_id: 'comp-1',
        company_slug: 'kap-film-television-academy',
        program_or_focus: 'Screen Acting',
        year: '2023',
      },
      {
        id: 'e2',
        type: 'apprenticeship',
        institution_or_mentor: 'Mentored by Kunle Afolayan',
        company_id: null,
        company_slug: null,
        program_or_focus: 'Camera & Set Discipline',
        year: null,
      },
      {
        id: 'academy-3',
        type: 'academy',
        institution_or_mentor: 'Del-York Creative Academy',
        company_id: null,
        company_slug: null,
        program_or_focus: null,
        year: null,
      },
    ]);
  });
});
