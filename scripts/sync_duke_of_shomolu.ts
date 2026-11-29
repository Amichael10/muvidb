import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY!;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const BASE_URL = 'https://dukeofshomolu.com';
const COMPANY_ID = 'a7e9a0c2-2962-448d-9923-70725b08e83d';

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8217;|&#x2019;/g, '’')
    .replace(/&#8216;|&#x2018;/g, '‘')
    .replace(/&#8220;|&#x201c;/g, '“')
    .replace(/&#8221;|&#x201d;/g, '”')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&middot;/g, '·');
}

function normTitle(t: string): string {
  return t
    .toLowerCase()
    .replace(/[:\-–—]/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\b(the|a|an|stage play|encore)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toSlug(t: string): string {
  return t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function absUrl(u: string): string {
  if (!u) return '';
  if (u.startsWith('http://') || u.startsWith('https://')) return u;
  return `${BASE_URL}${u.startsWith('/') ? '' : '/'}${u}`;
}

async function fetchHtml(path: string): Promise<string> {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return await res.text();
}

interface ScrapedProduction {
  path: string;
  slugPart: string;
  title: string;
  director: string | null;
  category: string | null;
  synopsis: string | null;
  city: string;
  country: string;
  venue: string | null;
  year: number | null;
  images: string[];
}

function parseProductionPage(path: string, html: string, cardDirector: string | null): ScrapedProduction {
  const slugPart = path.replace(/^\/productions\//, '').replace(/\/$/, '');
  const h1Raw = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
  const title = decodeHtml(h1Raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) || slugPart;

  // Cut off before "Next production" so we don't grab the next production's thumbnail
  const nextIdx = html.search(/Next production/i);
  const mainSlice = nextIdx > 0 ? html.slice(0, nextIdx) : html;

  const imgs = [...new Set(
    [...mainSlice.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)]
      .map(m => m[1])
      .filter(s => !/logo|icon|favicon|avatar/i.test(s))
      .map(absUrl)
  )];

  // Extract body text without nav/footer/scripts
  const cleanMain = mainSlice
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '');

  const lines = cleanMain
    .replace(/<[^>]+>/g, '\n')
    .split('\n')
    .map(l => decodeHtml(l).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Find "About the production" -> collect paragraphs until "Category" or "Next production"
  let synopsis: string | null = null;
  const aboutIdx = lines.findIndex(l => /^About the production$/i.test(l));
  if (aboutIdx >= 0) {
    const endIdx = lines.findIndex((l, i) => i > aboutIdx && /^(Category|Next production|Scroll|Gallery)$/i.test(l));
    const synLines = lines.slice(aboutIdx + 1, endIdx > aboutIdx ? endIdx : undefined)
      .filter(l => l.length > 20);
    if (synLines.length > 0) synopsis = synLines.join('\n\n');
  }

  let category: string | null = null;
  const catIdx = lines.findIndex(l => /^Category$/i.test(l));
  if (catIdx >= 0 && lines[catIdx + 1]) {
    category = lines[catIdx + 1];
  }

  let director = cardDirector;
  if (!director) {
    const dirLine = lines.find(l => /^Directed by\s+/i.test(l));
    if (dirLine) director = dirLine.replace(/^Directed by\s+/i, '').trim();
  }

  const isLondon = /london|uk/i.test(title) || /london|uk/i.test(category || '');
  const isEkiti = /ekiti/i.test(title);
  const isArochukwu = /arochukwu/i.test(title);
  const isIkenne = /ikenne/i.test(title);

  const city = isLondon ? 'London' : isEkiti ? 'Ado-Ekiti' : isArochukwu ? 'Arochukwu' : isIkenne ? 'Ikenne' : 'Lagos';
  const country = isLondon ? 'United Kingdom' : 'Nigeria';
  const yearMatch = title.match(/\b(20\d{2})\b/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : null;

  return {
    path,
    slugPart,
    title,
    director,
    category,
    synopsis,
    city,
    country,
    venue: null,
    year,
    images: imgs,
  };
}

async function enrichCompany() {
  // Check existing company_type values in companies to use an idiomatic value
  const { data: sampleTypes } = await supabase
    .from('companies')
    .select('company_type')
    .not('company_type', 'is', null)
    .limit(20);
  const distinctTypes = [...new Set((sampleTypes || []).map(r => r.company_type))];
  console.log('Existing company_type values:', distinctTypes);

  const updates = {
    description:
      'Set up in 2016 to tell Nigerian and African stories in superlative and exponential stage productions. Led by Executive Chairman Joseph Edgar and MD/CEO Mofoluwake O. Edgar, Duke of Shomolu Foundation has staged over 30 historical and contemporary plays seen by 100,000+ audience members and involving 5,000+ thespians and crew.',
    logo_url: 'https://dukeofshomolu.com/images/duke-of-shomolu-logo.png',
    banner_url: 'https://dukeofshomolu.com/images/about%20hero.jpg',
    website: 'https://dukeofshomolu.com',
    founded_year: 2016,
    headquarters: '28, Raymond Njoku Street, SW Ikoyi, Lagos, Nigeria',
    founder_name: 'Joseph Edgar',
    company_type: distinctTypes.includes('theatre') ? 'theatre' : distinctTypes.includes('production_company') ? 'production_company' : 'Production Company',
    focus: 'Historical & Cultural Nigerian Stage Plays, Musicals & Live Theatre',
    years_active: '2016–Present',
    languages: ['English', 'Yoruba', 'Igbo', 'Hausa', 'Pidgin'],
    contact_email: 'info@dukeofshomolu.com',
    contact_phone: '+234 703 526 4355',
    booking_url: 'https://dukeofshomolu.com/upcoming-shows',
    instagram_url: 'https://www.instagram.com/dukeofshomolufoundation',
    youtube_url: 'https://www.youtube.com/channel/UC9vu5uWnWUOnucYQ2G39jxA',
    twitter_url: 'https://x.com/dukeofshomolu20',
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from('companies').update(updates).eq('id', COMPANY_ID);
  if (error) throw error;
  console.log('✅ Enriched Duke of Shomolu Foundation in companies');
}

async function syncPlayImages(playId: string, imageUrls: string[], playTitle: string) {
  if (imageUrls.length === 0) return 0;
  const { data: existing } = await supabase
    .from('play_images')
    .select('url')
    .eq('play_id', playId);
  const existingSet = new Set((existing || []).map(e => e.url));

  const toInsert = imageUrls
    .filter(u => !existingSet.has(u))
    .map((url, idx) => ({
      play_id: playId,
      url,
      thumbnail_url: url,
      caption: `${playTitle} — Stage Production Still`,
      image_type: 'stage_performance',
      sort_order: existingSet.size + idx,
      is_primary: existingSet.size === 0 && idx === 0,
    }));

  if (toInsert.length === 0) return 0;
  const { error } = await supabase.from('play_images').insert(toInsert);
  if (error) {
    console.warn(`  ⚠️ play_images insert error for ${playTitle}:`, error.message);
    return 0;
  }
  return toInsert.length;
}

async function main() {
  await enrichCompany();

  // 1. Load all existing plays for reconciliation
  const { data: allPlays, error: playsErr } = await supabase
    .from('plays')
    .select('*');
  if (playsErr) throw playsErr;
  const existingPlays = allPlays || [];
  const usedSlugs = new Set(existingPlays.map(p => p.slug));

  const findExistingPlay = (title: string, sourceUrl: string) => {
    const byUrl = existingPlays.find(p => p.source_url && p.source_url === sourceUrl);
    if (byUrl) return byUrl;

    const norm = normTitle(title);
    // Exact normalized match
    let match = existingPlays.find(p => normTitle(p.title) === norm);
    if (match) return match;

    // Special known title mappings
    if (/emir sanusi/i.test(title)) {
      match = existingPlays.find(p => /emir sanusi/i.test(p.title));
      if (match) return match;
    }
    if (/dein.*agbor/i.test(title)) {
      match = existingPlays.find(p => /dein.*agbor/i.test(p.title));
      if (match) return match;
    }
    return null;
  };

  // 2. Scrape /productions index for card directors + links
  const prodIndexHtml = await fetchHtml('/productions');
  const cardMatches = [...prodIndexHtml.matchAll(/<a[^>]+href=["'](\/productions\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const prodMap = new Map<string, string | null>();
  for (const m of cardMatches) {
    const path = m[1];
    const txt = decodeHtml(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const dirMatch = txt.match(/Directed by\s+(.+)$/i);
    if (!prodMap.has(path)) {
      prodMap.set(path, dirMatch ? dirMatch[1].trim() : null);
    }
  }

  console.log(`\nFound ${prodMap.size} production pages. Scraping...`);
  let enrichedCount = 0;
  let createdCount = 0;
  let imagesAddedCount = 0;

  for (const [path, cardDirector] of prodMap.entries()) {
    const html = await fetchHtml(path);
    const prod = parseProductionPage(path, html, cardDirector);
    const sourceUrl = `${BASE_URL}${path}`;
    const existing = findExistingPlay(prod.title, sourceUrl);

    if (existing) {
      const updates: Record<string, any> = {
        producer: existing.producer || 'Duke of Shomolu Foundation',
        source_url: existing.source_url || sourceUrl,
        country: existing.country || prod.country,
        city: existing.city || prod.city,
        updated_at: new Date().toISOString(),
      };
      if (!existing.director && prod.director) updates.director = prod.director;
      if ((!existing.synopsis || existing.synopsis.length < 60) && prod.synopsis) updates.synopsis = prod.synopsis;
      if (!existing.poster_url && prod.images[0]) updates.poster_url = prod.images[0];
      if (!existing.banner_url && (prod.images[1] || prod.images[0])) updates.banner_url = prod.images[1] || prod.images[0];
      if (!existing.year && prod.year) updates.year = prod.year;

      const { error } = await supabase.from('plays').update(updates).eq('id', existing.id);
      if (error) {
        console.warn(`  ⚠️ Update failed for ${prod.title}:`, error.message);
      } else {
        enrichedCount++;
        const addedImgs = await syncPlayImages(existing.id, prod.images, existing.title);
        imagesAddedCount += addedImgs;
        console.log(`  🔄 Enriched: ${existing.title} (+${addedImgs} stage images)`);
      }
    } else {
      let slug = toSlug(prod.title);
      if (usedSlugs.has(slug)) slug = `${slug}-dosf`;
      usedSlugs.add(slug);

      const newPlay = {
        title: prod.title,
        slug,
        director: prod.director,
        producer: 'Duke of Shomolu Foundation',
        venue: prod.venue,
        city: prod.city,
        country: prod.country,
        poster_url: prod.images[0] || null,
        banner_url: prod.images[1] || prod.images[0] || null,
        synopsis: prod.synopsis,
        genre: 'Historical Drama',
        year: prod.year,
        status: 'archived',
        source_url: sourceUrl,
      };

      const { data: inserted, error } = await supabase.from('plays').insert(newPlay).select().single();
      if (error) {
        console.warn(`  ⚠️ Insert failed for ${prod.title}:`, error.message);
      } else {
        createdCount++;
        existingPlays.push(inserted);
        const addedImgs = await syncPlayImages(inserted.id, prod.images, inserted.title);
        imagesAddedCount += addedImgs;
        console.log(`  ➕ Created: ${inserted.title} (+${addedImgs} stage images)`);
      }
    }
  }

  // 3. Parse /upcoming-shows for the 4 December 2026 shows
  console.log('\nChecking /upcoming-shows...');
  const upHtml = await fetchHtml('/upcoming-shows');
  const upClean = upHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '');

  // Split by "Tickets on sale" blocks
  const blocks = upClean.split(/Tickets on sale/i).slice(1);
  const upcomingMap = new Map<string, {
    title: string;
    director: string | null;
    venue: string | null;
    dateStr: string | null;
    times: string[];
    images: string[];
    ticketUrl: string | null;
  }>();

  for (const b of blocks) {
    const imgs = [...b.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map(m => absUrl(m[1]));
    const ticketHref = b.match(/href=["'](\/tickets\/[^"']+)["']/i)?.[1] || null;
    const lines = b.replace(/<[^>]+>/g, '\n').split('\n').map(l => decodeHtml(l).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const showIdx = lines.findIndex(l => /^Show\s+\d+$/i.test(l));
    if (showIdx < 0 || !lines[showIdx + 1]) continue;
    const rawTitle = lines[showIdx + 1].replace(/\s+(4PM|6PM)\s+SHOW$/i, '').trim();
    const norm = normTitle(rawTitle);

    const dirLine = lines.find(l => /Directed by\s+/i.test(l));
    const director = dirLine ? dirLine.match(/Directed by\s+([^.]+)/i)?.[1]?.trim() || null : null;
    const venueIdx = lines.findIndex(l => /^Venue$/i.test(l));
    const venue = venueIdx >= 0 ? lines[venueIdx + 1] : null;
    const dateIdx = lines.findIndex(l => /^Date$/i.test(l));
    const dateStr = dateIdx >= 0 ? lines[dateIdx + 1] : null;
    const timeIdx = lines.findIndex(l => /^Time$/i.test(l));
    const timeStr = timeIdx >= 0 ? lines[timeIdx + 1] : null;

    const existingEntry = upcomingMap.get(norm) || {
      title: rawTitle,
      director: null,
      venue: null,
      dateStr: null,
      times: [],
      images: [],
      ticketUrl: null,
    };
    if (director && !existingEntry.director) existingEntry.director = director;
    if (venue && (!existingEntry.venue || venue.length > existingEntry.venue.length)) existingEntry.venue = venue;
    if (dateStr && !existingEntry.dateStr) existingEntry.dateStr = dateStr;
    if (timeStr && !existingEntry.times.includes(timeStr)) existingEntry.times.push(timeStr);
    for (const im of imgs) if (!existingEntry.images.includes(im)) existingEntry.images.push(im);
    if (ticketHref && !existingEntry.ticketUrl) existingEntry.ticketUrl = `${BASE_URL}${ticketHref}`;
    upcomingMap.set(norm, existingEntry);
  }

  for (const [, show] of upcomingMap.entries()) {
    const existing = findExistingPlay(show.title, show.ticketUrl || `${BASE_URL}/upcoming-shows`);
    let isoDate: string | null = null;
    if (show.dateStr) {
      const d = new Date(`${show.dateStr} 12:00:00 UTC`);
      if (!isNaN(d.getTime())) isoDate = d.toISOString().slice(0, 10);
    }

    if (existing) {
      const updates: Record<string, any> = {
        producer: 'Duke of Shomolu Foundation',
        status: 'upcoming',
        city: 'Lagos',
        country: 'Nigeria',
        year: 2026,
        updated_at: new Date().toISOString(),
      };
      if (show.director && !existing.director) updates.director = show.director;
      if (show.venue) updates.venue = show.venue;
      if (isoDate) {
        updates.run_start_date = isoDate;
        updates.run_end_date = isoDate;
      }
      if (show.times.length > 0) updates.performance_time = show.times.join(' & ');
      if (!existing.poster_url && show.images[0]) updates.poster_url = show.images[0];
      if (!existing.banner_url && (show.images[1] || show.images[0])) updates.banner_url = show.images[1] || show.images[0];
      if (!existing.source_url && show.ticketUrl) updates.source_url = show.ticketUrl;

      const { error } = await supabase.from('plays').update(updates).eq('id', existing.id);
      if (error) {
        console.warn(`  ⚠️ Upcoming update failed for ${show.title}:`, error.message);
      } else {
        enrichedCount++;
        const addedImgs = await syncPlayImages(existing.id, show.images, existing.title);
        imagesAddedCount += addedImgs;
        console.log(`  🔄 Enriched Upcoming: ${existing.title} (${isoDate}, ${show.times.join(' & ')}, +${addedImgs} images)`);
      }
    } else {
      console.log(`  ℹ️ Upcoming show not matched in DB:`, show.title);
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`Enriched plays: ${enrichedCount}`);
  console.log(`Created plays: ${createdCount}`);
  console.log(`Stage/poster images added to play_images: ${imagesAddedCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
