const IMAGE_EXT_RE = /\.(webp|png|jpe?g|gif|avif)(\?|$)/i;

/**
 * Resolve the best display image for a casting/crew opportunity card.
 * Prefers dedicated casting poster, then image source_url, linked film poster,
 * and falls back to the hosting company's logo.
 */
export function getOpportunityPoster(opp) {
  if (!opp) return { src: null, isLogo: false };
  if (opp.poster_url) return { src: opp.poster_url, isLogo: false };
  if (opp.source_url && IMAGE_EXT_RE.test(opp.source_url)) {
    return { src: opp.source_url, isLogo: false };
  }
  if (opp.film?.poster_url) return { src: opp.film.poster_url, isLogo: false };
  if (opp.company?.logo_url) return { src: opp.company.logo_url, isLogo: true };
  return { src: null, isLogo: false };
}
