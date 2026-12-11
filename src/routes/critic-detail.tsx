import { data } from 'react-router';
import { criticSeo, baseUrlFrom } from '../lib/seo.server';
import { loadCriticDetailData } from '../lib/ssrLoaders.server';
import { toMeta, CACHE_OK, CACHE_404 } from '../lib/seo';

export { default } from '../pages/CriticDetail';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  const { seo, status, data: rawCritic } = await criticSeo(String(params.slug), base);
  const critic = rawCritic ? await loadCriticDetailData(rawCritic) : null;
  return data({ seo, critic, seeded: Boolean(critic) }, {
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
