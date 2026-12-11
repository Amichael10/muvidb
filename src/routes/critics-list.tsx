import { data } from 'react-router';
import { CACHE_OK } from '../lib/seo';
import { loadCriticsDirectory } from '../lib/ssrLoaders.server';

export { default } from '../pages/CriticsList';

export async function loader() {
  const payload = await loadCriticsDirectory();
  return data(payload, { headers: { 'Cache-Control': CACHE_OK } });
}

export function meta() {
  const title = 'African Film & Theatre Critics | MuviDB';
  const description =
    'Explore verified African cinema and theatre critics, publications, ratings, and editorial reviews on MuviDB.';
  return [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow' },
    { tagName: 'link', rel: 'canonical', href: 'https://muvidb.com/critics' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: 'https://muvidb.com/critics' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}

export function headers() {
  return { 'Cache-Control': CACHE_OK };
}
