import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenerativeAI } from '@google/generative-ai';

const DIR = 'C:\\Users\\User\\Downloads\\AIFF';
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
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const key of GEMINI_KEYS) {
      try {
        const genAI = new GoogleGenerativeAI(key);
        const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
        const res = await model.generateContent(parts);
        return res.response.text();
      } catch (e: any) {
        lastErr = e;
        const code = e.status || '';
        if (code === 402 || code === 403 || code === 404) continue;
        console.warn(`Key transient error (${code}), waiting 2s...`);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }
  throw lastErr || new Error('No working Gemini API keys');
}

async function main() {
  const files = fs.readdirSync(DIR).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  console.log(`Found ${files.length} images in ${DIR}`);
  const results: any[] = [];

  for (const file of files) {
    const fullPath = path.join(DIR, file);
    const buf = fs.readFileSync(fullPath);
    console.log(`\nOCR: ${file}`);
    const raw = await generateWithFallback([
      {
        text: `Extract ALL readable text and structured award/nomination info from this AAIFF (All Africans Indie Film Festival) 2026 image.
Return ONLY valid JSON:
{
  "type": "nomination" | "winner" | "official_selection" | "event_info" | "other",
  "category": string | null,
  "entries": [
    {
      "film_title": string | null,
      "person_name": string | null,
      "role": string | null,
      "country": string | null,
      "won": boolean
    }
  ],
  "summary": string
}
Verify every film title and person name carefully from the image.`,
      },
      { inlineData: { data: buf.toString('base64'), mimeType: 'image/jpeg' } },
    ]);
    const cleaned = raw.replace(/```json|```/g, '').trim();
    console.log(cleaned);
    try {
      results.push({ file, ...JSON.parse(cleaned) });
    } catch {
      results.push({ file, parseError: true, raw: cleaned });
    }
  }

  fs.writeFileSync(path.join('scripts', 'aaif_ocr_results.json'), JSON.stringify(results, null, 2));
  console.log('\nSaved scripts/aaif_ocr_results.json');
}

main().catch(console.error);
