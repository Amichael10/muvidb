import { supabaseServer } from './supabase.server';
import { classifyCriticCoverage } from './critics';
import { derivePlayStatus, getPlayDateLabel } from './plays';
import { getZonedClock } from '../utils/showtimes';
import { platformFilter } from './platforms';
import { collapseSeriesFilms } from '../utils/series';

const UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Guard any SSR query with a soft timeout so slow DB responses fall back to client loading. */
export async function safeSsrQuery<T>(promise: PromiseLike<T>, fallback: T, ms = 3500): Promise<T> {
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);
  } catch {
    return fallback;
  }
}

// ------------------------------------------------------------ Directories ----

export async function loadCriticsDirectory() {
  const [criticsRes, reviewsRes] = await Promise.all([
    safeSsrQuery(
      supabaseServer.from('critics').select('*').order('name', { ascending: true }),
      { data: null, error: true } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('critic_reviews')
        .select(`
          id, critic_id, film_id, play_id, rating, quote, created_at,
          film:films ( id, title, year, poster_url, slug, genres ),
          play:plays ( id, title, year, poster_url, banner_url, slug, venue )
        `)
        .order('created_at', { ascending: false }),
      { data: null } as any,
    ),
  ]);

  const critics = criticsRes?.data;
  if (!critics || criticsRes?.error) return { critics: [], seeded: false };

  const stats: Record<string, any> = {};
  for (const r of reviewsRes?.data || []) {
    if (!r.critic_id) continue;
    if (!stats[r.critic_id]) {
      stats[r.critic_id] = { count: 0, filmCount: 0, playCount: 0, ratings: [], latestReview: r };
    }
    stats[r.critic_id].count += 1;
    if (r.film_id || r.film) stats[r.critic_id].filmCount += 1;
    if (r.play_id || r.play) stats[r.critic_id].playCount += 1;
    if (r.rating !== null && r.rating !== undefined) {
      stats[r.critic_id].ratings.push(Number(r.rating));
    }
  }

  const enriched = critics.map((c: any) => {
    const s = stats[c.id];
    const reviewCount = s ? s.count : 0;
    const filmCount = s ? s.filmCount : 0;
    const playCount = s ? s.playCount : 0;
    const ratings: number[] = s ? s.ratings : [];
    const avgRating = ratings.length > 0
      ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)
      : null;
    const maxRating = ratings.length > 0 ? Math.max(...ratings) : 10;
    const avgScale = maxRating <= 5 ? 5 : maxRating <= 10 ? 10 : 100;
    const coverage = classifyCriticCoverage({
      beats: c.beats,
      filmCount,
      playCount,
      title: c.title,
      bio: c.bio,
    });
    return {
      ...c,
      review_count: reviewCount,
      film_count: filmCount,
      play_count: playCount,
      coverage_type: coverage.coverageType,
      is_stage_focused: coverage.isStageFocused,
      avg_rating: avgRating,
      avg_scale: avgScale,
      latest_review: s?.latestReview || null,
    };
  });

  return { critics: enriched, seeded: enriched.length > 0 };
}

export async function loadPlaysDirectory() {
  const res = await safeSsrQuery(
    supabaseServer
      .from('plays')
      .select(
        'id, slug, title, poster_url, banner_url, genre, director, playwright, venue, city, year, run_start_date, run_end_date, status, box_office_domestic',
      )
      .order('run_start_date', { ascending: false, nullsFirst: false })
      .order('year', { ascending: false, nullsFirst: false }),
    { data: null, error: true } as any,
  );
  if (res?.error || !res?.data) return { plays: [], seeded: false };
  const plays = res.data.map((p: any) => ({ ...p, status: derivePlayStatus(p) }));
  return { plays, seeded: plays.length > 0 };
}

export async function loadPublicOpportunities(opts: {
  limit?: number;
  discipline?: string;
  city?: string;
  paidOnly?: boolean;
  q?: string;
} = {}) {
  const limit = Math.min(Math.max(opts.limit || 24, 1), 60);
  let query = supabaseServer
    .from('marketplace_opportunities')
    .select(`
      id, slug, title, discipline, category, source_type, source_url, source_platform,
      description, production_title, production_type, company_id, company_name, poster_url,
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
    `)
    .eq('status', 'published')
    .eq('moderation_status', 'approved')
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(limit);

  if (opts.discipline && opts.discipline !== 'all') query = query.eq('discipline', opts.discipline);
  if (opts.city) query = query.ilike('city', `%${opts.city}%`);
  if (opts.paidOnly) query = query.eq('compensation_type', 'paid');
  if (opts.q) query = query.textSearch('fts', opts.q, { type: 'websearch', config: 'english' });

  const res = await safeSsrQuery(query, { data: null, error: true } as any);
  if (res?.error || !res?.data) return { opportunities: [], seeded: false };
  return { opportunities: res.data, seeded: true };
}

export async function loadPublicEquipment(opts: {
  limit?: number;
  category?: string;
  city?: string;
  q?: string;
} = {}) {
  const limit = Math.min(Math.max(opts.limit || 24, 1), 60);
  let query = supabaseServer
    .from('marketplace_equipment_listings')
    .select('*')
    .eq('status', 'published')
    .eq('moderation_status', 'approved')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (opts.category && opts.category !== 'all') query = query.eq('category', opts.category);
  if (opts.city) query = query.ilike('city', `%${opts.city}%`);
  if (opts.q) query = query.textSearch('fts', opts.q, { type: 'websearch', config: 'english' });

  const res = await safeSsrQuery(query, { data: null, error: true } as any);
  if (res?.error || !res?.data) return { equipment: [], seeded: false };
  return { equipment: res.data, seeded: true };
}

export async function loadPublicTalents() {
  const accessRes = await safeSsrQuery(
    supabaseServer
      .from('actor_profile_access')
      .select(`
        person_id,
        people (
          id, name, slug, photo_url, bio, known_for_department, nationality, birthplace,
          instagram_url, twitter_url, tiktok_url, facebook_url, youtube_channel_id, youtube_handle,
          film_count, is_verified, show_in_talents
        )
      `)
      .eq('status', 'active')
      .limit(200),
    { data: null, error: true } as any,
  );
  if (accessRes?.error || !accessRes?.data) return { talents: [], seeded: false };

  const peopleMap = new Map<string, any>();
  for (const row of accessRes.data) {
    const p = Array.isArray((row as any).people) ? (row as any).people[0] : (row as any).people;
    if (p?.id) peopleMap.set(p.id, p);
  }
  const personIds = Array.from(peopleMap.keys());
  if (!personIds.length) return { talents: [], seeded: true };

  const creditsRes = await safeSsrQuery(
    supabaseServer.from('credits').select('person_id').in('person_id', personIds),
    { data: [] } as any,
  );
  const creditCounts = new Map<string, number>();
  for (const c of creditsRes?.data || []) {
    creditCounts.set(c.person_id, (creditCounts.get(c.person_id) || 0) + 1);
  }

  const hasText = (v: unknown) => Boolean(String(v || '').trim());
  const talents = personIds
    .map((id) => {
      const p = peopleMap.get(id);
      const count = creditCounts.get(id) || Number(p?.film_count || 0);
      const hasSocial = [
        'instagram_url', 'twitter_url', 'tiktok_url',
        'facebook_url', 'youtube_channel_id', 'youtube_handle',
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
      return {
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
    })
    .filter(Boolean);

  return { talents, seeded: true };
}

// --------------------------------------------------------- Detail Loaders ----

export async function loadCinemaDetailData(cinema: any) {
  if (!cinema?.id) return { showtimes: [], nearbyCinemas: [], selectedDate: getZonedClock().date, seeded: false };
  const today = getZonedClock().date;

  const [showsRes, cityRes, fbRes] = await Promise.all([
    safeSsrQuery(
      supabaseServer
        .from('showtimes')
        .select(`
          *,
          films(
            id, slug, title, year, poster_url,
            backdrop_url, average_rating, liked_percent,
            status, coming_soon, is_in_cinemas,
            synopsis,
            film_genres(genres(name))
          )
        `)
        .eq('cinema_id', cinema.id)
        .gte('show_date', today)
        .eq('is_available', true)
        .order('show_date')
        .order('show_time'),
      { data: [] } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('cinemas')
        .select('id, name, address, city, logo_url, chain')
        .eq('city', cinema.city || '')
        .eq('is_active', true)
        .neq('id', cinema.id)
        .limit(4),
      { data: [] } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('cinemas')
        .select('id, name, address, city, logo_url, chain')
        .eq('is_active', true)
        .neq('id', cinema.id)
        .limit(4),
      { data: [] } as any,
    ),
  ]);

  const nearby = [...(cityRes?.data || [])];
  if (nearby.length < 4) {
    const seen = new Set(nearby.map((c: any) => c.id));
    for (const c of fbRes?.data || []) {
      if (!seen.has(c.id)) {
        nearby.push(c);
        seen.add(c.id);
        if (nearby.length >= 4) break;
      }
    }
  }

  return {
    showtimes: showsRes?.data || [],
    nearbyCinemas: nearby,
    selectedDate: today,
    seeded: true,
  };
}

export async function loadCompanyDetailData(baseComp: any, slug: string) {
  if (!baseComp) return null;
  const comp: any = { ...baseComp };
  const lowerSlug = String(slug || comp.slug || '').toLowerCase();
  const nameLower = String(comp.name || '').toLowerCase();
  const isAcademy =
    comp.company_type === 'academy' ||
    lowerSlug.includes('academy') ||
    lowerSlug.includes('institute') ||
    nameLower.includes('academy') ||
    nameLower.includes('institute');

  if (isAcademy) comp.company_type = 'academy';

  const isCompUUID = UUID_RE.test(String(comp.id || ''));
  let fcLinks: any[] = [];
  let repLinks: any[] = [];
  let linkedChannels: any[] = [];
  let playsData: any[] = [];

  if (isCompUUID) {
    const [fcRes, repRes, chanRes, playsRes] = await Promise.all([
      safeSsrQuery(
        supabaseServer
          .from('film_companies')
          .select(`
            role,
            films (
              id, title, year, poster_url, backdrop_url, liked_percent, average_rating,
              slug, box_office_domestic, box_office_worldwide, box_office_opening_weekend,
              box_office_currency, budget, view_count, release_type,
              film_genres ( genres ( name ) )
            )
          `)
          .eq('company_id', comp.id),
        { data: [] } as any,
      ),
      safeSsrQuery(
        supabaseServer
          .from('talent_representations')
          .select(`
            id, representation_type, agent_name, contact_email, contact_phone, booking_url, is_primary, notes,
            people ( id, name, slug, photo_url, known_for_department, gender, bio )
          `)
          .eq('company_id', comp.id),
        { data: [] } as any,
      ),
      safeSsrQuery(
        supabaseServer.from('channels').select('*').eq('owner_company_id', comp.id),
        { data: [] } as any,
      ),
      safeSsrQuery(
        (() => {
          const safeCompName = String(comp.name || '').replace(/[,()]/g, ' ').trim();
          return supabaseServer
            .from('plays')
            .select('*')
            .or(`producer.ilike.%${safeCompName}%,venue.ilike.%${safeCompName}%`)
            .order('run_start_date', { ascending: false, nullsFirst: false });
        })(),
        { data: [] } as any,
      ),
    ]);
    fcLinks = fcRes?.data || [];
    repLinks = repRes?.data || [];
    linkedChannels = chanRes?.data || [];
    playsData = playsRes?.data || [];
  }

  const filmMap = new Map<string, any>();
  for (const link of fcLinks) {
    if (link.films?.id) {
      const existing = filmMap.get(link.films.id);
      filmMap.set(link.films.id, {
        film: link.films,
        role: link.role || existing?.role || 'production',
      });
    }
  }

  comp.filmsWithRole = Array.from(filmMap.values());
  comp.representedTalents = repLinks
    .map((r: any) => (r.people ? { ...r.people, representation: r } : null))
    .filter((p: any) => p && p.id);
  comp.linkedChannels = linkedChannels;
  comp.stagePlays = playsData.map((p: any) => ({
    ...p,
    liveStatus: derivePlayStatus(p),
    dateLabel: getPlayDateLabel(p),
  }));
  comp.frequentCollaborators = [];
  comp.founderPeople = [];

  if (comp.founder_name) {
    const parts = String(comp.founder_name)
      .split(/\s*(?:&|,|\band\b)\s*/i)
      .map((p) => p.replace(/\([^)]*\)/g, '').replace(/\b(mfr|ofr|con|mon)\b/gi, '').trim())
      .filter((p) => p.length >= 3);
    if (parts.length > 0) {
      const foundersRes = await safeSsrQuery(
        supabaseServer
          .from('people')
          .select('id, name, slug')
          .or(parts.map((n) => `name.ilike.%${n.replace(/[%_,()]/g, ' ').trim()}%`).join(','))
          .limit(8),
        { data: [] } as any,
      );
      comp.founderPeople = foundersRes?.data || [];
    }
  }

  return comp;
}

function parseDurationToSeconds(durationStr?: string, totalSeconds?: number) {
  if (totalSeconds && totalSeconds > 0) return totalSeconds;
  if (!durationStr) return 0;
  const parts = String(durationStr).trim().split(':').map(Number);
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function isRegularMovieVideo(video: any) {
  if (video.film_id) return true;
  const totalSecs = parseDurationToSeconds(video.duration, video.totalSeconds);
  if (totalSecs > 0 && totalSecs < 1200) return false;
  const titleLower = String(video.title || '').toLowerCase();
  const shortKeywords = [
    '#shorts', '#short', 'shorts', 'bts', 'behind the scene',
    'behind the scenes', 'bloopers', 'teaser', 'trailer',
    'scene', 'clip', 'snippet', 'skit',
  ];
  if (shortKeywords.some((kw) => titleLower.includes(kw)) && totalSecs < 2100) return false;
  if (totalSecs > 0) return totalSecs >= 1200;
  return true;
}

export async function loadChannelDetailData(ch: any) {
  if (!ch?.id) return { owner: null, relatedChannels: [], videos: [], seeded: false };

  const [ownerRes, relatedRes, dbVidRes, linkedVidRes, directRes] = await Promise.all([
    ch.owner_person_id
      ? safeSsrQuery(
          supabaseServer
            .from('people')
            .select('id, name, photo_url, known_for_department, slug')
            .eq('id', ch.owner_person_id)
            .maybeSingle(),
          { data: null } as any,
        )
      : Promise.resolve({ data: null }),
    safeSsrQuery(
      supabaseServer
        .from('channels')
        .select('id, name, channel_handle, thumbnail_url, subscriber_count, slug')
        .neq('id', ch.id)
        .limit(3),
      { data: [] } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('channel_videos')
        .select('id, video_id, title, thumbnail_url, published_at, duration_seconds, film_id, is_hidden')
        .eq('channel_id', ch.id)
        .neq('is_hidden', true)
        .order('published_at', { ascending: false })
        .limit(300),
      { data: [] } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('channel_videos')
        .select('id, video_id, title, thumbnail_url, published_at, duration_seconds, film_id, is_hidden')
        .eq('channel_id', ch.id)
        .not('film_id', 'is', null)
        .neq('is_hidden', true)
        .limit(200),
      { data: [] } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('films')
        .select('id, title, poster_url, source_video_id, runtime_minutes, release_date, year, view_count')
        .eq('streaming_links->>youtube_channel_id', ch.id)
        .limit(200),
      { data: [] } as any,
    ),
  ]);

  const mergedMap = new Map<string, any>();
  for (const v of [...(linkedVidRes?.data || []), ...(dbVidRes?.data || [])]) {
    if (v?.video_id && !mergedMap.has(v.video_id)) mergedMap.set(v.video_id, v);
  }

  const formatted: any[] = Array.from(mergedMap.values()).map((v) => {
    const totalSecs = v.duration_seconds || 0;
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return {
      videoId: v.video_id,
      title: v.title || 'Untitled Video',
      thumbnail: v.thumbnail_url || `https://i.ytimg.com/vi/${v.video_id}/mqdefault.jpg`,
      publishedAt: v.published_at,
      duration: totalSecs ? `${mins}:${secs < 10 ? '0' : ''}${secs}` : '',
      totalSeconds: totalSecs,
      viewCount: 0,
      film_id: v.film_id,
    };
  });

  for (const f of directRes?.data || []) {
    const key = f.source_video_id || `film-${f.id}`;
    const existingIdx = formatted.findIndex(
      (v) => v.film_id === f.id || (f.source_video_id && v.videoId === f.source_video_id),
    );
    const totalSecs = (f.runtime_minutes || 0) * 60;
    const durationStr = totalSecs ? `${Math.floor(totalSecs / 60)}:00` : '';
    if (existingIdx >= 0) {
      formatted[existingIdx] = {
        ...formatted[existingIdx],
        film_id: formatted[existingIdx].film_id || f.id,
        viewCount: f.view_count || formatted[existingIdx].viewCount,
      };
    } else {
      formatted.push({
        videoId: key,
        title: f.title || 'Untitled Film',
        thumbnail: f.poster_url || (f.source_video_id ? `https://i.ytimg.com/vi/${f.source_video_id}/hqdefault.jpg` : null),
        publishedAt: f.release_date || (f.year ? `${f.year}-01-01` : null),
        duration: durationStr,
        totalSeconds: totalSecs,
        viewCount: f.view_count || 0,
        film_id: f.id,
      });
    }
  }

  return {
    owner: ownerRes?.data || null,
    relatedChannels: relatedRes?.data || [],
    videos: formatted.filter(isRegularMovieVideo),
    seeded: true,
  };
}

export async function loadPlayDetailData(play: any) {
  if (!play?.id) return null;
  const [credRes, imgRes, compRes] = await Promise.all([
    safeSsrQuery(
      supabaseServer
        .from('stage_credits')
        .select(`*, person:people ( id, name, slug, photo_url, known_for_department )`)
        .eq('play_id', play.id)
        .order('billing_order', { ascending: true }),
      { data: [] } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('play_images')
        .select('*')
        .eq('play_id', play.id)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      { data: [] } as any,
    ),
    play.producer?.trim()
      ? safeSsrQuery(
          supabaseServer
            .from('companies')
            .select('id, name, slug, logo_url, company_type')
            .ilike('name', `%${play.producer.trim()}%`)
            .limit(1)
            .maybeSingle(),
          { data: null } as any,
        )
      : Promise.resolve({ data: null }),
  ]);

  return {
    ...play,
    status: derivePlayStatus(play),
    credits: credRes?.data || [],
    images: imgRes?.data || [],
    company: compRes?.data || null,
  };
}

export async function loadCriticDetailData(critic: any) {
  if (!critic?.id) return null;
  const revRes = await safeSsrQuery(
    supabaseServer
      .from('critic_reviews')
      .select(`
        *,
        film:films ( id, title, year, poster_url, backdrop_url, slug, genres, runtime_minutes, content_type ),
        play:plays ( id, title, year, poster_url, banner_url, slug, venue )
      `)
      .or(`critic_id.eq.${critic.id},critic_name.ilike.%${critic.name}%`)
      .order('created_at', { ascending: false }),
    { data: [] } as any,
  );
  const safeReviews = revRes?.data || [];
  const coverage = classifyCriticCoverage({
    beats: critic.beats,
    reviews: safeReviews,
    title: critic.title,
    bio: critic.bio,
  });
  return {
    ...critic,
    reviews: safeReviews,
    coverage_type: coverage.coverageType,
    film_count: coverage.filmCount,
    play_count: coverage.playCount,
    is_stage_focused: coverage.isStageFocused,
    has_both_media: coverage.hasBothMedia,
  };
}

export async function loadOpportunityDetailData(slug: string) {
  const res = await safeSsrQuery(
    supabaseServer
      .from('marketplace_opportunities')
      .select(`
        *,
        company:companies(id, name, slug, logo_url),
        film:films(id, title, slug, year, poster_url),
        roles:marketplace_opportunity_roles(*)
      `)
      .eq(UUID_RE.test(slug) ? 'id' : 'slug', slug)
      .maybeSingle(),
    { data: null } as any,
  );
  const row = res?.data;
  if (!row || row.status !== 'published' || row.moderation_status !== 'approved') return null;

  let studioProductions: any[] = [];
  if (row.company_id) {
    const fcRes = await safeSsrQuery(
      supabaseServer
        .from('film_companies')
        .select(`
          role,
          films (
            id, title, year, slug, poster_url,
            box_office_domestic, box_office_worldwide, box_office_currency, view_count, average_rating
          )
        `)
        .eq('company_id', row.company_id)
        .limit(8),
      { data: [] } as any,
    );
    studioProductions = (fcRes?.data || [])
      .map((l: any) => l.films)
      .filter(Boolean)
      .sort((a: any, b: any) => (b.year || 0) - (a.year || 0))
      .slice(0, 4);
  }
  const { original_text: _omitted, ...publicRow } = row;
  return { ...publicRow, studio_productions: studioProductions };
}

export async function loadEquipmentDetailData(slug: string) {
  const res = await safeSsrQuery(
    supabaseServer
      .from('marketplace_equipment_listings')
      .select(`*, company:companies(id, name, slug, logo_url)`)
      .eq(UUID_RE.test(slug) ? 'id' : 'slug', slug)
      .maybeSingle(),
    { data: null } as any,
  );
  const row = res?.data;
  if (!row || row.status !== 'published' || row.moderation_status !== 'approved') return null;

  let ownerPerson = null;
  if (row.specs?.owner_person_id) {
    const pRes = await safeSsrQuery(
      supabaseServer
        .from('people')
        .select('id, name, slug, profession, profile_image_url')
        .eq('id', row.specs.owner_person_id)
        .maybeSingle(),
      { data: null } as any,
    );
    ownerPerson = pRes?.data || null;
  }
  return { ...row, owner_person: ownerPerson };
}

export async function loadFilmReviewsData(film: any) {
  if (!film?.id) return { film: null, criticsList: [], audienceList: [], seeded: false };

  const genres = (film.film_genres || [])
    .map((fg: any) => fg.genres?.name || fg.name || (typeof fg === 'string' ? fg : null))
    .filter(Boolean);

  let directorName = film.director || null;
  if (!directorName && Array.isArray(film.credits)) {
    const dirCredit = film.credits.find((c: any) => String(c.role || '').toLowerCase().includes('director'));
    if (dirCredit?.people?.name) directorName = dirCredit.people.name;
  }

  const [critRes, revRes] = await Promise.all([
    safeSsrQuery(
      supabaseServer
        .from('critic_reviews')
        .select('*, critic:critics(id, name, slug, avatar_url, publication, is_verified)')
        .eq('film_id', film.id)
        .order('is_featured', { ascending: false })
        .order('created_at', { ascending: false }),
      { data: [] } as any,
    ),
    safeSsrQuery(
      supabaseServer
        .from('reviews')
        .select('*, users:user_id(id, name, avatar_url)')
        .eq('film_id', film.id)
        .order('created_at', { ascending: false })
        .limit(100),
      { data: [] } as any,
    ),
  ]);

  return {
    film: { ...film, genres, director: directorName },
    criticsList: critRes?.data || [],
    audienceList: revRes?.data || [],
    seeded: true,
  };
}

export async function loadWatchPlatformData(platformId: string) {
  const filter = platformFilter(platformId);
  if (!filter) return { films: [], totalCount: 0, seeded: false };

  const res = await safeSsrQuery(
    supabaseServer
      .from('films')
      .select(`
        id, title, slug, poster_url, backdrop_url, year, language, genres,
        runtime_minutes, view_count, average_rating, liked_percent, audience_rating, synopsis, tagline,
        tmdb_rating, nfvcb_rating, countries, content_type, youtube_watch_url,
        release_type, streaming_links, source, is_in_cinemas, created_at,
        series_id, episode_number, season_number, episode_count, season_count,
        film_genres(genres(name))
      `)
      .or(filter)
      .order('created_at', { ascending: false })
      .limit(200),
    { data: null, error: true } as any,
  );

  if (res?.error || !res?.data) return { films: [], totalCount: 0, seeded: false };

  const mapped = res.data.map((f: any) => {
    const related = f.film_genres?.map((fg: any) => fg.genres?.name).filter(Boolean) || [];
    return {
      ...f,
      genres: related.length > 0 ? related : Array.isArray(f.genres) ? f.genres.filter(Boolean) : [],
    };
  });
  const collapsed = collapseSeriesFilms(mapped);
  return { films: collapsed, totalCount: collapsed.length, seeded: collapsed.length > 0 };
}
