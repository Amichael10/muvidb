import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import * as cheerio from 'cheerio';

dotenv.config({ path: '.env.local' });
dotenv.config();

const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials');
  process.exit(1);
}

const sb = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,*/*',
};

function slugify(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function resolveUrl(base: string, rel?: string | null): string | null {
  if (!rel) return null;
  const cleaned = rel.trim().replace(/&amp;/g, '&');
  if (!cleaned || cleaned.startsWith('data:')) return null;
  try {
    return new URL(cleaned, base).href;
  } catch {
    return null;
  }
}

function getExt(ct: string, url: string): string {
  const l = ct.toLowerCase();
  if (l.includes('webp')) return 'webp';
  if (l.includes('png')) return 'png';
  if (l.includes('svg')) return 'svg';
  if (l.includes('jpeg') || l.includes('jpg')) return 'jpg';
  const m = url.split('?')[0].match(/\.(png|jpe?g|webp|svg)$/i);
  return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'png';
}

async function downloadAndUpload(url: string, storagePathBase: string): Promise<string | null> {
  try {
    const r = await fetch(url, {
      headers: { ...HEADERS, Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,*/*' },
      signal: AbortSignal.timeout(12000),
      redirect: 'follow',
    });
    if (!r.ok) return null;
    const ct = (r.headers.get('content-type') || '').split(';')[0].trim();
    if (!ct.startsWith('image/') || ct.includes('icon')) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.byteLength < 800) return null;
    const ext = getExt(ct, r.url || url);
    const path = `${storagePathBase}.${ext}`;
    const { error } = await sb.storage.from('film-images').upload(path, buf, { contentType: ct, upsert: true });
    if (error) return null;
    return sb.storage.from('film-images').getPublicUrl(path).data.publicUrl;
  } catch {
    return null;
  }
}

type AcademySeed = {
  name: string;
  slug: string;
  headquarters: string;
  website?: string;
  probeUrl?: string;
  instagram_url?: string;
};

const ACADEMIES: AcademySeed[] = [
  { name: 'Africa Digital Media Institute (ADMI)', slug: 'africa-digital-media-institute-admi', headquarters: 'Nairobi, Kenya', website: 'https://admi.africa/', probeUrl: 'https://admi.africa/' },
  { name: 'Wimpro Academy', slug: 'wimpro-academy', headquarters: 'Africa', website: 'https://www.wimproacademy.com/', probeUrl: 'https://www.wimproacademy.com/' },
  { name: 'Kampala Film School', slug: 'kampala-film-school', headquarters: 'Kampala, Uganda', website: 'https://kampalafilmsch.org/', probeUrl: 'https://kampalafilmsch.org/' },
  { name: 'National Film & Television Institute (NAFTI)', slug: 'nafti-ghana', headquarters: 'Accra, Ghana', website: 'https://nafti.edu.gh/', probeUrl: 'https://nafti.edu.gh/about/' },
  { name: 'Kenya Institute of Mass Communication (KIMC)', slug: 'kimc-kenya', headquarters: 'Nairobi, Kenya', website: 'https://kimc.ac.ke/', probeUrl: 'https://kimc.ac.ke/' },
  { name: 'Afrigos Film & Media Academy', slug: 'afrigos-film-media-academy', headquarters: 'Lagos, Nigeria', website: 'https://www.afrigos-academy.com/', probeUrl: 'https://www.afrigos-academy.com/courses-programs/' },
  { name: 'Asaba Film Academy', slug: 'asaba-film-academy', headquarters: 'Asaba, Nigeria', instagram_url: 'https://www.instagram.com/officialasabafilmacademy/' },
  { name: 'Empire Film Academy', slug: 'empire-film-academy', headquarters: 'Nigeria', instagram_url: 'https://www.instagram.com/empirefilmacademy_/' },
  { name: 'AFDA', slug: 'afda-south-africa', headquarters: 'Cape Town & Johannesburg, South Africa', website: 'https://afda.co.za/', probeUrl: 'https://afda.co.za/' },
  { name: 'CityVarsity', slug: 'cityvarsity-south-africa', headquarters: 'Cape Town & Johannesburg, South Africa', website: 'https://cityvarsity.co.za/', probeUrl: 'https://cityvarsity.co.za/' },
  { name: 'AACA Film & Acting School', slug: 'aaca-film-acting-school', headquarters: 'South Africa', website: 'https://aaca.co.za/', probeUrl: 'https://aaca.co.za/' },
  { name: 'Boston Media House', slug: 'boston-media-house', headquarters: 'Johannesburg, South Africa', website: 'https://www.boston.ac.za/', probeUrl: 'https://www.boston.ac.za/' },
  { name: 'Dunamis Creative Arts School', slug: 'dunamis-creative-arts-school', headquarters: 'South Africa', website: 'https://www.difc.org.za/', probeUrl: 'https://www.difc.org.za/' },
  { name: 'Midlands State University', slug: 'midlands-state-university', headquarters: 'Gweru, Zimbabwe', website: 'https://www.msu.ac.zw/', probeUrl: 'https://www.msu.ac.zw/' },
];

async function probeWebsite(seed: AcademySeed) {
  if (!seed.probeUrl) return {};
  try {
    const r = await fetch(seed.probeUrl, { headers: HEADERS, signal: AbortSignal.timeout(15000), redirect: 'follow' });
    if (!r.ok) {
      console.log(`  ! ${seed.name} probe HTTP ${r.status}`);
      return {};
    }
    const html = await r.text();
    const finalUrl = r.url || seed.probeUrl;
    const $ = cheerio.load(html);

    const metaDesc = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';
    const ogImg = resolveUrl(finalUrl, $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content'));
    const appleIcon = resolveUrl(finalUrl, $('link[rel*="apple-touch-icon"]').attr('href'));

    const imgs = $('img')
      .map((_, el) => ({
        src: resolveUrl(finalUrl, $(el).attr('src') || $(el).attr('data-src')),
        alt: ($(el).attr('alt') || '').trim(),
        cls: ($(el).attr('class') || '').trim(),
      }))
      .get()
      .filter((i) => !!i.src);

    const logoCandidates = [...new Set([
      ...imgs.filter((i) => /logo/i.test(`${i.src} ${i.alt} ${i.cls}`)).map((i) => i.src!),
      appleIcon,
    ].filter((u): u is string => !!u))];

    const bannerCandidates = [...new Set([
      ogImg,
      ...imgs.filter((i) => !/logo|icon|avatar/i.test(`${i.src} ${i.alt}`) && /hero|banner|slider|campus|wp-content\/uploads/i.test(`${i.src} ${i.alt} ${i.cls}`)).map((i) => i.src!),
    ].filter((u): u is string => !!u))];

    let logo_url: string | null = null;
    for (const c of logoCandidates) {
      logo_url = await downloadAndUpload(c, `academies/${seed.slug}-logo`);
      if (logo_url) break;
    }

    let banner_url: string | null = null;
    for (const c of bannerCandidates) {
      if (c === logo_url) continue;
      banner_url = await downloadAndUpload(c, `academies/${seed.slug}-banner`);
      if (banner_url) break;
    }

    return {
      description: metaDesc.trim() || null,
      logo_url,
      banner_url,
    };
  } catch (e: any) {
    console.log(`  ! ${seed.name} probe error: ${e.message}`);
    return {};
  }
}

async function main() {
  for (const seed of ACADEMIES) {
    console.log(`\n→ Processing ${seed.name}...`);
    const { data: existing } = await sb
      .from('companies')
      .select('id, name, slug, logo_url, banner_url, description, website, instagram_url, company_type')
      .or(`slug.eq.${seed.slug},name.ilike.${seed.name.replace(/,/g, ' ')}`)
      .limit(1)
      .maybeSingle();

    const probed = await probeWebsite(seed);

    if (existing?.id) {
      const patch: Record<string, any> = { company_type: 'academy' };
      if ((!existing.website || existing.website === '.') && seed.website) patch.website = seed.website;
      if (!existing.instagram_url && seed.instagram_url) patch.instagram_url = seed.instagram_url;
      if (!existing.logo_url && probed.logo_url) patch.logo_url = probed.logo_url;
      if (!existing.banner_url && probed.banner_url) patch.banner_url = probed.banner_url;
      if (!existing.description && probed.description) patch.description = probed.description;

      await sb.from('companies').update(patch).eq('id', existing.id);
      console.log(`  ✓ Updated existing (${existing.name}):`, Object.keys(patch));
    } else {
      const { error } = await sb.from('companies').insert({
        name: seed.name,
        slug: seed.slug,
        company_type: 'academy',
        headquarters: seed.headquarters,
        website: seed.website || null,
        instagram_url: seed.instagram_url || null,
        description: probed.description || null,
        logo_url: probed.logo_url || null,
        banner_url: probed.banner_url || null,
      });
      if (error) {
        console.warn(`  ✗ Insert failed (${seed.name}): ${error.message}`);
      } else {
        console.log(`  ✓ Inserted ${seed.name} | logo:${!!probed.logo_url} banner:${!!probed.banner_url}`);
      }
    }
  }
  console.log('\n🎉 Done importing confirmed African academies!');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
