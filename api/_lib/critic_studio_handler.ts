import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabase } from './supabase.js';
import { sendTelegramMessage } from './telegram.js';

function readBearer(req: VercelRequest) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

async function resolveAuth(req: VercelRequest) {
  const supabase = getSupabase();
  const token = readBearer(req);
  if (!token) return { supabase, user: null, isAdmin: false };
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return { supabase, user: null, isAdmin: false };
  const { data: profile } = await supabase
    .from('users')
    .select('id, role, name, email')
    .eq('id', user.id)
    .maybeSingle();
  const role = profile?.role || user.user_metadata?.role || 'fan';
  return {
    supabase,
    user: { ...user, role, name: profile?.name || user.user_metadata?.name || user.email?.split('@')[0] },
    isAdmin: role === 'admin',
  };
}

function slugify(value: string) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'critic';
}

export async function handleCriticStudio(req: VercelRequest, res: VercelResponse) {
  try {
    const { supabase, user, isAdmin } = await resolveAuth(req);
    const action = String(req.query.action || req.body?.action || '').trim();

    if (req.method === 'GET' && action === 'get-my-critic') {
      if (!user) return res.status(401).json({ error: 'Authentication required' });

      const { data: critic } = await supabase
        .from('critics')
        .select('*')
        .eq('claimed_by', user.id)
        .limit(1)
        .maybeSingle();

      const { data: claim } = await supabase
        .from('critic_claims')
        .select('*, critics(*)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      let reviews: any[] = [];
      if (critic?.id) {
        const { data: revRows } = await supabase
          .from('critic_reviews')
          .select('*, film:films(id,title,slug,year,poster_url), play:plays(id,title,slug,year,poster_url)')
          .eq('critic_id', critic.id)
          .order('created_at', { ascending: false });
        reviews = revRows || [];
      }

      return res.status(200).json({ critic: critic || null, claim: claim || null, reviews });
    }

    if (req.method === 'GET' && action === 'admin-list-claims') {
      if (!isAdmin) return res.status(403).json({ error: 'Admin access required' });
      const { data, error } = await supabase
        .from('critic_claims')
        .select('*, claimant:users!critic_claims_user_id_fkey(name,email,avatar_url), critic:critics!critic_claims_critic_id_fkey(*)')
        .eq('status', 'pending')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return res.status(200).json({ claims: data || [] });
    }

    if (req.method !== 'POST' && req.method !== 'DELETE') {
      return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!user) return res.status(401).json({ error: 'Authentication required' });

    // 1. Create a brand-new emerging critic profile (zero gatekeeping — immediately active!)
    if (action === 'create-fresh-critic') {
      const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
      const publication = String(req.body?.publication || '').trim().slice(0, 120);
      const title = String(req.body?.title || 'Film Critic & Reviewer').trim().slice(0, 120);
      const bio = String(req.body?.bio || '').trim().slice(0, 2000);
      const beats = Array.isArray(req.body?.beats)
        ? req.body.beats.map((b: any) => String(b || '').trim()).filter(Boolean).slice(0, 8)
        : [];
      const handle = String(req.body?.handle || '').trim().slice(0, 80);
      const instagramUrl = String(req.body?.instagram_url || '').trim().slice(0, 500);
      const profileUrl = String(req.body?.profile_url || instagramUrl || '').trim().slice(0, 500);

      if (name.length < 2 || name.length > 120) {
        return res.status(400).json({ error: 'Please enter your critic or publication name (2–120 characters).' });
      }

      const { data: existingCritic } = await supabase
        .from('critics')
        .select('id, slug')
        .eq('claimed_by', user.id)
        .limit(1)
        .maybeSingle();

      if (existingCritic?.id) {
        return res.status(409).json({ error: 'Your account already manages a critic profile.' });
      }

      const baseSlug = slugify(name);
      let slug = baseSlug;
      const { data: clash } = await supabase.from('critics').select('id').eq('slug', slug).maybeSingle();
      if (clash) slug = `${baseSlug}-${crypto.randomUUID().slice(0, 4)}`;

      const { data: created, error: createErr } = await supabase
        .from('critics')
        .insert({
          name,
          slug,
          title,
          publication: publication || `${name} Reviews`,
          bio: bio || null,
          beats,
          handle: handle || null,
          instagram_url: instagramUrl || null,
          profile_url: profileUrl || null,
          avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
          platform: instagramUrl ? 'Instagram' : 'MuviDB',
          tier: 'emerging',
          is_verified: false,
          claimed_by: user.id,
        })
        .select('*')
        .single();

      if (createErr || !created) throw createErr || new Error('Unable to create critic profile');

      await supabase
        .from('users')
        .update({ role: 'professional', account_intent: 'professional' })
        .eq('id', user.id);

      await supabase.auth.admin
        .updateUserById(user.id, {
          user_metadata: {
            ...(user.user_metadata || {}),
            role: 'professional',
            account_intent: 'professional',
            professional_roles: [...new Set([...(user.user_metadata?.professional_roles || []), 'critic'])],
            onboarded: true,
          },
        })
        .catch(() => {});

      const configured = (process.env.VITE_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || '').trim();
      const base = (configured || 'https://muvidb.com').replace(/\/$/, '');
      await sendTelegramMessage({
        text: [
          '✍️ New Emerging Critic Joined',
          `Name: ${created.name}`,
          `Publication: ${created.publication}`,
          `User: ${user.email || user.id}`,
          `Page: ${base}/critics/${created.slug}`,
        ].join('\n'),
        replyMarkup: {
          inline_keyboard: [[{ text: 'View Critic Page', url: `${base}/critics/${created.slug}` }]],
        },
      }).catch(() => {});

      return res.status(201).json({ success: true, critic: created });
    }

    // 2. Submit a Critic Claim (to claim an existing critic OR verify/upgrade tier via @muvidb_ Instagram DM)
    if (action === 'submit-critic-claim') {
      const criticId = String(req.body?.criticId || '').trim();
      const socialPlatform = String(req.body?.socialPlatform || 'instagram').trim().toLowerCase();
      const socialHandle = String(req.body?.socialHandle || '').trim().slice(0, 200);
      const socialUrl = String(req.body?.socialUrl || '').trim().slice(0, 1000);
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 2000) : null;

      if (!criticId || !socialHandle || !socialUrl) {
        return res.status(400).json({ error: 'Critic profile and valid social account details are required.' });
      }

      const { data: targetCritic } = await supabase
        .from('critics')
        .select('id, name, slug, claimed_by')
        .eq('id', criticId)
        .maybeSingle();

      if (!targetCritic) return res.status(404).json({ error: 'Critic profile not found.' });
      if (targetCritic.claimed_by && targetCritic.claimed_by !== user.id) {
        return res.status(409).json({ error: 'This critic profile is already claimed.' });
      }

      const { data: existingPending } = await supabase
        .from('critic_claims')
        .select('id')
        .eq('user_id', user.id)
        .eq('critic_id', criticId)
        .eq('status', 'pending')
        .maybeSingle();

      if (existingPending?.id) {
        return res.status(409).json({ error: 'You already have a pending verification claim for this profile.' });
      }

      const { data: claim, error: claimErr } = await supabase
        .from('critic_claims')
        .insert({
          user_id: user.id,
          critic_id: criticId,
          social_platform: ['instagram', 'x', 'tiktok', 'facebook', 'youtube'].includes(socialPlatform) ? socialPlatform : 'instagram',
          social_handle: socialHandle,
          social_url: socialUrl,
          note,
        })
        .select('*, critics(id, name, slug, tier)')
        .single();

      if (claimErr) throw claimErr;

      const configured = (process.env.VITE_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || '').trim();
      const base = (configured || 'https://muvidb.com').replace(/\/$/, '');
      await sendTelegramMessage({
        text: [
          '🪪 New Critic Claim / Verification Request',
          `Critic: ${targetCritic.name}`,
          `Social: ${socialHandle} (${socialPlatform})`,
          `Code: ${claim.verification_code}`,
          `User: ${user.email || user.id}`,
        ].join('\n'),
        replyMarkup: {
          inline_keyboard: [[{ text: 'Review in Admin Claims', url: `${base}/admin/claims` }]],
        },
      }).catch(() => {});

      return res.status(201).json({ success: true, claim });
    }

    // 3. Update own critic profile & Shop services
    if (action === 'update-critic-profile') {
      const criticId = String(req.body?.criticId || '').trim();
      const { data: critic } = await supabase
        .from('critics')
        .select('*')
        .eq('id', criticId)
        .maybeSingle();

      if (!critic || (critic.claimed_by !== user.id && !isAdmin)) {
        return res.status(403).json({ error: 'You do not have permission to edit this critic profile.' });
      }

      const allowedStrings = [
        'name', 'title', 'publication', 'tagline', 'bio', 'avatar_url',
        'handle', 'profile_url', 'booking_email', 'booking_whatsapp',
        'instagram_url', 'twitter_url', 'youtube_url', 'tiktok_url', 'desk_theme',
      ];
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      for (const k of allowedStrings) {
        if (req.body?.[k] !== undefined) {
          patch[k] = req.body[k] === null ? null : String(req.body[k]).trim().slice(0, 2000) || null;
        }
      }
      if (typeof req.body?.creator_link_published === 'boolean') {
        patch.creator_link_published = req.body.creator_link_published;
      }
      if (typeof req.body?.slug === 'string' && req.body.slug.trim()) {
        const requestedSlug = slugify(req.body.slug.replace(/^@+/, ''));
        if (requestedSlug.length >= 2 && requestedSlug !== critic.slug) {
          const { data: clash } = await supabase
            .from('critics')
            .select('id')
            .eq('slug', requestedSlug)
            .neq('id', critic.id)
            .maybeSingle();
          if (clash) {
            return res.status(409).json({ error: `Handle @${requestedSlug} is already taken. Try another one.` });
          }
          patch.slug = requestedSlug;
          if (!patch.handle) patch.handle = `@${requestedSlug}`;
        }
      }
      if (Array.isArray(req.body?.beats)) {
        patch.beats = req.body.beats.map((b: any) => String(b || '').trim()).filter(Boolean).slice(0, 10);
      }
      if (Array.isArray(req.body?.services)) {
        patch.services = req.body.services
          .filter((s: any) => s && String(s.title || '').trim())
          .slice(0, 12)
          .map((s: any) => ({
            id: s.id || crypto.randomUUID().slice(0, 8),
            title: String(s.title).trim().slice(0, 120),
            description: String(s.description || '').trim().slice(0, 400),
            price_text: String(s.price_text || '').trim().slice(0, 80),
            turnaround: String(s.turnaround || '').trim().slice(0, 80),
          }));
      }
      if (Array.isArray(req.body?.custom_links)) {
        patch.custom_links = req.body.custom_links
          .filter((l: any) => l && String(l.title || '').trim() && String(l.url || '').trim())
          .slice(0, 15)
          .map((l: any) => ({
            id: l.id || crypto.randomUUID().slice(0, 8),
            title: String(l.title).trim().slice(0, 100),
            url: String(l.url).trim().slice(0, 500),
          }));
      }

      const { data: updated, error } = await supabase
        .from('critics')
        .update(patch)
        .eq('id', critic.id)
        .select('*')
        .single();
      if (error) throw error;
      return res.status(200).json({ success: true, critic: updated });
    }

    // 4. Publish / Edit / Delete review directly (NO admin gatekeeping)
    if (action === 'publish-review') {
      const criticId = String(req.body?.criticId || '').trim();
      const { data: critic } = await supabase.from('critics').select('*').eq('id', criticId).maybeSingle();
      if (!critic || (critic.claimed_by !== user.id && !isAdmin)) {
        return res.status(403).json({ error: 'Critic profile ownership required.' });
      }

      const filmId = req.body?.filmId ? String(req.body.filmId).trim() : null;
      const playId = req.body?.playId ? String(req.body.playId).trim() : null;
      const reviewId = req.body?.reviewId ? String(req.body.reviewId).trim() : null;
      const quote = String(req.body?.quote || '').trim().slice(0, 4000);
      const reviewUrl = String(req.body?.review_url || '').trim().slice(0, 1000) || null;
      const reviewType = ['article', 'video', 'social'].includes(req.body?.review_type) ? req.body.review_type : 'article';
      const rawRating = req.body?.rating;
      const rating = rawRating !== '' && rawRating != null ? Math.max(0, Math.min(10, Number(rawRating))) : null;

      if (!filmId && !playId) return res.status(400).json({ error: 'Please select a film or stage play to review.' });
      if (quote.length < 10) return res.status(400).json({ error: 'Please write at least a short verdict/review (10+ characters).' });

      const payload: Record<string, any> = {
        critic_id: critic.id,
        film_id: filmId || null,
        play_id: playId || null,
        critic_name: critic.name,
        critic_title: critic.title || (critic.tier === 'flagship' ? 'Accredited Critic' : 'Emerging Critic'),
        avatar_url: critic.avatar_url || null,
        publication: critic.publication || null,
        social_handle: critic.handle || null,
        quote,
        rating: Number.isFinite(rating) ? rating : null,
        review_url: reviewUrl,
        review_type: reviewType,
        is_featured: true,
        is_anonymous: false,
        updated_at: new Date().toISOString(),
      };

      const { data: saved, error } = reviewId
        ? await supabase.from('critic_reviews').update(payload).eq('id', reviewId).eq('critic_id', critic.id).select('*, film:films(id,title,slug,year,poster_url), play:plays(id,title,slug,year,poster_url)').single()
        : await supabase.from('critic_reviews').insert(payload).select('*, film:films(id,title,slug,year,poster_url), play:plays(id,title,slug,year,poster_url)').single();

      if (error) throw error;
      return res.status(200).json({ success: true, review: saved });
    }

    if (action === 'delete-review' || req.method === 'DELETE') {
      const reviewId = String(req.query.reviewId || req.body?.reviewId || '').trim();
      const criticId = String(req.query.criticId || req.body?.criticId || '').trim();
      const { data: critic } = await supabase.from('critics').select('id, claimed_by').eq('id', criticId).maybeSingle();
      if (!critic || (critic.claimed_by !== user.id && !isAdmin)) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const { error } = await supabase.from('critic_reviews').delete().eq('id', reviewId).eq('critic_id', critic.id);
      if (error) throw error;
      return res.status(200).json({ success: true });
    }

    // 5. Admin Claim Review (assigns flagship vs emerging badge!)
    if (action === 'admin-review-claim') {
      if (!isAdmin) return res.status(403).json({ error: 'Full admin access required' });
      const claimId = String(req.body?.id || '').trim();
      const decision = String(req.body?.decision || '').trim(); // 'mark-contacted' | 'mark-confirmed' | 'approve-flagship' | 'approve-emerging' | 'reject'
      const note = typeof req.body?.note === 'string' ? req.body.note.trim() : null;

      const { data: claim, error: fetchErr } = await supabase
        .from('critic_claims')
        .select('*')
        .eq('id', claimId)
        .maybeSingle();
      if (fetchErr || !claim) return res.status(404).json({ error: 'Critic claim not found' });

      if (decision === 'mark-contacted') {
        await supabase.from('critic_claims').update({
          verification_status: 'contacted',
          contacted_at: new Date().toISOString(),
          reviewer_note: note || claim.reviewer_note,
          updated_at: new Date().toISOString(),
        }).eq('id', claim.id);
        return res.status(200).json({ success: true });
      }

      if (decision === 'mark-confirmed') {
        await supabase.from('critic_claims').update({
          verification_status: 'confirmed',
          verified_at: new Date().toISOString(),
          reviewer_note: note || claim.reviewer_note,
          updated_at: new Date().toISOString(),
        }).eq('id', claim.id);
        return res.status(200).json({ success: true });
      }

      if (decision === 'reject') {
        if (!note) return res.status(400).json({ error: 'Rejection reason is required' });
        await supabase.from('critic_claims').update({
          status: 'rejected',
          verification_status: 'rejected',
          rejection_reason: note,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq('id', claim.id);
        return res.status(200).json({ success: true });
      }

      if (decision === 'approve-flagship' || decision === 'approve-emerging') {
        const assignedTier = decision === 'approve-flagship' ? 'flagship' : 'emerging';
        await supabase.from('critics').update({
          claimed_by: claim.user_id,
          tier: assignedTier,
          is_verified: true,
          updated_at: new Date().toISOString(),
        }).eq('id', claim.critic_id);

        await supabase.from('critic_claims').update({
          status: 'approved',
          verification_status: 'verified',
          assigned_tier: assignedTier,
          verified_at: claim.verified_at || new Date().toISOString(),
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq('id', claim.id);

        await supabase.from('users').update({ role: 'professional', account_intent: 'professional' }).eq('id', claim.user_id);
        await supabase.auth.admin.updateUserById(claim.user_id, {
          user_metadata: {
            role: 'professional',
            account_intent: 'professional',
            onboarded: true,
          },
        }).catch(() => {});

        return res.status(200).json({ success: true, assignedTier });
      }

      return res.status(400).json({ error: 'Invalid decision' });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (error: any) {
    console.error('[critic-studio]', error);
    return res.status(500).json({ error: error?.message || 'Unable to process critic studio request' });
  }
}
