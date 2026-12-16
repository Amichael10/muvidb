import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { Resvg } from '@resvg/resvg-js';

const ROOT = path.resolve('apps/wrap-2026-cpp');
const STATS_PATH = path.join(ROOT, 'data/stats_2026.json');
const ASSETS_DIR = path.join(ROOT, 'assets');
const BRAND_ICON_SVG = path.resolve('muvidb-launch-video/public/brand/icon.svg');
const FALLBACK_DIR = path.resolve('muvidb-launch-video/public/assets/wrap-2026');

const FONT_FILES = [
  'C:/Windows/Fonts/impact.ttf',
  'C:/Windows/Fonts/segoeuib.ttf',
  'C:/Windows/Fonts/segoeui.ttf',
  'C:/Windows/Fonts/bahnschrift.ttf',
];

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtCompact(n) {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

async function svgToPng(svg, width) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: 'Segoe UI',
    },
  });
  return resvg.render().asPng();
}

async function writePpmFromBuffer(imgBuf, width, height, outPath) {
  const raw = await sharp(imgBuf)
    .resize(width, height, { fit: 'cover', position: 'attention' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const header = Buffer.from(`P6\n${width} ${height}\n255\n`, 'ascii');
  await fs.writeFile(outPath, Buffer.concat([header, raw]));
}

async function fetchImageWithFallback(url, fallbackPath) {
  if (url) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (res.ok) {
        const ab = await res.arrayBuffer();
        if (ab.byteLength > 1000) return Buffer.from(ab);
      }
    } catch {
      // fall through
    }
  }
  if (fallbackPath) {
    try {
      return await fs.readFile(fallbackPath);
    } catch {
      // fall through
    }
  }
  return null;
}

async function main() {
  await fs.mkdir(ASSETS_DIR, { recursive: true });
  const stats = JSON.parse(await fs.readFile(STATS_PATH, 'utf8'));
  const iconSvgRaw = await fs.readFile(BRAND_ICON_SVG, 'utf8');
  const iconPng = await svgToPng(iconSvgRaw, 180);
  const iconDataUri = `data:image/png;base64,${iconPng.toString('base64')}`;

  // 0: Hero plaque (1024x1024)
  {
    const svg = `
    <svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1A100B"/>
          <stop offset="100%" stop-color="#0E0806"/>
        </linearGradient>
        <linearGradient id="brass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFCF79"/>
          <stop offset="50%" stop-color="#D69845"/>
          <stop offset="100%" stop-color="#8C5824"/>
        </linearGradient>
      </defs>
      <rect width="1024" height="1024" fill="url(#bg)"/>
      <rect x="28" y="28" width="968" height="968" fill="none" stroke="url(#brass)" stroke-width="10"/>
      <rect x="48" y="48" width="928" height="928" fill="none" stroke="#6B4A38" stroke-width="3"/>
      <!-- Art Deco corner chevrons -->
      <path d="M48 128 L128 48 M896 48 L976 128 M48 896 L128 976 M896 976 L976 896" stroke="#FF5C00" stroke-width="8"/>
      <image href="${iconDataUri}" x="437" y="88" width="150" height="150"/>
      <text x="512" y="288" text-anchor="middle" font-family="Bahnschrift" font-weight="700" font-size="30" letter-spacing="8" fill="#FFCF79">AFRICAN CINEMA &amp; NOLLYWOOD</text>
      <text x="512" y="465" text-anchor="middle" font-family="Impact" font-size="168" letter-spacing="6" fill="#FFF1E4">MUVI DB</text>
      <text x="512" y="675" text-anchor="middle" font-family="Impact" font-size="225" letter-spacing="8" fill="#FF5C00">2026</text>
      <text x="512" y="805" text-anchor="middle" font-family="Impact" font-size="112" letter-spacing="12" fill="#FFF1E4">WRAPPED</text>
      <rect x="120" y="845" width="784" height="6" fill="#FF5C00"/>
      <text x="512" y="912" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="34" letter-spacing="3" fill="#D9BFAE">${stats.totalEntriesCount.toLocaleString('en-US')} RELEASES  ·  ${stats.movieCount.toLocaleString('en-US')} FILMS  ·  ${stats.seriesCount} SERIES</text>
    </svg>`;
    await writePpmFromBuffer(await svgToPng(svg, 1024), 1024, 1024, path.join(ASSETS_DIR, 'tex_00_hero.ppm'));
  }

  // 1: Total Views monument (1024x768)
  {
    const viewsStr = fmtCompact(stats.totalViews2026);
    const svg = `
    <svg width="1024" height="768" viewBox="0 0 1024 768" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="768" fill="#140C08"/>
      <rect x="24" y="24" width="976" height="720" fill="none" stroke="#FF5C00" stroke-width="10"/>
      <rect x="42" y="42" width="940" height="684" fill="none" stroke="#D69845" stroke-width="3"/>
      <text x="512" y="132" text-anchor="middle" font-family="Bahnschrift" font-weight="700" font-size="34" letter-spacing="8" fill="#FFCF79">2026 AUDIENCE REACH</text>
      <text x="512" y="388" text-anchor="middle" font-family="Impact" font-size="255" letter-spacing="4" fill="#FF5C00">${esc(viewsStr)}</text>
      <text x="512" y="476" text-anchor="middle" font-family="Impact" font-size="68" letter-spacing="6" fill="#FFF1E4">TRACKED VIEWS IN 2026</text>
      <rect x="110" y="520" width="804" height="5" fill="#6B4A38"/>
      <text x="512" y="596" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="36" fill="#FFF1E4">${stats.youtubeCount.toLocaleString('en-US')} YOUTUBE  ·  ${stats.cinemaCount.toLocaleString('en-US')} CINEMA</text>
      <text x="512" y="658" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="32" fill="#D9BFAE">${stats.nollywoodCount.toLocaleString('en-US')} NOLLYWOOD TITLES CATALOGED</text>
    </svg>`;
    await writePpmFromBuffer(await svgToPng(svg, 1024), 1024, 768, path.join(ASSETS_DIR, 'tex_01_views.ppm'));
  }

  // 2: Credits & Plays plaque (1024x768)
  {
    const svg = `
    <svg width="1024" height="768" viewBox="0 0 1024 768" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="768" fill="#140C08"/>
      <rect x="24" y="24" width="976" height="720" fill="none" stroke="#D69845" stroke-width="10"/>
      <text x="512" y="118" text-anchor="middle" font-family="Bahnschrift" font-weight="700" font-size="32" letter-spacing="8" fill="#FFCF79">CAST, CREW &amp; STAGE</text>
      <text x="512" y="328" text-anchor="middle" font-family="Impact" font-size="210" letter-spacing="4" fill="#FFF1E4">${stats.totalActorCredits.toLocaleString('en-US')}</text>
      <text x="512" y="408" text-anchor="middle" font-family="Impact" font-size="56" letter-spacing="6" fill="#FF5C00">ACTOR CREDITS MAPPED</text>
      <rect x="110" y="452" width="804" height="5" fill="#6B4A38"/>
      <text x="295" y="560" text-anchor="middle" font-family="Impact" font-size="92" fill="#FFCF79">${stats.uniqueActorsCount.toLocaleString('en-US')}</text>
      <text x="295" y="616" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="28" fill="#D9BFAE">UNIQUE ACTORS</text>
      <line x1="512" y1="490" x2="512" y2="650" stroke="#6B4A38" stroke-width="4"/>
      <text x="730" y="560" text-anchor="middle" font-family="Impact" font-size="92" fill="#FF5C00">${stats.playsCount.toLocaleString('en-US')}</text>
      <text x="730" y="616" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="28" fill="#D9BFAE">STAGE PLAYS</text>
    </svg>`;
    await writePpmFromBuffer(await svgToPng(svg, 1024), 1024, 768, path.join(ASSETS_DIR, 'tex_02_credits.ppm'));
  }

  // 3..10: Top 8 Film Posters with crisp caption bar (512x768)
  const topFilms = stats.topFilmsByViews.slice(0, 8);
  for (let i = 0; i < topFilms.length; i++) {
    const film = topFilms[i];
    const fallback = path.join(FALLBACK_DIR, `posters/poster_${String(i + 1).padStart(2, '0')}.jpg`);
    const rawBuf = await fetchImageWithFallback(film.poster_url, fallback);
    const posterPng = rawBuf
      ? await sharp(rawBuf).resize(512, 624, { fit: 'cover', position: 'attention' }).png().toBuffer()
      : await svgToPng(
          `<svg width="512" height="624" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="624" fill="#2A0F05"/><text x="256" y="320" text-anchor="middle" font-family="Impact" font-size="44" fill="#FFF1E4">${esc(film.title)}</text></svg>`,
          512
        );
    const posterUri = `data:image/png;base64,${posterPng.toString('base64')}`;
    const titleShort = film.title.length > 22 ? film.title.slice(0, 20) + '…' : film.title;
    const viewsTxt = fmtCompact(film.view_count);
    const svg = `
    <svg width="512" height="768" viewBox="0 0 512 768" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="768" fill="#120B07"/>
      <image href="${posterUri}" x="0" y="0" width="512" height="624"/>
      <rect x="0" y="624" width="512" height="144" fill="#160D09"/>
      <rect x="0" y="624" width="512" height="6" fill="#FF5C00"/>
      <text x="24" y="684" font-family="Segoe UI" font-weight="700" font-size="30" fill="#FFF1E4">${esc(titleShort)}</text>
      <text x="24" y="732" font-family="Impact" font-size="36" letter-spacing="2" fill="#FFCF79">#${i + 1}  ·  ${esc(viewsTxt)} VIEWS</text>
    </svg>`;
    await writePpmFromBuffer(
      await svgToPng(svg, 512),
      512,
      768,
      path.join(ASSETS_DIR, `tex_poster_${i}.ppm`)
    );
  }

  // 11..16: Top 6 Genres plaques (512x640)
  const topGenres = stats.topGenres.slice(0, 6);
  for (let i = 0; i < topGenres.length; i++) {
    const g = topGenres[i];
    const accent = i === 0 ? '#FF5C00' : '#FFCF79';
    const svg = `
    <svg width="512" height="640" viewBox="0 0 512 640" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="640" fill="#140C08"/>
      <rect x="18" y="18" width="476" height="604" fill="none" stroke="${accent}" stroke-width="8"/>
      <text x="256" y="115" text-anchor="middle" font-family="Bahnschrift" font-weight="700" font-size="34" letter-spacing="6" fill="#D9BFAE">GENRE #${i + 1}</text>
      <text x="256" y="330" text-anchor="middle" font-family="Impact" font-size="136" fill="${accent}">${g.count.toLocaleString('en-US')}</text>
      <rect x="64" y="378" width="384" height="5" fill="#6B4A38"/>
      <text x="256" y="485" text-anchor="middle" font-family="Impact" font-size="76" letter-spacing="3" fill="#FFF1E4">${esc(g.name.toUpperCase())}</text>
      <text x="256" y="558" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="28" fill="#D9BFAE">2026 RELEASES</text>
    </svg>`;
    await writePpmFromBuffer(
      await svgToPng(svg, 512),
      512,
      640,
      path.join(ASSETS_DIR, `tex_genre_${i}.ppm`)
    );
  }

  // 17..21: Top 5 Actors portrait cards (512x700)
  const topActors = stats.topActors.slice(0, 5);
  for (let i = 0; i < topActors.length; i++) {
    const actor = topActors[i];
    const fallback = path.join(FALLBACK_DIR, `actors/${actor.slug}.jpg`);
    const rawBuf = await fetchImageWithFallback(actor.photo_url, fallback);
    const photoPng = rawBuf
      ? await sharp(rawBuf).resize(512, 500, { fit: 'cover', position: 'top' }).png().toBuffer()
      : await svgToPng(
          `<svg width="512" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="500" fill="#2A0F05"/><text x="256" y="260" text-anchor="middle" font-family="Impact" font-size="48" fill="#FFF1E4">${esc(actor.name)}</text></svg>`,
          512
        );
    const photoUri = `data:image/png;base64,${photoPng.toString('base64')}`;
    const borderCol = i === 0 ? '#FF5C00' : '#D69845';
    const svg = `
    <svg width="512" height="700" viewBox="0 0 512 700" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="700" fill="#120B07"/>
      <image href="${photoUri}" x="0" y="0" width="512" height="500"/>
      <rect x="0" y="500" width="512" height="200" fill="#180F0A"/>
      <rect x="0" y="500" width="512" height="8" fill="${borderCol}"/>
      <rect x="20" y="20" width="96" height="54" rx="10" fill="${borderCol}"/>
      <text x="68" y="60" text-anchor="middle" font-family="Impact" font-size="38" fill="#120B07">#${i + 1}</text>
      <text x="256" y="576" text-anchor="middle" font-family="Impact" font-size="48" letter-spacing="1" fill="#FFF1E4">${esc(actor.name.toUpperCase())}</text>
      <text x="256" y="646" text-anchor="middle" font-family="Impact" font-size="56" letter-spacing="2" fill="${i === 0 ? '#FF5C00' : '#FFCF79'}">${actor.count} FILMS</text>
    </svg>`;
    await writePpmFromBuffer(
      await svgToPng(svg, 512),
      512,
      700,
      path.join(ASSETS_DIR, `tex_actor_${i}.ppm`)
    );
  }

  // 22: Closing plaque (1024x1024)
  {
    const svg = `
    <svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="1024" fill="#120B07"/>
      <rect x="28" y="28" width="968" height="968" fill="none" stroke="#FF5C00" stroke-width="12"/>
      <rect x="52" y="52" width="920" height="920" fill="none" stroke="#D69845" stroke-width="4"/>
      <image href="${iconDataUri}" x="412" y="120" width="200" height="200"/>
      <text x="512" y="455" text-anchor="middle" font-family="Impact" font-size="150" letter-spacing="6" fill="#FFF1E4">MUVIDB.COM</text>
      <text x="512" y="555" text-anchor="middle" font-family="Bahnschrift" font-weight="700" font-size="42" letter-spacing="8" fill="#FFCF79">EVERY FILM. EVERY CREDIT.</text>
      <rect x="140" y="615" width="744" height="6" fill="#FF5C00"/>
      <text x="512" y="725" text-anchor="middle" font-family="Impact" font-size="88" fill="#FF5C00">${stats.rewindEligibleCount} ACTOR REWINDS</text>
      <text x="512" y="805" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="38" fill="#D9BFAE">CLAIM YOUR 2026 REWIND AT</text>
      <text x="512" y="875" text-anchor="middle" font-family="Impact" font-size="56" letter-spacing="4" fill="#FFF1E4">MUVIDB.COM/REWIND</text>
    </svg>`;
    await writePpmFromBuffer(await svgToPng(svg, 1024), 1024, 1024, path.join(ASSETS_DIR, 'tex_22_closing.ppm'));
  }

  const files = await fs.readdir(ASSETS_DIR);
  console.log(`Generated ${files.length} PPM textures in ${ASSETS_DIR}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
