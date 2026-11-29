import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const sb = createClient(
  (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim(),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  { auth: { persistSession: false } }
);

const WINNERS: { category: string; film: string; person?: string; role?: string }[] = [
  { category: 'Best Film', film: 'One Woman, One Bra' },
  { category: 'Best Director', film: 'The Color of Exile', person: 'Azlarabe Alaoui', role: 'Director' },
  { category: 'Best Debut Feature Film by a Director', film: 'One Woman, One Bra', person: 'Vincho Nchogu', role: 'Director' },
  { category: 'Ousmane Sembène Award for Best Film in an African Language', film: 'One Woman, One Bra' },
  { category: 'NFVCB Award for Best Nigerian Film', film: 'To Adaego With Love', person: 'Nwamaka Chikezie', role: 'Director' },
  { category: 'Best Actor in a Leading Role', film: 'Lights Out', person: 'Wale Ojo', role: 'Actor' },
  { category: 'Best Actress in a Leading Role', film: 'The Color of Exile', person: 'Naky Sy Savané', role: 'Actor' },
  { category: 'Best Actor in a Supporting Role', film: 'Slum Bomber', person: 'Samuel Kabugo', role: 'Actor' },
  { category: 'Best Actress in a Supporting Role', film: 'The Herd', person: 'Linda Ejiofor', role: 'Actor' },
  { category: 'Best Young/Promising Actor', film: 'Hanami', person: 'Dailma Mendes', role: 'Actor' },
  { category: 'Achievement in Cinematography', film: 'The Color of Exile' },
  { category: 'Achievement in Sound', film: 'The Color of Exile' },
  { category: 'Achievement in Screenplay', film: 'To Adaego With Love' },
  { category: 'Achievement in Editing', film: 'The Trek' },
  { category: 'Achievement in Visual Effects', film: 'The Creek' },
  { category: 'Achievement in Production Design', film: 'The Herd' },
  { category: 'Achievement in Make-Up', film: 'The Herd' },
  { category: 'Achievement in Soundtrack', film: 'Evi' },
  { category: 'Best Short Film', film: 'God Sleeps On Sundays' },
  { category: 'Efere Ozako AMAA Award for Best Short Film', film: 'The Last Miracle' },
  { category: 'Best Animation', film: 'Ana Fein W Geit Menein' },
  { category: 'Best Documentary', film: 'Truck Mama' },
  { category: 'Best Diaspora Narrative Feature', film: 'Montmartre' },
  { category: 'Best Diaspora Short', film: 'Cross Roads' },
  { category: 'Best Diaspora Documentary', film: 'Nashville Soul' },
];

function slugify(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
}

function mergeAward(existing: any, entry: { award: string; name: string; year: number; category: string; work: string; won: boolean }) {
  const list = Array.isArray(existing) ? [...existing] : [];
  const dup = list.some(
    (a) => a && Number(a.year) === entry.year && String(a.category || '').toLowerCase() === entry.category.toLowerCase()
  );
  if (!dup) list.push(entry);
  return { list, added: !dup };
}

async function main() {
  let filmAwardsAdded = 0;
  let personAwardsAdded = 0;

  for (const w of WINNERS) {
    // 1. Match or create film
    let { data: film } = await sb.from('films').select('id, title, awards').ilike('title', w.film).limit(1).maybeSingle();
    if (!film) {
      const { data: created } = await sb
        .from('films')
        .insert({
          title: w.film,
          slug: `${slugify(w.film)}-2026-${Math.random().toString(36).slice(2, 5)}`,
          year: 2026,
          trailer_source: 'external',
          is_published: true,
          status: 'released',
        })
        .select('id, title, awards')
        .single();
      film = created;
      if (film) console.log(`  + Created film: ${film.title}`);
    }

    if (film) {
      const { list, added } = mergeAward(film.awards, {
        award: 'AMAA',
        name: 'Africa Movie Academy Awards',
        year: 2026,
        category: w.category,
        work: w.film,
        won: true,
      });
      if (added) {
        await sb.from('films').update({ awards: list }).eq('id', film.id);
        filmAwardsAdded++;
      }
    }

    // 2. Match or create person (if acting/directing category)
    if (w.person) {
      let { data: person } = await sb.from('people').select('id, name, awards').ilike('name', w.person).limit(1).maybeSingle();
      if (!person) {
        const { data: createdP } = await sb
          .from('people')
          .insert({
            name: w.person,
            slug: `${slugify(w.person)}-${Math.random().toString(36).slice(2, 5)}`,
            known_for_department: w.role === 'Director' ? 'Directing' : 'Acting',
            status: 'community',
          })
          .select('id, name, awards')
          .single();
        person = createdP;
        if (person) console.log(`  + Created person: ${person.name}`);
      }

      if (person) {
        const { list, added } = mergeAward(person.awards, {
          award: 'AMAA',
          name: 'Africa Movie Academy Awards',
          year: 2026,
          category: w.category,
          work: w.film,
          won: true,
        });
        if (added) {
          await sb.from('people').update({ awards: list }).eq('id', person.id);
          personAwardsAdded++;
        }
        if (film) {
          const { data: exCred } = await sb
            .from('credits')
            .select('id')
            .eq('film_id', film.id)
            .eq('person_id', person.id)
            .maybeSingle();
          if (!exCred) {
            await sb.from('credits').insert({ film_id: film.id, person_id: person.id, role: w.role || 'Actor', billing_order: 1 });
          }
        }
      }
    }
  }

  console.log(`\n✓ AMAA 2026 sync complete: ${filmAwardsAdded} film awards added, ${personAwardsAdded} person awards added.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
