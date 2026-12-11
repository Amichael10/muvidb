import { data } from 'react-router';
import { companySeo, baseUrlFrom } from '../lib/seo.server';
import { loadCompanyDetailData } from '../lib/ssrLoaders.server';
import { toMeta, CACHE_OK, CACHE_404 } from '../lib/seo';

export { default } from '../pages/CompanyDetail';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  const slug = String(params.id);
  // Route param is :id but may be a slug or a uuid — companySeo handles both.
  const { seo, status, data: baseComp } = await companySeo(slug, base);
  const company = baseComp ? await loadCompanyDetailData(baseComp, slug) : null;
  return data({ seo, company, seeded: Boolean(company) }, {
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
