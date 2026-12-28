import dns from 'node:dns/promises';
import net from 'node:net';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabase } from './supabase.js';

export interface ImportedSocialLink {
  platform: string;
  label: string;
  url: string;
}

export interface ImportedCustomLink {
  title: string;
  url: string;
  platform: string | null;
}

export interface BioLinkImportResult {
  source: 'linktree' | 'html' | 'pasted';
  sourceUrl: string | null;
  profile: {
    name: string | null;
    bio: string | null;
    avatarUrl: string | null;
  };
  socials: ImportedSocialLink[];
  reel: { title: string; url: string } | null;
  contact: {
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
  };
  links: ImportedCustomLink[];
  warnings: string[];
}

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 10_000;

const PLATFORM_RULES: Array<{ key: string; label: string; hosts: string[] }> = [
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com', 'instagr.am'] },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'] },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'] },
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com', 'fb.me'] },
  { key: 'snapchat', label: 'Snapchat', hosts: ['snapchat.com'] },
  { key: 'threads', label: 'Threads', hosts: ['threads.net', 'threads.com'] },
  { key: 'linkedin', label: 'LinkedIn', hosts: ['linkedin.com', 'lnkd.in'] },
  { key: 'whatsapp', label: 'WhatsApp', hosts: ['whatsapp.com', 'wa.me', 'chat.whatsapp.com'] },
  { key: 'telegram', label: 'Telegram', hosts: ['t.me', 'telegram.me', 'telegram.org'] },
  { key: 'spotify', label: 'Spotify', hosts: ['spotify.com', 'open.spotify.com'] },
  { key: 'applemusic', label: 'Apple Music', hosts: ['music.apple.com'] },
  { key: 'imdb', label: 'IMDb', hosts: ['imdb.com'] },
  { key: 'vimeo', label: 'Vimeo', hosts: ['vimeo.com'] },
  { key: 'substack', label: 'Substack', hosts: ['substack.com'] },
  { key: 'letterboxd', label: 'Letterboxd', hosts: ['letterboxd.com'] },
];

const CORE_SOCIAL_KEYS = new Set([
  'instagram',
  'tiktok',
  'youtube',
  'x',
  'facebook',
  'snapchat',
  'threads',
  'linkedin',
  'telegram',
]);

const SKIP_HOST_SUFFIXES = [
  'linktr.ee',
  'linktree.com',
  'beacons.ai',
  'bio.site',
  'campsite.bio',
  'cookiepedia.co.uk',
  'onetrust.com',
  'sentry.io',
  'cloudflare.com',
  'google-analytics.com',
  'googletagmanager.com',
];

const SKIP_TITLE_RE = /^(privacy( policy)?|terms( of use| & conditions| and conditions)?|cookie( preferences| policy| notice)?|report( this page| abuse)?|sign up|create your own|join .+ on linktree|log ?in|learn more)$/i;
const REEL_RE = /\b(show\s*reel|demo\s*reel|acting\s*reel|director'?s?\s*reel|sizzle\s*reel|reel|trailer|teaser)\b/i;

const LINKTREE_SOCIAL_TYPE_MAP: Record<string, string> = {
  INSTAGRAM: 'instagram',
  TIKTOK: 'tiktok',
  YOUTUBE: 'youtube',
  TWITTER: 'x',
  X: 'x',
  FACEBOOK: 'facebook',
  LINKEDIN: 'linkedin',
  THREADS: 'threads',
  SNAPCHAT: 'snapchat',
  WHATSAPP: 'whatsapp',
  TELEGRAM: 'telegram',
  SPOTIFY: 'spotify',
  APPLE_MUSIC: 'applemusic',
  EMAIL: 'email',
  PHONE: 'phone',
};

function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '));
}

function normalizeUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  if (/^(mailto|tel):/i.test(trimmed)) return trimmed;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function hostMatches(hostname: string, target: string): boolean {
  const h = hostname.toLowerCase().replace(/^www\./, '');
  const t = target.toLowerCase().replace(/^www\./, '');
  return h === t || h.endsWith(`.${t}`);
}

export function detectLinkPlatform(url: string): { key: string; label: string } | null {
  try {
    const parsed = new URL(url);
    for (const rule of PLATFORM_RULES) {
      if (rule.hosts.some((host) => hostMatches(parsed.hostname, host))) {
        return { key: rule.key, label: rule.label };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isPrivateIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (clean === '::1' || clean === '::' || clean === '0.0.0.0') return true;
  if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) return true;
  if (clean.startsWith('::ffff:')) {
    return isPrivateIp(clean.slice('::ffff:'.length));
  }
  const family = net.isIP(clean);
  if (family !== 4) return false;
  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isDisallowedHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal'
  ) {
    return true;
  }
  if (net.isIP(h)) return isPrivateIp(h);
  return false;
}

async function assertSafeFetchUrl(rawUrl: string): Promise<URL> {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized || /^(mailto|tel):/i.test(normalized)) {
    throw new Error('Enter a valid public website or Linktree URL.');
  }
  const parsed = new URL(normalized);
  if (isDisallowedHostname(parsed.hostname)) {
    throw new Error('That address is not allowed.');
  }
  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new Error('That address resolves to a private network and cannot be fetched.');
    }
  } catch (err: any) {
    if (err?.message?.includes('private network')) throw err;
    throw new Error('Could not resolve that domain. Check the URL and try again.');
  }
  return parsed;
}

async function fetchPublicHtml(rawUrl: string): Promise<{ html: string; finalUrl: string }> {
  let current = await assertSafeFetchUrl(rawUrl);

  const fetchWithHeaders = async (url: string, headers: Record<string, string>) =>
    fetch(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers,
    });

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let resp = await fetchWithHeaders(current.toString(), {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    });

    // Some hosts (notably Linktree) respond 406 with an empty body to spoofed
    // browser headers on certain/missing profiles. Retry once with minimal
    // standard headers so we receive either the real page or a true 404.
    if (resp.status === 406) {
      resp = await fetchWithHeaders(current.toString(), {
        Accept: 'text/html',
      });
    }

    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const location = resp.headers.get('location');
      if (!location) throw new Error('Redirect target missing.');
      const next = new URL(location, current).toString();
      current = await assertSafeFetchUrl(next);
      continue;
    }

    if (resp.status === 404) {
      throw new Error('That page was not found. Double-check the URL, or use the "Paste Links" tab instead.');
    }
    if (resp.status === 406) {
      throw new Error('Could not read that link (it may not exist, be unpublished, or restrict automated reading). Double-check the URL or use the "Paste Links" tab instead.');
    }
    if (resp.status === 403 || resp.status === 429 || resp.status === 503) {
      throw new Error('That site blocked automatic reading. Use the "Paste Links" tab instead.');
    }
    if (!resp.ok) {
      throw new Error(`Could not load that page (HTTP ${resp.status}). Try the "Paste Links" tab instead.`);
    }

    const declaredLength = Number(resp.headers.get('content-length') || 0);
    if (declaredLength > MAX_HTML_BYTES) {
      throw new Error('That page is too large to import automatically.');
    }

    const contentType = resp.headers.get('content-type') || '';
    if (contentType && !/html|xml|text/i.test(contentType)) {
      throw new Error('That URL does not look like a bio link page.');
    }

    const buf = await resp.arrayBuffer();
    if (buf.byteLength > MAX_HTML_BYTES) {
      throw new Error('That page is too large to import automatically.');
    }

    return {
      html: new TextDecoder('utf-8').decode(buf),
      finalUrl: current.toString(),
    };
  }

  throw new Error('Too many redirects. Try pasting the final URL or use the "Paste Links" tab.');
}

function classifyItems(
  rawItems: Array<{ title?: string; url: string; platformHint?: string }>,
  sourceUrl: string | null
) {
  const socials: ImportedSocialLink[] = [];
  const links: ImportedCustomLink[] = [];
  const contact: BioLinkImportResult['contact'] = { email: null, phone: null, whatsapp: null };
  let reel: BioLinkImportResult['reel'] = null;

  const seenUrls = new Set<string>();
  const seenSocialPlatforms = new Set<string>();
  let sourceHost = '';
  if (sourceUrl) {
    try {
      sourceHost = new URL(sourceUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      sourceHost = '';
    }
  }

  for (const raw of rawItems) {
    const rawUrl = String(raw?.url || '').trim();
    const rawTitle = decodeHtmlEntities(String(raw?.title || '')).slice(0, 120);
    if (!rawUrl) continue;

    if (/^mailto:/i.test(rawUrl)) {
      const email = rawUrl.replace(/^mailto:/i, '').split('?')[0].trim();
      if (email && email.includes('@') && !contact.email) contact.email = email;
      continue;
    }

    if (/^tel:/i.test(rawUrl)) {
      const phone = rawUrl.replace(/^tel:/i, '').trim();
      if (phone && !contact.phone) contact.phone = phone;
      continue;
    }

    const normalized = normalizeUrl(rawUrl);
    if (!normalized || /^(mailto|tel):/i.test(normalized)) continue;

    let parsed: URL;
    try {
      parsed = new URL(normalized);
    } catch {
      continue;
    }

    const canonicalKey = normalized.replace(/\/+$/, '').toLowerCase();
    if (seenUrls.has(canonicalKey)) continue;

    // Skip links pointing back to the bio-link service itself or legal boilerplate
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (sourceHost && host === sourceHost && SKIP_HOST_SUFFIXES.some((s) => hostMatches(host, s))) {
      continue;
    }
    if (SKIP_HOST_SUFFIXES.some((s) => hostMatches(host, s)) && sIsTrackerOrSelf(host, sourceHost)) {
      continue;
    }
    if (rawTitle && SKIP_TITLE_RE.test(rawTitle)) continue;

    seenUrls.add(canonicalKey);

    const detected =
      detectLinkPlatform(normalized) ||
      (raw.platformHint
        ? PLATFORM_RULES.find((r) => r.key === raw.platformHint) || null
        : null);

    // WhatsApp links map to contact.whatsapp AND remain available in socials
    if (detected?.key === 'whatsapp') {
      if (!contact.whatsapp) contact.whatsapp = normalized;
      if (!seenSocialPlatforms.has('whatsapp')) {
        seenSocialPlatforms.add('whatsapp');
        socials.push({ platform: 'whatsapp', label: 'WhatsApp', url: normalized });
      }
      continue;
    }

    // YouTube/Vimeo video links labeled reel/showreel/trailer go to reel slot
    if (
      !reel &&
      (detected?.key === 'youtube' || detected?.key === 'vimeo') &&
      REEL_RE.test(rawTitle)
    ) {
      reel = { title: rawTitle || 'Showreel', url: normalized };
      continue;
    }

    // Core social profile links (avoid stealing deep video/article links into social profile row)
    const isProfileLike = isLikelySocialProfileUrl(parsed, detected?.key || null);
    if (detected && CORE_SOCIAL_KEYS.has(detected.key) && isProfileLike && !seenSocialPlatforms.has(detected.key)) {
      seenSocialPlatforms.add(detected.key);
      socials.push({ platform: detected.key, label: detected.label, url: normalized });
      continue;
    }

    const fallbackTitle =
      rawTitle ||
      detected?.label ||
      host.replace(/^www\./, '');

    links.push({
      title: fallbackTitle,
      url: normalized,
      platform: detected?.key || null,
    });
  }

  return { socials, reel, contact, links };
}

function sIsTrackerOrSelf(host: string, sourceHost: string): boolean {
  if (sourceHost && host === sourceHost) return true;
  return SKIP_HOST_SUFFIXES.some((s) =>
    ['cookiepedia.co.uk', 'onetrust.com', 'sentry.io', 'cloudflare.com', 'google-analytics.com', 'googletagmanager.com', 'linktree.com'].includes(s) &&
    hostMatches(host, s)
  );
}

function isLikelySocialProfileUrl(url: URL, platformKey: string | null): boolean {
  if (!platformKey) return false;
  const path = url.pathname.replace(/\/+$/, '');
  if (!path || path === '/') return true;
  if (platformKey === 'youtube') {
    if (/^\/(watch|shorts|playlist|embed|live)/i.test(path)) return false;
    return true;
  }
  if (platformKey === 'instagram') {
    if (/^\/(p|reel|reels|tv|stories|explore)\//i.test(path)) return false;
    return true;
  }
  if (platformKey === 'x') {
    if (/\/status\//i.test(path)) return false;
    return true;
  }
  if (platformKey === 'tiktok') {
    if (/\/video\//i.test(path)) return false;
    return true;
  }
  return true;
}

function readMetaContent(html: string, names: string[]): string | null {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i');
    const m1 = html.match(re1);
    if (m1?.[1]) return decodeHtmlEntities(m1[1]);
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i');
    const m2 = html.match(re2);
    if (m2?.[1]) return decodeHtmlEntities(m2[1]);
  }
  return null;
}

function parseLinktreeNextData(html: string, sourceUrl: string): BioLinkImportResult | null {
  const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return null;

  let json: any;
  try {
    json = JSON.parse(match[1]);
  } catch {
    return null;
  }

  const pageProps = json?.props?.pageProps || {};
  const account = pageProps.account || pageProps;
  const rawLinks = Array.isArray(pageProps.links)
    ? pageProps.links
    : Array.isArray(account?.links)
      ? account.links
      : [];
  const rawSocials = Array.isArray(pageProps.socialLinks)
    ? pageProps.socialLinks
    : Array.isArray(account?.socialLinks)
      ? account.socialLinks
      : [];

  if (!rawLinks.length && !rawSocials.length && !account?.pageTitle && !account?.username) {
    return null;
  }

  const items: Array<{ title?: string; url: string; platformHint?: string }> = [];

  for (const s of rawSocials) {
    const url = typeof s?.url === 'string' ? s.url : '';
    if (!url) continue;
    const typeKey = String(s?.type || '').toUpperCase();
    const mapped = LINKTREE_SOCIAL_TYPE_MAP[typeKey];
    items.push({
      title: mapped || s?.type || '',
      url,
      platformHint: mapped && mapped !== 'email' && mapped !== 'phone' ? mapped : undefined,
    });
  }

  for (const l of rawLinks) {
    if (!l || l.active === false || l.isActive === false) continue;
    if (String(l.type || '').toUpperCase() === 'HEADER') continue;
    const url = typeof l.url === 'string' ? l.url : '';
    if (!url) continue;
    items.push({
      title: typeof l.title === 'string' ? l.title : '',
      url,
    });
  }

  const { socials, reel, contact, links } = classifyItems(items, sourceUrl);

  const name = decodeHtmlEntities(
    account?.pageTitle || account?.username || readMetaContent(html, ['og:title']) || ''
  ) || null;
  const bio = decodeHtmlEntities(
    account?.description || readMetaContent(html, ['og:description', 'description']) || ''
  ) || null;
  const avatarUrl = normalizeUrl(
    account?.profilePictureUrl || readMetaContent(html, ['og:image', 'twitter:image']) || ''
  );

  return {
    source: 'linktree',
    sourceUrl,
    profile: { name, bio, avatarUrl },
    socials,
    reel,
    contact,
    links,
    warnings: [],
  };
}

export function parseBioLinkHtml(html: string, sourceUrl: string): BioLinkImportResult {
  const linktree = parseLinktreeNextData(html, sourceUrl);
  if (linktree && (linktree.links.length || linktree.socials.length || linktree.reel || linktree.contact.email)) {
    return linktree;
  }

  const anchorItems: Array<{ title?: string; url: string }> = [];
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    const href = decodeHtmlEntities(m[1]);
    if (!href || href.startsWith('#')) continue;
    let resolved = href;
    if (!/^(https?:|mailto:|tel:)/i.test(href)) {
      try {
        resolved = new URL(href, sourceUrl).toString();
      } catch {
        continue;
      }
    }
    const label = stripTags(m[2]);
    anchorItems.push({ title: label, url: resolved });
    if (anchorItems.length >= 120) break;
  }

  const { socials, reel, contact, links } = classifyItems(anchorItems, sourceUrl);

  const ogTitle = readMetaContent(html, ['og:title', 'twitter:title']);
  const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const name = decodeHtmlEntities(ogTitle || (titleTagMatch?.[1] ? stripTags(titleTagMatch[1]) : '')) || null;
  const bio = readMetaContent(html, ['og:description', 'description', 'twitter:description']);
  const avatarRaw = readMetaContent(html, ['og:image', 'twitter:image']);
  const avatarUrl = avatarRaw && !/^(mailto|tel):/i.test(avatarRaw) ? normalizeUrl(avatarRaw) : null;

  const warnings: string[] = [];
  if (!socials.length && !links.length && !reel && !contact.email && !contact.phone) {
    warnings.push('No public links were found automatically. Try the "Paste Links" tab instead.');
  }

  return {
    source: 'html',
    sourceUrl,
    profile: { name, bio, avatarUrl },
    socials,
    reel,
    contact,
    links,
    warnings,
  };
}

export function parsePastedLinksText(text: string): BioLinkImportResult {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 120);

  const items: Array<{ title?: string; url: string }> = [];

  for (const line of lines) {
    // Markdown link: [Title](https://...)
    const md = line.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|tel:[^\s)]+)\)/i);
    if (md) {
      items.push({ title: md[1].trim(), url: md[2].trim() });
      continue;
    }

    // Bare email address on a line (e.g. "booking@example.com" or "Booking: booking@example.com")
    const bareEmailMatch = line.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    if (bareEmailMatch && !/https?:\/\//i.test(line) && !/^mailto:/i.test(line)) {
      items.push({ title: 'Email', url: `mailto:${bareEmailMatch[1]}` });
      continue;
    }

    // Prefer full URL / mailto / tel first, then domain-with-TLD + optional path
    const urlMatch =
      line.match(/(https?:\/\/\S+|mailto:\S+|tel:\S+)/i) ||
      line.match(/((?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*)/i);
    if (!urlMatch) continue;
    const rawUrl = urlMatch[1].replace(/[),.;]+$/, '');
    const titlePart = line
      .replace(urlMatch[0], '')
      .replace(/^[\s\-–—|:•·*]+|[\s\-–—|:•·*]+$/g, '')
      .trim();

    items.push({ title: titlePart, url: rawUrl });
  }

  const { socials, reel, contact, links } = classifyItems(items, null);
  const warnings: string[] = [];
  if (!socials.length && !links.length && !reel && !contact.email && !contact.phone) {
    warnings.push('No valid links detected. Paste one link per line (e.g. "My Reel - https://youtu.be/...").');
  }

  return {
    source: 'pasted',
    sourceUrl: null,
    profile: { name: null, bio: null, avatarUrl: null },
    socials,
    reel,
    contact,
    links,
    warnings,
  };
}

export async function handleBioLinkImport(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Sign in to import your bio links.' });
  }

  const supabase = getSupabase();
  const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !user) {
    return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
  }

  const body = (req.body || {}) as { url?: string; pastedText?: string };

  if (typeof body.pastedText === 'string' && body.pastedText.trim()) {
    return res.status(200).json(parsePastedLinksText(body.pastedText));
  }

  const rawUrl = String(body.url || '').trim();
  if (!rawUrl) {
    return res.status(400).json({ error: 'Enter a Linktree or bio link URL to import.' });
  }

  try {
    const { html, finalUrl } = await fetchPublicHtml(rawUrl);
    const parsed = parseBioLinkHtml(html, finalUrl);
    return res.status(200).json(parsed);
  } catch (err: any) {
    return res.status(422).json({
      error: err?.message || 'Could not read that page automatically. Try the "Paste Links" tab instead.',
    });
  }
}
