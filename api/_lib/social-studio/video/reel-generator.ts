import { chromium } from 'playwright';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { supabase } from '../../supabase.js';
import { uploadToR2 } from '../../r2.js';
import type { UpcomingMovieSnapshot } from '../content/snapshots.js';
import { validatePosterUrlIsHighResPortrait } from '../content/poster-media.js';
import { recommendInstagramAudioForContent, type InstagramAudioTrack } from '../platforms/instagram-audio.js';
import { CURATED_AUDIO_CATALOG } from '../platforms/audio-catalog.js';

const execFileAsync = promisify(execFile);

let serverlessExecutablePathPromise: Promise<string> | null = null;

async function getServerlessChromium() {
  const { default: serverlessChromium } = await import('@sparticuz/chromium');
  if (!serverlessExecutablePathPromise) {
    serverlessExecutablePathPromise = serverlessChromium.executablePath().catch(error => {
      serverlessExecutablePathPromise = null;
      throw error;
    });
  }
  return {
    args: serverlessChromium.args,
    executablePath: await serverlessExecutablePathPromise,
  };
}

async function launchChromiumBrowser() {
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_EXECUTION_ENV);
  if (isServerless) {
    const serverlessChromium = await getServerlessChromium();
    return chromium.launch({
      args: [
        ...serverlessChromium.args,
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
      executablePath: serverlessChromium.executablePath,
      headless: true,
    });
  }
  return chromium.launch({ headless: true });
}

const WIN_FFMPEG_CANDIDATES = [
  process.env.FFMPEG_PATH || '',
  'C:\\Users\\User\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1.1-full_build\\bin\\ffmpeg.exe',
  'ffmpeg',
].filter(Boolean);

async function resolveFfmpegBinary(): Promise<string | null> {
  // 1. Check ffmpeg-static bundle
  try {
    const ffmpegModule = await import('ffmpeg-static');
    const staticBin = (ffmpegModule as any).default || ffmpegModule;
    if (typeof staticBin === 'string' && existsSync(staticBin)) {
      return staticBin;
    }
  } catch (err: any) {
    console.warn('[reel-generator] ffmpeg-static import skipped:', err?.message);
  }

  // 2. Check explicit FFMPEG_PATH environment variable
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  // 3. Check Windows candidate paths
  for (const candidate of WIN_FFMPEG_CANDIDATES) {
    if (candidate !== 'ffmpeg' && existsSync(candidate)) {
      return candidate;
    }
  }
  // 4. Check system ffmpeg in PATH
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return 'ffmpeg';
  } catch {
    return null;
  }
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type ReelRenderOptions = {
  contentItemId: string;
  snapshot: UpcomingMovieSnapshot;
  seriesLabel: 'Now Streaming' | 'New & Upcoming';
  audioStreamUrl?: string | null;
  durationSec?: number;
  fps?: number;
};

export type RenderedReelResult = {
  assetId: string;
  publicUrl: string;
  coverImageUrl: string | null;
  width: number;
  height: number;
  durationSec: number;
  fileSizeBytes: number;
  audioTrack?: InstagramAudioTrack | null;
};

function buildReelHtml(params: {
  posterDataUri: string;
  logoDataUri: string;
  seriesTitle: string;
  seriesBadge: string;
  filmTitle: string;
  ctaText: string;
  synopsisText: string;
  castLine: string;
  durationSec: number;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    background: #000000;
    color: #ffffff;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .reel {
    position: relative;
    width: 1080px;
    height: 1920px;
    background: #000000;
    display: flex;
    flex-direction: column;
  }
  .top-rail {
    position: relative;
    z-index: 10;
    height: 246px;
    width: 100%;
    background: #000000;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 40px 64px 20px 64px;
  }
  .logo-img {
    height: 82px;
    width: auto;
    object-fit: contain;
    transform-origin: left center;
  }
  .series-block {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
  .series-title {
    font-size: 40px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #ffffff;
    line-height: 1.1;
  }
  .series-badge {
    margin-top: 10px;
    background: #ff5514;
    color: #ffffff;
    font-size: 36px;
    font-weight: 700;
    padding: 6px 18px 8px 18px;
    line-height: 1;
    letter-spacing: -0.01em;
  }
  .poster-stage {
    position: relative;
    width: 1080px;
    height: 1210px;
    overflow: hidden;
    background: #08090c;
  }
  .poster-backdrop {
    position: absolute;
    inset: -40px;
    width: calc(100% + 80px);
    height: calc(100% + 80px);
    object-fit: cover;
    filter: blur(28px) brightness(0.45);
    transform: scale(1.08);
  }
  .poster-main {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
    transform-origin: center 35%;
    will-change: transform, filter;
  }
  .poster-vignette {
    position: absolute;
    inset: 0;
    z-index: 3;
    background: linear-gradient(
      to bottom,
      rgba(0,0,0,0.18) 0%,
      rgba(0,0,0,0) 14%,
      rgba(0,0,0,0) 72%,
      rgba(0,0,0,0.72) 91%,
      #000000 100%
    );
    pointer-events: none;
  }
  .poster-sheen {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 420px;
    z-index: 4;
    background: linear-gradient(
      105deg,
      rgba(255,255,255,0) 0%,
      rgba(255,255,255,0.06) 45%,
      rgba(255,255,255,0.12) 50%,
      rgba(255,255,255,0.06) 55%,
      rgba(255,255,255,0) 100%
    );
    transform: translateX(-600px);
    pointer-events: none;
  }
  .audio-pill {
    position: absolute;
    right: 34px;
    bottom: 28px;
    z-index: 5;
    width: 60px;
    height: 60px;
    border-radius: 50%;
    background: rgba(18, 18, 22, 0.78);
    backdrop-filter: blur(8px);
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid rgba(255,255,255,0.14);
  }
  .audio-bars {
    display: flex;
    align-items: flex-end;
    gap: 4px;
    height: 22px;
  }
  .bar {
    width: 4px;
    background: #ff5514;
    border-radius: 2px;
  }
  .bottom-deck {
    position: relative;
    z-index: 10;
    flex: 1;
    background: #000000;
    padding: 34px 72px 54px 72px;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
  }
  .film-title {
    font-size: 62px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.04;
    color: #ffffff;
    margin-bottom: 24px;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .cta-pill {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    background: #ff5514;
    color: #ffffff;
    font-size: 26px;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    padding: 16px 34px;
    border-radius: 999px;
    margin-bottom: 26px;
    box-shadow: 0 10px 30px rgba(255, 85, 20, 0.28);
  }
  .synopsis {
    font-size: 30px;
    font-weight: 500;
    line-height: 1.35;
    color: rgba(255, 255, 255, 0.92);
    max-width: 936px;
    letter-spacing: -0.01em;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .meta-row {
    margin-top: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 14px;
    border-top: 1px solid rgba(255,255,255,0.1);
    font-size: 20px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: rgba(255,255,255,0.5);
  }
  .meta-accent {
    color: #ff5514;
    font-weight: 700;
  }
</style>
</head>
<body>
  <div class="reel">
    <header class="top-rail" id="topRail">
      <img class="logo-img" id="logoImg" src="${params.logoDataUri}" alt="MuviDB">
      <div class="series-block" id="seriesBlock">
        <div class="series-title">${escapeHtml(params.seriesTitle)}</div>
        <div class="series-badge">${escapeHtml(params.seriesBadge)}</div>
      </div>
    </header>

    <div class="poster-stage">
      <img class="poster-backdrop" src="${params.posterDataUri}" alt="">
      <img class="poster-main" id="posterMain" src="${params.posterDataUri}" alt="${escapeHtml(params.filmTitle)}">
      <div class="poster-sheen" id="posterSheen"></div>
      <div class="poster-vignette"></div>
      <div class="audio-pill" id="audioPill">
        <div class="audio-bars">
          <div class="bar" id="bar1" style="height: 10px"></div>
          <div class="bar" id="bar2" style="height: 18px"></div>
          <div class="bar" id="bar3" style="height: 14px"></div>
          <div class="bar" id="bar4" style="height: 20px"></div>
        </div>
      </div>
    </div>

    <section class="bottom-deck">
      <h1 class="film-title" id="filmTitle">${escapeHtml(params.filmTitle)}</h1>
      <div class="cta-pill" id="ctaPill">${escapeHtml(params.ctaText)}</div>
      <p class="synopsis" id="synopsis">${escapeHtml(params.synopsisText)}</p>
      <div class="meta-row" id="metaRow">
        <span>${escapeHtml(params.castLine)}</span>
        <span class="meta-accent">MUVIDB.COM</span>
      </div>
    </section>
  </div>

  <script>
    function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
    function easeInOutSine(x) { return -(Math.cos(Math.PI * x) - 1) / 2; }
    function clamp01(v) { return Math.max(0, Math.min(1, v)); }

    window.setFrameTime = function(t) {
      const dur = ${params.durationSec};
      const progress = clamp01(t / dur);

      const railP = easeOutCubic(clamp01(t / 0.55));
      const topRail = document.getElementById('topRail');
      topRail.style.opacity = String(railP);
      topRail.style.transform = \`translateY(\${(1 - railP) * -18}px)\`;

      const posterMain = document.getElementById('posterMain');
      const scale = 1.015 + 0.06 * easeInOutSine(progress);
      const driftY = -12 * easeInOutSine(progress);
      const introFade = easeOutCubic(clamp01(t / 0.45));
      posterMain.style.opacity = String(introFade);
      posterMain.style.transform = \`scale(\${scale.toFixed(4)}) translateY(\${driftY.toFixed(2)}px)\`;

      const sheenP = clamp01((t - 1.2) / 2.4);
      const posterSheen = document.getElementById('posterSheen');
      posterSheen.style.transform = \`translateX(\${-500 + sheenP * 1700}px)\`;

      const titleP = easeOutCubic(clamp01((t - 0.18) / 0.55));
      const filmTitle = document.getElementById('filmTitle');
      filmTitle.style.opacity = String(titleP);
      filmTitle.style.transform = \`translateY(\${(1 - titleP) * 22}px)\`;

      const ctaP = easeOutCubic(clamp01((t - 0.34) / 0.55));
      const ctaPill = document.getElementById('ctaPill');
      const pulse = t > 1.0 ? 1 + 0.015 * Math.sin((t - 1.0) * 3.2) : 1;
      ctaPill.style.opacity = String(ctaP);
      ctaPill.style.transform = \`translateY(\${(1 - ctaP) * 20}px) scale(\${pulse.toFixed(4)})\`;

      const synP = easeOutCubic(clamp01((t - 0.50) / 0.65));
      const synopsis = document.getElementById('synopsis');
      synopsis.style.opacity = String(synP);
      synopsis.style.transform = \`translateY(\${(1 - synP) * 18}px)\`;

      const metaP = easeOutCubic(clamp01((t - 0.68) / 0.6));
      const metaRow = document.getElementById('metaRow');
      metaRow.style.opacity = String(metaP);

      const b1 = 8 + Math.round(12 * Math.abs(Math.sin(t * 6.5)));
      const b2 = 8 + Math.round(14 * Math.abs(Math.sin(t * 5.2 + 1.1)));
      const b3 = 8 + Math.round(11 * Math.abs(Math.sin(t * 7.8 + 2.3)));
      const b4 = 8 + Math.round(13 * Math.abs(Math.sin(t * 4.7 + 0.5)));
      document.getElementById('bar1').style.height = b1 + 'px';
      document.getElementById('bar2').style.height = b2 + 'px';
      document.getElementById('bar3').style.height = b3 + 'px';
      document.getElementById('bar4').style.height = b4 + 'px';
    };
  </script>
</body>
</html>`;
}

export async function renderAndStoreReelAsset(options: ReelRenderOptions): Promise<RenderedReelResult> {
  const durationSec = options.durationSec || 15;
  const fps = options.fps || 24;
  const totalFrames = durationSec * fps;
  const snap = options.snapshot;

  let audioStreamUrl = options.audioStreamUrl;
  let recommendedAudio: InstagramAudioTrack | null = null;
  let candidateAudioTracks: InstagramAudioTrack[] = [];
  if (!audioStreamUrl) {
    try {
      const rec = await recommendInstagramAudioForContent({
        title: snap.title,
        genres: snap.genres,
        synopsis: snap.synopsis || (snap as any).overview,
        contentType: options.seriesLabel === 'Now Streaming' ? 'where_to_watch' : 'upcoming_movie',
        requirePlayableStream: true,
      });
      if (rec.recommended?.previewUrl) {
        audioStreamUrl = rec.recommended.previewUrl;
        recommendedAudio = rec.recommended;
        console.log(`[reel-generator] Selected trending audio for "${snap.title}": "${rec.recommended.title}" by ${rec.recommended.artist}`);
      }
      if (rec.alternatives?.length) {
        candidateAudioTracks = rec.alternatives.filter(a => Boolean(a.previewUrl && !a.previewUrl.includes('instagram.com/reels/audio')));
        if (!audioStreamUrl && candidateAudioTracks.length > 0) {
          audioStreamUrl = candidateAudioTracks[0].previewUrl;
          recommendedAudio = candidateAudioTracks[0];
          console.log(`[reel-generator] Selected alternative trending audio for "${snap.title}": "${candidateAudioTracks[0].title}" by ${candidateAudioTracks[0].artist}`);
        }
      }
    } catch (audioErr: any) {
      console.warn(`[reel-generator] Audio recommendation warning for "${snap.title}":`, audioErr?.message);
    }
  }

  const posterUrl = (snap.posterUrl || '').trim();
  if (!posterUrl) {
    throw new Error(`Film "${snap.title}" does not have a portrait poster URL for Reel generation (skipping until portrait poster is added).`);
  }
  await validatePosterUrlIsHighResPortrait(posterUrl);

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'muvidb-reel-'));
  const framesDir = path.join(workDir, 'frames');
  await fs.mkdir(framesDir, { recursive: true });

  try {
    const posterRes = await fetch(posterUrl);
    if (!posterRes.ok) throw new Error(`Could not download poster for "${snap.title}"`);
    const posterMime = posterRes.headers.get('content-type') || 'image/jpeg';
    const posterBuf = Buffer.from(await posterRes.arrayBuffer());
    const posterDataUri = `data:${posterMime};base64,${posterBuf.toString('base64')}`;

    let logoDataUri = '';
    const possibleLogoPaths = [
      path.join(process.cwd(), 'public', 'brand', 'White Logo.png'),
      path.join(process.cwd(), 'api', '_lib', 'decor', 'White Logo.png'),
    ];
    for (const lp of possibleLogoPaths) {
      try {
        const logoBuf = await fs.readFile(lp);
        logoDataUri = `data:image/png;base64,${logoBuf.toString('base64')}`;
        break;
      } catch {}
    }

    const avail = String(snap.watchAvailability || '').trim();
    const channel = String(snap.youtubeChannelName || '').trim();
    const isYoutube = Boolean(channel || /youtube/i.test(avail));
    const seriesBadge = isYoutube
      ? 'Youtube'
      : avail
        ? avail.replace(/^Watch on\s+/i, '').slice(0, 22)
        : options.seriesLabel === 'New & Upcoming'
          ? 'Coming Soon'
          : 'Streaming';

    const ctaText = isYoutube && channel
      ? `WATCH ON YOUTUBE VIA ${channel.toUpperCase()}`
      : avail
        ? `WATCH ON ${avail.toUpperCase()}`
        : options.seriesLabel === 'New & Upcoming'
          ? (snap.releaseDate ? `RELEASING ${snap.releaseDate}` : 'COMING SOON TO SCREENS')
          : 'NOW STREAMING';

    const synopsisText = (snap.synopsis || snap.tagline || `${snap.title} — discover full cast, crew, and watch links on MuviDB.`).slice(0, 185);
    const topActors = (snap.topCast || []).slice(0, 3).map(c => c.name).filter(Boolean);
    const castLine = topActors.length ? `STARRING ${topActors.join(' · ').toUpperCase()}` : `${snap.year || new Date().getFullYear()} · AFRICAN CINEMA`;

    const html = buildReelHtml({
      posterDataUri,
      logoDataUri,
      seriesTitle: options.seriesLabel,
      seriesBadge,
      filmTitle: snap.title,
      ctaText,
      synopsisText,
      castLine,
      durationSec,
    });

    let coverPngBuf: Buffer | null = null;
    const browser = await launchChromiumBrowser();
    try {
      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'load', timeout: 15_000 });
      await page.evaluate(() => (document as any).fonts?.ready).catch(() => {});
      // Allow visual elements and web fonts to settle
      await page.waitForTimeout?.(350).catch(() => new Promise(r => setTimeout(r, 350)));
      coverPngBuf = Buffer.from(await page.screenshot({ type: 'jpeg', quality: 95 }));
    } finally {
      await browser.close().catch(() => {});
    }

    let audioFilePath: string | null = null;
    const downloadQueue: { url: string; track?: InstagramAudioTrack }[] = [];
    if (audioStreamUrl && !audioStreamUrl.includes('instagram.com/reels/audio')) {
      downloadQueue.push({ url: audioStreamUrl, track: recommendedAudio || undefined });
    }
    for (const alt of candidateAudioTracks) {
      if (alt.previewUrl && !alt.previewUrl.includes('instagram.com/reels/audio')) {
        downloadQueue.push({ url: alt.previewUrl, track: alt });
      }
    }
    // Also include verified playable tracks from curated Afrobeats catalog as fallback
    for (const cat of CURATED_AUDIO_CATALOG) {
      if (cat.previewUrl && !cat.previewUrl.includes('instagram.com/reels/audio')) {
        downloadQueue.push({
          url: cat.previewUrl,
          track: {
            audioId: cat.audioId,
            audioType: cat.audioType,
            title: cat.title,
            artist: cat.artist,
            durationMs: cat.durationMs,
            artworkUrl: cat.artworkUrl,
            previewUrl: cat.previewUrl,
            genre: cat.genre,
            mood: cat.mood,
          },
        });
      }
    }

    for (const item of downloadQueue) {
      try {
        const aRes = await fetch(item.url, { signal: AbortSignal.timeout(10000) });
        if (aRes.ok) {
          const aBuf = Buffer.from(await aRes.arrayBuffer());
          audioFilePath = path.join(workDir, 'track.m4a');
          await fs.writeFile(audioFilePath, aBuf);
          if (item.track) {
            recommendedAudio = item.track;
            console.log(`[reel-generator] Active soundtrack loaded for "${snap.title}": "${item.track.title}" by ${item.track.artist}`);
          }
          break;
        }
      } catch {
        continue;
      }
    }

    const outputMp4 = path.join(workDir, 'reel.mp4');
    const ffmpegBin = await resolveFfmpegBinary();

    let hasRenderedVideo = false;
    let mp4Bytes: Buffer | null = null;

    if (ffmpegBin && coverPngBuf) {
      const coverFilePath = path.join(workDir, 'cover.jpg');
      await fs.writeFile(coverFilePath, coverPngBuf);

      try {
        if (audioFilePath) {
          await execFileAsync(ffmpegBin, [
            '-y',
            '-loop', '1',
            '-framerate', '24',
            '-i', coverFilePath,
            '-i', audioFilePath,
            '-filter_complex', `[1:a]afade=t=in:st=0:d=0.4,afade=t=out:st=${durationSec - 0.8}:d=0.8,volume=0.95[aout]`,
            '-map', '0:v:0',
            '-map', '[aout]',
            '-t', String(durationSec),
            '-c:v', 'libx264',
            '-preset', 'fast',
            '-crf', '19',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-shortest',
            '-movflags', '+faststart',
            outputMp4,
          ]);
        } else {
          await execFileAsync(ffmpegBin, [
            '-y',
            '-loop', '1',
            '-framerate', '24',
            '-i', coverFilePath,
            '-f', 'lavfi',
            '-i', 'anullsrc=r=44100:cl=stereo',
            '-filter_complex', `[1:a]afade=t=in:st=0:d=0.6,afade=t=out:st=${durationSec - 1.0}:d=1.0[aout]`,
            '-map', '0:v:0',
            '-map', '[aout]',
            '-t', String(durationSec),
            '-c:v', 'libx264',
            '-preset', 'fast',
            '-crf', '19',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac',
            '-b:a', '128k',
            '-shortest',
            '-movflags', '+faststart',
            outputMp4,
          ]);
        }
        mp4Bytes = await fs.readFile(outputMp4);
        hasRenderedVideo = true;
      } catch (encodeErr: any) {
        console.warn(`[reel-generator] FFmpeg encoding warning: ${encodeErr?.message}. Falling back to 9:16 card asset.`);
      }
    } else {
      console.log(`[reel-generator] FFmpeg not present in environment; producing verified high-res 9:16 asset for "${snap.title}".`);
    }

    let publicUrl = '';
    let storageBucket = process.env.SOCIAL_ASSET_BUCKET || 'social-published-assets';
    let storagePath = '';
    let coverImageUrl: string | null = null;

    if (hasRenderedVideo && mp4Bytes) {
      storagePath = `${options.contentItemId}/reel-${Date.now()}.mp4`;
      try {
        const r2Res = await uploadToR2(`social/reels/${options.contentItemId}-${Date.now()}.mp4`, mp4Bytes, 'video/mp4');
        publicUrl = r2Res.url;
        storageBucket = 'external';
        storagePath = r2Res.key;
      } catch {
        const { error: upErr } = await supabase.storage
          .from(storageBucket)
          .upload(storagePath, mp4Bytes, { contentType: 'video/mp4', upsert: true });
        if (upErr) throw upErr;
        publicUrl = supabase.storage.from(storageBucket).getPublicUrl(storagePath).data.publicUrl;
      }

      if (coverPngBuf) {
        try {
          const covR2 = await uploadToR2(`social/covers/${options.contentItemId}-${Date.now()}.jpg`, coverPngBuf, 'image/jpeg');
          coverImageUrl = covR2.url;
        } catch {}
        if (!coverImageUrl) {
          const coverBucket = process.env.SOCIAL_ASSET_BUCKET || 'social-published-assets';
          const coverPath = `${options.contentItemId}/reel-cover-${Date.now()}.jpg`;
          const { error: covErr } = await supabase.storage
            .from(coverBucket)
            .upload(coverPath, coverPngBuf, { contentType: 'image/jpeg', upsert: true });
          if (!covErr) {
            coverImageUrl = supabase.storage.from(coverBucket).getPublicUrl(coverPath).data.publicUrl;
          }
        }
      }

      const { data: assetRow, error: assetErr } = await supabase
        .from('social_assets')
        .upsert(
          {
            content_item_id: options.contentItemId,
            format: 'video_vertical_9_16',
            storage_bucket: storageBucket,
            storage_path: storagePath,
            public_url: publicUrl,
            mime_type: 'video/mp4',
            width: 1080,
            height: 1920,
            file_size_bytes: mp4Bytes.length,
            render_metadata: { source: 'reel_generator', duration_sec: durationSec, cover_url: coverImageUrl },
          },
          { onConflict: 'content_item_id,format' }
        )
        .select('id')
        .single();

      if (assetErr) throw assetErr;

      return {
        assetId: assetRow.id,
        publicUrl,
        coverImageUrl,
        width: 1080,
        height: 1920,
        durationSec,
        fileSizeBytes: mp4Bytes.length,
        audioTrack: recommendedAudio,
      };
    }

    // Static high-resolution 9:16 asset fallback (for serverless environments without FFmpeg)
    const imageBytes = coverPngBuf || Buffer.from([]);
    storagePath = `${options.contentItemId}/reel-card-${Date.now()}.jpg`;

    try {
      const r2Res = await uploadToR2(`social/covers/${options.contentItemId}-${Date.now()}.jpg`, imageBytes, 'image/jpeg');
      publicUrl = r2Res.url;
      storageBucket = 'external';
      storagePath = r2Res.key;
    } catch {
      const { error: upErr } = await supabase.storage
        .from(storageBucket)
        .upload(storagePath, imageBytes, { contentType: 'image/jpeg', upsert: true });
      if (upErr) throw upErr;
      publicUrl = supabase.storage.from(storageBucket).getPublicUrl(storagePath).data.publicUrl;
    }

    const { data: imgAssetRow, error: imgAssetErr } = await supabase
      .from('social_assets')
      .upsert(
        {
          content_item_id: options.contentItemId,
          format: 'vertical_9_16',
          storage_bucket: storageBucket,
          storage_path: storagePath,
          public_url: publicUrl,
          mime_type: 'image/jpeg',
          width: 1080,
          height: 1920,
          file_size_bytes: imageBytes.length,
          render_metadata: { source: 'reel_generator_poster', cover_url: publicUrl },
        },
        { onConflict: 'content_item_id,format' }
      )
      .select('id')
      .single();

    if (imgAssetErr) throw imgAssetErr;

    return {
      assetId: imgAssetRow.id,
      publicUrl,
      coverImageUrl: publicUrl,
      width: 1080,
      height: 1920,
      durationSec: 0,
      fileSizeBytes: imageBytes.length,
      audioTrack: recommendedAudio,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
