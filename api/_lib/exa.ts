export type ExaSearchType = 'auto' | 'neural' | 'keyword' | 'fast';

export interface ExaSearchOptions {
  query: string;
  numResults?: number;
  type?: ExaSearchType;
  category?: string;
  includeDomains?: string[];
  excludeDomains?: string[];
  startPublishedDate?: string;
  endPublishedDate?: string;
  useAutoprompt?: boolean;
  includeText?: boolean;
  maxCharacters?: number;
  includeHighlights?: boolean;
  highlightsPerUrl?: number;
  maxHighlightChars?: number;
  livecrawl?: 'never' | 'fallback' | 'always' | 'auto';
  imageLinks?: number;
  timeoutMs?: number;
}

export interface ExaSearchResult {
  id: string;
  url: string;
  title: string;
  publishedDate: string | null;
  author: string | null;
  score: number | null;
  text: string;
  highlights: string[];
  summary: string | null;
  image: string | null;
  imageLinks: string[];
}

export interface ExaSearchResponse {
  results: ExaSearchResult[];
  requestId: string | null;
  autopromptString: string | null;
}

const EXA_API_BASE = 'https://api.exa.ai';
const DEFAULT_TIMEOUT_MS = 15000;

let keyCursor = 0;

function normalizeKey(value: string | undefined): string {
  return String(value || '').trim().replace(/^["']|["']$/g, '');
}

/** Collect configured Exa API keys from environment variables, deduplicated in priority order. */
export function getExaKeys(): string[] {
  const candidates = [
    process.env.EXA_API_KEY,
    process.env.exa_api_key,
    process.env.EXA_API_KEY_2,
    process.env.EXA_API_KEY_3,
    process.env.EXA_API_KEY_4,
    process.env.EXA_API_KEY_5,
  ];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const raw of candidates) {
    const clean = normalizeKey(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      keys.push(clean);
    }
  }
  return keys;
}

/** Return true when at least one Exa API key is configured. */
export function hasExaKey(): boolean {
  return getExaKeys().length > 0;
}

function normalizeExaResult(raw: any): ExaSearchResult | null {
  const url = String(raw?.url || '').trim();
  if (!url) return null;
  const highlights = Array.isArray(raw?.highlights)
    ? raw.highlights.map((h: any) => String(h || '').trim()).filter(Boolean)
    : [];
  const text = String(raw?.text || '').trim();
  const title = String(raw?.title || '').trim() || url;
  const imageLinks = Array.isArray(raw?.extras?.imageLinks)
    ? raw.extras.imageLinks.map((u: any) => String(u || '').trim()).filter(Boolean)
    : [];
  return {
    id: String(raw?.id || url).trim(),
    url,
    title,
    publishedDate: raw?.publishedDate ? String(raw.publishedDate).trim() : null,
    author: raw?.author ? String(raw.author).trim() : null,
    score: typeof raw?.score === 'number' && Number.isFinite(raw.score) ? raw.score : null,
    text,
    highlights,
    summary: raw?.summary ? String(raw.summary).trim() : null,
    image: raw?.image ? String(raw.image).trim() : null,
    imageLinks,
  };
}

/** Build a concise verbatim excerpt from an Exa result's highlights, summary, or text. */
export function formatExaExcerpt(result: Partial<ExaSearchResult>, maxLen = 420): string {
  const raw =
    (Array.isArray(result.highlights) && result.highlights.length > 0
      ? result.highlights.join(' ... ')
      : '') ||
    String(result.summary || '').trim() ||
    String(result.text || '').trim();
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1).trimEnd()}…`;
}

async function callExaEndpoint(
  path: '/search' | '/contents',
  payload: Record<string, any>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<any> {
  const keys = getExaKeys();
  if (keys.length === 0) {
    throw new Error('EXA_API_KEY is not configured');
  }

  let lastError: Error | null = null;
  const startIndex = keyCursor % keys.length;

  for (let offset = 0; offset < keys.length; offset += 1) {
    const idx = (startIndex + offset) % keys.length;
    const apiKey = keys[idx];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${EXA_API_BASE}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const bodyText = await response.text();
      let parsed: any = null;
      if (bodyText) {
        try {
          parsed = JSON.parse(bodyText);
        } catch {
          parsed = { raw: bodyText };
        }
      }

      if (response.ok) {
        keyCursor = (idx + 1) % keys.length;
        return parsed || {};
      }

      const retryable = response.status === 401 || response.status === 402 || response.status === 429 || response.status >= 500;
      const errMsg = parsed?.error || parsed?.message || `Exa HTTP ${response.status}`;
      lastError = new Error(String(errMsg));
      if (!retryable) {
        throw lastError;
      }
    } catch (err: any) {
      const isAbort = err?.name === 'AbortError';
      lastError = new Error(isAbort ? `Exa request timed out after ${timeoutMs}ms` : err?.message || 'Exa request failed');
      if (!isAbort && /HTTP 400|HTTP 404|HTTP 422/i.test(lastError.message)) {
        throw lastError;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('Exa request failed across all configured keys');
}

/** Run a semantic/auto search via Exa /search with optional highlights and full-text contents. */
export async function exaSearch(options: ExaSearchOptions): Promise<ExaSearchResponse> {
  const query = String(options.query || '').trim();
  if (!query) {
    return { results: [], requestId: null, autopromptString: null };
  }

  const contents: Record<string, any> = {};
  if (options.includeText !== false) {
    contents.text = { maxCharacters: options.maxCharacters ?? 2400 };
  }
  if (options.includeHighlights !== false) {
    contents.highlights = {
      numSentences: 3,
      highlightsPerUrl: options.highlightsPerUrl ?? 3,
      ...(options.maxHighlightChars ? { query } : {}),
    };
  }
  if (options.livecrawl) {
    contents.livecrawl = options.livecrawl;
  }
  if (options.imageLinks && options.imageLinks > 0) {
    contents.extras = { imageLinks: Math.min(20, Math.max(1, Math.floor(options.imageLinks))) };
  }

  const payload: Record<string, any> = {
    query,
    type: options.type || 'auto',
    numResults: Math.min(Math.max(Number(options.numResults || 6), 1), 25),
    contents,
  };

  if (options.category) payload.category = options.category;
  if (options.includeDomains?.length) payload.includeDomains = options.includeDomains;
  if (options.excludeDomains?.length) payload.excludeDomains = options.excludeDomains;
  if (options.startPublishedDate) payload.startPublishedDate = options.startPublishedDate;
  if (options.endPublishedDate) payload.endPublishedDate = options.endPublishedDate;
  if (typeof options.useAutoprompt === 'boolean') payload.useAutoprompt = options.useAutoprompt;

  const data = await callExaEndpoint('/search', payload, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const results = Array.isArray(data?.results)
    ? data.results.map(normalizeExaResult).filter((item: ExaSearchResult | null): item is ExaSearchResult => Boolean(item))
    : [];

  return {
    results,
    requestId: data?.requestId ? String(data.requestId) : null,
    autopromptString: data?.autopromptString ? String(data.autopromptString) : null,
  };
}

/** Fetch cleaned text and highlights for known URLs via Exa /contents. */
export async function exaGetContents(
  urls: string[],
  options: { maxCharacters?: number; livecrawl?: 'never' | 'fallback' | 'always' | 'auto'; timeoutMs?: number } = {},
): Promise<ExaSearchResult[]> {
  const cleanUrls = Array.from(new Set(urls.map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u))));
  if (cleanUrls.length === 0) return [];

  const payload: Record<string, any> = {
    urls: cleanUrls,
    text: { maxCharacters: options.maxCharacters ?? 3500 },
    highlights: { numSentences: 3, highlightsPerUrl: 2 },
  };
  if (options.livecrawl) payload.livecrawl = options.livecrawl;

  const data = await callExaEndpoint('/contents', payload, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  return Array.isArray(data?.results)
    ? data.results.map(normalizeExaResult).filter((item: ExaSearchResult | null): item is ExaSearchResult => Boolean(item))
    : [];
}
