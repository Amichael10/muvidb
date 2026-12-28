import { resolveDestinationConnection } from './social-studio/destination-routing.js';
import { downloadSocialImage, preparePoster, socialPhotoUrl, isLikelyLandscapeOrThumbnailUrl, validatePosterUrlIsHighResPortrait } from './social-studio/content/poster-media.js';
import { assertCarouselVariantsReady } from './social-studio/domain/carousel-validation.js';
import type { User } from '@supabase/supabase-js';
import type { VercelRequest } from '@vercel/node';
import { supabase } from './supabase.js';
import { isValidAuth } from './auth.js';
import { MockSocialPlatformAdapter } from './social-studio/platforms/mock-adapter.js';
import { ThreadsPlatformAdapter } from './social-studio/platforms/threads-adapter.js';
import { InstagramPlatformAdapter } from './social-studio/platforms/instagram-adapter.js';
import { FacebookPlatformAdapter } from './social-studio/platforms/facebook-adapter.js';
import { TikTokPlatformAdapter } from './social-studio/platforms/tiktok-adapter.js';
import { XPlatformAdapter } from './social-studio/platforms/x-adapter.js';
import { LinkedInPlatformAdapter } from './social-studio/platforms/linkedin-adapter.js';
import { SocialPlatformError } from './social-studio/platforms/platform-errors.js';
import type { SocialPlatformAdapter } from './social-studio/platforms/social-platform-adapter.js';
import { getThreadsPublishingCredentials, getPlatformPublishingCredentials, isThreadsLivePublishingEnabled } from './threads_oauth.js';
import { assertContentTransition, nextRetryAvailableAt } from './social-studio/domain/transitions.js';
import type { SocialContentStatus } from './social-studio/domain/statuses.js';
import { parseGenerateDraftRequest, createPublishJobIdempotencyKey } from './social-studio/domain/validation.js';
import { deleteFromR2, uploadToR2 } from './r2.js';
export { parseGenerateDraftRequest };
import { areSocialReelsPaused, type SocialContentType } from './social-studio/domain/content-types.js';
import { defaultPlatformsFor, preferredAssetFormat, type SocialPlatform } from './social-studio/domain/platform-types.js';
import { namesOnlyCaption } from './social-studio/content/names-only.js';
import {
  PLATFORM_CAPTION_LIMITS,
  buildVariantContent,
} from './social-studio/content/caption-builder.js';
import { ASSET_FORMAT_DIMENSIONS, renderSnapshotAssets, type SocialAssetFormat } from './social_render.js';
import { htmlTemplateFormats, isHtmlSocialTemplate } from './social_html_templates.js';
import type { SocialSourceSnapshot, SnapshotWatchlistPick } from './social-studio/content/snapshots.js';
import {
  SOURCE_ENTITY_TYPES,
  buildActorSpotlightSnapshot,
  buildBirthdaySpotlightSnapshot,
  buildUpcomingMovieSnapshot,
  buildTheatrePlaySnapshot,
  collectSnapshotWarnings,
} from './social-studio/content/snapshots.js';

const IG_OWN_HANDLES = new Set(['muvidb_', 'muvi_database']);

/**
 * Collect unique Instagram usernames (without `@`) from a snapshot's cast/crew
 * and any `@mentions` in the Instagram caption for IG photo `user_tags`.
 */
export function extractInstagramTagUsernames(snapshot: any, caption?: string | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const pushHandle = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const cleaned = raw.trim().replace(/^@/, '').replace(/\.+$/, '');
    if (!cleaned || !/^[a-zA-Z0-9._]{1,30}$/.test(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (IG_OWN_HANDLES.has(key) || seen.has(key)) return;
    seen.add(key);
    out.push(cleaned);
  };

  if (snapshot && typeof snapshot === 'object') {
    if (snapshot.instagramHandle !== undefined) {
      pushHandle(snapshot.instagramHandle);
    } else if (snapshot.kind !== 'actor_spotlight' && snapshot.kind !== 'birthday_spotlight') {
      pushHandle(snapshot.handle);
    }

    const castList = Array.isArray(snapshot.topCast) ? snapshot.topCast : (Array.isArray(snapshot.cast) ? snapshot.cast : []);
    for (const member of castList) {
      pushHandle(member?.instagramHandle || member?.handle);
    }

    const crewList = Array.isArray(snapshot.creditedPeople) ? snapshot.creditedPeople : [];
    for (const credit of crewList) {
      pushHandle(credit?.instagramHandle || credit?.handle);
    }
  }

  if (typeof caption === 'string' && caption) {
    const mentionRe = /(?:^|[^\w@.])@([a-zA-Z0-9._]{1,30})/g;
    for (const match of caption.matchAll(mentionRe)) {
      pushHandle(match[1]);
    }
  }

  return out.slice(0, 20);
}

type SocialActor = {
  id: string;
  email?: string;
  role: 'admin';
};

type HttpError = Error & { status?: number };

function httpError(status: number, message: string): HttpError {
  const err = new Error(message) as HttpError;
  err.status = status;
  return err;
}

export function isSocialStudioEnabled(): boolean {
  return ['true', '1', 'yes'].includes(String(process.env.SOCIAL_STUDIO_ENABLED || '').toLowerCase());
}

export function getSocialPublishMode(): 'mock' | 'live' | 'disabled' {
  const mode = String(process.env.SOCIAL_PUBLISH_MODE || 'mock').toLowerCase();
  if (mode === 'mock' || mode === 'live') return mode;
  return 'disabled';
}

function bearerToken(req: VercelRequest): string | null {
  const raw = req.headers.authorization;
  if (!raw?.startsWith('Bearer ')) return null;
  const token = raw.slice('Bearer '.length).trim();
  return token && token !== 'undefined' ? token : null;
}

export async function requireSocialStudioAdmin(req: VercelRequest): Promise<SocialActor> {
  const token = bearerToken(req);
  if (!token) throw httpError(401, 'Missing admin session');

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw httpError(401, 'Invalid admin session');

  const user = data.user as User;
  let role = '';

  try {
    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || !profile) throw httpError(403, 'Administrator profile unavailable');
    if (profile?.role) {
      role = String(profile.role).toLowerCase();
    }
  } catch (dbErr) {
    throw httpError(403, 'Administrator profile unavailable');
  }

  if (role !== 'admin' && role !== 'admin_limited') {
    throw httpError(403, 'Social Studio requires a full admin account');
  }

  return {
    id: user.id,
    email: user.email,
    role: 'admin',
  };
}

export async function requireSocialPublisherAuth(req: VercelRequest): Promise<void> {
  const cronAuth = await isValidAuth(req);
  if (cronAuth.valid) return;
  try {
    await requireSocialStudioAdmin(req);
    return;
  } catch {
    throw httpError(401, cronAuth.reason || 'Unauthorized');
  }
}

async function countRows(table: string, filters?: (query: any) => any): Promise<number> {
  let query = supabase.from(table).select('id', { count: 'exact', head: true });
  if (filters) query = filters(query);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

export async function getSocialStudioSummary() {
  const enabled = isSocialStudioEnabled();
  const publishMode = getSocialPublishMode();
  const base = {
    enabled,
    publishMode,
    assetBucket: process.env.SOCIAL_ASSET_BUCKET || 'social-published-assets',
    defaultTimezone: process.env.SOCIAL_DEFAULT_TIMEZONE || 'Africa/Lagos',
  };

  if (!enabled) {
    return {
      ...base,
      counts: {
        contentItems: 0,
        draftItems: 0,
        scheduledItems: 0,
        queuedJobs: 0,
        failedJobs: 0,
        connections: 0,
        templates: 0,
      },
    };
  }

  const [
    contentItems,
    draftItems,
    scheduledItems,
    queuedJobs,
    failedJobs,
    connections,
    templates,
  ] = await Promise.all([
    countRows('social_content_items'),
    countRows('social_content_items', query => query.eq('status', 'draft')),
    countRows('social_content_items', query => query.eq('status', 'scheduled')),
    countRows('social_publish_jobs', query => query.in('status', ['queued', 'retrying'])),
    countRows('social_publish_jobs', query => query.in('status', ['failed', 'dead_letter'])),
    countRows('social_connections', query => query.eq('status', 'connected')),
    countRows('social_templates', query => query.eq('is_active', true)),
  ]);

  return {
    ...base,
    counts: {
      contentItems,
      draftItems,
      scheduledItems,
      queuedJobs,
      failedJobs,
      connections,
      templates,
    },
  };
}

function asArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

async function insertSocialEvent(input: {
  contentItemId: string;
  platformVariantId?: string;
  eventType: string;
  eventData?: Record<string, unknown>;
}) {
  await supabase.from('social_content_events').insert({
    content_item_id: input.contentItemId,
    platform_variant_id: input.platformVariantId || null,
    event_type: input.eventType,
    event_data: input.eventData || {},
  });
}

/** Create a real Social Studio draft for a video rendered by MuviDB Studio. */
/** Create a real Social Studio draft for a video rendered by MuviDB Studio. */
export async function createEditorVideoDraft(input: {
  title: string;
  publicUrl?: string;
  storagePath?: string;
  mimeType?: string;
  format?: string;
  fileSizeBytes?: number;
  width?: number;
  height?: number;
  assets?: Array<{
    publicUrl: string;
    storagePath?: string;
    mimeType?: string;
    format?: string;
    fileSizeBytes?: number;
    width?: number;
    height?: number;
  }>;
  captions: Partial<Record<SocialPlatform, string>>;
  platforms: SocialPlatform[];
}, actor: SocialActor) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const title = String(input.title || '').trim().slice(0, 180) || 'MuviDB Studio video';
  const bucket = getAssetBucket();

  const rawAssets = Array.isArray(input.assets) && input.assets.length > 0
    ? input.assets
    : [{
        publicUrl: input.publicUrl || '',
        storagePath: input.storagePath,
        mimeType: input.mimeType || 'video/mp4',
        format: input.format,
        fileSizeBytes: input.fileSizeBytes || 0,
        width: input.width || 1080,
        height: input.height || 1920,
      }];

  const validAssets = rawAssets.filter(a => Boolean(a.publicUrl));
  if (!validAssets.length) throw httpError(400, 'At least one valid video asset with public URL is required');

  const platforms = [...new Set(input.platforms)].filter((p): p is SocialPlatform => ['instagram', 'facebook', 'threads', 'tiktok'].includes(p));
  if (!platforms.length) throw httpError(400, 'Choose at least one social platform');

  const normalizeAssetFormat = (rawFmt?: string, width?: number, height?: number): 'portrait_4_5' | 'square_1_1' | 'vertical_9_16' | 'landscape_16_9' | 'video_vertical_9_16' => {
    const f = String(rawFmt || '').trim();
    if (f === '1:1' || f === 'square_1_1' || f === 'video_square_1_1') return 'square_1_1';
    if (f === '4:5' || f === 'portrait_4_5') return 'portrait_4_5';
    if (f === '16:9' || f === 'landscape_16_9') return 'landscape_16_9';
    if (f === '9:16' || f === 'video_vertical_9_16' || f === 'vertical_9_16') return 'video_vertical_9_16';
    const ratio = (width || 1080) / Math.max(1, height || 1920);
    if (ratio > 1.2) return 'landscape_16_9';
    if (ratio >= 0.95 && ratio <= 1.05) return 'square_1_1';
    if (ratio >= 0.75 && ratio < 0.95) return 'portrait_4_5';
    return 'video_vertical_9_16';
  };

  const primaryAsset = validAssets[0];
  const sourceId = crypto.randomUUID();
  const snapshot = {
    kind: 'studio_video',
    capturedAt: new Date().toISOString(),
    title,
    publicUrl: primaryAsset.publicUrl,
    width: primaryAsset.width || 1080,
    height: primaryAsset.height || 1920,
  };

  const { data: contentItem, error: itemError } = await supabase.from('social_content_items').insert({
    content_type: 'studio_video',
    title,
    source_entity_type: 'studio_video',
    source_entity_id: sourceId,
    source_snapshot: snapshot,
    status: 'generating',
    generation_method: 'studio_export',
    created_by: actor.id,
  }).select('id').single();
  if (itemError) throw itemError;

  const insertedAssets: Array<{ id: string; format: string; public_url: string }> = [];
  for (const assetItem of validAssets) {
    const assetFormat = normalizeAssetFormat(assetItem.format, assetItem.width, assetItem.height);
    const isR2Asset = /^https:\/\//i.test(assetItem.publicUrl) && Boolean(assetItem.storagePath);

    const { data: asset, error: assetError } = await supabase.from('social_assets').insert({
      content_item_id: contentItem.id,
      format: assetFormat,
      storage_bucket: isR2Asset ? 'external' : bucket,
      storage_path: assetItem.storagePath || '',
      public_url: assetItem.publicUrl,
      mime_type: assetItem.mimeType || 'video/mp4',
      width: Math.max(1, Math.round(assetItem.width || 1080)),
      height: Math.max(1, Math.round(assetItem.height || 1920)),
      file_size_bytes: Math.max(0, Math.round(assetItem.fileSizeBytes || 0)),
      render_metadata: { source: 'opencut', format: assetItem.format },
    }).select('id,format,public_url').single();
    if (assetError) throw assetError;
    insertedAssets.push(asset);
  }

  // Create platform variants with smart asset assignment
  const variants = platforms.map(platform => {
    let chosenAsset = insertedAssets[0];
    if (['tiktok', 'youtube'].includes(platform)) {
      chosenAsset = insertedAssets.find(a => a.format === 'video_vertical_9_16' || a.format === 'vertical_9_16') || insertedAssets[0];
    } else if (['facebook', 'threads', 'x', 'linkedin'].includes(platform)) {
      chosenAsset = insertedAssets.find(a => a.format === 'square_1_1' || a.format === 'portrait_4_5') || insertedAssets[0];
    } else if (platform === 'instagram') {
      chosenAsset = insertedAssets.find(a => a.format === 'square_1_1' || a.format === 'portrait_4_5') || insertedAssets[0];
    }

    return {
      content_item_id: contentItem.id,
      platform,
      status: 'draft',
      title,
      caption: String(input.captions?.[platform] || '').trim() || title,
      hashtags: [],
      mentions: [],
      selected_asset_id: chosenAsset.id,
      platform_options: { source: 'opencut', media_kind: 'video' },
    };
  });

  const { error: variantsError } = await supabase.from('social_platform_variants').insert(variants);
  if (variantsError) throw variantsError;

  await supabase.from('social_content_items').update({ status: 'draft' }).eq('id', contentItem.id);
  await insertSocialEvent({ contentItemId: contentItem.id, eventType: 'studio_video_exported', eventData: { actor_id: actor.id, platforms, asset_count: insertedAssets.length } });
  return { id: contentItem.id, title, status: 'draft', platforms, assetCount: insertedAssets.length };
}

export async function resetSocialStudioData(actor: SocialActor) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  await supabase.from('social_publish_jobs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('social_platform_variants').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('social_assets').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('content_channel_approvals').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('social_content_events').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('social_content_items').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('social_drafts').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('social_calendar').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('content_engine_activity_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  return { success: true, message: 'Social Studio data reset to clean slate' };
}

export async function publishContentItemNow(input: { contentItemId: string }, actor: SocialActor) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const now = new Date();
  const nowIso = now.toISOString();

  const { data: item, error } = await supabase
    .from('social_content_items')
    .select('id,status,title')
    .eq('id', input.contentItemId)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw httpError(404, 'Content item not found');

  if (item.status === 'published') {
    throw httpError(409, 'Content item is already published');
  }

  // If already partially published, seamlessly retry the remaining un-posted/failed platforms
  if (item.status === 'partially_published') {
    return await retryFailedVariants({ contentItemId: input.contentItemId }, actor);
  }

  // If in 'publishing', check if there are actual active jobs processing within the last 2 minutes
  if (item.status === 'publishing') {
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data: activeJobs } = await supabase
      .from('social_publish_jobs')
      .select('id, locked_at')
      .eq('status', 'processing')
      .gt('locked_at', twoMinutesAgo);

    if (activeJobs && activeJobs.length > 0) {
      return {
        id: input.contentItemId,
        title: item.title,
        status: 'publishing',
        message: 'Publishing is currently in progress. Please wait a moment.',
      };
    }

    console.log(`[publishContentItemNow] Stale publishing state on item ${input.contentItemId}. Auto-healing...`);
    return await retryFailedVariants({ contentItemId: input.contentItemId }, actor);
  }

  // Reconcile with latest database source first before publishing
  try {
    await syncContentItemWithSource(input.contentItemId);
  } catch (syncErr: any) {
    console.warn(`[publishContentItemNow] Sync before publish warning for ${input.contentItemId}:`, syncErr?.message);
  }

  // 1. If scheduled, cancel the existing schedule first so unstarted jobs are cancelled and item is approved
  if (item.status === 'scheduled') {
    await cancelContentSchedule({ contentItemId: input.contentItemId }, actor);
    item.status = 'approved';
  }

  // 2. If draft or ready_for_review, submit and approve through review pipeline
  if (item.status === 'draft') {
    await reviewContentItem({ contentItemId: input.contentItemId, action: 'submit' }, actor);
    item.status = 'ready_for_review';
  }
  if (item.status === 'ready_for_review') {
    await reviewContentItem({ contentItemId: input.contentItemId, action: 'approve' }, actor);
    item.status = 'approved';
  }

  // 3. Schedule for right now (due immediately)
  await scheduleContentItem({ contentItemId: input.contentItemId, scheduledFor: nowIso }, actor);

  // 4. Trigger publisher immediately to process this due job
  const pubResult = await runSocialPublisher({
    limit: 10,
    lockedBy: `studio-publish-now:${actor.id}`,
    now,
  });

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'published_now',
    eventData: { actor_id: actor.id, processed: pubResult.processed, results: pubResult.results },
  });

  return {
    id: input.contentItemId,
    title: item.title,
    status: 'publishing',
    processed: pubResult.processed,
    results: pubResult.results,
  };
}

export async function retryFailedVariants(
  input: { contentItemId: string; platform?: string },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const now = new Date();
  const nowIso = now.toISOString();

  const { data: item, error: itemError } = await supabase
    .from('social_content_items')
    .select('id, status, title, destination_id, content_type')
    .eq('id', input.contentItemId)
    .maybeSingle();

  if (itemError) throw itemError;
  if (!item) throw httpError(404, 'Content item not found');

  let variantQuery = supabase
    .from('social_platform_variants')
    .select('id, platform, status, selected_asset_id, platform_options, connection_id')
    .eq('content_item_id', input.contentItemId);

  if (input.platform) {
    variantQuery = variantQuery.eq('platform', input.platform);
  }

  const { data: variants, error: variantError } = await variantQuery;
  if (variantError) throw variantError;

  // Zero-duplicate guarantee: strictly NEVER retry already published platforms!
  const retryable = (variants || []).filter(v =>
    ['failed', 'cancelled', 'publishing'].includes(v.status)
  );

  if (!retryable.length) {
    await recalculateContentStatus(input.contentItemId);
    return {
      success: true,
      message: 'All platforms for this post are already published.',
      retriedCount: 0,
      platforms: [],
    };
  }

  const retriedPlatforms: string[] = [];
  for (const variant of retryable) {
    retriedPlatforms.push(variant.platform);

    let connectionId = variant.connection_id;
    if (getSocialPublishMode() === 'live' && !connectionId) {
      connectionId = await resolveDestinationConnection(
        item.destination_id,
        variant.platform as SocialPlatform,
        item.content_type,
      ).catch(() => null);
    }

    await supabase
      .from('social_platform_variants')
      .update({
        status: 'scheduled',
        scheduled_for: nowIso,
        last_error_code: null,
        last_error_message: null,
        ...(connectionId ? { connection_id: connectionId } : {}),
      })
      .eq('id', variant.id);

    const { data: existingJobs } = await supabase
      .from('social_publish_jobs')
      .select('id, status')
      .eq('platform_variant_id', variant.id);

    if (existingJobs && existingJobs.length > 0) {
      for (const ej of existingJobs) {
        await supabase
          .from('social_publish_jobs')
          .update({
            status: 'queued',
            attempt_count: 0,
            available_at: nowIso,
            scheduled_for: nowIso,
            completed_at: null,
            locked_at: null,
            locked_by: null,
            provider_publish_id: null,
            provider_response: null,
            last_error_code: null,
            last_error_message: null,
            last_error_details: null,
          })
          .eq('id', ej.id);
      }
    } else {
      const idempotencyKey = createPublishJobIdempotencyKey({
        contentItemId: input.contentItemId,
        platform: variant.platform as SocialPlatform,
        scheduledFor: nowIso,
      });
      await supabase
        .from('social_publish_jobs')
        .insert({
          platform_variant_id: variant.id,
          status: 'queued',
          scheduled_for: nowIso,
          available_at: nowIso,
          idempotency_key: idempotencyKey,
        });
    }
  }

  await supabase
    .from('social_content_items')
    .update({ status: 'publishing' })
    .eq('id', input.contentItemId);

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'retry_failed_started',
    eventData: { actor_id: actor.id, platforms: retriedPlatforms },
  });

  const pubResult = await runSocialPublisher({
    limit: 10,
    lockedBy: `retry-failed:${actor.id}`,
    now,
  });

  return {
    success: true,
    retriedCount: retryable.length,
    platforms: retriedPlatforms,
    processed: pubResult.processed,
    results: pubResult.results,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TRAILER_MIRROR_BYTES = 80 * 1024 * 1024; // 80 MB safe serverless buffer cap

async function maybeAttachSocialVideoAsFilmTrailer(input: {
  filmId: string;
  videoUrl: string;
  mimeType?: string;
  bucket: string;
}): Promise<{ status: 'attached' | 'already_exists' | 'skipped' | 'failed'; url?: string; error?: string }> {
  if (!UUID_RE.test(input.filmId) || !/^https:\/\//i.test(input.videoUrl)) {
    return { status: 'skipped' };
  }

  try {
    const { data: film, error: filmErr } = await supabase
      .from('films')
      .select('id, trailer_source, trailer_youtube_id, trailer_external_url')
      .eq('id', input.filmId)
      .maybeSingle();

    if (filmErr || !film) return { status: 'skipped' };
    if (film.trailer_youtube_id || film.trailer_external_url) {
      return { status: 'already_exists' };
    }

    const headCheck = await fetch(input.videoUrl, { method: 'HEAD', signal: AbortSignal.timeout(10_000) }).catch(() => null);
    const contentLength = Number(headCheck?.headers?.get('content-length') || 0);
    if (contentLength > MAX_TRAILER_MIRROR_BYTES) {
      return { status: 'skipped', error: 'Video exceeds 80 MB auto-mirror limit' };
    }

    const resp = await fetch(input.videoUrl, { signal: AbortSignal.timeout(30_000) });
    if (!resp.ok) return { status: 'failed', error: `Could not download video (HTTP ${resp.status})` };
    const buf = Buffer.from(await resp.arrayBuffer());
    if (!buf.length || buf.length > MAX_TRAILER_MIRROR_BYTES) {
      return { status: 'skipped', error: 'Video empty or exceeds 80 MB limit' };
    }

    const lower = input.videoUrl.toLowerCase();
    const isWebM = input.mimeType === 'video/webm' || /\.webm(\?|$)/.test(lower);
    const isMov = input.mimeType === 'video/quicktime' || /\.mov(\?|$)/.test(lower);
    const ext = isWebM ? 'webm' : (isMov ? 'mov' : 'mp4');
    const contentType = isWebM ? 'video/webm' : (isMov ? 'video/quicktime' : 'video/mp4');
    const trailerKey = `media/trailers/${input.filmId}-${crypto.randomUUID()}.${ext}`;

    // Prefer Cloudflare R2 ($0 egress). Never register this key in social_assets or
    // platform_options.r2_key so cleanupContentItemAssets will never delete the film's trailer.
    let permanentUrl = '';
    try {
      const r2 = await uploadToR2(trailerKey, buf, contentType);
      permanentUrl = r2.url;
    } catch (r2Err) {
      console.warn('[Social Studio] R2 trailer mirror unavailable, falling back to Supabase permanent path:', (r2Err as Error)?.message);
      const supaPath = `trailers/${input.filmId}-${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from(input.bucket)
        .upload(supaPath, buf, { contentType, upsert: false, cacheControl: '31536000' });
      if (upErr) return { status: 'failed', error: upErr.message };
      const { data: pub } = supabase.storage.from(input.bucket).getPublicUrl(supaPath);
      permanentUrl = pub?.publicUrl || '';
    }

    if (!permanentUrl) return { status: 'failed', error: 'No permanent trailer URL returned' };

    const { data: updated, error: updErr } = await supabase
      .from('films')
      .update({
        trailer_source: 'external',
        trailer_external_url: permanentUrl,
      })
      .eq('id', input.filmId)
      .is('trailer_youtube_id', null)
      .is('trailer_external_url', null)
      .select('id')
      .maybeSingle();

    if (updErr) return { status: 'failed', error: updErr.message };
    if (!updated) return { status: 'already_exists' };

    return { status: 'attached', url: permanentUrl };
  } catch (err) {
    console.warn('[Social Studio] Failed to attach social video as trailer:', (err as Error)?.message);
    return { status: 'failed', error: (err as Error)?.message };
  }
}

export async function createUniversalSocialPost(input: {
  contentItemId?: string;
  title?: string;
  format?: 'post' | 'image' | 'carousel' | 'video';
  platforms: string[];
  universalCaption: string;
  platformCaptions?: Record<string, string>;
  coverUrl?: string | null;
  videoCoverUrl?: string | null;
  addVideoAsTrailer?: boolean;
  mediaAssets?: Array<{
    id?: string;
    publicUrl: string;
    storagePath?: string;
    mimeType?: string;
    format?: string;
    fileSizeBytes?: number;
    width?: number;
    height?: number;
    coverUrl?: string | null;
  }>;
  scheduledFor?: string | null;
  status?: 'draft' | 'scheduled' | 'publish_now';
  sourceEntityId?: string | null;
  sourceType?: string | null;
  sourceSnapshot?: Record<string, any> | null;
}, actor: SocialActor) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  const platforms = [...new Set(input.platforms || [])].filter((p): p is SocialPlatform =>
    ['instagram', 'facebook', 'threads', 'tiktok', 'x', 'linkedin', 'youtube'].includes(p as any)
  );
  if (!platforms.length) throw httpError(400, 'Choose at least one social platform');

  const universalCaption = String(input.universalCaption || '').trim();
  const format = input.format || (input.mediaAssets?.length ? (input.mediaAssets.length > 1 ? 'carousel' : (input.mediaAssets[0].mimeType?.startsWith('video/') ? 'video' : 'image')) : 'post');
  if (format === 'carousel' && (!Array.isArray(input.mediaAssets) || input.mediaAssets.filter(asset => asset?.publicUrl).length < 2)) {
    throw httpError(400, 'A carousel needs at least 2 uploaded media items');
  }
  const title = String(input.title || '').trim().slice(0, 180) || universalCaption.slice(0, 50) || 'Social Post';
  const bucket = getAssetBucket();

  let contentItemId = input.contentItemId;

  const rawCoverUrl = input.coverUrl || input.videoCoverUrl || input.mediaAssets?.find(m => m.coverUrl)?.coverUrl || '';
  const coverUrl = typeof rawCoverUrl === 'string' && rawCoverUrl.trim() ? rawCoverUrl.trim() : null;

  const incomingSnap = input.sourceSnapshot && typeof input.sourceSnapshot === 'object' ? input.sourceSnapshot : {};
  const snapshot = {
    ...incomingSnap,
    kind: 'universal_post',
    capturedAt: new Date().toISOString(),
    title,
    format,
    caption: universalCaption,
    mediaCount: input.mediaAssets?.length || 0,
    ...(coverUrl ? { coverUrl } : {}),
  };

  if (contentItemId) {
    await assertContentItemCanBeChanged(contentItemId);
    await supabase.from('social_content_items').update({
      title,
      source_snapshot: snapshot,
      status: 'draft',
      updated_at: new Date().toISOString(),
    }).eq('id', contentItemId);

    const { data: oldVars } = await supabase
      .from('social_platform_variants')
      .select('id')
      .eq('content_item_id', contentItemId);
    const oldVarIds = (oldVars || []).map(v => v.id);
    if (oldVarIds.length) {
      await supabase
        .from('social_publish_jobs')
        .delete()
        .in('platform_variant_id', oldVarIds);

      await supabase
        .from('social_platform_variants')
        .delete()
        .in('id', oldVarIds);
    }

    await supabase.from('social_assets').delete().eq('content_item_id', contentItemId);
  } else {
    const validSourceId = input.sourceEntityId && UUID_RE.test(input.sourceEntityId)
      ? input.sourceEntityId
      : crypto.randomUUID();
    const { data: contentItem, error: itemError } = await supabase.from('social_content_items').insert({
      content_type: 'general_post',
      title,
      source_entity_type: input.sourceEntityId && UUID_RE.test(input.sourceEntityId) && input.sourceType
        ? input.sourceType
        : 'universal_post',
      source_entity_id: validSourceId,
      source_snapshot: snapshot,
      status: 'draft',
      generation_method: 'universal_composer',
      created_by: UUID_RE.test(String(actor?.id || '')) ? actor.id : null,
    }).select('id').single();
    if (itemError) throw itemError;
    contentItemId = contentItem.id;
  }

  const insertedAssets: Array<{ id: string; format: string; public_url: string }> = [];
  if (Array.isArray(input.mediaAssets) && input.mediaAssets.length > 0) {
    for (const media of input.mediaAssets) {
      if (!media.publicUrl) continue;
      const isR2Asset = /^https:\/\//i.test(media.publicUrl) && Boolean(media.storagePath);
      const isVideo = media.mimeType?.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(media.publicUrl);
      const assetFormat = media.format || (isVideo ? 'video_vertical_9_16' : 'portrait_4_5');

      const { data: asset, error: assetError } = await supabase.from('social_assets').insert({
        content_item_id: contentItemId,
        format: assetFormat,
        storage_bucket: isR2Asset ? 'external' : bucket,
        storage_path: media.storagePath || '',
        public_url: media.publicUrl,
        mime_type: media.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        width: Math.max(1, Math.round(media.width || 1080)),
        height: Math.max(1, Math.round(media.height || 1080)),
        file_size_bytes: Math.max(0, Math.round(media.fileSizeBytes || 0)),
        render_metadata: {
          source: 'universal_composer',
          format: assetFormat,
          ...(coverUrl && isVideo ? { cover_url: coverUrl } : {}),
        },
      }).select('id,format,public_url').single();

      if (!assetError && asset) {
        insertedAssets.push(asset);
      }
    }
  }

  const primaryAsset = insertedAssets[0] || null;
  const isCarousel = format === 'carousel';
  const carouselUrls = isCarousel ? insertedAssets.map(a => a.public_url) : [];

  const variants = platforms.map(platform => {
    const platformSpecificCaption = input.platformCaptions?.[platform];
    const caption = String(platformSpecificCaption !== undefined && platformSpecificCaption !== null && platformSpecificCaption !== '' ? platformSpecificCaption : universalCaption).trim();

    let chosenAsset = primaryAsset;
    if (format === 'video' && insertedAssets.length > 1) {
      if (['tiktok', 'youtube'].includes(platform)) {
        chosenAsset = insertedAssets.find(a => a.format === 'video_vertical_9_16' || a.format?.includes('9_16')) || primaryAsset;
      } else {
        chosenAsset = insertedAssets.find(a => a.format === 'square_1_1' || a.format?.includes('1_1')) || primaryAsset;
      }
    }

    const igTagUsernames = platform === 'instagram' && format !== 'video'
      ? extractInstagramTagUsernames(snapshot, caption)
      : [];

    return {
      content_item_id: contentItemId,
      platform,
      status: 'draft',
      title,
      caption,
      hashtags: [],
      mentions: igTagUsernames.map(u => `@${u}`),
      selected_asset_id: chosenAsset?.id || null,
      platform_options: {
        media_kind: format,
        post_format: isCarousel ? 'carousel' : 'single',
        carousel_assets: isCarousel ? carouselUrls.map((url, i) => ({ id: `asset_${i}`, url })) : [],
        carousel_asset_urls: isCarousel ? carouselUrls : [],
        ...(igTagUsernames.length ? { user_tags: igTagUsernames.map(username => ({ username })) } : {}),
        ...(coverUrl ? {
          cover_url: coverUrl,
          cover_image_url: coverUrl,
          thumbnail_url: coverUrl,
        } : {}),
      },
    };
  });

  const { error: variantsError } = await supabase.from('social_platform_variants').insert(variants);
  if (variantsError) throw variantsError;

  // Mirror & attach video permanently as film trailer BEFORE publishing triggers
  // cleanupContentItemAssets (which deletes the temporary social staging asset).
  let trailerResult: { status: 'attached' | 'already_exists' | 'skipped' | 'failed'; url?: string; error?: string } | null = null;
  const linkedFilmId =
    (input.sourceEntityId && UUID_RE.test(input.sourceEntityId) ? input.sourceEntityId : null) ||
    (typeof incomingSnap.filmId === 'string' && UUID_RE.test(incomingSnap.filmId) ? incomingSnap.filmId : null);
  const firstVideoMedia = (input.mediaAssets || []).find(
    m => m?.publicUrl && (m.mimeType?.startsWith('video/') || /\.(mp4|webm|mov)(\?|$)/i.test(m.publicUrl))
  );
  if (input.addVideoAsTrailer && linkedFilmId && firstVideoMedia?.publicUrl) {
    trailerResult = await maybeAttachSocialVideoAsFilmTrailer({
      filmId: linkedFilmId,
      videoUrl: firstVideoMedia.publicUrl,
      mimeType: firstVideoMedia.mimeType,
      bucket,
    });
  }

  if (input.status === 'publish_now') {
    const pubRes = await publishContentItemNow({ contentItemId }, actor);
    return {
      ...pubRes,
      ...(trailerResult ? { trailerStatus: trailerResult.status, trailerUrl: trailerResult.url } : {}),
    };
  }

  if (input.status === 'scheduled' && input.scheduledFor) {
    await scheduleContentItem({ contentItemId, scheduledFor: input.scheduledFor }, actor);
  }

  await insertSocialEvent({
    contentItemId,
    eventType: input.contentItemId ? 'universal_post_updated' : 'universal_post_created',
    eventData: {
      actor_id: actor.id,
      platforms,
      format,
      scheduled_for: input.scheduledFor || null,
      ...(trailerResult ? { trailer_status: trailerResult.status } : {}),
    },
  });

  return {
    id: contentItemId,
    title,
    status: input.status === 'scheduled' && input.scheduledFor ? 'scheduled' : 'draft',
    platforms,
    assetCount: insertedAssets.length,
    ...(trailerResult ? { trailerStatus: trailerResult.status, trailerUrl: trailerResult.url } : {}),
  };
}

async function recalculateContentStatus(contentItemId: string) {
  const { data: variants, error } = await supabase
    .from('social_platform_variants')
    .select('status')
    .eq('content_item_id', contentItemId);
  if (error) throw error;

  const statuses = asArray(variants).map((row: any) => row.status);
  if (!statuses.length) return;

  const success = statuses.filter(status => status === 'published' || status === 'uploaded_as_draft').length;
  const failed = statuses.filter(status => status === 'failed').length;
  const pending = statuses.filter(status => ['approved', 'scheduled', 'publishing'].includes(status)).length;

  let nextStatus = 'publishing';
  if (pending > 0) nextStatus = success > 0 ? 'partially_published' : 'publishing';
  else if (success > 0 && failed > 0) nextStatus = 'partially_published';
  else if (success > 0) nextStatus = 'published';
  else if (failed > 0) nextStatus = 'failed';

  await supabase
    .from('social_content_items')
    .update({ status: nextStatus })
    .eq('id', contentItemId);

  // If published successfully across all scheduled targets, delete the media files from Supabase Storage immediately
  if (nextStatus === 'published') {
    await cleanupContentItemAssets(contentItemId).catch(err => {
      console.warn(`[Social Studio] Immediate asset cleanup notice for ${contentItemId}:`, err?.message);
    });
  }
}

export async function cleanupContentItemAssets(contentItemId: string) {
  const [{ data: assets, error: assetError }, { data: variants, error: variantError }] = await Promise.all([
    supabase
      .from('social_assets')
      .select('id,storage_bucket,storage_path')
      .eq('content_item_id', contentItemId),
    supabase
      .from('social_platform_variants')
      .select('platform_options')
      .eq('content_item_id', contentItemId),
  ]);

  if (assetError) throw assetError;
  if (variantError) throw variantError;

  const byBucket = new Map<string, string[]>();
  for (const asset of assets) {
    if (asset.storage_bucket && asset.storage_path && asset.storage_bucket !== 'external') {
      const paths = byBucket.get(asset.storage_bucket) || [];
      paths.push(asset.storage_path);
      byBucket.set(asset.storage_bucket, paths);
    }
  }

  for (const [bucket, paths] of byBucket) {
    if (paths.length) {
      await supabase.storage.from(bucket).remove(paths);
    }
  }

  // Drive is used as temporary staging for large videos. It is not represented
  // by a Supabase storage path, so clean those files explicitly once every
  // selected platform has accepted the post.
  const driveFileIds = new Set<string>();
  const r2Keys = new Set<string>();
  for (const variant of variants || []) {
    const options = variant?.platform_options || {};
    const directId = options.drive_file_id || options.driveFileId;
    if (typeof directId === 'string' && directId) driveFileIds.add(directId);
    const directR2Key = options.r2_key || options.r2Key;
    if (typeof directR2Key === 'string' && directR2Key) r2Keys.add(directR2Key);
    for (const asset of Array.isArray(options.carousel_assets) ? options.carousel_assets : []) {
      const assetId = asset?.drive_file_id || asset?.driveFileId;
      if (typeof assetId === 'string' && assetId) driveFileIds.add(assetId);
      const r2Key = asset?.r2_key || asset?.r2Key;
      if (typeof r2Key === 'string' && r2Key) r2Keys.add(r2Key);
    }
  }
  if (driveFileIds.size) {
    const { deleteVideoFromDrive } = await import('./google_drive.js');
    await Promise.allSettled([...driveFileIds].map(fileId => deleteVideoFromDrive(fileId)));
  }
  if (r2Keys.size) {
    await Promise.allSettled([...r2Keys].map(key => deleteFromR2(key)));
  }
}

async function processJob(job: any, lockedBy: string, now: Date) {
  const attemptCount = Number(job.attempt_count || 0) + 1;
  const nowIso = now.toISOString();

  const { data: claimed, error: claimError } = await supabase
    .from('social_publish_jobs')
    .update({
      status: 'processing',
      locked_at: nowIso,
      locked_by: lockedBy,
      started_at: nowIso,
      attempt_count: attemptCount,
    })
    .eq('id', job.id)
    .in('status', ['queued', 'retrying'])
    .select('id')
    .maybeSingle();

  if (claimError) throw claimError;
  if (!claimed) return { jobId: job.id, status: 'skipped', reason: 'already_claimed' };

  const { data: variant, error: variantError } = await supabase
    .from('social_platform_variants')
    .select('*')
    .eq('id', job.platform_variant_id)
    .single();
  if (variantError) throw variantError;

  const { data: contentItem, error: contentError } = await supabase
    .from('social_content_items')
    .select('id,status,source_snapshot,destination_id,content_type,source_entity_type,source_entity_id,generation_method')
    .eq('id', variant.content_item_id)
    .single();
  if (contentError) throw contentError;

  // A queued row can outlive a cancelled or reopened schedule. Never let that
  // stale job publish merely because it was claimed a few milliseconds before
  // the cancellation request updated the queue.
  if (!['scheduled', 'publishing'].includes(variant.status) || !['scheduled', 'publishing', 'partially_published'].includes(contentItem.status)) {
    await supabase
      .from('social_publish_jobs')
      .update({
        status: 'cancelled',
        completed_at: nowIso,
        locked_at: null,
        locked_by: null,
        last_error_code: 'schedule_no_longer_active',
        last_error_message: 'The schedule was cancelled before publishing began.',
      })
      .eq('id', job.id)
      .eq('status', 'processing');
    return { jobId: job.id, status: 'skipped', reason: 'schedule_no_longer_active' };
  }

  // ── Source Reconciliation Check Before Publishing ──
  // If the movie or play details (synopsis, poster image, cast/crew, streaming links, etc.)
  // have been modified in the database while waiting in the queue, sync and recognize it now.
  try {
    const syncResult = await syncContentItemWithSource(contentItem.id);
    if (syncResult.updated) {
      console.log(`[processJob] Reconciled queue item ${contentItem.id} with source changes:`, syncResult.changes);
      const { data: reloadedVariant } = await supabase
        .from('social_platform_variants')
        .select('*')
        .eq('id', job.platform_variant_id)
        .single();
      if (reloadedVariant) Object.assign(variant, reloadedVariant);

      const { data: reloadedItem } = await supabase
        .from('social_content_items')
        .select('id,status,source_snapshot,destination_id,content_type,source_entity_type,source_entity_id,generation_method')
        .eq('id', contentItem.id)
        .single();
      if (reloadedItem) Object.assign(contentItem, reloadedItem);
    }
  } catch (syncErr: any) {
    console.warn(`[processJob] Source reconciliation warning for ${contentItem.id}:`, syncErr?.message);
  }

  const isCarousel = variant.platform_options?.post_format === 'carousel';
  let assetUrl: string | null = null;
  let assetUrls: string[] = isCarousel && Array.isArray(variant.platform_options?.carousel_asset_urls)
    ? variant.platform_options.carousel_asset_urls.filter(
        (url: unknown): url is string => typeof url === 'string' && /^https:\/\//i.test(url),
      )
    : [];

  const isVideoVariant =
    variant.platform_options?.asset_format === 'video_vertical_9_16' ||
    Boolean(variant.platform_options?.video_url);

  if (isVideoVariant) {
    if (variant.platform_options?.video_url) {
      assetUrl = variant.platform_options.video_url;
    } else {
      const { data: verticalAsset } = await supabase
        .from('social_assets')
        .select('id, public_url')
        .eq('content_item_id', contentItem.id)
        .in('format', ['video_vertical_9_16', 'vertical_9_16'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (verticalAsset?.public_url) {
        assetUrl = verticalAsset.public_url;
      }
    }
  }

  if (!assetUrl && variant.selected_asset_id) {
    const { data: asset, error: assetError } = await supabase
      .from('social_assets')
      .select('public_url')
      .eq('id', variant.selected_asset_id)
      .maybeSingle();
    if (assetError) throw assetError;
    assetUrl = asset?.public_url || null;
  }

  if (!assetUrl) {
    assetUrl = variant.platform_options?.asset_url ||
      variant.platform_options?.video_url ||
      variant.platform_options?.media_url ||
      variant.platform_options?.custom_asset_url ||
      null;
  }
  if (isCarousel && assetUrls.length) assetUrl = assetUrls[0];
  else if (assetUrl) assetUrls = [assetUrl];

  await supabase.from('social_platform_variants').update({ status: 'publishing' }).eq('id', variant.id);
  await supabase.from('social_content_items').update({ status: 'publishing' }).eq('id', contentItem.id);
  await insertSocialEvent({
    contentItemId: contentItem.id,
    platformVariantId: variant.id,
    eventType: 'publishing_started',
    eventData: { job_id: job.id, platform: variant.platform, mode: getSocialPublishMode() },
  });

  try {
    let adapter: SocialPlatformAdapter;
    const publishMode = getSocialPublishMode();
    if (publishMode === 'live' && !variant.connection_id && (contentItem.destination_id || contentItem.content_type === 'where_to_watch')) {
      variant.connection_id = await resolveDestinationConnection(contentItem.destination_id, variant.platform, contentItem.content_type);
    }
    if (publishMode === 'mock') {
      adapter = new MockSocialPlatformAdapter();
    } else if (publishMode === 'live' && variant.platform === 'threads') {
      const { connection, accessToken } = await getThreadsPublishingCredentials(variant.connection_id);
      adapter = new ThreadsPlatformAdapter({
        accessToken,
        userId: connection.external_account_id,
        apiVersion: process.env.THREADS_GRAPH_API_VERSION,
      });
    } else if (publishMode === 'live' && variant.platform === 'instagram') {
      const { connection, accessToken } = await getPlatformPublishingCredentials('instagram', variant.connection_id);
      adapter = new InstagramPlatformAdapter({
        accessToken,
        instagramAccountId: connection.external_account_id,
        accountUsername: connection.username,
        apiVersion: process.env.META_GRAPH_API_VERSION,
      });
    } else if (publishMode === 'live' && variant.platform === 'facebook') {
      const { connection, accessToken } = await getPlatformPublishingCredentials('facebook', variant.connection_id);
      adapter = new FacebookPlatformAdapter({
        accessToken,
        pageId: connection.external_account_id,
        apiVersion: process.env.META_GRAPH_API_VERSION,
      });
    } else if (publishMode === 'live' && variant.platform === 'tiktok') {
      const { connection, accessToken } = await getPlatformPublishingCredentials('tiktok', variant.connection_id);
      adapter = new TikTokPlatformAdapter({
        accessToken,
        openId: connection.external_account_id,
      });
    } else if (publishMode === 'live' && variant.platform === 'x') {
      const { connection, accessToken } = await getPlatformPublishingCredentials('x', variant.connection_id);
      const meta = (connection.connection_metadata && typeof connection.connection_metadata === 'object') ? connection.connection_metadata : {};
      adapter = new XPlatformAdapter({
        accessToken,
        accessTokenSecret: (meta.token_secret as string) || process.env.X_ACCESS_TOKEN_SECRET,
        apiKey: process.env.X_API_KEY,
        apiSecret: process.env.X_API_KEY_SECRET,
      });
    } else if (publishMode === 'live' && variant.platform === 'linkedin') {
      const { connection, accessToken } = await getPlatformPublishingCredentials('linkedin', variant.connection_id);
      const orgId = process.env.LINKEDIN_ORGANIZATION_ID?.trim();
      const authorUrn = orgId ? `urn:li:organization:${orgId}` : connection.external_account_id;
      adapter = new LinkedInPlatformAdapter({
        accessToken,
        authorUrn,
      });
    } else {
      throw new SocialPlatformError({
        platform: variant.platform,
        code: 'social_provider_not_configured',
        message: `${variant.platform} live publishing is not configured yet.`,
      });
    }

    if (adapter instanceof TikTokPlatformAdapter && !job.provider_publish_id && assetUrl && !/\.(mp4|mov|webm)(?:$|\?)/i.test(assetUrl)) {
      const preparedUrls: string[] = [];
      for (const [index, url] of (assetUrls.length ? assetUrls : [assetUrl]).entries()) {
        const prepared = await preparePoster(await downloadSocialImage(url));
        const path = `tiktok/${variant.id}/${index}.jpg`;
        const { error } = await supabase.storage.from(getAssetBucket()).upload(path, prepared.jpeg, { contentType: 'image/jpeg', upsert: true });
        if (error) throw error;
        preparedUrls.push(socialPhotoUrl(path));
      }
      assetUrl = preparedUrls[0];
      assetUrls = preparedUrls;
    }

    // ── Strict Pre-Publish Validation: Under NO condition post landscape or low-res posters ──
    const isImageVariant = !/\.(mp4|mov|webm)(?:$|\?)/i.test(assetUrl || '');
    const isNonPortraitGraphicPlatform =
      (variant.platform === 'linkedin' && (variant.platform_options?.asset_format === 'square_1_1' || variant.platform_options?.asset_format === 'landscape_16_9')) ||
      (variant.platform === 'x' && variant.platform_options?.asset_format === 'landscape_16_9');
    const isPosterJob = !isNonPortraitGraphicPlatform && Boolean(
      variant.platform_options?.poster_only ||
      variant.platform_options?.poster_source_url ||
      contentItem.content_type === 'where_to_watch' ||
      contentItem.content_type === 'whats_on_stage' ||
      variant.platform_options?.asset_format === 'portrait_4_5'
    );

    if (isImageVariant && isPosterJob) {
      const urlsToCheck = isCarousel && assetUrls.length ? assetUrls : (assetUrl ? [assetUrl] : []);
      if (!urlsToCheck.length) {
        throw new SocialPlatformError({
          platform: variant.platform,
          code: 'missing_poster_asset',
          message: 'Social Studio publication blocked: poster asset is missing.',
          retryable: false,
        });
      }
      for (const testUrl of urlsToCheck) {
        if (isLikelyLandscapeOrThumbnailUrl(testUrl)) {
          throw new SocialPlatformError({
            platform: variant.platform,
            code: 'landscape_poster_rejected',
            message: `Social Studio publication blocked: landscape/thumbnail artwork detected (${testUrl}). On no condition can Social Studio post landscape artwork.`,
            retryable: false,
          });
        }
        let knownPortrait = false;
        if (isCarousel && (variant.platform_options?.asset_format === 'portrait_4_5' || variant.selected_asset_id)) {
          knownPortrait = true;
        } else if (variant.selected_asset_id) {
          const { data: assetRow } = await supabase
            .from('social_assets')
            .select('width, height, format')
            .eq('id', variant.selected_asset_id)
            .maybeSingle();
          if (assetRow && assetRow.width && assetRow.height && assetRow.height > assetRow.width) {
            knownPortrait = true;
          }
        }
        if (!knownPortrait) {
          try {
            await validatePosterUrlIsHighResPortrait(testUrl);
          } catch (verr: any) {
            if (verr instanceof SocialPlatformError) throw verr;
            throw new SocialPlatformError({
              platform: variant.platform,
              code: 'landscape_poster_rejected',
              message: `Social Studio publication blocked: artwork failed portrait rule (${verr?.message}). Only high-resolution portrait posters are allowed.`,
              retryable: false,
            });
          }
        }
      }
    }

    const isUniversalPost = contentItem.generation_method === 'universal_composer' || contentItem.source_entity_type === 'universal_post';
    const finalCaption = (variant.platform === 'instagram' || isUniversalPost)
      ? String(variant.caption || '')
      : namesOnlyCaption(variant.caption || '', contentItem.source_snapshot);

    let publishOptions = variant.platform_options && typeof variant.platform_options === 'object'
      ? { ...variant.platform_options }
      : {};
    if (variant.platform === 'instagram' && !/\.(mp4|mov|webm)(?:$|\?)/i.test(assetUrl || '')) {
      const existingTags = Array.isArray(publishOptions.user_tags) ? publishOptions.user_tags : [];
      if (!existingTags.length) {
        const derivedTags = extractInstagramTagUsernames(contentItem.source_snapshot, finalCaption);
        if (derivedTags.length) {
          publishOptions = {
            ...publishOptions,
            user_tags: derivedTags.map(username => ({ username })),
          };
        }
      }
    }

    const result = adapter instanceof TikTokPlatformAdapter && job.provider_publish_id
      ? await adapter.checkPublishStatus(
          String(job.provider_publish_id),
          variant.platform_options?.tiktok?.post_mode === 'MEDIA_UPLOAD' ? 'MEDIA_UPLOAD' : 'DIRECT_POST',
        )
      : await adapter.publish({
          jobId: job.id,
          variantId: variant.id,
          platform: variant.platform,
          caption: finalCaption,
          title: variant.title,
          assetUrl,
          assetUrls,
          scheduledFor: job.scheduled_for,
          options: publishOptions,
          sourceSnapshot: contentItem.source_snapshot,
        });

    if (result.variantStatus === 'publishing') {
      const nextCheck = new Date(Date.now() + 60_000).toISOString();
      await Promise.all([
        supabase
          .from('social_platform_variants')
          .update({
            status: 'publishing',
            external_post_id: result.externalPostId,
            last_error_code: null,
            last_error_message: null,
          })
          .eq('id', variant.id),
        supabase
          .from('social_publish_jobs')
          .update({
            status: 'retrying',
            provider_publish_id: result.providerPublishId,
            provider_response: result.providerResponse,
            available_at: nextCheck,
            locked_at: null,
            locked_by: null,
            completed_at: null,
            last_error_code: null,
            last_error_message: null,
            last_error_details: null,
          })
          .eq('id', job.id),
      ]);
      await insertSocialEvent({
        contentItemId: contentItem.id,
        platformVariantId: variant.id,
        eventType: 'platform_processing',
        eventData: {
          job_id: job.id,
          platform: variant.platform,
          provider_publish_id: result.providerPublishId,
          next_status_check: nextCheck,
        },
      });
      await recalculateContentStatus(contentItem.id);
      return { jobId: job.id, status: 'platform_processing', platform: variant.platform };
    }

    const completedAt = new Date().toISOString();
    await supabase
      .from('social_platform_variants')
      .update({
        status: result.variantStatus,
        external_post_id: result.externalPostId,
        external_permalink: result.externalPermalink,
        published_at: completedAt,
        last_error_code: null,
        last_error_message: null,
      })
      .eq('id', variant.id);

    await supabase
      .from('social_publish_jobs')
      .update({
        status: 'succeeded',
        provider_publish_id: result.providerPublishId,
        provider_response: result.providerResponse,
        completed_at: completedAt,
        last_error_code: null,
        last_error_message: null,
        last_error_details: null,
      })
      .eq('id', job.id);

    await insertSocialEvent({
      contentItemId: contentItem.id,
      platformVariantId: variant.id,
      eventType: 'publishing_succeeded',
      eventData: {
        job_id: job.id,
        platform: variant.platform,
        external_post_id: result.externalPostId,
        provider_publish_id: result.providerPublishId,
      },
    });

    await recalculateContentStatus(contentItem.id);
    return { jobId: job.id, status: 'succeeded', platform: variant.platform };
  } catch (err: any) {
    const platformError = err instanceof SocialPlatformError
      ? err
      : new SocialPlatformError({
          platform: variant.platform,
          code: 'social_unknown_failure',
          message: err?.message || 'Social publishing failed',
        });

    const canRetry = platformError.retryable && attemptCount < Number(job.max_attempts || 5);
    const nextStatus = canRetry ? 'retrying' : platformError.retryable ? 'dead_letter' : 'failed';
    const nextAvailable = canRetry ? nextRetryAvailableAt(now, attemptCount).toISOString() : job.available_at;

    await supabase
      .from('social_platform_variants')
      .update({
        status: canRetry ? 'scheduled' : 'failed',
        last_error_code: platformError.code,
        last_error_message: platformError.message,
      })
      .eq('id', variant.id);

    await supabase
      .from('social_publish_jobs')
      .update({
        status: nextStatus,
        available_at: nextAvailable,
        locked_at: null,
        locked_by: null,
        last_error_code: platformError.code,
        last_error_message: platformError.message,
        last_error_details: {
          retryable: platformError.retryable,
          reconnect_required: platformError.reconnectRequired,
          details: platformError.details || null,
        },
        completed_at: canRetry ? null : new Date().toISOString(),
      })
      .eq('id', job.id);

    await insertSocialEvent({
      contentItemId: contentItem.id,
      platformVariantId: variant.id,
      eventType: canRetry ? 'publishing_retried' : 'publishing_failed',
      eventData: {
        job_id: job.id,
        platform: variant.platform,
        error_code: platformError.code,
        retryable: platformError.retryable,
      },
    });

    await recalculateContentStatus(contentItem.id);
    return { jobId: job.id, status: nextStatus, platform: variant.platform, error: platformError.message };
  }
}

export async function runSocialPublisher(input: {
  limit?: number;
  lockedBy?: string;
  now?: Date;
} = {}) {
  if (!isSocialStudioEnabled()) {
    return { skipped: true, reason: 'social_studio_disabled', processed: 0, results: [] };
  }

  if (getSocialPublishMode() === 'disabled') {
    return { skipped: true, reason: 'social_publish_mode_disabled', processed: 0, results: [] };
  }

  const now = input.now || new Date();
  const nowIso = now.toISOString();
  const limit = Math.min(Math.max(input.limit || 10, 1), 25);
  let autoScheduleResult: Awaited<ReturnType<typeof import('./editorial/auto_scheduler.js')['autoScheduleDueCalendarSlots']>> | null = null;

  // 1. Recover stale processing locks (e.g. jobs stuck in processing for > 10 mins from crashed runs)
  const staleThreshold = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const { data: staleJobs } = await supabase
    .from('social_publish_jobs')
    .select('id,platform_variant_id')
    .eq('status', 'processing')
    .lt('locked_at', staleThreshold);

  if (staleJobs?.length) {
    const staleIds = staleJobs.map(job => job.id);
    await supabase
      .from('social_publish_jobs')
      .update({ status: 'retrying', locked_at: null, locked_by: null, available_at: nowIso })
      .in('id', staleIds);
    // A timed-out request must not leave its variant stuck in the UI. Returning
    // it to scheduled lets this run (or the next one) retry it safely.
    await supabase
      .from('social_platform_variants')
      .update({ status: 'scheduled', last_error_code: 'publisher_timeout_recovered', last_error_message: 'Previous publish attempt timed out; retrying.' })
      .in('id', staleJobs.map(job => job.platform_variant_id))
      .eq('status', 'publishing');

    const { data: affectedVariants } = await supabase
      .from('social_platform_variants')
      .select('content_item_id')
      .in('id', staleJobs.map(job => job.platform_variant_id));

    const itemIds = [...new Set((affectedVariants || []).map(v => v.content_item_id).filter(Boolean))];
    for (const itemId of itemIds) {
      await recalculateContentStatus(itemId).catch(() => {});
    }
  }

  // 1b. Recover orphaned publishing variants (no active worker lock in last 2 mins)
  const { data: orphanedVariants } = await supabase
    .from('social_platform_variants')
    .select('id, content_item_id, updated_at')
    .eq('status', 'publishing')
    .lt('updated_at', staleThreshold);

  if (orphanedVariants?.length) {
    await supabase
      .from('social_platform_variants')
      .update({ status: 'failed', last_error_code: 'publishing_orphaned_recovered', last_error_message: 'Publishing stalled with no active worker; auto-recovered to failed.' })
      .in('id', orphanedVariants.map(v => v.id));

    const orphanedItemIds = [...new Set(orphanedVariants.map(v => v.content_item_id).filter(Boolean))];
    for (const itemId of orphanedItemIds) {
      await recalculateContentStatus(itemId).catch(() => {});
    }
  }

  // 2. Auto-heal: ensure any scheduled variants with scheduled_for <= now have a queued publish job
  const { data: scheduledVariants } = await supabase
    .from('social_platform_variants')
    .select('id, content_item_id, platform, scheduled_for, status')
    .eq('status', 'scheduled')
    .lte('scheduled_for', nowIso);

  for (const variant of scheduledVariants || []) {
    const scheduledIso = variant.scheduled_for || nowIso;
    const idempotencyKey = createPublishJobIdempotencyKey({
      contentItemId: variant.content_item_id,
      platform: variant.platform as SocialPlatform,
      scheduledFor: scheduledIso,
    });
    
    const { data: existingJob } = await supabase
      .from('social_publish_jobs')
      .select('id, status')
      .eq('platform_variant_id', variant.id)
      .maybeSingle();

    if (!existingJob) {
      await supabase
        .from('social_publish_jobs')
        .insert({
          platform_variant_id: variant.id,
          status: 'queued',
          scheduled_for: scheduledIso,
          available_at: scheduledIso,
          idempotency_key: idempotencyKey,
        });
    } else if (existingJob.status === 'cancelled') {
      await supabase
        .from('social_publish_jobs')
        .update({
          status: 'queued',
          available_at: scheduledIso,
          scheduled_for: scheduledIso,
          completed_at: null,
          locked_at: null,
          locked_by: null,
        })
        .eq('id', existingJob.id);
    }
  }

  const { data: jobs, error } = await supabase
    .from('social_publish_jobs')
    .select('id,platform_variant_id,status,scheduled_for,available_at,attempt_count,max_attempts,provider_publish_id,provider_response')
    .in('status', ['queued', 'retrying'])
    .lte('available_at', nowIso)
    .lte('scheduled_for', nowIso)
    .order('available_at', { ascending: true })
    .limit(limit);

  if (error) throw error;

  // 3. Publish each due platform independently. Publishing ALREADY approved & due posts
  // takes absolute precedence so crons never time out before due posts go live.
  const results = await Promise.all(
    (jobs || []).map(job => processJob(job, input.lockedBy || 'social-publisher', now)),
  );

  // 4. Zero-Approval Auto-Schedule: Only AFTER due publications have cleared the queue,
  // inspect un-drafted / unapproved calendar slots due soon for today, validate portrait
  // posters and credits, and auto-schedule them into variants.
  const elapsedMs = Date.now() - now.getTime();
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  if (!isServerless || elapsedMs < 25_000) {
    try {
      const { autoScheduleDueCalendarSlots } = await import('./editorial/auto_scheduler.js');
      autoScheduleResult = await autoScheduleDueCalendarSlots(now);
    } catch (autoSchedErr: any) {
      console.warn('[social_studio] Auto-schedule due calendar slots warning:', autoSchedErr?.message || autoSchedErr);
    }
  } else {
    console.log(`[social_studio] Serverless execution budget guard: skipping auto-schedule due slots (elapsed: ${elapsedMs}ms) to ensure clean 200 response.`);
  }

  return {
    skipped: false,
    processed: results.filter(result => result.status !== 'skipped').length,
    results,
    autoSchedule: autoScheduleResult,
  };
}

/**
 * Statuses that mean an existing item for the same source is still in play.
 * Regenerating over one of these would leave two competing posts for the same
 * person or film, so generation is refused and the caller is pointed at it.
 */
const ACTIVE_CONTENT_STATUSES = [
  'generating',
  'draft',
  'ready_for_review',
  'approved',
  'scheduled',
  'publishing',
  'partially_published',
  'published',
];

async function loadPersonSource(
  personId: string,
  capturedAt: string,
  contentType: SocialContentType,
) {
  const { data: person, error } = await supabase
    .from('people')
    .select('id,name,slug,photo_url,photo_cutout_url,photo_cutout_status,nationality,known_for_department,bio,date_of_birth,instagram_url,twitter_url,tiktok_url,youtube_handle')
    .eq('id', personId)
    .maybeSingle();

  if (error) throw error;
  if (!person) throw httpError(404, 'Person not found');

  // Billing order ranks the headline roles; nulls sort last so leads win.
  const { data: credits, error: creditsError } = await supabase
    .from('credits')
    .select('role,character_name,billing_order,films!inner(id,title,slug,year,release_date,poster_url,is_published)')
    .eq('person_id', personId)
    .eq('films.is_published', true)
    .order('billing_order', { ascending: true, nullsFirst: false })
    .limit(40);

  if (creditsError) throw creditsError;

  // Both person cards share this query; only the snapshot shape differs.
  return contentType === 'birthday_spotlight'
    ? buildBirthdaySpotlightSnapshot({ person, credits: credits || [], capturedAt, knownForLimit: 4 })
    : buildActorSpotlightSnapshot({ person, credits: credits || [], capturedAt, knownForLimit: 4 });
}

async function loadUpcomingMovieSource(filmId: string, capturedAt: string) {
  const { data: film, error } = await supabase
    .from('films')
    .select(
      'id,title,slug,poster_url,backdrop_url,backdrop,release_date,year,release_type,source,synopsis,tagline,genres,countries,languages,liked_percent,coming_soon,is_published,is_in_cinemas,streaming_links,youtube_watch_url,view_count',
    )
    .eq('id', filmId)
    .maybeSingle();

  if (error) throw error;
  if (!film) throw httpError(404, 'Film not found');

  const [creditsResult, channelVideoResult, commentsResult] = await Promise.all([
    supabase
      .from('credits')
      .select('role,character_name,billing_order,people!inner(id,name,instagram_url,tiktok_url)')
      .eq('film_id', filmId)
      .order('billing_order', { ascending: true, nullsFirst: false })
      .limit(40),
    supabase
      .from('channel_videos')
      .select('published_at,channels!inner(name,channel_handle)')
      .eq('film_id', filmId)
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle(),
    // Clearly-positive mined comments for the Audience Pulse card. Pulled wide
    // and most-liked first, because the snapshot then drops any that are too
    // long to show whole.
    supabase
      .from('reviews')
      .select('author_name,author_avatar_url,body,likes,sentiment_score')
      .eq('film_id', filmId)
      .eq('source', 'youtube')
      .gte('sentiment_score', 7)
      .order('likes', { ascending: false })
      .limit(60),
  ]);

  if (creditsResult.error) throw creditsResult.error;
  if (channelVideoResult.error) throw channelVideoResult.error;
  // A film with no mined comments still makes a perfectly good post for every
  // other series, so this must never be fatal.
  if (commentsResult.error) console.warn(`[social] audience comments unavailable for ${filmId}: ${commentsResult.error.message}`);

  const linkedChannel = (channelVideoResult.data as any)?.channels;
  const filmWithChannel = {
    ...film,
    youtube_channel_name: linkedChannel?.name || null,
    youtube_channel_handle: linkedChannel?.channel_handle || null,
  };

  return buildUpcomingMovieSnapshot({
    film: filmWithChannel,
    credits: creditsResult.data || [],
    audienceComments: commentsResult.data || [],
    capturedAt,
    castLimit: 8,
  });
}

async function loadSelectedCriticReview(filmId: string, criticReviewId: string) {
  const { data: review, error } = await supabase
    .from('critic_reviews')
    .select('id,film_id,quote,rating,critic_name,critic_title,avatar_url')
    .eq('id', criticReviewId)
    .eq('film_id', filmId)
    .maybeSingle();

  if (error) throw error;
  if (!review) throw httpError(404, 'That critic review is not available for the selected film');

  return {
    id: review.id,
    quote: review.quote,
    rating: review.rating === null ? null : Number(review.rating),
    criticName: review.critic_name,
    criticTitle: review.critic_title,
    avatarUrl: review.avatar_url,
  };
}

function watchlistPickFrom(snapshot: Awaited<ReturnType<typeof loadUpcomingMovieSource>>): SnapshotWatchlistPick {
  return {
    filmId: snapshot.filmId,
    title: snapshot.title,
    year: snapshot.year,
    posterUrl: snapshot.posterUrl,
    backdropUrl: snapshot.backdropUrl,
    watchAvailability: snapshot.watchAvailability,
    synopsis: snapshot.synopsis,
    tagline: snapshot.tagline,
    youtubeChannelName: snapshot.youtubeChannelName,
  };
}

async function loadPlaySource(playId: string, capturedAt: string) {
  const { data: play, error } = await supabase
    .from('plays')
    .select('id,title,slug,poster_url,year,venue,city,country,run_start_date,run_end_date,performance_time,synopsis,playwright,director,producer,source_url,status')
    .eq('id', playId)
    .maybeSingle();

  if (error) throw error;
  if (!play) throw httpError(404, 'Theatre play not found');

  const { data: credits } = await supabase
    .from('stage_credits')
    .select('id,role,character_name,billing_order,person:people(id,name,slug,photo_url,instagram_url,tiktok_url)')
    .eq('play_id', playId)
    .order('billing_order', { ascending: true, nullsFirst: false });

  const { data: review } = await supabase
    .from('critic_reviews')
    .select('id,quote,rating,critic_name,critic_title,avatar_url,publication,social_handle,review_url')
    .eq('play_id', playId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const criticReview = review ? {
    id: review.id,
    quote: review.quote,
    rating: review.rating === null ? null : Number(review.rating),
    criticName: review.critic_name,
    criticTitle: review.critic_title,
    avatarUrl: review.avatar_url,
    publication: review.publication,
    socialHandle: review.social_handle,
    reviewUrl: review.review_url,
  } : null;

  return buildTheatrePlaySnapshot({ play, credits: credits || [], capturedAt, criticReview });
}

function getAssetBucket(): string {
  return process.env.SOCIAL_ASSET_BUCKET || 'social-published-assets';
}

/**
 * Formats a template asks for, falling back to the three the renderer supports.
 * `template_config.formats` is authored data, so unknown values are dropped
 * rather than trusted into the renderer.
 */
function templateFormats(config: unknown, templateSlug?: string | null): SocialAssetFormat[] {
  if (templateSlug) {
    const htmlFormats = htmlTemplateFormats(templateSlug);
    if (htmlFormats?.length) return htmlFormats;
  }

  const raw = (config as any)?.formats;
  const known = Object.keys(ASSET_FORMAT_DIMENSIONS) as SocialAssetFormat[];
  if (!Array.isArray(raw)) return known;

  const picked = raw.filter((value): value is SocialAssetFormat => known.includes(value));
  return picked.length ? picked : known;
}

type StoredAsset = { id: string; format: SocialAssetFormat; publicUrl: string; width: number; height: number; slide?: number };

async function storePosterAsset(contentItemId: string, poster: Awaited<ReturnType<typeof preparePoster>>, sourceUrl: string): Promise<{ rows: StoredAsset[]; carouselAssets?: Record<string, StoredAsset[]>; error?: string }> {
  const bucket = getAssetBucket();
  const path = `${contentItemId}/poster-${Date.now()}.jpg`;
  const { error: uploadError } = await supabase.storage.from(bucket).upload(path, poster.jpeg, { contentType: 'image/jpeg' });
  if (uploadError) throw uploadError;
  const { data: url } = supabase.storage.from(bucket).getPublicUrl(path);
  const { data, error } = await supabase.from('social_assets').upsert({
    content_item_id: contentItemId, format: 'portrait_4_5', storage_bucket: bucket, storage_path: path,
    public_url: url.publicUrl, mime_type: 'image/jpeg', width: poster.width, height: poster.height,
    file_size_bytes: poster.jpeg.length, render_metadata: { poster_only: true, source_url: sourceUrl },
  }, { onConflict: 'content_item_id,format' }).select('id').single();
  if (error) throw error;
  return { rows: [{ id: data.id, format: 'portrait_4_5', publicUrl: url.publicUrl, width: poster.width, height: poster.height }] };
}

function normSync(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Reconcile a queued or scheduled social post with live database changes in the source movie/play.
 * Automatically recognizes edits to synopsis, poster URL/image, cast, crew, title, watch links, etc.
 */
export async function syncContentItemWithSource(
  contentItemId: string,
  options: { force?: boolean } = {}
): Promise<{
  updated: boolean;
  changes: string[];
  contentItem?: any;
}> {
  const { data: item, error: itemError } = await supabase
    .from('social_content_items')
    .select('id,status,content_type,source_entity_type,source_entity_id,source_snapshot,title,destination_id')
    .eq('id', contentItemId)
    .maybeSingle();

  if (itemError) throw itemError;
  if (!item || !item.source_entity_id) {
    return { updated: false, changes: [] };
  }

  // Already published posts are locked historical records unless forced
  if (item.status === 'published' && !options.force) {
    return { updated: false, changes: [] };
  }

  // Check if item has video or carousel assets (we protect the media assets while allowing copy/metadata sync)
  const { data: existingVariants } = await supabase
    .from('social_platform_variants')
    .select('platform_options')
    .eq('content_item_id', contentItemId);
  const isVideoOrCarousel = (existingVariants || []).some(
    v => (v.platform_options as any)?.post_format === 'carousel' ||
         (v.platform_options as any)?.asset_format === 'video_vertical_9_16' ||
         Boolean((v.platform_options as any)?.video_url)
  );

  const oldSnapshot = (item.source_snapshot || {}) as Record<string, any>;
  const capturedAt = new Date().toISOString();
  let freshSnapshot: any = null;

  try {
    if (
      item.source_entity_type === 'film' ||
      ['where_to_watch', 'upcoming_movie', 'critics_say'].includes(item.content_type)
    ) {
      freshSnapshot = await loadUpcomingMovieSource(item.source_entity_id, capturedAt);
      if (oldSnapshot.criticReview && !freshSnapshot.criticReview) {
        freshSnapshot.criticReview = oldSnapshot.criticReview;
      }
    } else if (
      item.source_entity_type === 'play' ||
      item.content_type === 'whats_on_stage'
    ) {
      freshSnapshot = await loadPlaySource(item.source_entity_id, capturedAt);
    } else if (
      item.source_entity_type === 'person' ||
      ['actor_spotlight', 'birthday_spotlight'].includes(item.content_type)
    ) {
      freshSnapshot = await loadPersonSource(item.source_entity_id, capturedAt, item.content_type);
    }
  } catch (err: any) {
    console.warn(`[syncContentItemWithSource] Could not load fresh source for ${contentItemId}:`, err?.message);
    return { updated: false, changes: [] };
  }

  if (!freshSnapshot) {
    return { updated: false, changes: [] };
  }

  const changes: string[] = [];

  // 1. Synopsis check
  if (normSync(freshSnapshot.synopsis) !== normSync(oldSnapshot.synopsis)) {
    changes.push('synopsis');
  }

  // 2. Poster check
  if (normSync(freshSnapshot.posterUrl) !== normSync(oldSnapshot.posterUrl)) {
    changes.push('poster');
  }

  // 3. Backdrop check
  if (normSync(freshSnapshot.backdropUrl) !== normSync(oldSnapshot.backdropUrl)) {
    changes.push('backdrop');
  }

  // 4. Title check
  if (normSync(freshSnapshot.title) !== normSync(oldSnapshot.title)) {
    changes.push('title');
  }

  // 5. Tagline check
  if (normSync(freshSnapshot.tagline) !== normSync(oldSnapshot.tagline)) {
    changes.push('tagline');
  }

  // 6. Watch availability & release date
  if (
    normSync(freshSnapshot.watchAvailability) !== normSync(oldSnapshot.watchAvailability) ||
    normSync(freshSnapshot.releaseDate) !== normSync(oldSnapshot.releaseDate)
  ) {
    changes.push('watch_availability');
  }

  // 7. Cast changes (actors, character names, handles)
  const freshCastKey = JSON.stringify(
    (freshSnapshot.topCast || []).map((c: any) => ({
      name: normSync(c.name),
      handle: normSync(c.handle),
      tiktokHandle: normSync(c.tiktokHandle),
      character: normSync(c.character),
    }))
  );
  const oldCastKey = JSON.stringify(
    (oldSnapshot.topCast || []).map((c: any) => ({
      name: normSync(c.name),
      handle: normSync(c.handle),
      tiktokHandle: normSync(c.tiktokHandle),
      character: normSync(c.character),
    }))
  );
  if (freshCastKey !== oldCastKey) {
    changes.push('cast');
  }

  // 8. Crew changes (directors, producers, playwrights, handles)
  const freshCrewKey = JSON.stringify(
    (freshSnapshot.creditedPeople || []).map((c: any) => ({
      name: normSync(c.name),
      role: normSync(c.role),
      handle: normSync(c.instagramHandle || c.tiktokHandle),
    }))
  );
  const oldCrewKey = JSON.stringify(
    (oldSnapshot.creditedPeople || []).map((c: any) => ({
      name: normSync(c.name),
      role: normSync(c.role),
      handle: normSync(c.instagramHandle || c.tiktokHandle),
    }))
  );
  if (freshCrewKey !== oldCrewKey) {
    changes.push('crew');
  }

  // 9. Play-specific checks (venue, city, ticketUrl, performanceTime, run dates)
  if (freshSnapshot.kind === 'whats_on_stage') {
    if (normSync(freshSnapshot.ticketUrl) !== normSync(oldSnapshot.ticketUrl)) changes.push('ticket_url');
    if (normSync(freshSnapshot.venue) !== normSync(oldSnapshot.venue)) changes.push('venue');
    if (normSync(freshSnapshot.city) !== normSync(oldSnapshot.city)) changes.push('city');
    if (freshSnapshot.runStartDate !== oldSnapshot.runStartDate || freshSnapshot.runEndDate !== oldSnapshot.runEndDate) {
      changes.push('run_dates');
    }
    if (normSync(freshSnapshot.performanceTime) !== normSync(oldSnapshot.performanceTime)) changes.push('performance_time');
    if (
      normSync(freshSnapshot.playwright) !== normSync(oldSnapshot.playwright) ||
      normSync(freshSnapshot.director) !== normSync(oldSnapshot.director) ||
      normSync(freshSnapshot.producer) !== normSync(oldSnapshot.producer)
    ) {
      changes.push('theatre_creators');
    }
  }

  // 10. Person-specific checks
  if (freshSnapshot.kind === 'actor_spotlight' || freshSnapshot.kind === 'birthday_spotlight') {
    if (normSync(freshSnapshot.bio) !== normSync(oldSnapshot.bio)) changes.push('bio');
    if (normSync(freshSnapshot.handle) !== normSync(oldSnapshot.handle)) changes.push('handle');
    if (normSync(freshSnapshot.photoUrl) !== normSync(oldSnapshot.photoUrl)) changes.push('poster');
  }

  if (!changes.length && !options.force) {
    return { updated: false, changes: [] };
  }

  // If poster image URL changed (or force), fetch, prepare, and store new asset
  let newAssetId: string | null = null;
  let newAssetUrl: string | null = null;
  const posterUrlToFetch = freshSnapshot.posterUrl || (freshSnapshot as any).photoUrl;

  // If poster image URL changed (or force), fetch, prepare, and store new asset for single-card posts.
  // Video reels and carousels retain their media unless explicitly forced.
  if (!isVideoOrCarousel && (changes.includes('poster') || options.force) && posterUrlToFetch) {
    try {
      const rawImage = await downloadSocialImage(posterUrlToFetch);
      const poster = await preparePoster(rawImage);
      const assetResult = await storePosterAsset(item.id, poster, posterUrlToFetch);
      newAssetId = assetResult.rows[0]?.id || null;
      newAssetUrl = assetResult.rows[0]?.publicUrl || null;
    } catch (assetErr: any) {
      console.warn(`[syncContentItemWithSource] Portrait poster preparation skipped for ${contentItemId}:`, assetErr?.message);
      try {
        const renderResult = await renderAndStoreAssets({
          contentItemId: item.id,
          snapshot: freshSnapshot,
          templateVersion: 1,
          formats: ['square_1_1'],
        });
        newAssetId = renderResult.rows[0]?.id || null;
        newAssetUrl = renderResult.rows[0]?.publicUrl || null;
      } catch (renderErr: any) {
        console.warn(`[syncContentItemWithSource] Landscape template card render also failed for ${contentItemId}:`, renderErr?.message);
      }
    }
  }

  // Fetch variants to update copy and asset pointers
  const { data: variants, error: varError } = await supabase
    .from('social_platform_variants')
    .select('id,platform,caption,title,hashtags,selected_asset_id,platform_options,status')
    .eq('content_item_id', item.id);

  if (varError) throw varError;

  for (const variant of variants || []) {
    const freshContent = buildVariantContent({
      snapshot: freshSnapshot,
      platform: variant.platform as SocialPlatform,
      contentType: item.content_type,
    });

    const variantUpdates: Record<string, any> = variant.platform_options?.caption_locked ? {} : {
      caption: freshContent.caption,
      title: freshContent.title,
      hashtags: freshContent.hashtags,
    };

    // Strict Project Rule: Under NO condition set poster_only: true for films!
    // poster_only is strictly reserved for stage plays (whats_on_stage).
    const isStagePlayKind = item.content_type === 'whats_on_stage' || item.source_entity_type === 'play';
    if (newAssetId && isStagePlayKind && (variant.platform_options as any)?.asset_format !== 'video_vertical_9_16' && !(variant.platform_options as any)?.video_url) {
      variantUpdates.selected_asset_id = newAssetId;
      variantUpdates.platform_options = {
        ...(variant.platform_options || {}),
        poster_only: true,
        poster_source_url: posterUrlToFetch,
        asset_url: newAssetUrl || variant.platform_options?.asset_url,
      };
    }

    await supabase
      .from('social_platform_variants')
      .update(variantUpdates)
      .eq('id', variant.id);
  }

  // Update item title if title changed
  let updatedTitle = item.title;
  if (changes.includes('title')) {
    if (freshSnapshot.kind === 'whats_on_stage') {
      updatedTitle = `What's On Stage — ${freshSnapshot.title}`;
    } else if (item.content_type === 'where_to_watch') {
      updatedTitle = `Streaming Alert — ${freshSnapshot.title}`;
    } else {
      updatedTitle = `${freshSnapshot.title}`;
    }
  }

  // Update social_content_items row
  const { error: updateError } = await supabase
    .from('social_content_items')
    .update({
      source_snapshot: freshSnapshot,
      title: updatedTitle,
    })
    .eq('id', item.id);

  if (updateError) throw updateError;

  await insertSocialEvent({
    contentItemId: item.id,
    eventType: 'source_synced',
    eventData: {
      changes,
      sourceEntityType: item.source_entity_type,
      sourceEntityId: item.source_entity_id,
    },
  });

  return {
    updated: true,
    changes,
    contentItem: { ...item, source_snapshot: freshSnapshot, title: updatedTitle },
  };
}

export async function syncAllScheduledContentItems(statuses: string[] = ['scheduled', 'draft', 'ready_for_review', 'approved']): Promise<{
  scanned: number;
  updated: number;
  details: Array<{ contentItemId: string; title: string; changes: string[] }>;
}> {
  const { data: items, error } = await supabase
    .from('social_content_items')
    .select('id, title, status')
    .in('status', statuses)
    .order('created_at', { ascending: false });

  if (error) throw error;
  const details = [];
  let updatedCount = 0;

  for (const item of items || []) {
    try {
      const res = await syncContentItemWithSource(item.id);
      if (res.updated) {
        updatedCount++;
        details.push({ contentItemId: item.id, title: item.title, changes: res.changes });
      }
    } catch (err: any) {
      console.warn(`[syncAllScheduledContentItems] Failed to sync ${item.id}:`, err?.message);
    }
  }

  return { scanned: (items || []).length, updated: updatedCount, details };
}

export async function refreshStreamingPoster(contentItemId: string, refresh: boolean) {
  const { data: item, error } = await supabase.from('social_content_items')
    .select('id,status,content_type,source_entity_id,source_snapshot').eq('id', contentItemId).single();
  if (error) throw error;
  if (item.content_type !== 'where_to_watch') throw httpError(400, 'This is not a Streaming Alert');
  const { data: film, error: filmError } = await supabase.from('films').select('poster_url').eq('id', item.source_entity_id).single();
  if (filmError) throw filmError;
  const changed = film.poster_url !== item.source_snapshot?.posterUrl;
  if (!refresh) return { changed, posterUrl: film.poster_url };
  if (!['draft', 'approved', 'ready_for_review'].includes(item.status)) {
    throw httpError(409, 'Reopen this post for editing before updating its poster.');
  }
  const poster = await preparePoster(await downloadSocialImage(film.poster_url || ''));
  const assets = await storePosterAsset(item.id, poster, film.poster_url);
  const { data: variants, error: variantsError } = await supabase.from('social_platform_variants')
    .select('id,platform_options').eq('content_item_id', item.id);
  if (variantsError) throw variantsError;
  for (const variant of variants || []) {
    const { error: updateError } = await supabase.from('social_platform_variants').update({
      selected_asset_id: assets.rows[0].id,
      platform_options: { ...variant.platform_options, poster_only: true, poster_source_url: film.poster_url,
        post_format: 'single', carousel_assets: [], carousel_asset_urls: [] },
    }).eq('id', variant.id);
    if (updateError) throw updateError;
  }
  const { error: snapshotError } = await supabase.from('social_content_items')
    .update({ source_snapshot: { ...item.source_snapshot, posterUrl: film.poster_url } }).eq('id', item.id);
  if (snapshotError) throw snapshotError;
  return { changed: false, posterUrl: film.poster_url, assets: assets.rows };
}

/**
 * Select 6–7 top-performing weekly films for the Friday 4 PM WAT Weekend Watchlist carousel.
 * Combines:
 *  1) Other streaming platform releases from the past 7 days (up to 2, only if released this week),
 *  2) Currently showing cinema releases (`showtimes` >= today, up to 2), and
 *  3) Top YouTube releases from the past 7 days ranked by highest views + rating (filling to targetCount).
 * Widens the YouTube recency window (14d -> 30d) only if fewer than 6 total films exist in the 7-day window.
 */
export async function selectWeeklyWatchlistFilmIds(
  seedIds: string[] = [],
  targetCount = 7,
  now = new Date(),
): Promise<string[]> {
  const minCount = Math.min(6, targetCount);
  const todayIso = now.toISOString().slice(0, 10);
  const daysAgoIso = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const daysAgoDate = (days: number) => daysAgoIso(days).slice(0, 10);

  const normalizeKey = (title: string) =>
    String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const isUsableFilm = (f: any): boolean => {
    if (!f?.id || !f?.title) return false;
    const t = String(f.title).trim();
    if (/^(deleted|private)\s+video$/i.test(t)) return false;
    if (/\b(ep\.?|episode)\s*\d+\b/i.test(t)) return false;
    if (!f.poster_url || /(placeholder|no[-_ ]?poster|default[-_ ]?poster)/i.test(String(f.poster_url))) return false;
    return true;
  };

  const hasNonYoutubeStreaming = (f: any): boolean => {
    if (!f?.streaming_links || typeof f.streaming_links !== 'object') return false;
    const keys = Object.keys(f.streaming_links).filter((k) => {
      const val = f.streaming_links[k];
      return Boolean(val) && !/youtube/i.test(k);
    });
    return keys.length > 0;
  };

  const isYoutubeFilm = (f: any): boolean => Boolean(f?.youtube_watch_url || f?.source_video_id);

  const scoreFilm = (f: any): number => {
    const views = Math.max(0, Number(f.view_count || 0));
    const viewsScore = views > 0 ? Math.log10(1 + views) * 15 : 0;
    const bestRating = Math.max(
      Number(f.imdb_rating || 0),
      Number(f.average_rating || 0),
      Number(f.audience_rating || 0),
      Number(f.tmdb_rating || 0),
      Number(f.liked_percent || 0) / 10,
    );
    const ratingScore = bestRating > 0 ? bestRating * 10 : 0;
    return viewsScore + ratingScore;
  };

  const selected: Array<{ id: string; titleKey: string }> = [];
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  const tryAdd = (f: any): boolean => {
    if (!isUsableFilm(f)) return false;
    const key = normalizeKey(f.title);
    if (seenIds.has(f.id) || (key && seenTitles.has(key))) return false;
    seenIds.add(f.id);
    if (key) seenTitles.add(key);
    selected.push({ id: f.id, titleKey: key });
    return true;
  };

  const FILM_SELECT =
    'id,title,year,poster_url,release_date,created_at,view_count,average_rating,audience_rating,liked_percent,imdb_rating,tmdb_rating,youtube_watch_url,source_video_id,streaming_links,is_published';

  // 1. Streaming platform releases strictly from this week (past 7 days) — up to 2 picks
  const weekAgoIso = daysAgoIso(7);
  const weekAgoDate = daysAgoDate(7);
  const { data: recentFilms } = await supabase
    .from('films')
    .select(FILM_SELECT)
    .eq('is_published', true)
    .not('poster_url', 'is', null)
    .or(`release_date.gte.${weekAgoDate},created_at.gte.${weekAgoIso}`)
    .order('view_count', { ascending: false, nullsFirst: false })
    .limit(120);

  const weekPool = (recentFilms || []).filter(isUsableFilm);

  const streamingThisWeek = weekPool
    .filter((f: any) => hasNonYoutubeStreaming(f) && !isYoutubeFilm(f))
    .sort((a: any, b: any) => scoreFilm(b) - scoreFilm(a));

  let streamingAdded = 0;
  for (const f of streamingThisWeek) {
    if (streamingAdded >= 2 || selected.length >= targetCount) break;
    if (tryAdd(f)) streamingAdded += 1;
  }

  // 2. Currently showing in cinemas (`showtimes` with `show_date >= today` and `is_available = true`) — up to 2 picks
  const { data: activeShowtimes } = await supabase
    .from('showtimes')
    .select('film_id')
    .gte('show_date', todayIso)
    .eq('is_available', true)
    .limit(200);

  const cinemaFilmIds = [...new Set((activeShowtimes || []).map((s: any) => s.film_id).filter(Boolean))];
  if (cinemaFilmIds.length > 0 && selected.length < targetCount) {
    const { data: cinemaFilms } = await supabase
      .from('films')
      .select(FILM_SELECT)
      .in('id', cinemaFilmIds.slice(0, 40))
      .eq('is_published', true)
      .not('poster_url', 'is', null);

    const rankedCinema = (cinemaFilms || [])
      .filter(isUsableFilm)
      .sort((a: any, b: any) => scoreFilm(b) - scoreFilm(a));

    let cinemaAdded = 0;
    for (const f of rankedCinema) {
      if (cinemaAdded >= 2 || selected.length >= targetCount) break;
      if (tryAdd(f)) cinemaAdded += 1;
    }
  }

  // 3. YouTube releases from this week ranked by highest views + rating
  const youtubeThisWeek = weekPool
    .filter((f: any) => isYoutubeFilm(f))
    .sort((a: any, b: any) => scoreFilm(b) - scoreFilm(a));

  for (const f of youtubeThisWeek) {
    if (selected.length >= targetCount) break;
    tryAdd(f);
  }

  // 4. Fallback: if strict 7-day window yielded fewer than 6 total films, widen to 14d then 30d
  for (const windowDays of [14, 30]) {
    if (selected.length >= minCount) break;
    const cutoffIso = daysAgoIso(windowDays);
    const cutoffDate = daysAgoDate(windowDays);
    const { data: wider } = await supabase
      .from('films')
      .select(FILM_SELECT)
      .eq('is_published', true)
      .not('poster_url', 'is', null)
      .or(`release_date.gte.${cutoffDate},created_at.gte.${cutoffIso}`)
      .order('view_count', { ascending: false, nullsFirst: false })
      .limit(100);

    const rankedWider = (wider || [])
      .filter(isUsableFilm)
      .sort((a: any, b: any) => scoreFilm(b) - scoreFilm(a));

    for (const f of rankedWider) {
      if (selected.length >= targetCount) break;
      tryAdd(f);
    }
  }

  // Preserve any explicitly provided seed IDs if we somehow still have room
  for (const id of seedIds) {
    if (selected.length >= targetCount) break;
    if (id && !seenIds.has(id)) {
      seenIds.add(id);
      selected.push({ id, titleKey: '' });
    }
  }

  return selected.map((s) => s.id);
}

export function defaultContentTypeForSeries(seriesSlug: string, candidateType: string): SocialContentType {
  if (seriesSlug === 'critics_say' || seriesSlug === 'the_critic' || seriesSlug === 'one_film_two_takes') return 'critics_say';
  if (candidateType === 'play' || seriesSlug === 'whats_on_stage') return 'whats_on_stage';
  if (seriesSlug === 'audience_pulse') return 'audience_pulse';
  if (candidateType === 'person') return 'actor_spotlight';
  if (seriesSlug === 'where_to_watch') return 'where_to_watch';
  if (seriesSlug === 'weekend_watchlist') return 'weekend_watchlist';
  if (seriesSlug === 'film_conversation') return 'film_conversation';
  if (seriesSlug === 'new_and_upcoming' || seriesSlug === 'new_upcoming') return 'upcoming_movie';
  return 'where_to_watch';
}

export function defaultTemplateSlugForSeries(seriesSlug: string, candidateType: string): string {
  if (seriesSlug === 'critics_say' || seriesSlug === 'the_critic' || seriesSlug === 'one_film_two_takes') return 'critics-say-simple-v1';
  if (candidateType === 'play' || seriesSlug === 'whats_on_stage') return 'poster-only';
  const aliases: Record<string, string> = {
    behind_the_camera: 'behind-camera-simple-v1',
    film_conversation: 'film-conversation-simple-v1',
    new_and_upcoming: 'new-upcoming-simple-v1',
    one_film_two_takes: 'one-film-two-takes-simple-v1',
    stage_to_screen: 'stage-to-screen-simple-v1',
    the_critic: 'critic-spotlight-simple-v1',
    filmography: 'filmography-simple-v1',
    weekend_watchlist: 'weekend-watchlist-simple-v1',
    critics_say: 'critics-say-simple-v1',
    whats_on_stage: 'poster-only',
    where_to_watch: 'where-to-watch-simple-v1',
    you_know_the_face: 'you-know-the-face-simple-v1',
    audience_pulse: 'audience-pulse-v1',
  };
  return aliases[seriesSlug] || (candidateType === 'person' ? 'you-know-the-face-simple-v1' : 'new-upcoming-simple-v1');
}

/**
 * Renders every format for a content item, uploads each PNG to the asset
 * bucket, and records a `social_assets` row per format.
 *
 * Storage paths are keyed by content item and format, and uploads use upsert so
 * regenerating an item overwrites its assets instead of orphaning them.
 */
async function renderAndStoreAssets(input: {
  contentItemId: string;
  snapshot: SocialSourceSnapshot;
  templateSlug?: string | null;
  templateVersion?: number | null;
  formats: SocialAssetFormat[];
}): Promise<{ rows: StoredAsset[]; carouselAssets?: Record<string, StoredAsset[]>; error?: string }> {
  const bucket = getAssetBucket();

  try {
    const rendered = await renderSnapshotAssets({
      snapshot: input.snapshot,
      formats: input.formats,
      templateSlug: input.templateSlug,
    });
    const rows: StoredAsset[] = [];
    const carouselAssets: Record<string, StoredAsset[]> = {};

    for (const asset of rendered) {
      const storagePath = `${input.contentItemId}/${asset.format}${asset.slide && asset.slide > 1 ? `-slide-${asset.slide}` : ''}.png`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(storagePath, asset.png, { contentType: 'image/png', upsert: true });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(storagePath);

      // Carousel slides share a format, so only the first slide is represented
      // by a social_assets row; all slides remain addressable by their storage URL.
      const shouldPersistRow = !asset.slide || asset.slide === 1;
      const { data: assetRow, error: assetError } = shouldPersistRow ? await supabase
        .from('social_assets')
        .upsert(
          {
            content_item_id: input.contentItemId,
            format: asset.format,
            storage_bucket: bucket,
            storage_path: storagePath,
            public_url: urlData.publicUrl,
            mime_type: 'image/png',
            width: asset.width,
            height: asset.height,
            file_size_bytes: asset.png.length,
            template_version: input.templateVersion,
            render_metadata: { used_artwork: asset.usedArtwork },
          },
          { onConflict: 'content_item_id,format' },
        )
        .select('id')
        .single() : { data: { id: `${input.contentItemId}-${asset.format}-${asset.slide}` }, error: null };

      if (assetError) throw assetError;

      const stored: StoredAsset = {
        id: assetRow.id,
        format: asset.format,
        publicUrl: urlData.publicUrl,
        width: asset.width,
        height: asset.height,
        slide: asset.slide,
      };
      if (asset.slide) (carouselAssets[asset.format] ||= []).push(stored);
      if (!asset.slide || asset.slide === 1) rows.push(stored);
    }

    return { rows, carouselAssets };
  } catch (err) {
    return { rows: [], error: (err as Error).message || 'unknown render error' };
  }
}

/**
 * Creates one content item plus a draft variant per requested platform.
 *
 * The item is inserted as `generating` and only moves to `draft` once its
 * variants exist, so a failure part-way through leaves an obviously incomplete
 * item rather than an empty one that looks ready to review. Asset rendering
 * will later slot into that same `generating` window.
 */
export async function generateSocialDraft(
  input: {
    contentType: SocialContentType;
    sourceEntityId: string;
    sourceEntityType?: 'person' | 'film' | 'play';
    sourceEntityIds?: string[];
    criticReviewId?: string | null;
    templateSlug: string;
    platforms: SocialPlatform[];
    destinationId?: string | null;
    isAdHoc?: boolean;
    skipAssets?: boolean;
  },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  const sourceEntityType = input.sourceEntityType || SOURCE_ENTITY_TYPES[input.contentType];
  const capturedAt = new Date().toISOString();

  // For stage plays alone, strictly bypass template designs and post using the poster alone with copy
  const isStagePlay =
    (sourceEntityType === 'play' ||
    input.contentType === 'whats_on_stage') && input.contentType !== 'critics_say';

  const requestedTemplateSlug = isStagePlay ? 'poster-only' : input.templateSlug;

  const { data: template, error: templateError } = requestedTemplateSlug === 'poster-only'
    ? { data: null, error: null }
    : await supabase
        .from('social_templates')
        .select('id,slug,version,is_active,template_config')
        .eq('slug', requestedTemplateSlug)
        .maybeSingle();

  if (templateError) throw templateError;
  // If stage play or no graphic template matches, fall back to pure portrait-poster mode.
  const effectiveTemplate = isStagePlay
    ? {
        id: null,
        slug: 'poster-only',
        version: 1,
        is_active: true,
        template_config: { formats: ['portrait_4_5'] },
      }
    : (template || (isHtmlSocialTemplate(requestedTemplateSlug)
        ? {
            id: null,
            slug: requestedTemplateSlug,
            version: 1,
            is_active: true,
            template_config: {
              renderer: 'html',
              formats: htmlTemplateFormats(requestedTemplateSlug),
            },
          }
        : {
            id: null,
            slug: 'poster-only',
            version: 1,
            is_active: true,
            template_config: { formats: ['portrait_4_5'] },
          }));

  let snapshot =
    sourceEntityType === 'person'
      ? await loadPersonSource(input.sourceEntityId, capturedAt, input.contentType)
      : sourceEntityType === 'play'
        ? await loadPlaySource(input.sourceEntityId, capturedAt)
        : await loadUpcomingMovieSource(input.sourceEntityId, capturedAt);

  if (input.contentType === 'weekend_watchlist' && snapshot.kind === 'upcoming_movie') {
    const requestedIds = input.sourceEntityIds?.length ? [...new Set(input.sourceEntityIds)] : [];
    const filmIds = requestedIds.length >= 6
      ? requestedIds.slice(0, 8)
      : await selectWeeklyWatchlistFilmIds(requestedIds.length ? requestedIds : [input.sourceEntityId], 7);
    const uniqueFilmIds = [...new Set(filmIds)].slice(0, 8);
    const films = await Promise.all(uniqueFilmIds.map(id => loadUpcomingMovieSource(id, capturedAt)));
    const validFilms = films.filter(Boolean);
    if (validFilms.length > 0) {
      snapshot = { ...validFilms[0], watchlistPicks: validFilms.map(watchlistPickFrom) };
    }
  }

  if (input.contentType === 'critics_say' && input.criticReviewId && snapshot.kind === 'upcoming_movie') {
    snapshot = {
      ...snapshot,
      criticReview: await loadSelectedCriticReview(input.sourceEntityId, input.criticReviewId),
    };
  }

  // Pure portrait-poster mode is explicit. Having a poster is source material
  // for an editorial template, not permission to bypass that template, EXCEPT for stage plays
  // which strictly use the poster alone and copy.
  const isPosterKind = snapshot.kind === 'upcoming_movie' || snapshot.kind === 'whats_on_stage';
  const posterSourceUrl = isPosterKind ? (snapshot as any).posterUrl : (snapshot as any).photoUrl;
  const posterOnly = (effectiveTemplate.slug === 'poster-only' || isStagePlay) && !input.skipAssets && Boolean(posterSourceUrl);
  const poster = posterOnly
    ? await preparePoster(await downloadSocialImage(posterSourceUrl)).catch((err: any) => {
        console.warn(`[generateSocialDraft] Poster preparation rejected for ${posterSourceUrl}:`, err.message);
        return null;
      })
    : null;
  const warnings = collectSnapshotWarnings(snapshot);
  const title =
    snapshot.kind === 'actor_spotlight'
      ? ((input.contentType as string) === 'behind_the_camera'
          ? `Behind The Camera — ${snapshot.name}`
          : (input.contentType as string) === 'you_know_the_face'
            ? `You Know The Face — ${snapshot.name}`
            : (input.contentType as string) === 'filmography'
              ? `Filmography — ${snapshot.name}`
              : `Actor Spotlight — ${snapshot.name}`)
      : snapshot.kind === 'birthday_spotlight'
        ? `Birthday Spotlight — ${snapshot.name}`
        : snapshot.kind === 'whats_on_stage'
          ? `What's On Stage — ${snapshot.title}`
          : input.contentType === 'weekend_watchlist'
            ? `Weekend Watchlist — ${snapshot.title}`
            : `${input.contentType === 'where_to_watch' ? 'Streaming Alert' : 'Upcoming Movie'} — ${snapshot.title}`;

  const { data: contentItem, error: insertError } = await supabase
    .from('social_content_items')
    .insert({
      content_type: input.contentType,
      title,
      source_entity_type: sourceEntityType,
      source_entity_id: input.sourceEntityId,
      source_snapshot: snapshot,
      template_id: effectiveTemplate.id,
      destination_id: input.destinationId || null,
      status: 'generating',
      generation_method: posterOnly ? 'poster_only' : 'template',
      generation_notes: warnings.length ? warnings.join(' ') : null,
      created_by: actor.id,
    })
    .select('id')
    .single();

  if (insertError) throw insertError;

  // Assets are rendered inside the `generating` window, before variants exist,
  // because each variant needs to point at one. A render failure degrades to a
  // caption-only draft rather than failing generation — the item is still
  // reviewable and can be re-rendered later.
  const assets = poster
    ? await storePosterAsset(contentItem.id, poster, posterSourceUrl || (snapshot as any).posterUrl)
    : input.skipAssets
    ? { rows: [] as StoredAsset[] }
    : isStagePlay
    ? { rows: [] as StoredAsset[], error: 'Poster preparation failed for stage play. Stage plays require a portrait poster alone.' }
    : (effectiveTemplate.slug === 'poster-only' && !isPosterKind)
    ? { rows: [] as StoredAsset[] }
    : await renderAndStoreAssets({
        contentItemId: contentItem.id,
        snapshot,
        templateSlug: effectiveTemplate.slug === 'poster-only' ? null : effectiveTemplate.slug,
        templateVersion: effectiveTemplate.version,
        formats: templateFormats(effectiveTemplate.template_config, effectiveTemplate.slug),
      });

  if (assets.error) warnings.push(`Asset rendering failed: ${assets.error}`);

  const assetIdByFormat = new Map<string, string>(assets.rows.map(row => [row.format as string, row.id]));
  const availableFormats: string[] = assets.rows.map(row => row.format);

  const variantRows = input.platforms.map(platform => {
    const content = buildVariantContent({ snapshot, platform, contentType: input.contentType });
    const format = preferredAssetFormat(platform, availableFormats);
    const slideAssets = format ? (assets.carouselAssets?.[format] || []) : [];
    const isSpotlight = ['actor_spotlight', 'birthday_spotlight', 'filmography', 'behind_the_camera', 'you_know_the_face'].includes(input.contentType);
    const useCarousel = (isSpotlight || input.contentType === 'critics_say' || input.contentType === 'weekend_watchlist' || slideAssets.length >= 2) && platform !== 'tiktok' && slideAssets.length >= 2;
    const igTagUsernames = platform === 'instagram' && format !== 'video_vertical_9_16'
      ? extractInstagramTagUsernames(snapshot, content.caption)
      : [];
    return {
      content_item_id: contentItem.id,
      platform,
      status: input.isAdHoc ? 'approved' : 'draft',
      caption: content.caption,
      title: content.title,
      hashtags: content.hashtags,
      ...(igTagUsernames.length ? { mentions: igTagUsernames.map(u => `@${u}`) } : {}),
      selected_asset_id: format ? assetIdByFormat.get(format) ?? null : null,
      platform_options: {
        ...(poster ? { poster_source_url: (snapshot as any).posterUrl, poster_only: true } : { poster_only: false }),
        caption_limit: PLATFORM_CAPTION_LIMITS[platform].captionLimit,
        asset_format: format,
        ...(igTagUsernames.length ? { user_tags: igTagUsernames.map(username => ({ username })) } : {}),
        ...(useCarousel
          ? {
              post_format: 'carousel',
              carousel_assets: slideAssets.map((asset, index) => ({
                id: asset.id,
                publicUrl: asset.publicUrl,
                mediaType: 'image',
                position: index,
                format: asset.format,
              })),
              carousel_asset_urls: slideAssets.map(asset => asset.publicUrl),
            }
          : { post_format: 'single' }),
      },
    };
  });

  const { data: variants, error: variantError } = await supabase
    .from('social_platform_variants')
    .insert(variantRows)
    .select('id,platform,status,caption,title,hashtags,selected_asset_id,platform_options');

  if (variantError) {
    // Leave the item behind in a terminal state instead of deleting it, so the
    // failure stays visible in the dashboard and the event log explains it.
    await supabase.from('social_content_items').update({ status: 'failed' }).eq('id', contentItem.id);
    await insertSocialEvent({
      contentItemId: contentItem.id,
      eventType: 'draft_generation_failed',
      eventData: { error: variantError.message },
    });
    throw variantError;
  }

  await supabase.from('social_content_items').update({ status: input.isAdHoc ? 'approved' : 'draft' }).eq('id', contentItem.id);

  await insertSocialEvent({
    contentItemId: contentItem.id,
    eventType: 'draft_generated',
    eventData: {
      actor_id: actor.id,
      content_type: input.contentType,
      template_slug: effectiveTemplate.slug,
      platforms: input.platforms,
      source_entity_ids: input.sourceEntityIds || [input.sourceEntityId],
      critic_review_id: input.criticReviewId || null,
      warnings,
    },
  });

  return {
    contentItem: { id: contentItem.id, title, status: input.isAdHoc ? 'approved' : 'draft', contentType: input.contentType },
    variants: variants || [],
    assets: assets.rows,
    warnings,
  };
}

/** Review actions a full admin can take, and the status each moves an item to. */
const REVIEW_ACTIONS = {
  submit: 'ready_for_review',
  approve: 'approved',
  reject: 'rejected',
  reopen: 'draft',
} as const;

export type SocialReviewAction = keyof typeof REVIEW_ACTIONS;

export function isSocialReviewAction(value: unknown): value is SocialReviewAction {
  return typeof value === 'string' && value in REVIEW_ACTIONS;
}

/** Saves an administrator's final caption without regenerating the draft artwork. */
export async function updateSocialVariantCaption(
  input: { variantId: string; caption: string },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  const caption = typeof input.caption === 'string' ? input.caption.trim() : '';
  if (!caption) throw httpError(400, 'Caption cannot be empty');

  const { data: variant, error } = await supabase
    .from('social_platform_variants')
    .select('id,content_item_id,platform,status')
    .eq('id', input.variantId)
    .maybeSingle();

  if (error) throw error;
  if (!variant) throw httpError(404, 'Platform caption was not found');
  if (['publishing', 'published'].includes(variant.status)) {
    throw httpError(409, 'A caption cannot be changed after publishing has started');
  }

  const platform = variant.platform as SocialPlatform;
  const limit = PLATFORM_CAPTION_LIMITS[platform]?.captionLimit || 2200;
  if (caption.length > limit) {
    throw httpError(400, `Caption exceeds the ${limit}-character limit for ${platform}`);
  }

  const { error: updateError } = await supabase
    .from('social_platform_variants')
    .update({ caption })
    .eq('id', variant.id);
  if (updateError) throw updateError;

  await insertSocialEvent({
    contentItemId: variant.content_item_id,
    eventType: 'caption_edited',
    eventData: { actor_id: actor.id, platform, variant_id: variant.id },
  });

  return { success: true, id: variant.id, platform, caption };
}

export async function updateSocialVariantOptions(
  input: { variantId: string; options?: Record<string, unknown>; status?: string },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const { data: variant, error } = await supabase
    .from('social_platform_variants')
    .select('id,content_item_id,platform,status,platform_options')
    .eq('id', input.variantId)
    .maybeSingle();
  if (error) throw error;
  if (!variant) throw httpError(404, 'Platform post was not found');
  if (['publishing', 'published', 'uploaded_as_draft'].includes(variant.status)) {
    throw httpError(409, 'Publishing has already started, so these settings can no longer be changed');
  }

  const updates: Record<string, unknown> = {};

  if (input.status && ['draft', 'cancelled', 'scheduled'].includes(input.status)) {
    updates.status = input.status;
  }

  if (input.options && typeof input.options === 'object') {
    const nextOptions = { ...(variant.platform_options || {}) } as Record<string, unknown>;
    if (variant.platform === 'tiktok' && input.options.tiktok) {
      const raw = (input.options.tiktok || {}) as Record<string, unknown>;
      const privacyLevels = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];
      const postModes = ['DIRECT_POST', 'MEDIA_UPLOAD'];
      nextOptions.tiktok = {
        privacy_level: privacyLevels.includes(String(raw.privacy_level)) ? raw.privacy_level : 'SELF_ONLY',
        post_mode: postModes.includes(String(raw.post_mode)) ? raw.post_mode : 'DIRECT_POST',
        disable_comment: Boolean(raw.disable_comment),
        disable_duet: Boolean(raw.disable_duet),
        disable_stitch: Boolean(raw.disable_stitch),
        auto_add_music: Boolean(raw.auto_add_music),
        brand_content_toggle: Boolean(raw.brand_content_toggle),
        brand_organic_toggle: Boolean(raw.brand_organic_toggle),
        is_aigc: Boolean(raw.is_aigc),
        photo_cover_index: Math.max(0, Math.floor(Number(raw.photo_cover_index) || 0)),
        video_cover_timestamp_ms: Math.max(0, Math.floor(Number(raw.video_cover_timestamp_ms) || 0)),
      };
    } else {
      Object.assign(nextOptions, input.options);
    }
    updates.platform_options = nextOptions;
  }

  if (Object.keys(updates).length > 0) {
    const { error: updateError } = await supabase
      .from('social_platform_variants')
      .update(updates)
      .eq('id', variant.id);
    if (updateError) throw updateError;
  }

  await insertSocialEvent({
    contentItemId: variant.content_item_id,
    platformVariantId: variant.id,
    eventType: 'platform_options_edited',
    eventData: { actor_id: actor.id, platform: variant.platform, updates },
  });

  return {
    success: true,
    id: variant.id,
    platform: variant.platform,
    status: (updates.status as string) || variant.status,
    platformOptions: updates.platform_options || variant.platform_options,
  };
}

const NON_EDITABLE_CONTENT_STATUSES = ['publishing', 'partially_published', 'published'] as const;
const NON_EDITABLE_VARIANT_STATUSES = ['publishing', 'published', 'uploaded_as_draft'] as const;

async function assertContentItemCanBeChanged(contentItemId: string) {
  const { data: item, error } = await supabase
    .from('social_content_items')
    .select('id,title,status,social_platform_variants(id,status,platform)')
    .eq('id', contentItemId)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw httpError(404, 'Content item not found');
  if (NON_EDITABLE_CONTENT_STATUSES.includes(item.status as any)) {
    throw httpError(409, 'This post can no longer be changed because publishing has started');
  }

  const variants = asArray(item.social_platform_variants as any[]);
  if (variants.some(variant => NON_EDITABLE_VARIANT_STATUSES.includes(variant.status as any))) {
    throw httpError(409, 'This post can no longer be changed because one of its platform posts is already publishing or published');
  }

  const variantIds = variants.map(variant => variant.id);
  if (variantIds.length) {
    const { count, error: jobError } = await supabase
      .from('social_publish_jobs')
      .select('id', { count: 'exact', head: true })
      .in('platform_variant_id', variantIds)
      .eq('status', 'processing');
    if (jobError) throw jobError;
    if (count) throw httpError(409, 'This post is being published right now and can no longer be changed');
  }

  return { item, variants, variantIds };
}

/** Returns any pre-publication queue item to an editable draft without regenerating it. */
export async function prepareSocialContentItemForEdit(
  input: { contentItemId: string },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const { item, variantIds } = await assertContentItemCanBeChanged(input.contentItemId);
  const now = new Date().toISOString();

  if (variantIds.length) {
    const { error: jobError } = await supabase
      .from('social_publish_jobs')
      .update({ status: 'cancelled', completed_at: now })
      .in('platform_variant_id', variantIds)
      .in('status', ['queued', 'retrying']);
    if (jobError) throw jobError;

    const { error: variantError } = await supabase
      .from('social_platform_variants')
      .update({ status: 'draft', scheduled_for: null })
      .in('id', variantIds)
      .in('status', ['draft', 'approved', 'scheduled', 'failed', 'skipped']);
    if (variantError) throw variantError;
  }

  const { error: updateError } = await supabase
    .from('social_content_items')
    .update({
      status: 'draft',
      approved_by: null,
      approved_at: null,
      rejected_by: null,
      rejected_at: null,
      rejection_reason: null,
    })
    .eq('id', input.contentItemId);
  if (updateError) throw updateError;

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'queue_item_opened_for_edit',
    eventData: { actor_id: actor.id, from: item.status, cancelled_schedule: item.status === 'scheduled' },
  });

  return { id: item.id, title: item.title, from: item.status, status: 'draft' };
}

/** Saves the queue editor's title and platform captions in one guarded request. */
export async function updateSocialContentItemDraft(
  input: { contentItemId: string; title: string; variants: Array<{ id: string; caption: string }> },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const title = String(input.title || '').trim();
  if (!title) throw httpError(400, 'Post title cannot be empty');
  if (title.length > 180) throw httpError(400, 'Post title is too long');

  const { variants: existingVariants } = await assertContentItemCanBeChanged(input.contentItemId);
  const existingById = new Map(existingVariants.map(variant => [variant.id, variant]));
  const updates = Array.isArray(input.variants) ? input.variants : [];
  if (!updates.length) throw httpError(400, 'At least one platform caption is required');

  for (const update of updates) {
    const existing = existingById.get(update.id);
    if (!existing) throw httpError(400, 'A platform caption does not belong to this post');
    const caption = String(update.caption || '').trim();
    if (!caption) throw httpError(400, 'Platform captions cannot be empty');
    const platform = (existing as any).platform as SocialPlatform;
    const limit = PLATFORM_CAPTION_LIMITS[platform]?.captionLimit || 2200;
    if (caption.length > limit) throw httpError(400, `${platform} caption exceeds ${limit} characters`);
  }

  const { error: itemError } = await supabase
    .from('social_content_items')
    .update({ title })
    .eq('id', input.contentItemId);
  if (itemError) throw itemError;

  for (const update of updates) {
    const { error: variantError } = await supabase
      .from('social_platform_variants')
      .update({ caption: String(update.caption).trim() })
      .eq('id', update.id)
      .eq('content_item_id', input.contentItemId);
    if (variantError) throw variantError;
  }

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'queue_item_edited',
    eventData: { actor_id: actor.id, variant_ids: updates.map(update => update.id) },
  });

  return { success: true, id: input.contentItemId, title, status: 'draft' };
}

/** Permanently removes an unpublished queue item and its database-owned render files. */
export async function deleteSocialContentItem(
  input: { contentItemId: string },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const { item, variantIds } = await assertContentItemCanBeChanged(input.contentItemId);

  if (variantIds.length) {
    const { error: jobError } = await supabase
      .from('social_publish_jobs')
      .update({ status: 'cancelled', completed_at: new Date().toISOString() })
      .in('platform_variant_id', variantIds)
      .in('status', ['queued', 'retrying']);
    if (jobError) throw jobError;
  }

  await cleanupContentItemAssets(input.contentItemId).catch(error => {
    console.warn(`Social Studio: queue item ${item.id} cleanup was incomplete`, error);
  });

  // Detach any calendar slot referencing this content item and reset it to planned
  await supabase
    .from('social_calendar')
    .update({
      draft_id: null,
      status: 'planned',
      notes: null,
      subject_entity_id: null,
      subject_entity_type: null,
    })
    .eq('draft_id', input.contentItemId);

  const { error: deleteError } = await supabase
    .from('social_content_items')
    .delete()
    .eq('id', input.contentItemId);
  if (deleteError) throw deleteError;

  return { success: true, id: item.id, title: item.title, deletedBy: actor.id };
}

/**
 * Permanently cancels and deletes a scheduled post and/or reverts its calendar slot back to available.
 */
export async function deleteEditorialCalendarPost(
  input: {
    slotId?: string;
    contentItemId?: string;
    deleteSlot?: boolean;
  },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  let targetSlot: any = null;
  let targetContentItemId = input.contentItemId || null;

  if (input.slotId) {
    const { data: slot, error: slotErr } = await supabase
      .from('social_calendar')
      .select('id, draft_id, status, source, subject_entity_id')
      .eq('id', input.slotId)
      .maybeSingle();
    if (slotErr) throw slotErr;
    if (slot) {
      targetSlot = slot;
      if (!targetContentItemId && slot.draft_id) {
        targetContentItemId = slot.draft_id;
      }
    }
  }

  // If content item ID is not known, but slot has subject_entity_id, look up active draft
  if (!targetContentItemId && targetSlot?.subject_entity_id) {
    const { data: matchedDraft } = await supabase
      .from('social_content_items')
      .select('id')
      .eq('source_entity_id', targetSlot.subject_entity_id)
      .in('status', ['draft', 'approved', 'scheduled'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (matchedDraft) {
      targetContentItemId = matchedDraft.id;
    }
  }

  // 1. If there is a target content item, cancel jobs, clean up assets and delete it
  if (targetContentItemId) {
    try {
      const { item, variantIds } = await assertContentItemCanBeChanged(targetContentItemId);

      if (variantIds.length) {
        await supabase
          .from('social_publish_jobs')
          .update({ status: 'cancelled', completed_at: new Date().toISOString() })
          .in('platform_variant_id', variantIds)
          .in('status', ['queued', 'retrying', 'processing']);
      }

      await cleanupContentItemAssets(targetContentItemId).catch(err => {
        console.warn(`[deleteEditorialCalendarPost] Asset cleanup warning for ${targetContentItemId}:`, err?.message);
      });

      await supabase
        .from('social_content_items')
        .delete()
        .eq('id', targetContentItemId);
    } catch (itemErr: any) {
      console.warn(`[deleteEditorialCalendarPost] Could not delete content item ${targetContentItemId}:`, itemErr?.message || itemErr);
    }
  }

  // 2. Revert or delete the calendar slot
  if (targetSlot) {
    const shouldDeleteRow = input.deleteSlot !== false;
    if (shouldDeleteRow) {
      try {
        await supabase
          .from('social_drafts')
          .delete()
          .eq('calendar_id', targetSlot.id);
      } catch {}

      await supabase
        .from('social_calendar')
        .delete()
        .eq('id', targetSlot.id);
    } else {
      await supabase
        .from('social_calendar')
        .update({
          draft_id: null,
          status: 'planned',
          notes: null,
          subject_entity_id: null,
          subject_entity_type: null,
        })
        .eq('id', targetSlot.id);
    }
  } else if (input.slotId) {
    await supabase
      .from('social_calendar')
      .delete()
      .eq('id', input.slotId);
  }

  // 3. Clear any other calendar slots pointing to this content item
  if (targetContentItemId) {
    await supabase
      .from('social_calendar')
      .update({
        draft_id: null,
        status: 'planned',
        notes: null,
        subject_entity_id: null,
        subject_entity_type: null,
      })
      .eq('draft_id', targetContentItemId);
  }

  return {
    success: true,
    slotId: input.slotId || targetSlot?.id || null,
    contentItemId: targetContentItemId,
    deletedBy: actor.id,
  };
}

/**
 * Moves a content item through the review states.
 *
 * The legal moves live in `transitions.ts` and are enforced here rather than in
 * the UI, so a stale browser tab cannot approve an item somebody else already
 * rejected. Variants follow the item: approving an item approves its draft
 * variants, which is what makes them eligible for scheduling.
 */
export async function reviewContentItem(
  input: { contentItemId: string; action: SocialReviewAction; reason?: string | null },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  const target = REVIEW_ACTIONS[input.action];
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';

  if (input.action === 'reject' && !reason) {
    throw httpError(400, 'A rejection reason is required');
  }

  const { data: item, error } = await supabase
    .from('social_content_items')
    .select('id,status,title')
    .eq('id', input.contentItemId)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw httpError(404, 'Content item not found');

  // The transition table permits self-transitions, which for a review action
  // would silently re-stamp approved_by/approved_at and lose the original
  // reviewer. A no-op review is a mistake, so it is refused outright.
  if (item.status === target) {
    throw httpError(409, `Content item is already ${target}`);
  }

  try {
    assertContentTransition(item.status as SocialContentStatus, target as SocialContentStatus);
  } catch (transitionError) {
    throw httpError(409, (transitionError as Error).message);
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: target };

  if (input.action === 'approve') {
    patch.approved_by = actor.id;
    patch.approved_at = now;
    patch.rejection_reason = null;
  } else if (input.action === 'reject') {
    patch.rejected_by = actor.id;
    patch.rejected_at = now;
    patch.rejection_reason = reason;
  } else if (input.action === 'reopen') {
    // Reopening clears the previous verdict so the next reviewer starts clean.
    patch.approved_by = null;
    patch.approved_at = null;
    patch.rejected_by = null;
    patch.rejected_at = null;
    patch.rejection_reason = null;
  }

  const { error: updateError } = await supabase
    .from('social_content_items')
    .update(patch)
    .eq('id', input.contentItemId);
  if (updateError) throw updateError;

  // Approval cascades to variants so the scheduler has something to pick up;
  // reopening pulls them back to draft. Only untouched variants move, so a
  // variant already published or skipped is left alone.
  if (input.action === 'approve') {
    await supabase
      .from('social_platform_variants')
      .update({ status: 'approved' })
      .eq('content_item_id', input.contentItemId)
      .eq('status', 'draft');
  } else if (input.action === 'reopen') {
    await supabase
      .from('social_platform_variants')
      .update({ status: 'draft' })
      .eq('content_item_id', input.contentItemId)
      .eq('status', 'approved');
  }

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: `review_${input.action}`,
    eventData: { actor_id: actor.id, from: item.status, to: target, reason: reason || null },
  });

  return { id: item.id, title: item.title, from: item.status, status: target };
}

/**
 * Schedules an approved item for publication.
 *
 * Writes `scheduled_for` on every approved variant, moves them to `scheduled`,
 * and enqueues one `social_publish_jobs` row each. The publisher already drains
 * that queue, so this is the last link in the chain.
 *
 * Jobs carry a deterministic idempotency key of
 * `social:<item>:<platform>:<time>`, and the column is unique — rescheduling to
 * the same instant cannot double-post.
 */
export async function scheduleContentItem(
  input: { contentItemId: string; scheduledFor: string },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  const when = new Date(input.scheduledFor);
  if (Number.isNaN(when.getTime())) throw httpError(400, 'scheduledFor must be a valid date');

  // A minute of slack absorbs clock skew between the browser and the server.
  if (when.getTime() < Date.now() - 60_000) {
    throw httpError(400, 'scheduledFor is in the past');
  }

  const { data: item, error } = await supabase
    .from('social_content_items')
    .select('id,status,title,destination_id,content_type')
    .eq('id', input.contentItemId)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw httpError(404, 'Content item not found');

  // Scheduling is idempotent for already-scheduled posts. This is important
  // for the Publish Now action, which may be called by an older cached client
  // that still sends a schedule request before invoking the publisher.
  if (item.status === 'scheduled') {
    return { id: item.id, title: item.title, status: item.status, alreadyScheduled: true };
  }

  // Keep one-click scheduling while still honouring the review state machine and
  // recording both audit events. A draft cannot legally jump straight to
  // approved; it must first become ready_for_review.
  if (item.status === 'draft') {
    await reviewContentItem({ contentItemId: input.contentItemId, action: 'submit' }, actor);
    item.status = 'ready_for_review';
  }

  if (item.status === 'ready_for_review') {
    await reviewContentItem({ contentItemId: input.contentItemId, action: 'approve' }, actor);
    item.status = 'approved';
  }

  if (item.status !== 'approved') {
    throw httpError(409, `Only approved items can be scheduled (this one is ${item.status})`);
  }

  try {
    assertContentTransition(item.status as SocialContentStatus, 'scheduled');
  } catch (transitionError) {
    throw httpError(409, (transitionError as Error).message);
  }

  const { data: variants, error: variantError } = await supabase
    .from('social_platform_variants')
    .select('id,platform,status,selected_asset_id,platform_options')
    .eq('content_item_id', input.contentItemId)
    .eq('status', 'approved');

  if (variantError) throw variantError;
  if (!variants?.length) throw httpError(409, 'No approved variants to schedule');
  assertCarouselVariantsReady(variants);

  for (const variant of variants) {
    if (getSocialPublishMode() === 'live') {
      try {
        const connectionId = await resolveDestinationConnection(item.destination_id, variant.platform, item.content_type);
        const { error: routeError } = await supabase.from('social_platform_variants').update({ connection_id: connectionId }).eq('id', variant.id);
        if (routeError) throw routeError;
      } catch (connErr: any) {
        console.warn(`[social_studio] Platform "${variant.platform}" connection requires attention: ${connErr?.message || connErr}.`);
        await supabase
          .from('social_platform_variants')
          .update({
            status: 'error',
            error_message: connErr?.message || 'Connection requires reconnection'
          })
          .eq('id', variant.id);
      }
    }
    const isCarousel = variant.platform_options?.post_format === 'carousel';
    const urls = isCarousel && Array.isArray(variant.platform_options?.carousel_asset_urls)
      ? variant.platform_options.carousel_asset_urls.filter((url: unknown) => typeof url === 'string')
      : [];
    if (isCarousel && urls.length > 1) {
      const limit = variant.platform === 'threads' ? 20 : variant.platform === 'tiktok' ? 35 : 10;
      if (urls.length > limit) {
        throw httpError(400, `${variant.platform} allows at most ${limit} carousel items; this draft has ${urls.length}`);
      }
      const containsVideo = urls.some((url: string) => /\.mp4(?:$|\?)/i.test(url));
      if (containsVideo && ['facebook', 'tiktok'].includes(variant.platform)) {
        throw httpError(400, `${variant.platform} does not support video inside a carousel. Use images only or remove that platform.`);
      }
    }
  }

  // Every platform here posts media. Scheduling a variant with no asset would
  // only fail later inside the publisher, so it is caught up front and names
  // the offending platforms.
  const missingAsset = variants
    .filter(variant =>
      !variant.selected_asset_id &&
      (!Array.isArray(variant.platform_options?.carousel_asset_urls) || !variant.platform_options.carousel_asset_urls.length),
    )
    .map(v => v.platform);
  if (missingAsset.length) {
    throw httpError(409, `These variants have no rendered asset: ${missingAsset.join(', ')}`);
  }

  const scheduledForIso = when.toISOString();
  const jobRows = variants.map(variant => ({
    platform_variant_id: variant.id,
    status: 'queued',
    scheduled_for: scheduledForIso,
    available_at: scheduledForIso,
    completed_at: null,
    locked_at: null,
    locked_by: null,
    last_error_code: null,
    last_error_message: null,
    last_error_details: null,
    idempotency_key: createPublishJobIdempotencyKey({
      contentItemId: input.contentItemId,
      platform: variant.platform as SocialPlatform,
      scheduledFor: scheduledForIso,
    }),
  }));

  const { data: scheduledVariants, error: scheduleVariantError } = await supabase
    .from('social_platform_variants')
    .update({ status: 'scheduled', scheduled_for: scheduledForIso })
    .eq('content_item_id', input.contentItemId)
    .eq('status', 'approved')
    .select('id');
  if (scheduleVariantError) throw scheduleVariantError;
  if ((scheduledVariants || []).length !== variants.length) {
    await supabase
      .from('social_platform_variants')
      .update({ status: 'approved', scheduled_for: null })
      .in('id', (scheduledVariants || []).map(row => row.id));
    throw httpError(409, 'The draft changed while it was being scheduled. Review it and try again.');
  }

  const { data: scheduledItem, error: scheduleItemError } = await supabase
    .from('social_content_items')
    .update({ status: 'scheduled' })
    .eq('id', input.contentItemId)
    .eq('status', 'approved')
    .select('id')
    .maybeSingle();

  if (scheduleItemError || !scheduledItem) {
    await supabase
      .from('social_platform_variants')
      .update({ status: 'approved', scheduled_for: null })
      .in('id', variants.map(variant => variant.id));
    if (scheduleItemError) throw scheduleItemError;
    throw httpError(409, 'The draft changed while it was being scheduled. Review it and try again.');
  }

  const { data: jobs, error: jobError } = await supabase
    .from('social_publish_jobs')
    .upsert(jobRows, { onConflict: 'idempotency_key' })
    .select('id,platform_variant_id');

  if (jobError) {
    await Promise.all([
      supabase
        .from('social_platform_variants')
        .update({ status: 'approved', scheduled_for: null })
        .in('id', variants.map(variant => variant.id)),
      supabase
        .from('social_content_items')
        .update({ status: 'approved' })
        .eq('id', input.contentItemId)
        .eq('status', 'scheduled'),
    ]);
    throw jobError;
  }

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'scheduled',
    eventData: {
      actor_id: actor.id,
      scheduled_for: scheduledForIso,
      platforms: variants.map(v => v.platform),
      jobs: jobs?.length || 0,
    },
  });

  return {
    id: item.id,
    title: item.title,
    status: 'scheduled',
    scheduledFor: scheduledForIso,
    jobs: jobs?.length || 0,
    platforms: variants.map(v => v.platform),
  };
}

/**
 * Cancels a schedule, returning the item to `approved`.
 *
 * Rescheduling is cancel-then-schedule rather than an in-place edit: the queued
 * jobs carry the old timestamp in their idempotency key, so they have to be
 * cancelled anyway. Doing it in two explicit steps keeps one code path instead
 * of two that can disagree.
 *
 * Only jobs that have not started are cancelled. A job already `processing` is
 * mid-flight inside the adapter, so its variant is left alone and reported back
 * rather than silently reverted.
 */
export async function cancelContentSchedule(input: { contentItemId: string }, actor: SocialActor) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  const { data: item, error } = await supabase
    .from('social_content_items')
    .select('id,status,title')
    .eq('id', input.contentItemId)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw httpError(404, 'Content item not found');
  if (item.status !== 'scheduled') {
    throw httpError(409, `Only scheduled items can be cancelled (this one is ${item.status})`);
  }

  const { data: variants, error: variantError } = await supabase
    .from('social_platform_variants')
    .select('id,platform,status')
    .eq('content_item_id', input.contentItemId)
    .eq('status', 'scheduled');
  if (variantError) throw variantError;

  const variantIds = (variants || []).map(variant => variant.id);
  let cancelledJobs = 0;
  let inFlight = 0;

  if (variantIds.length) {
    const { data: cancelled, error: jobError } = await supabase
      .from('social_publish_jobs')
      .update({ status: 'cancelled', completed_at: new Date().toISOString() })
      .in('platform_variant_id', variantIds)
      .in('status', ['queued', 'retrying'])
      .select('id');
    if (jobError) throw jobError;
    cancelledJobs = cancelled?.length || 0;

    const { count } = await supabase
      .from('social_publish_jobs')
      .select('id', { count: 'exact', head: true })
      .in('platform_variant_id', variantIds)
      .eq('status', 'processing');
    inFlight = count || 0;

    if (inFlight > 0) {
      const cancelledIds = (cancelled || []).map(row => row.id);
      if (cancelledIds.length) {
        await supabase
          .from('social_publish_jobs')
          .update({ status: 'queued', completed_at: null })
          .in('id', cancelledIds)
          .eq('status', 'cancelled');
      }
      throw httpError(409, 'This post has already started publishing. Wait for the platform result before editing it.');
    }

    await supabase
      .from('social_platform_variants')
      .update({ status: 'approved', scheduled_for: null })
      .in('id', variantIds);
  }

  await supabase
    .from('social_content_items')
    .update({ status: 'approved' })
    .eq('id', input.contentItemId);

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'schedule_cancelled',
    eventData: { actor_id: actor.id, cancelled_jobs: cancelledJobs, in_flight: inFlight },
  });

  return {
    id: item.id,
    title: item.title,
    status: 'approved',
    cancelledJobs,
    inFlight,
  };
}

/**
 * Deletes rendered assets for items that have finished their lifecycle.
 *
 * Once a post is live the platform holds the canonical copy, so keeping our
 * render forever just accumulates storage — roughly 3 MB per post across the
 * three formats. Only terminal items are pruned, and the `social_assets` rows
 * go with the objects so nothing points at a missing file.
 *
 * The content item, its variants and its event log are all left intact; this
 * reclaims bytes, not history.
 */
export async function pruneSocialAssets(
  input: { olderThanDays?: number; limit?: number } = {},
): Promise<{ skipped?: true; reason?: string; items: number; objects: number; bytes: number }> {
  if (!isSocialStudioEnabled()) {
    return { skipped: true, reason: 'social_studio_disabled', items: 0, objects: 0, bytes: 0 };
  }

  const days = Math.max(1, input.olderThanDays ?? (Number(process.env.SOCIAL_ASSET_RETENTION_DAYS) || 30));
  const limit = Math.min(Math.max(input.limit || 50, 1), 200);
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();

  // Age is measured from when the post actually went live, not `updated_at`:
  // that column is maintained by a trigger, so it tracks the last edit and can
  // never age while anything touches the row. Items that never published
  // (rejected, archived drafts) fall back to `created_at`.
  const { data: items, error } = await supabase
    .from('social_content_items')
    .select('id,created_at,social_platform_variants(published_at)')
    .in('status', ['published', 'archived', 'rejected'])
    .limit(limit);

  if (error) throw error;
  if (!items?.length) return { items: 0, objects: 0, bytes: 0 };

  const ids = items
    .filter(item => {
      const published = (item.social_platform_variants || [])
        .map((variant: any) => variant.published_at)
        .filter(Boolean)
        .sort()
        .pop();
      return (published || item.created_at) < cutoff;
    })
    .map(item => item.id);

  if (!ids.length) return { items: 0, objects: 0, bytes: 0 };

  const { data: assets, error: assetError } = await supabase
    .from('social_assets')
    .select('id,content_item_id,storage_bucket,storage_path,file_size_bytes')
    .in('content_item_id', ids);

  if (assetError) throw assetError;
  if (!assets?.length) return { items: 0, objects: 0, bytes: 0 };

  // Group by bucket so each bucket is a single remove() call.
  const byBucket = new Map<string, string[]>();
  for (const asset of assets) {
    const paths = byBucket.get(asset.storage_bucket) || [];
    paths.push(asset.storage_path);
    byBucket.set(asset.storage_bucket, paths);
  }

  for (const [bucket, paths] of byBucket) {
    const { error: removeError } = await supabase.storage.from(bucket).remove(paths);
    if (removeError) throw removeError;
  }

  // Variants point at assets; clear the reference before the rows disappear.
  await supabase
    .from('social_platform_variants')
    .update({ selected_asset_id: null })
    .in('content_item_id', ids);

  const { error: deleteError } = await supabase
    .from('social_assets')
    .delete()
    .in('id', assets.map(asset => asset.id));
  if (deleteError) throw deleteError;

  return {
    items: new Set(assets.map(asset => asset.content_item_id)).size,
    objects: assets.length,
    bytes: assets.reduce((sum, asset) => sum + (asset.file_size_bytes || 0), 0),
  };
}

export function socialHttpErrorPayload(err: unknown) {
  const typed = err as HttpError;
  return {
    status: typed.status || 500,
    body: { error: typed.message || 'Social Studio request failed' },
  };
}

export async function attachCustomAsset(
  input: {
    contentItemId: string;
    publicUrl: string;
    format?: SocialAssetFormat;
    width?: number;
    height?: number;
    variantId?: string;
    driveFileId?: string;
    r2Key?: string;
    aspectRatio?: string;
  },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  await assertContentItemCanBeChanged(input.contentItemId);
  if (!/^https:\/\//i.test(String(input.publicUrl || ''))) {
    throw httpError(400, 'The custom artwork must have a public HTTPS URL');
  }
  const isVideo = Boolean(input.driveFileId) || Boolean(input.r2Key) || /\.(mp4|webm|mov|m4v)(?:$|\?)/i.test(input.publicUrl) || Boolean(input.format?.includes('video'));
  const format: SocialAssetFormat = input.format || (isVideo ? 'video_vertical_9_16' as SocialAssetFormat : 'square_1_1');
  const width = input.width || 1080;
  const height = input.height || 1080;
  let storageBucket = 'external';
  let storagePath = input.publicUrl;
  try {
    const parsed = new URL(input.publicUrl);
    const marker = '/storage/v1/object/public/';
    const markerIndex = parsed.pathname.indexOf(marker);
    if (markerIndex >= 0) {
      const storageParts = parsed.pathname.slice(markerIndex + marker.length).split('/');
      storageBucket = decodeURIComponent(storageParts.shift() || 'external');
      storagePath = storageParts.map(part => decodeURIComponent(part)).join('/');
    }
  } catch {
    throw httpError(400, 'The custom artwork URL is invalid');
  }
  const mimeType = isVideo
    ? (/\.webm(?:$|\?)/i.test(input.publicUrl)
        ? 'video/webm'
        : /\.mov(?:$|\?)/i.test(input.publicUrl)
        ? 'video/quicktime'
        : 'video/mp4')
    : /\.jpe?g(?:$|\?)/i.test(input.publicUrl)
    ? 'image/jpeg'
    : /\.webp(?:$|\?)/i.test(input.publicUrl)
      ? 'image/webp'
      : 'image/png';

  const { data: assetRow, error: assetError } = await supabase
    .from('social_assets')
    .upsert(
      {
        content_item_id: input.contentItemId,
        format,
        storage_bucket: storageBucket,
        storage_path: storagePath,
        public_url: input.publicUrl,
        mime_type: mimeType,
        width,
        height,
        file_size_bytes: 0,
        render_metadata: {
          source: input.driveFileId || input.r2Key ? 'desktop_clipper' : 'custom_upload',
          uploaded_by: actor.id,
          drive_file_id: input.driveFileId || null,
          r2_key: input.r2Key || null,
          aspect_ratio: input.aspectRatio || null,
        },
      },
      { onConflict: 'content_item_id,format' },
    )
    .select('id,public_url,format,width,height')
    .single();

  if (assetError) throw assetError;

  if (input.variantId) {
    const { data: selectedVariant, error: selectedVariantError } = await supabase
      .from('social_platform_variants')
      .select('platform_options')
      .eq('id', input.variantId)
      .eq('content_item_id', input.contentItemId)
      .maybeSingle();
    if (selectedVariantError) throw selectedVariantError;
    if (!selectedVariant) throw httpError(404, 'Platform variant not found for this draft');
    await supabase
      .from('social_platform_variants')
      .update({
        selected_asset_id: assetRow.id,
        platform_options: {
          ...(selectedVariant.platform_options || {}),
          post_format: 'single',
          asset_url: input.publicUrl,
          video_url: isVideo ? input.publicUrl : null,
          drive_file_id: input.driveFileId || null,
          r2_key: input.r2Key || null,
          aspect_ratio: input.aspectRatio || null,
          asset_format: format,
        },
      })
      .eq('id', input.variantId);
  } else {
    await supabase
      .from('social_platform_variants')
      .update({ selected_asset_id: assetRow.id })
      .eq('content_item_id', input.contentItemId);
  }

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'custom_asset_uploaded',
    eventData: { actor_id: actor.id, asset_id: assetRow.id, public_url: input.publicUrl, variant_id: input.variantId || null },
  });

  return assetRow;
}

export async function updateSocialVariantAsset(
  input: {
    variantId: string;
    selectedAssetId?: string | null;
    format?: SocialAssetFormat;
  },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  if (!input.variantId) throw httpError(400, 'variantId is required');

  const { data: variant, error: findError } = await supabase
    .from('social_platform_variants')
    .select('id,content_item_id,platform_options')
    .eq('id', input.variantId)
    .single();
  if (findError || !variant) throw httpError(404, 'Platform variant not found');

  await assertContentItemCanBeChanged(variant.content_item_id);

  const platformOptions = {
    ...(variant.platform_options || {}),
    ...(input.format ? { asset_format: input.format } : {}),
  };

  const { error: updateError } = await supabase
    .from('social_platform_variants')
    .update({
      selected_asset_id: input.selectedAssetId || null,
      platform_options: platformOptions,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.variantId);
  if (updateError) throw updateError;

  return { ok: true, variantId: input.variantId, selectedAssetId: input.selectedAssetId, format: input.format };
}

export async function attachCarouselAssets(
  input: {
    contentItemId: string;
    variantId?: string;
    publicUrls?: string[];
    assets?: Array<{ url: string; mediaType?: 'image' | 'video'; altText?: string }>;
    format?: SocialAssetFormat;
    width?: number;
    height?: number;
  },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  await assertContentItemCanBeChanged(input.contentItemId);

  const rawAssets: Array<{ url: string; mediaType?: 'image' | 'video'; altText?: string }> = Array.isArray(input.assets) && input.assets.length
    ? input.assets
    : (input.publicUrls || []).map(url => ({ url }));
  const carouselAssets = rawAssets.map(asset => {
    const url = String(asset?.url || '').trim();
    const mediaType = asset?.mediaType === 'video' || /\.(mp4|webm|mov|m4v)(?:$|\?)/i.test(url) ? 'video' : 'image';
    return {
      url,
      media_type: mediaType,
      alt_text: String(asset?.altText || '').trim().slice(0, 1000),
    };
  });
  const publicUrls = carouselAssets.map(asset => asset.url);
  if (publicUrls.length < 2 || new Set(publicUrls).size !== publicUrls.length) {
    throw httpError(400, 'A carousel needs at least 2 unique media items');
  }
  if (publicUrls.some(url => !/^https:\/\//i.test(url))) {
    throw httpError(400, 'Every carousel item must have a public HTTPS URL');
  }

  const format: SocialAssetFormat = input.format || 'square_1_1';
  const width = input.width || 1080;
  const height = input.height || 1080;

  let query = supabase
    .from('social_platform_variants')
    .select('id,platform,platform_options')
    .eq('content_item_id', input.contentItemId);

  if (input.variantId) {
    query = query.eq('id', input.variantId);
  }

  const { data: variants, error: variantError } = await query;
  if (variantError) throw variantError;
  if (!variants?.length) throw httpError(404, 'No platform variants were found for this draft');

  const platforms = variants.map(variant => String(variant.platform));
  const maxItems = platforms.includes('instagram') || platforms.includes('facebook')
    ? 10
    : platforms.includes('threads')
      ? 20
      : 35;
  if (carouselAssets.length > maxItems) {
    throw httpError(400, `${platforms.join(', ')} supports at most ${maxItems} items for this carousel`);
  }

  const previousUrls = Array.isArray(variants[0]?.platform_options?.carousel_asset_urls)
    ? variants[0].platform_options.carousel_asset_urls.filter((url: unknown) => typeof url === 'string')
    : [];

  for (const variant of variants) {
    const { error: updateError } = await supabase
      .from('social_platform_variants')
      .update({
        platform_options: {
          ...(variant.platform_options || {}),
          post_format: 'carousel',
          carousel_asset_urls: publicUrls,
          carousel_assets: carouselAssets,
        },
      })
      .eq('id', variant.id);
    if (updateError) throw updateError;
  }

  const assets = carouselAssets.map((asset, position) => ({
    id: asset.url,
    public_url: asset.url,
    publicUrl: asset.url,
    mediaType: asset.media_type,
    altText: asset.alt_text,
    format,
    width,
    height,
    position,
  }));

  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'carousel_assets_attached',
    eventData: {
      actor_id: actor.id,
      public_urls: publicUrls,
      item_count: assets.length,
      platforms: variants.map(variant => variant.platform),
    },
  });

  // Remove replaced uploads only when they are clearly Social Studio-owned
  // objects. Generated/source artwork is never deleted by this path.
  const removedUrls = previousUrls.filter((url: string) => !publicUrls.includes(url));
  const removals = new Map<string, string[]>();
  for (const url of removedUrls) {
    try {
      const parsed = new URL(url);
      const marker = '/storage/v1/object/public/';
      const markerIndex = parsed.pathname.indexOf(marker);
      if (markerIndex < 0) continue;
      const parts = parsed.pathname.slice(markerIndex + marker.length).split('/').map(decodeURIComponent);
      const bucket = parts.shift() || '';
      const path = parts.join('/');
      if (!['social-published-assets', 'film-images'].includes(bucket) || !path.startsWith('social/')) continue;
      const paths = removals.get(bucket) || [];
      paths.push(path);
      removals.set(bucket, paths);
    } catch { /* malformed old URL: leave it alone */ }
  }
  for (const [bucket, paths] of removals) {
    const { error: removeError } = await supabase.storage.from(bucket).remove(paths);
    if (removeError) console.warn('Social Studio: could not remove replaced carousel media', removeError);
  }

  return { assets, itemCount: assets.length, maxItems, platforms };
}

export async function reorderCarouselAssets(
  input: {
    contentItemId: string;
    variantId?: string;
    publicUrls?: string[];
    assets?: Array<{ url: string; mediaType?: 'image' | 'video'; altText?: string }>;
  },
  actor: SocialActor,
) {
  const result = await attachCarouselAssets(input, actor);
  await insertSocialEvent({
    contentItemId: input.contentItemId,
    eventType: 'carousel_assets_reordered',
    eventData: { actor_id: actor.id, public_urls: result.assets.map(asset => asset.public_url) },
  });
  return { success: true, ...result };
}

export async function getEditorialCalendar(days = 7, shuffleOffset = 0, startDate?: string) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const today = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)
    ? startDate
    : new Date().toISOString().split('T')[0];
  const startObj = new Date(`${today}T12:00:00Z`);
  const endDate = new Date(startObj);
  endDate.setUTCDate(endDate.getUTCDate() + Math.max(1, days) - 1);
  const endDateString = endDate.toISOString().split('T')[0];
  const { data, error } = await supabase
    .from('social_calendar')
    .select('id,scheduled_date,scheduled_time,status,priority,source,notes,series_id,subject_entity_type,subject_entity_id,selection_locked,created_at,draft_id,social_content_series(id,name,slug,category,figma_template_key,description)')
    .gte('scheduled_date', today)
    .lte('scheduled_date', endDateString)
    .order('scheduled_date', { ascending: true })
    .order('scheduled_time', { ascending: true })
    .limit(350);

  if (error) throw error;
  const rawSlots = data || [];

  // Hydrate linked content items for slots that have a draft_id
  const draftIds = [...new Set(rawSlots.map((s: any) => s.draft_id).filter(Boolean))];
  const draftItemMap = new Map<string, any>();
  if (draftIds.length > 0) {
    const { data: draftItems } = await supabase
      .from('social_content_items')
      .select('id, title, status, scheduled_for, published_at')
      .in('id', draftIds);
    for (const item of draftItems || []) {
      draftItemMap.set(item.id, item);
    }
  }

  for (const slot of rawSlots as any[]) {
    if (slot.draft_id) {
      const contentItem = draftItemMap.get(slot.draft_id);
      if (contentItem) {
        slot.content_item = contentItem;
        slot.content_item_id = contentItem.id;
        if (contentItem.status === 'published') {
          slot.status = 'published';
        } else if (contentItem.status === 'scheduled') {
          slot.status = 'scheduled';
        } else if (['draft', 'approved'].includes(contentItem.status)) {
          slot.status = 'approved';
        }
      } else if (slot.status !== 'published') {
        // Content item was removed from queue, reset slot to planned
        slot.status = 'planned';
        slot.draft_id = null;
      }
    }
  }

  // Candidate selection is a deterministic editorial decision, not a rotation
  // through whatever rows were most recently updated in the database.
  try {
    const { fetchSeriesCandidates } = await import('./editorial/candidate_service.js');
    const {
      editorialIdentity,
      rankEditorialCandidates,
      shouldSuppressCalendarSlot,
    } = await import('./editorial/editorial_selection_engine.js');
    const { getSeriesIntent } = await import('./editorial/candidate_strategy.js');

    // Remove overlapping seed artefacts. Prefer a real time and a non-planned
    // slot when the same date/series exists more than once.
    const slotPriority = (slot: any) => (slot.status === 'planned' ? 0 : 100) + (slot.scheduled_time ? 10 : 0);
    const dedupedByDateAndSeries = new Map<string, any>();
    for (const slot of rawSlots) {
      const series = Array.isArray(slot.social_content_series)
        ? slot.social_content_series[0]
        : slot.social_content_series;
      const slug = series?.slug || 'unknown';
      const key = `${slot.scheduled_date}:${slot.scheduled_time || slug}`;
      const existing = dedupedByDateAndSeries.get(key);
      if (!existing || slotPriority(slot) > slotPriority(existing)) dedupedByDateAndSeries.set(key, slot);
    }
    const slots = [...dedupedByDateAndSeries.values()].sort((a: any, b: any) =>
      String(a.scheduled_date).localeCompare(String(b.scheduled_date)) ||
      String(a.scheduled_time || '23:59:59').localeCompare(String(b.scheduled_time || '23:59:59')),
    );

    const seriesSlugs = [...new Set(slots.map((s: any) => s.social_content_series?.slug).filter(Boolean))];
    const candidatePools: Record<string, any[]> = {};

    await Promise.all(
      seriesSlugs.map(async (slug) => {
        try {
          candidatePools[slug] = await fetchSeriesCandidates(slug, 60);
        } catch {
          candidatePools[slug] = [];
        }
      })
    );

    const cooldownCutoff = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const eventCutoff = new Date(Date.now() - 45 * 86_400_000).toISOString();
    const [historyResult, contentResult, eventResult] = await Promise.all([
      supabase
        .from('social_entity_history')
        .select('entity_id,published_at')
        .gte('published_at', cooldownCutoff)
        .limit(500),
      supabase
        .from('social_content_items')
        .select('source_entity_id,status,created_at')
        .gte('created_at', cooldownCutoff)
        .limit(500),
      supabase
        .from('social_news_events')
        .select('entity_id,title,event_type,event_date,urgency,status,detected_at')
        .gte('detected_at', eventCutoff)
        .in('status', ['new', 'reviewed'])
        .order('detected_at', { ascending: false })
        .limit(200),
    ]);

    const recentlyFeaturedIds = new Set<string>();
    for (const row of historyResult.data || []) if (row.entity_id) recentlyFeaturedIds.add(row.entity_id);
    for (const row of contentResult.data || []) {
      if (row.source_entity_id && !['failed', 'rejected', 'archived'].includes(row.status)) {
        recentlyFeaturedIds.add(row.source_entity_id);
      }
    }

    const eventsByEntityId = new Map<string, any[]>();
    for (const event of eventResult.data || []) {
      if (!event.entity_id) continue;
      const events = eventsByEntityId.get(event.entity_id) || [];
      events.push({
        entityId: event.entity_id,
        title: event.title,
        eventType: event.event_type,
        eventDate: event.event_date,
        urgency: event.urgency,
      });
      eventsByEntityId.set(event.entity_id, events);
    }

    const reservedIds = new Set<string>();
    const reservedIdentities = new Set<string>();
    const seriesByDate = new Map<string, Set<string>>();
    const peopleByDate = new Map<string, number>();
    const peopleByWeek = new Map<string, number>();
    const curatedSlots: any[] = [];

    const weekKey = (dateString: string) => {
      const date = new Date(`${dateString}T12:00:00Z`);
      const day = date.getUTCDay() || 7;
      date.setUTCDate(date.getUTCDate() - day + 1);
      return date.toISOString().slice(0, 10);
    };

    for (const slot of slots as any[]) {
      const slug = slot.social_content_series?.slug || 'filmography';
      const pool = candidatePools[slug] || [];
      const dateKey = String(slot.scheduled_date);
      const week = weekKey(dateKey);
      const usedSeries = seriesByDate.get(dateKey) || new Set<string>();
      const suppressionReason = shouldSuppressCalendarSlot({
        status: slot.status,
        seriesSlug: slug,
        dailyPeopleCount: peopleByDate.get(dateKey) || 0,
        weeklyPeopleCount: peopleByWeek.get(week) || 0,
        seriesAlreadyUsedToday: usedSeries.has(slug),
      });
      if (suppressionReason && slot.status === 'planned') continue;

      const referenceDate = new Date(`${dateKey}T12:00:00Z`);
      const ranked = rankEditorialCandidates(pool, slug, {
        referenceDate,
        recentlyFeaturedIds,
        reservedIds,
        reservedIdentities,
        eventsByEntityId,
      });
      const shortlistSize = Math.min(5, ranked.length);
      const selectedIndex = shortlistSize ? Math.abs(Number(shuffleOffset) || 0) % shortlistSize : 0;
      const selected = ranked[selectedIndex] || null;

      // Quality over quota: an unqualified planned slot is omitted instead of
      // publishing a weak, repetitive or unsupported post just to fill a date.
      if (!selected && slot.status === 'planned') continue;

      const candidate = selected?.candidate || null;
      const assessment = selected?.assessment || null;
      if (candidate) {
        reservedIds.add(candidate.id);
        reservedIdentities.add(editorialIdentity(candidate));
      }
      usedSeries.add(slug);
      seriesByDate.set(dateKey, usedSeries);

      const intent = getSeriesIntent(slug);
      const isDailyProfileSeries = intent === 'people' || intent === 'crew';
      if (isDailyProfileSeries && candidate) {
        peopleByDate.set(dateKey, (peopleByDate.get(dateKey) || 0) + 1);
        peopleByWeek.set(week, (peopleByWeek.get(week) || 0) + 1);
      }
      const candidateContentType = candidate ? defaultContentTypeForSeries(slug, candidate.type) : null;
      const candidateTemplateSlug = candidate ? defaultTemplateSlugForSeries(slug, candidate.type) : null;

      curatedSlots.push({
        ...slot,
        selection: assessment
          ? {
              score: assessment.score,
              whyNow: assessment.whyNow,
              reasons: assessment.reasons,
              warnings: assessment.warnings,
              signals: assessment.signals,
            }
          : null,
        candidate: candidate
          ? {
              id: candidate.id,
              type: candidate.type,
              name: candidate.name,
              subtext: candidate.subtext,
              imageUrl: candidate.imageUrl,
              category: candidate.category,
              completenessScore: candidate.completenessScore,
              contentType: candidateContentType,
              templateSlug: candidateTemplateSlug,
              data: {
                ...candidate.data,
                creditCount: candidate.data?.film_count || candidate.data?.creditCount || 0,
                creditsCount: candidate.data?.film_count || candidate.data?.creditsCount || 0,
              },
              editorialScore: assessment?.score || 0,
              whyNow: assessment?.whyNow || '',
            }
          : null,
      });
    }

    return curatedSlots;
  } catch (err) {
    console.warn('Failed to attach candidates to calendar slots:', (err as Error)?.message);
    return rawSlots;
  }
}

export async function updateEditorialCalendarSlot(input: {
  slotId: string;
  scheduledDate: string;
  scheduledTime?: string;
}) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  if (!input.slotId || !input.scheduledDate) {
    throw httpError(400, 'slotId and scheduledDate are required');
  }

  const updates: Record<string, any> = {
    scheduled_date: input.scheduledDate,
  };
  if (input.scheduledTime) {
    updates.scheduled_time = input.scheduledTime.includes(':') ? (input.scheduledTime.length === 5 ? `${input.scheduledTime}:00` : input.scheduledTime) : input.scheduledTime;
  }

  const { data, error } = await supabase
    .from('social_calendar')
    .update(updates)
    .eq('id', input.slotId)
    .select()
    .single();

  if (error) throw error;
  return { success: true, slot: data };
}

export async function cancelDraftAndJobs(contentItemId: string) {
  try {
    const { data: variants } = await supabase
      .from('social_platform_variants')
      .select('id')
      .eq('content_item_id', contentItemId);

    const variantIds = (variants || []).map(v => v.id);
    if (variantIds.length) {
      await supabase
        .from('social_publish_jobs')
        .update({
          status: 'cancelled',
          completed_at: new Date().toISOString(),
          last_error_code: 'superseded_by_new_draft',
          last_error_message: 'Superseded by a newer editorial draft for this slot.',
        })
        .in('platform_variant_id', variantIds)
        .in('status', ['queued', 'retrying', 'processing']);

      await supabase
        .from('social_platform_variants')
        .update({ status: 'skipped' })
        .in('id', variantIds)
        .neq('status', 'published');
    }

    await supabase
      .from('social_content_items')
      .update({ status: 'archived' })
      .eq('id', contentItemId)
      .neq('status', 'published');
  } catch (err: any) {
    console.warn(`[cancelDraftAndJobs] Warning while cancelling draft ${contentItemId}:`, err?.message || err);
  }
}

export async function approveEditorialSlot(
  input: {
    slotId: string;
    candidateId: string;
    candidateType: 'person' | 'movie' | 'play';
    contentType?: SocialContentType;
    templateSlug?: string;
    scheduledDate: string;
    scheduledTime?: string;
    platforms?: SocialPlatform[];
    customCaptions?: Record<string, string>;
    customImageUrl?: string | null;
  },
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');

  let seriesSlug = '';
  if (input.slotId) {
    const { data: slotRow } = await supabase
      .from('social_calendar')
      .select('social_content_series(slug)')
      .eq('id', input.slotId)
      .maybeSingle();
    seriesSlug = (slotRow as any)?.social_content_series?.slug || '';
  }

  let contentType = input.contentType || defaultContentTypeForSeries(seriesSlug, input.candidateType);
  if (input.candidateType === 'movie' && contentType === 'upcoming_movie') {
    const { data: filmCheck } = await supabase
      .from('films')
      .select('release_date')
      .eq('id', input.candidateId)
      .maybeSingle();
    const todayStr = input.scheduledDate || new Date().toISOString().slice(0, 10);
    if (filmCheck?.release_date && filmCheck.release_date <= todayStr) {
      contentType = 'where_to_watch';
    }
  }
  const isStagePlay = (input.candidateType === 'play' || (contentType as string) === 'theatre_spotlight' || (contentType as string) === 'whats_on_stage') && seriesSlug !== 'critics_say';
  const templateSlug = isStagePlay ? 'poster-only' : (input.templateSlug || defaultTemplateSlugForSeries(seriesSlug, input.candidateType));
  const isReelRequiredSeries = !areSocialReelsPaused() && (contentType === 'upcoming_movie' || contentType === 'where_to_watch');
  // Reel-required editorial slots include TikTok and video destinations; graphics omit TikTok by default.
  const platforms = input.platforms && input.platforms.length
    ? input.platforms
    : defaultPlatformsFor(isReelRequiredSeries ? 'video' : 'graphic');

  if (isReelRequiredSeries && input.candidateType === 'movie' && !input.customImageUrl) {
    const { data: reelFilm } = await supabase
      .from('films')
      .select('title, poster_url')
      .eq('id', input.candidateId)
      .maybeSingle();
    if (!reelFilm?.poster_url) {
      throw httpError(422, `Skipping Reel for "${reelFilm?.title || input.candidateId}": missing portrait poster.`);
    }
    try {
      await validatePosterUrlIsHighResPortrait(reelFilm.poster_url);
    } catch (posterErr: any) {
      throw httpError(422, `Skipping Reel for "${reelFilm.title || input.candidateId}": ${posterErr?.message || 'portrait poster required'}`);
    }
  }

  // Validate live theatre productions: reject archived / passed stage plays for upcoming listings
  if (isStagePlay) {
    const { data: play } = await supabase
      .from('plays')
      .select('id, title, status, run_start_date, run_end_date, year')
      .eq('id', input.candidateId)
      .single();

    if (play) {
      const { derivePlayStatus } = await import('./theatre_service.js');
      const liveStatus = derivePlayStatus(play, new Date());
      if (liveStatus === 'archived' || play.status === 'archived') {
        throw httpError(400, `The stage production "${play.title}" has already ended / is archived. Social posts cannot be scheduled for past theatre events.`);
      }
    }
  }

  // Zero-Duplicate Movie & Person Guarantee:
  // If an active or published content item already exists for this candidate entity within the past 24 hours,
  // do NOT generate a competing duplicate. Link the slot to the existing item and return.
  const oneDayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: existingActiveItems } = await supabase
    .from('social_content_items')
    .select('id, title, status, created_at, content_type')
    .eq('source_entity_id', input.candidateId)
    .in('status', ['published', 'publishing', 'scheduled', 'approved', 'draft_ready'])
    .gte('created_at', oneDayAgo)
    .order('created_at', { ascending: false });

  if (existingActiveItems && existingActiveItems.length > 0) {
    const existing = existingActiveItems[0];
    console.log(`[approveEditorialSlot] Entity ${input.candidateId} already has active/published item ${existing.id} (${existing.status}). Re-using existing item to enforce Zero-Duplicate Rule.`);
    if (input.slotId) {
      await supabase
        .from('social_calendar')
        .update({
          status: existing.status === 'published' ? 'published' : 'approved',
          draft_id: existing.id,
          notes: `Linked to existing active item ${existing.title} (${existing.status})`,
        })
        .eq('id', input.slotId);
    }
    return {
      success: true,
      contentItem: existing,
      draft: null,
      alreadyExisted: true,
    };
  }

  // If replacing a previously drafted item on this slot, cancel the old draft and jobs
  if (input.slotId) {
    const { data: currentSlot } = await supabase
      .from('social_calendar')
      .select('draft_id')
      .eq('id', input.slotId)
      .maybeSingle();

    if (currentSlot?.draft_id) {
      await cancelDraftAndJobs(currentSlot.draft_id);
    }
  }

  // 1. Generate the draft (isAdHoc: true automatically marks content and variants approved)
  const draft = await generateSocialDraft(
    {
      contentType,
      sourceEntityId: input.candidateId,
      sourceEntityType: input.candidateType === 'play' ? 'play' : input.candidateType === 'person' ? 'person' : 'film',
      templateSlug,
      platforms,
      isAdHoc: true,
    },
    actor,
  );

  // Automated editorial posts are media posts. If rendering failed, do not
  // leave a caption-only item in the approved state: the next cron run would
  // generate another approved copy for the same slot while neither could ever
  // be scheduled. Keep the failure visible and retry the calendar slot after
  // the underlying renderer/deployment issue is fixed.
  if (!draft.assets.length) {
    const renderFailure = draft.warnings.find(warning => warning.startsWith('Asset rendering failed:'))
      || 'Asset rendering produced no publishable files.';
    await Promise.all([
      supabase.from('social_content_items').update({ status: 'failed' }).eq('id', draft.contentItem.id),
      supabase.from('social_platform_variants').update({ status: 'failed', last_error_code: 'asset_render_failed', last_error_message: renderFailure }).eq('content_item_id', draft.contentItem.id),
    ]);
    await insertSocialEvent({
      contentItemId: draft.contentItem.id,
      eventType: 'draft_generation_failed',
      eventData: { error: renderFailure, template_slug: templateSlug, slot_id: input.slotId },
    });
    throw httpError(500, renderFailure);
  }

  if (input.customImageUrl) {
    await attachCustomAsset(
      { contentItemId: draft.contentItem.id, publicUrl: input.customImageUrl },
      actor,
    );
  }

  // 2. Compute scheduled time ISO string (WAT is UTC+1; if time passed today, queue for immediate release)
  const time = input.scheduledTime || '11:00:00';
  const targetMs = new Date(`${input.scheduledDate}T${time}+01:00`).getTime();
  const scheduledFor = targetMs <= Date.now()
    ? new Date(Date.now() + 10_000).toISOString()
    : new Date(targetMs).toISOString();

  // 3. Update platform variants with custom captions if provided
  if (input.customCaptions) {
    for (const [platform, caption] of Object.entries(input.customCaptions)) {
      await supabase
        .from('social_platform_variants')
        .update({ caption })
        .eq('content_item_id', draft.contentItem.id)
        .eq('platform', platform);
    }
  }

  // 3b. Editorial Rule: New & Upcoming and Now Streaming must ALWAYS be 9:16 Video Reels (+ trending audio)
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

  let hasVideoAsset = false;
  if (isReelRequiredSeries) {
    if (!isServerless) {
      try {
        await generateAndAttachReelForContentItem(
          {
            contentItemId: draft.contentItem.id,
            seriesLabel: contentType === 'upcoming_movie' ? 'New & Upcoming' : 'Now Streaming',
          },
          actor,
        );
        hasVideoAsset = true;
      } catch (reelErr: any) {
        console.warn(`[social_studio] Auto-generating 9:16 Reel for ${contentType} warning:`, reelErr?.message || reelErr);
      }
    } else {
      console.log(`[social_studio] Running on Vercel/serverless: skipping heavy 9:16 Reel render in approveEditorialSlot for ${draft.contentItem.id}. Will be rendered by external reel worker / GitHub Actions.`);
    }
  }

  // 4. Schedule the draft
  // CRITICAL RULE: If this is a reel-required series (upcoming_movie / where_to_watch),
  // NEVER schedule it as a static image or poster! Wait until the 9:16 Reel is rendered by the background worker.
  let scheduledItem: any = draft.contentItem;
  if (isReelRequiredSeries && !hasVideoAsset) {
    console.log(`[social_studio] Draft ${draft.contentItem.id} requires 9:16 Reel. Keeping in 'approved' status awaiting background reel rendering; NOT scheduling static image.`);
  } else {
    // Recompute scheduledFor in case preceding async operations (like Reel rendering) took several minutes
    const effectiveScheduledFor = targetMs <= Date.now()
      ? new Date(Date.now() + 10_000).toISOString()
      : new Date(targetMs).toISOString();

    try {
      scheduledItem = await scheduleContentItem(
        { contentItemId: draft.contentItem.id, scheduledFor: effectiveScheduledFor },
        actor,
      );
    } catch (schedErr: any) {
      console.warn(`[social_studio] Warning during auto-scheduling of draft ${draft.contentItem.id}:`, schedErr?.message || schedErr);
    }
  }

  // 5. Link to calendar slot
  if (input.slotId) {
    await supabase
      .from('social_calendar')
      .update({
        status: 'approved',
        draft_id: draft.contentItem.id,
        notes: isReelRequiredSeries && !hasVideoAsset
          ? `Prepared draft awaiting 9:16 Reel: ${draft.contentItem.title} for ${input.scheduledDate}`
          : `Scheduled ${draft.contentItem.title} for ${input.scheduledDate}`,
      })
      .eq('id', input.slotId);
  }

  return {
    success: true,
    contentItem: scheduledItem,
    draft,
  };
}

/**
 * Seeds the rolling calendar. `calendar_service` was retired in 274e71b; the
 * rolling planner in `editorial/monthly_planner.ts` now owns slot selection,
 * including the same-day rule for new releases.
 */
export async function seedEditorialCalendarSlots(options: any = 7) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const { planRollingSocialCalendar } = await import('./editorial/monthly_planner.js');
  const days = typeof options === 'number' ? options : Number(options?.dryRun ? 7 : (options?.daysAhead || options?.days)) || 7;
  const startDate = options?.startDate ? new Date(options.startDate) : undefined;
  const clearExistingPlanned = options?.clearExistingPlanned !== false;
  const result = await planRollingSocialCalendar({
    start: startDate,
    days,
    dryRun: Boolean(options?.dryRun),
    clearExistingPlanned,
  });
  return { seeded: result.totalSlots, planner: result };
}

/**
 * Automatically resolves top eligible candidates and prepares drafts for the upcoming
 * weekly calendar slots, queuing them directly in Social Studio for review & publishing.
 */
export async function queueWeeklyEditorialDrafts(
  options: { daysAhead?: number; startDate?: string } = {},
  actor: SocialActor,
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  const days = Math.max(1, Number(options.daysAhead || 7));
  const today = options.startDate && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate)
    ? options.startDate
    : new Date().toISOString().split('T')[0];
  const startObj = new Date(`${today}T00:00:00Z`);
  const endDate = new Date(startObj.getTime() + (days - 1) * 86_400_000).toISOString().split('T')[0];

  // Fetch slots for this weekly window that do not have a draft attached yet
  const { data: slots, error } = await supabase
    .from('social_calendar')
    .select(`
      id, scheduled_date, scheduled_time, status, priority, subject_entity_type, subject_entity_id, selection_locked, planner_key, draft_id,
      social_content_series (id, name, slug)
    `)
    .gte('scheduled_date', today)
    .lte('scheduled_date', endDate)
    .is('draft_id', null)
    .in('status', ['planned', 'subject_selected'])
    .order('scheduled_date', { ascending: true })
    .order('scheduled_time', { ascending: true })
    .limit(Math.min(50, Number((options as any)?.limit || 15)));

  if (error) throw error;
  if (!slots || slots.length === 0) {
    return { queued: 0, message: 'All weekly slots already have drafts attached' };
  }

  const { fetchSeriesCandidates } = await import('./editorial/candidate_service.js');
  const { rankEditorialCandidates } = await import('./editorial/editorial_selection_engine.js');
  const candidateCache = new Map<string, any[]>();
  const queuedItems: string[] = [];

  for (const slot of slots) {
    try {
      const series = (slot as any).social_content_series;
      const seriesSlug = series?.slug || (slot.planner_key?.startsWith('release:') ? 'new_and_upcoming' : 'filmography');
      let candidateId = slot.subject_entity_id;
      let candidateType = (slot.subject_entity_type as 'person' | 'movie' | 'play') || 'movie';

      // If no candidate pre-assigned, resolve the top candidate
      if (!candidateId) {
        if (!candidateCache.has(seriesSlug)) {
          const pool = await fetchSeriesCandidates(seriesSlug, 30).catch(() => []);
          candidateCache.set(seriesSlug, pool);
        }
        const pool = candidateCache.get(seriesSlug) || [];
        const referenceDate = new Date(`${slot.scheduled_date}T12:00:00Z`);
        const ranked = rankEditorialCandidates(pool, seriesSlug, { referenceDate });
        if (ranked.length > 0 && ranked[0].candidate?.id) {
          candidateId = ranked[0].candidate.id;
          candidateType = ranked[0].candidate.type as any;
        }
      }

      if (!candidateId) continue;

      const isStagePlay = candidateType === 'play' || seriesSlug === 'whats_on_stage';
      const contentType = defaultContentTypeForSeries(seriesSlug, candidateType);
      const templateSlug = isStagePlay ? 'poster-only' : defaultTemplateSlugForSeries(seriesSlug, candidateType);
      const platforms = defaultPlatformsFor('graphic');

      // Create draft with skipAssets: true so generation is instant, responsive, and doesn't time out
      const draft = await generateSocialDraft(
        {
          contentType,
          sourceEntityId: candidateId,
          templateSlug,
          platforms,
          isAdHoc: false,
          skipAssets: true,
        },
        actor,
      );

      // Link slot to draft in social_calendar
      await supabase
        .from('social_calendar')
        .update({
          draft_id: draft.contentItem.id,
          status: 'draft_ready',
          subject_entity_id: candidateId,
          subject_entity_type: candidateType,
          notes: `Weekly draft queued in Social Studio (${slot.scheduled_date} ${slot.scheduled_time})`,
        })
        .eq('id', slot.id);

      queuedItems.push(draft.contentItem.id);
    } catch (err: any) {
      console.warn(`[social_studio] Could not pre-seed draft for slot ${slot.id}:`, err?.message || err);
    }
  }

  return {
    queued: queuedItems.length,
    draftIds: queuedItems,
    message: `Queued ${queuedItems.length} drafts in Social Studio for the weekly schedule`,
  };
}

/**
 * Generates an animated 9:16 MP4 Reel for a "Now Streaming" or "New & Upcoming Release"
 * content item, attaches it (plus optional Instagram trending soundtrack) to the draft's
 * variants, and returns the updated asset + variants.
 */
export async function generateAndAttachReelForContentItem(
  input: {
    contentItemId: string;
    seriesLabel?: 'Now Streaming' | 'New & Upcoming';
    audioStreamUrl?: string | null;
    instagramAudio?: Record<string, unknown> | null;
    durationSec?: number;
  },
  actor: SocialActor
) {
  if (!isSocialStudioEnabled()) throw httpError(409, 'Social Studio is disabled');
  if (areSocialReelsPaused()) {
    throw httpError(409, 'Automated 9:16 Reel generation is currently paused. Posts are running in image-only (4:5) mode.');
  }
  const { supportsReelAutoGeneration } = await import('./social-studio/domain/content-types.js');
  const { renderAndStoreReelAsset } = await import('./social-studio/video/reel-generator.js');

  const { data: item, error: itemErr } = await supabase
    .from('social_content_items')
    .select('id,content_type,source_entity_id,source_snapshot,title')
    .eq('id', input.contentItemId)
    .maybeSingle();

  if (itemErr) throw itemErr;
  if (!item) throw httpError(404, 'Content item not found');

  if (!supportsReelAutoGeneration({ contentType: item.content_type })) {
    throw httpError(
      400,
      `Reel auto-generation is only enabled for "Now Streaming" and "New & Upcoming Release" (current: ${item.content_type}).`
    );
  }

  const capturedAt = new Date().toISOString();
  let snapshot =
    item.source_snapshot && (item.source_snapshot.kind === 'upcoming_movie' || item.source_snapshot.kind === 'streaming_alert')
      ? { ...item.source_snapshot }
      : await loadUpcomingMovieSource(item.source_entity_id, capturedAt);

  if (item.source_entity_id) {
    const { data: freshFilm } = await supabase
      .from('films')
      .select('poster_url')
      .eq('id', item.source_entity_id)
      .maybeSingle();
    if (freshFilm?.poster_url) {
      snapshot.posterUrl = freshFilm.poster_url;
    }
  }

  const candidatePosterUrl = String(snapshot?.posterUrl || '').trim();
  if (!candidatePosterUrl) {
    throw httpError(422, `Reel skipped for "${snapshot?.title || item.title}": missing portrait poster.`);
  }
  try {
    await validatePosterUrlIsHighResPortrait(candidatePosterUrl);
  } catch (posterErr: any) {
    throw httpError(422, `Reel skipped for "${snapshot?.title || item.title}": ${posterErr?.message || 'portrait poster required'}`);
  }

  const seriesLabel =
    input.seriesLabel ||
    (item.content_type === 'upcoming_movie' ? 'New & Upcoming' : 'Now Streaming');

  const renderedReel = await renderAndStoreReelAsset({
    contentItemId: item.id,
    snapshot,
    seriesLabel,
    audioStreamUrl: input.audioStreamUrl || null,
    durationSec: input.durationSec || 15,
  });

  const { data: variants, error: varErr } = await supabase
    .from('social_platform_variants')
    .select('id,platform,selected_asset_id,platform_options')
    .eq('content_item_id', item.id);
  if (varErr) throw varErr;

  const isVideo = /\.(mp4|mov|webm)(\?.*)?$/i.test(renderedReel.publicUrl);
  for (const variant of variants || []) {
    // If not an MP4 video, Instagram Graph API requires feed images to have aspect ratio between 4:5 and 1.91:1.
    // Preserve the existing 4:5 portrait card for Instagram feed if one was already attached.
    if (!isVideo && variant.platform === 'instagram' && variant.selected_asset_id) {
      continue;
    }
    const nextOptions: Record<string, unknown> = {
      ...(variant.platform_options || {}),
      post_format: 'single',
      asset_format: isVideo ? 'video_vertical_9_16' : 'vertical_9_16',
      asset_url: renderedReel.publicUrl,
      video_url: isVideo ? renderedReel.publicUrl : undefined,
      cover_url: renderedReel.coverImageUrl || (variant.platform_options as any)?.cover_url || null,
    };
    const effectiveInstagramAudio =
      input.instagramAudio ||
      (renderedReel.audioTrack
        ? {
            audio_id: renderedReel.audioTrack.audioId || (renderedReel.audioTrack as any).id,
            title: renderedReel.audioTrack.title,
            artist: renderedReel.audioTrack.artist,
            audio_volume: 100,
            video_volume: 0,
          }
        : null);
    const rawAudioId = String(effectiveInstagramAudio?.audio_id || '').trim();
    // Only pass instagram_audio if audio_id is a valid numeric Meta asset ID.
    // Curated Remotion music tracks ('cat_*') are already baked into the video.
    if (variant.platform === 'instagram' && effectiveInstagramAudio && /^\d+$/.test(rawAudioId)) {
      nextOptions.instagram_audio = effectiveInstagramAudio;
    }
    await supabase
      .from('social_platform_variants')
      .update({
        selected_asset_id: renderedReel.assetId,
        platform_options: nextOptions,
        updated_at: new Date().toISOString(),
      })
      .eq('id', variant.id);
  }

  await insertSocialEvent({
    contentItemId: item.id,
    eventType: 'reel_auto_generated',
    eventData: {
      actor_id: actor.id,
      asset_id: renderedReel.assetId,
      public_url: renderedReel.publicUrl,
      series_label: seriesLabel,
      has_instagram_audio: Boolean(input.instagramAudio?.audio_id),
    },
  });

  return renderedReel;
}
