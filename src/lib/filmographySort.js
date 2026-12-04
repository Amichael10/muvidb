import { canonicalizeRole } from './creditRoles';
import { isPortraitPoster } from './deduplicator';

export function getCreditBoxOfficeAmount(credit) {
  const film = credit?.films || {};
  const source = film.streaming_links?.box_office?.source || film.box_office_source;
  if (!source && !film.box_office_domestic) return 0;
  const dom = film.streaming_links?.box_office?.domestic || film.box_office_domestic || 0;
  return typeof dom === 'number' ? dom : parseFloat(dom) || 0;
}

export function getCreditViewCount(credit) {
  const raw = credit?.video?.view_count ?? credit?.films?.view_count ?? 0;
  return typeof raw === 'number' ? raw : parseInt(raw, 10) || 0;
}

export function hasCreditPortraitPoster(credit) {
  const poster = credit?.films?.poster_url || '';
  return Boolean(poster && !String(poster).includes('placeholder') && isPortraitPoster(poster));
}

/**
 * Score a credit inside its release year so portrait-poster films appear first
 * cleanly unless a same-year film is a hit with high view rate or a cinema
 * release with strong box office or prominent billing/role.
 */
export function scoreCreditWithinYear(credit) {
  const film = credit?.films || {};
  let score = 0;

  if (hasCreditPortraitPoster(credit)) {
    score += 5000;
  }

  const relType = String(film.release_type || '').toLowerCase();
  const boxOffice = getCreditBoxOfficeAmount(credit);
  const isCinema =
    relType === 'cinema' ||
    relType === 'theatrical' ||
    Boolean(film.is_in_cinemas) ||
    boxOffice > 0;

  const role = canonicalizeRole(credit?.role);
  const billingOrder = credit?.billing_order ?? 99;
  const isMajorCrew = ['director', 'creator', 'writer', 'producer'].includes(role);

  const roleProminence =
    billingOrder <= 1
      ? 2200
      : billingOrder <= 3
        ? 1500
        : billingOrder <= 6
          ? 800
          : isMajorCrew
            ? 1600
            : 0;

  if (isCinema) {
    score += 3600;
    if (boxOffice >= 500_000_000) score += 4500;
    else if (boxOffice >= 100_000_000) score += 3500;
    else if (boxOffice >= 20_000_000) score += 2500;
    else if (boxOffice > 0) score += 1600;
    score += roleProminence;
  } else {
    score += Math.floor(roleProminence * 0.45);
  }

  const views = getCreditViewCount(credit);
  if (views >= 1_000_000) score += 6200;
  else if (views >= 500_000) score += 5300;
  else if (views >= 250_000) score += 3200;
  else if (views >= 100_000) score += 1800;
  else if (views > 0) score += Math.min(700, Math.floor(Math.log10(views + 1) * 120));

  return score;
}

/**
 * Filter credits for a canonical role and sort by:
 * 1. Explicit creator rearrangement (`customFilmOrder`) when set
 * 2. Release year descending
 * 3. Within-year visual & prominence score (portrait poster first, except high
 *    view rate or cinema release with strong box office/role)
 * 4. Billing order ascending, then view count descending
 */
export function sortPersonCreditsByRole(credits, role, customFilmOrder = []) {
  const orderList = Array.isArray(customFilmOrder) ? customFilmOrder : [];
  const customOrderMap = new Map();
  orderList.forEach((filmId, idx) => {
    if (filmId && !customOrderMap.has(filmId)) customOrderMap.set(filmId, idx);
  });

  return (credits || [])
    .filter((credit) => canonicalizeRole(credit.role) === role)
    .sort((a, b) => {
      if (customOrderMap.size > 0) {
        const idA = a.films?.id || a.film_id;
        const idB = b.films?.id || b.film_id;
        const idxA = idA && customOrderMap.has(idA) ? customOrderMap.get(idA) : Number.MAX_SAFE_INTEGER;
        const idxB = idB && customOrderMap.has(idB) ? customOrderMap.get(idB) : Number.MAX_SAFE_INTEGER;
        if (idxA !== idxB) return idxA - idxB;
      }

      const yearA = a.films?.year || 0;
      const yearB = b.films?.year || 0;
      if (yearA !== yearB) return yearB - yearA;

      const scoreDiff = scoreCreditWithinYear(b) - scoreCreditWithinYear(a);
      if (scoreDiff !== 0) return scoreDiff;

      const billingDiff = (a.billing_order ?? 99) - (b.billing_order ?? 99);
      if (billingDiff !== 0) return billingDiff;

      return getCreditViewCount(b) - getCreditViewCount(a);
    });
}
