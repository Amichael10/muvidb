/**
 * Detect scrape-like traffic and Telegram-alert.
 * Durable counters live in scrape_ip_buckets (Supabase) so serverless
 * instances share state. Blocking is separate (ip_blocklist).
 */
import { supabase } from './supabase.js';
import { sendTelegramMessage, telegramConfigured } from './telegram.js';
import { blockIp, isIpAllowlisted, isIpBlocked } from './ip_blocklist.js';

const WINDOW_MS = 5 * 60 * 1000;
const HIT_THRESHOLD = Number(process.env.SCRAPE_ALERT_THRESHOLD || 50);
const AUTO_BLOCK_THRESHOLD = Number(process.env.SCRAPE_AUTO_BLOCK_THRESHOLD || 75);
const COOLDOWN_MS = Number(process.env.SCRAPE_ALERT_COOLDOWN_MS || 30 * 60 * 1000);

const GOOD_BOT_RE = /googlebot|google-inspectiontool|googleother|adsbot-google|google-read-aloud|storebot-google|mediapartners-google|apis-google|google-site-verification|feedfetcher-google|google-extended|google-cloudvertexbot|oai-searchbot|chatgpt-user|gptbot|claudebot|claude-web|perplexitybot|bingbot|slurp|duckduckbot|baiduspider|yandex|applebot|facebookexternalhit|twitterbot|linkedinbot|semrushbot|ahrefsbot|dotbot|whatsapp|telegrambot/i;

export function isTrustedSearchBot(ua: string): boolean {
  if (!ua) return false;
  return GOOD_BOT_RE.test(ua);
}

/**
 * Malicious, unauthorized, or aggressive dataset scrapers blocked across all IPs.
 * Includes CrolBot (cloro.dev) and malformed rotating-proxy bot signatures (e.g. `...Safari/537.36; c`).
 * Interactive AI chat assistants (e.g. Google-Extended, GPTBot/ChatGPT-User, ClaudeBot/Claude-Web, PerplexityBot)
 * are allowed to read public SSR pages instead of receiving decoy responses.
 */
export const BLOCKED_BOT_RE = /mirendilbot|mirendil\.dev|crolbot|cloro\.dev|sofyabot|sofya|elevenlabs|elevenlabscrawler|bytespider|imagesiftbot|dataforseobot|omgili|diffbot|timpibot|youbot|ccbot|petalbot|amazonbot|amzn-searchbot|Safari\/537\.36;\s*c\s*$/i;

export function isBlockedUserAgent(ua: string): boolean {
  if (!ua) return false;
  if (isTrustedSearchBot(ua)) return false;
  return BLOCKED_BOT_RE.test(ua);
}

const readHeader = (headers: any, name: string): string | undefined => {
  const raw = typeof headers?.get === 'function' ? headers.get(name) : headers?.[name];
  return Array.isArray(raw) ? raw[0] : raw;
};

export function clientIp(req: any): string {
  const headers = req?.headers;
  // Cloudflare sets the real client IP in cf-connecting-ip.
  let ip = readHeader(headers, 'cf-connecting-ip')?.trim()
    || readHeader(headers, 'x-real-ip')?.trim();
  if (!ip) {
    const forwarded = readHeader(headers, 'x-forwarded-for') ?? '';
    const hops = forwarded.split(',').map((h: string) => h.trim()).filter(Boolean);
    // On Vercel the left-most is typically the client
    ip = hops.length ? hops[0] : 'unknown';
  }
  return ip || 'unknown';
}

function windowStart(now = Date.now()) {
  return new Date(Math.floor(now / WINDOW_MS) * WINDOW_MS).toISOString();
}

export type HitKind = 'person' | 'film' | 'sitemap' | 'page' | 'api';

/**
 * Fire-and-forget from SEO / SSR / API handlers. Never throw to the request path.
 */
export function trackSeoHit(req: any, kind: HitKind, slug?: string): void {
  void recordAndMaybeAlert(req, kind, slug).catch((err) => {
    console.warn('[scrape_guard]', err?.message || err);
  });
}

/** Track an arbitrary path (SSR page or API). */
export function trackPageHit(req: any, path: string, kind: HitKind = 'page'): void {
  void recordAndMaybeAlert(req, kind, undefined, path).catch((err) => {
    console.warn('[scrape_guard]', err?.message || err);
  });
}

export async function rejectIfBlocked(req: any): Promise<boolean> {
  try {
    const ua = String(readHeader(req?.headers, 'user-agent') || '');
    // Search-engine crawlers (e.g. Googlebot) must never receive decoy or blocked responses.
    if (isTrustedSearchBot(ua)) {
      return false;
    }
    if (isBlockedUserAgent(ua)) {
      return true;
    }
    const ip = clientIp(req);
    return await isIpBlocked(ip);
  } catch {
    return false;
  }
}

async function recordAndMaybeAlert(
  req: any,
  kind: HitKind,
  slug?: string,
  explicitPath?: string,
) {
  if (!telegramConfigured()) return;

  const ua = String(readHeader(req?.headers, 'user-agent') || '');
  if (isBlockedUserAgent(ua)) return;
  if (GOOD_BOT_RE.test(ua)) return;

  const ip = clientIp(req);
  if (!ip || ip === 'unknown') return;

  // Home / trusted IPs — never count or alert
  if (await isIpAllowlisted(ip)) return;

  // Already blocked — no need to keep alerting
  if (await isIpBlocked(ip)) return;

  const path = explicitPath
    || (kind === 'sitemap'
      ? `/sitemap-${slug || 'index'}.xml`
      : kind === 'api'
        ? `/api/${slug || 'data'}`
        : `/${kind === 'person' ? 'people' : kind === 'film' ? 'films' : 'page'}/${slug || ''}`);

  const start = windowStart();

  const { data: existing } = await supabase
    .from('scrape_ip_buckets')
    .select('hits, sample_paths')
    .eq('ip', ip)
    .eq('window_start', start)
    .maybeSingle();

  const prevHits = Number(existing?.hits || 0);
  const prevPaths: string[] = Array.isArray(existing?.sample_paths) ? existing.sample_paths : [];
  const samplePaths = prevPaths.includes(path)
    ? prevPaths.slice(0, 12)
    : [...prevPaths, path].slice(-12);
  const hits = prevHits + 1;

  const { error: upsertErr } = await supabase.from('scrape_ip_buckets').upsert(
    {
      ip,
      window_start: start,
      hits,
      sample_paths: samplePaths,
      user_agent: ua.slice(0, 240) || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'ip,window_start' },
  );
  if (upsertErr) throw upsertErr;

  if (hits < HIT_THRESHOLD) return;

  // Auto-redirect high-rate scrapers to static false data without waiting for manual Telegram approval
  if (hits >= AUTO_BLOCK_THRESHOLD) {
    const blocked = await blockIp({
      ip,
      reason: `Auto-redirected to false data (${hits} hits in ~5m)`,
      blockedBy: 'auto_guard',
    });
    if (blocked.ok) {
      await sendTelegramMessage({
        text: [
          '🛡️ Auto-redirected scraper to false data',
          `IP: ${ip}`,
          `Hits: ${hits} in ~5 min (auto threshold ${AUTO_BLOCK_THRESHOLD})`,
          `Kind: ${kind}`,
          `UA: ${ua.slice(0, 240) || '(empty)'}`,
          'Serving: /archive-sample.html & /llms-sample.json',
          '',
          `Undo: /allow ${ip}`,
        ].join('\n'),
        replyMarkup: {
          inline_keyboard: [[{ text: '✅ Trust IP (undo)', callback_data: `allow:${ip}` }]],
        },
      }).catch(() => {});
    }
    return;
  }

  const { data: cool } = await supabase
    .from('scrape_alert_log')
    .select('last_alert_at')
    .eq('ip', ip)
    .maybeSingle();

  const last = cool?.last_alert_at ? new Date(cool.last_alert_at).getTime() : 0;
  if (Date.now() - last < COOLDOWN_MS) return;

  // Only fire when first crossing the threshold in this window
  if (prevHits >= HIT_THRESHOLD) return;

  const message = [
    '🚨 MuviDB scrape alert',
    `IP: ${ip}`,
    `Hits: ${hits} in ~5 min (threshold ${HIT_THRESHOLD}; auto-redirect at ${AUTO_BLOCK_THRESHOLD})`,
    `Kind: ${kind}`,
    `UA: ${ua.slice(0, 240) || '(empty)'}`,
    'Samples:',
    ...samplePaths.slice(0, 8).map((p) => `• ${p}`),
    '',
    `Redirect: /block ${ip} · Trust: /allow ${ip}`,
  ].join('\n');

  const sent = await sendTelegramMessage({
    text: message,
    replyMarkup: {
      inline_keyboard: [
        [{ text: '🎭 Redirect to False Data', callback_data: `block:${ip}` }],
      ],
    },
  });
  if (!sent.ok) {
    console.warn('[scrape_guard] telegram failed:', sent.error);
    return;
  }

  await supabase.from('scrape_alert_log').upsert({
    ip,
    last_alert_at: new Date().toISOString(),
    last_hits: hits,
    last_message: message.slice(0, 500),
  });
}

export async function recentHitsForIp(ip: string, limit = 5) {
  const key = String(ip || '').trim().toLowerCase();
  const { data } = await supabase
    .from('scrape_ip_buckets')
    .select('ip, window_start, hits, sample_paths, user_agent')
    .eq('ip', key)
    .order('window_start', { ascending: false })
    .limit(limit);
  return data || [];
}

export async function topHitters(limit = 10) {
  const since = new Date(Date.now() - WINDOW_MS * 3).toISOString();
  const { data } = await supabase
    .from('scrape_ip_buckets')
    .select('ip, window_start, hits, sample_paths, user_agent')
    .gte('window_start', since)
    .order('hits', { ascending: false })
    .limit(limit);
  return data || [];
}

export { HIT_THRESHOLD };
