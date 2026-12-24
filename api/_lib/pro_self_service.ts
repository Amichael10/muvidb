import type { VercelRequest, VercelResponse } from '@vercel/node';
import { supabase } from './supabase.js';
import { sendTelegramMessage } from './telegram.js';
import { sendProEditRevertedEmail } from './actor_claim_email.js';

const REVIEW_WINDOW_MS = 24 * 60 * 60 * 1000;

export const SELF_SERVICE_PROFILE_FIELDS = [
  'name',
  'photo_url',
  'bio',
  'known_for_department',
  'nationality',
  'birthplace',
  'date_of_birth',
  'instagram_url',
  'twitter_url',
  'tiktok_url',
  'facebook_url',
  'youtube_channel_id',
  'youtube_handle',
  'show_in_talents',
  'awards',
] as const;

const SELF_ACTIONS = new Set([
  'update-own-profile',
  'self-save-awards',
  'self-add-credit',
  'self-edit-credit',
  'self-remove-credit',
  'self-stage-credit',
  'confirm-contribution-audit',
  'reject-and-revert-contribution',
  'approve-credit',
  'reject-credit',
]);

export function isProSelfServiceAction(action: string): boolean {
  return SELF_ACTIONS.has(action);
}

function reviewWindowTimestamps(now = new Date()) {
  const autoPublishedAt = now.toISOString();
  const reviewDeadlineAt = new Date(now.getTime() + REVIEW_WINDOW_MS).toISOString();
  return { autoPublishedAt, reviewDeadlineAt };
}

function slugify(value: string, year?: number | null): string {
  const base = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'entry';
  const suffix = Math.random().toString(36).slice(2, 6);
  return year ? `${base}-${year}-${suffix}` : `${base}-${suffix}`;
}

function normalizeRole(raw: unknown): string {
  const clean = String(raw || 'actor').trim().toLowerCase();
  return clean || 'actor';
}

function parseYear(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 1900 && num <= 2100 ? Math.trunc(num) : null;
}

function parseBilling(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : null;
}

function parseCountries(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((c) => String(c || '').trim()).filter(Boolean);
  }
  return String(raw || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
}

async function resolveClaimedPerson(userId: string, requestedPersonId?: string | null) {
  const { data: access } = await supabase
    .from('actor_profile_access')
    .select('person_id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let personId: string | null = access?.person_id || null;
  if (!personId) {
    const { data: claimed } = await supabase
      .from('people')
      .select('id')
      .eq('claimed_by', userId)
      .limit(1)
      .maybeSingle();
    personId = claimed?.id || null;
  }

  if (!personId) return null;
  if (requestedPersonId && String(requestedPersonId) !== personId) {
    return 'mismatch' as const;
  }

  const { data: person, error } = await supabase
    .from('people')
    .select('id,name,slug,bio,photo_url,known_for_department,nationality,birthplace,date_of_birth,instagram_url,twitter_url,tiktok_url,facebook_url,youtube_channel_id,youtube_handle,show_in_talents,awards,youtube_stats,claimed_by')
    .eq('id', personId)
    .single();
  if (error || !person) return null;
  return person;
}

async function recomputePersonFilmCount(personId: string) {
  const { data: rows } = await supabase
    .from('credits')
    .select('film_id')
    .eq('person_id', personId);
  const distinctFilms = new Set((rows || []).map((r: any) => r.film_id).filter(Boolean));
  await supabase.from('people').update({ film_count: distinctFilms.size }).eq('id', personId);
}

async function notifyTelegramAudit(lines: string[]) {
  try {
    await sendTelegramMessage(lines.filter(Boolean).join('\n'));
  } catch (err) {
    console.warn('Telegram audit alert failed (non-blocking):', err);
  }
}

function escapeTelegram(value: unknown): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeProfilePatch(body: Record<string, any>): { patch: Record<string, any>; error?: string } {
  const rawFields = body?.fields && typeof body.fields === 'object' ? body.fields : body;
  const patch: Record<string, any> = {};
  for (const field of SELF_SERVICE_PROFILE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(rawFields || {}, field)) continue;
    const val = rawFields[field];
    if (field === 'name') {
      const cleanName = typeof val === 'string' ? val.trim() : '';
      if (!cleanName) return { patch: {}, error: 'Name cannot be empty' };
      patch.name = cleanName;
    } else if (field === 'date_of_birth') {
      patch[field] = val || null;
    } else if (field === 'show_in_talents') {
      patch[field] = Boolean(val);
    } else if (field === 'youtube_channel_id' || field === 'youtube_handle' || field === 'photo_url') {
      patch[field] = typeof val === 'string' ? (val.trim() || null) : null;
    } else if (field === 'awards') {
      patch[field] = val ?? null;
    } else if (typeof val === 'string') {
      patch[field] = val.trim();
    } else {
      patch[field] = val ?? null;
    }
  }
  return { patch };
}

function valueEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

async function handleProfileSelfEdit(
  user: { id: string },
  body: Record<string, any>,
  kindOverride?: 'awards' | 'representation' | 'profile',
) {
  const person = await resolveClaimedPerson(user.id, body?.personId || null);
  if (person === 'mismatch') return { status: 403, body: { error: 'Forbidden for this profile' } };
  if (!person) return { status: 403, body: { error: 'No active verified profile found for user' } };

  const rawAliases = body?.aliases;
  const hasAliases = Array.isArray(rawAliases);

  let patch: Record<string, any> = {};
  let hasRepresentationUpdate = false;
  if (kindOverride === 'awards') {
    if (!Array.isArray(body?.awards)) return { status: 400, body: { error: 'awards array is required' } };
    patch = { awards: body.awards };
  } else {
    const normalized = normalizeProfilePatch(body);
    if (normalized.error) return { status: 400, body: { error: normalized.error } };
    patch = normalized.patch;

    const rawFields = body?.fields && typeof body.fields === 'object' ? body.fields : body;
    if (Object.prototype.hasOwnProperty.call(rawFields || {}, 'representation')) {
      const currentYtStats = person.youtube_stats && typeof person.youtube_stats === 'object'
        ? { ...(person.youtube_stats as Record<string, any>) }
        : {};
      patch.youtube_stats = {
        ...currentYtStats,
        representation: rawFields.representation ?? null,
      };
      hasRepresentationUpdate = true;
    }
  }

  // Only include fields that genuinely changed so snapshot & audit remain exact.
  const changedPatch: Record<string, any> = {};
  const prevFields: Record<string, any> = {};
  for (const [k, nextVal] of Object.entries(patch)) {
    const prevVal = (person as any)[k];
    if (!valueEqual(prevVal, nextVal)) {
      changedPatch[k] = nextVal;
      prevFields[k] = prevVal ?? null;
    }
  }

  let prevAliases: string[] | undefined;
  let cleanedAliases: string[] = [];
  let aliasesUpdated = false;
  if (hasAliases) {
    cleanedAliases = [...new Set(rawAliases.map((a: unknown) => String(a || '').trim()).filter(Boolean))].slice(0, 10);
    const { data: existingAliasRows } = await supabase
      .from('person_aliases')
      .select('alias')
      .eq('person_id', person.id);
    const currentAliases = (existingAliasRows || []).map((r: any) => String(r.alias || '').trim()).filter(Boolean);
    if (!valueEqual(currentAliases, cleanedAliases)) {
      prevAliases = currentAliases;
      aliasesUpdated = true;
    }
  }

  if (!Object.keys(changedPatch).length && !aliasesUpdated) {
    return { status: 200, body: { ok: true, updated: [], aliasesUpdated: false } };
  }

  if (Object.keys(changedPatch).length > 0) {
    const { error: updateErr } = await supabase.from('people').update(changedPatch).eq('id', person.id);
    if (updateErr) throw updateErr;
  }

  if (aliasesUpdated) {
    await supabase.from('person_aliases').delete().eq('person_id', person.id);
    if (cleanedAliases.length > 0) {
      await supabase.from('person_aliases').insert(
        cleanedAliases.map((alias) => ({ person_id: person.id, alias })),
      );
    }
  }

  const changedKeys = [...Object.keys(changedPatch), ...(aliasesUpdated ? ['aliases'] : [])];
  const displayChangedKeys = changedKeys.map((k) => (k === 'youtube_stats' && hasRepresentationUpdate ? 'representation' : k));
  const inferredKind = kindOverride
    || (displayChangedKeys.length === 1 && displayChangedKeys[0] === 'awards'
      ? 'awards'
      : displayChangedKeys.length === 1 && displayChangedKeys[0] === 'representation'
        ? 'representation'
        : 'profile');

  const { autoPublishedAt, reviewDeadlineAt } = reviewWindowTimestamps();
  const previousSnapshot: Record<string, any> = { fields: prevFields };
  if (aliasesUpdated) previousSnapshot.aliases = prevAliases || [];

  const summary = typeof body?.changeSummary === 'string' && body.changeSummary.trim()
    ? body.changeSummary.trim()
    : `Updated ${displayChangedKeys.join(', ')}`;

  const { data: auditRow, error: auditErr } = await supabase
    .from('contributions')
    .insert({
      type: 'edit_person',
      status: 'auto_published',
      review_mode: 'auto_24h',
      target_table: 'people',
      target_id: person.id,
      submitted_by: user.id,
      auto_published_at: autoPublishedAt,
      review_deadline_at: reviewDeadlineAt,
      previous_snapshot: previousSnapshot,
      payload: {
        kind: inferredKind,
        summary,
        person_id: person.id,
        target_name: changedPatch.name || person.name,
        fields: changedPatch,
        ...(aliasesUpdated ? { aliases: cleanedAliases } : {}),
      },
      note: summary,
    })
    .select('id')
    .single();
  if (auditErr) console.warn('Failed to log contribution audit:', auditErr);

  await notifyTelegramAudit([
    `🎭 <b>Live Self-Edit (24h Admin Review)</b>`,
    `👤 <b>${escapeTelegram(changedPatch.name || person.name)}</b>`,
    `📝 ${escapeTelegram(summary)}`,
    `⚡ Published immediately · Confirm or Reject & Revert within 24h.`,
  ]);

  return {
    status: 200,
    body: {
      ok: true,
      updated: Object.keys(changedPatch),
      aliasesUpdated,
      auditId: auditRow?.id || null,
    },
  };
}

async function resolveOrCreateFilm(personName: string, newFilmInput: Record<string, any>) {
  const title = String(newFilmInput?.title || '').trim();
  const year = parseYear(newFilmInput?.year);
  if (!title) return { error: 'Film title is required' };

  const { data: candidates } = await supabase
    .from('films')
    .select('id,title,slug,year,poster_url')
    .ilike('title', title)
    .limit(10);

  const exactMatch = (candidates || []).find((f: any) => {
    const sameTitle = String(f.title || '').trim().toLowerCase() === title.toLowerCase();
    if (!sameTitle) return false;
    if (year == null || f.year == null) return year == null && f.year == null;
    return Number(f.year) === year;
  });

  if (exactMatch) {
    return { film: exactMatch, createdFilmId: null as string | null };
  }

  const releaseType = String(newFilmInput?.release_type || 'cinema').trim() || 'cinema';
  const countries = parseCountries(newFilmInput?.countries);
  const synopsis = typeof newFilmInput?.synopsis === 'string' && newFilmInput.synopsis.trim()
    ? newFilmInput.synopsis.trim()
    : null;
  const posterUrl = typeof newFilmInput?.poster_url === 'string' && newFilmInput.poster_url.trim()
    ? newFilmInput.poster_url.trim()
    : null;
  const youtubeUrl = typeof newFilmInput?.youtube_watch_url === 'string' && newFilmInput.youtube_watch_url.trim()
    ? newFilmInput.youtube_watch_url.trim()
    : null;
  const runtimeMinutes = parseBilling(newFilmInput?.runtime_minutes);

  const { data: insertedFilm, error: filmErr } = await supabase
    .from('films')
    .insert({
      title,
      slug: slugify(title, year),
      year,
      release_type: releaseType,
      countries: countries.length ? countries : ['Nigeria'],
      synopsis,
      poster_url: posterUrl,
      runtime_minutes: runtimeMinutes,
      youtube_watch_url: youtubeUrl,
      source: 'self_reported',
      verified: false,
    })
    .select('id,title,slug,year,poster_url')
    .single();
  if (filmErr || !insertedFilm) throw filmErr || new Error('Failed to create film');

  const genreNames = Array.isArray(newFilmInput?.genres)
    ? newFilmInput.genres.map((g: unknown) => String(g || '').trim()).filter(Boolean).slice(0, 3)
    : typeof newFilmInput?.genre === 'string'
      ? newFilmInput.genre.split(',').map((g: string) => g.trim()).filter(Boolean).slice(0, 3)
      : [];
  if (genreNames.length > 0) {
    const { data: genreRows } = await supabase.from('genres').select('id,name');
    const matched = (genreRows || []).filter((g: any) =>
      genreNames.some((wanted: string) => String(g.name || '').toLowerCase() === wanted.toLowerCase()),
    );
    if (matched.length > 0) {
      await supabase.from('film_genres').insert(
        matched.map((g: any) => ({ film_id: insertedFilm.id, genre_id: g.id })),
      );
    }
  }

  return { film: insertedFilm, createdFilmId: insertedFilm.id as string, addedBy: personName };
}

async function handleSelfAddCredit(user: { id: string }, body: Record<string, any>) {
  const person = await resolveClaimedPerson(user.id, body?.personId || null);
  if (person === 'mismatch') return { status: 403, body: { error: 'Forbidden for this profile' } };
  if (!person) return { status: 403, body: { error: 'No active verified profile found for user' } };

  const mode = body?.mode === 'new' ? 'new' : 'existing';
  const role = normalizeRole(body?.role);
  const characterName = typeof body?.characterName === 'string' && body.characterName.trim()
    ? body.characterName.trim()
    : null;
  const billingOrder = parseBilling(body?.billingOrder);
  const sourceNote = typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : null;

  let film: any = null;
  let createdFilmId: string | null = null;
  let proposedFilmPayload: Record<string, any> | null = null;

  if (mode === 'existing') {
    const filmId = String(body?.filmId || '').trim();
    if (!filmId) return { status: 400, body: { error: 'filmId is required' } };
    const { data: existingFilm, error: filmErr } = await supabase
      .from('films')
      .select('id,title,slug,year,poster_url')
      .eq('id', filmId)
      .maybeSingle();
    if (filmErr || !existingFilm) return { status: 404, body: { error: 'Film not found' } };
    film = existingFilm;
  } else {
    const newFilmInput = body?.newFilm || {};
    const resolved = await resolveOrCreateFilm(person.name, newFilmInput);
    if ('error' in resolved && resolved.error) return { status: 400, body: { error: resolved.error } };
    film = resolved.film;
    createdFilmId = resolved.createdFilmId;
    proposedFilmPayload = {
      title: String(newFilmInput?.title || '').trim(),
      year: parseYear(newFilmInput?.year),
      release_type: String(newFilmInput?.release_type || 'cinema').trim() || 'cinema',
      countries: parseCountries(newFilmInput?.countries),
      genre: typeof newFilmInput?.genre === 'string' ? newFilmInput.genre.trim() || null : null,
      director: typeof newFilmInput?.director === 'string' ? newFilmInput.director.trim() || null : null,
      producer: typeof newFilmInput?.producer === 'string' ? newFilmInput.producer.trim() || null : null,
    };
  }

  // Enforce Zero-Duplicate Actor/Role Guarantee (update in-place if same person+film+role exists).
  const { data: existingCredits } = await supabase
    .from('credits')
    .select('id,film_id,person_id,role,character_name,billing_order,source')
    .eq('film_id', film.id)
    .eq('person_id', person.id);

  const duplicateCredit = (existingCredits || []).find((c: any) => {
    const existingRole = normalizeRole(c.role);
    if (role === 'actor' && existingRole === 'actor') return true;
    return existingRole === role;
  });

  let creditRow: any = null;
  let snapshotAction: 'insert' | 'update' = 'insert';
  if (duplicateCredit) {
    snapshotAction = 'update';
    const nextChar = characterName ?? duplicateCredit.character_name;
    const nextBilling = billingOrder ?? duplicateCredit.billing_order;
    const { data: updated, error: updErr } = await supabase
      .from('credits')
      .update({ character_name: nextChar, billing_order: nextBilling })
      .eq('id', duplicateCredit.id)
      .select('id,film_id,person_id,role,character_name,billing_order,source')
      .single();
    if (updErr) throw updErr;
    creditRow = updated;
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from('credits')
      .insert({
        film_id: film.id,
        person_id: person.id,
        role,
        character_name: characterName,
        billing_order: billingOrder,
        source: 'self_reported',
      })
      .select('id,film_id,person_id,role,character_name,billing_order,source')
      .single();
    if (insErr) throw insErr;
    creditRow = inserted;
  }

  // Clear suppression if the talent explicitly restores/adds this role on this film.
  await supabase
    .from('actor_credit_suppressions')
    .delete()
    .eq('person_id', person.id)
    .eq('film_id', film.id)
    .ilike('role', role);

  await recomputePersonFilmCount(person.id);

  const { autoPublishedAt, reviewDeadlineAt } = reviewWindowTimestamps();
  const evidenceUrl = typeof body?.evidenceUrl === 'string' && body.evidenceUrl.trim()
    ? body.evidenceUrl.trim()
    : null;
  const { data: reqRow, error: reqErr } = await supabase
    .from('actor_credit_requests')
    .insert({
      person_id: person.id,
      submitted_by: user.id,
      request_type: createdFilmId ? 'add_new_film' : 'add_existing',
      film_id: film.id,
      applied_film_id: film.id,
      credit_id: creditRow.id,
      applied_credit_id: creditRow.id,
      proposed_film: proposedFilmPayload,
      role,
      character_name: characterName,
      evidence_url: evidenceUrl,
      note: sourceNote,
      status: 'auto_published',
      review_mode: 'auto_24h',
      auto_published_at: autoPublishedAt,
      review_deadline_at: reviewDeadlineAt,
      previous_snapshot: {
        action: snapshotAction,
        creditId: creditRow.id,
        previousCredit: duplicateCredit || null,
        createdFilmId,
        filmTitle: film.title,
        filmYear: film.year || null,
        billingOrder,
      },
    })
    .select('id')
    .single();
  if (reqErr) console.warn('Failed to record add-credit audit row:', reqErr);

  await notifyTelegramAudit([
    `🎬 <b>Live Credit Added (24h Admin Review)</b>`,
    `👤 <b>${escapeTelegram(person.name)}</b>`,
    `🎞️ ${escapeTelegram(film.title)}${film.year ? ` (${film.year})` : ''}${createdFilmId ? ' [New Title]' : ''}`,
    `🎭 Role: ${escapeTelegram(role)}${characterName ? ` as ${escapeTelegram(characterName)}` : ''}`,
    `⚡ Published immediately · Confirm or Reject & Revert within 24h.`,
  ]);

  return {
    status: 200,
    body: { ok: true, credit: creditRow, film, requestId: reqRow?.id || null },
  };
}

async function handleSelfEditCredit(user: { id: string }, body: Record<string, any>) {
  const person = await resolveClaimedPerson(user.id, body?.personId || null);
  if (person === 'mismatch') return { status: 403, body: { error: 'Forbidden for this profile' } };
  if (!person) return { status: 403, body: { error: 'No active verified profile found for user' } };

  const creditId = String(body?.creditId || '').trim();
  if (!creditId) return { status: 400, body: { error: 'creditId is required' } };

  const { data: oldCredit, error: fetchErr } = await supabase
    .from('credits')
    .select('id,film_id,person_id,role,character_name,billing_order,source,films(title,year)')
    .eq('id', creditId)
    .maybeSingle();
  if (fetchErr || !oldCredit) return { status: 404, body: { error: 'Credit not found' } };
  if (oldCredit.person_id !== person.id) {
    return { status: 403, body: { error: 'You can only edit your own credits' } };
  }

  const nextRole = normalizeRole(body?.role || oldCredit.role);
  const nextChar = typeof body?.characterName === 'string'
    ? (body.characterName.trim() || null)
    : oldCredit.character_name;
  const nextBilling = body?.billingOrder === '' || body?.billingOrder == null
    ? null
    : parseBilling(body.billingOrder);
  const sourceNote = typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : null;

  // Prevent colliding with another credit of the same person + film + role.
  if (nextRole !== normalizeRole(oldCredit.role)) {
    const { data: collision } = await supabase
      .from('credits')
      .select('id')
      .eq('film_id', oldCredit.film_id)
      .eq('person_id', person.id)
      .ilike('role', nextRole)
      .neq('id', creditId)
      .limit(1)
      .maybeSingle();
    if (collision) {
      return { status: 409, body: { error: `You already have a ${nextRole} credit on this production.` } };
    }
  }

  const { data: updatedCredit, error: updErr } = await supabase
    .from('credits')
    .update({
      role: nextRole,
      character_name: nextChar,
      billing_order: nextBilling,
    })
    .eq('id', creditId)
    .select('id,film_id,person_id,role,character_name,billing_order')
    .single();
  if (updErr) throw updErr;

  const filmMeta = Array.isArray((oldCredit as any).films) ? (oldCredit as any).films[0] : (oldCredit as any).films;
  const { autoPublishedAt, reviewDeadlineAt } = reviewWindowTimestamps();
  const { data: reqRow, error: reqErr } = await supabase
    .from('actor_credit_requests')
    .insert({
      person_id: person.id,
      submitted_by: user.id,
      request_type: 'edit',
      film_id: oldCredit.film_id,
      applied_film_id: oldCredit.film_id,
      credit_id: creditId,
      applied_credit_id: creditId,
      role: nextRole,
      character_name: nextChar,
      note: sourceNote,
      status: 'auto_published',
      review_mode: 'auto_24h',
      auto_published_at: autoPublishedAt,
      review_deadline_at: reviewDeadlineAt,
      previous_snapshot: {
        action: 'edit',
        credit: {
          id: oldCredit.id,
          film_id: oldCredit.film_id,
          person_id: oldCredit.person_id,
          role: oldCredit.role,
          character_name: oldCredit.character_name,
          billing_order: oldCredit.billing_order,
        },
        filmTitle: filmMeta?.title || 'Film',
        filmYear: filmMeta?.year || null,
      },
    })
    .select('id')
    .single();
  if (reqErr) console.warn('Failed to record edit-credit audit row:', reqErr);

  await notifyTelegramAudit([
    `✏️ <b>Live Credit Edited (24h Admin Review)</b>`,
    `👤 <b>${escapeTelegram(person.name)}</b>`,
    `🎞️ ${escapeTelegram(filmMeta?.title || 'Film')}${filmMeta?.year ? ` (${filmMeta.year})` : ''}`,
    `🔄 ${escapeTelegram(oldCredit.role)}${oldCredit.character_name ? ` (${escapeTelegram(oldCredit.character_name)})` : ''} → ${escapeTelegram(nextRole)}${nextChar ? ` (${escapeTelegram(nextChar)})` : ''}`,
  ]);

  return { status: 200, body: { ok: true, credit: updatedCredit, requestId: reqRow?.id || null } };
}

async function handleSelfRemoveCredit(user: { id: string }, body: Record<string, any>) {
  const person = await resolveClaimedPerson(user.id, body?.personId || null);
  if (person === 'mismatch') return { status: 403, body: { error: 'Forbidden for this profile' } };
  if (!person) return { status: 403, body: { error: 'No active verified profile found for user' } };

  const creditId = String(body?.creditId || '').trim();
  if (!creditId) return { status: 400, body: { error: 'creditId is required' } };

  const { data: oldCredit, error: fetchErr } = await supabase
    .from('credits')
    .select('id,film_id,person_id,role,character_name,billing_order,source,films(title,year)')
    .eq('id', creditId)
    .maybeSingle();
  if (fetchErr || !oldCredit) return { status: 404, body: { error: 'Credit not found' } };
  if (oldCredit.person_id !== person.id) {
    return { status: 403, body: { error: 'You can only remove your own credits' } };
  }

  const reason = typeof body?.reason === 'string' && body.reason.trim()
    ? body.reason.trim()
    : 'Removed by verified profile owner';

  const { error: delErr } = await supabase.from('credits').delete().eq('id', creditId);
  if (delErr) throw delErr;

  // Persist suppression so scrapers/harvesters do not re-inject the removed credit.
  await supabase
    .from('actor_credit_suppressions')
    .upsert(
      {
        person_id: person.id,
        film_id: oldCredit.film_id,
        role: normalizeRole(oldCredit.role),
        reason,
        suppressed_by: user.id,
      },
      { onConflict: 'person_id,film_id,role', ignoreDuplicates: false },
    )
    .then(async (res: any) => {
      if (res?.error) {
        await supabase.from('actor_credit_suppressions').insert({
          person_id: person.id,
          film_id: oldCredit.film_id,
          role: normalizeRole(oldCredit.role),
          reason,
          suppressed_by: user.id,
        });
      }
    });

  await recomputePersonFilmCount(person.id);

  const filmMeta = Array.isArray((oldCredit as any).films) ? (oldCredit as any).films[0] : (oldCredit as any).films;
  const { autoPublishedAt, reviewDeadlineAt } = reviewWindowTimestamps();
  const { data: reqRow, error: reqErr } = await supabase
    .from('actor_credit_requests')
    .insert({
      person_id: person.id,
      submitted_by: user.id,
      request_type: 'remove',
      film_id: oldCredit.film_id,
      applied_film_id: oldCredit.film_id,
      credit_id: null,
      role: oldCredit.role,
      character_name: oldCredit.character_name,
      note: reason,
      status: 'auto_published',
      review_mode: 'auto_24h',
      auto_published_at: autoPublishedAt,
      review_deadline_at: reviewDeadlineAt,
      previous_snapshot: {
        action: 'remove',
        credit: {
          film_id: oldCredit.film_id,
          person_id: oldCredit.person_id,
          role: oldCredit.role,
          character_name: oldCredit.character_name,
          billing_order: oldCredit.billing_order,
          source: oldCredit.source || 'self_restored',
        },
        filmTitle: filmMeta?.title || 'Film',
        filmYear: filmMeta?.year || null,
      },
    })
    .select('id')
    .single();
  if (reqErr) console.warn('Failed to record remove-credit audit row:', reqErr);

  await notifyTelegramAudit([
    `🗑️ <b>Live Credit Removed &amp; Suppressed (24h Admin Review)</b>`,
    `👤 <b>${escapeTelegram(person.name)}</b>`,
    `🎞️ ${escapeTelegram(filmMeta?.title || 'Film')}${filmMeta?.year ? ` (${filmMeta.year})` : ''}`,
    `🎭 Role: ${escapeTelegram(oldCredit.role)}${oldCredit.character_name ? ` (${escapeTelegram(oldCredit.character_name)})` : ''}`,
    `💬 Reason: ${escapeTelegram(reason)}`,
  ]);

  return { status: 200, body: { ok: true, removedCreditId: creditId, requestId: reqRow?.id || null } };
}

async function handleSelfStageCredit(user: { id: string }, body: Record<string, any>) {
  const person = await resolveClaimedPerson(user.id, body?.personId || null);
  if (person === 'mismatch') return { status: 403, body: { error: 'Forbidden for this profile' } };
  if (!person) return { status: 403, body: { error: 'No active verified profile found for user' } };

  const subAction = body?.subAction === 'remove' ? 'remove' : 'add';
  const { autoPublishedAt, reviewDeadlineAt } = reviewWindowTimestamps();

  if (subAction === 'remove') {
    const stageCreditId = String(body?.stageCreditId || '').trim();
    if (!stageCreditId) return { status: 400, body: { error: 'stageCreditId is required' } };
    const { data: row, error: fetchErr } = await supabase
      .from('stage_credits')
      .select('id,play_id,person_id,role,character_name,source,plays(title,year,venue)')
      .eq('id', stageCreditId)
      .maybeSingle();
    if (fetchErr || !row) return { status: 404, body: { error: 'Stage credit not found' } };
    if (row.person_id !== person.id) return { status: 403, body: { error: 'You can only remove your own stage credits' } };

    const { error: delErr } = await supabase.from('stage_credits').delete().eq('id', stageCreditId);
    if (delErr) throw delErr;

    const playMeta = Array.isArray((row as any).plays) ? (row as any).plays[0] : (row as any).plays;
    const playTitle = playMeta?.title || 'Stage Play';
    await supabase.from('contributions').insert({
      type: 'stage_credit',
      status: 'auto_published',
      review_mode: 'auto_24h',
      target_table: 'plays',
      target_id: row.play_id,
      submitted_by: user.id,
      auto_published_at: autoPublishedAt,
      review_deadline_at: reviewDeadlineAt,
      previous_snapshot: {
        action: 'remove',
        stageCredit: {
          play_id: row.play_id,
          person_id: row.person_id,
          role: row.role,
          character_name: row.character_name,
          source: row.source || 'self_reported',
        },
        playTitle,
      },
      payload: {
        kind: 'stage_credit',
        action: 'remove',
        person_id: person.id,
        play_id: row.play_id,
        play_title: playTitle,
        role: row.role,
        character_name: row.character_name,
      },
      note: `Removed stage credit on ${playTitle} (${row.role})`,
    });

    await notifyTelegramAudit([
      `🎭 <b>Live Stage Credit Removed (24h Admin Review)</b>`,
      `👤 <b>${escapeTelegram(person.name)}</b>`,
      `🏛️ ${escapeTelegram(playTitle)} · ${escapeTelegram(row.role)}`,
    ]);

    return { status: 200, body: { ok: true, removedStageCreditId: stageCreditId } };
  }

  // subAction === 'add'
  const role = String(body?.role || 'Actor').trim() || 'Actor';
  const characterName = typeof body?.characterName === 'string' && body.characterName.trim()
    ? body.characterName.trim()
    : null;
  const note = typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : null;

  let play: any = null;
  let createdPlayId: string | null = null;
  if (body?.playId) {
    const { data: found, error } = await supabase
      .from('plays')
      .select('id,title,slug,year,venue')
      .eq('id', String(body.playId))
      .maybeSingle();
    if (error || !found) return { status: 404, body: { error: 'Stage play not found' } };
    play = found;
  } else {
    const title = String(body?.newPlay?.title || '').trim();
    const year = parseYear(body?.newPlay?.year);
    const venue = typeof body?.newPlay?.venue === 'string' && body.newPlay.venue.trim()
      ? body.newPlay.venue.trim()
      : null;
    if (!title) return { status: 400, body: { error: 'Play title is required' } };

    const { data: existing } = await supabase
      .from('plays')
      .select('id,title,slug,year,venue')
      .ilike('title', title)
      .limit(5);
    const matched = (existing || []).find((p: any) =>
      String(p.title || '').trim().toLowerCase() === title.toLowerCase() && (year == null || p.year == null || Number(p.year) === year),
    );
    if (matched) {
      play = matched;
    } else {
      const { data: insertedPlay, error: playErr } = await supabase
        .from('plays')
        .insert({
          title,
          slug: slugify(title, year),
          year,
          venue,
          source: 'self_reported',
          verified: false,
        })
        .select('id,title,slug,year,venue')
        .single();
      if (playErr || !insertedPlay) throw playErr || new Error('Failed to create stage play');
      play = insertedPlay;
      createdPlayId = insertedPlay.id;
    }
  }

  const { data: stageCredit, error: scErr } = await supabase
    .from('stage_credits')
    .insert({
      play_id: play.id,
      person_id: person.id,
      role,
      character_name: characterName,
      source: 'self_reported',
    })
    .select('id,play_id,person_id,role,character_name')
    .single();
  if (scErr) throw scErr;

  await supabase.from('contributions').insert({
    type: 'stage_credit',
    status: 'auto_published',
    review_mode: 'auto_24h',
    target_table: 'plays',
    target_id: play.id,
    submitted_by: user.id,
    auto_published_at: autoPublishedAt,
    review_deadline_at: reviewDeadlineAt,
    previous_snapshot: {
      action: 'add',
      stageCreditId: stageCredit.id,
      createdPlayId,
      playTitle: play.title,
    },
    payload: {
      kind: 'stage_credit',
      action: 'add',
      person_id: person.id,
      play_id: play.id,
      play_title: play.title,
      role,
      character_name: characterName,
      note,
    },
    note: note || `Added stage credit on ${play.title} (${role})`,
  });

  await notifyTelegramAudit([
    `🎭 <b>Live Stage Credit Added (24h Admin Review)</b>`,
    `👤 <b>${escapeTelegram(person.name)}</b>`,
    `🏛️ ${escapeTelegram(play.title)} · ${escapeTelegram(role)}${characterName ? ` as ${escapeTelegram(characterName)}` : ''}`,
  ]);

  return { status: 200, body: { ok: true, stageCredit, play } };
}

async function lookupRecipient(userId?: string | null, personId?: string | null) {
  let email: string | null = null;
  let userName: string | null = null;
  if (userId) {
    const { data: userRow } = await supabase
      .from('users')
      .select('email,name')
      .eq('id', userId)
      .maybeSingle();
    email = userRow?.email || null;
    userName = userRow?.name || null;
  }
  let person: any = null;
  if (personId) {
    const { data: pRow } = await supabase
      .from('people')
      .select('id,name,slug')
      .eq('id', personId)
      .maybeSingle();
    person = pRow;
  }
  return { email, userName, person };
}

async function handleReviewCreditRequest(
  admin: { id: string } | null,
  action: 'approve-credit' | 'reject-credit',
  id: string,
  note: string | null,
  dashUrl: string,
) {
  if (!admin) return { status: 403, body: { error: 'Full admin access required' } };
  if (!id) return { status: 400, body: { error: 'Request id is required' } };
  if (action === 'reject-credit' && !note) {
    return { status: 400, body: { error: 'A rejection reason is required' } };
  }

  const { data: reqRow, error: fetchErr } = await supabase
    .from('actor_credit_requests')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (fetchErr) throw fetchErr;

  // Legacy moderated queue continues to use the atomic SQL RPC.
  if (!reqRow || (reqRow.status !== 'auto_published' && reqRow.review_mode !== 'auto_24h')) {
    const { data, error } = await supabase.rpc('review_actor_credit_request', {
      p_request_id: id,
      p_admin_id: admin.id,
      p_decision: action === 'approve-credit' ? 'approve' : 'reject',
      p_note: note,
    });
    if (error) throw error;
    return { status: 200, body: { success: true, data } };
  }

  const nowIso = new Date().toISOString();
  if (action === 'approve-credit') {
    const { error: updErr } = await supabase
      .from('actor_credit_requests')
      .update({
        status: 'approved',
        reviewed_by: admin.id,
        reviewed_at: nowIso,
        reviewer_note: note || null,
      })
      .eq('id', id);
    if (updErr) throw updErr;
    return { status: 200, body: { success: true, status: 'approved' } };
  }

  // Reject & Revert auto-published credit change.
  const snap = (reqRow.previous_snapshot || {}) as Record<string, any>;
  if (reqRow.request_type === 'add_existing' || reqRow.request_type === 'add_new_film') {
    if (snap.action === 'update' && snap.previousCredit?.id) {
      await supabase
        .from('credits')
        .update({
          role: snap.previousCredit.role,
          character_name: snap.previousCredit.character_name,
          billing_order: snap.previousCredit.billing_order,
        })
        .eq('id', snap.previousCredit.id);
    } else {
      const creditToDelete = snap.creditId || reqRow.credit_id;
      if (creditToDelete) {
        await supabase.from('credits').delete().eq('id', creditToDelete);
      }
      if (snap.createdFilmId) {
        const { data: remaining } = await supabase
          .from('credits')
          .select('id')
          .eq('film_id', snap.createdFilmId)
          .limit(1);
        if (!remaining || remaining.length === 0) {
          await supabase.from('films').delete().eq('id', snap.createdFilmId);
        }
      }
    }
    await recomputePersonFilmCount(reqRow.person_id);
  } else if (reqRow.request_type === 'edit' && snap.credit?.id) {
    await supabase
      .from('credits')
      .update({
        role: snap.credit.role,
        character_name: snap.credit.character_name,
        billing_order: snap.credit.billing_order,
      })
      .eq('id', snap.credit.id);
  } else if (reqRow.request_type === 'remove' && snap.credit?.film_id) {
    await supabase.from('credits').insert({
      film_id: snap.credit.film_id,
      person_id: snap.credit.person_id || reqRow.person_id,
      role: snap.credit.role || 'actor',
      character_name: snap.credit.character_name ?? null,
      billing_order: snap.credit.billing_order ?? null,
      source: snap.credit.source || 'admin_reverted',
    });
    await supabase
      .from('actor_credit_suppressions')
      .delete()
      .eq('person_id', reqRow.person_id)
      .eq('film_id', snap.credit.film_id)
      .ilike('role', normalizeRole(snap.credit.role));
    await recomputePersonFilmCount(reqRow.person_id);
  }

  const { error: revErr } = await supabase
    .from('actor_credit_requests')
    .update({
      status: 'reverted',
      reviewed_by: admin.id,
      reviewed_at: nowIso,
      reviewer_note: note,
      rejection_reason: note,
    })
    .eq('id', id);
  if (revErr) throw revErr;

  const { email, userName, person } = await lookupRecipient(reqRow.submitted_by || reqRow.user_id, reqRow.person_id);
  let emailResult: { ok: boolean; error?: string } = { ok: false, error: 'No recipient email' };
  if (email && person) {
    const filmLabel = snap.filmTitle || reqRow.proposed_film?.title || 'Credit update';
    const actionLabel = reqRow.request_type === 'remove'
      ? `Credit removal: ${filmLabel}`
      : reqRow.request_type === 'edit'
        ? `Credit edit: ${filmLabel}`
        : `Credit added: ${filmLabel}`;
    emailResult = await sendProEditRevertedEmail({
      email,
      userName,
      personName: person.name,
      personSlug: person.slug,
      personHandle: null,
      changeSummary: actionLabel,
      reason: note!,
      dashboardUrl: dashUrl,
    });
    if (emailResult.ok) {
      await supabase
        .from('actor_credit_requests')
        .update({ rejection_email_sent_at: nowIso })
        .eq('id', id);
    }
  }

  return { status: 200, body: { success: true, status: 'reverted', emailSent: emailResult.ok } };
}

async function handleReviewContributionAudit(
  admin: { id: string } | null,
  action: 'confirm-contribution-audit' | 'reject-and-revert-contribution',
  id: string,
  note: string | null,
  dashUrl: string,
) {
  if (!admin) return { status: 403, body: { error: 'Full admin access required' } };
  if (!id) return { status: 400, body: { error: 'Contribution id is required' } };
  if (action === 'reject-and-revert-contribution' && !note) {
    return { status: 400, body: { error: 'A rejection reason is required' } };
  }

  const { data: item, error: fetchErr } = await supabase
    .from('contributions')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  if (!item) return { status: 404, body: { error: 'Contribution not found' } };

  const nowIso = new Date().toISOString();
  if (action === 'confirm-contribution-audit') {
    const { error: updErr } = await supabase
      .from('contributions')
      .update({
        status: 'approved',
        reviewed_by: admin.id,
        reviewed_at: nowIso,
      })
      .eq('id', id);
    if (updErr) throw updErr;
    return { status: 200, body: { success: true, status: 'approved' } };
  }

  const snap = (item.previous_snapshot || {}) as Record<string, any>;
  if (item.type === 'stage_credit' || item.payload?.kind === 'stage_credit') {
    if (snap.action === 'add' && snap.stageCreditId) {
      await supabase.from('stage_credits').delete().eq('id', snap.stageCreditId);
      if (snap.createdPlayId) {
        const { data: rem } = await supabase
          .from('stage_credits')
          .select('id')
          .eq('play_id', snap.createdPlayId)
          .limit(1);
        if (!rem || rem.length === 0) {
          await supabase.from('plays').delete().eq('id', snap.createdPlayId);
        }
      }
    } else if (snap.action === 'remove' && snap.stageCredit?.play_id) {
      await supabase.from('stage_credits').insert(snap.stageCredit);
    }
  } else if (item.target_id && snap.fields && typeof snap.fields === 'object' && Object.keys(snap.fields).length > 0) {
    const { error: restoreErr } = await supabase
      .from('people')
      .update(snap.fields)
      .eq('id', item.target_id);
    if (restoreErr) throw restoreErr;
    if (Array.isArray(snap.aliases)) {
      await supabase.from('person_aliases').delete().eq('person_id', item.target_id);
      if (snap.aliases.length > 0) {
        await supabase.from('person_aliases').insert(
          snap.aliases.map((alias: string) => ({ person_id: item.target_id, alias })),
        );
      }
    }
  }

  const existingPayload = item.payload && typeof item.payload === 'object' ? item.payload : {};
  const { error: revErr } = await supabase
    .from('contributions')
    .update({
      status: 'reverted',
      payload: { ...existingPayload, rejection_reason: note },
      note: note || item.note || null,
      reviewed_by: admin.id,
      reviewed_at: nowIso,
    })
    .eq('id', id);
  if (revErr) throw revErr;

  const { email, userName, person } = await lookupRecipient(item.submitted_by, item.target_id || item.payload?.person_id);
  let emailResult: { ok: boolean; error?: string } = { ok: false, error: 'No recipient email' };
  if (email && person) {
    const summary = item.payload?.summary || item.note || 'Profile update';
    emailResult = await sendProEditRevertedEmail({
      email,
      userName,
      personName: person.name,
      personSlug: person.slug,
      personHandle: null,
      changeSummary: summary,
      reason: note!,
      dashboardUrl: dashUrl,
    });
    if (emailResult.ok) {
      await supabase
        .from('contributions')
        .update({ rejection_email_sent_at: nowIso })
        .eq('id', id);
    }
  }

  return { status: 200, body: { success: true, status: 'reverted', emailSent: emailResult.ok } };
}

export async function handleProSelfService(
  req: VercelRequest,
  res: VercelResponse,
  ctx: {
    action: string;
    id: string;
    note: string | null;
    user: { id: string } | null;
    admin: { id: string } | null;
    dashboardUrl: string;
  },
): Promise<boolean> {
  if (!SELF_ACTIONS.has(ctx.action)) return false;

  const body = (req.body || {}) as Record<string, any>;
  if (
    ctx.action === 'approve-credit' ||
    ctx.action === 'reject-credit'
  ) {
    const result = await handleReviewCreditRequest(ctx.admin, ctx.action, ctx.id, ctx.note, ctx.dashboardUrl);
    res.status(result.status).json(result.body);
    return true;
  }

  if (
    ctx.action === 'confirm-contribution-audit' ||
    ctx.action === 'reject-and-revert-contribution'
  ) {
    const result = await handleReviewContributionAudit(ctx.admin, ctx.action, ctx.id, ctx.note, ctx.dashboardUrl);
    res.status(result.status).json(result.body);
    return true;
  }

  if (!ctx.user) {
    res.status(403).json({ error: 'Authentication required' });
    return true;
  }

  if (ctx.action === 'update-own-profile') {
    const result = await handleProfileSelfEdit(ctx.user, body);
    res.status(result.status).json(result.body);
    return true;
  }
  if (ctx.action === 'self-save-awards') {
    const result = await handleProfileSelfEdit(ctx.user, body, 'awards');
    res.status(result.status).json(result.body);
    return true;
  }
  if (ctx.action === 'self-add-credit') {
    const result = await handleSelfAddCredit(ctx.user, body);
    res.status(result.status).json(result.body);
    return true;
  }
  if (ctx.action === 'self-edit-credit') {
    const result = await handleSelfEditCredit(ctx.user, body);
    res.status(result.status).json(result.body);
    return true;
  }
  if (ctx.action === 'self-remove-credit') {
    const result = await handleSelfRemoveCredit(ctx.user, body);
    res.status(result.status).json(result.body);
    return true;
  }
  if (ctx.action === 'self-stage-credit') {
    const result = await handleSelfStageCredit(ctx.user, body);
    res.status(result.status).json(result.body);
    return true;
  }

  return false;
}
