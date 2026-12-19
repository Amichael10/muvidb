import { data } from 'react-router';
import { CACHE_OK, toMeta } from '../lib/seo';
import { baseUrlFrom, journalListSeo } from '../lib/seo.server';

export { default } from '../pages/JournalList';

export async function loader({ request }: { request: Request }) {
  const base = baseUrlFrom(request);
  const { seo, status, posts } = await journalListSeo(base);
  return data({ seo, posts }, { status, headers: { 'Cache-Control': CACHE_OK } });
}

export function meta({ data: loaderData }: { data?: { seo?: any } }) {
  return toMeta(loaderData?.seo);
}

export function headers() {
  return { 'Cache-Control': CACHE_OK };
}
