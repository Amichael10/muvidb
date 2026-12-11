import { data } from 'react-router';
import { watchSeo, baseUrlFrom } from '../lib/seo.server';
import { loadWatchPlatformData } from '../lib/ssrLoaders.server';
import { toMeta, CACHE_OK, CACHE_404 } from '../lib/seo';

export { default } from '../pages/WatchPlatform';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  const platformId = String(params.platform);
  const { seo, status } = watchSeo(platformId, base);
  const extra = status === 200 ? await loadWatchPlatformData(platformId) : { films: [], totalCount: 0, seeded: false };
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
