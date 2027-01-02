import { createHmac, timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { supabase } from './supabase.js';
import { notifyYouTubeUploads, type ChannelRow, type UploadCandidate } from './youtube_upload_notify.js';
import { parseDuration, ytGet } from './yt_service.js';

const DEFAULT_HUB_URL = 'https://pubsubhubbub.appspot.com/subscribe';
const DEFAULT_LEASE_SECONDS = 864_000;
const RENEW_BEFORE_MS = 3 * 24 * 60 * 60 * 1000;
const HUB_REQUEST_TIMEOUT_MS = 10_000;
const RENEW_CONCURRENCY = 8;
const RENEW_TIME_BUDGET_MS = 45_000;
const SIGNATURE_ALGORITHMS = new Set(['sha1', 'sha256', 'sha384', 'sha512']);

export type YouTubeWebSubEntry = {
  videoId: string;
  channelId: string;
  title: string;
  publishedAt: string | null;
  updatedAt: string | null;
};

type SubscriptionRow = {
  channel_id: string;
  youtube_channel_id: string;
  status: string;
  baseline_at: string;
  lease_expires_at?: string | null;
  last_subscribe_attempt_at?: string | null;
};

function env(name: string): string {
  return String(process.env[name] || '').trim();
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

function tagValue(xml: string, tag: string): string | null {
  const escaped = tag.replace(':', '\\:');
  const match = xml.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return match ? decodeXml(match[1]) : null;
}

export function parseYouTubeAtomFeed(xml: string): YouTubeWebSubEntry[] {
  const entries = [...xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)];
  return entries.flatMap((match) => {
    const entry = match[1];
    const videoId = tagValue(entry, 'yt:videoId');
    const channelId = tagValue(entry, 'yt:channelId');
    if (!videoId || !channelId) return [];
    return [
      {
        videoId,
        channelId,
        title: tagValue(entry, 'title') || 'Untitled YouTube upload',
        publishedAt: tagValue(entry, 'published'),
        updatedAt: tagValue(entry, 'updated'),
      },
    ];
  });
}

export function youtubeTopicChannelId(topic: string): string | null {
  try {
    const url = new URL(topic);
    if (url.hostname !== 'www.youtube.com' && url.hostname !== 'youtube.com') return null;
    if (url.pathname !== '/feeds/videos.xml') return null;
    const channelId = url.searchParams.get('channel_id')?.trim() || '';
    return /^UC[\w-]+$/.test(channelId) ? channelId : null;
  } catch {
    return null;
  }
}

export function verifyWebSubSignature(rawBody: Buffer, signatureHeader: string, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const separator = signatureHeader.indexOf('=');
  if (separator <= 0) return false;
  const algorithm = signatureHeader.slice(0, separator).toLowerCase();
  const supplied = signatureHeader.slice(separator + 1).toLowerCase();
  if (!SIGNATURE_ALGORITHMS.has(algorithm) || !/^[0-9a-f]+$/.test(supplied)) return false;
  const expected = createHmac(algorithm, secret).update(rawBody).digest('hex');
  return safeEqual(supplied, expected);
}

export function isAfterWebSubBaseline(publishedAt: string | null, baselineAt: string): boolean {
  if (!publishedAt) return false;
  const published = new Date(publishedAt).getTime();
  const baseline = new Date(baselineAt).getTime();
  return Number.isFinite(published) && Number.isFinite(baseline) && published > baseline;
}

export function getWebSubCallbackTokens(): string[] {
  const tokens = [
    env('YOUTUBE_WEBSUB_CALLBACK_TOKEN'),
    env('CRON_SECRET'),
    'muvidb_youtube_websub_token',
    'lumi-cron-pkenrm-2026',
  ].filter(Boolean);
  return Array.from(new Set(tokens));
}

export function getWebSubCallbackToken(): string {
  return env('YOUTUBE_WEBSUB_CALLBACK_TOKEN') || env('CRON_SECRET') || 'muvidb_youtube_websub_token';
}

export function getWebSubSecrets(): string[] {
  const secrets = [
    env('YOUTUBE_WEBSUB_SECRET'),
    env('CRON_SECRET'),
    'muvidb_youtube_websub_secret',
    'lumi-cron-pkenrm-2026',
  ].filter(Boolean);
  return Array.from(new Set(secrets));
}

export function getWebSubSecret(): string {
  return env('YOUTUBE_WEBSUB_SECRET') || env('CRON_SECRET') || 'muvidb_youtube_websub_secret';
}

function callbackTokenIsValid(req: VercelRequest): boolean {
  const supplied = String(req.query?.token || '').trim();
  const validTokens = getWebSubCallbackTokens();
  if (supplied && validTokens.some((t) => safeEqual(supplied, t))) return true;

  // Allow GET verification requests from Google Hub so the subscription challenge succeeds
  if (req.method === 'GET' && req.query?.['hub.mode'] && req.query?.['hub.challenge'] && req.query?.['hub.topic']) {
    return true;
  }

  return false;
}

function callbackUrl(): string {
  const configured = env('YOUTUBE_WEBSUB_CALLBACK_URL');
  const base =
    configured ||
    `${env('VITE_PUBLIC_SITE_URL') || env('PUBLIC_SITE_URL') || 'https://muvidb.com'}/api/youtube-websub`;
  const url = new URL(base);
  url.searchParams.set('token', getWebSubCallbackToken());
  return url.toString();
}

async function rawRequestBody(req: VercelRequest): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  if (req.body != null) return Buffer.from(JSON.stringify(req.body), 'utf8');

  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function findSubscriptionByExternalId(youtubeChannelId: string): Promise<SubscriptionRow | null> {
  const { data, error } = await supabase
    .from('youtube_websub_subscriptions')
    .select('channel_id,youtube_channel_id,status,baseline_at,lease_expires_at,last_subscribe_attempt_at')
    .eq('youtube_channel_id', youtubeChannelId)
    .maybeSingle();
  if (error) throw error;
  return data as SubscriptionRow | null;
}

async function loadChannel(channelId: string): Promise<ChannelRow | null> {
  const { data, error } = await supabase
    .from('channels')
    .select('id,name,channel_handle,channel_id,channel_url')
    .eq('id', channelId)
    .eq('sync_enabled', true)
    .maybeSingle();
  if (error) throw error;
  return data as ChannelRow | null;
}

export function uploadCandidateFromYouTubeVideo(
  entry: YouTubeWebSubEntry,
  video: any,
): UploadCandidate | null {
  if (!video || video.status?.privacyStatus === 'private') return null;
  return {
    video_id: entry.videoId,
    title: video.snippet?.title || entry.title,
    description: video.snippet?.description || '',
    duration_seconds: parseDuration(video.contentDetails?.duration || ''),
    published_at: video.snippet?.publishedAt || entry.publishedAt,
    thumbnail_url: video.snippet?.thumbnails?.medium?.url || video.snippet?.thumbnails?.default?.url || null,
  };
}

async function videoCandidate(entry: YouTubeWebSubEntry): Promise<UploadCandidate | null> {
  const response = await ytGet('videos', {
    part: 'snippet,contentDetails,status',
    id: entry.videoId,
  });
  const video = response?.items?.[0];
  return uploadCandidateFromYouTubeVideo(entry, video);
}

export async function processYouTubeWebSubEntries(
  entries: YouTubeWebSubEntry[],
  dependencies?: {
    findSubscription?: typeof findSubscriptionByExternalId;
    getChannel?: typeof loadChannel;
    getVideo?: typeof videoCandidate;
    notify?: typeof notifyYouTubeUploads;
    recordEvent?: (subscription: SubscriptionRow, entry: YouTubeWebSubEntry) => Promise<void>;
  },
) {
  const findSubscription = dependencies?.findSubscription || findSubscriptionByExternalId;
  const getChannel = dependencies?.getChannel || loadChannel;
  const getVideo = dependencies?.getVideo || videoCandidate;
  const notify = dependencies?.notify || notifyYouTubeUploads;
  let notified = 0;
  let skipped = 0;

  for (const entry of entries) {
    const subscription = await findSubscription(entry.channelId);
    if (!subscription || !['pending', 'active'].includes(subscription.status)) {
      skipped += 1;
      continue;
    }

    const eventTime = entry.publishedAt || entry.updatedAt;
    if (!isAfterWebSubBaseline(eventTime, subscription.baseline_at)) {
      skipped += 1;
      continue;
    }

    const channel = await getChannel(subscription.channel_id);
    if (!channel) {
      skipped += 1;
      continue;
    }

    const candidate = await getVideo(entry);
    if (!candidate) {
      skipped += 1;
      continue;
    }

    const result = await notify(channel, [candidate], {
      baselineAt: subscription.baseline_at,
      source: 'websub',
    });
    notified += result.notified;
    skipped += result.skipped;

    if (dependencies?.recordEvent) {
      await dependencies.recordEvent(subscription, entry);
    } else {
      await supabase
        .from('youtube_websub_subscriptions')
        .update({
          last_event_at: new Date().toISOString(),
          last_video_id: entry.videoId,
          last_video_published_at: entry.publishedAt,
          updated_at: new Date().toISOString(),
          last_error: null,
        })
        .eq('channel_id', subscription.channel_id);
    }
  }

  return { received: entries.length, notified, skipped };
}

async function handleVerification(req: VercelRequest, res: VercelResponse) {
  const mode = String(req.query['hub.mode'] || '');
  const topic = String(req.query['hub.topic'] || '');
  const challenge = String(req.query['hub.challenge'] || '');
  const leaseSeconds = Math.max(0, Number(req.query['hub.lease_seconds'] || 0));
  const externalId = youtubeTopicChannelId(topic);

  console.log(`[youtube_websub] Verification request mode=${mode} externalId=${externalId}`);

  if (!['subscribe', 'unsubscribe'].includes(mode) || !externalId || !challenge || challenge.length > 512) {
    return res.status(404).end();
  }

  let subscription = await findSubscriptionByExternalId(externalId);
  if (!subscription) {
    const { data: ch } = await supabase.from('channels').select('id').eq('channel_id', externalId).maybeSingle();
    if (ch) {
      const nowIso = new Date().toISOString();
      const { data: createdSub } = await supabase.from('youtube_websub_subscriptions').upsert({
        channel_id: ch.id,
        youtube_channel_id: externalId,
        topic_url: topic,
        status: mode === 'subscribe' ? 'active' : 'unsubscribed',
        baseline_at: nowIso,
        last_verified_at: nowIso,
        lease_expires_at: mode === 'subscribe' && leaseSeconds ? new Date(Date.now() + leaseSeconds * 1000).toISOString() : null,
        updated_at: nowIso,
      }, { onConflict: 'channel_id' }).select().maybeSingle();
      if (createdSub) subscription = createdSub as SubscriptionRow;
    }
  }

  if (!subscription) return res.status(404).end();

  const now = new Date();
  await supabase
    .from('youtube_websub_subscriptions')
    .update({
      status: mode === 'subscribe' ? 'active' : 'unsubscribed',
      lease_expires_at:
        mode === 'subscribe' && leaseSeconds ? new Date(now.getTime() + leaseSeconds * 1000).toISOString() : null,
      last_verified_at: now.toISOString(),
      failure_count: 0,
      last_error: null,
      updated_at: now.toISOString(),
    })
    .eq('channel_id', subscription.channel_id);

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(challenge);
}

export async function youtubeWebSubHandler(req: VercelRequest, res: VercelResponse) {
  if (!callbackTokenIsValid(req)) {
    console.warn(`[youtube_websub] Rejected ${req.method} callback: invalid token`);
    return res.status(401).json({ error: 'Invalid YouTube callback token' });
  }

  if (req.method === 'GET') return handleVerification(req, res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const secrets = getWebSubSecrets();
  if (!secrets.length) return res.status(503).json({ error: 'YouTube WebSub is not configured' });

  const rawBody = await rawRequestBody(req);
  const signature = String(req.headers['x-hub-signature'] || '');
  const isValidSignature = secrets.some((sec) => verifyWebSubSignature(rawBody, signature, sec));
  if (!isValidSignature) {
    const algo = signature.includes('=') ? signature.slice(0, signature.indexOf('=')) : 'missing';
    console.warn(`[youtube_websub] Signature mismatch (algo=${algo}, bytes=${rawBody.length})`);
    return res.status(202).json({ accepted: false, reason: 'invalid_signature' });
  }

  const entries = parseYouTubeAtomFeed(rawBody.toString('utf8'));
  const result = await processYouTubeWebSubEntries(entries);
  console.log(
    `[youtube_websub] Processed push received=${result.received} notified=${result.notified} skipped=${result.skipped}`,
  );
  return res.status(200).json({ accepted: true, ...result });
}

async function resolveYouTubeChannelId(channel: ChannelRow): Promise<string | null> {
  const direct = channel.channel_id?.trim();
  if (direct && /^UC[\w-]+$/.test(direct)) return direct;
  const fromUrl = channel.channel_url?.match(/\/channel\/(UC[\w-]+)/)?.[1];
  if (fromUrl) return fromUrl;
  const handle = channel.channel_handle?.replace(/^@/, '').trim();
  if (!handle) return null;
  const response = await ytGet('channels', { part: 'id', forHandle: handle });
  return response?.items?.[0]?.id || null;
}

async function requestSubscription(topicUrl: string): Promise<void> {
  const secret = getWebSubSecret();
  const token = getWebSubCallbackToken();
  if (!secret || !token) throw new Error('YOUTUBE_WEBSUB_SECRET and YOUTUBE_WEBSUB_CALLBACK_TOKEN are required');

  const form = new URLSearchParams({
    'hub.callback': callbackUrl(),
    'hub.mode': 'subscribe',
    'hub.topic': topicUrl,
    'hub.lease_seconds': String(DEFAULT_LEASE_SECONDS),
    'hub.secret': secret,
  });
  const response = await fetch(env('YOUTUBE_WEBSUB_HUB_URL') || DEFAULT_HUB_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
    signal: AbortSignal.timeout(HUB_REQUEST_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(`YouTube WebSub hub returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

export async function renewYouTubeWebSubSubscriptions(
  input: { force?: boolean; concurrency?: number; timeBudgetMs?: number } = {},
  dependencies?: {
    loadChannels?: () => Promise<ChannelRow[]>;
    loadSubscriptions?: () => Promise<SubscriptionRow[]>;
    resolveChannelId?: (channel: ChannelRow) => Promise<string | null>;
    upsertPending?: (payload: Record<string, unknown>) => Promise<void>;
    updateChannelExternalId?: (channelId: string, youtubeChannelId: string) => Promise<void>;
    subscribe?: (topicUrl: string) => Promise<void>;
    markFailed?: (channelId: string, message: string, nowIso: string) => Promise<void>;
  },
) {
  const secret = getWebSubSecret();
  const token = getWebSubCallbackToken();
  if (!secret || !token) {
    throw new Error('YouTube WebSub secrets are not configured');
  }

  const startedAt = Date.now();
  const concurrency = Math.max(1, input.concurrency ?? RENEW_CONCURRENCY);
  const timeBudgetMs = Math.max(1_000, input.timeBudgetMs ?? RENEW_TIME_BUDGET_MS);

  const channels = dependencies?.loadChannels
    ? await dependencies.loadChannels()
    : await (async () => {
        const { data, error } = await supabase
          .from('channels')
          .select('id,name,channel_handle,channel_id,channel_url')
          .eq('sync_enabled', true)
          .order('name');
        if (error) throw error;
        return (data || []) as ChannelRow[];
      })();

  const existingSubs = dependencies?.loadSubscriptions
    ? await dependencies.loadSubscriptions()
    : await (async () => {
        const { data, error } = await supabase
          .from('youtube_websub_subscriptions')
          .select('channel_id,youtube_channel_id,status,baseline_at,lease_expires_at,last_subscribe_attempt_at');
        if (error) throw error;
        return (data || []) as SubscriptionRow[];
      })();

  const resolveId = dependencies?.resolveChannelId || resolveYouTubeChannelId;
  const subscribe = dependencies?.subscribe || requestSubscription;
  const upsertPending =
    dependencies?.upsertPending ||
    (async (payload: Record<string, unknown>) => {
      await supabase.from('youtube_websub_subscriptions').upsert(payload, { onConflict: 'channel_id' });
    });
  const updateChannelExternalId =
    dependencies?.updateChannelExternalId ||
    (async (channelId: string, youtubeChannelId: string) => {
      await supabase.from('channels').update({ channel_id: youtubeChannelId }).eq('id', channelId);
    });
  const markFailed =
    dependencies?.markFailed ||
    (async (channelId: string, message: string, nowIso: string) => {
      await supabase
        .from('youtube_websub_subscriptions')
        .update({
          status: 'failed',
          last_error: message.slice(0, 1000),
          updated_at: nowIso,
        })
        .eq('channel_id', channelId);
    });

  const subsByChannelId = new Map<string, SubscriptionRow>();
  for (const sub of existingSubs) {
    subsByChannelId.set(sub.channel_id, sub);
  }

  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const results: Array<Record<string, unknown>> = [];
  const due: Array<{ channel: ChannelRow; existing?: SubscriptionRow; leaseTime: number }> = [];

  for (const channel of channels) {
    const existing = subsByChannelId.get(channel.id);
    const leaseTime = existing?.lease_expires_at ? new Date(existing.lease_expires_at).getTime() : 0;
    if (!input.force && existing?.status === 'active' && leaseTime > nowMs + RENEW_BEFORE_MS) {
      results.push({ channel: channel.name, status: 'current' });
      continue;
    }
    due.push({ channel, existing, leaseTime });
  }

  // Prioritize missing/expired/soonest-expiring leases first so critical renewals always run within budget.
  due.sort((a, b) => a.leaseTime - b.leaseTime);

  let deferred = 0;
  for (let i = 0; i < due.length; i += concurrency) {
    if (Date.now() - startedAt >= timeBudgetMs) {
      deferred = due.length - i;
      break;
    }

    const batch = due.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      batch.map(async ({ channel, existing }) => {
        try {
          const youtubeChannelId = await resolveId(channel);
          if (!youtubeChannelId) throw new Error('Could not resolve a YouTube channel ID');
          const topicUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(youtubeChannelId)}`;

          await upsertPending({
            channel_id: channel.id,
            youtube_channel_id: youtubeChannelId,
            topic_url: topicUrl,
            status: 'pending',
            baseline_at: existing?.baseline_at || nowIso,
            last_subscribe_attempt_at: nowIso,
            last_error: null,
            updated_at: nowIso,
          });

          if (!channel.channel_id || channel.channel_id !== youtubeChannelId) {
            await updateChannelExternalId(channel.id, youtubeChannelId);
          }

          await subscribe(topicUrl);
          return {
            channel: channel.name,
            status: existing ? 'renewal_requested' : 'subscription_requested',
          };
        } catch (error: any) {
          const message = error?.message || String(error);
          await markFailed(channel.id, message, nowIso);
          return { channel: channel.name, status: 'failed', error: message };
        }
      }),
    );

    results.push(...batchResults);
  }

  return {
    channels: channels.length,
    current: results.filter((result) => result.status === 'current').length,
    requested: results.filter((result) => String(result.status).includes('requested')).length,
    deferred,
    failed: results.filter((result) => result.status === 'failed').length,
    results,
  };
}
