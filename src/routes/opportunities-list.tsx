import { data } from 'react-router';
import { CACHE_OK } from '../lib/seo';
import { loadPublicOpportunities } from '../lib/ssrLoaders.server';

export { default } from '../pages/marketplace/OpportunitiesDirectory';

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const payload = await loadPublicOpportunities({
    discipline: url.searchParams.get('discipline') || '',
    city: url.searchParams.get('city') || '',
    q: url.searchParams.get('q') || '',
    paidOnly: url.searchParams.get('paid_only') === '1',
    limit: 24,
  });
  return data(payload, { headers: { 'Cache-Control': CACHE_OK } });
}

export function meta() {
  const title = 'Nollywood Casting Calls & Auditions | MuviDB';
  const description =
    'Browse open Nollywood casting calls, auditions, crew openings, and theatre roles across Nigeria and Africa on MuviDB.';
  return [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow' },
    { tagName: 'link', rel: 'canonical', href: 'https://muvidb.com/casting-calls' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: 'https://muvidb.com/casting-calls' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}

export function headers() {
  return { 'Cache-Control': CACHE_OK };
}
