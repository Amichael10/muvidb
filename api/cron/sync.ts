import type { VercelRequest, VercelResponse } from '@vercel/node';
import { supabase } from '../_lib/supabase.js';
import { handleCors } from '../_lib/cors.js';
import { isValidAuth } from '../_lib/auth.js';
import { runCastExtraction, runTitleCleanup } from '../_lib/ai_maintenance.js';
import { runShowtimesSync, runVideosSync, runTMDBSync, purgeStaleUnmappedChannelVideos, refreshYouTubeViewCounts } from '../_lib/sync_service.js';
import { enrichMissingSynopsesConcurrent } from '../_lib/cohere_enrichment.js';
import { sweepStaleCinemas } from '../_lib/cinema-adapters/index.js';
import refreshVideosHandler from '../_lib/refresh_videos_handler.js';
import mirrorImagesHandler from '../_lib/mirror_images_handler.js';
import { classifyFilmKinds } from '../_lib/film_kind_classifier.js';
import { runPeopleCutoutJob } from '../_lib/people_cutouts.js';
import { sweepAndUpdatePlayStatuses, syncUtopiaTheatreProductions, syncPartyVerseTicketingBoxOffice, syncEkoHotelsTicketingBoxOffice } from '../_lib/theatre_service.js';
import { syncAllTheatricalHubs } from '../_lib/theatre_hubs_scraper.js';
import { runYouTubeUploadWatch } from '../_lib/youtube_upload_notify.js';
import { runCriticsSync } from '../_lib/critics_sync.js';
import { runWhatsAppAlertQueue, backfillMovieWhatsAppAlertQueue } from '../_lib/whatsapp_alert_queue.js';
import {
  backfillCastingWhatsAppAlertQueue,
  runCastingWhatsAppAlertQueue,
} from '../_lib/whatsapp_casting_alerts.js';
import { monitorWhatsAppAlerts, monitorCastingWhatsAppAlerts } from '../_lib/whatsapp_monitor.js';
import { planRollingSocialCalendar } from '../_lib/editorial/monthly_planner.js';
import { runSocialPreflight } from '../_lib/editorial/social_preflight.js';
import { pruneSocialAssets, runSocialPublisher } from '../_lib/social_studio.js';


/**
 * Main Cron Entry Point
 * Orchestrates various sync tasks: showtimes, videos, TMDB discovery, and AI maintenance.
 */

export const maxDuration = 300; // 5-minute timeout
export const config = { maxDuration: 300 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).end();
  
  // Auth Check
  if (!(await isValidAuth(req)).valid) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { task } = req.query;
  const startTime = Date.now();
  const isSunday = new Date().getUTCDay() === 0;

  try {
    // ── CASE 1: Run ALL Tasks ────────────────────────────────────────────────
    if (!task) {
      console.log(`[cron/sync] No task specified, running master daily sync (isSunday=${isSunday})...`);
      
      const { data: masterLog } = await supabase.from('sync_logs').insert({
        source: 'master',
        status: 'running',
        message: `Running all sync tasks (Sunday weekly tasks: ${isSunday})...`
      }).select().single();

      const results: any = {};
      const tasks = [
        { name: 'showtimes', fn: runShowtimesSync },
        { name: 'videos', fn: runVideosSync },
        { name: 'tmdb', fn: runTMDBSync },
        { name: 'theatre_status_sweep', fn: sweepAndUpdatePlayStatuses },
        { name: 'theatre_hubs_sync', fn: syncAllTheatricalHubs },
        { name: 'utopia_theatre', fn: syncUtopiaTheatreProductions },
        ...(isSunday ? [{ name: 'critics', fn: runCriticsSync }] : []),
        { name: 'box_office_digest', fn: async () => {
          const { runBoxOfficeDigestSync } = await import('../_lib/box_office_digest.js');
          return runBoxOfficeDigestSync();
        }},
        { name: 'ai_maintenance', fn: runAIMaintenance },
        { name: 'social_plan', fn: () => planRollingSocialCalendar({ days: 7 }) }
      ];

      for (const t of tasks) {
        const tStart = Date.now();
        try {
          const res = await t.fn();
          results[t.name] = res;
          
          await supabase.from('sync_logs').insert({
            source: t.name,
            status: 'success',
            message: `Completed ${t.name} task`,
            details: res,
            duration_ms: Date.now() - tStart,
            items_processed: res.processed || res.upserted || res.imported || 0,
            items_updated: res.upserted || res.imported || 0
          });
        } catch (e: any) {
          console.error(`[cron/sync] Task ${t.name} failed:`, e.message);
          results[t.name] = { error: e.message };
          
          await supabase.from('sync_logs').insert({
            source: t.name,
            status: 'error',
            message: e.message,
            duration_ms: Date.now() - tStart,
            items_failed: 1
          });
        }
      }
      
      if (masterLog) {
        await supabase.from('sync_logs').update({
          status: 'success',
          message: 'All sync tasks completed',
          details: { results, completed_at: new Date().toISOString() },
          duration_ms: Date.now() - startTime
        }).eq('id', masterLog.id);
      }
      
      return res.status(200).json({
        success: true,
        message: 'All sync tasks completed',
        results
      });
    }

    // ── CASE 2: Run Specific Task ───────────────────────────────────────────
    console.log(`[cron/sync] Starting task: ${task}`);
    
    const { data: taskLog } = await supabase.from('sync_logs').insert({
      source: task as string,
      status: 'running',
      message: `Running ${task} task...`
    }).select().single();

    const tStart = Date.now();
    let result: any;

    switch (task) {
      case 'whatsapp_alerts': {
        let monitoring: any;
        try { monitoring = await monitorWhatsAppAlerts(); }
        catch (error: any) {
          monitoring = { error: error.message };
          console.error('[WhatsApp monitoring]', error.message);
        }
        // Fill the queue before draining it. No publish path enqueues alerts,
        // so without this the drain below runs against an empty queue forever.
        // Isolated from the drain: a scan failure must not stop delivery of
        // whatever is already queued.
        let backfill: any;
        try { backfill = await backfillMovieWhatsAppAlertQueue(); }
        catch (error: any) {
          backfill = { error: error.message };
          console.error('[WhatsApp backfill]', error.message);
        }
        const movieQueue = await runWhatsAppAlertQueue();

        let casting: any = null;
        try {
          const castingMonitor = await monitorCastingWhatsAppAlerts().catch((e: any) => ({ error: e.message }));
          const castingBackfill = await backfillCastingWhatsAppAlertQueue().catch((e: any) => ({ error: e.message }));
          const castingQueue = await runCastingWhatsAppAlertQueue();
          casting = { ...castingQueue, backfill: castingBackfill, monitoring: castingMonitor };
        } catch (error: any) {
          casting = { error: error.message };
          console.error('[WhatsApp casting alerts]', error.message);
        }

        result = { ...movieQueue, backfill, monitoring, casting };
        break;
      }
      case 'whatsapp_casting_alerts': {
        const monitoring = await monitorCastingWhatsAppAlerts().catch((e: any) => ({ error: e.message }));
        const backfill = await backfillCastingWhatsAppAlertQueue().catch((e: any) => ({ error: e.message }));
        const queue = await runCastingWhatsAppAlertQueue();
        result = { ...queue, backfill, monitoring };
        break;
      }
      case 'showtimes': {
        const limit = req.query.limit === 'all' ? undefined : (Number(req.query.limit) || 8);
        result = await runShowtimesSync({ limit, concurrency: 4 });
        break;
      }
      case 'cinema_cleanup': result = { task: 'cinema_cleanup', ...(await sweepStaleCinemas()) }; break;
      case 'videos':      
        return res.status(200).json({ 
          task: 'videos', 
          status: 'moved_to_github_actions',
          message: 'YouTube sync now runs directly in GitHub Actions to bypass Vercel timeout limits.' 
        });
      case 'tmdb':           result = await runTMDBSync(); break;
      case 'ai_maintenance': result = await runAIMaintenance(); break;
      case 'cohere_synopses':
        const synCount = await enrichMissingSynopsesConcurrent();
        result = { task: 'cohere_synopses', updated: synCount };
        break;
      case 'refresh_videos': return await refreshVideosHandler(req, res);
      case 'mirror_images':  return await mirrorImagesHandler(req, res);
      // ~21s per person (upload, async add-on poll, download, store), against a
      // 60s function budget — so two per run, not a big batch.
      case 'people_cutouts': result = await runPeopleCutoutJob({ limit: 2 }); break;
      // Advisory only — records a verdict, never hides or deletes a film.
      case 'classify_film_kinds': result = await classifyFilmKinds({ limit: 100 }); break;
      case 'purge_stale_buffer':
        result = { task: 'purge_stale_buffer', status: 'disabled', deleted: 0, message: 'Purge script disabled per user policy: unmapped videos are preserved and never deleted.' };
        break;
      case 'theatre_status_sweep': result = await sweepAndUpdatePlayStatuses(); break;
      case 'theatre_hubs_sync':
      case 'theatre_hubs': {
        const hubsRes = await syncAllTheatricalHubs();
        const sweepRes = await sweepAndUpdatePlayStatuses();
        result = {
          task: 'theatre_hubs_sync',
          status: 'success',
          message: 'Synchronized live theatrical hubs (Tix.africa, Ariiya, MUSON, Anthill, Nairabox)',
          ...hubsRes,
          sweep: sweepRes,
        };
        break;
      }
      case 'bap_theatre': {
        const sweepRes = await sweepAndUpdatePlayStatuses();
        result = {
          task: 'bap_theatre',
          status: 'success',
          message: 'Synchronized Terra Kulture and BAP Productions performance runs and venues',
          details: sweepRes
        };
        break;
      }
      case 'theatre_box_office': {
        const sweepRes = await sweepAndUpdatePlayStatuses();
        const pvRes = await syncPartyVerseTicketingBoxOffice();
        const ekoRes = await syncEkoHotelsTicketingBoxOffice();
        result = {
          task: 'theatre_box_office',
          status: 'success',
          message: 'Audited documented stage admissions & synchronized active play statuses and ticketing platforms',
          plays_audited: sweepRes.total,
          plays_updated: sweepRes.updated,
          active_runs: sweepRes.running,
          upcoming_runs: sweepRes.upcoming,
          archived_runs: sweepRes.archived,
          ticketing_synced: pvRes.synced + ekoRes.synced,
          ticketing_results: pvRes.results,
          eko_hotels: ekoRes,
        };
        break;
      }
      case 'utopia_theatre':
      case 'theatre_sync': {
        const utopiaRes = await syncUtopiaTheatreProductions();
        const sweepRes = await sweepAndUpdatePlayStatuses();
        result = { task: 'utopia_theatre', utopia: utopiaRes, sweep: sweepRes };
        break;
      }
      case 'youtube_watch':
        return res.status(200).json({
          task: 'youtube_watch',
          status: 'moved_to_github_actions',
          message: 'YouTube fast watch now runs directly in GitHub Actions to protect Vercel compute limits.'
        });
      case 'views':                result = await refreshYouTubeViewCounts({ maxBatches: 5 }); break;
      case 'comments': {
        const { runCommentMining } = await import('../_lib/comment_reviews.js');
        const aiCap = Number(req.query.aiCap) || 2;
        const scan = Number(req.query.scan) || 6;
        result = await runCommentMining({ scan, aiCap });
        break;
      }
      // One-off sweep: ratings mined before the engagement-bait filter landed
      // were built partly on "gather here" and "first to comment" noise. This
      // re-mines them oldest-first, clearing each film's stored comments so the
      // junk actually goes rather than lingering beside the new rows.
      case 'comments_remine': {
        const { runCommentMining } = await import('../_lib/comment_reviews.js');
        const cutoff = process.env.COMMENT_REMINE_BEFORE || '2026-10-22T00:00:00Z';
        result = await runCommentMining({ remineBefore: cutoff, replace: true, aiCap: 10 });
        break;
      }
      case 'social_plan':
      // `daily_social_schedule` is the name the publisher workflow has always
      // dispatched. calendar_service was retired in 274e71b, so both names now
      // run the rolling planner.
      case 'daily_social_schedule':
      case 'social_schedule':       result = await planRollingSocialCalendar({ days: 7 }); break;
      case 'social_preflight':      result = await runSocialPreflight(); break;
      case 'social_publish':        result = await runSocialPublisher({ lockedBy: 'cron-sync' }); break;
      case 'social_prune_assets':   result = await pruneSocialAssets(); break;
      case 'morning_briefing': {
        const todayUtc = new Date().toISOString().slice(0, 10);
        if (todayUtc < '2027-01-03') {
          result = { task: 'morning_briefing', skipped: true, reason: `Holiday outreach halt through 2027-01-02 (resumes 2027-01-03); today=${todayUtc}` };
          break;
        }
        const { sendMorningOutreachBriefing } = await import('../_lib/outreach/morning_outreach_briefing.js');
        let outreachRes: any = null;
        try {
          outreachRes = await sendMorningOutreachBriefing();
        } catch (e: any) {
          console.error('[cron/sync] Morning outreach briefing error:', e?.message || e);
          outreachRes = { ok: false, error: e?.message || String(e) };
        }
        result = { task: 'morning_briefing', outreach: outreachRes };
        break;
      }
      case 'morning_outreach': {
        const todayUtc = new Date().toISOString().slice(0, 10);
        if (todayUtc < '2027-01-03') {
          result = { task: 'morning_outreach', skipped: true, reason: `Holiday outreach halt through 2027-01-02 (resumes 2027-01-03); today=${todayUtc}` };
          break;
        }
        const { sendMorningOutreachBriefing } = await import('../_lib/outreach/morning_outreach_briefing.js');
        result = await sendMorningOutreachBriefing();
        break;
      }
      case 'journal_draft': {
        const { generateJournalDraft } = await import('../_lib/journal_generator.js');
        const requestedCategory = typeof req.query.category === 'string'
          ? (req.query.category as any)
          : undefined;
        result = await generateJournalDraft({
          category: requestedCategory,
          notifyTelegram: req.query.notify !== 'false',
        });
        break;
      }
      case 'critics':              result = await runCriticsSync(); break;
      // Video critics. Discovery only: the transcript fetch needs a residential
      // IP, so services/local-clipper drains the queue this fills.
      case 'critic_videos': {
        const { pollCriticChannels } = await import('../_lib/critic_video_candidates.js');
        result = await pollCriticChannels({ limit: 20 });
        break;
      }
      case 'kava':      
        return res.status(200).json({ 
          task: 'kava', 
          status: 'moved_to_github_actions',
          message: 'Kava sync now runs directly in GitHub Actions to bypass Vercel timeout limits.' 
        });
            case 'box_office_digest': {
        const { runBoxOfficeDigestSync } = await import('../_lib/box_office_digest.js');
        result = await runBoxOfficeDigestSync();
        break;
      }
      default:
        return res.status(400).json({ error: 'Invalid task' });
    }

    if (taskLog) {
      await supabase.from('sync_logs').update({
        status: 'success',
        message: `Completed ${task} task`,
        details: { result, completed_at: new Date().toISOString() },
        duration_ms: Date.now() - tStart,
        items_processed: result.processed || result.upserted || result.imported || 0,
        items_updated: result.upserted || result.imported || 0
      }).eq('id', taskLog.id);
    }

    return res.status(200).json(result);

  } catch (err: any) {
    console.error(`[cron/sync] Fatal error in ${task || 'master'}:`, err.message);
    
    await supabase.from('sync_logs').insert({
      source: (task as string) || 'master',
      status: 'error',
      message: err.message,
      duration_ms: Date.now() - startTime,
      items_failed: 1
    });
    
    return res.status(500).json({ error: err.message });
  }
}

// ── TASK: AI MAINTENANCE ─────────────────────────────────────────────────────
// Orchestrates extract_cast → cleanup_titles → cohere_synopses in sequence.
// Isolated here to keep the switch statement clean and manage sequential dependencies.
async function runAIMaintenance() {
  console.log('[AI Maintenance] Starting automated AI pipeline...');
  const results: any = { extract_cast: null, cleanup_titles: null, cohere_synopses: null };

  // 1. Extract Cast (must run first to capture actor names from messy titles)
  try {
    results.extract_cast = await runCastExtraction();
  } catch (err: any) {
    results.extract_cast = { error: err.message };
  }

  // 2. Title Cleaner Retired (titles are cleaned directly on video import)
  results.cleanup_titles = {
    status: 'retired',
    message: 'Background title cleaner is retired; titles are cleaned directly on video import.',
    analyzed: 0,
    applied: 0,
  };

  // 3. Cohere Synopses (generates factual 2-sentence loglines for films missing synopses)
  try {
    const updatedCount = await enrichMissingSynopsesConcurrent();
    results.cohere_synopses = { updated: updatedCount };
  } catch (err: any) {
    results.cohere_synopses = { error: err.message };
  }

  return {
    task: 'ai_maintenance',
    processed: (results.extract_cast?.analyzed || 0) + (results.cohere_synopses?.updated || 0),
    upserted: (results.extract_cast?.applied || 0) + (results.cohere_synopses?.updated || 0),
    ...results
  };
}
