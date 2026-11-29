import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { createClient } from '@supabase/supabase-js';

const sb = createClient(
  (process.env.VITE_SUPABASE_URL || '').trim(),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
);

function makeSlug(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

interface NomEntry {
  title: string;
  matchSlug?: string;
  imdbId?: string;
  country: string;
  contentType: 'short_film' | 'movie';
  directors: string[];
  actors?: string[];
  categories: string[];
}

const AAIF_2026_AFRICAN: NomEntry[] = [
  {
    title: 'Mara Mania',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Feranmi Abiola'],
    categories: ['Best Documentary', 'Best Director'],
  },
  {
    title: 'Becheve, Guardians of the Mountain',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Jeffrey Okwodu'],
    actors: ['Ngo Hans Abebe'],
    categories: ['Best Documentary', 'Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Best Director', 'Best Actor'],
  },
  {
    title: 'Click, Bait, Repeat',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Favour Efe Vincent'],
    actors: ['Favour Omini'],
    categories: ['Best Documentary', 'Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Nigeria Network of NGOs Social Impact Award', 'Best Director', 'Best Actor'],
  },
  {
    title: 'Ewu Ivie',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Ikechukwu Emmanuel Okoro'],
    categories: ['Best Documentary', 'Best Director'],
  },
  {
    title: 'Mi Tazi',
    matchSlug: 'mi-tazi',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Blessing Bulus'],
    categories: ['Best Documentary', 'Best Director'],
  },
  {
    title: 'The Red and The Grey Matter',
    country: 'Senegal',
    contentType: 'short_film',
    directors: ['Willie Schumann', 'Rainer Traube'],
    categories: ['Best Documentary', 'Best Director'],
  },
  {
    title: 'A Nation of Brutality',
    imdbId: 'tt43338266',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Ogochukwu Umeadi'],
    categories: ['Best Documentary', 'Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Nigeria Network of NGOs Social Impact Award', 'Best Director'],
  },
  {
    title: 'Voice of the River',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Lawal Adekunle McDouglas', 'Obasohan Omoregbee Pedro'],
    categories: ['Best Short Film', 'Ikuku Award for Emerging African Storytelling'],
  },
  {
    title: 'Ireti Nbe',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Rafia Ansari'],
    categories: ['Best Short Film', 'Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Best Director'],
  },
  {
    title: 'ALL Falls Down',
    matchSlug: 'all-falls-down',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Faisal Adeife Abdulkarim-Yusuf'],
    categories: ['Best Short Film', 'Ikuku Award for Emerging African Storytelling'],
  },
  {
    title: 'Project Beta',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Nnamdi Anslem Ojiaku'],
    categories: ['Best Short Film', 'Ikuku Award for Emerging African Storytelling'],
  },
  {
    title: 'Empty House',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Best Ayemere Okoduwa'],
    actors: ['Deza the Great'],
    categories: ['Best Short Film', 'Ikuku Award for Emerging African Storytelling', 'Nigeria Network of NGOs Social Impact Award', 'Best Actor'],
  },
  {
    title: 'The Politician',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Damilare Williams-Shires', 'Vanessa Christilla Patinvo'],
    categories: ['Best Short Film', 'Ikuku Award for Emerging African Storytelling', 'Best Student Film', 'Best Director'],
  },
  {
    title: 'United to Save',
    country: 'Uganda',
    contentType: 'short_film',
    directors: ['Ssekaana Frank'],
    categories: ['Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Nigeria Network of NGOs Social Impact Award', 'Best Animation'],
  },
  {
    title: 'Take My Hand',
    country: 'Uganda',
    contentType: 'short_film',
    directors: ['David Mukama'],
    categories: ['Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact'],
  },
  {
    title: 'Crimes Against Children: Ep. 1 (Leniency in Sexual Exploitation Laws)',
    country: 'Kenya',
    contentType: 'short_film',
    directors: ['Dr. Lisa Spencer'],
    categories: ['Best Cinematography (SDG films)', 'Jury Prize for Impact'],
  },
  {
    title: 'Until Six',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Ibrahim Oladimeji Abdulsalam'],
    actors: ['Grace Dauda'],
    categories: ['Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Nigeria Network of NGOs Social Impact Award', 'Best Actor'],
  },
  {
    title: 'Beneath the Rain',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Felix Eromosele Ekeka'],
    categories: ['Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Best Animation'],
  },
  {
    title: 'Fate Not Faith',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Omotade Joseph Oyawoye'],
    actors: ['Rhoda Inaju'],
    categories: ['Best Cinematography (SDG films)', 'Ikuku Award for Emerging African Storytelling', 'Jury Prize for Impact', 'Best Actor'],
  },
  {
    title: 'Hush',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Odaro Eguavoen'],
    categories: ['Ikuku Award for Emerging African Storytelling', 'Best Student Film', 'Best Director'],
  },
  {
    title: 'Òkolà',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Paul Lasisi'],
    categories: ['Ikuku Award for Emerging African Storytelling', 'Nigeria Network of NGOs Social Impact Award'],
  },
  {
    title: 'Son of Man',
    country: 'Ghana',
    contentType: 'short_film',
    directors: ['Prince Banini'],
    categories: ['Ikuku Award for Emerging African Storytelling'],
  },
  {
    title: 'I No Be Ashawo (I Am Not a Prostitute)',
    imdbId: 'tt41487522',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Buari Olalekan'],
    actors: ['Nancy Isime'],
    categories: ['Ikuku Award for Emerging African Storytelling', 'Nigeria Network of NGOs Social Impact Award', 'Best Actor'],
  },
  {
    title: '1785',
    country: 'Rwanda',
    contentType: 'short_film',
    directors: ['Ntare Gama Allan', 'Uwihaye Jackson', 'Kamanzi Shami Joel'],
    categories: ['Ikuku Award for Emerging African Storytelling', 'Best Student Film', 'Best Director'],
  },
  {
    title: 'Folded Truth',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Hamzat Barakat'],
    actors: ['Adejumobi Abisola Victoria'],
    categories: ['Ikuku Award for Emerging African Storytelling', 'Best Director', 'Best Actor'],
  },
  {
    title: 'Perfect Imperfections',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Charles Love'],
    actors: ['Uche Montana'],
    categories: ['Ikuku Award for Emerging African Storytelling', 'Best Actor'],
  },
  {
    title: 'Echoes',
    country: "Côte d'Ivoire",
    contentType: 'short_film',
    directors: ['Vanessa Christilla Patinvoh'],
    categories: ['Nigeria Network of NGOs Social Impact Award'],
  },
  {
    title: 'The Leak',
    country: 'Nigeria',
    contentType: 'short_film',
    directors: ['Ibukunoluwa Odujoko', 'Victory Tochukwu'],
    categories: ['Nigeria Network of NGOs Social Impact Award', 'Best Student Film', 'Best Director'],
  },
];

async function fetchImdbMeta(imdbId: string) {
  try {
    const r = await fetch(`https://www.imdb.com/title/${imdbId}/`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    });
    if (!r.ok) return null;
    const html = await r.text();
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (!m) return null;
    const ld = JSON.parse(m[1]);
    return {
      description: ld.description || null,
      image: ld.image || null,
      actors: (ld.actor || []).map((a: any) => a.name).filter(Boolean),
    };
  } catch {
    return null;
  }
}

async function ensurePerson(name: string, awardEntries: any[]) {
  const { data: existing } = await sb
    .from('people')
    .select('id, name, awards')
    .ilike('name', name)
    .limit(1)
    .maybeSingle();

  let personId: string;
  if (existing) {
    personId = existing.id;
    const cur = Array.isArray(existing.awards) ? existing.awards : [];
    const merged = [...cur];
    for (const aw of awardEntries) {
      if (!merged.some((x: any) => x.org === aw.org && x.year === aw.year && x.category === aw.category && x.work === aw.work)) {
        merged.push(aw);
      }
    }
    await sb.from('people').update({ awards: merged }).eq('id', personId);
  } else {
    const slug = `${makeSlug(name)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: inserted, error } = await sb
      .from('people')
      .insert({ name, slug, awards: awardEntries })
      .select('id')
      .single();
    if (error) throw error;
    personId = inserted.id;
  }
  return personId;
}

async function ensureCredit(filmId: string, personId: string, role: 'director' | 'actor') {
  const { data: existing } = await sb
    .from('credits')
    .select('id')
    .eq('film_id', filmId)
    .eq('person_id', personId)
    .eq('role', role)
    .maybeSingle();
  if (!existing) {
    await sb.from('credits').insert({ film_id: filmId, person_id: personId, role });
  }
}

async function main() {
  for (const item of AAIF_2026_AFRICAN) {
    const filmAwards = item.categories.map((cat) => ({
      org: 'AAIFF',
      year: 2026,
      category: cat,
      won: false,
      work: item.title,
    }));

    let filmId: string | null = null;
    if (item.matchSlug) {
      const { data } = await sb.from('films').select('id, awards').eq('slug', item.matchSlug).maybeSingle();
      if (data) {
        filmId = data.id;
        const cur = Array.isArray(data.awards) ? data.awards : [];
        const merged = [...cur];
        for (const aw of filmAwards) {
          if (!merged.some((x: any) => x.org === 'AAIFF' && x.year === 2026 && x.category === aw.category)) {
            merged.push(aw);
          }
        }
        await sb.from('films').update({ awards: merged }).eq('id', filmId);
        console.log('Updated existing film:', item.title);
      }
    }

    if (!filmId) {
      const candidateSlug = `${makeSlug(item.title)}-2026`;
      const { data: bySlug } = await sb.from('films').select('id, awards').eq('slug', candidateSlug).maybeSingle();
      if (bySlug) {
        filmId = bySlug.id;
        const cur = Array.isArray(bySlug.awards) ? bySlug.awards : [];
        const merged = [...cur];
        for (const aw of filmAwards) {
          if (!merged.some((x: any) => x.org === 'AAIFF' && x.year === 2026 && x.category === aw.category)) {
            merged.push(aw);
          }
        }
        await sb.from('films').update({ awards: merged }).eq('id', filmId);
        console.log('Updated existing 2026 film:', item.title);
      } else {
        const imdbMeta = item.imdbId ? await fetchImdbMeta(item.imdbId) : null;
        const { data: inserted, error } = await sb
          .from('films')
          .insert({
            title: item.title,
            slug: candidateSlug,
            year: 2026,
            content_type: item.contentType,
            countries: [item.country],
            synopsis: imdbMeta?.description || `Official 2026 All Africans Indie Film Festival (AAIFF) nominee from ${item.country}.`,
            poster_url: imdbMeta?.image || null,
            imdb_id: item.imdbId || null,
            awards: filmAwards,
            source: 'aaiff',
          })
          .select('id')
          .single();
        if (error) {
          console.error('Insert failed for', item.title, error.message);
          continue;
        }
        filmId = inserted.id;
        console.log('Inserted new film:', item.title, imdbMeta?.image ? '(with IMDb metadata)' : '');
      }
    }

    if (!filmId) continue;

    // Reconcile directors
    for (const dir of item.directors) {
      const dirAwards = item.categories.includes('Best Director')
        ? [{ org: 'AAIFF', year: 2026, category: 'Best Director', won: false, work: item.title }]
        : [];
      const pid = await ensurePerson(dir, dirAwards);
      await ensureCredit(filmId, pid, 'director');
    }

    // Reconcile nominated actors
    for (const act of item.actors || []) {
      const actAwards = item.categories.includes('Best Actor')
        ? [{ org: 'AAIFF', year: 2026, category: 'Best Actor', won: false, work: item.title }]
        : [];
      const pid = await ensurePerson(act, actAwards);
      await ensureCredit(filmId, pid, 'actor');
    }
  }
  console.log('Done!');
}

main().catch(console.error);
