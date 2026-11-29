import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import * as cheerio from 'cheerio';
import {
  extractCastAndCrewFromPoster,
  reconcilePersonCredit,
  scrapeUseSwitchTheatre,
} from '../api/_lib/theatre_hubs_scraper.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const sb = createClient(
  (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim(),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  { auth: { persistSession: false } }
);

const BASE = 'https://nevanaproductions.com';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36' };

function slugify(t: string) {
  return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
}

async function uploadImg(url: string, storagePath: string): Promise<string | null> {
  try {
    const abs = url.startsWith('http') ? url : `${BASE}${url.startsWith('/') ? '' : '/'}${url}`;
    const r = await fetch(abs, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const ct = (r.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!ct.startsWith('image/')) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.byteLength < 800) return null;
    const { error } = await sb.storage.from('film-images').upload(storagePath, buf, { contentType: ct, upsert: true });
    if (error) return null;
    return sb.storage.from('film-images').getPublicUrl(storagePath).data.publicUrl;
  } catch {
    return null;
  }
}

const NEVANA_PLAYS: { title: string; posterPath: string; year?: number; venue?: string; ticketUrl?: string }[] = [
  { title: 'The Bride', posterPath: '/__l5e/assets-v1/7f5ec38b-0c8a-405c-a39b-4f191ec426a2/the-bride-poster-2026.jpg', year: 2026, venue: 'Shell Hall, MUSON Centre, Lagos', ticketUrl: 'https://paystack.shop/the-bride-the-musical-2' },
  { title: 'National Cake', posterPath: '/__l5e/assets-v1/4eed2aa9-0bc6-465d-922b-baea13c177ee/national-cake-flier.jpg' },
  { title: 'The Other Side', posterPath: '/__l5e/assets-v1/b1ac61e7-ce9c-4744-a352-04399b8b0606/the-other-side-poster.jpg' },
  { title: 'Sometime in May', posterPath: '/__l5e/assets-v1/781154e4-1b0f-4077-b00a-1733948981c8/sometime-in-may-poster.jpg' },
  { title: 'Baby Shower', posterPath: '/__l5e/assets-v1/b4cc6d89-fda5-4768-8da2-2e3cbf51436f/baby-shower-poster.jpg' },
  { title: 'Throne Room', posterPath: '/__l5e/assets-v1/c6d249ac-311a-4f40-a092-25abb40f05ed/throne-room-poster.jpg' },
  { title: 'The Inheritors', posterPath: '/__l5e/assets-v1/80addf2a-dd7c-4d66-90a5-13ef59649b1c/the-inheritors-poster.jpg' },
  { title: 'Prison Chronicles', posterPath: '/__l5e/assets-v1/4a4136dc-e768-4746-a137-1951fe96077d/prison-chronicles-poster.jpg' },
  { title: 'Peppersoup', posterPath: '/__l5e/assets-v1/9a320f7b-37cd-4231-bfa2-4d63df5965cb/peppersoup-poster.jpg' },
  { title: 'Anatomy of a Woman', posterPath: '/__l5e/assets-v1/3705d7c6-eb87-4744-bf5b-7cb60d35126b/anatomy-of-a-woman-poster.jpg' },
  { title: 'The Odds', posterPath: '/__l5e/assets-v1/c53f470c-0019-440f-9361-144d1c834616/the-odds-poster.jpg' },
  { title: 'Yoruba Romance', posterPath: '/__l5e/assets-v1/103aabf9-7a0c-4628-9e76-54989dc6a740/yoruba-romance-poster.jpg' },
  { title: 'Man Talk, Woman Talk', posterPath: '/__l5e/assets-v1/7603341b-9f11-4b7a-bd2b-79e157b1f94e/man-talk-woman-talk-poster.jpg' },
  { title: 'Jungle Justice', posterPath: '/__l5e/assets-v1/30bbf500-ce61-4aba-a3ac-e2718809ee6b/jungle-justice-poster.jpg' },
];

async function ensureNevanaCompany() {
  const logoUrl = await uploadImg('/__l5e/assets-v1/f3af33a9-8b94-4cfc-98c3-5098c5afc81f/nevana-logo.jpg', 'companies/nevana-productions-logo.jpg');
  const bannerUrl = await uploadImg('/assets/hero-LoiTKlNv.jpg', 'companies/nevana-productions-banner.jpg');

  const { data: existing } = await sb.from('companies').select('id').eq('slug', 'nevana-productions').maybeSingle();
  const payload = {
    name: 'Nevana Productions',
    slug: 'nevana-productions',
    company_type: 'production',
    headquarters: 'Lagos, Nigeria',
    website: 'https://nevanaproductions.com',
    contact_email: 'nevanang@gmail.com',
    contact_phone: '+234(0)7082970777',
    instagram_url: 'https://instagram.com/nevana_productions',
    youtube_url: 'https://youtube.com/@nevanaproductions',
    booking_url: 'https://paystack.shop/the-bride-the-musical-2',
    description: 'Nevana Productions is a Lagos-based theatre and film production house creating African stage musicals, plays, and live performances.',
    ...(logoUrl ? { logo_url: logoUrl } : {}),
    ...(bannerUrl ? { banner_url: bannerUrl } : {}),
  };

  if (existing?.id) {
    await sb.from('companies').update(payload).eq('id', existing.id);
    console.log('✓ Updated Nevana Productions company:', existing.id);
    return existing.id;
  }
  const { data: created } = await sb.from('companies').insert(payload).select('id').single();
  console.log('✓ Created Nevana Productions company:', created?.id);
  return created?.id || null;
}

async function main() {
  await ensureNevanaCompany();

  // Fetch exact UseSwitch ticket sales (no estimation)
  const switchPlays = await scrapeUseSwitchTheatre();
  const brideSwitch = switchPlays.find((p) => p.title.toLowerCase().includes('bride'));
  if (brideSwitch) {
    console.log(`UseSwitch exact sales for "${brideSwitch.title}": sold=${brideSwitch.tickets_sold}, gross=₦${brideSwitch.gross_revenue}`);
  }

  // Fetch Nevana HTML + #gallery images
  const htmlRes = await fetch(BASE, { headers: HEADERS });
  const html = await htmlRes.text();
  const $ = cheerio.load(html);
  const galleryImgs = $('#gallery img')
    .map((_, el) => ({
      src: $(el).attr('src') || '',
      alt: ($(el).attr('alt') || '').trim(),
      ctx: $(el).closest('div').parent().text().replace(/\s+/g, ' ').trim(),
    }))
    .get()
    .filter((g) => g.src);
  console.log(`Found ${galleryImgs.length} images in Nevana #gallery.`);

  for (const item of NEVANA_PLAYS) {
    const slug = slugify(item.title);
    const posterUrl = await uploadImg(item.posterPath, `posters/nevana-${slug}.jpg`) || `${BASE}${item.posterPath}`;

    // Run OCR on poster
    console.log(`\n→ Processing "${item.title}" (OCR on poster)...`);
    const ocr = await extractCastAndCrewFromPoster(posterUrl).catch(() => null);

    const { data: existing } = await sb
      .from('plays')
      .select('id, box_office_metrics')
      .or(`slug.eq.${slug},title.ilike.${item.title}`)
      .maybeSingle();

    const isBride = item.title.toLowerCase() === 'the bride';
    const patch: Record<string, any> = {
      title: item.title,
      slug,
      producer: ocr?.producer || 'Nevana Productions',
      director: ocr?.director || null,
      playwright: ocr?.playwright || null,
      venue: ocr?.venue || item.venue || 'Lagos, Nigeria',
      city: 'Lagos',
      country: 'Nigeria',
      poster_url: posterUrl,
      year: item.year || null,
      run_start_date: ocr?.run_start_date || null,
      run_end_date: ocr?.run_end_date || null,
      performance_time: ocr?.performance_time || null,
      synopsis: ocr?.synopsis || null,
      source_url: item.ticketUrl || 'https://nevanaproductions.com/#productions',
      status: isBride ? 'upcoming' : 'archived',
    };

    if (isBride && brideSwitch) {
      patch.box_office_tickets_sold = brideSwitch.tickets_sold;
      patch.box_office_domestic = brideSwitch.gross_revenue;
      patch.box_office_currency = 'NGN';
      patch.box_office_source = 'UseSwitch';
      patch.box_office_updated_at = new Date().toISOString();
      patch.box_office_metrics = {
        ...(existing?.box_office_metrics || {}),
        useswitch_url: brideSwitch.ticket_url,
        paystack_url: item.ticketUrl,
        ticket_tiers: brideSwitch.ticket_tiers,
      };
    } else if (ocr?.ticket_tiers) {
      patch.box_office_metrics = { ...(existing?.box_office_metrics || {}), ticket_tiers: ocr.ticket_tiers };
    }

    let playId = existing?.id || null;
    if (playId) {
      await sb.from('plays').update(patch).eq('id', playId);
    } else {
      const { data: ins, error } = await sb.from('plays').insert(patch).select('id').single();
      if (error) {
        console.warn(`  ✗ Failed inserting play "${item.title}": ${error.message}`);
        continue;
      }
      playId = ins.id;
    }

    // Link OCR cast & crew
    if (playId && ocr) {
      for (const actor of ocr.cast || []) {
        await reconcilePersonCredit(playId, actor.name, 'actor', actor.character || null);
      }
      if (ocr.director) await reconcilePersonCredit(playId, ocr.director, 'director');
      if (ocr.playwright) await reconcilePersonCredit(playId, ocr.playwright, 'playwright');
    }

    // Associate matching #gallery folder images into play_images
    if (playId) {
      const matchedGallery = galleryImgs.filter((g) =>
        `${g.alt} ${g.ctx} ${g.src}`.toLowerCase().includes(item.title.toLowerCase())
      );
      for (let idx = 0; idx < matchedGallery.length; idx++) {
        const gUrl = await uploadImg(matchedGallery[idx].src, `plays/nevana-${slug}-gal-${idx + 1}.jpg`);
        if (!gUrl) continue;
        const { data: exImg } = await sb.from('play_images').select('id').eq('play_id', playId).eq('image_url', gUrl).maybeSingle();
        if (!exImg) {
          await sb.from('play_images').insert({
            play_id: playId,
            image_url: gUrl,
            caption: `${item.title} — Production Gallery`,
            image_type: 'gallery',
            display_order: idx + 2,
          });
        }
      }
      console.log(`  ✓ Saved "${item.title}" | OCR cast:${ocr?.cast?.length || 0} | gallery:${matchedGallery.length}`);
    }
  }

  console.log('\n🎉 Nevana Productions & Stage Plays sync complete!');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
