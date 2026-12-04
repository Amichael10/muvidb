import type { VercelRequest, VercelResponse } from '@vercel/node';
import { supabase } from './supabase.js';
import { getCorsHeaders } from './cors.js';
import { checkRateLimit } from './rateLimit.js';
import { createR2UploadUrl, uploadToR2 } from './r2.js';
import { enqueueCastingWhatsAppAlert } from './whatsapp_casting_alerts.js';

type AuthContext = {
  userId: string;
  email: string | null;
  role: string;
  isAdmin: boolean;
};

function setCors(req: VercelRequest, res: VercelResponse) {
  const headers = getCorsHeaders(req);
  res.setHeader('Access-Control-Allow-Origin', headers['Access-Control-Allow-Origin']);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Vary', 'Origin');
}

function slugify(value: string): string {
  return (
    String(value || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 75) || 'listing'
  );
}

async function resolveAuth(req: VercelRequest): Promise<AuthContext | null> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token === 'undefined') return null;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token);
  if (error || !user) return null;

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  const role = String(profile?.role || 'fan');
  return {
    userId: user.id,
    email: user.email || null,
    role,
    isAdmin: role === 'admin' || role === 'admin_limited',
  };
}

function parseBody(req: VercelRequest): Record<string, any> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body as Record<string, any>;
}

async function uniqueSlug(table: 'marketplace_opportunities' | 'marketplace_equipment_listings', title: string) {
  const base = slugify(title);
  const { data } = await supabase.from(table).select('id').eq('slug', base).maybeSingle();
  if (!data) return base;
  return `${base}-${Date.now().toString(36)}`;
}

async function listOpportunities(req: VercelRequest, auth: AuthContext | null) {
  const q = String(req.query.q || '').trim();
  const discipline = String(req.query.discipline || '').trim();
  const category = String(req.query.category || '').trim();
  const country = String(req.query.country || '').trim();
  const city = String(req.query.city || '').trim();
  const paidOnly = req.query.paid_only === '1' || req.query.paid_only === 'true';
  const mine = req.query.mine === '1' || req.query.mine === 'true';
  const adminAll = (req.query.admin_all === '1' || req.query.admin_all === 'true') && Boolean(auth?.isAdmin);
  const limit = Math.min(Math.max(Number(req.query.limit) || 24, 1), 60);

  let query = supabase
    .from('marketplace_opportunities')
    .select(
      `
      id, slug, title, discipline, category, source_type, source_url, source_platform,
      original_text, description, production_title, production_type, company_id, company_name, poster_url,
      created_by, recruiter_name, country, city, work_arrangement,
      compensation_type, compensation_min, compensation_max, currency, compensation_unit,
      application_deadline, audition_dates, production_dates, application_method,
      external_apply_url, apply_email, apply_whatsapp, involves_minors,
      is_verified, moderation_status, status, published_at, expires_at, created_at,
      company:companies(id, name, slug, logo_url),
      film:films(id, title, slug, year, poster_url),
      roles:marketplace_opportunity_roles(
        id, title, department, profession, description, playing_age_min, playing_age_max,
        languages, skills, experience_level, openings_count, compensation_amount, currency, deadline, status
      )
      `
    )
    .limit(limit);

  query = adminAll
    ? query.order('created_at', { ascending: false })
    : query.order('published_at', { ascending: false, nullsFirst: false });

  if (mine && auth) {
    query = query.eq('created_by', auth.userId);
  } else if (!adminAll) {
    query = query.eq('status', 'published').eq('moderation_status', 'approved');
  }

  if (discipline && discipline !== 'all') query = query.eq('discipline', discipline);
  if (category && category !== 'all') query = query.eq('category', category);
  if (country && country !== 'all') query = query.ilike('country', `%${country}%`);
  if (city) query = query.ilike('city', `%${city}%`);
  if (paidOnly) query = query.eq('compensation_type', 'paid');
  if (q) query = query.textSearch('fts', q, { type: 'websearch', config: 'english' });

  const { data, error } = await query;
  if (error) throw error;
  const rows = (data || []).map((row: any) => {
    if (adminAll) return row;
    const { original_text: _omitted, ...publicRow } = row;
    return publicRow;
  });
  return { opportunities: rows };
}

async function searchEntities(req: VercelRequest) {
  const type = String(req.query.type || 'company').trim();
  const q = String(req.query.q || '').trim();
  if (!q || q.length < 2) return { items: [] };

  if (type === 'company') {
    const { data, error } = await supabase
      .from('companies')
      .select('id, name, slug, logo_url')
      .ilike('name', `%${q}%`)
      .order('name', { ascending: true })
      .limit(10);
    if (error) throw error;
    return { items: data || [] };
  }
  if (type === 'film') {
    const { data, error } = await supabase
      .from('films')
      .select('id, title, slug, year, poster_url')
      .ilike('title', `%${q}%`)
      .order('year', { ascending: false, nullsFirst: false })
      .limit(10);
    if (error) throw error;
    return { items: data || [] };
  }
  if (type === 'person') {
    const { data, error } = await supabase
      .from('people')
      .select('id, name, slug, profession, profile_image_url')
      .ilike('name', `%${q}%`)
      .order('name', { ascending: true })
      .limit(10);
    if (error) throw error;
    return { items: data || [] };
  }
  return { items: [] };
}

async function createCompany(body: Record<string, any>, _auth: AuthContext) {
  const name = String(body.name || '').trim();
  if (!name || name.length < 2) throw new Error('Company name is required');

  const { data: existing } = await supabase
    .from('companies')
    .select('id, name, slug, logo_url')
    .ilike('name', name)
    .maybeSingle();
  if (existing) return existing;

  const baseSlug = slugify(name);
  const { data: slugTaken } = await supabase.from('companies').select('id').eq('slug', baseSlug).maybeSingle();
  const slug = slugTaken ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

  const { data, error } = await supabase
    .from('companies')
    .insert({ name: name.slice(0, 140), slug })
    .select('id, name, slug, logo_url')
    .single();
  if (error) throw error;
  return data;
}

async function getMyEmbedProfile(auth: AuthContext) {
  const { data: person } = await supabase
    .from('people')
    .select('id, name, slug, profession, bio, profile_image_url')
    .eq('claimed_by', auth.userId)
    .maybeSingle();

  if (person) {
    const [{ data: credits }, { data: showreels }] = await Promise.all([
      supabase
        .from('credits')
        .select('role, character_name, films(id, title, year, slug)')
        .eq('person_id', person.id)
        .limit(6),
      supabase
        .from('person_media')
        .select('media_url')
        .eq('person_id', person.id)
        .eq('category', 'showreel')
        .eq('status', 'approved')
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

    return {
      person,
      credits: credits || [],
      critic: null,
      criticReviews: [],
      showreel_url: showreels?.[0]?.media_url || null,
    };
  }

  const { data: critic } = await supabase
    .from('critics')
    .select('id, name, slug, publication, title, bio, avatar_url, profile_url')
    .eq('claimed_by', auth.userId)
    .maybeSingle();

  if (critic) {
    const { data: criticReviews } = await supabase
      .from('critic_reviews')
      .select('rating, films(title, year)')
      .eq('critic_id', critic.id)
      .order('created_at', { ascending: false })
      .limit(4);

    return {
      person: null,
      credits: [],
      critic,
      criticReviews: criticReviews || [],
      showreel_url: critic.profile_url || null,
    };
  }

  return { person: null, credits: [], critic: null, criticReviews: [], showreel_url: null };
}

async function getOpportunityBySlug(slug: string, auth: AuthContext | null) {
  const { data, error } = await supabase
    .from('marketplace_opportunities')
    .select(
      `
      *,
      company:companies(id, name, slug, logo_url),
      film:films(id, title, slug, year, poster_url),
      roles:marketplace_opportunity_roles(*)
      `
    )
    .eq('slug', slug)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const isPublic = data.status === 'published' && data.moderation_status === 'approved';
  const canView = isPublic || auth?.isAdmin || (auth && data.created_by === auth.userId);
  if (!canView) return null;

  let studioProductions: any[] = [];
  if (data.company_id) {
    const { data: fcLinks } = await supabase
      .from('film_companies')
      .select(
        `
        role,
        films (
          id, title, year, slug, poster_url,
          box_office_domestic, box_office_worldwide, box_office_currency, view_count, average_rating
        )
        `
      )
      .eq('company_id', data.company_id)
      .limit(8);

    studioProductions = (fcLinks || [])
      .map((l: any) => l.films)
      .filter(Boolean)
      .sort((a: any, b: any) => (b.year || 0) - (a.year || 0))
      .slice(0, 4);
  }

  return { ...data, studio_productions: studioProductions };
}

async function createOpportunity(body: Record<string, any>, auth: AuthContext) {
  const title = String(body.title || '').trim();
  if (!title) throw new Error('Opportunity title is required');

  const slug = await uniqueSlug('marketplace_opportunities', title);
  const rolesInput = Array.isArray(body.roles) ? body.roles : [];
  const sourceType = auth.isAdmin && body.source_type === 'external' ? 'external' : 'native';

  // Admin-created listings publish immediately; professional-created native listings also go live
  // (or pending_review if flagged) with is_verified = auth.isAdmin.
  const moderationStatus = auth.isAdmin ? 'approved' : 'approved';
  const status = body.status === 'draft' ? 'draft' : 'published';

  const insertPayload = {
    slug,
    title: title.slice(0, 200),
    discipline: ['acting', 'crew', 'mixed', 'training', 'grant', 'festival'].includes(body.discipline)
      ? body.discipline
      : 'mixed',
    category: body.category || 'casting_call',
    source_type: sourceType,
    source_url: body.source_url || null,
    source_platform: body.source_platform || null,
    original_text: body.original_text || null,
    description: String(body.description || '').trim(),
    production_title: body.production_title || null,
    production_type: body.production_type || 'feature_film',
    company_id: body.company_id || null,
    company_name: body.company_name || null,
    film_id: body.film_id || null,
    poster_url: body.poster_url ? String(body.poster_url).trim().slice(0, 1000) : null,
    created_by: auth.userId,
    recruiter_name: body.recruiter_name || null,
    country: body.country || 'Nigeria',
    city: body.city || null,
    work_arrangement: ['on_location', 'remote', 'hybrid'].includes(body.work_arrangement)
      ? body.work_arrangement
      : 'on_location',
    compensation_type: ['paid', 'unpaid', 'stipend', 'undisclosed'].includes(body.compensation_type)
      ? body.compensation_type
      : 'undisclosed',
    compensation_min: body.compensation_min ? Number(body.compensation_min) : null,
    compensation_max: body.compensation_max ? Number(body.compensation_max) : null,
    currency: body.currency || 'NGN',
    compensation_unit: body.compensation_unit || 'project',
    application_deadline: body.application_deadline || null,
    audition_dates: body.audition_dates || null,
    production_dates: body.production_dates || null,
    application_method: ['muvidb', 'external_url', 'email', 'whatsapp'].includes(body.application_method)
      ? body.application_method
      : 'muvidb',
    external_apply_url: body.external_apply_url || null,
    apply_email: body.apply_email || null,
    apply_whatsapp: body.apply_whatsapp || null,
    involves_minors: Boolean(body.involves_minors),
    is_verified: auth.isAdmin,
    moderation_status: moderationStatus,
    status,
    published_at: status === 'published' ? new Date().toISOString() : null,
    expires_at: body.application_deadline || null,
  };

  const { data: opp, error } = await supabase
    .from('marketplace_opportunities')
    .insert(insertPayload)
    .select('*')
    .single();
  if (error) throw error;

  if (rolesInput.length > 0) {
    const cleanRoles = rolesInput
      .filter((r: any) => r && String(r.title || '').trim())
      .map((r: any) => ({
        opportunity_id: opp.id,
        title: String(r.title).trim().slice(0, 160),
        department: r.department || 'cast',
        profession: r.profession || null,
        description: r.description || null,
        playing_age_min: r.playing_age_min ? Number(r.playing_age_min) : null,
        playing_age_max: r.playing_age_max ? Number(r.playing_age_max) : null,
        languages: Array.isArray(r.languages) ? r.languages : [],
        skills: Array.isArray(r.skills) ? r.skills : [],
        experience_level: r.experience_level || 'Any',
        openings_count: Math.max(1, Number(r.openings_count) || 1),
        compensation_amount: r.compensation_amount ? Number(r.compensation_amount) : null,
        currency: r.currency || opp.currency,
        deadline: r.deadline || opp.application_deadline || null,
        status: 'open',
      }));
    if (cleanRoles.length > 0) {
      const { error: roleErr } = await supabase.from('marketplace_opportunity_roles').insert(cleanRoles);
      if (roleErr) throw roleErr;
    }
  }

  if (opp.status === 'published' && opp.moderation_status === 'approved') {
    enqueueCastingWhatsAppAlert(opp.id).catch((err) =>
      console.warn('[Marketplace] Could not enqueue casting alert on create:', err?.message),
    );
  }

  return opp;
}

async function updateOpportunity(body: Record<string, any>, auth: AuthContext) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('Opportunity id is required');

  const { data: existing, error: fetchErr } = await supabase
    .from('marketplace_opportunities')
    .select('id, created_by, status, published_at, currency, application_deadline')
    .eq('id', id)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  if (!existing) throw new Error('Opportunity not found');
  if (!auth.isAdmin && existing.created_by !== auth.userId) {
    throw new Error('Forbidden');
  }

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  const editableStrings = [
    'title',
    'category',
    'description',
    'production_title',
    'production_type',
    'company_name',
    'recruiter_name',
    'country',
    'city',
    'currency',
    'compensation_unit',
    'audition_dates',
    'production_dates',
    'external_apply_url',
    'apply_email',
    'apply_whatsapp',
    'poster_url',
  ];
  for (const key of editableStrings) {
    if (body[key] !== undefined) {
      patch[key] = body[key] === null ? null : String(body[key]).trim() || null;
    }
  }
  if (patch.title !== undefined && !patch.title) {
    throw new Error('Opportunity title is required');
  }
  if (patch.title) patch.title = patch.title.slice(0, 200);
  if (patch.poster_url) patch.poster_url = patch.poster_url.slice(0, 1000);

  if (body.company_id !== undefined) patch.company_id = body.company_id || null;
  if (body.film_id !== undefined) patch.film_id = body.film_id || null;
  if (body.application_deadline !== undefined) {
    patch.application_deadline = body.application_deadline || null;
    patch.expires_at = body.application_deadline || null;
  }
  if (body.involves_minors !== undefined) patch.involves_minors = Boolean(body.involves_minors);
  if (body.compensation_min !== undefined) {
    patch.compensation_min = body.compensation_min ? Number(body.compensation_min) : null;
  }
  if (body.compensation_max !== undefined) {
    patch.compensation_max = body.compensation_max ? Number(body.compensation_max) : null;
  }
  if (body.discipline !== undefined && ['acting', 'crew', 'mixed', 'training', 'grant', 'festival'].includes(body.discipline)) {
    patch.discipline = body.discipline;
  }
  if (body.work_arrangement !== undefined && ['on_location', 'remote', 'hybrid'].includes(body.work_arrangement)) {
    patch.work_arrangement = body.work_arrangement;
  }
  if (body.compensation_type !== undefined && ['paid', 'unpaid', 'stipend', 'undisclosed'].includes(body.compensation_type)) {
    patch.compensation_type = body.compensation_type;
  }
  if (body.application_method !== undefined && ['muvidb', 'external_url', 'email', 'whatsapp'].includes(body.application_method)) {
    patch.application_method = body.application_method;
  }
  const allowedStatuses = auth.isAdmin
    ? ['published', 'draft', 'closed', 'archived']
    : ['published', 'draft', 'closed'];
  if (body.status !== undefined && allowedStatuses.includes(body.status)) {
    patch.status = body.status;
    if (body.status === 'published' && !existing.published_at) {
      patch.published_at = new Date().toISOString();
    }
  }
  if (auth.isAdmin) {
    for (const key of ['moderation_status', 'is_verified']) {
      if (body[key] !== undefined) patch[key] = body[key];
    }
  }

  const { data: updated, error } = await supabase
    .from('marketplace_opportunities')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;

  // Sync roles if passed on edit
  if (Array.isArray(body.roles)) {
    const { data: currentRoles } = await supabase
      .from('marketplace_opportunity_roles')
      .select('id')
      .eq('opportunity_id', id);
    const existingIds = new Set((currentRoles || []).map((r: any) => r.id));

    const cleanRoles = body.roles.filter((r: any) => r && String(r.title || '').trim());
    const keptIds = new Set<string>();

    for (const r of cleanRoles) {
      const rolePayload = {
        title: String(r.title).trim().slice(0, 160),
        department: r.department || 'cast',
        profession: r.profession || null,
        description: r.description || null,
        playing_age_min: r.playing_age_min ? Number(r.playing_age_min) : null,
        playing_age_max: r.playing_age_max ? Number(r.playing_age_max) : null,
        languages: Array.isArray(r.languages) ? r.languages : [],
        skills: Array.isArray(r.skills) ? r.skills : [],
        experience_level: r.experience_level || 'Any',
        openings_count: Math.max(1, Number(r.openings_count) || 1),
        compensation_amount: r.compensation_amount ? Number(r.compensation_amount) : null,
        currency: r.currency || updated.currency || 'NGN',
        deadline: r.deadline || updated.application_deadline || null,
      };
      if (r.id && existingIds.has(r.id)) {
        keptIds.add(r.id);
        await supabase
          .from('marketplace_opportunity_roles')
          .update(rolePayload)
          .eq('id', r.id)
          .eq('opportunity_id', id);
      } else {
        await supabase
          .from('marketplace_opportunity_roles')
          .insert({ ...rolePayload, opportunity_id: id, status: 'open' });
      }
    }

    const toDelete = Array.from(existingIds).filter((rid) => !keptIds.has(rid));
    if (toDelete.length > 0) {
      await supabase
        .from('marketplace_opportunity_roles')
        .delete()
        .eq('opportunity_id', id)
        .in('id', toDelete);
    }
  }

  const { data: full } = await supabase
    .from('marketplace_opportunities')
    .select(
      `
      *,
      company:companies(id, name, slug, logo_url),
      film:films(id, title, slug, year, poster_url),
      roles:marketplace_opportunity_roles(*)
      `
    )
    .eq('id', id)
    .single();

  const finalOpp = full || updated;
  if (finalOpp.status === 'published' && finalOpp.moderation_status === 'approved') {
    enqueueCastingWhatsAppAlert(finalOpp.id).catch((err) =>
      console.warn('[Marketplace] Could not enqueue casting alert on update:', err?.message),
    );
  }

  return finalOpp;
}

async function deleteOpportunity(id: string, auth: AuthContext) {
  const { data: existing, error: fetchErr } = await supabase
    .from('marketplace_opportunities')
    .select('id, created_by')
    .eq('id', id)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  if (!existing) throw new Error('Opportunity not found');
  if (!auth.isAdmin && existing.created_by !== auth.userId) {
    throw new Error('Forbidden');
  }
  const { error } = await supabase.from('marketplace_opportunities').delete().eq('id', id);
  if (error) throw error;
}

async function submitApplication(body: Record<string, any>, auth: AuthContext) {
  const opportunityId = String(body.opportunity_id || '').trim();
  if (!opportunityId) throw new Error('opportunity_id is required');
  const roleId = body.role_id ? String(body.role_id).trim() : null;

  // Fetch user's claimed person/casting profile if any
  const { data: person } = await supabase
    .from('people')
    .select('id, name, slug, profession, profile_image_url, bio')
    .eq('claimed_by', auth.userId)
    .maybeSingle();

  let castingProfile: any = null;
  if (person?.id) {
    const { data: cp } = await supabase
      .from('casting_profiles')
      .select('id, location, languages, skills, experience_level, availability_status, playing_age_min, playing_age_max')
      .eq('person_id', person.id)
      .maybeSingle();
    castingProfile = cp;
  }

  const applicantName = String(body.applicant_name || person?.name || auth.email || 'MuviDB Member').trim();
  const applicantProfession = String(body.applicant_profession || person?.profession || '').trim() || null;

  const snapshot = {
    person_id: person?.id || null,
    person_slug: person?.slug || null,
    name: applicantName,
    profession: applicantProfession,
    profile_image_url: person?.profile_image_url || null,
    casting_profile: castingProfile || null,
    submitted_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('marketplace_applications')
    .insert({
      opportunity_id: opportunityId,
      role_id: roleId,
      applicant_user_id: auth.userId,
      person_id: person?.id || null,
      casting_profile_id: castingProfile?.id || null,
      applicant_name: applicantName,
      applicant_profession: applicantProfession,
      cover_note: String(body.cover_note || '').trim().slice(0, 3000) || null,
      portfolio_url: String(body.portfolio_url || '').trim().slice(0, 500) || null,
      showreel_url: String(body.showreel_url || '').trim().slice(0, 500) || null,
      snapshot,
      status: 'submitted',
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('You have already applied for this role.');
    }
    throw error;
  }
  return data;
}

async function listApplications(req: VercelRequest, auth: AuthContext) {
  const mode = String(req.query.mode || 'mine'); // 'mine' | 'recruiter'
  if (mode === 'recruiter') {
    const oppId = String(req.query.opportunity_id || '').trim();
    let oppIds: string[] = [];
    if (oppId) {
      const { data: opp } = await supabase
        .from('marketplace_opportunities')
        .select('id, created_by')
        .eq('id', oppId)
        .maybeSingle();
      if (!opp || (!auth.isAdmin && opp.created_by !== auth.userId)) {
        throw new Error('Forbidden');
      }
      oppIds = [opp.id];
    } else {
      const { data: opps } = await supabase
        .from('marketplace_opportunities')
        .select('id')
        .eq('created_by', auth.userId);
      oppIds = (opps || []).map((o) => o.id);
    }
    if (oppIds.length === 0) return { applications: [] };

    const { data, error } = await supabase
      .from('marketplace_applications')
      .select(
        `
        *,
        opportunity:marketplace_opportunities(id, title, slug),
        role:marketplace_opportunity_roles(id, title, department)
        `
      )
      .in('opportunity_id', oppIds)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return { applications: data || [] };
  }

  const { data, error } = await supabase
    .from('marketplace_applications')
    .select(
      `
      id, opportunity_id, role_id, applicant_name, applicant_profession, cover_note,
      portfolio_url, showreel_url, status, created_at, updated_at,
      opportunity:marketplace_opportunities(id, title, slug, city, country, company_name),
      role:marketplace_opportunity_roles(id, title, department)
      `
    )
    .eq('applicant_user_id', auth.userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return { applications: data || [] };
}

async function updateApplication(body: Record<string, any>, auth: AuthContext) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('Application id is required');

  const { data: app, error: appErr } = await supabase
    .from('marketplace_applications')
    .select('id, applicant_user_id, opportunity_id')
    .eq('id', id)
    .maybeSingle();
  if (appErr) throw appErr;
  if (!app) throw new Error('Application not found');

  const { data: opp } = await supabase
    .from('marketplace_opportunities')
    .select('created_by')
    .eq('id', app.opportunity_id)
    .maybeSingle();

  const isRecruiter = Boolean(auth.isAdmin || (opp && opp.created_by === auth.userId));
  const isApplicant = app.applicant_user_id === auth.userId;

  if (!isRecruiter && !isApplicant) throw new Error('Forbidden');

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (isApplicant && !isRecruiter) {
    if (body.status !== 'withdrawn') throw new Error('Applicants can only withdraw applications');
    patch.status = 'withdrawn';
  } else {
    if (body.status) patch.status = body.status;
    if (body.recruiter_notes !== undefined) patch.recruiter_notes = body.recruiter_notes;
  }

  const { data, error } = await supabase
    .from('marketplace_applications')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function listEquipment(req: VercelRequest, auth: AuthContext | null) {
  const q = String(req.query.q || '').trim();
  const category = String(req.query.category || '').trim();
  const city = String(req.query.city || '').trim();
  const mine = req.query.mine === '1' || req.query.mine === 'true';
  const adminAll = (req.query.admin_all === '1' || req.query.admin_all === 'true') && Boolean(auth?.isAdmin);
  const limit = Math.min(Math.max(Number(req.query.limit) || 24, 1), 60);

  let query = supabase
    .from('marketplace_equipment_listings')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (mine && auth) {
    query = query.eq('vendor_user_id', auth.userId);
  } else if (!adminAll) {
    query = query.eq('status', 'published').eq('moderation_status', 'approved');
  }

  if (category && category !== 'all') query = query.eq('category', category);
  if (city) query = query.ilike('city', `%${city}%`);
  if (q) query = query.textSearch('fts', q, { type: 'websearch', config: 'english' });

  const { data, error } = await query;
  if (error) throw error;
  return { equipment: data || [] };
}

async function getEquipmentBySlug(slug: string, auth: AuthContext | null) {
  const { data, error } = await supabase
    .from('marketplace_equipment_listings')
    .select(
      `
      *,
      company:companies(id, name, slug, logo_url)
      `
    )
    .eq('slug', slug)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const isPublic = data.status === 'published' && data.moderation_status === 'approved';
  const canView = isPublic || auth?.isAdmin || (auth && data.vendor_user_id === auth.userId);
  if (!canView) return null;

  let ownerPerson = null;
  if (data.specs?.owner_person_id) {
    const { data: p } = await supabase
      .from('people')
      .select('id, name, slug, profession, profile_image_url')
      .eq('id', data.specs.owner_person_id)
      .maybeSingle();
    ownerPerson = p || null;
  }

  return { ...data, owner_person: ownerPerson };
}

async function addEquipmentReview(body: Record<string, any>, auth: AuthContext) {
  const equipmentId = String(body.equipment_id || '').trim();
  const rating = Math.min(5, Math.max(1, Math.round(Number(body.rating) || 5)));
  const comment = String(body.comment || '').trim().slice(0, 1500);
  if (!equipmentId || !comment) throw new Error('equipment_id and comment are required');

  const { data: gear, error: gErr } = await supabase
    .from('marketplace_equipment_listings')
    .select('id, specs')
    .eq('id', equipmentId)
    .maybeSingle();
  if (gErr) throw gErr;
  if (!gear) throw new Error('Equipment listing not found');

  const existingSpecs = (gear.specs && typeof gear.specs === 'object') ? gear.specs : {};
  const existingReviews = Array.isArray(existingSpecs.reviews) ? existingSpecs.reviews : [];
  const newReview = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    user_id: auth.userId,
    reviewer_name: String(body.reviewer_name || auth.email?.split('@')[0] || 'MuviDB Member').slice(0, 80),
    rating,
    comment,
    created_at: new Date().toISOString(),
  };

  const nextSpecs = {
    ...existingSpecs,
    reviews: [newReview, ...existingReviews].slice(0, 50),
  };

  const { error } = await supabase
    .from('marketplace_equipment_listings')
    .update({ specs: nextSpecs, updated_at: new Date().toISOString() })
    .eq('id', equipmentId);
  if (error) throw error;
  return newReview;
}

async function createEquipment(body: Record<string, any>, auth: AuthContext) {
  const title = String(body.title || '').trim();
  if (!title) throw new Error('Equipment title is required');

  const slug = await uniqueSlug('marketplace_equipment_listings', title);
  const dailyRate = Math.max(0, Math.round(Number(body.daily_rate_minor) || 0));

  const { data, error } = await supabase
    .from('marketplace_equipment_listings')
    .insert({
      slug,
      vendor_user_id: auth.userId,
      company_id: body.company_id || null,
      vendor_name: String(body.vendor_name || auth.email || 'MuviDB Vendor').trim().slice(0, 140),
      category: body.category || 'camera',
      title: title.slice(0, 200),
      brand: body.brand || null,
      model: body.model || null,
      description: String(body.description || '').trim(),
      specs: body.specs && typeof body.specs === 'object' ? body.specs : {},
      included_accessories: Array.isArray(body.included_accessories) ? body.included_accessories : [],
      quantity: Math.max(1, Number(body.quantity) || 1),
      daily_rate_minor: dailyRate,
      weekly_rate_minor: body.weekly_rate_minor ? Number(body.weekly_rate_minor) : null,
      currency: body.currency || 'NGN',
      country: body.country || 'Nigeria',
      city: body.city || 'Lagos',
      pickup_available: body.pickup_available !== false,
      delivery_available: Boolean(body.delivery_available),
      operator_available: Boolean(body.operator_available),
      operator_daily_rate_minor: body.operator_daily_rate_minor ? Number(body.operator_daily_rate_minor) : null,
      photos: Array.isArray(body.photos) ? body.photos : [],
      contact_whatsapp: body.contact_whatsapp || null,
      is_verified: auth.isAdmin,
      moderation_status: 'approved',
      status: body.status === 'draft' ? 'draft' : 'published',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function updateEquipment(body: Record<string, any>, auth: AuthContext) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('Equipment id is required');

  const { data: existing, error: fetchErr } = await supabase
    .from('marketplace_equipment_listings')
    .select('id, vendor_user_id')
    .eq('id', id)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  if (!existing) throw new Error('Equipment listing not found');
  if (!auth.isAdmin && existing.vendor_user_id !== auth.userId) {
    throw new Error('Forbidden');
  }

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  for (const key of ['status', 'title', 'description', 'city', 'daily_rate_minor']) {
    if (body[key] !== undefined) patch[key] = body[key];
  }
  if (auth.isAdmin) {
    for (const key of ['moderation_status', 'is_verified']) {
      if (body[key] !== undefined) patch[key] = body[key];
    }
  }

  const { data, error } = await supabase
    .from('marketplace_equipment_listings')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function listEquipmentEnquiries(req: VercelRequest, auth: AuthContext) {
  const mode = String(req.query.mode || 'mine'); // 'mine' | 'vendor'
  if (mode === 'vendor') {
    const { data: myGear } = await supabase
      .from('marketplace_equipment_listings')
      .select('id')
      .eq('vendor_user_id', auth.userId);
    const ids = (myGear || []).map((g) => g.id);
    if (ids.length === 0) return { enquiries: [] };
    const { data, error } = await supabase
      .from('marketplace_equipment_enquiries')
      .select('*, equipment:marketplace_equipment_listings(id, title, slug, currency, daily_rate_minor)')
      .in('equipment_id', ids)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return { enquiries: data || [] };
  }

  const { data, error } = await supabase
    .from('marketplace_equipment_enquiries')
    .select('*, equipment:marketplace_equipment_listings(id, title, slug, vendor_name, currency, daily_rate_minor)')
    .eq('requester_user_id', auth.userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return { enquiries: data || [] };
}

async function createEquipmentEnquiry(body: Record<string, any>, auth: AuthContext) {
  const equipmentId = String(body.equipment_id || '').trim();
  const startDate = String(body.start_date || '').trim();
  const endDate = String(body.end_date || '').trim();
  if (!equipmentId || !startDate || !endDate) {
    throw new Error('equipment_id, start_date, and end_date are required');
  }
  if (endDate < startDate) throw new Error('end_date must be on or after start_date');

  const { data: gear } = await supabase
    .from('marketplace_equipment_listings')
    .select('id, currency, daily_rate_minor, operator_daily_rate_minor')
    .eq('id', equipmentId)
    .maybeSingle();
  if (!gear) throw new Error('Equipment listing not found');

  const days = Math.max(
    1,
    Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1
  );
  const qty = Math.max(1, Number(body.quantity) || 1);
  const needsOp = Boolean(body.needs_operator);
  const estimatedMinor =
    days * qty * Number(gear.daily_rate_minor || 0) +
    (needsOp && gear.operator_daily_rate_minor ? days * Number(gear.operator_daily_rate_minor) : 0);

  const { data, error } = await supabase
    .from('marketplace_equipment_enquiries')
    .insert({
      equipment_id: equipmentId,
      requester_user_id: auth.userId,
      requester_name: String(body.requester_name || auth.email || 'MuviDB Member').trim().slice(0, 140),
      start_date: startDate,
      end_date: endDate,
      quantity: qty,
      needs_operator: needsOp,
      needs_delivery: Boolean(body.needs_delivery),
      project_note: String(body.project_note || '').trim().slice(0, 2000) || null,
      quoted_total_minor: estimatedMinor,
      currency: gear.currency || 'NGN',
      status: 'requested',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function updateEquipmentEnquiry(body: Record<string, any>, auth: AuthContext) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('Enquiry id is required');

  const { data: enq } = await supabase
    .from('marketplace_equipment_enquiries')
    .select('id, requester_user_id, equipment_id')
    .eq('id', id)
    .maybeSingle();
  if (!enq) throw new Error('Enquiry not found');

  const { data: gear } = await supabase
    .from('marketplace_equipment_listings')
    .select('vendor_user_id')
    .eq('id', enq.equipment_id)
    .maybeSingle();

  const isVendor = Boolean(auth.isAdmin || (gear && gear.vendor_user_id === auth.userId));
  const isRequester = enq.requester_user_id === auth.userId;
  if (!isVendor && !isRequester) throw new Error('Forbidden');

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (body.status) patch.status = body.status;
  if (isVendor) {
    if (body.quoted_total_minor !== undefined) patch.quoted_total_minor = Number(body.quoted_total_minor);
    if (body.vendor_note !== undefined) patch.vendor_note = String(body.vendor_note).slice(0, 1500);
  }

  const { data, error } = await supabase
    .from('marketplace_equipment_enquiries')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function listTalents(req: VercelRequest, auth: AuthContext | null) {
  const q = String(req.query.q || '').trim().toLowerCase();
  const department = String(req.query.department || '').trim();
  const location = String(req.query.location || '').trim().toLowerCase();
  const availability = String(req.query.availability || '').trim();

  const { data: accessRows, error } = await supabase
    .from('actor_profile_access')
    .select(
      `
      person_id,
      people (
        id, name, slug, photo_url, bio, known_for_department, nationality, birthplace,
        instagram_url, twitter_url, tiktok_url, facebook_url, youtube_channel_id, youtube_handle,
        youtube_stats, film_count, is_verified, show_in_talents
      )
    `
    )
    .eq('status', 'active')
    .limit(200);

  if (error) throw error;

  const peopleMap = new Map<string, any>();
  for (const row of accessRows || []) {
    const p = Array.isArray((row as any).people) ? (row as any).people[0] : (row as any).people;
    if (p?.id) peopleMap.set(p.id, p);
  }
  const personIds = Array.from(peopleMap.keys());
  if (!personIds.length) return { talents: [], isAuthenticated: Boolean(auth) };

  const [{ data: creditsRows }, { data: castingRows }] = await Promise.all([
    supabase.from('credits').select('person_id').in('person_id', personIds),
    supabase.from('casting_profiles').select('*').in('person_id', personIds),
  ]);

  const creditCounts = new Map<string, number>();
  for (const c of creditsRows || []) {
    creditCounts.set(c.person_id, (creditCounts.get(c.person_id) || 0) + 1);
  }

  const castingMap = new Map<string, any>();
  for (const cp of castingRows || []) {
    castingMap.set(cp.person_id, cp);
  }

  const hasText = (v: any) => Boolean(String(v || '').trim());
  const talents = personIds
    .map((id) => {
      const p = peopleMap.get(id);
      const count = creditCounts.get(id) || Number(p?.film_count || 0);
      const hasSocial = [
        'instagram_url',
        'twitter_url',
        'tiktok_url',
        'facebook_url',
        'youtube_channel_id',
        'youtube_handle',
      ].some((k) => hasText(p?.[k]));

      const isComplete =
        hasText(p?.photo_url) &&
        hasText(p?.bio) &&
        hasText(p?.known_for_department) &&
        hasText(p?.nationality) &&
        hasText(p?.birthplace) &&
        hasSocial &&
        count > 0;

      if (!isComplete || p?.show_in_talents === false) return null;

      const cp = castingMap.get(id) || null;
      const rep = p?.youtube_stats?.representation || null;

      const base = {
        id: p.id,
        name: p.name,
        slug: p.slug,
        photo_url: p.photo_url,
        bio: p.bio,
        known_for_department: p.known_for_department,
        nationality: p.nationality,
        birthplace: p.birthplace,
        film_count: count,
        is_verified: true,
      };

      if (!auth) return base;

      return {
        ...base,
        casting_profile: cp
          ? {
              department: cp.department,
              playing_age_min: cp.playing_age_min,
              playing_age_max: cp.playing_age_max,
              location: cp.location,
              languages: cp.languages,
              skills: cp.skills,
              availability_status: cp.availability_status,
              experience_level: cp.experience_level,
              height_feet_inches: cp.height_feet_inches,
              willing_to_travel: cp.willing_to_travel,
            }
          : null,
        representation: rep
          ? {
              agency: rep.agency || null,
              guilds: rep.guilds || [],
            }
          : null,
      };
    })
    .filter(Boolean)
    .filter((t: any) => {
      if (department && department !== 'all') {
        const dept = String(t.known_for_department || '').toLowerCase();
        if (!dept.includes(department.toLowerCase())) return false;
      }
      if (location) {
        const loc = `${t.birthplace || ''} ${t.nationality || ''} ${t.casting_profile?.location || ''}`.toLowerCase();
        if (!loc.includes(location)) return false;
      }
      if (availability && availability !== 'all' && auth) {
        if (String(t.casting_profile?.availability_status || '') !== availability) return false;
      }
      if (q) {
        const hay = `${t.name} ${t.bio} ${t.known_for_department} ${(t.casting_profile?.skills || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  return { talents, isAuthenticated: Boolean(auth) };
}

export async function handleMarketplace(req: VercelRequest, res: VercelResponse) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method !== 'GET' && checkRateLimit(req)) {
    return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
  }

  const resource = String(req.query.resource || 'opportunities').trim();
  const auth = await resolveAuth(req);

  try {
    if (req.method === 'GET') {
      if (resource === 'entities') {
        return res.status(200).json(await searchEntities(req));
      }
      if (resource === 'my_profile') {
        if (!auth) return res.status(401).json({ error: 'Sign in required' });
        return res.status(200).json(await getMyEmbedProfile(auth));
      }
      if (resource === 'opportunities') {
        const result = await listOpportunities(req, auth);
        return res.status(200).json(result);
      }
      if (resource === 'opportunity') {
        const slug = String(req.query.slug || '').trim();
        if (!slug) return res.status(400).json({ error: 'slug is required' });
        const opp = await getOpportunityBySlug(slug, auth);
        if (!opp) return res.status(404).json({ error: 'Opportunity not found' });
        return res.status(200).json({ opportunity: opp });
      }
      if (resource === 'applications') {
        if (!auth) return res.status(401).json({ error: 'Sign in required' });
        return res.status(200).json(await listApplications(req, auth));
      }
      if (resource === 'equipment') {
        return res.status(200).json(await listEquipment(req, auth));
      }
      if (resource === 'equipment_detail') {
        const slug = String(req.query.slug || '').trim();
        if (!slug) return res.status(400).json({ error: 'slug is required' });
        const item = await getEquipmentBySlug(slug, auth);
        if (!item) return res.status(404).json({ error: 'Equipment listing not found' });
        return res.status(200).json({ equipment: item });
      }
      if (resource === 'equipment_enquiries') {
        if (!auth) return res.status(401).json({ error: 'Sign in required' });
        return res.status(200).json(await listEquipmentEnquiries(req, auth));
      }
      if (resource === 'talents') {
        return res.status(200).json(await listTalents(req, auth));
      }
      if (resource === 'equipment_reviews') {
        if (!auth?.isAdmin) return res.status(403).json({ error: 'Forbidden' });
        const { data, error } = await supabase
          .from('marketplace_equipment_reviews')
          .select('*, equipment:marketplace_equipment(id, title, slug)')
          .order('created_at', { ascending: false })
          .limit(100);
        if (error) throw error;
        return res.status(200).json({ reviews: data || [] });
      }
      return res.status(400).json({ error: `Unknown resource: ${resource}` });
    }

    if (!auth) return res.status(401).json({ error: 'Sign in required' });
    const body = parseBody(req);

    if (req.method === 'POST') {
      if (resource === 'entities') {
        return res.status(200).json(await searchEntities(req));
      }
      if (resource === 'my_profile') {
        if (!auth) return res.status(401).json({ error: 'Sign in required' });
        return res.status(200).json(await getMyEmbedProfile(auth));
      }
      if (resource === 'create_company') {
        const company = await createCompany(body, auth);
        return res.status(201).json({ ok: true, company });
      }
      if (resource === 'opportunities') {
        const opp = await createOpportunity(body, auth);
        return res.status(201).json({ ok: true, opportunity: opp });
      }
      if (resource === 'apply') {
        const app = await submitApplication(body, auth);
        return res.status(201).json({ ok: true, application: app });
      }
      if (resource === 'equipment') {
        const item = await createEquipment(body, auth);
        return res.status(201).json({ ok: true, equipment: item });
      }
      if (resource === 'equipment') {
        const item = await updateEquipment(body, auth);
        return res.status(200).json({ ok: true, equipment: item });
      }
      if (resource === 'equipment_enquiry') {
        const enquiry = await createEquipmentEnquiry(body, auth);
        return res.status(201).json({ ok: true, enquiry });
      }
      if (resource === 'equipment_review') {
        const review = await addEquipmentReview(body, auth);
        return res.status(201).json({ ok: true, review });
      }
      if (resource === 'equipment_upload_url' || resource === 'casting_upload_url') {
        const isCasting = resource === 'casting_upload_url';
        const fileName = String(body.fileName || (isCasting ? 'poster.jpg' : 'gear.jpg')).trim();
        const mimeType = String(body.mimeType || 'image/jpeg').trim().toLowerCase();
        if (!/^image\/(jpeg|jpg|png|webp|gif|avif)$/.test(mimeType)) {
          return res.status(400).json({ error: 'Only JPEG, PNG, WebP, GIF, or AVIF images are allowed.' });
        }
        const rawExt = mimeType.split('/')[1] || 'jpg';
        const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
        const safeBase = slugify(fileName.replace(/\.[^.]+$/, '')) || (isCasting ? 'casting-poster' : 'gear');
        const key = isCasting
          ? `media/casting/${auth.userId}/${Date.now()}-${safeBase}.${ext}`
          : `marketplace/equipment/${auth.userId}/${Date.now()}-${safeBase}.${ext}`;
        const signed = await createR2UploadUrl(key, mimeType);
        return res.status(200).json({ ok: true, ...signed });
      }
      if (resource === 'casting_upload') {
        const fileName = String(body.fileName || 'casting-poster.webp').trim();
        const mimeType = String(body.mimeType || 'image/webp').trim().toLowerCase();
        const dataBase64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
        if (!/^image\/(jpeg|jpg|png|webp|gif|avif)$/.test(mimeType)) {
          return res.status(400).json({ error: 'Only JPEG, PNG, WebP, GIF, or AVIF images are allowed.' });
        }
        if (!dataBase64) {
          return res.status(400).json({ error: 'Missing image payload (dataBase64)' });
        }
        const buffer = Buffer.from(dataBase64, 'base64');
        if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
          return res.status(400).json({ error: 'Image must be non-empty and under 5 MB.' });
        }
        const rawExt = mimeType.split('/')[1] || 'webp';
        const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
        const safeBase = slugify(fileName.replace(/\.[^.]+$/, '')) || 'casting-poster';
        const key = `media/casting/${auth.userId}/${Date.now()}-${safeBase}.${ext}`;
        try {
          const uploaded = await uploadToR2(key, buffer, mimeType);
          return res.status(200).json({ ok: true, publicUrl: uploaded.url, key: uploaded.key });
        } catch {
          const storagePath = `casting/${auth.userId}/${Date.now()}-${safeBase}.${ext}`;
          const { error: stErr } = await supabase.storage
            .from('film-images')
            .upload(storagePath, buffer, { contentType: mimeType, upsert: true });
          if (stErr) throw stErr;
          const publicUrl = supabase.storage.from('film-images').getPublicUrl(storagePath).data.publicUrl;
          return res.status(200).json({ ok: true, publicUrl, key: storagePath });
        }
      }
      if (resource === 'exa_scout') {
        if (!auth.isAdmin) {
          return res.status(403).json({ error: 'Admin access required for Exa scout' });
        }
        const { scoutCastingCallsWithExa } = await import('./exa_scouts.js');
        const result = await scoutCastingCallsWithExa({
          query: body.query ? String(body.query) : undefined,
          limit: body.limit ? Number(body.limit) : undefined,
          userId: auth.userId,
        });
        return res.status(200).json({ ok: true, ...result });
      }
      return res.status(400).json({ error: `Unknown POST resource: ${resource}` });
    }

    if (req.method === 'PATCH') {
      if (resource === 'entities') {
        return res.status(200).json(await searchEntities(req));
      }
      if (resource === 'my_profile') {
        if (!auth) return res.status(401).json({ error: 'Sign in required' });
        return res.status(200).json(await getMyEmbedProfile(auth));
      }
      if (resource === 'opportunities') {
        const opp = await updateOpportunity(body, auth);
        return res.status(200).json({ ok: true, opportunity: opp });
      }
      if (resource === 'applications') {
        const app = await updateApplication(body, auth);
        return res.status(200).json({ ok: true, application: app });
      }
      if (resource === 'equipment') {
        const item = await updateEquipment(body, auth);
        return res.status(200).json({ ok: true, equipment: item });
      }
      if (resource === 'equipment_enquiry') {
        const enquiry = await updateEquipmentEnquiry(body, auth);
        return res.status(200).json({ ok: true, enquiry });
      }
      return res.status(400).json({ error: `Unknown PATCH resource: ${resource}` });
    }

    if (req.method === 'DELETE') {
      if (!auth) return res.status(401).json({ error: 'Authentication required' });
      const id = String(req.query.id || body.id || '').trim();
      if (!id) return res.status(400).json({ error: 'id is required' });
      if (resource === 'opportunities') {
        await deleteOpportunity(id, auth);
        return res.status(200).json({ ok: true });
      }
      if (!auth.isAdmin) return res.status(403).json({ error: 'Forbidden' });
      if (resource === 'equipment') {
        const { error } = await supabase.from('marketplace_equipment').delete().eq('id', id);
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }
      if (resource === 'equipment_review') {
        const { error } = await supabase.from('marketplace_equipment_reviews').delete().eq('id', id);
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ error: `Unknown DELETE resource: ${resource}` });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    const msg = err?.message || String(err);
    const status = msg === 'Forbidden' ? 403 : 400;
    return res.status(status).json({ error: msg });
  }
}
