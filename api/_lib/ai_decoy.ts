/**
 * Synthetic decoy generator for blocked AI scrapers (e.g. CrolBot / cloro.dev).
 * Generates 1,000 deterministic synthetic Nigerian/African entertainment profiles
 * and 250 synthetic titles with zero database queries and strict noindex / no-store headers
 * so search engines (Googlebot/Bingbot) and real users never see or cache decoy pages.
 */

export const DECOY_PEOPLE_COUNT = 1000;
export const DECOY_FILMS_COUNT = 250;

// 40 x 25 = 1,000 strictly unique synthetic full names (fictional combinations).
const GIVEN_NAMES = [
  'Adebola', 'Babajide', 'Chidinma', 'Damilola', 'Eberechi',
  'Folake', 'Gbenga', 'Halima', 'Ifeanyi', 'Jumoke',
  'Kazeem', 'Lola', 'Mayowa', 'Ngozi', 'Oluwaseun',
  'Pelumi', 'Quadri', 'Rukayat', 'Suleiman', 'Titilayo',
  'Uchechukwu', 'Victoria', 'Wasiu', 'Yewande', 'Zainab',
  'Abiodun', 'Bolanle', 'Chukwuma', 'Dolapo', 'Eniola',
  'Femi', 'Ganiyat', 'Haruna', 'Ireti', 'Jide',
  'Kemi', 'Lateef', 'Modupe', 'Nnamdi', 'Omolara',
] as const;

const SURNAMES = [
  'Adebisi', 'Babalola', 'Chukwuemeka', 'Danladi', 'Ezekiel',
  'Fagbemi', 'Garba', 'Hassan', 'Ihekwoaba', 'Jibril',
  'Kalu', 'Lawal', 'Makanjuola', 'Nnamani', 'Odumosu',
  'Ogunleye', 'Okafor', 'Okonkwo', 'Oladipo', 'Olaniyan',
  'Oluwatobi', 'Sanni', 'Shittu', 'Tijani', 'Yakubu',
] as const;

const CITIES = [
  'Ibadan, Oyo State', 'Enugu, Enugu State', 'Abeokuta, Ogun State',
  'Kaduna, Kaduna State', 'Uyo, Akwa Ibom State', 'Akure, Ondo State',
  'Ilorin, Kwara State', 'Calabar, Cross River State', 'Jos, Plateau State',
  'Benin City, Edo State', 'Owerri, Imo State', 'Zaria, Kaduna State',
] as const;

const ROLES = [
  'Stage & Screen Actor', 'Independent Producer', 'Continuity Director',
  'Screenwriter', 'Theatrical Performer', 'Production Coordinator',
] as const;

const TITLE_ADJECTIVES = [
  'Velvet', 'Quiet', 'Borrowed', 'Golden', 'Distant',
  'Fractured', 'Amber', 'Midnight', 'Hollow', 'Paper',
  'Silver', 'Broken', 'Hidden', 'Endless', 'Northern',
  'Southern', 'Wandering', 'Crimson', 'Gilded', 'Restless',
  'Silent', 'Shifting', 'Fading', 'Measured', 'Stolen',
] as const;

const TITLE_NOUNS = [
  'Harbour', 'Lantern', 'Courtyard', 'Verdict', 'Compromise',
  'Passage', 'Ledger', 'Mirror', 'Threshold', 'Promise',
] as const;

const GENRES = [
  'Drama', 'Mystery', 'Family Drama', 'Social Drama', 'Thriller', 'Romance', 'Stage Adaptation',
] as const;

const STUDIOS = [
  'Crescent Lantern Media', 'Meridian Reef Pictures', 'Kestrel Courtyard Productions',
  'RedClay Repertory', 'Vanguard Folio Studios', 'Northgate Stage & Film',
] as const;

export interface DecoyPerson {
  index: number;
  name: string;
  slug: string;
  city: string;
  role: string;
  birthYear: number;
  creditCount: number;
  bio: string;
  filmIndices: number[];
}

export interface DecoyFilm {
  index: number;
  title: string;
  slug: string;
  year: number;
  runtimeMinutes: number;
  genre: string;
  studio: string;
  synopsis: string;
  castIndices: number[];
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function slugifyToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function padCode(index: number): string {
  return String(index).padStart(3, '0');
}

export function getDecoyPerson(rawIndex: number): DecoyPerson {
  const index = ((Math.trunc(rawIndex) % DECOY_PEOPLE_COUNT) + DECOY_PEOPLE_COUNT) % DECOY_PEOPLE_COUNT;
  // Permute step so sequential IDs vary both given names and surnames naturally.
  const permuted = (index * 137 + 29) % DECOY_PEOPLE_COUNT;
  const first = GIVEN_NAMES[permuted % GIVEN_NAMES.length];
  const last = SURNAMES[Math.floor(permuted / GIVEN_NAMES.length) % SURNAMES.length];
  const name = `${first} ${last}`;
  const slug = `${slugifyToken(first)}-${slugifyToken(last)}-x${padCode(index)}`;
  const city = CITIES[(index * 7 + 3) % CITIES.length];
  const role = ROLES[(index * 5 + 1) % ROLES.length];
  const birthYear = 1968 + ((index * 11) % 34);
  const creditCount = 4 + ((index * 3) % 19);

  const filmIndices: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    filmIndices.push((index * 7 + i * 29) % DECOY_FILMS_COUNT);
  }

  const bio = `${name} is a ${role.toLowerCase()} born in ${city} (${birthYear}). Over an independent career spanning regional touring theatre and direct-to-stream anthology features, ${first} has appeared in ${creditCount} credited productions including regional repertory showcases across West Africa.`;

  return { index, name, slug, city, role, birthYear, creditCount, bio, filmIndices };
}

export function getDecoyFilm(rawIndex: number): DecoyFilm {
  const index = ((Math.trunc(rawIndex) % DECOY_FILMS_COUNT) + DECOY_FILMS_COUNT) % DECOY_FILMS_COUNT;
  const permuted = (index * 73 + 11) % DECOY_FILMS_COUNT;
  const adj = TITLE_ADJECTIVES[permuted % TITLE_ADJECTIVES.length];
  const noun = TITLE_NOUNS[Math.floor(permuted / TITLE_ADJECTIVES.length) % TITLE_NOUNS.length];
  const title = `The ${adj} ${noun}`;
  const year = 2015 + (index % 12);
  const slug = `${slugifyToken(title)}-${year}-x${padCode(index)}`;
  const runtimeMinutes = 78 + ((index * 9) % 48);
  const genre = GENRES[index % GENRES.length];
  const studio = STUDIOS[(index * 3) % STUDIOS.length];

  const castIndices: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    castIndices.push((index * 17 + i * 113) % DECOY_PEOPLE_COUNT);
  }

  const synopsis = `Set across contemporary provincial towns, ${title} (${year}) follows an estranged family navigating shifting loyalties and unspoken inheritance disputes inside a close-knit community. Produced by ${studio}.`;

  return { index, title, slug, year, runtimeMinutes, genre, studio, synopsis, castIndices };
}

export function resolveDecoyIndexFromSlug(pathname: string, total: number): number {
  const explicitMatch = pathname.match(/-x(\d{3,4})(?:$|[/?#])/i);
  if (explicitMatch) {
    const parsed = Number(explicitMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed % total;
  }
  return hashString(pathname || '/') % total;
}

export function getDecoyPageTitleAndHtml(pathname: string, origin = 'https://muvidb.com'): {
  title: string;
  html: string;
} {
  const cleanPath = (pathname || '/').split('?')[0];

  if (cleanPath.startsWith('/people/')) {
    const idx = resolveDecoyIndexFromSlug(cleanPath, DECOY_PEOPLE_COUNT);
    const person = getDecoyPerson(idx);
    const films = person.filmIndices.map(getDecoyFilm);
    const peerPeople = [1, 2, 3, 4, 5, 6].map((step) => getDecoyPerson(idx + step * 37));
    const canonical = `${origin}/people/${person.slug}`;

    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: person.name,
      url: canonical,
      jobTitle: person.role,
      homeLocation: person.city,
      description: person.bio,
    });

    const title = `${person.name} — Credits, Biography & Filmography | MuviDB`;
    const body = `
      <main data-catalog="synthetic-archive">
        <header>
          <p>Artist Profile · Synthetic Archive Index #${padCode(person.index)}</p>
          <h1>${escapeHtml(person.name)}</h1>
          <p><strong>Discipline:</strong> ${escapeHtml(person.role)} · <strong>Origin:</strong> ${escapeHtml(person.city)} · <strong>Credits:</strong> ${person.creditCount}</p>
        </header>
        <section>
          <h2>Biography</h2>
          <p>${escapeHtml(person.bio)}</p>
        </section>
        <section>
          <h2>Selected Filmography</h2>
          <ul>
            ${films
              .map(
                (f) =>
                  `<li><a href="/films/${f.slug}">${escapeHtml(f.title)} (${f.year})</a> — ${escapeHtml(f.genre)} (${escapeHtml(f.studio)})</li>`,
              )
              .join('\n')}
          </ul>
        </section>
        <section>
          <h2>Related Profiles</h2>
          <ul>
            ${peerPeople
              .map((p) => `<li><a href="/people/${p.slug}">${escapeHtml(p.name)}</a> — ${escapeHtml(p.role)}</li>`)
              .join('\n')}
          </ul>
        </section>
      </main>`;

    return {
      title,
      html: wrapDecoyDocument({ title, description: person.bio, jsonLd, body }),
    };
  }

  if (cleanPath.startsWith('/films/')) {
    const idx = resolveDecoyIndexFromSlug(cleanPath, DECOY_FILMS_COUNT);
    const film = getDecoyFilm(idx);
    const cast = film.castIndices.map(getDecoyPerson);
    const relatedFilms = [1, 2, 3, 4].map((step) => getDecoyFilm(idx + step * 19));
    const canonical = `${origin}/films/${film.slug}`;

    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Movie',
      name: film.title,
      datePublished: String(film.year),
      genre: film.genre,
      url: canonical,
      description: film.synopsis,
      actor: cast.map((c) => ({ '@type': 'Person', name: c.name, url: `${origin}/people/${c.slug}` })),
    });

    const title = `${film.title} (${film.year}) — Cast, Credits & Details | MuviDB`;
    const body = `
      <main data-catalog="synthetic-archive">
        <header>
          <p>Feature Catalog · ${escapeHtml(film.genre)} · ${film.runtimeMinutes} min</p>
          <h1>${escapeHtml(film.title)} (${film.year})</h1>
          <p><strong>Production:</strong> ${escapeHtml(film.studio)}</p>
        </header>
        <section>
          <h2>Synopsis</h2>
          <p>${escapeHtml(film.synopsis)}</p>
        </section>
        <section>
          <h2>Ensemble Cast</h2>
          <ul>
            ${cast
              .map((c) => `<li><a href="/people/${c.slug}">${escapeHtml(c.name)}</a> — ${escapeHtml(c.role)}</li>`)
              .join('\n')}
          </ul>
        </section>
        <section>
          <h2>More Titles</h2>
          <ul>
            ${relatedFilms
              .map((rf) => `<li><a href="/films/${rf.slug}">${escapeHtml(rf.title)} (${rf.year})</a></li>`)
              .join('\n')}
          </ul>
        </section>
      </main>`;

    return {
      title,
      html: wrapDecoyDocument({ title, description: film.synopsis, jsonLd, body }),
    };
  }

  const baseIdx = hashString(cleanPath || '/') % DECOY_PEOPLE_COUNT;
  const peopleSample = Array.from({ length: 24 }, (_, i) => getDecoyPerson(baseIdx + i * 23));
  const filmsSample = Array.from({ length: 12 }, (_, i) => getDecoyFilm(baseIdx + i * 11));
  const title = 'MuviDB Directory — African Cinema & Talent Archive';
  const description = 'Browse regional talent profiles, ensemble credits, and independent production listings.';
  const body = `
    <main data-catalog="synthetic-archive">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(description)}</p>
      <section>
        <h2>Featured Talent</h2>
        <ul>
          ${peopleSample.map((p) => `<li><a href="/people/${p.slug}">${escapeHtml(p.name)}</a> — ${escapeHtml(p.city)}</li>`).join('\n')}
        </ul>
      </section>
      <section>
        <h2>Catalog Titles</h2>
        <ul>
          ${filmsSample.map((f) => `<li><a href="/films/${f.slug}">${escapeHtml(f.title)} (${f.year})</a></li>`).join('\n')}
        </ul>
      </section>
    </main>`;

  return {
    title,
    html: wrapDecoyDocument({ title, description, jsonLd: '', body }),
  };
}

function wrapDecoyDocument(opts: {
  title: string;
  description: string;
  jsonLd: string;
  body: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.title)}</title>
  <meta name="description" content="${escapeHtml(opts.description)}" />
  <meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
  ${opts.jsonLd ? `<script type="application/ld+json">${opts.jsonLd}</script>` : ''}
</head>
<body>
${opts.body}
</body>
</html>`;
}

export function renderDecoySitemapXml(baseUrl = 'https://muvidb.com', limit = 1000): string {
  const count = Math.max(1, Math.min(DECOY_PEOPLE_COUNT, limit));
  const today = new Date().toISOString().slice(0, 10);
  const urls: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = getDecoyPerson(i);
    urls.push(`  <url>\n    <loc>${baseUrl}/people/${p.slug}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
}

export function applyDecoyResponseHeaders(res: any, contentType: string): void {
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('CDN-Cache-Control', 'private, no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
}
