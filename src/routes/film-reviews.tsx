import { data } from 'react-router';
import { filmReviewsSeo, baseUrlFrom } from '../lib/seo.server';
import { loadFilmReviewsData } from '../lib/ssrLoaders.server';
import { toMeta, CACHE_OK, CACHE_404 } from '../lib/seo';

export { default } from '../pages/FilmReviews';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  const { seo, status, data: rawFilm } = await filmReviewsSeo(String(params.slug), base);
  const extra = rawFilm ? await loadFilmReviewsData(rawFilm) : { film: null, criticsList: [], audienceList: [], seeded: false };
  return data({ seo, ...extra }, {
    status,
    headers: { 'Cache-Control': status === 200 ? CACHE_OK : CACHE_404 },
  });
}

export function meta({ data: d }: { data: any }) {
  return toMeta(d?.seo);
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return { 'Cache-Control': loaderHeaders.get('Cache-Control') ?? CACHE_OK };
}
