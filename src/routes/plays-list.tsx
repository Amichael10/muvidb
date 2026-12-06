import { CACHE_OK } from '../lib/seo';

export { default } from '../pages/PlaysList';

export function meta() {
  const title = 'Nigerian Stage Plays & Theatre | MuviDB';
  const description =
    'Discover live and archived Nigerian stage plays, theatre productions, musical dates, venues, cast, and box office rankings on MuviDB.';
  return [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow' },
    { tagName: 'link', rel: 'canonical', href: 'https://muvidb.com/plays' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: 'https://muvidb.com/plays' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}

export function headers() {
  return { 'Cache-Control': CACHE_OK };
}
