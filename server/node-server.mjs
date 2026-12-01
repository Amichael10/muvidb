/**
 * Portable Node SSR server for local prod-like runs and Fly/Railway scale-out.
 *
 * Vercel still uses api/ssr.ts → api/_lib/rrHandler.ts.
 * This process serves the same react-router build for document routes.
 *
 * /api/* on Vercel remain separate serverless functions.
 * On Fly/Railway, put a reverse proxy in front OR mount those handlers later —
 * see docs/SSR_SCALE.md.
 *
 *   npm run build && npm run start:node
 */
import { createRequestHandler } from 'react-router';
import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

/** Minimal .env loader (no dependency) — does not override existing process.env. */
function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile(path.join(root, '.env'));
loadEnvFile(path.join(root, '.env.local'));
// Sibling monorepo checkout often has secrets during local smoke
loadEnvFile(path.join(root, '..', 'lumi', '.env'));

const clientDir = path.join(root, 'build', 'client');
const serverBuildPath = path.join(root, 'build', 'server', 'index.js');
const port = Number(process.env.PORT || 3000);

if (!existsSync(serverBuildPath)) {
  console.error(`Missing ${serverBuildPath}. Run: npm run build`);
  process.exit(1);
}
if (!existsSync(clientDir)) {
  console.error(`Missing ${clientDir}. Run: npm run build`);
  process.exit(1);
}

const build = await import(pathToFileURL(serverBuildPath).href);
const handler = createRequestHandler(
  build.default ?? build,
  process.env.NODE_ENV || 'production',
);

const app = express();
app.use(express.json({ limit: '4mb' }));

const API_ROUTE_HANDLERS = {
  '/api/marketplace': ['../api/_lib/marketplace_handler.ts', 'handleMarketplace'],
  '/api/content': ['../api/_lib/content_handler.ts', 'handleContent'],
  '/api/actor-claims': ['../api/_lib/actor_claims_handler.ts', 'handleActorClaims'],
  '/api/critic-studio': ['../api/_lib/critic_studio_handler.ts', 'handleCriticStudio'],
  '/api/company-claims': ['../api/_lib/company_claims_handler.ts', 'handleCompanyClaims'],
  '/api/data': ['../api/data.ts', 'default'],
  '/api/pro-intel': ['../api/pro-intel.ts', 'default'],
  '/api/ai': ['../api/ai.ts', 'default'],
  '/api/media': ['../api/media.ts', 'default'],
  '/api/person-media': ['../api/_lib/person_media_handler.ts', 'handlePersonMedia'],
  '/api/external': ['../api/_lib/external_provider_handler.ts', 'handleExternalProvider'],
  '/api/social': ['../api/social.ts', 'default'],
  '/api/whatsapp': ['../api/_lib/whatsapp_handler.ts', 'handleWhatsApp'],
  '/api/send-welcome-email': ['../api/_lib/welcome_email_handler.ts', 'handleWelcomeEmail'],
};

app.all('/api/:route', async (req, res, next) => {
  const entry = API_ROUTE_HANDLERS[`/api/${req.params.route}`];
  if (!entry) return next();
  try {
    const mod = await import(entry[0]);
    const fn = mod[entry[1]] || mod.default;
    await fn(req, res);
  } catch (err) {
    console.error(`[node-server ${req.path}]`, err);
    if (!res.headersSent) res.status(500).json({ error: err?.message || String(err) });
  }
});

app.use('/storage/v1', (req, res) => {
  const base = (process.env.VITE_SUPABASE_URL || 'https://pkenrmorywmuvnzfoylp.supabase.co').replace(/\/+$/, '');
  res.redirect(302, `${base}/storage/v1${req.url}`);
});

app.use(express.static(clientDir, { index: false, maxAge: '1h', immutable: true }));

app.use(async (req, res, next) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // Leave /api to upstream (Vercel) or a future mount — do not pretend SSR owns JSON APIs.
    if (url.pathname.startsWith('/api/')) {
      res.status(404).json({
        error: 'api_not_mounted',
        message:
          'This Node server serves SSR + static assets only. On Vercel, /api/* are separate functions. See docs/SSR_SCALE.md.',
      });
      return;
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v == null) continue;
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
      else headers.set(k, v);
    }
    const request = new Request(url, { method: req.method, headers });
    const response = await handler(request);
    res.status(response.status);
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'transfer-encoding') return;
      res.setHeader(key, value);
    });
    const buf = Buffer.from(await response.arrayBuffer());
    res.end(buf);
  } catch (err) {
    next(err);
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).send('Internal Server Error');
});

app.listen(port, () => {
  console.log(`MuviDB SSR node-server on http://127.0.0.1:${port}`);
});
