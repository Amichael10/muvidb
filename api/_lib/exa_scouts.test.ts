import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  exaSearchMock,
  hasExaKeyMock,
  generateAIContentMock,
  insertedRows,
  existingOpportunities,
  existingPlays,
  existingFilms,
} = vi.hoisted(() => ({
  exaSearchMock: vi.fn(),
  hasExaKeyMock: vi.fn(() => true),
  generateAIContentMock: vi.fn(),
  insertedRows: [] as any[],
  existingOpportunities: [] as any[],
  existingPlays: [{ id: 'play-1', title: 'Existing Lagos Play', slug: 'existing-lagos-play', year: 2026 }],
  existingFilms: [{ id: 'film-1', title: 'King of Boys', slug: 'king-of-boys', year: 2018 }],
}));

vi.mock('./exa.js', () => ({
  exaSearch: exaSearchMock,
  hasExaKey: hasExaKeyMock,
  formatExaExcerpt: (r: any, maxLen = 400) => String(r?.highlights?.[0] || r?.text || '').slice(0, maxLen),
}));

vi.mock('./ai_service.js', () => ({
  generateAIContent: generateAIContentMock,
  parseJSON: (txt: string) => JSON.parse(txt),
}));

vi.mock('./supabase.js', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'marketplace_opportunities') {
        return {
          select: () => ({
            order: () => ({
              limit: async () => ({ data: existingOpportunities, error: null }),
            }),
          }),
          insert: (payload: any) => {
            insertedRows.push(payload);
            return {
              select: () => ({
                single: async () => ({
                  data: {
                    id: `opp-${insertedRows.length}`,
                    ...payload,
                  },
                  error: null,
                }),
              }),
            };
          },
        };
      }
      if (table === 'plays') {
        return {
          select: () => ({
            limit: async () => ({ data: existingPlays, error: null }),
          }),
        };
      }
      if (table === 'films') {
        return {
          select: () => ({
            limit: async () => ({ data: existingFilms, error: null }),
          }),
        };
      }
      return {};
    },
  },
}));

import { researchEditorialFactsWithExa, scoutCastingCallsWithExa, scoutMediaWithExa } from './exa_scouts.js';

describe('api/_lib/exa_scouts (review-first invariants)', () => {
  beforeEach(() => {
    insertedRows.length = 0;
    existingOpportunities.length = 0;
    vi.clearAllMocks();
    hasExaKeyMock.mockReturnValue(true);
  });

  it('stages Exa casting calls strictly as unpublished pending_review drafts and drops uncited URLs', async () => {
    exaSearchMock.mockResolvedValue({
      results: [
        {
          url: 'https://example.org/lagos-casting-2026',
          title: 'Lagos Feature Casting Call 2026',
          publishedDate: '2026-11-20',
          text: 'Open audition in Lekki Phase 1 for Nigerian feature film.',
          highlights: ['Open audition in Lekki Phase 1 for Nigerian feature film.'],
        },
      ],
    });

    generateAIContentMock.mockResolvedValue({
      text: JSON.stringify({
        opportunities: [
          {
            title: 'Lagos Feature Casting Call',
            discipline: 'acting',
            category: 'casting_call',
            city: 'Lagos',
            country: 'Nigeria',
            description: 'Audition for lead roles in Lekki Phase 1.',
            source_url: 'https://example.org/lagos-casting-2026',
            evidence_quote: 'Open audition in Lekki Phase 1 for Nigerian feature film.',
          },
          {
            title: 'Hallucinated Uncited Grant',
            discipline: 'grant',
            category: 'grant',
            source_url: 'https://not-in-exa.example.com/fake',
            evidence_quote: 'Made up quote',
          },
        ],
      }),
    });

    const result = await scoutCastingCallsWithExa({ query: 'Lagos casting', userId: 'admin-1' });

    expect(result.insertedCount).toBe(1);
    expect(insertedRows).toHaveLength(1);
    expect(insertedRows[0]).toMatchObject({
      status: 'draft',
      moderation_status: 'pending_review',
      source_type: 'external',
      source_platform: 'exa',
      is_verified: false,
      published_at: null,
      source_url: 'https://example.org/lagos-casting-2026',
    });
    expect(insertedRows[0].original_text).toContain('Open audition in Lekki Phase 1');
  });

  it('scouts stage plays without DB writes and flags existing MuviDB titles', async () => {
    exaSearchMock.mockResolvedValue({
      results: [
        {
          url: 'https://theatre.ng/existing-lagos-play',
          title: 'Existing Lagos Play Returns',
          publishedDate: '2026-12-01',
          text: 'Showing at Terra Kulture this December.',
          highlights: ['Showing at Terra Kulture this December.'],
        },
        {
          url: 'https://theatre.ng/brand-new-play',
          title: 'New Abuja Play 2026',
          publishedDate: '2026-12-02',
          text: 'Premieres at Transcorp Hilton.',
          highlights: ['Premieres at Transcorp Hilton.'],
        },
      ],
    });

    generateAIContentMock.mockResolvedValue({
      text: JSON.stringify({
        items: [
          {
            title: 'Existing Lagos Play',
            venue: 'Terra Kulture',
            city: 'Lagos',
            year: 2026,
            source_url: 'https://theatre.ng/existing-lagos-play',
            evidence_quote: 'Showing at Terra Kulture this December.',
          },
          {
            title: 'New Abuja Play',
            venue: 'Transcorp Hilton',
            city: 'Abuja',
            year: 2026,
            source_url: 'https://theatre.ng/brand-new-play',
            evidence_quote: 'Premieres at Transcorp Hilton.',
          },
        ],
      }),
    });

    const result = await scoutMediaWithExa({ focus: 'plays' });

    expect(insertedRows).toHaveLength(0);
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]?.alreadyInDb).toBe(true);
    expect(result.candidates[1]?.alreadyInDb).toBe(false);
  });

  it('returns cited editorial facts strictly matching retrieved Exa URLs', async () => {
    exaSearchMock.mockResolvedValue({
      results: [
        {
          url: 'https://press.ng/nollywood-report',
          title: 'Nigerian Box Office Report',
          publishedDate: '2026-11-30',
          text: 'Box office grew 22% YoY in 2026.',
          highlights: ['Box office grew 22% YoY in 2026.'],
        },
      ],
    });

    generateAIContentMock.mockResolvedValue({
      text: JSON.stringify({
        facts: [
          {
            claim: 'Nigerian box office revenue grew 22% year-over-year in 2026.',
            quote: 'Box office grew 22% YoY in 2026.',
            source_url: 'https://press.ng/nollywood-report',
          },
          {
            claim: 'Uncited claim that must be filtered.',
            source_url: 'https://ungrounded.example/claim',
          },
        ],
      }),
    });

    const res = await researchEditorialFactsWithExa({ topic: 'Nigerian box office 2026' });
    expect(res.facts).toHaveLength(1);
    expect(res.facts[0].sourceUrl).toBe('https://press.ng/nollywood-report');
  });
});
