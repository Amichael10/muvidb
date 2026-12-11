import { data } from 'react-router';
import { CACHE_OK } from '../lib/seo';
import { loadPublicEquipment } from '../lib/ssrLoaders.server';

export { default } from '../pages/marketplace/EquipmentDirectory';

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const payload = await loadPublicEquipment({
    category: url.searchParams.get('category') || '',
    city: url.searchParams.get('city') || '',
    q: url.searchParams.get('q') || '',
    limit: 24,
  });
  return data(payload, { headers: { 'Cache-Control': CACHE_OK } });
}

export function meta() {
  const title = 'Film Equipment Rentals in Nigeria | MuviDB Marketplace';
  const description =
    'Rent cinema cameras, lenses, lighting, audio gear, drones, and studios from verified vendors across Lagos, Abuja & Nigeria on MuviDB.';
  return [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow' },
    { tagName: 'link', rel: 'canonical', href: 'https://muvidb.com/marketplace/equipment' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: 'https://muvidb.com/marketplace/equipment' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}

export function headers() {
  return { 'Cache-Control': CACHE_OK };
}
