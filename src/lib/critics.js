import { supabase } from './supabase';
import { authHeaders } from './apiAuth';

const STAGE_TERM_RE = /\b(stage|theatre|theater|dramaturg|live performance|stagecraft|playwright)\b/i;
const FILM_TERM_RE = /\b(film|cinema|nollywood|movie|screenplay|box office|streaming|tv)\b/i;

/**
 * Derive a critic's internal media coverage ('theatre' | 'film' | 'both')
 * from their actual reviewed titles (play_id vs film_id), beats, and bio/title.
 * @param {{ beats?: any[], reviews?: any[], filmCount?: number, playCount?: number, title?: string, bio?: string }} [input]
 */
export function classifyCriticCoverage({
  beats = [],
  reviews = [],
  filmCount: explicitFilmCount,
  playCount: explicitPlayCount,
  title = '',
  bio = '',
} = {}) {
  const safeReviews = Array.isArray(reviews) ? reviews : [];
  const filmCount =
    typeof explicitFilmCount === 'number'
      ? explicitFilmCount
      : safeReviews.filter((r) => Boolean(r?.film_id || r?.film)).length;
  const playCount =
    typeof explicitPlayCount === 'number'
      ? explicitPlayCount
      : safeReviews.filter((r) => Boolean(r?.play_id || r?.play)).length;

  const beatList = Array.isArray(beats) ? beats.filter(Boolean).map(String) : [];
  const hasStageBeat = beatList.some((b) => STAGE_TERM_RE.test(b));
  const hasFilmBeat = beatList.some((b) => FILM_TERM_RE.test(b));

  let coverageType = 'film';
  if (playCount > 0 && filmCount > 0) {
    coverageType = 'both';
  } else if (playCount > 0) {
    coverageType = hasFilmBeat ? 'both' : 'theatre';
  } else if (filmCount > 0) {
    coverageType = hasStageBeat ? 'both' : 'film';
  } else if (hasStageBeat && hasFilmBeat) {
    coverageType = 'both';
  } else if (hasStageBeat) {
    coverageType = 'theatre';
  } else if (hasFilmBeat) {
    coverageType = 'film';
  } else {
    const profileText = `${title || ''} ${bio || ''}`;
    if (STAGE_TERM_RE.test(profileText) && !FILM_TERM_RE.test(profileText)) {
      coverageType = 'theatre';
    }
  }

  return {
    coverageType,
    filmCount,
    playCount,
    isStageFocused: coverageType === 'theatre',
    hasBothMedia: coverageType === 'both',
  };
}

export function getCriticCoverageLabel(coverageType) {
  if (coverageType === 'theatre') return 'Stage & Theatre';
  if (coverageType === 'both') return 'Film & Theatre';
  return 'Film & Cinema';
}

export function getReviewTarget(review) {
  const hasFilm = Boolean(review?.film && (review.film.id || review.film.title || review.film.slug));
  const hasPlay = Boolean(review?.play && (review.play.id || review.play.title || review.play.slug));
  const target = hasFilm ? review.film : hasPlay ? review.play : {};
  const isPlay = hasPlay && !hasFilm;
  const href = review?.film?.slug
    ? `/films/${review.film.slug}`
    : review?.play?.slug
      ? `/plays/${review.play.slug}`
      : null;

  return {
    target,
    isPlay,
    href,
    kindLabel: isPlay ? 'Stage Play' : 'Film',
    shortLabel: isPlay ? 'Play' : 'Film',
  };
}

export function inferRatingScale(reviews = []) {
  const nums = (Array.isArray(reviews) ? reviews : [])
    .map((r) => (r?.rating !== null && r?.rating !== undefined ? Number(r.rating) : NaN))
    .filter((n) => !Number.isNaN(n));
  if (!nums.length) return 10;
  const max = Math.max(...nums);
  if (max <= 5) return 5;
  if (max <= 10) return 10;
  return 100;
}

export function formatScaleRating(rawRating, scale = 10) {
  if (rawRating === null || rawRating === undefined || rawRating === '') return null;
  const num = Number(rawRating);
  if (Number.isNaN(num)) return null;
  const effectiveScale = scale === 5 && num > 5 ? (num <= 10 ? 10 : 100) : scale;
  const valueText = Number.isInteger(num) ? String(num) : Number(num.toFixed(1)).toString();
  return `${valueText}/${effectiveScale}`;
}

/**
 * Fetch all verified critics (film & stage/theatre) ordered by name
 */
export async function fetchCritics() {
  const { data: critics, error } = await supabase
    .from('critics')
    .select('*')
    .order('name', { ascending: true });

  if (error) {
    console.error('Error fetching critics:', error);
    return [];
  }

  // Also fetch review metadata (counts, average rating, latest review across films & plays)
  const { data: reviews } = await supabase
    .from('critic_reviews')
    .select(`
      id,
      critic_id,
      film_id,
      play_id,
      rating,
      quote,
      created_at,
      film:films (
        id,
        title,
        year,
        poster_url,
        slug,
        genres
      ),
      play:plays (
        id,
        title,
        year,
        poster_url,
        banner_url,
        slug,
        venue
      )
    `)
    .order('created_at', { ascending: false });

  const stats = {};
  (reviews || []).forEach((r) => {
    if (!r.critic_id) return;
    if (!stats[r.critic_id]) {
      stats[r.critic_id] = {
        count: 0,
        filmCount: 0,
        playCount: 0,
        ratings: [],
        latestReview: r,
      };
    }
    stats[r.critic_id].count += 1;
    if (r.film_id || r.film) stats[r.critic_id].filmCount += 1;
    if (r.play_id || r.play) stats[r.critic_id].playCount += 1;
    if (r.rating !== null && r.rating !== undefined) {
      stats[r.critic_id].ratings.push(Number(r.rating));
    }
  });

  return (critics || []).map((c) => {
    const criticStat = stats[c.id];
    const reviewCount = criticStat ? criticStat.count : 0;
    const filmCount = criticStat ? criticStat.filmCount : 0;
    const playCount = criticStat ? criticStat.playCount : 0;
    const ratings = criticStat ? criticStat.ratings : [];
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
      latest_review: criticStat?.latestReview || null,
    };
  });
}

/**
 * Fetch a single critic by slug with all their linked reviews, films & plays
 */
export async function fetchCriticBySlug(slug) {
  const cleanSlug = String(slug || '').trim();
  const { data: critic, error } = await supabase
    .from('critics')
    .select('*')
    .ilike('slug', cleanSlug.replace(/[\\%_]/g, '\\$&'))
    .maybeSingle();

  if (error || !critic) {
    console.error('Error fetching critic by slug:', error);
    return null;
  }

  // Fetch reviews linked via critic_id or matching critic_name
  const { data: reviews, error: revError } = await supabase
    .from('critic_reviews')
    .select(`
      *,
      film:films (
        id,
        title,
        year,
        poster_url,
        backdrop_url,
        slug,
        genres,
        runtime_minutes,
        content_type
      ),
      play:plays (
        id,
        title,
        year,
        poster_url,
        banner_url,
        slug,
        venue
      )
    `)
    .or(`critic_id.eq.${critic.id},critic_name.ilike.%${critic.name}%`)
    .order('created_at', { ascending: false });

  if (revError) {
    console.error('Error fetching critic reviews:', revError);
  }

  const safeReviews = reviews || [];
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

/**
 * Upsert a critic record (Admin)
 */
export async function upsertCritic(criticData) {
  const { review_count, created_at, updated_at, ...validData } = criticData;
  const payload = {
    ...validData,
    slug: validData.slug || (validData.name ? validData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') : 'critic'),
    updated_at: new Date().toISOString()
  };

  const onConflict = validData.id ? 'id' : 'slug';

  const { data, error } = await supabase
    .from('critics')
    .upsert(payload, { onConflict })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Delete a critic record (Admin)
 */
export async function deleteCritic(criticId) {
  const { error } = await supabase
    .from('critics')
    .delete()
    .eq('id', criticId);

  if (error) throw error;
  return true;
}

/**
 * Upsert a critic review (Admin)
 * Links a critic to a film with a quote, star rating, and optional source URL.
 */
export async function upsertCriticReview(reviewData) {
  const { source_publication, ...rest } = reviewData || {};
  const payload = {
    ...rest,
    publication: rest.publication ?? source_publication ?? null,
    updated_at: new Date().toISOString(),
  };

  try {
    const res = await fetch('/api/critic-videos?action=publish-direct', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.review) return json.review;
  } catch {
    // Fall back to direct Supabase query below
  }

  if (payload.id) {
    const { data, error } = await supabase
      .from('critic_reviews')
      .update(payload)
      .eq('id', payload.id)
      .select('*, film:films(id, title, year, poster_url)')
      .single();
    if (error) throw error;
    return data;
  }

  const { data: existing } = await supabase
    .from('critic_reviews')
    .select('id')
    .eq('critic_id', payload.critic_id)
    .eq('film_id', payload.film_id)
    .maybeSingle();

  if (existing?.id) {
    const { data, error } = await supabase
      .from('critic_reviews')
      .update(payload)
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('critic_reviews')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function _legacyUpsertCriticReview(reviewData) {
  const { data, error } = await supabase
    .from('critic_reviews')
    .upsert(reviewData, { onConflict: 'critic_id,film_id' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Delete a single critic review by id (Admin)
 */
export async function deleteCriticReview(reviewId) {
  const { error } = await supabase
    .from('critic_reviews')
    .delete()
    .eq('id', reviewId);

  if (error) throw error;
  return true;
}
