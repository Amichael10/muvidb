import type { VercelRequest, VercelResponse } from '@vercel/node';
import { supabase as serviceSupabase } from './supabase.js';
import { handleCors } from './cors.js';
import { isValidAuth } from './auth.js';
import { generateQueueBatch, fetchOutreachCandidates, getHighlightFilms, generatePersonalizedPitch, evaluateOutreachEligibility } from './outreach_generator.js';
import fs from 'fs';
import path from 'path';

const SESSION_PATH = path.resolve(process.cwd(), 'scratch/ig_session.json');
const DEFAULT_OUTREACH_HANDLE = (process.env.OUTREACH_IG_HANDLE || 'muvidb_').replace(/^@/, '');
const DEFAULT_BATCH_LIMIT = 25;
const MAX_SAFE_BATCH_LIMIT = 50;
const RECOMMENDED_DAILY_MAX = 40;

export async function handleOutreach(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;

  // Verify Admin Auth
  try {
    const authOk = await isValidAuth(req);
    if (!authOk.valid) return res.status(401).json({ ok: false, error: 'Unauthorized admin access' });
  } catch (e: any) {
    return res.status(401).json({ ok: false, error: e.message });
  }

  const action = (req.query.action as string) || (req.body?.action as string) || 'list_candidates';

  // 1. Session & Connected Outreach Account Status
  if (action === 'session_status') {
    const hasSession = fs.existsSync(SESSION_PATH);
    let sessionAgeDays = null;
    if (hasSession) {
      const stats = fs.statSync(SESSION_PATH);
      sessionAgeDays = Math.round((Date.now() - stats.mtimeMs) / (1000 * 60 * 60 * 24));
    }

    const { data: igConn } = await serviceSupabase
      .from('social_connections')
      .select('id, username, display_name, status, external_account_id, last_verified_at')
      .eq('platform', 'instagram')
      .eq('username', DEFAULT_OUTREACH_HANDLE)
      .eq('status', 'connected')
      .maybeSingle();

    return res.status(200).json({
      ok: true,
      outreachHandle: `@${DEFAULT_OUTREACH_HANDLE}`,
      oauthConnected: Boolean(igConn),
      oauthAccount: igConn
        ? {
            id: igConn.id,
            username: igConn.username,
            displayName: igConn.display_name,
            externalAccountId: igConn.external_account_id,
            lastVerifiedAt: igConn.last_verified_at,
          }
        : null,
      connected: hasSession,
      sessionAgeDays,
      sessionPath: hasSession ? 'scratch/ig_session.json' : null,
      limits: {
        defaultPerBatch: DEFAULT_BATCH_LIMIT,
        maxPerRunCap: MAX_SAFE_BATCH_LIMIT,
        recommendedDailyMax: RECOMMENDED_DAILY_MAX,
        delayRangeSec: [45, 105],
      },
    });
  }

  // 2. List Candidates & Queue
  if (action === 'list_candidates') {
    try {
      const limit = Number(req.query.limit) || 50;
      const statusFilter = (req.query.status as string) || 'all';

      // Fetch candidates from people table
      let query = serviceSupabase
        .from('people')
        .select(`
          id, name, slug, bio, outreach_excluded, photo_url, instagram_url,
          known_for_department, film_count, claimed_by,
          artist_outreach(id, status, last_message, notes, contacted_at, created_at, updated_at)
        `)
        .not('instagram_url', 'is', null)
        .neq('outreach_excluded', true)
        .is('claimed_by', null)
        .order('film_count', { ascending: true })
        .limit(200);

      const { data, error } = await query;
      if (error) throw error;

      const items = (data || [])
        .filter((p: any) => evaluateOutreachEligibility(p, { minFilms: 1 }).eligible || p.artist_outreach?.length)
        .map((p: any) => {
        const outreach = Array.isArray(p.artist_outreach) ? p.artist_outreach[0] : p.artist_outreach;
        const status = outreach?.status || 'pending';
        const personSlug = p.slug || p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

        return {
          id: p.id,
          person_id: p.id,
          name: p.name,
          photo_url: p.photo_url,
          instagram_url: p.instagram_url,
          known_for_department: p.known_for_department || 'Crew / Actor',
          film_count: p.film_count || 0,
          profile_url: `https://muvidb.com/people/${personSlug}`,
          claim_url: `https://muvidb.com/claim/${personSlug}`,
          status,
          message: outreach?.last_message || '',
          notes: outreach?.notes || '',
          contacted_at: outreach?.contacted_at || null,
          created_at: outreach?.created_at || p.created_at,
        };
      });

      // Stats counts
      const counts = {
        total: items.length,
        queued: items.filter(i => i.status === 'queued').length,
        sent: items.filter(i => i.status === 'sent').length,
        pending: items.filter(i => i.status === 'pending').length,
        skipped: items.filter(i => i.status === 'skipped').length,
      };

      const filtered = statusFilter === 'all'
        ? items
        : items.filter(i => i.status === statusFilter);

      return res.status(200).json({
        ok: true,
        items: filtered.slice(0, limit),
        counts,
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // 3. Generate New AI Batch
  if (action === 'generate_batch') {
    try {
      const limit = Number(req.query.limit || req.body?.limit || req.body?.count || req.query.count) || 25;
      const minFilms = Number(req.query.min_films || req.body?.min_films) || 2;
      const maxFilms = req.query.max_films ? Number(req.query.max_films) : (req.body?.max_films ? Number(req.body?.max_films) : 10);
      const craft = (req.query.craft as string) || (req.body?.craft as string) || null;

      const result = await generateQueueBatch({
        limit,
        minFilms,
        maxFilms,
        craft,
      });
      return res.status(200).json({
        ok: true,
        success: true,
        queued: result.queued,
        queued_count: result.queued,
        candidates: result.candidates,
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // 4. Update Candidate Message / Status
  if (action === 'update_message') {
    try {
      const { person_id, message, status } = req.body;
      if (!person_id) return res.status(400).json({ ok: false, error: 'person_id is required' });

      const updateData: any = {
        updated_at: new Date().toISOString(),
      };
      if (message !== undefined) updateData.last_message = message;
      if (status !== undefined) updateData.status = status;

      const { error } = await serviceSupabase
        .from('artist_outreach')
        .upsert({
          person_id,
          ...updateData,
        }, { onConflict: 'person_id' });

      if (error) throw error;

      return res.status(200).json({ ok: true, success: true, person_id });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // 5. Cancel / Skip / Permanently Exclude Candidate
  if (action === 'cancel_candidate' || action === 'exclude_candidate') {
    try {
      const person_id = req.body?.person_id || req.query.person_id;
      const reason = String(req.body?.reason || req.query.reason || 'Excluded from outreach').trim();
      const permanent = action === 'exclude_candidate' || Boolean(req.body?.permanent);
      if (!person_id) return res.status(400).json({ ok: false, error: 'person_id is required' });

      if (permanent) {
        const { error: exclErr } = await serviceSupabase
          .from('people')
          .update({
            outreach_excluded: true,
            outreach_excluded_reason: reason,
          })
          .eq('id', person_id);
        if (exclErr) throw exclErr;
      }

      const { error } = await serviceSupabase
        .from('artist_outreach')
        .upsert({
          person_id,
          status: 'skipped',
          ...(permanent ? { notes: `[excluded] ${reason}` } : {}),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'person_id' });

      if (error) throw error;

      return res.status(200).json({ ok: true, success: true, person_id, status: 'skipped', excluded: permanent });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // 6. Generate Single Artist Personalized Pitch (Instant Send Studio)
  if (action === 'generate_single') {
    try {
      const personId = String(req.body?.person_id || req.query.person_id || '').trim();
      if (!personId) return res.status(400).json({ ok: false, error: 'person_id is required' });

      const { data: person, error: personErr } = await serviceSupabase
        .from('people')
        .select('id, name, slug, known_for_department, gender, nationality')
        .eq('id', personId)
        .maybeSingle();

      if (personErr) throw personErr;
      if (!person) return res.status(404).json({ ok: false, error: 'Artist not found' });

      const highlightFilms = await getHighlightFilms(person.id);
      const slug = person.slug || person.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const profileUrl = `https://muvidb.com/people/${slug}`;
      const claimUrl = `https://muvidb.com/claim?person=${encodeURIComponent(slug)}`;

      const message = await generatePersonalizedPitch({
        name: person.name,
        gender: person.gender,
        nationality: person.nationality,
        department: person.known_for_department,
        highlightFilms,
        profileUrl,
        claimUrl,
      });

      return res.status(200).json({
        ok: true,
        person_id: person.id,
        highlight_films: highlightFilms,
        profile_url: profileUrl,
        claim_url: claimUrl,
        message,
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  return res.status(400).json({ ok: false, error: 'Unknown outreach action' });
}
