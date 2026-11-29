import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createClient } from '@supabase/supabase-js';
import { reconcilePersonCredit } from '../api/_lib/theatre_hubs_scraper.js';

const sb = createClient(
  (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim(),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
);

const GEMINI_KEYS = [
  process.env.GEMINI_API_KEY_2,
  process.env.GEMINI_API_KEY_3,
  process.env.GEMINI_API_KEY_4,
  process.env.GEMINI_API_KEY_5,
  process.env.GEMINI_API_KEY_6,
  process.env.GEMINI_API_KEY_7,
  process.env.GEMINI_API_KEY,
].map((k) => (k || '').trim()).filter(Boolean);

async function generateWithFallback(parts: any[]): Promise<string> {
  let lastErr: any;
  for (const key of GEMINI_KEYS) {
    try {
      const genAI = new GoogleGenerativeAI(key);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
      const res = await model.generateContent(parts);
      return res.response.text();
    } catch (e: any) {
      lastErr = e;
      console.warn(`Key failed (${e.status || e.message?.slice(0, 80)}), trying next...`);
    }
  }
  throw lastErr || new Error('No working Gemini API keys found');
}

async function main() {
  for (const slug of ['the-other-side', 'baby-shower', 'jungle-justice']) {
    const { data: play } = await sb.from('plays').select('id,title,poster_url').eq('slug', slug).maybeSingle();
    if (!play?.poster_url) continue;
    console.log('Extracting:', play.title);
    const imgRes = await fetch(play.poster_url);
    const buf = Buffer.from(await imgRes.arrayBuffer());
    const ct = imgRes.headers.get('content-type') || 'image/jpeg';
    const rawText = await generateWithFallback([
      {
        text: 'Extract ONLY clearly readable JSON from this stage play poster: { "director": string|null, "playwright": string|null, "venue": string|null, "cast": [{ "name": string, "character": string|null }] }. Verify every person name is a real human name, not garbage OCR text.',
      },
      { inlineData: { data: buf.toString('base64'), mimeType: ct } },
    ]);
    const txt = rawText.replace(/```json|```/g, '').trim();
    console.log(' ->', txt);
    try {
      const parsed = JSON.parse(txt);
      await sb.from('plays').update({
        director: parsed.director || null,
        playwright: parsed.playwright || null,
        venue: parsed.venue || 'Lagos, Nigeria',
      }).eq('id', play.id);
      for (const a of parsed.cast || []) {
        if (a?.name) await reconcilePersonCredit(play.id, a.name, 'actor', a.character || null);
      }
      if (parsed.director) await reconcilePersonCredit(play.id, parsed.director, 'director');
      if (parsed.playwright) await reconcilePersonCredit(play.id, parsed.playwright, 'playwright');
    } catch (e: any) {
      console.warn(' Parse error:', e.message);
    }
  }
}

main().catch(console.error);
