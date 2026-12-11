import { data } from 'react-router';
import { CACHE_OK } from '../lib/seo';
import { loadPublicTalents } from '../lib/ssrLoaders.server';

export { default } from '../pages/marketplace/TalentsDirectory';

export async function loader() {
  const payload = await loadPublicTalents();
  return data(payload, { headers: { 'Cache-Control': CACHE_OK } });
}

export function meta() {
  const title = 'Verified Nollywood Actors, Crew & Talents | MuviDB';
  const description =
    'Browse verified African actors, directors, cinematographers, and production crew open for casting and bookings on MuviDB.';
  return [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow' },
    { tagName: 'link', rel: 'canonical', href: 'https://muvidb.com/talents' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: 'https://muvidb.com/talents' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}

export function headers() {
  return { 'Cache-Control': CACHE_OK };
}
