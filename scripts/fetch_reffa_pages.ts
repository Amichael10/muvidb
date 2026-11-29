import * as cheerio from 'cheerio';

async function main() {
  for (const u of ['https://reffaawards.com/2026-nominees/', 'https://reffaawards.com/2025-winners/']) {
    const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const $ = cheerio.load(await r.text());
    const imgs = $('img[src]')
      .map((_, el) => $(el).attr('src') || '')
      .get()
      .filter((s) => s.includes('/wp-content/uploads/202'));
    console.log('\n' + u, '->', imgs.length, 'images');
    console.log(imgs.join('\n'));
  }
}

main().catch(console.error);
