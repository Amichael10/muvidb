import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

dns.setDefaultResultOrder('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PLUGIN_CLI = 'C:\\Users\\User\\.gemini\\config\\skills\\hyperframes\\scripts\\plugin-cli.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(REPO_ROOT, '.env.local'));
loadEnvFile(path.join(REPO_ROOT, '.env'));

const GEMINI_KEYS = [
  process.env.GEMINI_API_KEY,
  process.env.GEMINI_API_KEY_2,
  process.env.GEMINI_API_KEY_3,
  process.env.GEMINI_API_KEY_4,
].filter(Boolean);

const ASPECT_MAP = {
  '9:16': { width: 1080, height: 1920, label: 'Vertical Reels / TikTok / Shorts (9:16)' },
  '4:5': { width: 1080, height: 1350, label: 'Instagram Feed Portrait (4:5)' },
  '16:9': { width: 1920, height: 1080, label: 'Widescreen YouTube / X (16:9)' },
};

function buildSystemPrompt({ width, height, duration }) {
  return `You are an elite motion graphics director & HyperFrames engineer creating a crisp, high-contrast product announcement video for **MuviDB** (Africa's Film, Cinema, Stage & Talent Database — muvidb.com).

MUVI-DB REAL BRANDING & TYPOGRAPHY (MANDATORY):
- Official Fonts: ALWAYS include Google Fonts in <head>:
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@700;800;900&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  - Use 'Libre Franklin', sans-serif for ALL headlines and display numbers (weight 800/900, tight tracking -0.03em, crisp line-height 1.02).
  - Use 'Inter', sans-serif for ALL body copy, labels, pills, and UI cards.
- Official MuviDB Logos (NEVER invent a text-only logo — ALWAYS use these real SVG assets):
  - On white (#FFFFFF) scenes: <img src="./assets/brand/logo-dark.svg" alt="MuviDB" style="height: 54px; width: auto;" />
  - On obsidian (#080A0D) scenes: <img src="./assets/brand/logo-light.svg" alt="MuviDB" style="height: 54px; width: auto;" />
  - For small app icon / notification avatar: <img src="./assets/brand/icon.svg" alt="MuviDB" style="width: 44px; height: 44px;" />
- Official Palette: Alternating crisp pure-white (#FFFFFF) and deep-obsidian (#080A0D) scenes with MuviDB Brand Orange (#FF5A1F) as the single bold accent (plus #25D366 ONLY for authentic WhatsApp status/badges when WhatsApp is featured).

STORYTELLING & CLARITY (NO EMPTY PLACEHOLDERS, NO GENERIC BUZZWORDS):
- Every single frame MUST communicate clearly to a real viewer in 1 second.
- NEVER draw empty gray boxes or placeholder rectangles. Every card/UI element MUST contain real, readable, high-contrast text, real Nollywood/African film/actor examples (e.g. Funke Akindele, Lateef Adedimeji, Filmhouse IMAX Lekki), and realistic UI controls.
- NEVER use generic SaaS filler words like "Production / Casting / Archiving / Analytics" unless the prompt specifically asks for them.
- Structure the ${duration}s video into 5 tight, purposeful story beats:
  1. Beat 1 — Hook / Pain (0s-3.5s): Crisp white or obsidian scene with real MuviDB logo + bold, relatable hook headline (e.g. "STOP MISSING NEW NOLLYWOOD RELEASES").
  2. Beat 2 — Feature Reveal (3.5s-7.5s): Thin animated SVG Bezier wave + horizontal split-wipe revealing "INTRODUCING" -> the exact Feature Name in bold Libre Franklin 900.
  3. Beat 3 — How It Works UI (7.5s-14s): Large, centered, razor-sharp UI card (min 840px wide on 1080px canvas) showing the exact user action (e.g. live-typing an actor search + tapping Follow on WhatsApp button turning #FF5A1F / #25D366).
  4. Beat 4 — Real-World Payoff (14s-20s): Crisp notification/result card popping in with real details (title, cinema/YouTube badge, timestamp, and "Watch / Book Now" CTA).
  5. Beat 5 — Branded End-Card (20s-${duration}s): Centered official MuviDB SVG logo + clear 1-line CTA + muvidb.com URL.
- Safe Zone: Keep all text and UI inside 84px horizontal padding and 160px vertical padding so nothing ever clips off-screen.
- Smooth GSAP easing (power4.out, power3.inOut, expo.out) with clean scene crossfades/wipes so scenes never collide.

STRICT HYPERFRAMES CONTRACT (MUST OBEY 100%):
1. Output ONLY a single complete, valid \`<!doctype html>\` HTML document (no markdown fences, no commentary).
2. Include GSAP in \`<head>\`: \`<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>\`
3. Canvas size is EXACTLY \`width: ${width}px; height: ${height}px;\` on \`html, body\` and \`data-width="${width}" data-height="${height}"\` on \`#root\`.
4. \`#root\` MUST have: \`id="root" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}"\`.
5. Every top-level timed scene/element inside \`#root\` MUST have \`class="clip"\`, \`data-start="<sec>"\`, \`data-duration="<sec>"\`, \`data-track-index="0"\` (or 1, 2 for overlays), and a unique \`id\`.
6. Build ONE paused GSAP timeline:
   \`window.__timelines = window.__timelines || {};\`
   \`const tl = gsap.timeline({ paused: true });\`
   Schedule all tweens cleanly across \`0\` to \`${duration}\` seconds, then register:
   \`window.__timelines["main"] = tl;\`
   \`tl.seek(0);\`
7. NEVER use \`Date.now()\`, \`Math.random()\`, \`fetch()\`, \`setTimeout\`, \`setInterval\`, \`requestAnimationFrame\`, or GSAP \`repeat: -1\`.
8. NEVER tween \`display\`, \`visibility\`, or \`autoAlpha\` directly on a \`.clip\` element — instead, wrap inner content in a child \`<div class="scene-inner">\` and animate \`opacity\`, \`transform\` (\`x\`, \`y\`, \`scale\`), \`clipPath\`, or \`strokeDashoffset\` on child elements!
9. NEVER put CSS \`transform\` on an element that GSAP transforms; let GSAP own transforms.
10. NEVER use CSS 3D properties (\`perspective\`, \`transform-style: preserve-3d\`, \`backface-visibility\`, \`rotateX\`, \`rotateY\`) — stick to crisp 2D transforms (\`x\`, \`y\`, \`scale\`, \`rotation\`) so HyperFrames Fast Capture runs at full speed.
11. Do NOT include \`<audio>\` or external image URLs that might fail offline — draw crisp inline SVGs, UI cards, and typography.`;
}

async function callGemini(userPrompt, systemPrompt) {
  if (!GEMINI_KEYS.length) {
    throw new Error('Missing GEMINI_API_KEY in .env.local');
  }
  let lastErr = '';
  const models = ['gemini-3-flash-preview', 'gemini-2.5-flash'];
  for (const model of models) {
    for (const apiKey of GEMINI_KEYS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(90000),
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 32768,
              thinkingConfig: { thinkingBudget: 1024 },
            },
          }),
        });
      } catch (err) {
        lastErr = `${model} fetch error: ${err.message}`;
        continue;
      }
      if (!res.ok) {
        lastErr = `${model} ${res.status}: ${await res.text()}`;
        continue;
      }
      const json = await res.json();
      const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = raw
        .replace(/^```html\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      if ((cleaned.includes('<!doctype html') || cleaned.includes('<html')) && cleaned.includes('</html>')) {
        return cleaned;
      }
      lastErr = `${model} returned incomplete/non-HTML output (finishReason=${json?.candidates?.[0]?.finishReason || 'unknown'})`;
    }
  }
  throw new Error(`Gemini failed: ${lastErr}`);
}

export function runHyperframesCheck() {
  try {
    const out = execFileSync('node', [PLUGIN_CLI, 'check', '--json'], {
      cwd: __dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, raw: out };
  } catch (err) {
    return { ok: false, raw: (err.stdout || '') + '\n' + (err.stderr || err.message) };
  }
}

export async function renderHyperframesMp4(outputPath) {
  const outDir = path.dirname(outputPath);
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const indexPath = path.join(__dirname, 'index.html');

  const browser = await chromium.launch({ headless: true });
  try {
    const probePage = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await probePage.goto('file:///' + indexPath.replace(/\\/g, '/'), { waitUntil: 'networkidle' });
    await probePage.waitForFunction(() => Boolean(window.__timelines && window.__timelines.main), { timeout: 15000 });
    await probePage.evaluate(() => document.fonts.ready);

    const meta = await probePage.evaluate(() => {
      const root = document.querySelector('[data-composition-id]') || document.getElementById('root');
      const tl = window.__timelines?.main;
      const width = Number(root?.getAttribute('data-width')) || 1080;
      const height = Number(root?.getAttribute('data-height')) || 1920;
      const fps = Number(root?.getAttribute('data-fps')) || 30;
      const duration = Number(root?.getAttribute('data-duration')) || (tl ? tl.duration() : 24);
      return { width, height, fps, duration };
    });

    await probePage.setViewportSize({ width: meta.width, height: meta.height });
    const totalFrames = Math.max(1, Math.round(meta.duration * meta.fps));

    const ff = spawn('ffmpeg', [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-r', String(meta.fps),
      '-i', '-',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-preset', 'veryfast',
      '-crf', '18',
      '-movflags', '+faststart',
      outputPath,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffErr = '';
    ff.stderr.on('data', (d) => { ffErr += d.toString(); });

    for (let i = 0; i < totalFrames; i++) {
      const sec = i / meta.fps;
      await probePage.evaluate((t) => {
        const tl = window.__timelines.main;
        tl.pause();
        tl.seek(t, false);
      }, sec);
      const buf = await probePage.screenshot({ type: 'png' });
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
      if ((i + 1) % 60 === 0 || i + 1 === totalFrames) {
        console.log(`  rendered ${i + 1}/${totalFrames} frames`);
      }
    }

    ff.stdin.end();
    await new Promise((resolve, reject) => {
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${ffErr.slice(-500)}`))));
    });
  } finally {
    await browser.close();
  }
  return outputPath;
}

export async function generatePromo({ prompt, ratio = '9:16', duration = 24, slug = 'latest' }) {
  const dims = ASPECT_MAP[ratio] || ASPECT_MAP['9:16'];
  const sys = buildSystemPrompt({ ...dims, duration });
  const fullPrompt = `Create a ${duration}-second ${dims.label} (${dims.width}x${dims.height}) HyperFrames feature announcement video for MuviDB.\n\nFeature / Animation Prompt:\n${prompt}`;

  let html = await callGemini(fullPrompt, sys);
  const indexPath = path.join(__dirname, 'index.html');
  fs.writeFileSync(indexPath, html, 'utf8');

  // Validate with hyperframes check; self-heal once if needed
  let check = runHyperframesCheck();
  if (!check.ok) {
    const fixPrompt = `Your previous HTML failed \`hyperframes check\` with:\n${check.raw.slice(0, 2000)}\n\nFix ALL errors and return ONLY the corrected complete <!doctype html> file.`;
    html = await callGemini(fixPrompt, sys);
    fs.writeFileSync(indexPath, html, 'utf8');
    check = runHyperframesCheck();
  }

  const historyDir = path.join(__dirname, 'history');
  if (!fs.existsSync(historyDir)) fs.mkdirSync(historyDir, { recursive: true });
  const safeSlug = slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'promo';
  const histPath = path.join(historyDir, `${safeSlug}-${Date.now()}.html`);
  fs.writeFileSync(histPath, html, 'utf8');

  return { indexPath, histPath, check, dims, duration };
}

export async function refinePromo({ instruction }) {
  const indexPath = path.join(__dirname, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error('No active index.html composition found. Generate one first.');
  }
  const currentHtml = fs.readFileSync(indexPath, 'utf8');
  const widthMatch = currentHtml.match(/data-width="(\d+)"/);
  const heightMatch = currentHtml.match(/data-height="(\d+)"/);
  const durMatch = currentHtml.match(/data-duration="(\d+(?:\.\d+)?)"/);
  const dims = {
    width: Number(widthMatch?.[1]) || 1080,
    height: Number(heightMatch?.[1]) || 1920,
    duration: Number(durMatch?.[1]) || 24,
  };
  const sys = buildSystemPrompt(dims);
  const refinePrompt = `You are editing an existing HyperFrames HTML+GSAP composition. Apply ONLY the user's requested changes while preserving the rest of the composition, its dimensions (${dims.width}x${dims.height}), duration (${dims.duration}s), HyperFrames contract (data-composition-id="main", window.__timelines["main"] = tl), and 2D-only animations.\n\nRequested Changes:\n${instruction}\n\nCurrent HTML:\n${currentHtml}\n\nReturn ONLY the complete updated <!doctype html> file.`;

  let html = await callGemini(refinePrompt, sys);
  fs.writeFileSync(indexPath, html, 'utf8');

  let check = runHyperframesCheck();
  if (!check.ok) {
    const fixPrompt = `Your edited HTML failed \`hyperframes check\` with:\n${check.raw.slice(0, 2000)}\n\nFix ALL errors and return ONLY the corrected complete <!doctype html> file.`;
    html = await callGemini(fixPrompt, sys);
    fs.writeFileSync(indexPath, html, 'utf8');
    check = runHyperframesCheck();
  }

  const historyDir = path.join(__dirname, 'history');
  if (!fs.existsSync(historyDir)) fs.mkdirSync(historyDir, { recursive: true });
  const histPath = path.join(historyDir, `refine-${Date.now()}.html`);
  fs.writeFileSync(histPath, html, 'utf8');

  return { indexPath, histPath, check, dims };
}

export function listHistory() {
  const historyDir = path.join(__dirname, 'history');
  if (!fs.existsSync(historyDir)) return [];
  return fs
    .readdirSync(historyDir)
    .filter((f) => f.endsWith('.html'))
    .sort()
    .reverse()
    .slice(0, 20);
}

export function restoreHistory(filename) {
  const safeName = path.basename(String(filename || ''));
  const srcPath = path.join(__dirname, 'history', safeName);
  if (!safeName || !fs.existsSync(srcPath)) {
    throw new Error('History snapshot not found');
  }
  const indexPath = path.join(__dirname, 'index.html');
  fs.copyFileSync(srcPath, indexPath);
  const check = runHyperframesCheck();
  return { indexPath, restored: safeName, check };
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const prompt = args.find((a) => !a.startsWith('--')) || 'Announce MuviDB WhatsApp Release Alerts: follow Nollywood & African actors and get instant WhatsApp notifications the moment their new film drops in cinemas or on YouTube.';
  const ratioIdx = args.indexOf('--ratio');
  const ratio = ratioIdx >= 0 ? args[ratioIdx + 1] : '9:16';
  const durIdx = args.indexOf('--duration');
  const duration = durIdx >= 0 ? Number(args[durIdx + 1]) || 24 : 24;
  const shouldRender = args.includes('--render');

  console.log(`🎬 Generating HyperFrames promo via Gemini (${ratio}, ${duration}s)...`);
  generatePromo({ prompt, ratio, duration })
    .then(async (res) => {
      console.log(`✅ Written to ${res.indexPath}`);
      console.log(`🔍 HyperFrames check: ${res.check.ok ? 'PASSED' : 'WARNINGS/ERRORS'}`);
      if (shouldRender) {
        const outFile = path.join(__dirname, 'outputs', `muvidb-promo-${Date.now()}.mp4`);
        console.log(`🎥 Rendering MP4 to ${outFile}...`);
        await renderHyperframesMp4(outFile);
        console.log(`🎉 Rendered: ${outFile}`);
      }
    })
    .catch((err) => {
      console.error('❌ Error:', err.message);
      process.exit(1);
    });
}
