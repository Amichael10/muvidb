import { data } from 'react-router';
import { supabaseServer } from '../lib/supabase.server';
import { CACHE_OK } from '../lib/seo';

export { default } from '../pages/BoxOffice';

export function meta() {
  const title = 'Nollywood Box Office & YouTube Earnings | MuviDB';
  const description =
    'Official Nigerian cinema box office grosses, ₦1 Billion Club rankings, stage play box office, and estimated Nollywood YouTube film earnings on MuviDB.';
  const canonical = 'https://muvidb.com/box-office';
  const image = 'https://muvidb.com/images/MuviDB%20Brand/og-image.png';
  return [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow' },
    { tagName: 'link', rel: 'canonical', href: canonical },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: canonical },
    { property: 'og:image', content: image },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:image', content: image },
    {
      'script:ld+json': {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        url: canonical,
        description,
      },
    },
  ];
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return { 'Cache-Control': loaderHeaders.get('Cache-Control') ?? CACHE_OK };
}

export async function loader() {
  try {
    const [filmsRes, playsRes, youtubeRes] = await Promise.all([
      supabaseServer
        .from('films')
        .select(`
          id,
          title,
          slug,
          year,
          poster_url,
          backdrop_url,
          genres,
          box_office_domestic,
          box_office_opening_weekend,
          box_office_currency,
          distributor,
          streaming_links,
          credits (
            role,
            person:people (
              id,
              name
            )
          ),
          film_companies (
            role,
            company:companies (
              id,
              name
            )
          )
        `)
        .gt('box_office_domestic', 0)
        .order('box_office_domestic', { ascending: false }),

      supabaseServer
        .from('plays')
        .select(`
          id,
          title,
          slug,
          year,
          poster_url,
          banner_url,
          venue,
          city,
          playwright,
          director,
          producer,
          run_start_date,
          run_end_date,
          box_office_domestic,
          box_office_tickets_sold,
          box_office_currency,
          box_office_source,
          box_office_metrics
        `)
        .gt('box_office_domestic', 0)
        .order('box_office_domestic', { ascending: false }),

      supabaseServer
        .from('films')
        .select(`
          id,
          title,
          slug,
          year,
          poster_url,
          backdrop_url,
          genres,
          view_count,
          runtime_minutes,
          duration,
          language,
          release_date,
          liked_percent,
          source_video_id,
          youtube_watch_url,
          credits (
            role,
            person:people (
              id,
              name
            )
          )
        `)
        .gt('view_count', 0)
        .order('view_count', { ascending: false })
        .limit(100)
    ]);

    const directorOnly = (credits: any[] | null | undefined) =>
      (credits || []).filter((c) => c?.role?.toLowerCase() === 'director').slice(0, 2);
    const distributorOnly = (companies: any[] | null | undefined) =>
      (companies || []).filter((fc) => fc?.role === 'distribution' || fc?.role === 'distributor');

    const films = (filmsRes.data || []).map((f: any) => ({
      ...f,
      credits: directorOnly(f.credits),
      film_companies: distributorOnly(f.film_companies),
    }));
    const plays = playsRes.data || [];
    const youtubeFilms = (youtubeRes.data || []).map((f: any) => ({
      ...f,
      credits: directorOnly(f.credits),
    }));

    return data(
      { films, plays, youtubeFilms, seeded: true },
      { headers: { 'Cache-Control': CACHE_OK } }
    );
  } catch (err) {
    console.error('Box office loader error:', err);
    return data(
      { films: [], plays: [], youtubeFilms: [], seeded: false },
      { headers: { 'Cache-Control': CACHE_OK } }
    );
  }
}
