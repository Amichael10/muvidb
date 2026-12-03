import { supabase } from './supabase.js';
import { sendTelegramMessage, telegramConfigured } from './telegram.js';
import { enqueueMovieWhatsAppAlert } from './whatsapp_alert_queue.js';
import { enqueueCastingWhatsAppAlert } from './whatsapp_casting_alerts.js';
import { MAX_WHATSAPP_ATTEMPTS, UNCONFIRMED_AFTER_MS } from './whatsapp_retry_policy.js';

export async function getWhatsAppHealth() {
  const cutoff = new Date(Date.now() - UNCONFIRMED_AFTER_MS).toISOString();
  const fields = 'id,film_id,status,error_message,error_code,attempts,last_attempt_at,next_retry_at,films(title)';
  const castingFields = 'id,opportunity_id,matched_category,status,error_message,error_code,attempts,last_attempt_at,next_retry_at,marketplace_opportunities(title)';
  const [
    movieResults,
    castingFailed,
    castingUnconfirmed,
    castingQueueErrors,
    castingRecent,
    castingSubsCount,
  ] = await Promise.all([
    Promise.all([
      supabase.from('whatsapp_movie_alert_log').select(fields, { count: 'exact' }).eq('status', 'failed').order('last_attempt_at', { ascending: false }).limit(50),
      supabase.from('whatsapp_movie_alert_log').select(fields, { count: 'exact' }).eq('status', 'sent').lt('last_attempt_at', cutoff).order('last_attempt_at').limit(50),
      supabase.from('whatsapp_movie_alert_queue').select('film_id,last_error,available_at,films(title)', { count: 'exact' }).not('last_error', 'is', null).neq('last_error', 'Waiting for film publication').limit(20),
      supabase.from('whatsapp_movie_alert_log').select(fields).order('last_attempt_at', { ascending: false }).limit(20),
    ]),
    supabase.from('whatsapp_casting_alert_log').select(castingFields, { count: 'exact' }).eq('status', 'failed').order('last_attempt_at', { ascending: false }).limit(30),
    supabase.from('whatsapp_casting_alert_log').select(castingFields, { count: 'exact' }).eq('status', 'sent').lt('last_attempt_at', cutoff).order('last_attempt_at').limit(30),
    supabase.from('whatsapp_casting_alert_queue').select('opportunity_id,last_error,available_at,marketplace_opportunities(title)', { count: 'exact' }).not('last_error', 'is', null).limit(20),
    supabase.from('whatsapp_casting_alert_log').select(castingFields).order('last_attempt_at', { ascending: false }).limit(20),
    supabase.from('casting_alert_subscriptions').select('user_id', { count: 'exact', head: true }).eq('enabled', true),
  ]);
  for (const result of movieResults) if (result.error) throw new Error(result.error.message);

  // Casting tables may not exist yet before migration is applied; fail gracefully in health overview.
  const castingAvailable = !castingFailed.error;
  return {
    failedCount: movieResults[0].count || 0, unconfirmedCount: movieResults[1].count || 0,
    queueErrorCount: movieResults[2].count || 0,
    failed: movieResults[0].data || [], unconfirmed: movieResults[1].data || [],
    queueErrors: movieResults[2].data || [], recent: movieResults[3].data || [],
    casting: castingAvailable
      ? {
          activeSubscribers: castingSubsCount.count || 0,
          failedCount: castingFailed.count || 0,
          unconfirmedCount: castingUnconfirmed.count || 0,
          queueErrorCount: castingQueueErrors.count || 0,
          failed: castingFailed.data || [],
          unconfirmed: castingUnconfirmed.data || [],
          queueErrors: castingQueueErrors.data || [],
          recent: castingRecent.data || [],
        }
      : null,
    notificationsConfigured: telegramConfigured(), checkedAt: new Date().toISOString(),
  };
}

export async function monitorWhatsAppAlerts() {
  const deadline = Date.now() + 45_000;
  const now = new Date().toISOString();
  const { data: retries, error } = await supabase.from('whatsapp_movie_alert_log')
    .select('film_id').eq('status', 'failed').lt('attempts', MAX_WHATSAPP_ATTEMPTS)
    .lte('next_retry_at', now).limit(100);
  if (error) throw new Error(error.message);
  for (const filmId of new Set((retries || []).map(row => row.film_id))) await enqueueMovieWhatsAppAlert(filmId);

  if (!telegramConfigured()) return { retryCandidates: retries?.length || 0, notificationsConfigured: false };
  const cutoff = new Date(Date.now() - UNCONFIRMED_AFTER_MS).toISOString();
  const { data: issues, error: issueError } = await supabase.from('whatsapp_movie_alert_log')
    .select('id,film_id,status,error_message,attempts,next_retry_at,last_attempt_at,films(title)')
    .is('issue_notified_at', null)
    .or(`status.eq.failed,and(status.eq.sent,last_attempt_at.lt.${cutoff})`)
    .order('last_attempt_at').limit(20);
  if (issueError) throw new Error(issueError.message);
  const { data: queueIssues, error: queueError } = await supabase.from('whatsapp_movie_alert_queue')
    .select('film_id,last_error,films(title)').is('issue_notified_at', null)
    .not('last_error', 'is', null).neq('last_error', 'Waiting for film publication').limit(20);
  if (queueError) throw new Error(queueError.message);
  let notified = 0;
  for (const [table, rows, key] of [
    ['whatsapp_movie_alert_log', issues || [], 'id'],
    ['whatsapp_movie_alert_queue', queueIssues || [], 'film_id'],
  ] as const) {
    for (const row of rows as any[]) {
      if (Date.now() >= deadline) return { retryCandidates: retries?.length || 0, notified, notificationsConfigured: true };
      // Claim notification atomically to avoid repeats from overlapping cron runs.
      let claim = supabase.from(table).update({ issue_notified_at: now })
        .eq(key, row[key]).is('issue_notified_at', null);
      if (table === 'whatsapp_movie_alert_log') {
        claim = claim.eq('status', row.status).eq('last_attempt_at', row.last_attempt_at);
      }
      const { data: claimed, error: claimError } = await claim.select(key);
      if (claimError) throw new Error(claimError.message);
      if (!claimed?.length) continue;
      const detail = row.status === 'sent' ? 'No delivery confirmation after 30 minutes. Not resent automatically.'
        : (row.error_message || row.last_error || 'Delivery failed');
      const text = `WhatsApp alert needs attention\n${row.films?.title || row.film_id}\n${detail}\n${row.next_retry_at ? `Retry scheduled: ${row.next_retry_at}` : 'Check the admin overview.'}\nhttps://muvidb.com/admin`;
      const sent = await sendTelegramMessage(text);
      if (!sent.ok) {
        const { error: resetError } = await supabase.from(table).update({ issue_notified_at: null }).eq(key, row[key]).eq('issue_notified_at', now);
        if (resetError) throw new Error(resetError.message);
        throw new Error(`WhatsApp monitoring notification failed: ${sent.error}`);
      }
      notified++;
    }
  }
  return { retryCandidates: retries?.length || 0, notified, notificationsConfigured: true };
}

/** Queues eligible failed casting alerts for retry and reports casting queue/delivery issues. */
export async function monitorCastingWhatsAppAlerts() {
  const now = new Date().toISOString();
  const { data: retries, error } = await supabase
    .from('whatsapp_casting_alert_log')
    .select('opportunity_id')
    .eq('status', 'failed')
    .lt('attempts', MAX_WHATSAPP_ATTEMPTS)
    .lte('next_retry_at', now)
    .limit(100);
  if (error) throw new Error(error.message);

  for (const opportunityId of new Set((retries || []).map((row) => row.opportunity_id))) {
    await enqueueCastingWhatsAppAlert(opportunityId);
  }

  return { retryCandidates: retries?.length || 0 };
}
