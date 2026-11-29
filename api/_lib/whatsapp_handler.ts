/**
 * WhatsApp Endpoints Handler:
 * 1. POST /api/whatsapp?action=opt-in
 *    Allows authenticated user to update their phone and toggle WhatsApp alerts.
 * 2. POST /api/whatsapp?action=trigger-alert (Admin only)
 *    Queues a film for the scheduled WhatsApp dispatcher.
 * 3. GET / POST /api/whatsapp?action=webhook
 *    Meta WhatsApp Webhook for token verification and incoming 'STOP' unsubscribe messages.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { supabase } from './supabase.js';
import { isValidAuth } from './auth.js';
import { handleCors } from './cors.js';
import { normalizeWhatsAppNumber } from './meta_whatsapp.js';
import { enqueueMovieWhatsAppAlert } from './whatsapp_alert_queue.js';
import { recordWhatsAppDeliveryStatuses } from './whatsapp_delivery_status.js';
import { getWhatsAppHealth } from './whatsapp_monitor.js';
import { verifyMetaWebhookSignature } from './webhook_signature.js';
import type { RawBodyRequest } from './request_body.js';

export async function handleWhatsApp(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;

  const action = req.query.action || req.query.op || '';
  if (req.method === 'GET' && action === 'health') {
    if (!(await isValidAuth(req)).valid) return res.status(401).json({ error: 'Admin authentication required' });
    res.setHeader('Cache-Control', 'no-store');
    try { return res.status(200).json(await getWhatsAppHealth()); }
    catch (error: any) { return res.status(500).json({ error: error.message }); }
  }

  // ── META WEBHOOK VERIFICATION (GET) ─────────────────────────────────────────
  if (req.method === 'GET' && (action === 'webhook' || req.query['hub.mode'])) {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const expectedToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
    if (!expectedToken) return res.status(503).json({ error: 'Webhook verification is not configured' });

    if (mode === 'subscribe' && token === expectedToken) {
      console.log('[WhatsApp Webhook] Verification successful');
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'Verification token mismatch' });
  }

  // ── META INBOUND WEBHOOK (POST) ─────────────────────────────────────────────
  // Handles incoming messages such as 'STOP' or button click to unsubscribe
  if (req.method === 'POST' && action === 'webhook') {
    // WhatsApp may be attached either to its dedicated Meta app or to the
    // project's existing Meta app. Accept a valid signature from either
    // configured app secret; never fall back to accepting an unsigned body.
    const secrets = [...new Set([
      process.env.WHATSAPP_APP_SECRET,
      process.env.META_APP_SECRET,
    ].map(value => (value || '').trim()).filter(Boolean))];
    if (!secrets.length) return res.status(503).json({ error: 'Webhook signature verification is not configured' });
    const rawBody = (req as RawBodyRequest).rawBody;
    const signature = req.headers['x-hub-signature-256'];
    if (!secrets.some(secret => verifyMetaWebhookSignature(rawBody, signature, secret))) {
      console.warn('[WhatsApp Webhook] Signature rejected', {
        hasRawBody: Buffer.isBuffer(rawBody),
        hasSignature: typeof signature === 'string',
        configuredSecretCount: secrets.length,
      });
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }
    const body = req.body;
    try {
      await recordWhatsAppDeliveryStatuses(body);
      const entry = body?.entry?.[0];
      const changes = entry?.changes?.[0];
      const value = changes?.value;
      const message = value?.messages?.[0];

      if (message) {
        const from = message.from; // Sender phone number
        const text = (message.text?.body || message.button?.text || '').trim().toUpperCase();

        if (text === 'STOP' || text === 'UNSUBSCRIBE') {
          console.log(`[WhatsApp Webhook] STOP received from ${from}. Opting out user.`);
          const normalized = normalizeWhatsAppNumber(from);
          // Look up user by phone and disable whatsapp_enabled
          await supabase
            .from('users')
            .update({ whatsapp_enabled: false })
            .in('whatsapp_phone', [normalized, `+${normalized}`]);
        }
      }
      return res.status(200).json({ status: 'ok' });
    } catch (err: any) {
      console.error('[WhatsApp Webhook] Inbound handling error:', err);
      return res.status(500).json({ status: 'error_logged' });
    }
  }

  // ── USER OPT-IN / PROFILE UPDATE / SYNC (POST) ──────────────────────────────
  if (req.method === 'POST' && (action === 'opt-in' || action === 'update-profile' || action === 'sync-user')) {
    const authHeader = req.headers['authorization'];
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Sign in required' });
    }
    const token = authHeader.split(' ')[1];
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const { phone, enabled = true, personId, personIds, name, markOnboardingSeen } = req.body || {};
    const normalizedPhone = phone ? normalizeWhatsAppNumber(phone) : null;

    if (phone && (!normalizedPhone || normalizedPhone.length < 9)) {
      return res.status(400).json({ error: 'Please enter a valid phone number with country code' });
    }

    const resolvedName = name?.trim() || user.user_metadata?.name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';

    // Upsert user record in public.users using service role to prevent FK constraint failures
    const upsertPayload: Record<string, any> = {
      id: user.id,
      email: user.email,
      name: resolvedName,
      whatsapp_enabled: Boolean(enabled),
    };
    if (normalizedPhone) {
      upsertPayload.whatsapp_phone = normalizedPhone;
    }

    const { error: upsertErr } = await supabase
      .from('users')
      .upsert(upsertPayload, { onConflict: 'id' });

    if (upsertErr) {
      console.error('[WhatsApp Opt-In/Profile] User upsert failed:', upsertErr);
      return res.status(500).json({ error: 'Failed to update preferences' });
    }

    // Sync auth user_metadata so frontend immediately reflects changes
    try {
      await supabase.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...user.user_metadata,
          name: resolvedName,
          ...(normalizedPhone ? { whatsapp_phone: normalizedPhone } : {}),
          whatsapp_enabled: Boolean(enabled),
          ...(markOnboardingSeen ? { whatsapp_onboarding_seen_at: new Date().toISOString() } : {}),
        },
      });
    } catch (metaErr) {
      console.warn('[WhatsApp Opt-In] Meta update warning:', metaErr);
    }

    // Ensure follows records exist for any provided personId / personIds
    const targetIds = Array.from(
      new Set([
        ...(Array.isArray(personIds) ? personIds : []),
        ...(personId ? [personId] : []),
      ].filter((id) => typeof id === 'string' && id.trim().length > 0))
    ).slice(0, 30);

    if (targetIds.length > 0) {
      await supabase
        .from('follows')
        .upsert(
          targetIds.map((pid) => ({
            user_id: user.id,
            person_id: pid,
            notify_whatsapp: Boolean(enabled && (normalizedPhone || user.user_metadata?.whatsapp_phone)),
          })),
          { onConflict: 'user_id,person_id' }
        );
    }

    return res.status(200).json({
      success: true,
      whatsapp_phone: normalizedPhone || user.user_metadata?.whatsapp_phone || null,
      whatsapp_enabled: Boolean(enabled),
      name: resolvedName,
    });
  }

  // ── ADMIN TEST / TRIGGER MOVIE ALERT (POST) ────────────────────────────────
  if (req.method === 'POST' && action === 'trigger-alert') {
    const auth = await isValidAuth(req);
    if (!auth.valid) {
      return res.status(401).json({ error: 'Admin or Cron authentication required' });
    }

    const { filmId } = req.body || {};
    if (!filmId) return res.status(400).json({ error: 'filmId is required' });
    const { data: film, error } = await supabase.from('films').select('id').eq('id', filmId).maybeSingle();
    if (error) return res.status(500).json({ error: 'Cannot read film' });
    if (!film) return res.status(404).json({ error: 'Film not found' });
    try {
      await enqueueMovieWhatsAppAlert(filmId);
      return res.status(202).json({ success: true, queued: true });
    } catch (error) {
      console.error('[WhatsApp Alert] Queue failure:', error);
      return res.status(500).json({ error: 'Could not queue WhatsApp alert' });
    }
  }

  return res.status(404).json({ error: 'Unknown action' });
}
