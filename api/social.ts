import type { VercelRequest, VercelResponse } from '@vercel/node';
import { assertUuid } from './_lib/social-studio/domain/validation.js';

export const maxDuration = 60;

const SOCIAL_ALLOWED_ORIGINS = new Set([
  'https://muvidb.com',
  'https://www.muvidb.com',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
]);

function applyCors(req: VercelRequest, res: VercelResponse) {
  const origin = String(req.headers.origin || '');
  const configuredOrigins = [process.env.SITE_URL, process.env.VITE_SITE_URL]
    .filter(Boolean)
    .map(value => String(value).replace(/\/$/, ''));
  if (origin && (SOCIAL_ALLOWED_ORIGINS.has(origin) || configuredOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function parseBody(req: VercelRequest): Record<string, any> {
  if (typeof req.body !== 'string') return req.body || {};
  try {
    return JSON.parse(req.body);
  } catch {
    return {};
  }
}

function isSafeRemoteVideoUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

const EDITORIAL_TASKS = new Set([
  'candidates',
  'calendar',
  'series',
  'generate_brief',
  'mark_published',
  'overview',
]);

const JOURNAL_TASKS = new Set([
  'journal_list',
  'journal_generate',
  'journal_publish',
  'journal_unpublish',
  'journal_delete',
]);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(req, res);

  if (req.method === 'OPTIONS') return res.status(204).end();

  const pathname = (req.url || '').split('?')[0];
  let task = (req.query?.task || req.body?.task || '').toString();
  if (!task && pathname.includes('/tiktok/callback')) task = 'tiktok_callback';
  if (!task && pathname.includes('/meta/callback')) task = 'meta_callback';
  if (!task && pathname.includes('/threads/callback')) task = 'threads_callback';
  const scope = (req.query?.scope || req.body?.scope || '').toString();

  try {
    if (JOURNAL_TASKS.has(task)) {
      const { requireSocialStudioAdmin } = await import('./_lib/social_studio.js');
      await requireSocialStudioAdmin(req);
      const { supabase } = await import('./_lib/supabase.js');
      const body = parseBody(req);

      if (task === 'journal_list') {
        const { data, error } = await supabase
          .from('blog_posts')
          .select('id, slug, title, subtitle, excerpt, category, angle_key, cover_image_url, status, published_at, created_at, updated_at')
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) return res.status(500).json({ error: error.message });
        return res.status(200).json({ posts: data || [] });
      }

      if (task === 'journal_generate') {
        const { generateJournalDraft } = await import('./_lib/journal_generator.js');
        const result = await generateJournalDraft({
          category: body.category || undefined,
          notifyTelegram: body.notifyTelegram !== false,
          publishImmediately: body.publishImmediately === true,
        });
        return res.status(200).json(result);
      }

      if (task === 'journal_publish' || task === 'journal_unpublish') {
        const id = assertUuid(String(body.id || ''), 'id');
        const nextStatus = task === 'journal_publish' ? 'published' : 'draft';
        const { data, error } = await supabase
          .from('blog_posts')
          .update({
            status: nextStatus,
            published_at: nextStatus === 'published' ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) return res.status(400).json({ error: error.message });
        return res.status(200).json({ ok: true, post: data });
      }

      if (task === 'journal_delete') {
        const id = assertUuid(String(body.id || ''), 'id');
        const { error } = await supabase.from('blog_posts').delete().eq('id', id);
        if (error) return res.status(400).json({ error: error.message });
        return res.status(200).json({ ok: true });
      }
    }

    if (task === 'create_upload_session' || task === 'drive_upload_session' || pathname.includes('/drive/create-upload-session')) {
      const { requireSocialStudioAdmin } = await import('./_lib/social_studio.js');
      await requireSocialStudioAdmin(req);
      const { createDriveUploadSession } = await import('./_lib/google_drive.js');
      const body = parseBody(req);
      const { fileName, mimeType, fileSize } = body;
      if (!fileName || !fileSize) {
        return res.status(400).json({ error: 'Missing fileName or fileSize' });
      }
      const numericSize = Number(fileSize);
      if (!Number.isFinite(numericSize) || numericSize <= 0 || numericSize > 2 * 1024 * 1024 * 1024) {
        return res.status(400).json({ error: 'Video size must be between 1 byte and 2 GB' });
      }
      if (!/^video\/(mp4|webm|quicktime)$/i.test(String(mimeType || 'video/webm'))) {
        return res.status(400).json({ error: 'Only MP4, WebM, or MOV videos can be uploaded' });
      }
      const uploadUrl = await createDriveUploadSession(
        String(fileName).replace(/[^a-z0-9._-]+/gi, '_').slice(0, 140),
        mimeType || 'video/webm',
        numericSize
      );
      return res.status(200).json({ uploadUrl });
    }

    if (task === 'make_drive_file_public') {
      const { requireSocialStudioAdmin } = await import('./_lib/social_studio.js');
      await requireSocialStudioAdmin(req);
      const { makeFilePublic } = await import('./_lib/google_drive.js');
      const body = parseBody(req);
      const { fileId } = body;
      if (!fileId || !/^[a-zA-Z0-9_-]{10,200}$/.test(String(fileId))) {
        return res.status(400).json({ error: 'A valid Drive file ID is required' });
      }
      const publicUrl = await makeFilePublic(fileId);
      return res.status(200).json({ success: true, publicUrl });
    }

    if (task === 'clip_video' || task === 'render_clip') {
      const { requireSocialStudioAdmin } = await import('./_lib/social_studio.js');
      await requireSocialStudioAdmin(req);
      const body = parseBody(req);
      const { url, startTime, endTime, aspectRatio, fitMode, title } = body;
      if (!isSafeRemoteVideoUrl(url)) return res.status(400).json({ error: 'Enter a valid HTTPS video URL' });
      const start = Math.max(0, Number(startTime) || 0);
      const end = Number(endTime) || start + 60;
      if (end <= start || end - start > 600) {
        return res.status(400).json({ error: 'Choose a clip between 1 second and 10 minutes' });
      }
      if (!['1:1', '4:5', '9:16', '16:9'].includes(String(aspectRatio || '9:16'))) {
        return res.status(400).json({ error: 'Choose a supported video aspect ratio' });
      }

      // The free desktop companion is called directly by the admin browser so
      // yt-dlp uses the administrator's residential connection. This server
      // route is deliberately cloud-only; pretending Vercel is "local" simply
      // recreates YouTube's datacenter bot wall.
      const extractorBaseUrl = (process.env.MEDIA_EXTRACTOR_URL || process.env.RENDER_EXTRACTOR_URL || 'https://muvidb.onrender.com').replace(/\/$/, '');
      const extractorSecret = (process.env.EXTRACTOR_SECRET || '').trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (extractorSecret) headers.Authorization = `Bearer ${extractorSecret}`;

      const extRes = await fetch(`${extractorBaseUrl}/clip`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url,
          start_time: start,
          end_time: end,
          aspect_ratio: aspectRatio || '9:16',
          fit_mode: fitMode || 'cover',
          title: title || 'clip',
        }),
        signal: AbortSignal.timeout(180_000),
      });

      const data = await extRes.json().catch(() => ({}));
      if (!extRes.ok || !data.success) {
        console.error('[Social clipper] Extractor failed:', data.error || extRes.status);
        return res.status(502).json({
          error: 'The video could not be prepared automatically. Start the free MuviDB desktop clipper and try again.',
          code: 'clipper_cloud_unavailable',
        });
      }
      return res.status(200).json(data);
    }

    if (scope === 'editorial' || EDITORIAL_TASKS.has(task)) {
      const { requireSocialStudioAdmin } = await import('./_lib/social_studio.js');
      await requireSocialStudioAdmin(req);
      const { handleEditorialTask } = await import('./_lib/editorial_handler.js');
      return handleEditorialTask(req, res);
    }

    if (req.method === 'GET' && task === 'threads_callback') {
      const { completeThreadsOAuth, threadsAdminRedirect } = await import('./_lib/threads_oauth.js');
      try {
        await completeThreadsOAuth(req);
        const dest = threadsAdminRedirect(req, 'connected');
        res.setHeader('Location', dest);
        return res.status(302).end();
      } catch (error) {
        const errMsg = (error as Error)?.message || 'We could not connect Threads. Please check the app settings and try again.';
        console.error('Threads OAuth callback error:', errMsg);
        try {
          const dest = threadsAdminRedirect(req, 'error', errMsg);
          res.setHeader('Location', dest);
          return res.status(302).end();
        } catch (redirectErr) {
          return res.status(200).send(`
            <!DOCTYPE html>
            <html>
              <head><title>Threads Connection</title><meta http-equiv="refresh" content="3;url=/admin/social"></head>
              <body style="background:#111;color:#fff;font-family:sans-serif;padding:40px;text-align:center;">
                <h2>Threads connection issue</h2>
                <p style="color:#f87171;">${errMsg}</p>
                <p><a href="/admin/social" style="color:#f97316;">Return to Social Studio</a></p>
              </body>
            </html>
          `);
        }
      }
    }

    if (req.method === 'GET' && task === 'meta_callback') {
      const { completeMetaOAuth } = await import('./_lib/threads_oauth.js');
      try {
        const dest = await completeMetaOAuth(req);
        res.setHeader('Location', dest);
        return res.status(302).end();
      } catch (error) {
        const errMsg = (error as Error)?.message || 'We could not connect Meta. Please check your Meta app permissions.';
        console.error('Meta OAuth callback error:', errMsg);
        res.setHeader('Location', `/admin/social?meta=error&message=${encodeURIComponent(errMsg.slice(0, 150))}`);
        return res.status(302).end();
      }
    }

    if (req.method === 'GET' && task === 'tiktok_callback') {
      const { completeTikTokOAuth } = await import('./_lib/threads_oauth.js');
      try {
        const dest = await completeTikTokOAuth(req);
        res.setHeader('Location', dest);
        return res.status(302).end();
      } catch (error) {
        const errMsg = (error as Error)?.message || 'We could not connect TikTok. Please check your TikTok app permissions.';
        console.error('TikTok OAuth callback error:', errMsg);
        res.setHeader('Location', `/admin/social?tiktok=error&message=${encodeURIComponent(errMsg.slice(0, 150))}`);
        return res.status(302).end();
      }
    }

    // Deauthorization & Data Deletion Callbacks required by Meta
    if (task === 'threads_deauth') {
      return res.status(200).json({ success: true, message: 'Threads deauthorized successfully' });
    }

    if (task === 'asset') {
      const targetUrl = String(req.query.url || '').trim();
      if (!targetUrl || !targetUrl.startsWith('https://pkenrmorywmuvnzfoylp.supabase.co/')) {
        return res.status(400).json({ error: 'Invalid or unauthorized asset URL' });
      }
      try {
        const upstream = await fetch(targetUrl);
        if (!upstream.ok) return res.status(upstream.status).end();
        const contentType = upstream.headers.get('content-type') || 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        const buffer = Buffer.from(await upstream.arrayBuffer());
        return res.status(200).send(buffer);
      } catch (err: any) {
        return res.status(502).json({ error: 'Failed to proxy asset', details: err?.message });
      }
    }

    const {
      generateSocialDraft,
      getSocialStudioSummary,
      isSocialReviewAction,
      cancelContentSchedule,
      reviewContentItem,
      scheduleContentItem,
      requireSocialPublisherAuth,
      requireSocialStudioAdmin,
      runSocialPublisher,
      parseGenerateDraftRequest,
      attachCustomAsset,
      attachCarouselAssets,
      reorderCarouselAssets,
      updateSocialVariantCaption,
      updateSocialVariantOptions,
      prepareSocialContentItemForEdit,
      updateSocialContentItemDraft,
      deleteSocialContentItem,
      deleteEditorialCalendarPost,
      createEditorVideoDraft,
      createUniversalSocialPost,
      publishContentItemNow,
      retryFailedVariants,
      resetSocialStudioData,
      getEditorialCalendar,
      seedEditorialCalendarSlots,
    } = await import('./_lib/social_studio.js');

    const {
      createThreadsAuthorizationUrl,
      createMetaAuthorizationUrl,
      createTikTokAuthorizationUrl,
      disconnectThreads,
      getThreadsConfiguration,
      getThreadsConnection,
      sanitizeThreadsConnection,
      getAllPlatformConnections,
      listPlatformConnections,
      disconnectPlatform,
      disconnectPlatformConnection,
      savePlatformConnection,
    } = await import('./_lib/threads_oauth.js');

    if (task === 'render_preview') {
      await requireSocialStudioAdmin(req);
      const { candidate, format = 'portrait_4_5', templateSlug } = (req.method === 'POST' ? req.body : req.query) || {};
      if (!candidate) {
        return res.status(400).json({ error: 'Candidate data is required for preview rendering' });
      }
      const parsedCandidate = typeof candidate === 'string' ? JSON.parse(candidate) : candidate;
      const { renderSnapshotAsset } = await import('./_lib/social_render.js');
      const isPerson = parsedCandidate.type === 'person';
      const isPlay = parsedCandidate.type === 'play';
      const snapshot = isPerson
        ? {
            kind: 'actor_spotlight' as const,
            capturedAt: new Date().toISOString(),
            personId: parsedCandidate.id || 'preview-person',
            name: parsedCandidate.name,
            handle: parsedCandidate.data?.handle || null,
            slug: parsedCandidate.data?.slug || null,
            photoUrl: parsedCandidate.imageUrl || parsedCandidate.data?.photo_url || null,
            photoCutoutUrl: parsedCandidate.data?.photoCutoutUrl || parsedCandidate.imageUrl || null,
            nationality: parsedCandidate.country || parsedCandidate.data?.nationality || null,
            knownForDepartment: parsedCandidate.data?.knownForDepartment || parsedCandidate.data?.department || 'Actor & Filmmaker',
            bio: parsedCandidate.subtext || parsedCandidate.data?.bio || null,
            knownFor: (parsedCandidate.data?.knownFor || []).map((k: any) => ({
              filmId: k.id || 'f',
              title: k.title || k.name || '',
              slug: k.slug || null,
              year: k.year || null,
              posterUrl: k.poster_url || null,
              character: k.character || null,
            })),
            creditCount: parsedCandidate.data?.film_count ?? parsedCandidate.data?.creditCount ?? parsedCandidate.data?.creditsCount ?? (parsedCandidate.data?.knownFor?.length || 10),
          }
        : isPlay
          ? {
              kind: 'whats_on_stage' as const,
              capturedAt: new Date().toISOString(),
              playId: parsedCandidate.id || 'preview-play',
              title: parsedCandidate.name || parsedCandidate.title,
              slug: parsedCandidate.data?.slug || null,
              posterUrl: parsedCandidate.imageUrl || parsedCandidate.data?.poster_url || null,
              backdropUrl: parsedCandidate.data?.backdrop_url || null,
              synopsis: parsedCandidate.subtext || parsedCandidate.data?.synopsis || null,
              venue: parsedCandidate.data?.venue || null,
              city: parsedCandidate.data?.city || null,
              country: parsedCandidate.country || parsedCandidate.data?.country || null,
              runStartDate: parsedCandidate.data?.run_start_date || null,
              runEndDate: parsedCandidate.data?.run_end_date || null,
              performanceTime: parsedCandidate.data?.performance_time || null,
              playwright: parsedCandidate.data?.playwright || null,
              director: parsedCandidate.data?.director || null,
              producer: parsedCandidate.data?.producer || null,
              ticketUrl: parsedCandidate.data?.ticket_url || parsedCandidate.data?.ticketUrl || parsedCandidate.data?.source_url || null,
              status: parsedCandidate.data?.status || parsedCandidate.data?.derivedStatus || null,
              year: parsedCandidate.data?.year || null,
            }
          : {
            kind: 'upcoming_movie' as const,
            capturedAt: new Date().toISOString(),
            filmId: parsedCandidate.id || 'preview-film',
            title: parsedCandidate.name,
            slug: parsedCandidate.data?.slug || null,
            posterUrl: parsedCandidate.imageUrl || parsedCandidate.data?.poster_url || null,
            backdropUrl: parsedCandidate.data?.backdrop_url || null,
            releaseDate: parsedCandidate.data?.release_date || null,
            watchAvailability: parsedCandidate.data?.platformDisplayName || parsedCandidate.data?.watchAvailability || (parsedCandidate.data?.is_in_cinemas ? 'In Cinemas Now' : 'Streaming Online'),
            year: parsedCandidate.data?.year || null,
            synopsis: parsedCandidate.data?.synopsis || parsedCandidate.subtext || null,
            tagline: parsedCandidate.data?.tagline || null,
            genres: parsedCandidate.data?.genres || ['African Cinema'],
            countries: [parsedCandidate.country || 'Nigeria'],
            languages: parsedCandidate.data?.languages || ['English'],
            likedPercent: parsedCandidate.data?.liked_percent || 85,
            comingSoon: parsedCandidate.data?.coming_soon || false,
            isPublished: true,
            topCast: (parsedCandidate.data?.topCast || []).map((c: any) => ({
              personId: c.id || 'p',
              name: c.name || '',
              handle: c.handle || null,
              character: c.character || null,
            })),
          };

      const rendered = await renderSnapshotAsset({
        snapshot: snapshot as any,
        format: format as any,
        templateSlug: typeof templateSlug === 'string' ? templateSlug : null,
      });

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).send(rendered.png);
    }

    if (req.method === 'GET') {
      await requireSocialStudioAdmin(req);
      if (task === 'intake_list') {
        const { listSocialIntake } = await import('./_lib/social_intake.js');
        return res.status(200).json(await listSocialIntake({
          limit: Number(req.query?.limit || 50),
          workflowStatus: String(req.query?.workflowStatus || '') || null,
          kind: String(req.query?.kind || '') || null,
        }));
      }
      if (task === 'instagram_session_status') {
        const { getInstagramSessionCookies } = await import('./_lib/instagram_downloader.js');
        const cookie = getInstagramSessionCookies();
        return res.status(200).json({
          hasSession: Boolean(cookie),
          source: (process.env.IG_COOKIE || process.env.INSTAGRAM_SESSION_COOKIE) ? 'env' : (cookie ? 'session_file' : 'none'),
        });
      }

      if (task === 'threads_status' || task === 'connections_status') {
        const connection = await getThreadsConnection();
        const allConnections = await getAllPlatformConnections();
        const connectionAccounts = await listPlatformConnections();
        return res.status(200).json({
          configuration: getThreadsConfiguration(req),
          connection: sanitizeThreadsConnection(connection),
          connections: allConnections,
          connectionAccounts,
        });
      }
      if (task === 'calendar_plan') {
        const days = Number(req.query?.days || 7);
        const offset = Number(req.query?.offset || req.query?.shuffleOffset || 0);
        const startDate = typeof req.query?.startDate === 'string' ? req.query.startDate : undefined;
        return res.status(200).json(await getEditorialCalendar(days, offset, startDate));
      }
      if (task === 'slot_candidates') {
        const seriesSlug = String(req.query?.seriesSlug || 'filmography');
        const scheduledDate = String(req.query?.scheduledDate || '');
        const { fetchSeriesCandidates } = await import('./_lib/editorial/candidate_service.js');
        const { rankEditorialCandidates } = await import('./_lib/editorial/editorial_selection_engine.js');
        const candidates = await fetchSeriesCandidates(seriesSlug, 60);
        const { supabase } = await import('./_lib/supabase.js');
        const cooldownCutoff = new Date(Date.now() - 60 * 86_400_000).toISOString();
        const { data: recentItems } = await supabase
          .from('social_content_items')
          .select('source_entity_id,status,created_at')
          .gte('created_at', cooldownCutoff)
          .limit(500);
        const recentlyFeaturedIds = new Set(
          (recentItems || [])
            .filter((item: any) => item.source_entity_id && !['failed', 'rejected', 'archived'].includes(item.status))
            .map((item: any) => item.source_entity_id),
        );
        const referenceDate = scheduledDate
          ? new Date(`${scheduledDate}T12:00:00Z`)
          : new Date();
        const ranked = rankEditorialCandidates(candidates, seriesSlug, { referenceDate, recentlyFeaturedIds });
        const { defaultContentTypeForSeries, defaultTemplateSlugForSeries } = await import('./_lib/social_studio.js');
        return res.status(200).json(ranked.slice(0, 20).map(({ candidate, assessment }) => ({
          ...candidate,
          contentType: defaultContentTypeForSeries(seriesSlug, candidate.type),
          templateSlug: defaultTemplateSlugForSeries(seriesSlug, candidate.type),
          editorialScore: assessment.score,
          whyNow: assessment.whyNow,
          editorialReasons: assessment.reasons,
          editorialWarnings: assessment.warnings,
        })));
      }
      if (task === 'search_candidates') {
        const q = String(req.query?.q || '');
        const type = (req.query?.type || 'all') as any;
        const limit = Number(req.query?.limit || 20);
        const { searchCandidates } = await import('./_lib/editorial/candidate_service.js');
        return res.status(200).json(await searchCandidates(q, type, limit));
      }

      if (task === 'instagram_audio_search') {
        await requireSocialStudioAdmin(req);
        const { searchInstagramAudio } = await import('./_lib/social-studio/platforms/instagram-audio.js');
        const audioType = String(req.query?.audioType || 'music') === 'original_sound' ? 'original_sound' : 'music';
        const query = String(req.query?.q || '');
        const genre = String(req.query?.genre || '');
        const mood = String(req.query?.mood || '');
        const shuffle = String(req.query?.shuffle || '') === 'true';
        const limit = Number(req.query?.limit || 40);
        const connectionId = String(req.query?.connectionId || '') || null;
        return res.status(200).json(await searchInstagramAudio({ query, genre, mood, audioType, connectionId, shuffle, limit }));
      }

      if (task === 'instagram_audio_genres') {
        await requireSocialStudioAdmin(req);
        const { AUDIO_GENRES, getAudioCatalogStats } = await import('./_lib/social-studio/platforms/instagram-audio.js');
        return res.status(200).json({ genres: AUDIO_GENRES, stats: getAudioCatalogStats() });
      }

      if (task === 'instagram_audio_recommend') {
        await requireSocialStudioAdmin(req);
        const { recommendInstagramAudioForContent } = await import('./_lib/social-studio/platforms/instagram-audio.js');
        const excludeRaw = String(req.query?.excludeAudioIds || '');
        const excludeAudioIds = excludeRaw ? excludeRaw.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
        return res.status(200).json(await recommendInstagramAudioForContent({
          title: String(req.query?.title || ''),
          genres: String(req.query?.genres || ''),
          synopsis: String(req.query?.synopsis || ''),
          theme: String(req.query?.theme || ''),
          contentType: String(req.query?.contentType || ''),
          connectionId: String(req.query?.connectionId || '') || null,
          excludeAudioIds,
          shuffle: String(req.query?.shuffle || '') === 'true',
        }));
      }

      if (task === 'publish_due') {
        await requireSocialPublisherAuth(req);
        const result = await runSocialPublisher({
          limit: Number(req.query?.limit || 10),
          lockedBy: 'cron-runner',
        });
        return res.status(200).json(result);
      }

      const summary = await getSocialStudioSummary();
      const allConnections = await getAllPlatformConnections();
      return res.status(200).json({
        ...summary,
        connections: allConnections,
      });
    }

    if (req.method === 'POST') {
      if (task === 'create_post' || task === 'create_universal_post') {
        const actor = await requireSocialStudioAdmin(req);
        return res.status(201).json(await createUniversalSocialPost(parseBody(req) as any, actor));
      }

      if (task === 'reset_studio_data') {
        const actor = await requireSocialStudioAdmin(req);
        return res.status(200).json(await resetSocialStudioData(actor));
      }

      if (task === 'social_intake_extract') {
        await requireSocialStudioAdmin(req);
        const { extractSocialIntake } = await import('./_lib/social_intake_engine.js');
        return res.status(200).json(await extractSocialIntake(req.body || {}));
      }

      if (task === 'social_intake_ocr') {
        await requireSocialStudioAdmin(req);
        const { runIntakeOcr } = await import('./_lib/social_intake_engine.js');
        return res.status(200).json(await runIntakeOcr(req.body || {}));
      }

      if (task === 'mirror_social_image') {
        await requireSocialStudioAdmin(req);
        const { url, bucket = 'posters', filename } = req.body || {};
        if (!url) return res.status(400).json({ error: 'Missing url' });
        const { mirrorImageToStorage } = await import('./_lib/image_mirror.js');
        const mirrored = await mirrorImageToStorage(url, bucket, filename);
        if (!mirrored) return res.status(502).json({ error: 'Failed to mirror image to storage' });
        return res.status(200).json({ url: mirrored });
      }

      if (task === 'social_intake_publish') {
        const actor = await requireSocialStudioAdmin(req);
        const { publishIntakeEntity } = await import('./_lib/social_intake_engine.js');
        return res.status(201).json(await publishIntakeEntity({
          entityType: req.body?.entityType,
          payload: req.body?.payload || {},
          actorId: actor.id,
        }));
      }

      if (task === 'intake_update') {
        await requireSocialStudioAdmin(req);
        const { updateSocialIntake } = await import('./_lib/social_intake.js');
        return res.status(200).json(await updateSocialIntake(req.body || {}));
      }

      if (task === 'intake_approve') {
        const actor = await requireSocialStudioAdmin(req);
        const { approveSocialIntake } = await import('./_lib/social_intake.js');
        return res.status(200).json(await approveSocialIntake(req.body || {}, actor.id));
      }

      if (task === 'intake_reject') {
        const actor = await requireSocialStudioAdmin(req);
        const { rejectSocialIntake } = await import('./_lib/social_intake.js');
        return res.status(200).json(await rejectSocialIntake(req.body || {}, actor.id));
      }

      if (task === 'intake_create_social') {
        const actor = await requireSocialStudioAdmin(req);
        const { createSocialDraftFromIntake } = await import('./_lib/social_intake.js');
        return res.status(201).json(await createSocialDraftFromIntake({
          intakeId: String(req.body?.intakeId || ''),
          captions: req.body?.captions || {},
          actorId: actor.id,
        }));
      }

      if (task === 'search_candidates') {
        await requireSocialStudioAdmin(req);
        const { q, type = 'all', limit = 20 } = req.body || {};
        const { searchCandidates } = await import('./_lib/editorial/candidate_service.js');
        return res.status(200).json(await searchCandidates(String(q || ''), type, Number(limit)));
      }

      if (task === 'update_slot_date') {
        await requireSocialStudioAdmin(req);
        const { updateEditorialCalendarSlot } = await import('./_lib/social_studio.js');
        return res.status(200).json(await updateEditorialCalendarSlot(req.body));
      }

      if (task === 'copilot_chat') {
        const actor = await requireSocialStudioAdmin(req);
        const { runStudioCopilotChat } = await import('./_lib/copilot/cohere_studio_copilot.js');
        const body = parseBody(req);
        const { message, chatHistory } = body;
        if (!message || !String(message).trim()) {
          return res.status(400).json({ error: 'Message is required' });
        }
        const result = await runStudioCopilotChat({
          message: String(message).trim(),
          chatHistory: Array.isArray(chatHistory) ? chatHistory : [],
          actor,
        });
        return res.status(200).json(result);
      }

      if (task === 'ai_generate_copy') {
        await requireSocialStudioAdmin(req);
        const { generateAICaptions } = await import('./_lib/editorial/social_copy_ai.js');
        const { candidate, series, angle, tone, preferredProvider } = req.body || {};
        if (!candidate || !candidate.name) {
          return res.status(400).json({ error: 'candidate with name is required' });
        }
        const result = await generateAICaptions({
          candidate,
          series,
          angle: (angle || tone || 'streaming_alert') as any,
          preferredProvider: preferredProvider || 'cohere',
        });
        return res.status(200).json(result);
      }

      if (task === 'generate_trivia_poll') {
        await requireSocialStudioAdmin(req);
        const { film } = req.body || {};
        if (!film?.title) {
          return res.status(400).json({ error: 'film with title is required' });
        }
        const { generateTriviaPollAI } = await import('./_lib/editorial/social_copy_ai.js');
        const result = await generateTriviaPollAI(film);
        if (!result) return res.status(500).json({ error: 'Failed to generate trivia poll' });
        return res.status(200).json({ success: true, trivia: result });
      }

      if (task === 'approve_slot') {
        const actor = await requireSocialStudioAdmin(req);
        const { approveEditorialSlot } = await import('./_lib/social_studio.js');
        return res.status(200).json(await approveEditorialSlot(req.body, actor));
      }

      if (task === 'seed_calendar') {
        await requireSocialStudioAdmin(req);
        return res.status(200).json(await seedEditorialCalendarSlots(req.body || { days: 7 }));
      }

      if (task === 'seed_calendar_drafts' || task === 'queue_weekly_drafts') {
        const actor = await requireSocialStudioAdmin(req);
        const { queueWeeklyEditorialDrafts } = await import('./_lib/social_studio.js');
        return res.status(200).json(await queueWeeklyEditorialDrafts(req.body || {}, actor));
      }

      if (task === 'disconnect_platform') {
        await requireSocialStudioAdmin(req);
        const platform = String(req.body?.platform || '').toLowerCase();
        if (!platform) return res.status(400).json({ error: 'Platform is required' });
        const connectionId = String(req.body?.connectionId || '');
        return res.status(200).json(connectionId
          ? await disconnectPlatformConnection(platform, connectionId)
          : await disconnectPlatform(platform));
      }

      if (task === 'save_connection') {
        const actor = await requireSocialStudioAdmin(req);
        const { platform, displayName, username, externalAccountId, accessToken, profileImageUrl, tokenExpiresAt, grantedScopes } = req.body || {};
        if (!platform || !username || !accessToken) {
          return res.status(400).json({ error: 'platform, username, and accessToken are required' });
        }
        return res.status(200).json(await savePlatformConnection({
          platform,
          displayName: displayName || username,
          username,
          externalAccountId: externalAccountId || username,
          accessToken,
          profileImageUrl,
          tokenExpiresAt,
          grantedScopes,
          actorId: actor.id,
        }));
      }

      if (task === 'create_r2_upload_session') {
        await requireSocialStudioAdmin(req);
        const { createR2UploadUrl } = await import('./_lib/r2.js');
        const body = parseBody(req);
        const fileName = String(body.fileName || 'clip.mp4');
        const mimeType = String(body.mimeType || 'video/mp4');
        const fileSize = Number(body.fileSize || 0);
        if (!fileSize || fileSize <= 0 || fileSize > 2 * 1024 * 1024 * 1024) return res.status(400).json({ error: 'Video size must be between 1 byte and 2 GB' });
        if (!/^video\/(mp4|webm|quicktime)$/i.test(mimeType)) return res.status(400).json({ error: 'Only MP4, WebM, or MOV videos can be uploaded' });
        return res.status(200).json(await createR2UploadUrl(fileName, mimeType));
      }

      if (task === 'attach_custom_asset') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, variantId, publicUrl, format, width, height, driveFileId, r2Key, aspectRatio } = req.body || {};
        if (!contentItemId || !publicUrl) {
          return res.status(400).json({ error: 'contentItemId and publicUrl are required' });
        }
        return res.status(200).json(await attachCustomAsset({
          contentItemId, variantId, publicUrl, format, width, height, driveFileId, r2Key, aspectRatio,
        }, actor));
      }

      if (task === 'attach_carousel_assets') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, variantId, publicUrls, assets, format, width, height } = req.body || {};
        if (!contentItemId || (!Array.isArray(publicUrls) && !Array.isArray(assets))) {
          return res.status(400).json({ error: 'contentItemId and carousel assets are required' });
        }
        return res.status(200).json(
          await attachCarouselAssets({ contentItemId, variantId, publicUrls, assets, format, width, height }, actor),
        );
      }

      if (task === 'reorder_carousel_assets') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, variantId, publicUrls, assets } = req.body || {};
        if (!contentItemId || (!Array.isArray(publicUrls) && !Array.isArray(assets))) {
          return res.status(400).json({ error: 'contentItemId and carousel assets are required' });
        }
        return res.status(200).json(await reorderCarouselAssets({ contentItemId, variantId, publicUrls, assets }, actor));
      }

      if (task === 'update_variant_caption') {
        const actor = await requireSocialStudioAdmin(req);
        const { variantId, caption } = req.body || {};
        if (typeof variantId !== 'string' || !variantId) {
          return res.status(400).json({ error: 'variantId is required' });
        }
        if (typeof caption !== 'string') {
          return res.status(400).json({ error: 'caption is required' });
        }
        return res.status(200).json(await updateSocialVariantCaption({ variantId, caption }, actor));
      }

      if (task === 'update_variant_options') {
        const actor = await requireSocialStudioAdmin(req);
        const { variantId, options, status } = req.body || {};
        if (typeof variantId !== 'string' || !variantId) {
          return res.status(400).json({ error: 'variantId is required' });
        }
        return res.status(200).json(await updateSocialVariantOptions({ variantId, options, status }, actor));
      }

      if (task === 'update_variant_asset') {
        const actor = await requireSocialStudioAdmin(req);
        const { variantId, selectedAssetId, format } = req.body || {};
        if (typeof variantId !== 'string' || !variantId) {
          return res.status(400).json({ error: 'variantId is required' });
        }
        const { updateSocialVariantAsset } = await import('./_lib/social_studio.js');
        return res.status(200).json(await updateSocialVariantAsset({ variantId, selectedAssetId, format }, actor));
      }

      if (task === 'prepare_queue_item_edit') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId } = req.body || {};
        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }
        return res.status(200).json(await prepareSocialContentItemForEdit({ contentItemId }, actor));
      }

      if (task === 'update_queue_item') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, title, variants } = req.body || {};
        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }
        return res.status(200).json(await updateSocialContentItemDraft({ contentItemId, title, variants }, actor));
      }

      if (task === 'delete_queue_item') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId } = req.body || {};
        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }
        return res.status(200).json(await deleteSocialContentItem({ contentItemId }, actor));
      }

      if (task === 'delete_scheduled_post' || task === 'delete_calendar_post' || task === 'delete_calendar_slot' || task === 'delete_calendar_slots') {
        const actor = await requireSocialStudioAdmin(req);
        const { slotId, slotIds, contentItemId, deleteSlot } = req.body || {};
        if (Array.isArray(slotIds) && slotIds.length > 0) {
          const results = await Promise.allSettled(
            slotIds.map((id: string) => deleteEditorialCalendarPost({ slotId: id, deleteSlot: deleteSlot !== false }, actor))
          );
          return res.status(200).json({ success: true, count: results.length });
        }
        if (!slotId && !contentItemId) {
          return res.status(400).json({ error: 'slotId or contentItemId is required' });
        }
        return res.status(200).json(await deleteEditorialCalendarPost({ slotId, contentItemId, deleteSlot: deleteSlot !== false }, actor));
      }

      if (task === 'threads_oauth_start') {
        const actor = await requireSocialStudioAdmin(req);
        return res.status(200).json({ authorizationUrl: await createThreadsAuthorizationUrl(req, actor) });
      }

      if (task === 'meta_oauth_start') {
        const actor = await requireSocialStudioAdmin(req);
        return res.status(200).json({ authorizationUrl: await createMetaAuthorizationUrl(req, actor) });
      }

      if (task === 'tiktok_oauth_start') {
        const actor = await requireSocialStudioAdmin(req);
        return res.status(200).json({ authorizationUrl: await createTikTokAuthorizationUrl(req, actor) });
      }

      if (task === 'threads_disconnect') {
        await requireSocialStudioAdmin(req);
        return res.status(200).json(await disconnectThreads());
      }

      if (task === 'generate_draft') {
        const actor = await requireSocialStudioAdmin(req);
        let parsed;
        try {
          parsed = parseGenerateDraftRequest(req.body);
        } catch (parseErr) {
          return res.status(400).json({ error: (parseErr as Error).message });
        }
        return res.status(201).json(await generateSocialDraft(parsed, actor));
      }

      if (task === 'streaming_poster') {
        await requireSocialStudioAdmin(req);
        assertUuid(req.body?.contentItemId, 'contentItemId');
        const { refreshStreamingPoster } = await import('./_lib/social_studio.js');
        return res.status(200).json(await refreshStreamingPoster(req.body.contentItemId, req.body.refresh === true));
      }

      if (task === 'sync_queue') {
        await requireSocialStudioAdmin(req);
        const { syncAllScheduledContentItems } = await import('./_lib/social_studio.js');
        const result = await syncAllScheduledContentItems();
        return res.status(200).json(result);
      }

      if (task === 'sync_item') {
        await requireSocialStudioAdmin(req);
        const { contentItemId, force } = req.body || {};
        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }
        const { syncContentItemWithSource } = await import('./_lib/social_studio.js');
        const result = await syncContentItemWithSource(contentItemId, { force: force === true });
        return res.status(200).json(result);
      }

      if (task === 'create_editor_video_draft') {
        const actor = await requireSocialStudioAdmin(req);
        const { title, publicUrl, storagePath, mimeType, format, fileSizeBytes, width, height, captions, platforms, assets } = req.body || {};
        return res.status(201).json(await createEditorVideoDraft({
          title, publicUrl, storagePath, mimeType, format, fileSizeBytes, width, height, assets,
          captions: captions && typeof captions === 'object' ? captions : {},
          platforms: Array.isArray(platforms) ? platforms : [],
        }, actor));
      }

      if (task === 'generate_reel') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, seriesLabel, audioStreamUrl, instagramAudio } = req.body || {};
        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }
        const { generateAndAttachReelForContentItem } = await import('./_lib/social_studio.js');
        return res.status(200).json(await generateAndAttachReelForContentItem({
          contentItemId,
          seriesLabel,
          audioStreamUrl,
          instagramAudio,
        }, actor));
      }

      if (task === 'instant_publish') {
        const actor = await requireSocialStudioAdmin(req);
        const body = req.body || {};
        const parsed = parseGenerateDraftRequest({
          ...body,
          source: 'ad_hoc',
        });
        const { supportsReelAutoGeneration } = await import('./_lib/social-studio/domain/content-types.js');
        const { generateAndAttachReelForContentItem } = await import('./_lib/social_studio.js');
        const shouldGenerateReel =
          body.asReel !== false &&
          supportsReelAutoGeneration({
            contentType: parsed.contentType,
            themeId: body.themeId,
            seriesSlug: body.seriesSlug,
          });

        const draft = await generateSocialDraft({
          ...parsed,
          // Always generate baseline editorial assets so publishing is 100% resilient
          skipAssets: false,
        }, actor);

        const contentItemId = draft.contentItem.id;

        // Apply custom captions and platform options (e.g., instagram_audio) to variants
        const customCaptions = body.captions && typeof body.captions === 'object' ? body.captions : {};
        for (const variant of draft.variants || []) {
          const customCaption = typeof customCaptions[variant.platform] === 'string'
            ? customCaptions[variant.platform].trim()
            : typeof body.caption === 'string' && body.caption.trim()
              ? body.caption.trim()
              : null;
          if (customCaption) {
            await updateSocialVariantCaption({ variantId: variant.id, caption: customCaption }, actor);
          }
          if (variant.platform === 'instagram' && body.instagramAudio) {
            await updateSocialVariantOptions({
              variantId: variant.id,
              options: {
                ...(variant.platform_options || {}),
                instagram_audio: body.instagramAudio,
              },
            }, actor);
          }
        }

        let reelResult = null;
        let reelError: Error | null = null;
        if (shouldGenerateReel) {
          try {
            reelResult = await generateAndAttachReelForContentItem({
              contentItemId,
              seriesLabel: parsed.contentType === 'upcoming_movie' ? 'New & Upcoming' : 'Now Streaming',
              audioStreamUrl: body.audioStreamUrl || null,
              instagramAudio: body.instagramAudio || null,
              durationSec: typeof body.durationSec === 'number' && body.durationSec >= 5 ? body.durationSec : 15,
            }, actor);
          } catch (reelErr: any) {
            if (/portrait poster|landscape|square/i.test(String(reelErr?.message || ''))) {
              throw Object.assign(new Error(reelErr.message), { status: reelErr?.status || 422 });
            }
            console.warn('[social] Reel auto-generation fallback to standard assets:', reelErr?.message);
            reelError = reelErr;
          }
        }

        const { supabase } = await import('./_lib/supabase.js');
        const { data: currentVariants } = await supabase
          .from('social_platform_variants')
          .select('id, platform, selected_asset_id, platform_options')
          .eq('content_item_id', contentItemId);

        const unrendered = (currentVariants || []).filter(
          (v: any) => !v.selected_asset_id && !v.platform_options?.carousel_asset_urls?.length
        );

        if (unrendered.length > 0) {
          const missingPlatforms = unrendered.map((v: any) => v.platform).join(', ');
          const detail = reelError ? ` (Reel render failed: ${reelError.message})` : '';
          throw Object.assign(new Error(`These variants have no rendered asset: ${missingPlatforms}${detail}`), { status: 409 });
        }

        const published = await publishContentItemNow({ contentItemId }, actor);
        return res.status(200).json({
          success: true,
          contentItemId,
          reel: reelResult,
          published,
        });
      }

      if (task === 'publish_editor_video_now' || task === 'publish_now') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId } = req.body || {};
        if (typeof contentItemId !== 'string' || !contentItemId) return res.status(400).json({ error: 'contentItemId is required' });
        return res.status(200).json(await publishContentItemNow({ contentItemId }, actor));
      }

      if (task === 'retry_failed' || task === 'retry_failed_variants') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, platform } = req.body || {};
        if (typeof contentItemId !== 'string' || !contentItemId) return res.status(400).json({ error: 'contentItemId is required' });
        return res.status(200).json(await retryFailedVariants({ contentItemId, platform }, actor));
      }

      if (task === 'review') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, action, reason } = req.body || {};

        if (!isSocialReviewAction(action)) {
          return res.status(400).json({ error: 'action must be submit, approve, reject or reopen' });
        }
        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }

        return res.status(200).json(await reviewContentItem({ contentItemId, action, reason }, actor));
      }

      if (task === 'schedule') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId, scheduledFor } = req.body || {};

        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }
        if (typeof scheduledFor !== 'string' || !scheduledFor) {
          return res.status(400).json({ error: 'scheduledFor is required' });
        }

        return res.status(200).json(await scheduleContentItem({ contentItemId, scheduledFor }, actor));
      }

      if (task === 'cancel_schedule') {
        const actor = await requireSocialStudioAdmin(req);
        const { contentItemId } = req.body || {};

        if (typeof contentItemId !== 'string' || !contentItemId) {
          return res.status(400).json({ error: 'contentItemId is required' });
        }

        return res.status(200).json(await cancelContentSchedule({ contentItemId }, actor));
      }

      if (task === 'publish_due') {
        await requireSocialPublisherAuth(req);
        const result = await runSocialPublisher({
          limit: Number(req.body?.limit || req.query.limit || 10),
          lockedBy: 'api-social',
        });
        return res.status(200).json(result);
      }

      return res.status(400).json({ error: 'Unsupported social task' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    console.error(`[api/social:${requestId}]`, err);
    const status = Number(err?.status || err?.statusCode || (err?.code ? 400 : 500));
    const errorMessage = err?.message || err?.error || (typeof err === 'string' ? err : 'The request could not be completed');
    return res.status(status).json({
      error: status < 500
        ? errorMessage
        : task === 'render_preview'
          ? 'The deployed graphic renderer could not complete this preview. Please retry after the deployment finishes.'
          : (err?.message || 'Social Studio could not complete that request. Please try again.'),
      requestId,
      details: err?.details || undefined,
    });
  }
}
