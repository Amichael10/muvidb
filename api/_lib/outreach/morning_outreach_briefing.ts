import { sendTelegramMessage } from '../telegram.js';
import { supabase } from '../supabase.js';
import { generateQueueBatch } from '../outreach_generator.js';

/**
 * Sends the next-day artist outreach briefing to Telegram at 1:00 PM WAT the day before
 * (e.g., Tuesday's outreach list arrives Monday afternoon at 1:00 PM WAT).
 * Prepares the queue, ensures fresh uncontacted artists are queued,
 * and shows candidate names, handles, and pitch previews so the user
 * can review on mobile ahead of tomorrow's outreach run.
 */
function formatTomorrowLabel(now = new Date()): string {
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return tomorrow.toLocaleDateString('en-GB', {
    timeZone: 'Africa/Lagos',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
}

export async function sendMorningOutreachBriefing(overrideChatId?: string | number) {
  const defaultChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  const chatId = overrideChatId ? String(overrideChatId) : defaultChatId;
  if (!chatId) {
    return { ok: false, error: 'TELEGRAM_CHAT_ID is not configured' };
  }

  // 1. Check current queued count
  let { data: queued, count, error } = await supabase
    .from('artist_outreach')
    .select(`
      id,
      person_id,
      status,
      last_message,
      people:person_id (
        id,
        name,
        slug,
        instagram_url,
        known_for_department,
        film_count
      )
    `, { count: 'exact' })
    .eq('status', 'queued')
    .order('created_at', { ascending: false })
    .limit(25);

  if (error) {
    console.error('[morning_outreach_briefing] Fetch error:', error);
    return { ok: false, error: error.message };
  }

  // 2. Auto-replenish queue if under 15 candidates
  if ((count || 0) < 15) {
    try {
      console.log('[morning_outreach_briefing] Replenishing outreach queue with AI candidates…');
      await generateQueueBatch({
        limit: 25,
        minFilms: 2,
        maxFilms: 12,
      });

      // Re-fetch after batch generation
      const refreshed = await supabase
        .from('artist_outreach')
        .select(`
          id,
          person_id,
          status,
          last_message,
          people:person_id (
            id,
            name,
            slug,
            instagram_url,
            known_for_department,
            film_count
          )
        `, { count: 'exact' })
        .eq('status', 'queued')
        .order('created_at', { ascending: false })
        .limit(25);

      if (refreshed.data) {
        queued = refreshed.data;
        count = refreshed.count;
      }
    } catch (genErr) {
      console.warn('[morning_outreach_briefing] Replenish warning:', genErr);
    }
  }

  const siteUrl = (process.env.VITE_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || 'https://muvidb.com').replace(/\/$/, '');
  const totalInQueue = count || queued?.length || 0;

  const tomorrowLabel = formatTomorrowLabel();

  if (!queued || queued.length === 0) {
    await sendTelegramMessage({
      chatId,
      text: [
        `📬 *Tomorrow's Outreach Queue — ${tomorrowLabel}*`,
        '',
        `No artists currently queued for ${tomorrowLabel}'s outreach run.`,
        'Visit the admin outreach dashboard to discover new filmmakers and actors:',
      ].join('\n'),
      replyMarkup: {
        inline_keyboard: [
          [{ text: '👥 Open Outreach Dashboard', url: `${siteUrl}/admin/outreach` }],
        ],
      },
    });
    return { ok: true, count: 0 };
  }

  const candidateLines = (queued || []).slice(0, 10).map((item: any, idx: number) => {
    const p = item.people;
    const cleanHandle = p?.instagram_url
      ? '@' + p.instagram_url.replace(/https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '')
      : '';
    const dept = p?.known_for_department || 'Actor / Crew';
    const msg = (item.last_message || '').trim();
    const preview = msg.length > 90 ? `${msg.slice(0, 85)}…` : (msg || 'Personalized pitch ready');

    return `${idx + 1}. *${p?.name || 'Artist'}* ${cleanHandle ? `(${cleanHandle})` : ''} — ${dept}\n   💬 _“${preview}”_`;
  }).join('\n\n');

  const remaining = totalInQueue > 10 ? totalInQueue - 10 : 0;

  const text = [
    `📬 *Tomorrow's Outreach List — ${tomorrowLabel} (${totalInQueue} ready)*`,
    '',
    `Here are the candidates queued for ${tomorrowLabel} (sent the afternoon before so you can review ahead):`,
    '',
    candidateLines,
    remaining > 0 ? `\n_…plus ${remaining} more in queue._` : '',
    '',
    '💻 *To send tomorrow via your residential IP:*',
    'Open terminal on your laptop and run:',
    '`npm run outreach:send`',
  ].filter(Boolean).join('\n');

  await sendTelegramMessage({
    chatId,
    text,
    replyMarkup: {
      inline_keyboard: [
        [{ text: '👥 Review All in Dashboard', url: `${siteUrl}/admin/outreach` }],
      ],
    },
  });

  return { ok: true, count: totalInQueue };
}
