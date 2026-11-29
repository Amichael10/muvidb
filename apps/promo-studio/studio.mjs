import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePromo, refinePromo, listHistory, restoreHistory, renderHyperframesMp4 } from './generate.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4100;

const PRESETS = [
  {
    id: 'whatsapp-alerts',
    label: 'WhatsApp Release Alerts',
    ratio: '9:16',
    duration: 24,
    prompt: 'Announce MuviDB WhatsApp Release Alerts: follow your favourite Nollywood & African actors and get an instant WhatsApp alert with poster & link the moment their new film drops in cinemas or on YouTube. Show a clean white/black contrast intro, a rolling list of actor names, an animated Follow toggle, a live WhatsApp alert card, and end with muvidb.com.',
  },
  {
    id: 'cinema-showtimes',
    label: 'Live Cinema Showtimes',
    ratio: '9:16',
    duration: 24,
    prompt: 'Announce MuviDB Live Cinema Showtimes: stop guessing which cinema is showing a movie. Show Lagos, Abuja, Port Harcourt, Accra & London cinema chains (Filmhouse, Genesis, Silverbird, Viva) with live showtime pills, ticket booking tap animation, and end with muvidb.com/showtimes.',
  },
  {
    id: 'free-youtube',
    label: 'Free Verified YouTube Hub',
    ratio: '9:16',
    duration: 22,
    prompt: 'Announce MuviDB Free YouTube Nollywood Hub: watch verified full-length Nollywood & African movies on YouTube with zero clickbait and zero fake trailers. Show curated movie cards, verified YouTube badge, view count ticker, and end with muvidb.com/watch/youtube.',
  },
  {
    id: 'claim-profile',
    label: 'Claim Profile & Career Passport',
    ratio: '9:16',
    duration: 24,
    prompt: 'Announce MuviDB Verified Filmmaker Profiles & Career Passport: for actors, directors, and crew across Africa. Show live-typing a name search, claiming a verified badge, complete filmography credits, and Power Rank score. End with muvidb.com/claim.',
  },
  {
    id: 'stage-theatre',
    label: 'Stage & Theatre Hub',
    ratio: '9:16',
    duration: 22,
    prompt: 'Announce MuviDB Stage & Theatre Tracker: discover live stage plays across Terra Kulture, MUSON Centre, Anthill Immersia, and Utopia Theatre in one place with dates and ticket links. End with muvidb.com/plays.',
  },
];

const STUDIO_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MuviDB Promo Studio — Gemini + HyperFrames</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #080A0D; color: #F5F7FA; min-height: 100vh; display: grid; grid-template-columns: 420px 1fr; }
    .panel { border-right: 1px solid #1E242D; padding: 24px; display: flex; flex-direction: column; gap: 18px; overflow-y: auto; max-height: 100vh; }
    h1 { font-size: 18px; font-weight: 800; letter-spacing: -0.02em; display: flex; align-items: center; gap: 8px; }
    .badge { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.12em; background: #FF5A1F; color: #fff; padding: 3px 8px; border-radius: 6px; }
    .label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #8A94A6; margin-bottom: 6px; display: block; }
    .presets { display: flex; flex-wrap: wrap; gap: 6px; }
    .preset-btn { background: #12161C; border: 1px solid #252C37; color: #E2E8F0; padding: 7px 10px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .preset-btn:hover { border-color: #FF5A1F; color: #fff; }
    textarea { width: 100%; min-height: 130px; background: #12161C; border: 1px solid #252C37; border-radius: 10px; padding: 12px; color: #fff; font-size: 13px; line-height: 1.5; resize: vertical; }
    textarea:focus { outline: none; border-color: #FF5A1F; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    select, input { width: 100%; background: #12161C; border: 1px solid #252C37; border-radius: 8px; padding: 9px 10px; color: #fff; font-size: 13px; }
    .btn { width: 100%; padding: 12px; border-radius: 10px; border: none; font-weight: 700; font-size: 13px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; }
    .btn-primary { background: #FF5A1F; color: #fff; }
    .btn-primary:hover { background: #e84d15; }
    .btn-secondary { background: #181D25; color: #fff; border: 1px solid #2A323E; }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .status { font-size: 12px; color: #94A3B8; background: #11151B; border: 1px solid #1E242D; border-radius: 8px; padding: 10px 12px; white-space: pre-wrap; }
    .stage { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; gap: 16px; background: #0B0E13; }
    .frame-wrap { border: 1px solid #252C37; border-radius: 16px; overflow: hidden; background: #000; box-shadow: 0 24px 80px rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; }
    iframe { border: none; display: block; transform-origin: top left; }
    .controls { display: flex; align-items: center; gap: 12px; background: #12161C; border: 1px solid #252C37; padding: 10px 16px; border-radius: 12px; width: min(640px, 100%); }
    .controls button { background: #FF5A1F; color: #fff; border: none; border-radius: 8px; padding: 6px 14px; font-weight: 700; font-size: 12px; cursor: pointer; }
    .controls input[type=range] { flex: 1; accent-color: #FF5A1F; }
    .time { font-family: monospace; font-size: 12px; color: #CBD5E1; min-width: 90px; text-align: right; }
  </style>
</head>
<body>
  <div class="panel">
    <h1>MuviDB Promo Studio <span class="badge">HyperFrames + Gemini</span></h1>
    <div>
      <span class="label">MuviDB Feature Presets</span>
      <div class="presets" id="presets"></div>
    </div>
    <div>
      <label class="label" for="prompt">Animation & Feature Prompt</label>
      <textarea id="prompt" placeholder="Describe the MuviDB feature and animation style..."></textarea>
    </div>
    <div class="row">
      <div>
        <label class="label" for="ratio">Aspect Ratio</label>
        <select id="ratio">
          <option value="9:16">9:16 (Reels / TikTok)</option>
          <option value="4:5">4:5 (IG Feed)</option>
          <option value="16:9">16:9 (YouTube / X)</option>
        </select>
      </div>
      <div>
        <label class="label" for="duration">Duration (sec)</label>
        <input id="duration" type="number" min="10" max="60" value="24" />
      </div>
    </div>
    <button class="btn btn-primary" id="genBtn">Generate New Animation</button>
    <div style="border-top:1px solid #1E242D;padding-top:14px;display:flex;flex-direction:column;gap:8px;">
      <label class="label" for="refinePrompt">Refine Current Video (Prompt Changes)</label>
      <textarea id="refinePrompt" style="min-height:76px;" placeholder="e.g. Make scene 2 faster, change headline to 'Never Miss a Premiere', make the WhatsApp card larger..."></textarea>
      <button class="btn btn-secondary" id="refineBtn" style="border-color:#FF5A1F;color:#FFB199;">Apply Edit with Gemini</button>
    </div>
    <div style="display:flex;gap:8px;align-items:center;">
      <select id="historySelect" style="flex:1;"><option value="">Version History...</option></select>
      <button class="btn btn-secondary" id="restoreBtn" style="width:auto;padding:9px 12px;">Restore</button>
    </div>
    <button class="btn btn-secondary" id="renderBtn">Render MP4 Locally</button>
    <div class="status" id="status">Ready. Generate, refine via prompt, or edit index.html in IDE (auto-reloads).</div>
  </div>
  <div class="stage">
    <div class="frame-wrap" id="frameWrap">
      <iframe id="previewFrame" src="/composition"></iframe>
    </div>
    <div class="controls">
      <button id="playBtn">Play</button>
      <button id="restartBtn" style="background:#252C37">Restart</button>
      <input id="scrubber" type="range" min="0" max="24" step="0.033" value="0" />
      <span class="time" id="timeLabel">0.0s / 24.0s</span>
    </div>
  </div>
  <script>
    const PRESETS = ${JSON.stringify(PRESETS)};
    const presetsEl = document.getElementById('presets');
    const promptEl = document.getElementById('prompt');
    const ratioEl = document.getElementById('ratio');
    const durEl = document.getElementById('duration');
    const statusEl = document.getElementById('status');
    const frame = document.getElementById('previewFrame');
    const frameWrap = document.getElementById('frameWrap');
    const scrubber = document.getElementById('scrubber');
    const timeLabel = document.getElementById('timeLabel');
    const playBtn = document.getElementById('playBtn');
    const restartBtn = document.getElementById('restartBtn');
    const genBtn = document.getElementById('genBtn');
    const refinePromptEl = document.getElementById('refinePrompt');
    const refineBtn = document.getElementById('refineBtn');
    const historySelect = document.getElementById('historySelect');
    const restoreBtn = document.getElementById('restoreBtn');
    const renderBtn = document.getElementById('renderBtn');
    let lastMtime = 0;

    async function refreshHistory() {
      try {
        const res = await fetch('/api/history');
        const data = await res.json();
        historySelect.innerHTML = '<option value="">Version History (' + (data.files?.length || 0) + ')...</option>';
        (data.files || []).forEach((f) => {
          const opt = document.createElement('option');
          opt.value = f;
          opt.textContent = f;
          historySelect.appendChild(opt);
        });
      } catch {}
    }
    refreshHistory();

    setInterval(async () => {
      try {
        const res = await fetch('/api/mtime');
        const data = await res.json();
        if (lastMtime && data.mtimeMs && data.mtimeMs !== lastMtime) {
          lastMtime = data.mtimeMs;
          playing = false;
          playBtn.textContent = 'Play';
          frame.src = '/composition?t=' + Date.now();
          statusEl.textContent = 'Detected file update on disk — preview reloaded!';
          refreshHistory();
        } else if (!lastMtime && data.mtimeMs) {
          lastMtime = data.mtimeMs;
        }
      } catch {}
    }, 1500);

    PRESETS.forEach(p => {
      const b = document.createElement('button');
      b.className = 'preset-btn';
      b.textContent = p.label;
      b.onclick = () => {
        promptEl.value = p.prompt;
        ratioEl.value = p.ratio;
        durEl.value = p.duration;
      };
      presetsEl.appendChild(b);
    });
    promptEl.value = PRESETS[0].prompt;

    let playing = false;
    let rafId = null;
    let lastTs = null;

    function getTimeline() {
      try {
        return frame.contentWindow?.__timelines?.main || null;
      } catch { return null; }
    }

    function sizePreview() {
      const root = frame.contentDocument?.getElementById('root');
      const w = Number(root?.dataset?.width || 1080);
      const h = Number(root?.dataset?.height || 1920);
      const d = Number(root?.dataset?.duration || durEl.value || 24);
      const maxH = window.innerHeight - 130;
      const maxW = window.innerWidth - 480;
      const scale = Math.min(maxW / w, maxH / h, 1);
      frame.style.width = w + 'px';
      frame.style.height = h + 'px';
      frame.style.transform = 'scale(' + scale + ')';
      frameWrap.style.width = Math.round(w * scale) + 'px';
      frameWrap.style.height = Math.round(h * scale) + 'px';
      scrubber.max = String(d);
      timeLabel.textContent = '0.0s / ' + d.toFixed(1) + 's';
    }

    frame.addEventListener('load', () => {
      sizePreview();
      const tl = getTimeline();
      if (tl) tl.seek(0);
    });
    window.addEventListener('resize', sizePreview);

    function tick(ts) {
      if (!playing) return;
      if (lastTs == null) lastTs = ts;
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;
      const tl = getTimeline();
      const max = Number(scrubber.max);
      let next = Number(scrubber.value) + dt;
      if (next >= max) { next = max; playing = false; playBtn.textContent = 'Play'; }
      scrubber.value = String(next);
      if (tl) tl.seek(next);
      timeLabel.textContent = next.toFixed(1) + 's / ' + max.toFixed(1) + 's';
      if (playing) rafId = requestAnimationFrame(tick);
    }

    playBtn.onclick = () => {
      playing = !playing;
      playBtn.textContent = playing ? 'Pause' : 'Play';
      lastTs = null;
      if (playing) {
        if (Number(scrubber.value) >= Number(scrubber.max)) scrubber.value = '0';
        rafId = requestAnimationFrame(tick);
      } else if (rafId) cancelAnimationFrame(rafId);
    };

    restartBtn.onclick = () => {
      scrubber.value = '0';
      const tl = getTimeline();
      if (tl) tl.seek(0);
      timeLabel.textContent = '0.0s / ' + Number(scrubber.max).toFixed(1) + 's';
    };

    scrubber.oninput = () => {
      const t = Number(scrubber.value);
      const tl = getTimeline();
      if (tl) tl.seek(t);
      timeLabel.textContent = t.toFixed(1) + 's / ' + Number(scrubber.max).toFixed(1) + 's';
    };

    genBtn.onclick = async () => {
      genBtn.disabled = true;
      statusEl.textContent = 'Generating HyperFrames composition with Gemini...';
      try {
        const res = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: promptEl.value, ratio: ratioEl.value, duration: Number(durEl.value) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed');
        statusEl.textContent = 'Generated! Check: ' + (data.checkOk ? 'PASSED' : 'Warnings') + '\\nReloading preview...';
        playing = false;
        playBtn.textContent = 'Play';
        frame.src = '/composition?t=' + Date.now();
        refreshHistory();
      } catch (e) {
        statusEl.textContent = 'Error: ' + e.message;
      } finally {
        genBtn.disabled = false;
      }
    };

    refineBtn.onclick = async () => {
      const instruction = refinePromptEl.value.trim();
      if (!instruction) return;
      refineBtn.disabled = true;
      statusEl.textContent = 'Applying your edit to current composition via Gemini...';
      try {
        const res = await fetch('/api/refine', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instruction }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Refine failed');
        statusEl.textContent = 'Updated! Check: ' + (data.checkOk ? 'PASSED' : 'Warnings') + '\\nReloading preview...';
        playing = false;
        playBtn.textContent = 'Play';
        frame.src = '/composition?t=' + Date.now();
        refreshHistory();
      } catch (e) {
        statusEl.textContent = 'Refine Error: ' + e.message;
      } finally {
        refineBtn.disabled = false;
      }
    };

    restoreBtn.onclick = async () => {
      const file = historySelect.value;
      if (!file) return;
      restoreBtn.disabled = true;
      try {
        const res = await fetch('/api/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Restore failed');
        playing = false;
        playBtn.textContent = 'Play';
        frame.src = '/composition?t=' + Date.now();
        statusEl.textContent = 'Restored ' + file;
      } catch (e) {
        statusEl.textContent = 'Restore Error: ' + e.message;
      } finally {
        restoreBtn.disabled = false;
      }
    };

    renderBtn.onclick = async () => {
      renderBtn.disabled = true;
      statusEl.textContent = 'Rendering MP4 locally with HyperFrames (this takes ~15-40s)...';
      try {
        const res = await fetch('/api/render', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Render failed');
        statusEl.textContent = 'Rendered MP4 saved at:\\n' + data.outputPath;
      } catch (e) {
        statusEl.textContent = 'Render Error: ' + e.message;
      } finally {
        renderBtn.disabled = false;
      }
    };
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }
  if (req.method === 'GET' && url === '/api/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(JSON.stringify({ ok: true, service: 'muvidb-promo-studio', port: PORT }));
    return;
  }
  if (req.method === 'GET' && url === '/api/mtime') {
    const indexPath = path.join(__dirname, 'index.html');
    const mtimeMs = fs.existsSync(indexPath) ? fs.statSync(indexPath).mtimeMs : 0;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ mtimeMs }));
    return;
  }
  if (req.method === 'GET' && url === '/api/history') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ files: listHistory() }));
    return;
  }
  if (req.method === 'GET' && url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(STUDIO_HTML);
    return;
  }
  if (req.method === 'GET' && url.startsWith('/assets/')) {
    const rel = path.normalize(url).replace(/^(\.\.[\/\\])+/, '');
    const filePath = path.join(__dirname, rel);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
  }
  if (req.method === 'GET' && url === '/composition') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  if (req.method === 'POST' && url === '/api/generate') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      try {
        const { prompt, ratio, duration } = JSON.parse(body || '{}');
        const result = await generatePromo({ prompt, ratio, duration });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, checkOk: result.check.ok, histPath: result.histPath }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }
  if (req.method === 'POST' && url === '/api/refine') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      try {
        const { instruction } = JSON.parse(body || '{}');
        const result = await refinePromo({ instruction });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, checkOk: result.check.ok, histPath: result.histPath }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }
  if (req.method === 'POST' && url === '/api/restore') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        const { filename } = JSON.parse(body || '{}');
        const result = restoreHistory(filename);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, ...result }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }
  if (req.method === 'POST' && url === '/api/render') {
    try {
      const outPath = path.join(__dirname, 'outputs', `muvidb-promo-${Date.now()}.mp4`);
      await renderHyperframesMp4(outPath);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, outputPath: outPath }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`🎬 MuviDB Promo Studio running at http://127.0.0.1:${PORT}/`);
});
