import { data } from 'react-router';
import { personSeo, baseUrlFrom } from '../lib/seo.server';
import { toMeta, CACHE_404 } from '../lib/seo';

// Person profiles can be edited directly by admins and claimed talent. Keep
// the browser response revalidating and the edge cache short so an old
// imported DOB or other profile field does not linger after a successful save.
const PERSON_CACHE_OK = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';

export { default } from '../pages/PersonDetailV2';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  // One query serves both the SEO head and the page body — see personSeo's select.
  const { seo, status, data: person } = await personSeo(String(params.slug), base);
  return data({ seo, person }, {
    status,
    headers: { 'Cache-Control': status === 200 ? PERSON_CACHE_OK : CACHE_404 },
  });
}

export function meta({ data: d }: { data: any }) {
  return toMeta(d?.seo);
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return { 'Cache-Control': loaderHeaders.get('Cache-Control') ?? PERSON_CACHE_OK };
}
