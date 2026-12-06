import { CACHE_OK } from '../lib/seo';

export { default } from '../pages/marketplace/MarketplaceHome';

export function meta() {
  const title = 'MuviDB Marketplace | Nollywood Casting Calls, Talent & Film Gear';
  const description =
    'Discover verified Nigerian casting calls, crew jobs, camera & lighting equipment rentals, and Nollywood talent profiles on MuviDB Marketplace.';
  return [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow' },
    { tagName: 'link', rel: 'canonical', href: 'https://muvidb.com/marketplace' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: 'https://muvidb.com/marketplace' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}

export function headers() {
  return { 'Cache-Control': CACHE_OK };
}
