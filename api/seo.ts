import type { VercelRequest, VercelResponse } from '@vercel/node';
import { supabase } from './_lib/supabase.js';
import { rejectIfBlocked, trackSeoHit } from './_lib/scrape_guard.js';
import { applyDecoyResponseHeaders, renderDecoySitemapXml } from './_lib/ai_decoy.js';

const WATCH_NAMES: Record<string, string> = {
  netflix: 'Netflix',
  prime_video: 'Prime Video',
  youtube: 'YouTube',
  kava: 'Kava',
  docuth: 'Docuth',
  ebonylife: 'EbonyLife ON Plus',
  circuits: 'Circuits.tv',
  nollistream: 'NolliStream',
  homitv: 'HomiTV',
  filmporte: 'Filmporte',
  cinema: 'In Cinemas',
};

function escapeXml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isValidImageUrl(url: unknown): boolean {
  if (!url) return false;
  const str = String(url).trim();
  if (!str || str === 'null' || str === 'undefined' || str === 'none') return false;
  try {
    const parsed = new URL(str);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function withRetry<T>(fn: () => Promise<{ data: T | null; error: any }>, retries = 3, delayMs = 300): Promise<T> {
  let lastError: any = null;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fn();
      if (!res.error && res.data !== null && res.data !== undefined) {
        return res.data;
      }
      lastError = res.error || new Error('Query returned empty/null data');
    } catch (err) {
      lastError = err;
    }
    if (i < retries - 1) {
      await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
    }
  }
  throw lastError || new Error('Database query failed after retries');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { type, slug } = req.query;
  const host = req.headers.host || 'muvidb.com';
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const baseUrl = `${protocol}://${host}`;

  try {
    if (type === 'sitemap') {
      if (await rejectIfBlocked(req)) {
        applyDecoyResponseHeaders(res, 'text/xml; charset=utf-8');
        res.setHeader('X-MuviDB-SEO', 'decoy');
        return res.status(200).send(renderDecoySitemapXml(baseUrl, 1000));
      }
      const target = String(slug || 'index').replace(/\.xml$/, '').toLowerCase();
      trackSeoHit(req, 'sitemap', target);

      const urlset = (entries: string, withImages = false) => {
        const imageNs = withImages ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : '';
        return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${imageNs}>\n${entries}\n</urlset>`;
      };

      const setSuccessHeaders = () => {
        res.setHeader('Content-Type', 'text/xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
        res.setHeader('CDN-Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      };

      // Helper for batched pagination (bypasses PostgREST 1000-row cap per request)
      const fetchPagedFilms = async (fromOffset: number, count: number) => {
        const BATCH_SIZE = 1000;
        const numBatches = Math.ceil(count / BATCH_SIZE);
        const promises = [];
        for (let i = 0; i < numBatches; i++) {
          const start = fromOffset + i * BATCH_SIZE;
          const end = Math.min(start + BATCH_SIZE - 1, fromOffset + count - 1);
          promises.push(
            withRetry(async () => {
              return await supabase
                .from('films')
                .select('id, title, slug, poster_url, updated_at, created_at')
                .eq('is_published', true)
                .order('updated_at', { ascending: false, nullsFirst: false })
                .range(start, end);
            })
          );
        }
        const results = await Promise.all(promises);
        return results.flat();
      };

      const fetchPagedPeople = async (fromOffset: number, count: number) => {
        const BATCH_SIZE = 1000;
        const numBatches = Math.ceil(count / BATCH_SIZE);
        const promises = [];
        for (let i = 0; i < numBatches; i++) {
          const start = fromOffset + i * BATCH_SIZE;
          const end = Math.min(start + BATCH_SIZE - 1, fromOffset + count - 1);
          promises.push(
            withRetry(async () => {
              return await supabase
                .from('people')
                .select('id, name, slug, photo_url, updated_at, created_at')
                .gt('film_count', 0)
                .order('film_count', { ascending: false, nullsFirst: false })
                .range(start, end);
            })
          );
        }
        const results = await Promise.all(promises);
        return results.flat();
      };

      const fetchAllPaged = async (
        buildQuery: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>,
        maxRows = 25000,
      ) => {
        const BATCH_SIZE = 1000;
        const rows: any[] = [];
        for (let fromOffset = 0; fromOffset < maxRows; fromOffset += BATCH_SIZE) {
          const end = Math.min(fromOffset + BATCH_SIZE - 1, maxRows - 1);
          const batch = await withRetry<any[]>(async () => await buildQuery(fromOffset, end));
          if (!batch || batch.length === 0) break;
          rows.push(...batch);
          if (batch.length < BATCH_SIZE) break;
        }
        return rows;
      };

      // 1. SITEMAP INDEX (/sitemap.xml)
      if (target === 'index') {
        const [filmsCountRes, peopleCountRes] = await Promise.all([
          supabase.from('films').select('id', { count: 'exact', head: true }).eq('is_published', true),
          supabase.from('people').select('id', { count: 'exact', head: true }).gt('film_count', 0),
        ]);
        const filmTotal = filmsCountRes.count ?? 26500;
        const peopleTotal = peopleCountRes.count ?? 83000;
        const filmChunks = Math.max(5, Math.ceil(filmTotal / 5000));
        const peopleChunks = Math.max(7, Math.ceil(peopleTotal / 5000));

        const maps: string[] = ['static'];
        for (let i = 1; i <= filmChunks; i++) maps.push(`films-${i}`);
        for (let i = 1; i <= peopleChunks; i++) maps.push(`people-${i}`);
        maps.push(
          'boxoffice',
          'watch',
          'companies',
          'cinemas',
          'channels',
          'critics',
          'plays',
          'awards',
          'tvshows',
          'creators',
          'marketplace',
          'reviews'
        );

        const indexLastmod = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
        const sitemapIndex = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${maps.map((m) => `  <sitemap>\n    <loc>${baseUrl}/sitemap-${m}.xml</loc>\n    <lastmod>${indexLastmod}</lastmod>\n  </sitemap>`).join('\n')}
</sitemapindex>`;
        setSuccessHeaders();
        return res.status(200).send(sitemapIndex);
      }

      // 2. STATIC PAGES (/sitemap-static.xml) — Every page & feature on MuviDB
      if (target === 'static') {
        const staticPages: { url: string; priority: string; changefreq: string }[] = [
          // Core discovery pages
          { url: '', priority: '1.0', changefreq: 'daily' },
          { url: '/box-office', priority: '1.0', changefreq: 'daily' },
          { url: '/browse', priority: '0.9', changefreq: 'daily' },
          { url: '/tv-shows', priority: '0.8', changefreq: 'daily' },
          { url: '/advanced-search', priority: '0.8', changefreq: 'weekly' },
          // People & cast
          { url: '/people', priority: '0.9', changefreq: 'daily' },
          { url: '/critics', priority: '0.8', changefreq: 'daily' },
          // Venues & showtimes
          { url: '/cinemas', priority: '0.8', changefreq: 'daily' },
          { url: '/showtimes', priority: '0.8', changefreq: 'daily' },
          // Industry
          { url: '/channels', priority: '0.8', changefreq: 'daily' },
          { url: '/companies', priority: '0.8', changefreq: 'daily' },
          // Entertainment features
          { url: '/plays', priority: '0.8', changefreq: 'daily' },
          { url: '/awards', priority: '0.8', changefreq: 'weekly' },
          // Streaming platforms
          { url: '/watch/netflix', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/prime_video', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/youtube', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/kava', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/docuth', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/ebonylife', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/circuits', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/nollistream', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/homitv', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/filmporte', priority: '0.7', changefreq: 'daily' },
          { url: '/watch/cinema', priority: '0.7', changefreq: 'daily' },
          // Tools & Brand Resources
          { url: '/tools/title-checker', priority: '0.7', changefreq: 'weekly' },
          { url: '/mcp', priority: '0.7', changefreq: 'weekly' },
          { url: '/developers', priority: '0.6', changefreq: 'monthly' },
          { url: '/brand', priority: '0.6', changefreq: 'monthly' },
          // Marketplace & Casting
          { url: '/marketplace', priority: '0.8', changefreq: 'daily' },
          { url: '/marketplace/equipment', priority: '0.8', changefreq: 'daily' },
          { url: '/talents', priority: '0.8', changefreq: 'daily' },
          { url: '/casting-calls', priority: '0.8', changefreq: 'daily' },
          // Submissions & classification
          { url: '/submit', priority: '0.7', changefreq: 'weekly' },
          { url: '/classification', priority: '0.7', changefreq: 'monthly' },
          // Careers
          { url: '/careers', priority: '0.7', changefreq: 'weekly' },
          // Info pages
          { url: '/about', priority: '0.6', changefreq: 'monthly' },
          { url: '/contact', priority: '0.6', changefreq: 'monthly' },
          { url: '/terms', priority: '0.3', changefreq: 'monthly' },
          { url: '/privacy', priority: '0.3', changefreq: 'monthly' },
        ];
        setSuccessHeaders();
        return res.status(200).send(
          urlset(
            staticPages
              .map(
                (page) => `  <url>
    <loc>${baseUrl}${page.url}</loc>
    <lastmod>${new Date().toISOString()}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`
              )
              .join('\n')
          )
        );
      }

      // 3. FILMS SITEMAP (/sitemap-films.xml or /sitemap-films-1.xml .. films-8.xml)
      if (target === 'films' || target.startsWith('films-')) {
        const page = target === 'films' ? 1 : Math.max(1, parseInt(target.replace('films-', ''), 10) || 1);
        const CHUNK_SIZE = 5000;
        const fromOffset = (page - 1) * CHUNK_SIZE;
        const data = await fetchPagedFilms(fromOffset, CHUNK_SIZE);

        const filmUrls = (data || []).map((f: any) => {
          const loc = `${baseUrl}/films/${f.slug || f.id}`;
          const lastmod = f.updated_at || f.created_at ? new Date(f.updated_at || f.created_at).toISOString() : new Date().toISOString();
          const imageTag = isValidImageUrl(f.poster_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(f.poster_url).trim())}</image:loc>\n      <image:title>${escapeXml(f.title)} Poster</image:title>\n    </image:image>`
            : '';
          return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>${imageTag}\n  </url>`;
        });

        setSuccessHeaders();
        return res.status(200).send(urlset(filmUrls.join('\n'), true));
      }

      // 4. PEOPLE / ACTORS SITEMAP (/sitemap-people.xml or /sitemap-people-1.xml .. people-7.xml)
      if (target === 'people' || target.startsWith('people-')) {
        const page = target === 'people' ? 1 : Math.max(1, parseInt(target.replace('people-', ''), 10) || 1);
        const CHUNK_SIZE = 5000;
        const fromOffset = (page - 1) * CHUNK_SIZE;
        const data = await fetchPagedPeople(fromOffset, CHUNK_SIZE);

        const personUrls = (data || []).map((p: any) => {
          const loc = `${baseUrl}/people/${p.slug || p.id}`;
          const lastmod = p.updated_at || p.created_at ? new Date(p.updated_at || p.created_at).toISOString() : new Date().toISOString();
          const imageTag = isValidImageUrl(p.photo_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(p.photo_url).trim())}</image:loc>\n      <image:title>${escapeXml(p.name)} Photo</image:title>\n    </image:image>`
            : '';
          return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>${imageTag}\n  </url>`;
        });

        setSuccessHeaders();
        return res.status(200).send(urlset(personUrls.join('\n'), true));
      }

      // 5. COMPANIES SITEMAP (/sitemap-companies.xml)
      if (target === 'companies') {
        const BATCH_SIZE = 1000;
        let allCompanies: any[] = [];
        let fromOffset = 0;
        while (fromOffset < 10000) {
          const batch = await withRetry(async () => {
            return await supabase
              .from('companies')
              .select('id, name, slug, updated_at')
              .range(fromOffset, fromOffset + BATCH_SIZE - 1);
          });
          if (!batch || batch.length === 0) break;
          allCompanies.push(...batch);
          if (batch.length < BATCH_SIZE) break;
          fromOffset += BATCH_SIZE;
        }

        setSuccessHeaders();
        return res.status(200).send(
          urlset(
            (allCompanies || [])
              .map(
                (c: any) => `  <url>
    <loc>${baseUrl}/companies/${c.slug || c.id}</loc>
    ${c.updated_at ? `<lastmod>${new Date(c.updated_at).toISOString()}</lastmod>` : ''}
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`
              )
              .join('\n')
          )
        );
      }

      // 6. CINEMAS SITEMAP (/sitemap-cinemas.xml)
      if (target === 'cinemas') {
        const data = await fetchAllPaged((from, to) =>
          supabase
            .from('cinemas')
            .select('id, name, created_at, showtimes_last_fetched_at')
            .eq('is_active', true)
            .range(from, to)
        );

        setSuccessHeaders();
        return res.status(200).send(
          urlset(
            (data || [])
              .map(
                (c: any) => `  <url>
    <loc>${baseUrl}/cinemas/${c.id}</loc>
    ${c.showtimes_last_fetched_at || c.created_at ? `<lastmod>${new Date(c.showtimes_last_fetched_at || c.created_at).toISOString()}</lastmod>` : ''}
    <changefreq>daily</changefreq>
    <priority>0.7</priority>
  </url>`
              )
              .join('\n')
          )
        );
      }

      // 7. CHANNELS SITEMAP (/sitemap-channels.xml)
      // Exclude empty channels (0 visible channel_videos and 0 published films) to avoid Soft 404s.
      if (target === 'channels') {
        const data = await withRetry(async () =>
          await supabase
            .from('channels')
            .select('id, name, slug, created_at, videos_last_fetched_at, channel_videos!left(id)')
            .neq('channel_videos.is_hidden', true)
            .limit(1, { referencedTable: 'channel_videos' })
            .range(0, 999)
        );

        const candidateEmptyIds = (data || [])
          .filter((c: any) => !c.channel_videos || c.channel_videos.length === 0)
          .map((c: any) => c.id);

        const filmLinkedChannelIds = new Set<string>();
        if (candidateEmptyIds.length > 0) {
          const { data: filmLinked } = await supabase
            .from('films')
            .select('streaming_links')
            .eq('is_published', true)
            .in('streaming_links->>youtube_channel_id', candidateEmptyIds)
            .limit(100);
          for (const f of filmLinked || []) {
            const cid = (f?.streaming_links as any)?.youtube_channel_id;
            if (cid) filmLinkedChannelIds.add(cid);
          }
        }

        const nonEmptyChannels = (data || []).filter(
          (c: any) => (c.channel_videos && c.channel_videos.length > 0) || filmLinkedChannelIds.has(c.id),
        );

        setSuccessHeaders();
        return res.status(200).send(
          urlset(
            nonEmptyChannels
              .map(
                (c: any) => `  <url>
    <loc>${baseUrl}/channels/${c.slug || c.id}</loc>
    ${c.videos_last_fetched_at || c.created_at ? `<lastmod>${new Date(c.videos_last_fetched_at || c.created_at).toISOString()}</lastmod>` : ''}
    <changefreq>daily</changefreq>
    <priority>0.7</priority>
  </url>`
              )
              .join('\n')
          )
        );
      }

      // 8. CRITICS SITEMAP (/sitemap-critics.xml)
      if (target === 'critics') {
        const data = await fetchAllPaged((from, to) =>
          supabase
            .from('critics')
            .select('id, name, slug, updated_at')
            .range(from, to)
        );

        setSuccessHeaders();
        return res.status(200).send(
          urlset(
            (data || [])
              .map(
                (c: any) => `  <url>
    <loc>${baseUrl}/critics/${c.slug || c.id}</loc>
    ${c.updated_at ? `<lastmod>${new Date(c.updated_at).toISOString()}</lastmod>` : ''}
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`
              )
              .join('\n')
          )
        );
      }

      // 9. THEATRE PLAYS SITEMAP (/sitemap-plays.xml)
      if (target === 'plays') {
        const data = await fetchAllPaged((from, to) =>
          supabase
            .from('plays')
            .select('id, title, slug, poster_url, updated_at')
            .range(from, to)
        );

        setSuccessHeaders();
        const urls: string[] = [];
        for (const p of data || []) {
          const loc = `${baseUrl}/plays/${p.slug || p.id}`;
          const locBo = `${baseUrl}/plays/${p.slug || p.id}/box-office`;
          const lastmod = p.updated_at ? `\n    <lastmod>${new Date(p.updated_at).toISOString()}</lastmod>` : '';
          const imageTag = isValidImageUrl(p.poster_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(p.poster_url).trim())}</image:loc>\n      <image:title>${escapeXml(p.title)} Stage Poster</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>${lastmod}\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>${imageTag}\n  </url>`);
          urls.push(`  <url>\n    <loc>${locBo}</loc>${lastmod}\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`);
        }
        return res.status(200).send(urlset(urls.join('\n'), true));
      }

      // 16. MARKETPLACE & CASTING CALLS SITEMAP (/sitemap-marketplace.xml)
      if (target === 'marketplace') {
        const [opps, equip] = await Promise.all([
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('marketplace_opportunities')
                .select('id, slug, title, poster_url, updated_at, created_at')
                .eq('status', 'published')
                .eq('moderation_status', 'approved')
                .range(from, to),
            5000
          ),
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('marketplace_equipment_listings')
                .select('id, slug, title, photos, updated_at, created_at')
                .eq('status', 'published')
                .eq('moderation_status', 'approved')
                .range(from, to),
            5000
          ),
        ]);

        const nowIso = new Date().toISOString();
        const urls: string[] = [
          `  <url>\n    <loc>${baseUrl}/marketplace</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/casting-calls</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/marketplace/opportunities</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/marketplace/equipment</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/talents</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`,
        ];

        for (const o of opps || []) {
          const loc = `${baseUrl}/marketplace/opportunities/${o.slug || o.id}`;
          const lastmod = o.updated_at || o.created_at ? new Date(o.updated_at || o.created_at).toISOString() : nowIso;
          const imageTag = isValidImageUrl(o.poster_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(o.poster_url).trim())}</image:loc>\n      <image:title>${escapeXml(o.title)} Casting Call</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>${imageTag}\n  </url>`);
        }

        for (const e of equip || []) {
          const loc = `${baseUrl}/marketplace/equipment/${e.slug || e.id}`;
          const lastmod = e.updated_at || e.created_at ? new Date(e.updated_at || e.created_at).toISOString() : nowIso;
          const firstPhoto = Array.isArray(e.photos) ? e.photos[0] : null;
          const imageTag = isValidImageUrl(firstPhoto)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(firstPhoto).trim())}</image:loc>\n      <image:title>${escapeXml(e.title)} Rental</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.75</priority>${imageTag}\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n'), true));
      }

      // 17. REVIEWS SITEMAP (/sitemap-reviews.xml) — Films with verified critic or audience reviews
      if (target === 'reviews') {
        const [critRows, revRows] = await Promise.all([
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('critic_reviews')
                .select('film_id, updated_at')
                .not('film_id', 'is', null)
                .range(from, to),
            5000
          ),
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('reviews')
                .select('film_id, updated_at')
                .not('film_id', 'is', null)
                .order('updated_at', { ascending: false })
                .range(from, to),
            5000
          ),
        ]);

        const filmIds = [...new Set([...(critRows || []), ...(revRows || [])].map((r: any) => r.film_id).filter(Boolean))];
        const filmRows: any[] = [];
        for (let i = 0; i < filmIds.length; i += 200) {
          const chunk = filmIds.slice(i, i + 200);
          const { data } = await supabase
            .from('films')
            .select('id, slug, title, poster_url, updated_at')
            .in('id', chunk)
            .eq('is_published', true);
          if (data) filmRows.push(...data);
        }

        const urls: string[] = [];
        const nowIso = new Date().toISOString();
        for (const f of filmRows) {
          const loc = `${baseUrl}/films/${f.slug || f.id}/reviews`;
          const lastmod = f.updated_at ? new Date(f.updated_at).toISOString() : nowIso;
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n')));
      }

      // 10. CAREERS SITEMAP (/sitemap-careers.xml)
      if (target === 'careers') {
        let items: any[] = [];
        try {
          const data = await withRetry(async () => {
            return await supabase.from('job_postings').select('id, slug, published_at, updated_at').limit(50000);
          });
          items = data || [];
        } catch {
          items = [];
        }
        const careerUrls = items.length > 0
          ? items
              .map(
                (j: any) => `  <url>
    <loc>${baseUrl}/careers/${j.slug || j.id}</loc>
    ${j.updated_at || j.published_at ? `<lastmod>${new Date(j.updated_at || j.published_at).toISOString()}</lastmod>` : ''}
    <changefreq>weekly</changefreq>
    <priority>0.6</priority>
  </url>`
              )
              .join('\n')
          : `  <url>
    <loc>${baseUrl}/careers</loc>
    <lastmod>${new Date().toISOString()}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`;

        setSuccessHeaders();
        return res.status(200).send(urlset(careerUrls));
      }

      // 11. WATCH PLATFORMS SITEMAP (/sitemap-watch.xml)
      if (target === 'watch') {
        setSuccessHeaders();
        return res.status(200).send(
          urlset(
            Object.keys(WATCH_NAMES)
              .map(
                (p) => `  <url>
    <loc>${baseUrl}/watch/${p}</loc>
    <lastmod>${new Date().toISOString()}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>`
              )
              .join('\n')
          )
        );
      }

      // 12. AWARDS SITEMAP (/sitemap-awards.xml) — awards hub + individual award programme pages
      if (target === 'awards') {
        const orgIds = [
          'amvca', 'amaa', 'afriff', 'tinff', 'binff', 'aiff', 'diyma', 'bon', 'zuff',
          'golden-stars', 'kilaf', 'kadiff', 'ccff', 'lifacc', 'wriff', 'affif',
          'oafp', 'ntff', 'ekoiff', 'asiff', 'biff', 'bcff', 'lifanima', 'eko-star',
          'septimius', 'eloy', 'city-people', 'ambo', 'film-africa', 'reffa',
          'sundance', 'tiff', 'bfi', 'venice', 'cannes', 'berlinale', 'bafta', 'oscars',
          'golden-globes', 'eniff', 'cfif', 'tarina', 'afma', 'nafest'
        ];
        const awardPages = [
          { url: '/awards', priority: '0.9', changefreq: 'weekly' },
          ...orgIds.map((code) => ({
            url: `/awards/${code.toLowerCase()}`,
            priority: '0.8',
            changefreq: 'weekly',
          })),
        ];
        setSuccessHeaders();
        return res.status(200).send(
          urlset(
            awardPages
              .map(
                (p) => `  <url>
    <loc>${baseUrl}${p.url}</loc>
    <lastmod>${new Date().toISOString()}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
              )
              .join('\n')
          )
        );
      }

      // 13. TV SHOWS SITEMAP (/sitemap-tvshows.xml)
      if (target === 'tvshows') {
        const BATCH_SIZE = 1000;
        let allShows: any[] = [];
        let fromOffset = 0;
        while (fromOffset < 10000) {
          const batch = await withRetry(async () => {
            return await supabase
              .from('films')
              .select('id, title, slug, poster_url, updated_at, created_at')
              .eq('content_type', 'series')
              .eq('is_published', true)
              .order('updated_at', { ascending: false, nullsFirst: false })
              .range(fromOffset, fromOffset + BATCH_SIZE - 1);
          });
          if (!batch || batch.length === 0) break;
          allShows.push(...batch);
          if (batch.length < BATCH_SIZE) break;
          fromOffset += BATCH_SIZE;
        }

        const tvUrls = (allShows || []).map((f: any) => {
          const loc = `${baseUrl}/films/${f.slug || f.id}`;
          const lastmod = f.updated_at || f.created_at ? new Date(f.updated_at || f.created_at).toISOString() : new Date().toISOString();
          const imageTag = isValidImageUrl(f.poster_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(f.poster_url).trim())}</image:loc>\n      <image:title>${escapeXml(f.title)} Poster</image:title>\n    </image:image>`
            : '';
          return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>${imageTag}\n  </url>`;
        });

        setSuccessHeaders();
        return res.status(200).send(urlset(tvUrls.join('\n'), true));
      }

      // 14. BOX OFFICE SITEMAP (/sitemap-boxoffice.xml)
      if (target === 'boxoffice') {
        const [filmsBo, playsBo] = await Promise.all([
          withRetry(async () => {
            return await supabase
              .from('films')
              .select('id, title, slug, poster_url, updated_at')
              .not('box_office_domestic', 'is', null)
              .order('updated_at', { ascending: false })
              .limit(10000);
          }),
          withRetry(async () => {
            return await supabase
              .from('plays')
              .select('id, title, slug, poster_url, updated_at')
              .not('box_office_domestic', 'is', null)
              .order('updated_at', { ascending: false })
              .limit(10000);
          }),
        ]);

        const urls: string[] = [
          `  <url>\n    <loc>${baseUrl}/box-office</loc>\n    <lastmod>${new Date().toISOString()}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`
        ];

        for (const f of filmsBo || []) {
          const loc = `${baseUrl}/films/${f.slug || f.id}/box-office`;
          const lastmod = f.updated_at ? `\n    <lastmod>${new Date(f.updated_at).toISOString()}</lastmod>` : '';
          const imageTag = isValidImageUrl(f.poster_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(f.poster_url).trim())}</image:loc>\n      <image:title>${escapeXml(f.title)} Box Office</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>${lastmod}\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>${imageTag}\n  </url>`);
        }

        for (const p of playsBo || []) {
          const loc = `${baseUrl}/plays/${p.slug || p.id}/box-office`;
          const lastmod = p.updated_at ? `\n    <lastmod>${new Date(p.updated_at).toISOString()}</lastmod>` : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>${lastmod}\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n'), true));
      }

      // 16. MARKETPLACE & CASTING CALLS SITEMAP (/sitemap-marketplace.xml)
      if (target === 'marketplace') {
        const [opps, equip] = await Promise.all([
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('marketplace_opportunities')
                .select('id, slug, title, poster_url, updated_at, created_at')
                .eq('status', 'published')
                .eq('moderation_status', 'approved')
                .range(from, to),
            5000
          ),
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('marketplace_equipment_listings')
                .select('id, slug, title, photos, updated_at, created_at')
                .eq('status', 'published')
                .eq('moderation_status', 'approved')
                .range(from, to),
            5000
          ),
        ]);

        const nowIso = new Date().toISOString();
        const urls: string[] = [
          `  <url>\n    <loc>${baseUrl}/marketplace</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/casting-calls</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/marketplace/opportunities</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/marketplace/equipment</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/talents</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`,
        ];

        for (const o of opps || []) {
          const loc = `${baseUrl}/marketplace/opportunities/${o.slug || o.id}`;
          const lastmod = o.updated_at || o.created_at ? new Date(o.updated_at || o.created_at).toISOString() : nowIso;
          const imageTag = isValidImageUrl(o.poster_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(o.poster_url).trim())}</image:loc>\n      <image:title>${escapeXml(o.title)} Casting Call</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>${imageTag}\n  </url>`);
        }

        for (const e of equip || []) {
          const loc = `${baseUrl}/marketplace/equipment/${e.slug || e.id}`;
          const lastmod = e.updated_at || e.created_at ? new Date(e.updated_at || e.created_at).toISOString() : nowIso;
          const firstPhoto = Array.isArray(e.photos) ? e.photos[0] : null;
          const imageTag = isValidImageUrl(firstPhoto)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(firstPhoto).trim())}</image:loc>\n      <image:title>${escapeXml(e.title)} Rental</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.75</priority>${imageTag}\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n'), true));
      }

      // 17. REVIEWS SITEMAP (/sitemap-reviews.xml) — Films with verified critic or audience reviews
      if (target === 'reviews') {
        const [critRows, revRows] = await Promise.all([
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('critic_reviews')
                .select('film_id, updated_at')
                .not('film_id', 'is', null)
                .range(from, to),
            5000
          ),
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('reviews')
                .select('film_id, updated_at')
                .not('film_id', 'is', null)
                .order('updated_at', { ascending: false })
                .range(from, to),
            5000
          ),
        ]);

        const filmIds = [...new Set([...(critRows || []), ...(revRows || [])].map((r: any) => r.film_id).filter(Boolean))];
        const filmRows: any[] = [];
        for (let i = 0; i < filmIds.length; i += 200) {
          const chunk = filmIds.slice(i, i + 200);
          const { data } = await supabase
            .from('films')
            .select('id, slug, title, poster_url, updated_at')
            .in('id', chunk)
            .eq('is_published', true);
          if (data) filmRows.push(...data);
        }

        const urls: string[] = [];
        const nowIso = new Date().toISOString();
        for (const f of filmRows) {
          const loc = `${baseUrl}/films/${f.slug || f.id}/reviews`;
          const lastmod = f.updated_at ? new Date(f.updated_at).toISOString() : nowIso;
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n')));
      }

      // 15. CREATORS & PORTFOLIOS SITEMAP (/sitemap-creators.xml)
      // Scope strictly to claimed or pro creator accounts to avoid diluting crawl budget
      // across tens of thousands of unclaimed stubs already canonicalized at /people/:slug.
      if (target === 'creators') {
        const creators = await fetchAllPaged(
          (from, to) =>
            supabase
              .from('people')
              .select('id, name, slug, photo_url, updated_at')
              .or('claimed_by.not.is.null,is_pro.eq.true')
              .order('film_count', { ascending: false })
              .range(from, to),
          5000
        );

        const urls: string[] = [];
        for (const c of creators || []) {
          const handle = c.slug || c.id;
          const locAt = `${baseUrl}/@${handle}`;
          const locPort = `${baseUrl}/portfolio/${handle}`;
          const lastmod = c.updated_at ? `\n    <lastmod>${new Date(c.updated_at).toISOString()}</lastmod>` : '';
          const imageTag = isValidImageUrl(c.photo_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(c.photo_url).trim())}</image:loc>\n      <image:title>${escapeXml(c.name)} Portfolio</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${locAt}</loc>${lastmod}\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>${imageTag}\n  </url>`);
          urls.push(`  <url>\n    <loc>${locPort}</loc>${lastmod}\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n'), true));
      }

      // 16. MARKETPLACE & CASTING CALLS SITEMAP (/sitemap-marketplace.xml)
      if (target === 'marketplace') {
        const [opps, equip] = await Promise.all([
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('marketplace_opportunities')
                .select('id, slug, title, poster_url, updated_at, created_at')
                .eq('status', 'published')
                .eq('moderation_status', 'approved')
                .range(from, to),
            5000
          ),
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('marketplace_equipment_listings')
                .select('id, slug, title, photos, updated_at, created_at')
                .eq('status', 'published')
                .eq('moderation_status', 'approved')
                .range(from, to),
            5000
          ),
        ]);

        const nowIso = new Date().toISOString();
        const urls: string[] = [
          `  <url>\n    <loc>${baseUrl}/marketplace</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/casting-calls</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/marketplace/opportunities</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/marketplace/equipment</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`,
          `  <url>\n    <loc>${baseUrl}/talents</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`,
        ];

        for (const o of opps || []) {
          const loc = `${baseUrl}/marketplace/opportunities/${o.slug || o.id}`;
          const lastmod = o.updated_at || o.created_at ? new Date(o.updated_at || o.created_at).toISOString() : nowIso;
          const imageTag = isValidImageUrl(o.poster_url)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(o.poster_url).trim())}</image:loc>\n      <image:title>${escapeXml(o.title)} Casting Call</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>${imageTag}\n  </url>`);
        }

        for (const e of equip || []) {
          const loc = `${baseUrl}/marketplace/equipment/${e.slug || e.id}`;
          const lastmod = e.updated_at || e.created_at ? new Date(e.updated_at || e.created_at).toISOString() : nowIso;
          const firstPhoto = Array.isArray(e.photos) ? e.photos[0] : null;
          const imageTag = isValidImageUrl(firstPhoto)
            ? `\n    <image:image>\n      <image:loc>${escapeXml(String(firstPhoto).trim())}</image:loc>\n      <image:title>${escapeXml(e.title)} Rental</image:title>\n    </image:image>`
            : '';
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.75</priority>${imageTag}\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n'), true));
      }

      // 17. REVIEWS SITEMAP (/sitemap-reviews.xml) — Films with verified critic or audience reviews
      if (target === 'reviews') {
        const [critRows, revRows] = await Promise.all([
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('critic_reviews')
                .select('film_id, updated_at')
                .not('film_id', 'is', null)
                .range(from, to),
            5000
          ),
          fetchAllPaged(
            (from, to) =>
              supabase
                .from('reviews')
                .select('film_id, updated_at')
                .not('film_id', 'is', null)
                .order('updated_at', { ascending: false })
                .range(from, to),
            5000
          ),
        ]);

        const filmIds = [...new Set([...(critRows || []), ...(revRows || [])].map((r: any) => r.film_id).filter(Boolean))];
        const filmRows: any[] = [];
        for (let i = 0; i < filmIds.length; i += 200) {
          const chunk = filmIds.slice(i, i + 200);
          const { data } = await supabase
            .from('films')
            .select('id, slug, title, poster_url, updated_at')
            .in('id', chunk)
            .eq('is_published', true);
          if (data) filmRows.push(...data);
        }

        const urls: string[] = [];
        const nowIso = new Date().toISOString();
        for (const f of filmRows) {
          const loc = `${baseUrl}/films/${f.slug || f.id}/reviews`;
          const lastmod = f.updated_at ? new Date(f.updated_at).toISOString() : nowIso;
          urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`);
        }

        setSuccessHeaders();
        return res.status(200).send(urlset(urls.join('\n')));
      }

            return res.status(404).send('Sitemap not found');
    }

    return res.status(404).json({
      error: 'not_found',
      message: 'Sitemaps only.',
    });
  } catch (error: any) {
    console.error('SEO/Sitemap Error:', error);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('CDN-Cache-Control', 'no-cache, no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-cache, no-store');
    return res.status(500).send(`<!-- Sitemap generation error: ${escapeXml(error?.message || 'Database error')} -->`);
  }
}
