import { exaSearch, hasExaKey, type ExaSearchResult } from './exa.js';
import { fetchInstagramAccountMedia, normalizeInstagramHandle } from './instagram_person_lookup.js';
import { isOwnUrl, mirrorImageToStorage } from './image_mirror.js';
import { resolveImageTarget } from './safe_image_download.js';
import { supabase } from './supabase.js';

export type PosterSourcePlatform = 'instagram' | 'facebook' | 'tmdb' | 'imdb' | 'web' | 'existing';
export type SuggestedImageSlot = 'poster' | 'backdrop';

export interface FilmPosterCandidate {
  url: string;
  label: string;
  sourceLabel: string;
  sourcePlatform: PosterSourcePlatform;
  sourcePage: string | null;
  width: number | null;
  height: number | null;
  suggestedSlot: SuggestedImageSlot;
}

export interface FilmSocialPostMatch {
  url: string;
  title: string;
  platform: 'instagram' | 'facebook';
  snippet: string | null;
}

const TMDB_API_KEY = process.env.VITE_TMDB_API_KEY || process.env.TMDB_API_KEY || '';
const TMDB_ACCESS_TOKEN = process.env.TMDB_ACCESS_TOKEN || '';

const FIRECRAWL_KEYS = (() => {
  const raw: (string | undefined)[] = [process.env.FIRECRAWL_API_KEY];
  for (let i = 2; i <= 5; i += 1) raw.push(process.env[`FIRECRAWL_API_KEY_${i}`]);
  return [
    ...new Set(
      raw.filter(Boolean).flatMap((k) => k!.split(',')).map((k) => k.trim()).filter(Boolean),
    ),
  ];
})();

let firecrawlKeyCursor = 0;

const KNOWN_DISTRIBUTOR_IG_HANDLES: Array<{ match: RegExp; handles: string[] }> = [
  { match: /film\s*one/i, handles: ['filmoneng', 'filmonestudios'] },
  { match: /cinemax/i, handles: ['cinemaxng'] },
  { match: /genesis/i, handles: ['genesiscinemas'] },
  { match: /silverbird/i, handles: ['silverbirdfilm', 'silverbirdcinemas'] },
  { match: /inkblot/i, handles: ['inkblotpresents'] },
  { match: /anthill/i, handles: ['anthillstudios'] },
  { match: /ebonylife/i, handles: ['ebonylifefilms'] },
  { match: /nile/i, handles: ['nileentertainment'] },
  { match: /blue\s*pictures/i, handles: ['bluepicturesng'] },
  { match: /kava/i, handles: ['watchkavatv'] },
];

const JUNK_IMAGE_RE =
  /(?:favicon|logo|icon|avatar|placeholder|sprite|pixel|1x1|lookaside\.instagram\.com\/seo\/google_widget|\.svg(?:$|\?)|w58_and_h87|UY133_|UY207_|UX154_|_QL75_UX\d{2}_|_UX(?:32|45|64|90)_|w_236(?:,|\/|$)|\/images\/countdown\d*\.webp|nollywire-person-placeholder)/i;

function cleanHttpUrl(raw?: string | null): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function slugifyFilmTitle(value: string): string {
  return (
    String(value || 'film')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'film'
  );
}

/** Upgrade cropped IMDb thumbnail URLs to clean UX1000 poster variants when possible. */
export function normalizePosterCandidateUrl(raw: string): string | null {
  const clean = cleanHttpUrl(raw);
  if (!clean) return null;
  if (JUNK_IMAGE_RE.test(clean)) return null;

  // Upgrade Amazon/IMDb cropped URLs to UX1000
  if (/m\.media-amazon\.com\/images\/M\/.+?\._V1_/i.test(clean)) {
    return clean.replace(/\._V1_[^/]*?\.(jpg|jpeg|png|webp)$/i, '._V1_FMjpg_UX1000_.jpg');
  }

  return clean;
}

export function detectImagePlatform(
  imageUrl: string,
  pageUrl?: string | null,
): PosterSourcePlatform {
  const combined = `${imageUrl} ${pageUrl || ''}`.toLowerCase();
  if (combined.includes('instagram.com') || combined.includes('cdninstagram.com')) return 'instagram';
  if (combined.includes('facebook.com') || combined.includes('fbcdn.net') || combined.includes('fb.com')) {
    return 'facebook';
  }
  if (combined.includes('themoviedb.org') || combined.includes('image.tmdb.org')) return 'tmdb';
  if (combined.includes('imdb.com') || combined.includes('m.media-amazon.com')) return 'imdb';
  return 'web';
}

export function inferSuggestedSlot(
  width?: number | null,
  height?: number | null,
  hint?: string | null,
): SuggestedImageSlot {
  if (width && height && width > 0 && height > 0) {
    return width > height * 1.15 ? 'backdrop' : 'poster';
  }
  if (hint && /backdrop|banner|wide|landscape|1600x560|1280x720|1200x630/i.test(hint)) {
    return 'backdrop';
  }
  return 'poster';
}

export function formatDomainLabel(url?: string | null, fallback = 'Web'): string {
  if (!url) return fallback;
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '');
    if (host.includes('goldposter')) return 'GoldPoster';
    if (host.includes('nollywire')) return 'Nollywire';
    if (host.includes('thenollywoodreporter')) return 'Nollywood Reporter';
    if (host.includes('nollywoodreinvented')) return 'Nollywood Reinvented';
    if (host.includes('bellanaija')) return 'BellaNaija';
    if (host.includes('imdb.com') || host.includes('media-amazon')) return 'IMDb';
    if (host.includes('themoviedb') || host.includes('tmdb')) return 'TMDB';
    if (host.includes('instagram')) return 'Instagram';
    if (host.includes('facebook') || host.includes('fbcdn')) return 'Facebook';
    if (host.includes('kava') || host.includes('imgix')) return 'Kava TV';
    return host;
  } catch {
    return fallback;
  }
}

function tokenizeTitle(title: string): string[] {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'movie', 'film', 'part', 'with'].includes(w));
}

function scoreCaptionMatch(caption: string | null | undefined, tokens: string[]): number {
  if (!caption || tokens.length === 0) return 0;
  const hay = caption
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return tokens.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
}

async function firecrawlImageSearch(query: string, limit = 10): Promise<any[]> {
  if (!FIRECRAWL_KEYS.length) return [];
  for (let i = 0; i < FIRECRAWL_KEYS.length; i++) {
    const key = FIRECRAWL_KEYS[(firecrawlKeyCursor + i) % FIRECRAWL_KEYS.length];
    try {
      const res = await fetch('https://api.firecrawl.dev/v2/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          query,
          limit,
          sources: ['web', 'images'],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        firecrawlKeyCursor = (firecrawlKeyCursor + i + 1) % FIRECRAWL_KEYS.length;
        const json: any = await res.json();
        return [...(json?.data?.images || []), ...(json?.data?.web || [])];
      }
    } catch {
      // try next key
    }
  }
  return [];
}

async function tmdbFetch(path: string) {
  if (!TMDB_ACCESS_TOKEN && !TMDB_API_KEY) return null;
  const sep = path.includes('?') ? '&' : '?';
  const url = TMDB_ACCESS_TOKEN
    ? `https://api.themoviedb.org/3${path}`
    : `https://api.themoviedb.org/3${path}${sep}api_key=${encodeURIComponent(TMDB_API_KEY)}`;
  const headers: Record<string, string> = TMDB_ACCESS_TOKEN
    ? { Authorization: `Bearer ${TMDB_ACCESS_TOKEN}` }
    : {};
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchTmdbFilmImages(input: {
  tmdbId?: number | string | null;
  imdbId?: string | null;
  title: string;
  year?: number | string | null;
}): Promise<FilmPosterCandidate[]> {
  let id = input.tmdbId ? String(input.tmdbId).trim() : '';
  let mediaType: 'movie' | 'tv' = 'movie';

  if (!id && input.imdbId) {
    const found = await tmdbFetch(`/find/${encodeURIComponent(input.imdbId)}?external_source=imdb_id`);
    const m = found?.movie_results?.[0] || found?.tv_results?.[0];
    if (m?.id) {
      id = String(m.id);
      mediaType = found?.tv_results?.[0] && !found?.movie_results?.[0] ? 'tv' : 'movie';
    }
  }

  if (!id && input.title) {
    const y = input.year ? `&year=${encodeURIComponent(String(input.year))}` : '';
    const search = await tmdbFetch(`/search/movie?query=${encodeURIComponent(input.title)}${y}`);
    const first = search?.results?.[0];
    if (first?.id) id = String(first.id);
  }

  if (!id) return [];
  const data = await tmdbFetch(`/${mediaType}/${id}?append_to_response=images`);
  if (!data?.id) return [];

  const pageUrl = `https://www.themoviedb.org/${mediaType}/${data.id}`;
  const out: FilmPosterCandidate[] = [];

  for (const p of (data.images?.posters || []).slice(0, 6)) {
    if (!p?.file_path) continue;
    out.push({
      url: `https://image.tmdb.org/t/p/w780${p.file_path}`,
      label: `${data.title || data.name || input.title} Poster`,
      sourceLabel: 'TMDB Poster',
      sourcePlatform: 'tmdb',
      sourcePage: pageUrl,
      width: p.width ?? null,
      height: p.height ?? null,
      suggestedSlot: 'poster',
    });
  }
  if (data.poster_path) {
    out.unshift({
      url: `https://image.tmdb.org/t/p/w780${data.poster_path}`,
      label: `${data.title || data.name || input.title} Primary Poster`,
      sourceLabel: 'TMDB Poster',
      sourcePlatform: 'tmdb',
      sourcePage: pageUrl,
      width: null,
      height: null,
      suggestedSlot: 'poster',
    });
  }
  for (const b of (data.images?.backdrops || []).slice(0, 4)) {
    if (!b?.file_path) continue;
    out.push({
      url: `https://image.tmdb.org/t/p/w1280${b.file_path}`,
      label: `${data.title || data.name || input.title} Backdrop`,
      sourceLabel: 'TMDB Backdrop',
      sourcePlatform: 'tmdb',
      sourcePage: pageUrl,
      width: b.width ?? null,
      height: b.height ?? null,
      suggestedSlot: 'backdrop',
    });
  }
  return out;
}

export async function findFilmPostersWithExa(input: {
  filmId?: string;
  title?: string;
  year?: number | string | null;
  tmdbId?: number | string | null;
  imdbId?: string | null;
  distributor?: string | null;
  companies?: string[];
  instagramHandle?: string | null;
  customQuery?: string | null;
  existingPosterUrl?: string | null;
  existingBackdropUrl?: string | null;
}) {
  let filmRow: any = null;
  if (input.filmId) {
    const { data } = await supabase
      .from('films')
      .select('id, title, year, tmdb_id, imdb_id, distributor, poster_url, backdrop_url, slug')
      .eq('id', input.filmId)
      .maybeSingle();
    filmRow = data || null;
  }

  const title = String(input.title || filmRow?.title || '').trim();
  if (!title && !input.customQuery && !input.instagramHandle) {
    throw new Error('Film title or search query is required');
  }

  const year = input.year ?? filmRow?.year ?? null;
  const distributor = String(input.distributor || filmRow?.distributor || (input.companies || []).join(', ')).trim();
  const tmdbId = input.tmdbId ?? filmRow?.tmdb_id ?? null;
  const imdbId = input.imdbId ?? filmRow?.imdb_id ?? null;
  const searchBase = String(input.customQuery || `${title}${year ? ` ${year}` : ''}`).trim();
  const titleTokens = tokenizeTitle(title || searchBase);
  const searchEnginesUsed: string[] = [];

  // Choose up to 2 Instagram Business handles to scan alongside Exa & Firecrawl
  const igHandles: string[] = [];
  const customIg = normalizeInstagramHandle(input.instagramHandle);
  if (customIg) igHandles.push(customIg);
  for (const rule of KNOWN_DISTRIBUTOR_IG_HANDLES) {
    if (distributor && rule.match.test(distributor)) {
      for (const h of rule.handles) {
        if (!igHandles.includes(h)) igHandles.push(h);
      }
    }
  }
  const handlesToQuery = igHandles.slice(0, 2);

  const exaEnabled = hasExaKey();
  const [exaSocialRes, exaWebRes, fcRes, tmdbImages, igMediaList] = await Promise.all([
    exaEnabled
      ? exaSearch({
          query: `${searchBase} movie poster instagram facebook Nollywood`,
          numResults: 8,
          includeText: true,
          includeHighlights: false,
          maxCharacters: 600,
          imageLinks: 10,
          livecrawl: 'fallback',
        }).catch(() => null)
      : Promise.resolve(null),
    exaEnabled
      ? exaSearch({
          query: `${searchBase} official poster OR backdrop OR artwork Nollywood`,
          numResults: 8,
          includeText: true,
          includeHighlights: false,
          maxCharacters: 600,
          imageLinks: 10,
          livecrawl: 'fallback',
        }).catch(() => null)
      : Promise.resolve(null),
    firecrawlImageSearch(`${searchBase} poster instagram OR facebook Nollywood`, 12).catch(() => []),
    fetchTmdbFilmImages({ tmdbId, imdbId, title, year }).catch(() => []),
    Promise.all(handlesToQuery.map((h) => fetchInstagramAccountMedia(h, 20).catch(() => null))),
  ]);

  const exaAll: ExaSearchResult[] = [...(exaSocialRes?.results || []), ...(exaWebRes?.results || [])];
  if (exaAll.length > 0) searchEnginesUsed.push('Exa Neural Search');
  if (fcRes.length > 0) searchEnginesUsed.push('Firecrawl Images');
  if (tmdbImages.length > 0) searchEnginesUsed.push('TMDB Images');
  if (igMediaList.some((m) => Boolean(m?.photos?.length))) searchEnginesUsed.push('Instagram Graph API');

  const seenUrls = new Set<string>();
  const candidates: FilmPosterCandidate[] = [];
  const socialPostsMap = new Map<string, FilmSocialPostMatch>();

  const registerSocialPost = (url: string, postTitle: string, snippet?: string | null) => {
    const clean = cleanHttpUrl(url);
    if (!clean) return;
    if (/instagram\.com\/(?:p|reel|tv|[^/]+)/i.test(clean) && !socialPostsMap.has(clean)) {
      socialPostsMap.set(clean, { url: clean, title: postTitle || clean, platform: 'instagram', snippet: snippet || null });
    } else if (/facebook\.com\/|fb\.com\//i.test(clean) && !socialPostsMap.has(clean)) {
      socialPostsMap.set(clean, { url: clean, title: postTitle || clean, platform: 'facebook', snippet: snippet || null });
    }
  };

  const addCandidate = (rawUrl: string | null | undefined, meta: Omit<FilmPosterCandidate, 'url'>) => {
    if (!rawUrl) return;
    const url = normalizePosterCandidateUrl(rawUrl);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    candidates.push({ url, ...meta });
  };

  // 1. Instagram Business Discovery matches (exact IG feed posts for studio / user-specified @handle)
  for (const mediaRes of igMediaList) {
    if (!mediaRes?.photos?.length) continue;
    const handle = mediaRes.profile.username;
    for (const post of mediaRes.photos) {
      const matchCount = scoreCaptionMatch(post.caption, titleTokens);
      // If user explicitly asked for a handle, show all posts (prioritizing matching ones); if auto-studio scan, require title match
      if (!customIg && titleTokens.length > 0 && matchCount === 0) continue;
      if (post.permalink) registerSocialPost(post.permalink, `@${handle}`, post.caption);
      addCandidate(post.imageUrl, {
        label: post.caption ? `@${handle}: ${post.caption}` : `@${handle} IG post`,
        sourceLabel: `@${handle} · IG`,
        sourcePlatform: 'instagram',
        sourcePage: post.permalink || `https://www.instagram.com/${handle}/`,
        width: null,
        height: null,
        suggestedSlot: 'poster',
      });
    }
  }

  // 2. Exa image & imageLinks results (Hero OG images + embedded page images)
  for (const r of exaAll) {
    registerSocialPost(r.url, r.title, r.text?.slice(0, 160));
    const domain = formatDomainLabel(r.url);
    if (r.image) {
      const plat = detectImagePlatform(r.image, r.url);
      addCandidate(r.image, {
        label: r.title || title,
        sourceLabel: `Exa · ${domain}`,
        sourcePlatform: plat,
        sourcePage: r.url,
        width: null,
        height: null,
        suggestedSlot: inferSuggestedSlot(null, null, `${r.image} ${r.title}`),
      });
    }
    for (const imgUrl of r.imageLinks || []) {
      const plat = detectImagePlatform(imgUrl, r.url);
      addCandidate(imgUrl, {
        label: r.title || title,
        sourceLabel: `Exa · ${domain}`,
        sourcePlatform: plat,
        sourcePage: r.url,
        width: null,
        height: null,
        suggestedSlot: inferSuggestedSlot(null, null, imgUrl),
      });
    }
  }

  // 3. Firecrawl web & images (captures IG/FB posts + direct indexed posters)
  for (const item of fcRes) {
    const pageUrl = String(item?.url || '').trim();
    if (pageUrl) registerSocialPost(pageUrl, String(item?.title || title), null);
    const rawImg = item?.imageUrl;
    if (rawImg) {
      const plat = detectImagePlatform(rawImg, pageUrl);
      const w = typeof item.imageWidth === 'number' ? item.imageWidth : null;
      const h = typeof item.imageHeight === 'number' ? item.imageHeight : null;
      // Skip tiny web icons < 200px
      if (w && h && (w < 180 || h < 180)) continue;
      addCandidate(rawImg, {
        label: String(item?.title || title).slice(0, 140),
        sourceLabel: plat === 'instagram' ? 'Instagram' : plat === 'facebook' ? 'Facebook' : formatDomainLabel(pageUrl, 'Web Image'),
        sourcePlatform: plat,
        sourcePage: pageUrl || null,
        width: w,
        height: h,
        suggestedSlot: inferSuggestedSlot(w, h, rawImg),
      });
    }
  }

  // 4. TMDB posters & backdrops
  for (const tImg of tmdbImages) {
    addCandidate(tImg.url, tImg);
  }

  // 5. Existing posters on film record (so user can inspect/download them too)
  const existingPoster = input.existingPosterUrl ?? filmRow?.poster_url;
  const existingBackdrop = input.existingBackdropUrl ?? filmRow?.backdrop_url;
  if (existingPoster) {
    addCandidate(existingPoster, {
      label: `${title} (Current Poster)`,
      sourceLabel: 'Current Poster',
      sourcePlatform: 'existing',
      sourcePage: null,
      width: null,
      height: null,
      suggestedSlot: 'poster',
    });
  }
  if (existingBackdrop && existingBackdrop !== existingPoster) {
    addCandidate(existingBackdrop, {
      label: `${title} (Current Backdrop)`,
      sourceLabel: 'Current Backdrop',
      sourcePlatform: 'existing',
      sourcePage: null,
      width: null,
      height: null,
      suggestedSlot: 'backdrop',
    });
  }

  const quickSearchLinks = {
    instagramGoogle: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`site:instagram.com "${title}" Nollywood poster`)}`,
    facebookGoogle: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`site:facebook.com "${title}" Nollywood poster`)}`,
    instagramExplore: `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(title)}`,
    facebookSearch: `https://www.facebook.com/search/posts/?q=${encodeURIComponent(`${title} poster`)}`,
    googleImages: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${searchBase} Nollywood movie poster`)}`,
  };

  return {
    title,
    searchQuery: searchBase,
    searchEnginesUsed,
    candidates,
    socialPosts: [...socialPostsMap.values()].slice(0, 10),
    quickSearchLinks,
    scannedIgHandles: handlesToQuery,
  };
}

export async function mirrorFilmImage(input: {
  imageUrl?: string;
  filmId?: string;
  title?: string;
  slot?: 'poster' | 'backdrop';
}) {
  const rawUrl = cleanHttpUrl(input.imageUrl);
  if (!rawUrl) {
    throw new Error('A valid http/https image URL is required');
  }
  if (isOwnUrl(rawUrl)) {
    return { imageUrl: rawUrl, mirrored: false };
  }

  await resolveImageTarget(new URL(rawUrl));

  const bucket = input.slot === 'backdrop' ? 'backdrops' : 'posters';
  const fileSlug = `${slugifyFilmTitle(input.title || input.filmId || 'film')}-${bucket}-${Date.now()}.jpg`;
  const mirroredUrl = await mirrorImageToStorage(rawUrl, bucket, fileSlug);
  if (!mirroredUrl) {
    throw new Error('Could not mirror image (source blocked download or returned non-image content). Use Download or upload manually.');
  }
  return { imageUrl: mirroredUrl, mirrored: true };
}
