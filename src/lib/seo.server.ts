import { supabaseServer } from './supabase.server';
import type { Seo } from './seo';

export type { Seo };

/**
 * Server-only SEO builders, ported from api/seo.ts.
 *
 * api/seo.ts used to intercept /films/:slug, /people/:slug, /watch/:slug,
 * /channels/:slug, /companies/:slug and /cinemas/:slug via vercel.json, read
 * dist/index.html and inject <title>/og/twitter/JSON-LD plus a synthetic
 * crawlable <main>. Framework mode no longer emits dist/index.html and now
 * server-renders the *real* page, so the synthetic body is obsolete — but the
 * meta, canonical, JSON-LD and robots rules still matter and are preserved here
 * verbatim. The sitemap half of api/seo.ts is untouched and still serves
 * /sitemap*.xml.
 */

const UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * Strip scraped YouTube affiliate/betting/Telegram promo spam from synopses
 * before putting them in <meta name="description"> or Schema.org JSON-LD.
 */
export function cleanSeoSynopsis(raw: unknown): string {
  let text = clean(raw);
  if (!text) return '';
  text = text
    .replace(/follow the link and start earning[^.!?]*[.!?]?/gi, ' ')
    .replace(/(?:and\s+)?start earning(?: money)? on\s+pocket\s*(?:option|broker)[^.!?]*[.!?]?/gi, ' ')
    .replace(/earning with pocket\s*(?:option|broker)[^.!?]*[.!?]?/gi, ' ')
    .replace(/(?:and\s+)?(?:use|with)\s+(?:the\s+)?promo\s*code\s+[A-Z0-9_-]+(?:\s+(?:to get|you will receive)[^.!?]*)?[.!?]?/gi, ' ')
    .replace(/\b(?:1xbet|bet9ja|sportybet|melbet|pocket\s*(?:option|broker)|binary\s*options?)\b[^.!?]*[.!?]?/gi, ' ')
    .replace(/subscribe to (?:our|this|the) channel[^.!?]*[.!?]?/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s,;:!-]+/, '')
    .trim();
  return text;
}

/**
 * A place/label safe to emit as structured data.
 *
 * `clean` only collapses whitespace, so corrupted rows pass straight through.
 * 73 people currently hold tails of serialised JSON in `birthplace`, e.g.
 *   \":null,\"popularity\":null,\"knownFor\":[\"acting\"],\"professions\":[]
 * which an import wrote into the column. Emitting that as schema.org
 * birthPlace hands Google malformed JSON-LD, and one invalid property can make
 * it discard the whole Person block — losing the rich result for that profile.
 *
 * Square brackets are deliberately ALLOWED: historical birthplaces legitimately
 * use them, e.g. "Rovigno, Istria, Italy [now Rovinj, Istria, Croatia]" and
 * "Putyvl, Sumy Oblast, Ukrainian SSR, USSR [now Ukraine]". An earlier version
 * of this guard rejected those two real profiles along with the junk.
 *
 * What does get dropped is the shape of serialised data rather than prose:
 * quotes, braces, backslashes, a bare `: null`, or a React className.
 */
const safeLabel = (value: unknown): string | null => {
  const text = clean(value);
  if (!text) return null;
  if (/["\\{}]/.test(text)) return null;
  if (/:\s*null/i.test(text)) return null;
  if (/className|__next|\$\$typeof/i.test(text)) return null;
  // `String(someObject)` leaves this behind. 1,018 people carry it in `awards`
  // from a stringification bug, so guard the label fields against it too.
  if (/\[object\s+\w+\]/i.test(text)) return null;
  return text;
};

/** Profiles worth indexing — mirrors isIndexablePerson in api/seo.ts. */
const isIndexablePerson = (person: any, creditCount: number) => {
  if (person?.is_verified || person?.is_spotlight) return true;
  if (Number(person?.film_count || 0) > 0) return true;
  if (creditCount > 0) return true;
  const bio = clean(person?.bio);
  if (bio.length >= 40 && person?.photo_url) return true;
  return false;
};

export const WATCH_NAMES: Record<string, string> = {
  netflix: 'Netflix', prime_video: 'Prime Video', youtube: 'YouTube',
  kava: 'Kava', docuth: 'Docuth', ebonylife: 'EbonyLife',
  circuits: 'Circuits.tv', cinema: 'In Cinemas', nollistream: 'NolliStream', homitv: 'HomiTV', filmporte: 'Filmporte',
};

/** Origin of the incoming request, replacing seo.ts's host/x-forwarded-proto read. */
export function baseUrlFrom(request: Request) {
  const url = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
  const host = request.headers.get('host') || url.host;
  return `${proto}://${host}`;
}

const keyFor = (slug: string) => (UUID_RE.test(String(slug || '').trim()) ? 'id' : 'slug');
const escapeIlike = (s: string) => String(s || '').replace(/[\\%_]/g, '\\$&');

async function resolveSlugEntity(
  runQuery: (col: 'id' | 'slug', val: string, useIlike: boolean) => PromiseLike<{ data: any }>,
  slug: string,
  timeoutMs = 6500,
): Promise<{ data: any; timedOut?: boolean }> {
  const raw = String(slug || '').trim();
  if (!raw) return { data: null };
  const col = keyFor(raw);
  const val = col === 'slug' ? raw.toLowerCase() : raw;
  const runLookup = async () => {
    const primary = await runQuery(col, val, false);
    if (primary?.data || col !== 'slug' || raw === val) return primary;
    return runQuery('slug', escapeIlike(raw), true);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      runLookup(),
      new Promise<{ data: any; timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ data: null, timedOut: true }), timeoutMs);
      }),
    ]);
  } catch {
    return { data: null, timedOut: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const crumbs = (items: { name: string; item: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem', position: i + 1, name: it.name, item: it.item,
  })),
});


const FALLBACK_OG_IMAGE = '/brand/og-image.png';

const notFound = (base: string, what: string, noun: string): Seo => ({
  title: `${what} not found | MuviDB`,
  description: `This ${noun} could not be found on MuviDB.`,
  image: `${base}${FALLBACK_OG_IMAGE}`,
  canonical: base,
  robots: 'noindex, follow',
  jsonLd: [],
});

// ---------------------------------------------------------------- person ----
export async function personSeo(slug: string, base: string) {
  const { data, timedOut } = await resolveSlugEntity(
    (col, val, useIlike) => {
      let q = supabaseServer
        .from('people')
        // Superset of the SEO head's needs and what PersonDetail renders, so one
        // round-trip serves both.
        .select(`
          *,
          person_aliases(alias),
          credits(
            id, role, character_name, billing_order,
            films(
              id, title, year, poster_url, trailer_youtube_id,
              view_count, average_rating, liked_percent, slug,
              release_type, streaming_links,
              box_office_domestic, box_office_currency, box_office_source,
              film_genres(genres(name))
            )
          ),
          person_media(
            id, media_type, category, title, description,
            url, thumbnail_url, r2_key, embed_provider, embed_id,
            duration_seconds, width, height, aspect_ratio,
            film_id, character_name, photographer_credit, year,
            is_primary, sort_order, status,
            films(
              id, title, year, poster_url, slug
            )
          ),
          talent_representations(
            id, representation_type, agent_name, contact_email, contact_phone, booking_url, is_primary,
            companies(id, name, slug, logo_url, company_type, headquarters, website, instagram_url)
          )
        `);
      q = useIlike ? q.ilike(col, val) : q.eq(col, val);
      return q.eq('person_media.status', 'approved').maybeSingle();
    },
    slug,
  );

  if (!data) {
    if (timedOut) {
      return {
        seo: {
          title: 'Profile | MuviDB',
          description: 'Discover African cinema talent, credits, and videos on MuviDB.',
          image: `${base}${FALLBACK_OG_IMAGE}`,
          canonical: `${base}/people/${slug}`,
          robots: 'index, follow',
          jsonLd: [],
        } as Seo,
        status: 200,
        data: null,
      };
    }
    return { seo: notFound(base, 'Person', 'profile'), status: 404, data: null };
  }

  const name = clean(data.name);
  const job = data.known_for_department || 'Actor';
  const creditCount = Array.isArray(data.credits) ? data.credits.length : 0;
  const canonical = `${base}/people/${data.slug || data.id}`;
  const image = data.photo_url || `${base}${FALLBACK_OG_IMAGE}`;
  const description =
    clean(data.bio).slice(0, 155) ||
    `Discover ${name}'s filmography, credits and videos on MuviDB — the home of Nollywood.`;

  // Thin stubs stay noindex so Google doesn't index empty profiles.
  // Use status 200 with noindex rather than 404 to avoid Soft 404 classification.
  if (!isIndexablePerson(data, creditCount)) {
    return {
      seo: {
        title: `${name} | MuviDB`,
        description: `${name} on MuviDB.`,
        image, canonical, robots: 'noindex, follow', jsonLd: [],
      },
      status: 200,
      data,
    };
  }

  const sameAs = [
    data.instagram_url, data.twitter_url, data.facebook_url,
    data.youtube_handle
      ? `https://youtube.com/${String(data.youtube_handle).replace(/^@?/, '@')}`
      : null,
  ].filter(Boolean);

  return {
    seo: {
      title: `${name} – Nollywood ${job} | MuviDB`,
      description, image, canonical, robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name, url: canonical, image, description, jobTitle: job,
          ...(data.date_of_birth ? { birthDate: data.date_of_birth } : {}),
          ...(safeLabel(data.birthplace) ? { birthPlace: safeLabel(data.birthplace) } : {}),
          ...(safeLabel(data.nationality) ? { nationality: safeLabel(data.nationality) } : {}),
          ...(safeLabel(data.gender) ? { gender: safeLabel(data.gender) } : {}),
          ...(sameAs.length ? { sameAs } : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'People', item: `${base}/people` },
          { name, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data,
  };
}

// ------------------------------------------------------------------ film ----
export async function filmSeo(slug: string, base: string) {
  const runFilmSeoQuery = (value: string) =>
    resolveSlugEntity(
      (col, val, useIlike) => {
        let q = supabaseServer
          .from('films')
          // Superset of what the SEO head needs and what FilmDetail renders, so one
          // round-trip serves both: film_genres(genre_id) and film_companies are for
          // the page, credits(people) for the JSON-LD cast and SSR cast table.
          .select(`
            *,
            film_genres(genre_id, genres(name)),
            film_companies(role, companies(id, name, slug, logo_url)),
            credits(id, role, character_name, billing_order, people(id, name, photo_url, popularity_score, slug))
          `);
        q = useIlike ? q.ilike(col, val) : q.eq(col, val);
        return q.eq('is_published', true).maybeSingle();
      },
      value,
    );

  let { data, timedOut } = await runFilmSeoQuery(slug);
  if (!data && !timedOut && keyFor(slug) === 'slug' && /-\d{4}$/.test(slug.trim())) {
    ({ data, timedOut } = await runFilmSeoQuery(slug.trim().replace(/-\d{4}$/, '')));
  }

  if (!data) {
    if (timedOut) {
      return {
        seo: {
          title: 'Film | MuviDB',
          description: 'Where to watch African and Nollywood films — streaming links, cast and reviews on MuviDB.',
          image: `${base}${FALLBACK_OG_IMAGE}`,
          canonical: `${base}/films/${slug}`,
          robots: 'index, follow',
          jsonLd: [],
        } as Seo,
        status: 200,
        data: null,
      };
    }
    return { seo: notFound(base, 'Film', 'title'), status: 404, data: null };
  }

  const movieTitle = clean(data.title);
  const canonical = `${base}/films/${data.slug || data.id}`;
  const image = data.backdrop_url || data.poster_url || `${base}${FALLBACK_OG_IMAGE}`;
  const description =
    cleanSeoSynopsis(data.synopsis).slice(0, 155) ||
    `Where to watch ${movieTitle} in Nigeria — streaming links, cast and details on MuviDB.`;

  const genre = (data.film_genres || []).map((fg: any) => fg.genres?.name).filter(Boolean);

  let streamingLinks: Record<string, string> = {};
  try {
    streamingLinks = typeof data.streaming_links === 'string'
      ? JSON.parse(data.streaming_links)
      : (data.streaming_links || {});
  } catch { /* ignore malformed */ }
  const watchEntries = Object.entries(streamingLinks).filter(([, v]) => !!v);
  if (data.youtube_watch_url) watchEntries.push(['youtube', data.youtube_watch_url]);

  const cast = (data.credits || [])
    .filter((c: any) => c.people)
    .sort((a: any, b: any) => (a.billing_order ?? 999) - (b.billing_order ?? 999));
  const toPerson = (c: any) => ({
    '@type': 'Person',
    name: clean(c.people.name),
    url: `${base}/people/${c.people.slug || c.people.id}`,
  });
  const actors = cast.filter((c: any) => !/direct/i.test(c.role || '')).slice(0, 10).map(toPerson);
  const directors = cast.filter((c: any) => /direct/i.test(c.role || '')).map(toPerson);

  return {
    seo: {
      title: `${movieTitle}${data.year ? ` (${data.year})` : ''} – Where to Watch | MuviDB`,
      description, image, canonical, robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Movie',
          name: movieTitle, url: canonical, image, description,
          ...(data.year ? { datePublished: `${data.year}` } : {}),
          ...(genre.length ? { genre } : {}),
          ...(data.language ? { inLanguage: data.language } : {}),
          ...(data.nfvcb_rating ? { contentRating: data.nfvcb_rating } : {}),
          ...(data.runtime_minutes ? { duration: `PT${data.runtime_minutes}M` } : {}),
          ...(actors.length ? { actor: actors } : {}),
          ...(directors.length ? { director: directors } : {}),
          ...((Number(data.tmdb_rating) > 0 || data.liked_percent != null) ? {
            aggregateRating: {
              '@type': 'AggregateRating',
              // Prefer the real TMDB score (/10); otherwise our unified "% liked" (/100).
              ratingValue: Number(data.tmdb_rating) > 0
                ? Number(data.tmdb_rating).toFixed(1)
                : String(data.liked_percent),
              bestRating: Number(data.tmdb_rating) > 0 ? '10' : '100',
              ratingCount: Math.max(1, Number(data.view_count) || 1),
            },
          } : {}),
          ...(watchEntries.length ? {
            potentialAction: watchEntries.map(([, t]) => ({ '@type': 'WatchAction', target: [t] })),
          } : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Movies', item: `${base}/browse` },
          { name: movieTitle, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data,
  };
}

// ----------------------------------------------------------------- watch ----
export function watchSeo(platform: string, base: string) {
  const platformName = WATCH_NAMES[platform];
  if (!platformName) return { seo: notFound(base, 'Platform', 'platform'), status: 404 };

  const canonical = `${base}/watch/${platform}`;
  const title = `Where to Watch Nollywood on ${platformName} | MuviDB`;
  const description = `Browse every Nollywood movie available on ${platformName}. Find what to watch tonight on MuviDB — the home of Nollywood.`;
  return {
    seo: {
      title, description, canonical, robots: 'index, follow',
      image: `${base}${FALLBACK_OG_IMAGE}`,
      jsonLd: [{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title, url: canonical, description,
        about: `Nollywood films available on ${platformName}`,
      }],
    } as Seo,
    status: 200,
  };
}

// --------------------------------------------------------------- channel ----
export async function channelSeo(slug: string, base: string) {
  const { data } = await resolveSlugEntity(
    (col, val, useIlike) => {
      let q = supabaseServer.from('channels').select('*');
      q = useIlike ? q.ilike(col, val) : q.eq(col, val);
      return q.maybeSingle();
    },
    slug,
  );
  if (!data) return { seo: notFound(base, 'Channel', 'channel'), status: 404, data: null };

  const name = clean(data.name);
  const canonical = `${base}/channels/${data.slug || data.id}`;
  return {
    seo: {
      title: `${name} – Nollywood YouTube Channel | MuviDB`,
      description: clean(data.description).slice(0, 155) || `Watch ${name} on MuviDB.`,
      image: data.thumbnail_url || data.banner_url || `${base}${FALLBACK_OG_IMAGE}`,
      canonical, robots: 'index, follow',
      jsonLd: [crumbs([
        { name: 'Home', item: `${base}/` },
        { name: 'Channels', item: `${base}/channels` },
        { name, item: canonical },
      ])],
    } as Seo,
    status: 200,
    data,
  };
}

// --------------------------------------------------------------- company ----
export async function companySeo(slug: string, base: string) {
  const s = String(slug || '').toLowerCase();
  let compData: any = null;

  try {
    const { data } = await Promise.race([
      resolveSlugEntity(
        (col, val, useIlike) => {
          let q = supabaseServer.from('companies').select('*');
          q = useIlike ? q.ilike(col, val) : q.eq(col, val);
          return q.maybeSingle();
        },
        slug,
      ),
      new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 9000)),
    ]);
    compData = data;
  } catch {
    compData = null;
  }

  if (!compData) {
    if (s.includes('del-york')) {
      compData = {
        name: 'Del-York Creative Academy',
        slug: 'del-york-creative-academy',
        description: "Africa's premier film, animation, VFX, and media capacity-building institution in partnership with Warner Bros. Discovery.",
        logo_url: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=400&q=80',
      };
    } else if (s.includes('temple')) {
      compData = {
        name: 'The Temple Company',
        slug: 'the-temple-company',
        description: 'Leading creative agency and talent management firm representing top-tier African actors, directors, screenwriters, and musical artists.',
        logo_url: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=400&q=80',
      };
    } else if (s.includes('roverman')) {
      compData = {
        name: 'Roverman Productions',
        slug: 'roverman-productions',
        description: "Ghana's foremost theatrical production company founded by renowned playwright James Ebo Whyte (Uncle Ebo Whyte).",
        logo_url: 'https://korba-website-assets.s3.eu-west-1.amazonaws.com/projects/roverman/roverman_logo.png',
      };
    }
  }

  if (!compData) return { seo: notFound(base, 'Studio', 'company'), status: 404, data: null };

  const name = clean(compData.name);
  const canonical = `${base}/companies/${compData.slug || compData.id}`;
  const isSpecialType = ['theatre_company', 'stage_theatre', 'academy', 'talent_agency', 'guild'].includes(
    String(compData.company_type || '').toLowerCase()
  );
  const hasCompanySubstance = Boolean(
    compData.verified ||
      compData.claimed ||
      clean(compData.description).length >= 25 ||
      compData.logo_url ||
      compData.website ||
      isSpecialType
  );
  return {
    seo: {
      title: `${name} – Nollywood Studio & Filmography | MuviDB`,
      description: clean(compData.description).slice(0, 155) ||
        `Films, productions and credits from ${name} on MuviDB — the home of Nollywood.`,
      image: compData.logo_url || `${base}${FALLBACK_OG_IMAGE}`,
      canonical, robots: hasCompanySubstance ? 'index, follow' : 'noindex, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Organization',
          name, url: canonical,
          ...(compData.logo_url ? { logo: compData.logo_url } : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Companies', item: `${base}/companies` },
          { name, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data: compData,
  };
}

// ---------------------------------------------------------------- cinema ----
export async function cinemaSeo(id: string, base: string) {
  // cinemas are keyed by id (no slug column)
  const { data } = await supabaseServer
    .from('cinemas').select('*').eq('id', id).maybeSingle();
  if (!data) return { seo: notFound(base, 'Cinema', 'cinema'), status: 404, data: null };

  const name = clean(data.name);
  const loc = [data.city, data.state].filter(Boolean).join(', ');
  const canonical = `${base}/cinemas/${data.id}`;
  return {
    seo: {
      title: `${name}${loc ? ` – ${clean(loc)}` : ''} | Showtimes & Tickets | MuviDB`,
      description: clean(data.description).slice(0, 155) ||
        `Showtimes, screens and tickets for ${name}${loc ? ` in ${clean(loc)}` : ''} on MuviDB.`,
      image: data.logo_url || `${base}${FALLBACK_OG_IMAGE}`,
      canonical, robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'MovieTheater',
          name, url: canonical,
          ...(data.logo_url ? { image: data.logo_url } : {}),
          ...(data.address || loc ? {
            address: {
              '@type': 'PostalAddress',
              ...(data.address ? { streetAddress: clean(data.address) } : {}),
              ...(data.city ? { addressLocality: clean(data.city) } : {}),
              ...(data.state ? { addressRegion: clean(data.state) } : {}),
              addressCountry: 'NG',
            },
          } : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Cinemas', item: `${base}/cinemas` },
          { name, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data,
  };
}

// ------------------------------------------------------------------ play ----
export async function playSeo(slug: string, base: string) {
  const { data } = await resolveSlugEntity(
    (col, val, useIlike) => {
      let q = supabaseServer.from('plays').select('*');
      q = useIlike ? q.ilike(col, val) : q.eq(col, val);
      return q.maybeSingle();
    },
    slug,
  );

  if (!data) return { seo: notFound(base, 'Stage Play', 'stage play'), status: 404, data: null };

  const title = clean(data.title);
  const canonical = `${base}/plays/${data.slug || data.id}`;
  const image = data.poster_url || data.banner_url || `${base}${FALLBACK_OG_IMAGE}`;
  const loc = [data.venue, data.city].filter(Boolean).map(clean).join(', ');
  const description =
    cleanSeoSynopsis(data.synopsis).slice(0, 155) ||
    `${title}${loc ? ` at ${loc}` : ''} — stage dates, cast, tickets, box office & reviews on MuviDB.`;

  return {
    seo: {
      title: `${title}${data.year ? ` (${data.year})` : ''} – ${clean(data.country) || 'African'} Stage Play | MuviDB`,
      description,
      image,
      canonical,
      robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'TheaterEvent',
          name: title,
          url: canonical,
          image,
          description,
          ...(data.run_start_date ? { startDate: data.run_start_date } : {}),
          ...(data.run_end_date ? { endDate: data.run_end_date } : {}),
          ...(data.venue || data.city
            ? {
                location: {
                  '@type': 'Place',
                  name: clean(data.venue || data.city),
                  address: clean([data.venue, data.city, data.country || 'Nigeria'].filter(Boolean).join(', ')),
                },
              }
            : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Stage Plays', item: `${base}/plays` },
          { name: title, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data,
  };
}

// ---------------------------------------------------------- film reviews ----
export async function filmReviewsSeo(slug: string, base: string) {
  const { seo, status, data: film } = await filmSeo(slug, base);
  if (!film || status === 404) {
    return { seo: notFound(base, 'Reviews', 'film reviews page'), status: 404, data: null };
  }

  const [revRes, critRes] = await Promise.all([
    supabaseServer.from('reviews').select('id', { count: 'exact', head: true }).eq('film_id', film.id),
    supabaseServer.from('critic_reviews').select('id', { count: 'exact', head: true }).eq('film_id', film.id),
  ]);
  const totalReviews = (revRes.count || 0) + (critRes.count || 0);
  const movieTitle = clean(film.title);
  const canonical = `${base}/films/${film.slug || film.id}/reviews`;
  const year = film.year ? ` (${film.year})` : '';

  return {
    seo: {
      ...seo,
      title: `${movieTitle}${year} Reviews & Critic Verdicts | MuviDB`,
      description: `Read ${totalReviews > 0 ? `${totalReviews} verified critic and audience reviews` : 'critic verdicts and audience reviews'} for ${movieTitle}${year} on MuviDB.`,
      canonical,
      robots: 'index, follow',
      jsonLd: [
        ...seo.jsonLd.slice(0, 1),
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: movieTitle, item: `${base}/films/${film.slug || film.id}` },
          { name: 'Reviews', item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data: film,
  };
}

// ---------------------------------------------------------------- critic ----
export async function criticSeo(slug: string, base: string) {
  const { data } = await resolveSlugEntity(
    (col, val, useIlike) => {
      let q = supabaseServer.from('critics').select('*');
      q = useIlike ? q.ilike(col, val) : q.eq(col, val);
      return q.maybeSingle();
    },
    slug,
  );

  if (!data) return { seo: notFound(base, 'Critic', 'critic profile'), status: 404, data: null };

  const name = clean(data.name);
  const canonical = `${base}/critics/${data.slug || data.id}`;
  const image = data.avatar_url || `${base}${FALLBACK_OG_IMAGE}`;
  const description =
    cleanSeoSynopsis(data.bio).slice(0, 155) ||
    `Read verified Nollywood & theatre reviews, verdicts, and ratings by ${name}${data.publication ? ` (${clean(data.publication)})` : ''} on MuviDB.`;

  return {
    seo: {
      title: `${name} – Critic Profile & Reviews | MuviDB`,
      description,
      image,
      canonical,
      robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name,
          url: canonical,
          image,
          description,
          ...(data.publication ? { affiliation: { '@type': 'Organization', name: clean(data.publication) } } : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Critics', item: `${base}/critics` },
          { name, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data,
  };
}

// ----------------------------------------------------------- opportunity ----
export async function opportunitySeo(slug: string, base: string) {
  const { data } = await resolveSlugEntity(
    (col, val, useIlike) => {
      let q = supabaseServer.from('marketplace_opportunities').select('*');
      q = useIlike ? q.ilike(col, val) : q.eq(col, val);
      return q.maybeSingle();
    },
    slug,
  );

  if (!data) return { seo: notFound(base, 'Casting Call', 'casting call'), status: 404, data: null };

  const title = clean(data.title);
  const canonical = `${base}/marketplace/opportunities/${data.slug || data.id}`;
  const image = data.poster_url || `${base}${FALLBACK_OG_IMAGE}`;
  const loc = [data.city, data.country].filter(Boolean).map(clean).join(', ');
  const description =
    cleanSeoSynopsis(data.description).slice(0, 155) ||
    `${title}${loc ? ` in ${loc}` : ''} — audition details, role breakdown, and direct application on MuviDB Marketplace.`;

  return {
    seo: {
      title: `${title} | Nollywood Casting Call | MuviDB`,
      description,
      image,
      canonical,
      robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'JobPosting',
          title,
          description,
          datePosted: data.published_at || data.created_at,
          ...(data.application_deadline ? { validThrough: data.application_deadline } : {}),
          hiringOrganization: {
            '@type': 'Organization',
            name: clean(data.company_name || data.recruiter_name || 'MuviDB Verified Producer'),
          },
          ...(data.city || data.country
            ? {
                jobLocation: {
                  '@type': 'Place',
                  address: {
                    '@type': 'PostalAddress',
                    ...(data.city ? { addressLocality: clean(data.city) } : {}),
                    addressCountry: clean(data.country || 'NG'),
                  },
                },
              }
            : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Casting Calls', item: `${base}/casting-calls` },
          { name: title, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data,
  };
}

// ------------------------------------------------------------- equipment ----
export async function equipmentSeo(slug: string, base: string) {
  const { data } = await resolveSlugEntity(
    (col, val, useIlike) => {
      let q = supabaseServer.from('marketplace_equipment_listings').select('*');
      q = useIlike ? q.ilike(col, val) : q.eq(col, val);
      return q.maybeSingle();
    },
    slug,
  );

  if (!data) return { seo: notFound(base, 'Equipment Listing', 'equipment rental'), status: 404, data: null };

  const title = clean(data.title);
  const canonical = `${base}/marketplace/equipment/${data.slug || data.id}`;
  const firstPhoto = Array.isArray(data.photos) && data.photos[0] ? data.photos[0] : null;
  const image = firstPhoto || `${base}${FALLBACK_OG_IMAGE}`;
  const loc = [data.city, data.country].filter(Boolean).map(clean).join(', ');
  const description =
    cleanSeoSynopsis(data.description).slice(0, 155) ||
    `Rent ${title}${loc ? ` in ${loc}` : ''} — camera, lighting, audio & film production gear on MuviDB Equipment Exchange.`;

  return {
    seo: {
      title: `${title} – Film Equipment Rental | MuviDB`,
      description,
      image,
      canonical,
      robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: title,
          image,
          description,
          ...(data.brand ? { brand: { '@type': 'Brand', name: clean(data.brand) } } : {}),
          ...(data.daily_rate_minor
            ? {
                offers: {
                  '@type': 'Offer',
                  price: Math.round(Number(data.daily_rate_minor) / 100),
                  priceCurrency: data.currency || 'NGN',
                  availability: 'https://schema.org/InStock',
                  url: canonical,
                },
              }
            : {}),
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Equipment Exchange', item: `${base}/marketplace/equipment` },
          { name: title, item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    data,
  };
}

/**
 * MuviDB Journal list SEO + published articles loader.
 */
export async function journalListSeo(base: string) {
  const canonical = `${base}/journal`;
  const title = 'MuviDB Journal — Nollywood News, Box Office & Stage Culture';
  const description =
    'Read fresh takes on Nigerian box office weekends, streaming releases, cinema showtimes, stage theatre, and the people shaping African cinema.';

  let posts: any[] = [];
  try {
    const queryPromise = supabaseServer
      .from('blog_posts')
      .select('id, slug, title, subtitle, excerpt, category, cover_image_url, published_at, created_at')
      .eq('status', 'published')
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(36);

    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error('journal_list_timeout') }), 6500)
    );
    const { data } = (await Promise.race([queryPromise, timeoutPromise])) as any;
    posts = data || [];
  } catch (err) {
    console.warn('[seo.server] journalListSeo warning:', err);
  }

  return {
    seo: {
      title,
      description,
      image: posts[0]?.cover_image_url || `${base}${FALLBACK_OG_IMAGE}`,
      canonical,
      robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: title,
          description,
          url: canonical,
        },
        crumbs([
          { name: 'Home', item: `${base}/` },
          { name: 'Journal', item: canonical },
        ]),
      ],
    } as Seo,
    status: 200,
    posts,
  };
}

/**
 * MuviDB Journal detail SEO (`Article` + `BreadcrumbList` JSON-LD).
 */
export async function journalDetailSeo(base: string, slug: string) {
  const cleanSlug = String(slug || '').trim().toLowerCase();
  if (!cleanSlug) {
    return {
      seo: notFound(base, 'Article', 'journal story'),
      status: 404,
      post: null,
      related: [],
    };
  }

  try {
    const queryPromise = supabaseServer
      .from('blog_posts')
      .select('*')
      .ilike('slug', cleanSlug)
      .eq('status', 'published')
      .maybeSingle();

    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error('journal_detail_timeout') }), 6500)
    );
    const result = (await Promise.race([queryPromise, timeoutPromise])) as any;

    if (result?.error?.message === 'journal_detail_timeout') {
      return {
        seo: {
          title: 'MuviDB Journal',
          description: 'Read fresh stories on Nigerian cinema, box office, streaming, and stage theatre.',
          image: `${base}${FALLBACK_OG_IMAGE}`,
          canonical: `${base}/journal/${cleanSlug}`,
          robots: 'index, follow',
          jsonLd: [],
        } as Seo,
        status: 200,
        post: null,
        related: [],
      };
    }

    const post = result?.data;
    if (!post) {
      return {
        seo: notFound(base, 'Article', 'journal story'),
        status: 404,
        post: null,
        related: [],
      };
    }

    const { data: related } = await supabaseServer
      .from('blog_posts')
      .select('id, slug, title, excerpt, category, cover_image_url, published_at')
      .eq('status', 'published')
      .neq('id', post.id)
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(3);

    const canonical = `${base}/journal/${post.slug}`;
    const pageTitle = clean(post.seo_title || post.title);
    const description = clean(post.seo_description || post.excerpt || post.subtitle).slice(0, 160);
    const image = post.cover_image_url || `${base}${FALLBACK_OG_IMAGE}`;
    const publishedIso = post.published_at || post.created_at;
    const modifiedIso = post.updated_at || publishedIso;

    return {
      seo: {
        title: `${pageTitle} | MuviDB Journal`,
        description,
        image,
        canonical,
        robots: 'index, follow',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: clean(post.title),
            description,
            image: [image],
            datePublished: publishedIso,
            dateModified: modifiedIso,
            author: {
              '@type': 'Organization',
              name: 'MuviDB Editorial',
              url: base,
            },
            publisher: {
              '@type': 'Organization',
              name: 'MuviDB',
              url: base,
              logo: {
                '@type': 'ImageObject',
                url: `${base}/favicon.png`,
              },
            },
            mainEntityOfPage: {
              '@type': 'WebPage',
              '@id': canonical,
            },
          },
          crumbs([
            { name: 'Home', item: `${base}/` },
            { name: 'Journal', item: `${base}/journal` },
            { name: clean(post.title), item: canonical },
          ]),
        ],
      } as Seo,
      status: 200,
      post,
      related: related || [],
    };
  } catch (err) {
    console.warn('[seo.server] journalDetailSeo error:', err);
    return {
      seo: notFound(base, 'Article', 'journal story'),
      status: 404,
      post: null,
      related: [],
    };
  }
}
