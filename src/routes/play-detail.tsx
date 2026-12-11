import { data } from 'react-router';
import { playSeo, baseUrlFrom } from '../lib/seo.server';
import { loadPlayDetailData } from '../lib/ssrLoaders.server';
import { toMeta, CACHE_OK, CACHE_404 } from '../lib/seo';

export { default } from '../pages/PlayDetail';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  const { seo, status, data: rawPlay } = await playSeo(String(params.slug), base);
  const play = rawPlay ? await loadPlayDetailData(rawPlay) : null;
  return data({ seo, play, seeded: Boolean(play) }, {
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
