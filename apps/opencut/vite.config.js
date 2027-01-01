import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

/** Load key=value pairs from root repo .env.local / .env without exposing secrets to client */
function loadRootEnv() {
  const vars = { ...process.env };
  const candidates = [
    resolve(__dirname, '../../.env.local'),
    resolve(__dirname, '../../.env'),
    resolve(__dirname, '.env.local'),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!vars[m[1]]) vars[m[1]] = val;
    }
  }
  return vars;
}

async function remuxFaststart(filePath) {
  if (!/\.mp4$/i.test(filePath) || !existsSync(filePath)) return false;
  const tempPath = `${filePath}.faststart.mp4`;
  try {
    await runCommand('ffmpeg', [
      '-y',
      '-i', filePath,
      '-c', 'copy',
      '-movflags', '+faststart',
      tempPath,
    ]);
    unlinkSync(filePath);
    renameSync(tempPath, filePath);
    return true;
  } catch {
    try { if (existsSync(tempPath)) unlinkSync(tempPath); } catch { /* ignore */ }
    return false;
  }
}

function readRequestBody(request) {
  return new Promise((resolveBody, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => resolveBody(body));
    request.on('error', reject);
  });
}

function runCommand(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { ...options, shell: false });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolvePromise({ stdout, stderr });
      else reject(new Error(stderr || stdout || `${command} failed with code ${code}`));
    });
  });
}

function findYtDlpCommand() {
  return [
    ['yt-dlp', []],
    ['py', ['-m', 'yt_dlp']],
    ['python', ['-m', 'yt_dlp']],
  ];
}

async function runYtDlp(args) {
  let lastError = null;
  for (const [command, prefix] of findYtDlpCommand()) {
    try {
      return await runCommand(command, [...prefix, ...args]);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('yt-dlp is not available. Install it with: pip install yt-dlp');
}

function spawnYtDlp(args, { onStdout, onStderr } = {}) {
  const attempts = findYtDlpCommand();
  return new Promise((resolvePromise, reject) => {
    let index = 0;
    const tryNext = () => {
      if (index >= attempts.length) {
        reject(new Error('yt-dlp is not available. Install it with: pip install yt-dlp'));
        return;
      }
      const [command, prefix] = attempts[index];
      index += 1;
      const child = spawn(command, [...prefix, ...args], { shell: false });
      let stdout = '';
      let stderr = '';
      let started = false;
      child.stdout?.on('data', (chunk) => {
        started = true;
        const text = chunk.toString();
        stdout += text;
        onStdout?.(text);
      });
      child.stderr?.on('data', (chunk) => {
        started = true;
        const text = chunk.toString();
        stderr += text;
        onStderr?.(text);
      });
      child.on('error', (error) => {
        if (error.code === 'ENOENT') tryNext();
        else reject(error);
      });
      child.on('close', (code) => {
        if (code === 0) resolvePromise({ stdout, stderr });
        else if (!started && index < attempts.length) tryNext();
        else reject(new Error(stderr || stdout || `${command} failed with code ${code}`));
      });
    };
    tryNext();
  });
}

function parseYtDlpProgress(chunk, job) {
  const lines = String(chunk).split(/\r?\n|\r/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const percentMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%/i);
    if (percentMatch) {
      const percent = Math.min(99, Math.max(0, Number(percentMatch[1])));
      job.percent = percent;
      job.stage = 'downloading';
      job.message = `Downloading... ${percent.toFixed(0)}%`;
      const etaMatch = trimmed.match(/ETA\s+(\d+:\d+)/i);
      if (etaMatch) job.message = `Downloading... ${percent.toFixed(0)}% (ETA ${etaMatch[1]})`;
      continue;
    }
    if (/\[download\]\s+Destination:/i.test(trimmed) || /\[download\]\s+Downloading/i.test(trimmed)) {
      job.stage = 'downloading';
      if (job.percent < 1) job.message = 'Downloading video...';
      continue;
    }
    if (/Merging|\[Merger\]|\[Fixup/i.test(trimmed)) {
      job.stage = 'processing';
      job.percent = Math.max(job.percent, 95);
      job.message = 'Merging video and audio...';
      continue;
    }
    if (/Extracting URL|Downloading webpage|Downloading android/i.test(trimmed)) {
      if (job.stage !== 'downloading' && job.stage !== 'processing' && job.stage !== 'ready') {
        job.stage = 'resolving';
        job.message = 'Contacting YouTube...';
      }
    }
  }
}

function isYouTubeUrl(value) {
  try {
    const url = new URL(value);
    return /(^|\.)youtube\.com$/i.test(url.hostname) || /(^|\.)youtu\.be$/i.test(url.hostname) || /(^|\.)youtube-nocookie\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function renderPlugin() {
  const root = resolve(__dirname);
  const outputDir = join(root, 'output');
  const uploadDir = join(outputDir, 'uploaded-assets');
  const tempClipDir = join(outputDir, 'temp-clips');
  const youtubeJobs = new Map();
  mkdirSync(outputDir, { recursive: true });
  mkdirSync(uploadDir, { recursive: true });
  mkdirSync(tempClipDir, { recursive: true });

  function publicJob(job) {
    return {
      jobId: job.id,
      stage: job.stage,
      percent: job.percent,
      message: job.message,
      done: job.done,
      error: job.error || null,
      result: job.result || null,
    };
  }

  function cleanYtError(message) {
    const lines = String(message || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const errors = lines.filter((line) => /^ERROR:/i.test(line));
    const picked = errors.at(-1) || lines.find((line) => !/^WARNING:/i.test(line)) || message;
    return String(picked).replace(/^ERROR:\s*/i, '').trim();
  }

  async function runYoutubeJob(job, url) {
    const clipId = randomBytes(8).toString('hex');
    const outTemplate = join(tempClipDir, `clip-${clipId}.%(ext)s`);
    try {
      job.stage = 'resolving';
      job.percent = 2;
      job.message = 'Reading video info...';

      let title = `clip-${clipId}`;
      let duration = null;
      try {
        const meta = await runYtDlp(['--no-playlist', '--no-warnings', '--no-update', '-j', url]);
        const info = JSON.parse(meta.stdout.split('\n').find((line) => line.trim().startsWith('{')) || '{}');
        title = info.title || title;
        duration = Number.isFinite(info.duration) ? Number(info.duration) : null;
        job.title = title;
        job.message = `Found "${title.slice(0, 48)}${title.length > 48 ? '...' : ''}"`;
        job.percent = 8;
      } catch {
        job.message = 'Starting download...';
      }

      job.stage = 'downloading';
      job.message = 'Downloading video...';
      // Prefer a single mp4 when possible to avoid Windows merge/rename locks.
      await spawnYtDlp([
        '--no-playlist',
        '--no-warnings',
        '--no-update',
        '--no-part',
        '--retries', '5',
        '--newline',
        '-f', 'b[ext=mp4]/best[ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b',
        '--merge-output-format', 'mp4',
        '-o', outTemplate,
        url,
      ], {
        onStderr: (text) => parseYtDlpProgress(text, job),
        onStdout: (text) => parseYtDlpProgress(text, job),
      });

      job.stage = 'processing';
      job.percent = 97;
      job.message = 'Preparing temporary clip...';

      const files = readdirSync(tempClipDir).filter((name) => name.startsWith(`clip-${clipId}.`));
      if (!files.length) throw new Error('Download finished but no video file was found.');
      const fileName = files[0];
      const absolutePath = join(tempClipDir, fileName);

      job.message = 'Making clip seekable in the editor...';
      job.percent = 98;
      await remuxFaststart(absolutePath);

      job.stage = 'ready';
      job.percent = 100;
      job.message = 'Ready';
      job.done = true;
      job.result = {
        path: `output/temp-clips/${fileName}`,
        title,
        duration,
        temporary: true,
      };
    } catch (error) {
      job.done = true;
      job.stage = 'error';
      job.error = cleanYtError(error.message) || 'Failed to fetch YouTube video. Install yt-dlp (pip install yt-dlp) and try again.';
      job.message = job.error;
    } finally {
      // Drop finished jobs after 30 minutes
      setTimeout(() => youtubeJobs.delete(job.id), 30 * 60 * 1000);
    }
  }

  const rootEnv = loadRootEnv();
  let cachedVoices = null;
  let cachedVoicesAt = 0;

  return {
    name: 'muvidb-render-api',
    configureServer(server) {
      // Safe runtime config for Self-Tape Studio (never leaks secret API keys)
      server.middlewares.use('/api/selftape-config', (request, response) => {
        if (request.method !== 'GET') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        response.statusCode = 200;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({
          hasCohere: Boolean(rootEnv.COHERE_API_KEY),
          hasElevenLabs: Boolean(rootEnv.ELEVENLABS_API_KEY),
          hasGroq: Boolean(rootEnv.GROQ_API_KEY || rootEnv.GROQ_API_KEY_2 || rootEnv.GROQ_API_KEY_3),
          supabaseUrl: rootEnv.VITE_SUPABASE_URL || rootEnv.SUPABASE_URL || '',
          supabaseAnonKey: rootEnv.VITE_SUPABASE_ANON_KEY || '',
        }));
      });

      // 100+ language transcription via Groq Whisper Large v3 Turbo (with ElevenLabs Scribe fallback)
      server.middlewares.use('/api/selftape-transcribe', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        try {
          const parsedUrl = new URL(request.originalUrl || request.url || '', 'http://127.0.0.1');
          const lang = (parsedUrl.searchParams.get('language') || '').trim();
          const mimeType = request.headers['content-type'] || 'video/webm';
          const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('wav') ? 'wav' : mimeType.includes('mpeg') ? 'mp3' : 'webm';

          // Collect raw binary body (up to 25MB limit for Whisper)
          const chunks = [];
          let totalBytes = 0;
          for await (const chunk of request) {
            totalBytes += chunk.length;
            if (totalBytes > 25 * 1024 * 1024) {
              response.statusCode = 413;
              response.setHeader('Content-Type', 'application/json');
              response.end(JSON.stringify({ error: 'File exceeds 25 MB limit for fast transcription.' }));
              return;
            }
            chunks.push(chunk);
          }
          const audioBuffer = Buffer.concat(chunks);
          if (!audioBuffer.length) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Empty audio payload.' }));
            return;
          }

          const groqKeys = [rootEnv.GROQ_API_KEY, rootEnv.GROQ_API_KEY_2, rootEnv.GROQ_API_KEY_3].filter(Boolean);
          let lastError = null;

          // 1. Primary: Groq Whisper Large v3 Turbo (99+ languages, ~10x faster than realtime, generous free tier)
          for (const gKey of groqKeys) {
            try {
              const form = new FormData();
              form.append('file', new Blob([audioBuffer], { type: mimeType }), `take.${ext}`);
              form.append('model', 'whisper-large-v3-turbo');
              form.append('response_format', 'verbose_json');
              if (lang) form.append('language', lang);

              const gRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
                method: 'POST',
                headers: { Authorization: `Bearer ${gKey}` },
                body: form,
              });
              const gJson = await gRes.json();
              if (!gRes.ok) throw new Error(gJson?.error?.message || `Groq HTTP ${gRes.status}`);

              response.statusCode = 200;
              response.setHeader('Content-Type', 'application/json');
              response.end(JSON.stringify({
                engine: 'groq-whisper-v3-turbo',
                text: gJson.text || '',
                language: gJson.language || lang || 'auto',
                duration: gJson.duration || null,
                segments: (gJson.segments || []).map((s) => ({
                  start: Number(s.start) || 0,
                  end: Number(s.end) || 0,
                  text: String(s.text || '').trim(),
                })),
              }));
              return;
            } catch (err) {
              lastError = err;
            }
          }

          // 2. Fallback: ElevenLabs Scribe v1 (99+ languages)
          if (rootEnv.ELEVENLABS_API_KEY) {
            const form = new FormData();
            form.append('file', new Blob([audioBuffer], { type: mimeType }), `take.${ext}`);
            form.append('model_id', 'scribe_v1');
            if (lang) form.append('language_code', lang);

            const elRes = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
              method: 'POST',
              headers: { 'xi-api-key': rootEnv.ELEVENLABS_API_KEY },
              body: form,
            });
            const elJson = await elRes.json();
            if (!elRes.ok) throw new Error(elJson?.detail?.message || `ElevenLabs Scribe HTTP ${elRes.status}`);

            const words = elJson.words || [];
            const segments = [];
            for (let i = 0; i < words.length; i += 10) {
              const slice = words.slice(i, i + 10);
              segments.push({
                start: Number(slice[0]?.start) || 0,
                end: Number(slice[slice.length - 1]?.end) || 0,
                text: slice.map((w) => w.text || '').join(' ').trim(),
              });
            }

            response.statusCode = 200;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({
              engine: 'elevenlabs-scribe-v1',
              text: elJson.text || '',
              language: elJson.language_code || lang || 'auto',
              duration: null,
              segments,
            }));
            return;
          }

          throw lastError || new Error('No transcription API key configured (GROQ_API_KEY or ELEVENLABS_API_KEY).');
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: error.message || 'Transcription failed.' }));
        }
      });

      // Cohere v2 structured script parser (PDF/text -> characters + editable blocks)
      server.middlewares.use('/api/selftape-parse', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        const key = rootEnv.COHERE_API_KEY;
        if (!key) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: 'COHERE_API_KEY is not configured in .env.local.' }));
          return;
        }
        try {
          const body = await readRequestBody(request);
          const { text } = JSON.parse(body || '{}');
          const cleanText = String(text || '').trim().slice(0, 28000);
          if (!cleanText) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Script text is empty.' }));
            return;
          }

          const model = rootEnv.COHERE_CHAT_MODEL || 'command-r-08-2024';
          const coRes = await fetch('https://api.cohere.com/v2/chat', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model,
              temperature: 0.1,
              messages: [
                {
                  role: 'system',
                  content:
                    'You are a screenplay parser. Extract the script into STRICT JSON ONLY (no markdown fences, no commentary). Schema: {"title":"string or null","characters":["NAME"],"blocks":[{"type":"heading"|"action"|"dialogue","character":"NAME or null","parenthetical":"(note) or null","text":"exact line text"}]}. Keep character names UPPERCASE and consistent across aliases. Preserve dialogue wording verbatim. Strip page numbers, watermarks, and headers like "CONTINUED".',
                },
                {
                  role: 'user',
                  content: `Parse this audition script / PDF text into the JSON schema:\n\n${cleanText}`,
                },
              ],
            }),
          });

          const coJson = await coRes.json();
          if (!coRes.ok) {
            throw new Error(coJson?.message || coJson?.error || `Cohere HTTP ${coRes.status}`);
          }

          const rawContent = (coJson?.message?.content || [])
            .map((c) => c.text || '')
            .join('')
            .trim();
          const stripped = rawContent.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
          const firstBrace = stripped.indexOf('{');
          const lastBrace = stripped.lastIndexOf('}');
          if (firstBrace < 0 || lastBrace <= firstBrace) {
            throw new Error('Cohere returned non-JSON output.');
          }
          const parsed = JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
          const blocks = (Array.isArray(parsed.blocks) ? parsed.blocks : [])
            .filter((b) => b && b.text)
            .map((b, i) => ({
              id: `ai-${i}`,
              type: b.type === 'heading' || b.type === 'action' ? b.type : 'dialogue',
              character: b.character ? String(b.character).trim().toUpperCase() : null,
              parenthetical: b.parenthetical ? String(b.parenthetical).trim() : null,
              text: String(b.text).trim(),
            }));

          const counts = new Map();
          for (const b of blocks) {
            if (b.type === 'dialogue' && b.character) {
              counts.set(b.character, (counts.get(b.character) || 0) + 1);
            }
          }
          const characters = Array.from(counts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([name, count]) => ({ name, count }));

          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({
            title: parsed.title || null,
            characters,
            blocks,
          }));
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: error.message || 'Cohere parsing failed.' }));
        }
      });

      // ElevenLabs voices list (cached 10 minutes in memory)
      server.middlewares.use('/api/selftape-voices', async (request, response) => {
        if (request.method !== 'GET') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        const key = rootEnv.ELEVENLABS_API_KEY;
        if (!key) {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ voices: [], error: 'ELEVENLABS_API_KEY not configured' }));
          return;
        }
        try {
          if (cachedVoices && Date.now() - cachedVoicesAt < 10 * 60 * 1000) {
            response.statusCode = 200;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ voices: cachedVoices }));
            return;
          }
          const elRes = await fetch('https://api.elevenlabs.io/v1/voices', {
            headers: { 'xi-api-key': key },
          });
          const elJson = await elRes.json();
          if (!elRes.ok) throw new Error(elJson?.detail?.message || `ElevenLabs HTTP ${elRes.status}`);
          cachedVoices = (elJson.voices || []).map((v) => ({
            id: v.voice_id,
            name: v.name,
            category: v.category || 'premade',
            accent: v.labels?.accent || '',
            gender: v.labels?.gender || '',
            description: v.labels?.description || '',
            previewUrl: v.preview_url || '',
          }));
          cachedVoicesAt = Date.now();
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ voices: cachedVoices }));
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ voices: [], error: error.message }));
        }
      });

      // ElevenLabs TTS proxy (fast low-cost eleven_flash_v2_5 with multilingual fallback)
      server.middlewares.use('/api/selftape-tts', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        const key = rootEnv.ELEVENLABS_API_KEY;
        if (!key) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: 'ELEVENLABS_API_KEY not configured.' }));
          return;
        }
        try {
          const body = await readRequestBody(request);
          const { text, voiceId, speed = 1.0, stability = 0.45, style = 0.35 } = JSON.parse(body || '{}');
          const cleanText = String(text || '').trim().slice(0, 1200);
          if (!cleanText || !voiceId) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Missing text or voiceId.' }));
            return;
          }

          const clampedSpeed = Math.max(0.7, Math.min(1.2, Number(speed) || 1.0));
          const clampedStability = Math.max(0.15, Math.min(0.95, Number(stability) || 0.45));
          const clampedStyle = Math.max(0.0, Math.min(1.0, Number(style) || 0.35));
          const callEl = async (modelId) =>
            fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
              method: 'POST',
              headers: {
                'xi-api-key': key,
                'Content-Type': 'application/json',
                Accept: 'audio/mpeg',
              },
              body: JSON.stringify({
                text: cleanText,
                model_id: modelId,
                voice_settings: {
                  stability: clampedStability,
                  similarity_boost: 0.78,
                  style: clampedStyle,
                  use_speaker_boost: true,
                  speed: clampedSpeed,
                },
              }),
            });

          let elRes = await callEl('eleven_flash_v2_5');
          if (!elRes.ok) {
            elRes = await callEl('eleven_multilingual_v2');
          }
          if (!elRes.ok) {
            const errTxt = await elRes.text();
            throw new Error(`ElevenLabs HTTP ${elRes.status}: ${errTxt.slice(0, 200)}`);
          }
          const arrayBuf = await elRes.arrayBuffer();
          response.statusCode = 200;
          response.setHeader('Content-Type', 'audio/mpeg');
          response.setHeader('Cache-Control', 'public, max-age=86400');
          response.end(Buffer.from(arrayBuf));
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: error.message || 'ElevenLabs TTS failed.' }));
        }
      });

      // SetSnitch-style AI Script Breakdown + Shot List (Cohere v2)
      server.middlewares.use('/api/selftape-breakdown', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        const key = rootEnv.COHERE_API_KEY;
        if (!key) {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ scenes: null, engine: 'local-fallback', error: 'COHERE_API_KEY not configured' }));
          return;
        }
        try {
          const body = await readRequestBody(request);
          const { text } = JSON.parse(body || '{}');
          const cleanText = String(text || '').trim().slice(0, 24000);
          if (!cleanText) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Script text is empty.' }));
            return;
          }

          const model = rootEnv.COHERE_CHAT_MODEL || 'command-r-08-2024';
          const coRes = await fetch('https://api.cohere.com/v2/chat', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model,
              temperature: 0.15,
              messages: [
                {
                  role: 'system',
                  content:
                    'You are a film 1st AD and storyboard artist. Return STRICT JSON ONLY (no markdown fences). Schema: {"scenes":[{"number":1,"heading":"INT. LOCATION - DAY","intExt":"INT","location":"LOCATION","timeOfDay":"DAY","summary":"1 sentence","elements":{"cast":["NAME"],"props":["Prop"],"wardrobe":["Item"],"vehicles":["Vehicle"],"sfx":["Effect"],"locations":["Location"]},"shots":[{"shotNumber":"1A","shotType":"WS|MS|MCU|CU|OTS|ECU","lens":"24mm|35mm|50mm|85mm","cameraMove":"short move","character":"NAME or null","dialogue":"short quote or empty","action":"visual beat","emotion":"neutral|quiet|warm|sad|angry|fearful|excited|sarcastic","visualPrompt":"anonymized short visual description with NO real people or character names, describing framing, setting, lighting and mood"}]}]}. Limit to 8 shots per scene.',
                },
                {
                  role: 'user',
                  content: `Break down this script into scenes, trade production elements, and storyboard shot beats:\n\n${cleanText}`,
                },
              ],
            }),
          });

          const coJson = await coRes.json();
          if (!coRes.ok) throw new Error(coJson?.message || `Cohere HTTP ${coRes.status}`);

          const rawContent = (coJson?.message?.content || []).map((c) => c.text || '').join('').trim();
          const stripped = rawContent.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
          const firstBrace = stripped.indexOf('{');
          const lastBrace = stripped.lastIndexOf('}');
          if (firstBrace < 0 || lastBrace <= firstBrace) {
            throw new Error('Cohere returned non-JSON breakdown.');
          }
          const parsed = JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
          const scenes = (Array.isArray(parsed.scenes) ? parsed.scenes : []).map((sc, sIdx) => ({
            id: `ai-sc-${sIdx + 1}`,
            number: Number(sc.number) || sIdx + 1,
            heading: String(sc.heading || `SCENE ${sIdx + 1}`),
            intExt: String(sc.intExt || 'INT').toUpperCase(),
            location: String(sc.location || 'LOCATION'),
            timeOfDay: String(sc.timeOfDay || 'DAY').toUpperCase(),
            summary: String(sc.summary || ''),
            elements: {
              cast: Array.isArray(sc.elements?.cast) ? sc.elements.cast : [],
              props: Array.isArray(sc.elements?.props) ? sc.elements.props : [],
              wardrobe: Array.isArray(sc.elements?.wardrobe) ? sc.elements.wardrobe : [],
              vehicles: Array.isArray(sc.elements?.vehicles) ? sc.elements.vehicles : [],
              sfx: Array.isArray(sc.elements?.sfx) ? sc.elements.sfx : [],
              locations: Array.isArray(sc.elements?.locations) ? sc.elements.locations : [],
            },
            shots: (Array.isArray(sc.shots) ? sc.shots : []).map((sh, i) => ({
              id: `ai-sc-${sIdx + 1}-sh-${i + 1}`,
              shotNumber: String(sh.shotNumber || `${sIdx + 1}${String.fromCharCode(65 + i)}`),
              shotType: String(sh.shotType || 'MS').toUpperCase(),
              lens: String(sh.lens || '50mm'),
              cameraMove: String(sh.cameraMove || 'Locked Frame'),
              character: sh.character ? String(sh.character).toUpperCase() : null,
              dialogue: String(sh.dialogue || ''),
              action: String(sh.action || ''),
              emotion: String(sh.emotion || 'neutral').toLowerCase(),
              visualPrompt: String(sh.visualPrompt || sh.action || ''),
              imageUrl: null,
            })),
          }));

          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ scenes, engine: 'cohere' }));
        } catch (error) {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ scenes: null, engine: 'local-fallback', error: error.message }));
        }
      });

      // SetSnitch-style Storyboard / Anime Panel Generator (Gemini Flash Image + clear quota message)
      server.middlewares.use('/api/selftape-sketch', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        try {
          const body = await readRequestBody(request);
          const { visualPrompt, styleMode = 'anime' } = JSON.parse(body || '{}');
          const styleHint = {
            sketch: 'rough black and white film director pencil storyboard sketch on off-white drafting paper, expressive charcoal shading, framing marks, no text or letters',
            anime: 'crisp Japanese anime manga panel illustration, dramatic ink linework, screentone shading, expressive cinematic composition, high contrast, no speech bubbles or text',
            comic: 'rich graphic novel comic book panel, bold ink outlines, warm amber and deep indigo noir lighting, halftone texture, no text or letters',
            lookbook: 'cinematic 35mm movie still color lookbook frame, African Nollywood cinema aesthetic, dramatic motivated lighting, shallow depth of field, no text or letters',
          }[styleMode] || 'clean film storyboard sketch, no text';

          const prompt = `${styleHint}. ${String(visualPrompt || '').slice(0, 260)}.`;
          const geminiKeys = [
            rootEnv.GEMINI_API_KEY, rootEnv.GEMINI_API_KEY_2, rootEnv.GEMINI_API_KEY_3,
            rootEnv.GEMINI_API_KEY_4, rootEnv.GEMINI_API_KEY_5, rootEnv.GEMINI_API_KEY_6, rootEnv.GEMINI_API_KEY_7,
          ].filter(Boolean);

          let lastStatus = 0;
          let lastErr = '';
          for (const model of ['gemini-2.5-flash-image', 'gemini-3.1-flash-lite-image']) {
            for (const gKey of geminiKeys) {
              try {
                const gRes = await fetch(
                  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(gKey)}`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      contents: [{ parts: [{ text: prompt }] }],
                      generationConfig: { responseModalities: ['IMAGE'] },
                    }),
                  }
                );
                const gJson = await gRes.json();
                if (gRes.ok) {
                  const imgPart = (gJson?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data);
                  if (imgPart) {
                    const mime = imgPart.inlineData.mimeType || 'image/png';
                    response.statusCode = 200;
                    response.setHeader('Content-Type', 'application/json');
                    response.end(JSON.stringify({ imageUrl: `data:${mime};base64,${imgPart.inlineData.data}`, engine: model }));
                    return;
                  }
                } else {
                  lastStatus = gRes.status;
                  lastErr = String(gJson?.error?.message || '').slice(0, 140);
                }
              } catch (e) {
                lastErr = e.message;
              }
            }
          }

          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          const msg = lastStatus === 402 || lastStatus === 429
            ? 'Gemini image credits/quota are depleted — top up AI Studio billing (or add OPENAI_API_KEY) to paint real AI artwork. Showing instant illustrated panel.'
            : (lastErr || 'AI image generation unavailable — showing instant illustrated panel.');
          response.end(JSON.stringify({ imageUrl: null, engine: 'svg-fallback', status: lastStatus, message: msg }));
        } catch (error) {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ imageUrl: null, engine: 'svg-fallback', message: error.message }));
        }
      });

      server.middlewares.use('/api/fetch-youtube', async (request, response) => {
        if (request.method === 'GET') {
          const raw = request.originalUrl || request.url || '';
          const parsed = new URL(raw, 'http://127.0.0.1');
          const jobId = parsed.searchParams.get('jobId');
          const job = jobId ? youtubeJobs.get(jobId) : null;
          if (!job) {
            response.statusCode = 404;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Job not found.' }));
            return;
          }
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(publicJob(job)));
          return;
        }

        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }

        try {
          const body = await readRequestBody(request);
          const { url } = JSON.parse(body || '{}');
          if (!url || !isYouTubeUrl(url)) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Provide a valid YouTube URL.' }));
            return;
          }

          const jobId = randomBytes(8).toString('hex');
          const job = {
            id: jobId,
            stage: 'queued',
            percent: 0,
            message: 'Queued…',
            done: false,
            error: null,
            result: null,
            title: null,
          };
          youtubeJobs.set(jobId, job);
          runYoutubeJob(job, url);

          response.statusCode = 202;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(publicJob(job)));
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({
            error: error.message || 'Failed to start YouTube fetch.',
          }));
        }
      });

      server.middlewares.use('/api/clear-temp-clip', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        try {
          const body = await readRequestBody(request);
          const { path: relativePath } = JSON.parse(body || '{}');
          if (!relativePath || !String(relativePath).startsWith('output/temp-clips/')) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Only temp-clips paths can be cleared.' }));
            return;
          }
          const filePath = join(root, relativePath);
          if (existsSync(filePath)) unlinkSync(filePath);
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ ok: true }));
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: error.message }));
        }
      });

      // Serve temp clips + uploads from /output/* during development
      server.middlewares.use((request, response, next) => {
        const urlPath = (request.url || '').split('?')[0];
        if (!urlPath.startsWith('/output/')) {
          next();
          return;
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          next();
          return;
        }
        const relative = decodeURIComponent(urlPath.replace(/^\/output\//, ''));
        if (!relative || relative.includes('..')) {
          response.statusCode = 400;
          response.end('Invalid path');
          return;
        }
        const filePath = join(outputDir, relative);
        if (!existsSync(filePath) || !filePath.startsWith(outputDir)) {
          response.statusCode = 404;
          response.end('Not found');
          return;
        }
        const lower = filePath.toLowerCase();
        const type = lower.endsWith('.mp4') ? 'video/mp4'
          : lower.endsWith('.webm') ? 'video/webm'
          : lower.endsWith('.mov') ? 'video/quicktime'
          : lower.endsWith('.m4v') ? 'video/x-m4v'
          : lower.endsWith('.png') ? 'image/png'
          : lower.endsWith('.jpg') || lower.endsWith('.jpeg') ? 'image/jpeg'
          : 'application/octet-stream';
        response.statusCode = 200;
        response.setHeader('Content-Type', type);
        createReadStream(filePath).pipe(response);
      });

      server.middlewares.use('/api/list-assets', (request, response) => {
        if (request.method !== 'GET') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }
        const videoExtensions = ['.mp4', '.mov', '.m4v', '.webm'];
        const audioExtensions = ['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac'];
        const files = existsSync(uploadDir) ? readdirSync(uploadDir) : [];
        const items = files.map((name) => {
          const lower = name.toLowerCase();
          let kind = 'image';
          if (videoExtensions.some((ext) => lower.endsWith(ext))) kind = 'video';
          else if (audioExtensions.some((ext) => lower.endsWith(ext))) kind = 'audio';
          return { name, path: `output/uploaded-assets/${name}`, kind };
        });
        response.statusCode = 200;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify(items));
      });

      server.middlewares.use('/api/save-asset', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }

        try {
          const body = await readRequestBody(request);
          const { dataUrl, filename } = JSON.parse(body || '{}');
          if (!dataUrl || !dataUrl.startsWith('data:')) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Missing or invalid dataUrl' }));
            return;
          }

          const commaIndex = dataUrl.indexOf(',');
          if (commaIndex < 0) {
            response.statusCode = 400;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'Malformed data URL' }));
            return;
          }

          const metadata = dataUrl.substring(0, commaIndex);
          const payload = dataUrl.substring(commaIndex + 1);
          const isBase64 = metadata.includes(';base64');
          const buffer = isBase64
            ? Buffer.from(payload, 'base64')
            : Buffer.from(decodeURIComponent(payload), 'utf-8');

          // Determine extension from MIME type or filename
          let ext = '.bin';
          const mimeMatch = metadata.match(/data:([^;,]+)/);
          if (mimeMatch) {
            const mime = mimeMatch[1];
            const mimeExtMap = {
              'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif',
              'image/webp': '.webp', 'video/mp4': '.mp4', 'video/quicktime': '.mov',
              'video/webm': '.webm', 'video/x-m4v': '.m4v',
              'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav',
              'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'audio/aac': '.aac', 'audio/flac': '.flac',
            };
            ext = mimeExtMap[mime] || ext;
          }
          if (filename) {
            const dotIndex = filename.lastIndexOf('.');
            if (dotIndex > 0) ext = filename.substring(dotIndex);
          }

          const { createHash } = await import('node:crypto');
          const hash = createHash('md5').update(buffer).digest('hex').substring(0, 12);
          const safeName = `uploaded-${hash}${ext}`;
          const filePath = join(uploadDir, safeName);

          const { writeFileSync: writeSync } = await import('node:fs');
          writeSync(filePath, buffer);

          const relativePath = `output/uploaded-assets/${safeName}`;
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ path: relativePath }));
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: error.message }));
        }
      });

      server.middlewares.use('/api/render', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }

        try {
          const body = await readRequestBody(request);
          const config = JSON.parse(body || '{}');
          const safeOutputName = basename(config.outputName || 'muvidb-reel.mp4');
          config.outputName = safeOutputName;
          config.coverName = basename(config.coverName || 'cover.png');
          const configPath = join(outputDir, 'render-request-' + Date.now() + '.json');
          writeFileSync(configPath, JSON.stringify(config, null, 2));

          const child = spawn('swift', ['render.swift', configPath], { cwd: root });
          let stderr = '';
          child.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
          });
          child.on('error', (error) => {
            response.statusCode = 500;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: error.message }));
          });
          child.on('close', (code) => {
            if (code !== 0) {
              response.statusCode = 500;
              response.setHeader('Content-Type', 'application/json');
              response.end(JSON.stringify({ error: stderr || ('Swift render failed with code ' + code) }));
              return;
            }

            const videoPath = join(outputDir, safeOutputName);
            if (!existsSync(videoPath)) {
              response.statusCode = 500;
              response.setHeader('Content-Type', 'application/json');
              response.end(JSON.stringify({ error: 'Rendered MP4 was not found.' }));
              return;
            }

            response.statusCode = 200;
            response.setHeader('Content-Type', 'video/mp4');
            response.setHeader('Content-Disposition', 'attachment; filename="' + safeOutputName + '"');
            createReadStream(videoPath).pipe(response);
          });
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: error.message }));
        }
      });
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), renderPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
  },
  preview: {
    host: '127.0.0.1',
    port: 4174,
  },
});
