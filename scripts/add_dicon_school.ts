import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { createClient } from '@supabase/supabase-js';

const sb = createClient(
  (process.env.VITE_SUPABASE_URL || '').trim(),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
);

const ALUMNI = [
  {
    name: 'Ariyo Oluwakemisola Apesin',
    alias: 'Kemity',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1779135311468-b5c29503-a344-4601-9fc5-a0e100bf1b00.webp',
    role: 'Actress, Filmmaker',
  },
  {
    name: 'Bello Ojumoola Lateefat',
    alias: 'Ojumola Bello',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1780437500577-5e648dd5-f71f-4ba7-90e5-a1e64fb4778e.webp',
    role: 'Actress, Producer, Director',
  },
  {
    name: 'Martins Ogbebor',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1780437058739-79f05a95-9b48-4fc4-8ee3-cc2f35e46702.webp',
    role: 'Actor',
  },
  {
    name: 'Felix Omolola Egbowon',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1780438687034-48932281-4fa9-42c3-a0b5-b945f7cd6949.webp',
    role: 'Actor',
  },
  {
    name: 'Niyi Michael Bakare',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1779134105207-e208c828-b14a-46b2-b074-8fa3a82d500f.webp',
    role: 'Actor',
  },
  {
    name: 'Shittu Ifejide Robiu',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1780438322932-21cd0e8c-a878-46d1-b5bf-c50004e8eace.webp',
    role: 'Actor',
  },
  {
    name: 'Tolani Dada',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1779134384407-58539e6a-dbe0-45dc-b723-108b32d108df.webp',
    role: 'Actor',
  },
  {
    name: 'Yemi Adeyemi',
    photo: 'https://ludflwlaxxzzexhaexyz.supabase.co/storage/v1/object/public/media/alumni/avatars/1780437954649-24c2b7ce-2744-4782-8979-eabbfb4a851d.webp',
    role: 'Actor',
  },
];

async function main() {
  const { data: acads } = await sb
    .from('companies')
    .select('id, name, slug, company_type, logo_url, banner_url, headquarters, founder_name, alumni_count, faculties')
    .eq('company_type', 'academy')
    .limit(5);
  console.log('Existing academies:', acads);

  // Check if D'Icon School already exists
  const { data: existing } = await sb
    .from('companies')
    .select('id, name, slug')
    .ilike('name', "%D'Icon%")
    .maybeSingle();

  const payload = {
    name: "D'Icon School of Performing Arts",
    slug: 'dicon-school-of-performing-arts',
    company_type: 'academy',
    description:
      "Nigeria's premier Yoruba performing arts school, founded by award-winning actor and filmmaker Ibrahim Yekini (Itele D'Icon). Blends disciplined craft, stage intensity, and real on-set production experience across acting, scriptwriting, directing, and film production.",
    headquarters: 'Lagos, Nigeria',
    focus: 'Yoruba Performing Arts, Acting, Scriptwriting, Film Directing & Production',
    website: 'https://www.diconschool.com/',
    instagram_url: 'https://instagram.com/dicon_schoolofpfa',
    youtube_url: 'http://www.youtube.com/@itelediconstudio',
    logo_url: 'https://diconschool.com/opengraph-image',
    banner_url: 'https://www.diconschool.com/media/founder/ibrahim-yekini.jpg',
    founder_name: "Ibrahim Yekini (Itele D'Icon)",
    alumni_count: 200,
    faculties: ['Acting & Performance', 'Scriptwriting', 'Film Directing', 'Film Production'],
    languages: ['Yoruba', 'English'],
    verified: true,
  };

  let companyId: string;
  if (existing) {
    await sb.from('companies').update(payload).eq('id', existing.id);
    companyId = existing.id;
    console.log('Updated existing academy:', existing.id);
  } else {
    const { data: inserted, error } = await sb
      .from('companies')
      .insert(payload)
      .select('id')
      .single();
    if (error) throw error;
    companyId = inserted.id;
    console.log('Inserted new academy:', companyId);
  }

  // Link founder & 8 alumni via talent_representations
  for (const al of ALUMNI) {
    let { data: person } = await sb
      .from('people')
      .select('id, photo_url')
      .ilike('name', al.name)
      .limit(1)
      .maybeSingle();
    if (!person && al.alias) {
      const res = await sb.from('people').select('id, photo_url').ilike('name', al.alias).limit(1).maybeSingle();
      person = res.data;
    }
    if (!person) {
      const slug = al.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '-' + Math.random().toString(36).slice(2, 6);
      const { data: newP, error: pErr } = await sb
        .from('people')
        .insert({ name: al.name, slug, photo_url: al.photo })
        .select('id, photo_url')
        .single();
      if (pErr) {
        console.warn('Person insert error:', al.name, pErr.message);
        continue;
      }
      person = newP;
    } else if (!person.photo_url) {
      await sb.from('people').update({ photo_url: al.photo }).eq('id', person.id);
    }
    if (person?.id) {
      const { data: rExist } = await sb
        .from('talent_representations')
        .select('id')
        .eq('company_id', companyId)
        .eq('person_id', person.id)
        .maybeSingle();
      if (!rExist) {
        const { error: repErr } = await sb.from('talent_representations').insert({
          company_id: companyId,
          person_id: person.id,
          representation_type: 'alumni',
          notes: al.role,
        });
        if (repErr) console.warn('Rep insert error:', al.name, repErr.message);
        else console.log('Linked alumni:', al.name);
      }
    }
  }
}

main().catch(console.error);
