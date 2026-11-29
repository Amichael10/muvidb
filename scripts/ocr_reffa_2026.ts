import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';

async function main() {
  const dir = path.join('scripts', 'reffa_2026_imgs');
  fs.mkdirSync(dir, { recursive: true });
  const r = await fetch('https://reffaawards.com/2026-nominees/', { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const $ = cheerio.load(await r.text());
  const urls = [...new Set(
    $('img[src]')
      .map((_, el) => $(el).attr('src') || '')
      .get()
      .filter((s) => s.includes('/wp-content/uploads/2026/'))
  )];
  console.log('Downloading', urls.length, 'images...');
  await Promise.all(
    urls.map(async (u) => {
      const b = Buffer.from(await (await fetch(u)).arrayBuffer());
      const out = path.join(dir, path.basename(u));
      fs.writeFileSync(out, b);
    })
  );
  console.log('Downloaded:', fs.readdirSync(dir).length, 'files');
}

main().catch(console.error);
