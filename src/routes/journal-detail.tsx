import { data } from 'react-router';
import { CACHE_OK, CACHE_404, toMeta } from '../lib/seo';
import { baseUrlFrom, journalDetailSeo } from '../lib/seo.server';

export { default } from '../pages/JournalDetail';

export async function loader({
  request,
  params,
}: {
  request: Request;
  params: { slug?: string };
}) {
  const base = baseUrlFrom(request);
  const { seo, status, post, related } = await journalDetailSeo(base, params.slug || '');
  return data(
    { seo, post, related },
    { status, headers: { 'Cache-Control': status === 404 ? CACHE_404 : CACHE_OK } }
  );
}

export function meta({ data: loaderData }: { data?: { seo?: any } }) {
  return toMeta(loaderData?.seo);
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return { 'Cache-Control': loaderHeaders.get('Cache-Control') || CACHE_OK };
}
