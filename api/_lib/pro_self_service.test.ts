import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  user: { id: 'pro-user-1' } as { id: string } | null,
  role: 'fan',
  accessPersonId: 'person-1' as string | null,
  person: {
    id: 'person-1',
    name: 'Nancy Peters',
    slug: 'nancy-peters',
    bio: 'Original bio',
    photo_url: 'https://cdn.muvidb.test/old.jpg',
    awards: [{ name: 'AMVCA', year: 2024, status: 'Nominee' }],
    youtube_stats: {},
  } as Record<string, any>,
  peopleSelects: [] as string[],
  creditsById: new Map<string, any>(),
  creditRequestById: new Map<string, any>(),
  contributionById: new Map<string, any>(),
  filmById: new Map<string, any>(),
  updates: [] as Array<{ table: string; patch: Record<string, unknown> }>,
  inserts: [] as Array<{ table: string; row: any }>,
  deletes: [] as Array<{ table: string; id?: unknown }>,
  upserts: [] as Array<{ table: string; row: any }>,
}));

const sendRevertedEmailMock = vi.hoisted(() => vi.fn());
const sendTelegramMock = vi.hoisted(() => vi.fn());

vi.mock('./actor_claim_email.js', () => ({
  sendActorClaimApprovedEmail: vi.fn(),
  sendProEditRevertedEmail: sendRevertedEmailMock,
}));

vi.mock('./telegram.js', () => ({
  sendTelegramMessage: sendTelegramMock,
}));

vi.mock('./supabase.js', () => {
  const makeChain = (table: string) => {
    const filters: Record<string, unknown> = {};
    let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
    let payload: any = null;

    const execute = async () => {
      if (op === 'insert') {
        state.inserts.push({ table, row: payload });
        const id = `${table}-new-${state.inserts.length}`;
        const row = { id, ...(Array.isArray(payload) ? payload[0] : payload) };
        if (table === 'credits') state.creditsById.set(id, row);
        return { data: row, error: null };
      }
      if (op === 'upsert') {
        state.upserts.push({ table, row: payload });
        return { data: payload, error: null };
      }
      if (op === 'update') {
        state.updates.push({ table, patch: payload });
        return { data: { id: filters.id || 'updated', ...payload }, error: null };
      }
      if (op === 'delete') {
        state.deletes.push({ table, id: filters.id });
        if (table === 'credits' && filters.id) {
          state.creditsById.delete(String(filters.id));
        }
        return { data: null, error: null };
      }
      if (table === 'actor_profile_access') {
        return { data: state.accessPersonId ? { person_id: state.accessPersonId } : null, error: null };
      }
      if (table === 'people') {
        return { data: state.person, error: null };
      }
      if (table === 'users') {
        return { data: { role: state.role, email: 'nancy@example.test', name: 'Nancy Peters' }, error: null };
      }
      if (table === 'credits') {
        if (filters.id) {
          return { data: state.creditsById.get(String(filters.id)) || null, error: null };
        }
        return { data: [...state.creditsById.values()], error: null };
      }
      if (table === 'films') {
        return { data: state.filmById.get(String(filters.id)) || null, error: null };
      }
      if (table === 'actor_credit_requests') {
        return { data: state.creditRequestById.get(String(filters.id)) || null, error: null };
      }
      if (table === 'contributions') {
        return { data: state.contributionById.get(String(filters.id)) || null, error: null };
      }
      return { data: null, error: null };
    };

    const chain: any = {
      select: vi.fn((cols?: string) => {
        if (table === 'people' && typeof cols === 'string') {
          state.peopleSelects.push(cols);
        }
        return chain;
      }),
      eq: vi.fn((col: string, val: unknown) => {
        filters[col] = val;
        return chain;
      }),
      neq: vi.fn(() => chain),
      ilike: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      insert: vi.fn((row: unknown) => {
        op = 'insert';
        payload = row;
        return chain;
      }),
      upsert: vi.fn((row: unknown) => {
        op = 'upsert';
        payload = row;
        return chain;
      }),
      update: vi.fn((patch: unknown) => {
        op = 'update';
        payload = patch;
        return chain;
      }),
      delete: vi.fn(() => {
        op = 'delete';
        return chain;
      }),
      single: vi.fn(execute),
      maybeSingle: vi.fn(execute),
      then: (resolve: (v: unknown) => void) => execute().then(resolve),
    };
    return chain;
  };

  return {
    supabase: {
      auth: {
        getUser: vi.fn(async () => ({ data: { user: state.user }, error: null })),
      },
      from: vi.fn(makeChain),
      rpc: vi.fn(async () => ({ data: null, error: null })),
    },
  };
});

import { handleProSelfService } from './pro_self_service.js';

function makeRes() {
  const res: any = { statusCode: 200, body: null };
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((b: unknown) => { res.body = b; return res; });
  return res;
}

describe('pro_self_service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.user = { id: 'pro-user-1' };
    state.role = 'fan';
    state.accessPersonId = 'person-1';
    state.creditsById.clear();
    state.creditRequestById.clear();
    state.contributionById.clear();
    state.filmById.clear();
    state.updates.length = 0;
    state.inserts.length = 0;
    state.deletes.length = 0;
    state.upserts.length = 0;
    state.peopleSelects.length = 0;
    state.person.youtube_stats = {};
    sendRevertedEmailMock.mockResolvedValue({ ok: true, emailId: 'mail-1' });
    sendTelegramMock.mockResolvedValue({ ok: true });
  });

  it('publishes name and photo_url immediately with a 24h previous_snapshot audit row', async () => {
    const res = makeRes();
    await handleProSelfService(
      {
        body: {
          personId: 'person-1',
          fields: {
            name: 'Nancy P. Official',
            photo_url: 'https://cdn.muvidb.test/new.jpg',
          },
        },
      } as any,
      res,
      {
        action: 'update-own-profile',
        id: '',
        note: null,
        user: state.user,
        admin: null,
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );

    expect(res.statusCode).toBe(200);
    expect(state.updates).toContainEqual({
      table: 'people',
      patch: {
        name: 'Nancy P. Official',
        photo_url: 'https://cdn.muvidb.test/new.jpg',
      },
    });
    expect(state.inserts).toContainEqual({
      table: 'contributions',
      row: expect.objectContaining({
        type: 'edit_person',
        status: 'auto_published',
        review_mode: 'auto_24h',
        previous_snapshot: {
          fields: {
            name: 'Nancy Peters',
            photo_url: 'https://cdn.muvidb.test/old.jpg',
          },
        },
      }),
    });
    expect(sendRevertedEmailMock).not.toHaveBeenCalled();
    expect(sendTelegramMock).toHaveBeenCalledTimes(1);
  });

  it('prevents removing another person credit and suppresses own removed credit', async () => {
    state.creditsById.set('credit-other', {
      id: 'credit-other',
      film_id: 'film-1',
      person_id: 'person-other',
      role: 'actor',
    });
    state.creditsById.set('credit-own', {
      id: 'credit-own',
      film_id: 'film-1',
      person_id: 'person-1',
      role: 'actor',
      character_name: 'Ada',
      billing_order: 2,
      films: { title: 'Wrong Film', year: 2012 },
    });

    const forbiddenRes = makeRes();
    await handleProSelfService(
      { body: { creditId: 'credit-other' } } as any,
      forbiddenRes,
      {
        action: 'self-remove-credit',
        id: '',
        note: null,
        user: state.user,
        admin: null,
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );
    expect(forbiddenRes.statusCode).toBe(403);

    const okRes = makeRes();
    await handleProSelfService(
      { body: { creditId: 'credit-own', reason: 'Not me' } } as any,
      okRes,
      {
        action: 'self-remove-credit',
        id: '',
        note: null,
        user: state.user,
        admin: null,
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );
    expect(okRes.statusCode).toBe(200);
    expect(state.deletes).toContainEqual({ table: 'credits', id: 'credit-own' });
    expect(state.upserts).toContainEqual({
      table: 'actor_credit_suppressions',
      row: expect.objectContaining({
        person_id: 'person-1',
        film_id: 'film-1',
        role: 'actor',
      }),
    });
    expect(state.inserts).toContainEqual({
      table: 'actor_credit_requests',
      row: expect.objectContaining({
        request_type: 'remove',
        status: 'auto_published',
        review_mode: 'auto_24h',
      }),
    });
  });

  it('reverts a live credit removal and emails the professional when admin rejects with a reason', async () => {
    state.creditRequestById.set('req-1', {
      id: 'req-1',
      person_id: 'person-1',
      submitted_by: 'pro-user-1',
      request_type: 'remove',
      status: 'auto_published',
      review_mode: 'auto_24h',
      previous_snapshot: {
        action: 'remove',
        filmTitle: 'Nine Months Till Forever',
        credit: {
          film_id: 'film-2',
          person_id: 'person-1',
          role: 'actor',
          character_name: 'Ngozi',
          billing_order: 1,
          source: 'manual',
        },
      },
    });

    const missingReasonRes = makeRes();
    await handleProSelfService(
      { body: {} } as any,
      missingReasonRes,
      {
        action: 'reject-credit',
        id: 'req-1',
        note: null,
        user: { id: 'admin-1' },
        admin: { id: 'admin-1' },
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );
    expect(missingReasonRes.statusCode).toBe(400);

    const revertRes = makeRes();
    await handleProSelfService(
      { body: {} } as any,
      revertRes,
      {
        action: 'reject-credit',
        id: 'req-1',
        note: 'Verified in official closing credits at 1:42:10.',
        user: { id: 'admin-1' },
        admin: { id: 'admin-1' },
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );

    expect(revertRes.statusCode).toBe(200);
    expect(revertRes.body.status).toBe('reverted');
    expect(revertRes.body.emailSent).toBe(true);
    expect(state.inserts).toContainEqual({
      table: 'credits',
      row: expect.objectContaining({
        film_id: 'film-2',
        person_id: 'person-1',
        role: 'actor',
        character_name: 'Ngozi',
      }),
    });
    expect(state.updates).toContainEqual({
      table: 'actor_credit_requests',
      patch: expect.objectContaining({
        status: 'reverted',
        reviewer_note: 'Verified in official closing credits at 1:42:10.',
        rejection_reason: 'Verified in official closing credits at 1:42:10.',
      }),
    });
    expect(sendRevertedEmailMock).toHaveBeenCalledWith(expect.objectContaining({
      email: 'nancy@example.test',
      personName: 'Nancy Peters',
      reason: 'Verified in official closing credits at 1:42:10.',
    }));
  });

  it('reverts an auto-published profile edit back to previous_snapshot and emails talent', async () => {
    state.contributionById.set('contrib-1', {
      id: 'contrib-1',
      type: 'edit_person',
      target_id: 'person-1',
      submitted_by: 'pro-user-1',
      status: 'auto_published',
      review_mode: 'auto_24h',
      previous_snapshot: {
        fields: {
          name: 'Nancy Peters',
        },
      },
      payload: {
        summary: 'Updated name',
      },
    });

    const res = makeRes();
    await handleProSelfService(
      { body: {} } as any,
      res,
      {
        action: 'reject-and-revert-contribution',
        id: 'contrib-1',
        note: 'Stage name must match official guild billing.',
        user: { id: 'admin-1' },
        admin: { id: 'admin-1' },
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('reverted');
    expect(state.updates).toContainEqual({
      table: 'people',
      patch: { name: 'Nancy Peters' },
    });
    expect(sendRevertedEmailMock).toHaveBeenCalledWith(expect.objectContaining({
      reason: 'Stage name must match official guild billing.',
    }));
  });

  it('adds a credit for a claimed pro profile without selecting nonexistent people columns', async () => {
    state.filmById.set('film-10', {
      id: 'film-10',
      title: 'Oga Bello Annual Ramadan Wassi',
      slug: 'oga-bello-annual-ramadan-wassi',
      year: 2025,
      poster_url: null,
    });

    const res = makeRes();
    await handleProSelfService(
      {
        body: {
          mode: 'existing',
          filmId: 'film-10',
          role: 'actor',
          characterName: 'Guest',
        },
      } as any,
      res,
      {
        action: 'self-add-credit',
        id: '',
        note: null,
        user: state.user,
        admin: null,
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(state.peopleSelects.join(',')).not.toMatch(/\b(handle|representation|casting_profile)\b/);
    expect(state.inserts).toContainEqual({
      table: 'credits',
      row: expect.objectContaining({
        film_id: 'film-10',
        person_id: 'person-1',
        role: 'actor',
        character_name: 'Guest',
      }),
    });
  });

  it('stores representation updates inside youtube_stats and logs kind=representation', async () => {
    const res = makeRes();
    const rep = { agency: 'Nollywood Talent Co', guilds: ['agn'] };
    await handleProSelfService(
      {
        body: {
          representation: rep,
        },
      } as any,
      res,
      {
        action: 'update-own-profile',
        id: '',
        note: null,
        user: state.user,
        admin: null,
        dashboardUrl: 'https://muvidb.com/pro-dashboard',
      },
    );

    expect(res.statusCode).toBe(200);
    expect(state.updates).toContainEqual({
      table: 'people',
      patch: { youtube_stats: { representation: rep } },
    });
    expect(state.inserts).toContainEqual({
      table: 'contributions',
      row: expect.objectContaining({
        payload: expect.objectContaining({
          kind: 'representation',
          summary: 'Updated representation',
        }),
      }),
    });
  });
});
