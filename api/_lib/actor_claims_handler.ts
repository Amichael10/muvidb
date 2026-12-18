import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getCorsHeaders } from './cors.js';
import { supabase } from './supabase.js';
import { sendActorClaimApprovedEmail } from './actor_claim_email.js';
import { notifyActorClaimSubmission } from './actor_claim_notify.js';
import { sendTelegramMessage } from './telegram.js';
import { generateProfessionalCvPdf } from './professional_cv_pdf.js';
import { handleProSelfService, isProSelfServiceAction } from './pro_self_service.js';

function cors(req: VercelRequest, res: VercelResponse) {
  const headers = getCorsHeaders(req);
  res.setHeader('Access-Control-Allow-Origin', headers['Access-Control-Allow-Origin']);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Vary', 'Origin');
}

async function authenticatedUser(req: VercelRequest) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

async function fullAdmin(user: { id: string } | null) {
  if (!user) return null;
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single();
  return profile?.role === 'admin' ? user : null;
}

function dashboardUrl() {
  const configured = (process.env.ACTOR_DASHBOARD_BASE_URL || process.env.VITE_PUBLIC_SITE_URL || '').trim();
  const base = configured || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://muvidb.com');
  return `${base.replace(/\/$/, '')}/pro-dashboard`;
}

export async function handleActorClaims(req: VercelRequest, res: VercelResponse) {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const action = String(req.body?.action || '');
  const id = String(req.body?.id || '');
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : null;

  try {
    const user = await authenticatedUser(req);
    if (isProSelfServiceAction(action)) {
      const admin = (
        action === 'approve-credit' ||
        action === 'reject-credit' ||
        action === 'confirm-contribution-audit' ||
        action === 'reject-and-revert-contribution'
      )
        ? await fullAdmin(user)
        : null;
      const handled = await handleProSelfService(req, res, {
        action,
        id,
        note,
        user,
        admin,
        dashboardUrl: dashboardUrl(),
      });
      if (handled) return;
    }
    if (action === 'export-professional-cv') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });
      const format = req.body?.format === 'detailed' ? 'detailed' : 'resume';
      const { data: access, error: accessError } = await supabase.from('actor_profile_access')
        .select('person_id,people(name,bio,nationality,known_for_department,slug,youtube_stats)')
        .eq('user_id', user.id).eq('status', 'active').limit(1).maybeSingle();
      if (accessError) throw accessError;
      if (!access?.person_id) return res.status(403).json({ error: 'A verified professional profile is required' });
      const [{ data: profile }, { data: credits, error: creditsError }] = await Promise.all([
        supabase.from('users').select('email,professional_roles').eq('id', user.id).single(),
        supabase.from('credits')
          .select('role,character_name,films(title,year,view_count,average_rating,liked_percent,release_type,source,youtube_watch_url,box_office_domestic,box_office_worldwide,box_office_currency,box_office_source)')
          .eq('person_id', access.person_id),
      ]);
      if (creditsError) throw creditsError;
      const person = Array.isArray(access.people) ? access.people[0] : access.people;
      if (!person?.name) return res.status(400).json({ error: 'Professional profile is incomplete' });
      const pdf = generateProfessionalCvPdf({
        format,
        person,
        email: profile?.email || user.email,
        professionalRoles: profile?.professional_roles || [],
        credits: (credits || []).map(credit => ({
          ...credit,
          films: Array.isArray(credit.films) ? (credit.films[0] || null) : credit.films,
        })),
      });
      const filename = `${String(person.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'professional'}-${format}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).send(pdf);
    }

    if (action === 'update-own-profile') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });
      const { data: access, error: accessError } = await supabase
        .from('actor_profile_access')
        .select('person_id')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .limit(1)
        .maybeSingle();
      if (accessError) throw accessError;
      if (!access?.person_id) return res.status(403).json({ error: 'A verified professional profile is required' });

      const ALLOWED_SELF_FIELDS = new Set([
        'bio',
        'known_for_department',
        'nationality',
        'birthplace',
        'date_of_birth',
        'instagram_url',
        'twitter_url',
        'tiktok_url',
        'facebook_url',
        'youtube_channel_id',
        'youtube_handle',
        'show_in_talents',
      ]);

      const incoming = req.body?.fields && typeof req.body.fields === 'object' ? req.body.fields : {};
      const patch: Record<string, any> = {};
      for (const [k, v] of Object.entries(incoming)) {
        if (ALLOWED_SELF_FIELDS.has(k)) {
          if (k === 'show_in_talents') {
            if (typeof v === 'boolean') patch[k] = v;
          } else {
            patch[k] = typeof v === 'string' ? (v.trim() || null) : (v ?? null);
          }
        }
      }

      if (req.body?.representation && typeof req.body.representation === 'object') {
        const { data: existingPerson } = await supabase
          .from('people')
          .select('youtube_stats')
          .eq('id', access.person_id)
          .single();
        const prevStats = (existingPerson?.youtube_stats && typeof existingPerson.youtube_stats === 'object')
          ? existingPerson.youtube_stats
          : {};
        patch.youtube_stats = {
          ...prevStats,
          representation: req.body.representation,
        };
      }

      const hasAliases = Array.isArray(req.body?.aliases) || typeof req.body?.aliases === 'string';
      if (Object.keys(patch).length === 0 && !hasAliases) {
        return res.status(400).json({ error: 'No direct profile fields provided' });
      }

      if (Object.keys(patch).length > 0) {
        const { error: updateError } = await supabase
          .from('people')
          .update(patch)
          .eq('id', access.person_id);
        if (updateError) throw updateError;
      }

      if (hasAliases) {
        const rawList = Array.isArray(req.body.aliases)
          ? req.body.aliases
          : String(req.body.aliases).split(',');
        const cleanAliases = Array.from(
          new Set(
            rawList
              .map((a: any) => String(a || '').trim().slice(0, 100))
              .filter(Boolean)
          )
        ).slice(0, 10);

        const { error: delAliasErr } = await supabase
          .from('person_aliases')
          .delete()
          .eq('person_id', access.person_id);
        if (delAliasErr) throw delAliasErr;

        if (cleanAliases.length > 0) {
          const { error: insAliasErr } = await supabase
            .from('person_aliases')
            .insert(cleanAliases.map((alias) => ({ person_id: access.person_id, alias })));
          if (insAliasErr) throw insAliasErr;
        }
      }

      return res.status(200).json({ ok: true, updated: [...Object.keys(patch), ...(hasAliases ? ['aliases'] : [])] });
    }

    if (action === 'add-film-academy') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });
      const rawName = String(req.body?.name || '').replace(/\s+/g, ' ').trim();
      const headquarters = String(req.body?.headquarters || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
      if (rawName.length < 3 || rawName.length > 120) {
        return res.status(400).json({ error: 'Film academy name must be between 3 and 120 characters.' });
      }

      const { data: existingByName, error: lookupErr } = await supabase
        .from('companies')
        .select('id,name,slug,company_type,headquarters,logo_url,verified')
        .ilike('name', rawName)
        .limit(1)
        .maybeSingle();
      if (lookupErr) throw lookupErr;

      if (existingByName) {
        return res.status(200).json({ ok: true, academy: existingByName, created: false });
      }

      const baseSlug =
        rawName
          .normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 75) || 'film-academy';

      let slug = baseSlug;
      const { data: slugConflict } = await supabase
        .from('companies')
        .select('id')
        .eq('slug', slug)
        .maybeSingle();
      if (slugConflict) {
        slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('companies')
        .insert({
          name: rawName,
          slug,
          company_type: 'academy',
          headquarters,
          verified: false,
        })
        .select('id,name,slug,company_type,headquarters,logo_url,verified')
        .single();
      if (insertErr) throw insertErr;

      return res.status(201).json({ ok: true, academy: inserted, created: true });
    }

    if (action === 'submit-claim') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });
      const personId = String(req.body?.personId || '').trim();
      const socialPlatform = String(req.body?.socialPlatform || '').trim().toLowerCase();
      const socialHandle = String(req.body?.socialHandle || '').trim();
      const socialUrl = String(req.body?.socialUrl || '').trim();
      const claimantNote = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
      const allowedPlatforms = new Set(['instagram', 'x', 'tiktok', 'facebook', 'youtube']);
      if (!personId || !allowedPlatforms.has(socialPlatform) || !socialHandle || !socialUrl) {
        return res.status(400).json({ error: 'Actor and valid social account details are required' });
      }
      let parsedSocialUrl: URL;
      try {
        parsedSocialUrl = new URL(socialUrl);
      } catch {
        return res.status(400).json({ error: 'A valid social profile URL is required' });
      }
      const platformDomains: Record<string, string[]> = {
        instagram: ['instagram.com'],
        x: ['x.com', 'twitter.com'],
        tiktok: ['tiktok.com'],
        facebook: ['facebook.com', 'fb.com'],
        youtube: ['youtube.com', 'youtu.be'],
      };
      const hostname = parsedSocialUrl.hostname.toLowerCase().replace(/^www\./, '');
      const matchesPlatform = platformDomains[socialPlatform].some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
      if (parsedSocialUrl.protocol !== 'https:' || !matchesPlatform) {
        return res.status(400).json({ error: 'A valid social profile URL is required' });
      }

      const { data: claim, error: insertError } = await supabase.from('profile_claims').insert({
        user_id: user.id,
        person_id: personId,
        status: 'pending',
        verification_status: 'awaiting_contact',
        social_platform: socialPlatform,
        social_handle: socialHandle.slice(0, 200),
        social_url: parsedSocialUrl.toString().slice(0, 1000),
        note: claimantNote.slice(0, 2000) || null,
      }).select('id,status,verification_status,verification_code,people!profile_claims_person_id_fkey(name,slug)').single();
      if (insertError) throw insertError;

      const notification = await notifyActorClaimSubmission(claim.id, { expectedUserId: user.id });
      return res.status(201).json({ success: true, claim, notification });
    }

    if (action === 'create-fresh-profile') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });

      const rawName = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
      const department = String(req.body?.department || 'Acting').trim() || 'Acting';
      const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 2000) : '';
      const nationality = typeof req.body?.nationality === 'string' ? req.body.nationality.trim().slice(0, 120) : '';
      const socialPlatform = String(req.body?.socialPlatform || '').trim().toLowerCase();
      const socialUrl = String(req.body?.socialUrl || '').trim();

      if (rawName.length < 2 || rawName.length > 120) {
        return res.status(400).json({ error: 'Please enter your professional name (2–120 characters).' });
      }

      const { data: existingAccess } = await supabase
        .from('actor_profile_access')
        .select('id, person_id')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .limit(1)
        .maybeSingle();

      if (existingAccess?.person_id) {
        return res.status(409).json({ error: 'Your account is already connected to a professional profile.' });
      }

      const { data: pendingClaim } = await supabase
        .from('profile_claims')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .limit(1)
        .maybeSingle();

      if (pendingClaim?.id) {
        return res.status(409).json({ error: 'You already have a pending profile claim under review.' });
      }

      const baseSlug = rawName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'creator';
      let slug = baseSlug;
      const { data: slugClash } = await supabase
        .from('people')
        .select('id')
        .eq('slug', slug)
        .limit(1)
        .maybeSingle();
      if (slugClash) {
        slug = `${baseSlug}-${crypto.randomUUID().slice(0, 4)}`;
      }

      const socialColumnMap: Record<string, string> = {
        instagram: 'instagram_url',
        x: 'twitter_url',
        tiktok: 'tiktok_url',
        facebook: 'facebook_url',
        youtube: 'youtube_handle',
      };
      const personInsert: Record<string, any> = {
        name: rawName,
        slug,
        known_for_department: department,
        bio: bio || null,
        nationality: nationality || null,
        claimed_by: user.id,
        is_verified: false,
        show_in_talents: true,
      };
      if (socialPlatform && socialUrl && socialColumnMap[socialPlatform]) {
        personInsert[socialColumnMap[socialPlatform]] = socialUrl.slice(0, 500);
      }

      const { data: newPerson, error: personErr } = await supabase
        .from('people')
        .insert(personInsert)
        .select('id, name, slug, known_for_department')
        .single();

      if (personErr || !newPerson) throw personErr || new Error('Could not create profile');

      const { error: accessErr } = await supabase
        .from('actor_profile_access')
        .insert({
          user_id: user.id,
          person_id: newPerson.id,
          access_role: 'owner',
          status: 'active',
          granted_by: user.id,
        });

      if (accessErr) throw accessErr;

      await supabase
        .from('users')
        .update({
          role: 'professional',
          account_intent: 'professional',
          linked_profile_id: newPerson.id,
        })
        .eq('id', user.id);

      await supabase.auth.admin
        .updateUserById(user.id, {
          user_metadata: {
            ...(user.user_metadata || {}),
            name: user.user_metadata?.name || rawName,
            role: 'professional',
            account_intent: 'professional',
            onboarded: true,
          },
        })
        .catch(() => {});

      const configured = (process.env.VITE_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || '').trim();
      const base = (configured || 'https://muvidb.com').replace(/\/$/, '');
      await sendTelegramMessage({
        text: [
          '✨ New Fresh Pro Profile Created',
          `Name: ${newPerson.name}`,
          `Craft: ${newPerson.known_for_department || department}`,
          `User: ${user.email || user.id}`,
          bio ? `Bio: ${bio.slice(0, 200)}` : null,
          `Profile: ${base}/people/${newPerson.slug}`,
        ].filter(Boolean).join('\n'),
        replyMarkup: {
          inline_keyboard: [
            [
              { text: 'View Profile', url: `${base}/people/${newPerson.slug}` },
              { text: 'Admin People', url: `${base}/admin/people` },
            ],
          ],
        },
      }).catch(() => {});

      return res.status(201).json({ success: true, person: newPerson });
    }

    if (action === 'notify-pro-update') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });
      const personId = String(req.body?.personId || '').trim();
      const personName = String(req.body?.personName || '').trim();
      const personSlug = String(req.body?.personSlug || personId).trim();
      const updateType = String(req.body?.updateType || 'general').trim();
      const summary = String(req.body?.summary || '').trim();
      const details = String(req.body?.details || '').trim();
      const link = String(req.body?.link || '/admin/contributions').trim();

      const typeLabels: Record<string, string> = {
        representation: 'Talent Management & Agent Contacts',
        guilds: 'Guild & Union Memberships',
        awards: 'Industry Award / Nomination',
        photos: 'Headshot / Photo Portfolio',
        videos: 'Showreel / Video Portfolio',
        credits: 'Film Credit Addition / Removal',
        profile: 'General Profile & Bio Update',
      };

      const configured = (process.env.VITE_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || '').trim();
      const base = configured || 'https://muvidb.com';
      const reviewUrl = link.startsWith('http') ? link : `${base.replace(/\/$/, '')}${link.startsWith('/') ? link : `/${link}`}`;

      const message = [
        '🎭 Pro Actor Update Submitted (Pending Approval)',
        `Actor: ${personName || 'Verified Actor'}`,
        `Section: ${typeLabels[updateType] || updateType}`,
        summary ? `Summary: ${summary}` : null,
        details ? `Details:\n${details}` : null,
        `Submitted by: ${user.email || user.id}`,
        `Time: ${new Date().toISOString()}`,
      ].filter(Boolean).join('\n');

      const sent = await sendTelegramMessage({
        text: message,
        replyMarkup: {
          inline_keyboard: [
            [{ text: 'Review in Admin Queue', url: reviewUrl }],
            ...(personId ? [[{ text: 'View Actor Profile', url: `${base.replace(/\/$/, '')}/people/${personSlug || personId}` }]] : []),
          ],
        },
      });

      return res.status(200).json({ success: true, notification: sent });
    }

    if (action === 'notify-contribution') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });
      const contributionType = String(req.body?.type || 'edit_film').trim();
      const targetTable = String(req.body?.targetTable || '').trim();
      const targetId = String(req.body?.targetId || '').trim();
      let targetTitle = String(req.body?.targetTitle || '').trim();
      const summary = String(req.body?.summary || '').trim();
      const note = String(req.body?.note || '').trim();
      const link = String(req.body?.link || '/admin/contributions').trim();

      if (!targetTitle && targetTable && targetId) {
        try {
          if (targetTable === 'films') {
            const { data: f } = await supabase.from('films').select('title, year').eq('id', targetId).single();
            if (f) targetTitle = `${f.title}${f.year ? ` (${f.year})` : ''}`;
          } else if (targetTable === 'people') {
            const { data: p } = await supabase.from('people').select('name').eq('id', targetId).single();
            if (p) targetTitle = p.name;
          }
        } catch {
          // ignore lookup errors
        }
      }

      const typeLabels: Record<string, string> = {
        new_person: 'New Person Suggestion',
        new_film: 'New Film Submission',
        new_channel: 'New YouTube Channel',
        edit_person: 'Person Edit Proposal',
        edit_film: 'Film Edit Proposal',
        report_link: 'Broken / Pirate Link Report',
        report_channel: 'Channel Report',
      };

      const configured = (process.env.VITE_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || '').trim();
      const base = configured || 'https://muvidb.com';
      const reviewUrl = link.startsWith('http') ? link : `${base.replace(/\/$/, '')}${link.startsWith('/') ? link : `/${link}`}`;

      const message = [
        '💡 New Community Contribution (Pending Admin Review)',
        `Type: ${typeLabels[contributionType] || contributionType}`,
        targetTitle ? `Target: ${targetTitle}` : null,
        summary ? `Proposed Changes:\n${summary}` : null,
        note ? `Submitter Note: ${note}` : null,
        `Submitted by: ${user.email || user.id}`,
        `Time: ${new Date().toISOString()}`,
      ].filter(Boolean).join('\n');

      const sent = await sendTelegramMessage({
        text: message,
        replyMarkup: {
          inline_keyboard: [
            [{ text: 'Review in Admin Queue', url: reviewUrl }],
          ],
        },
      });

      return res.status(200).json({ success: true, notification: sent });
    }

    if (!id && action !== 'notify-pending-claims') {
      return res.status(400).json({ error: 'Request id is required' });
    }
    if (action === 'notify-new-claim') {
      if (!user) return res.status(403).json({ error: 'Authentication required' });
      const notification = await notifyActorClaimSubmission(id, { expectedUserId: user.id });
      return res.status(200).json({ success: true, notification });
    }

    const admin = await fullAdmin(user);
    if (!admin) return res.status(403).json({ error: 'Full admin access required' });

    if (action === 'notify-pending-claims') {
      const { data: pending, error: pendingError } = await supabase.from('profile_claims')
        .select('id')
        .eq('status', 'pending')
        .is('telegram_notified_at', null)
        .order('created_at', { ascending: true })
        .limit(10);
      if (pendingError) throw pendingError;
      const results = await Promise.all((pending || []).map((claim) => notifyActorClaimSubmission(claim.id)));
      return res.status(200).json({ success: true, attempted: results.length, results });
    }

    if (action === 'mark-contacted' || action === 'mark-confirmed') {
      const patch = action === 'mark-contacted'
        ? { verification_status: 'contacted', contacted_at: new Date().toISOString(), reviewer_note: note }
        : { verification_status: 'confirmed', verified_at: new Date().toISOString(), reviewer_note: note };
      const { error } = await supabase.from('profile_claims').update(patch).eq('id', id).eq('status', 'pending');
      if (error) throw error;
      return res.status(200).json({ success: true });
    }

    if (action === 'reject-claim') {
      if (!note) return res.status(400).json({ error: 'A rejection reason is required' });
      const { error } = await supabase.from('profile_claims').update({
        status: 'rejected',
        verification_status: 'rejected',
        rejection_reason: note,
        reviewer_note: note,
        reviewed_by: admin.id,
        reviewed_at: new Date().toISOString(),
      }).eq('id', id).eq('status', 'pending');
      if (error) throw error;
      return res.status(200).json({ success: true });
    }

    if (action === 'approve-claim') {
      const { data, error } = await supabase.rpc('approve_actor_profile_claim', {
        p_claim_id: id,
        p_admin_id: admin.id,
      });
      if (error) throw error;

      let email = { sent: false, error: null as string | null };
      if (data?.email) {
        const { data: claim } = await supabase
          .from('profile_claims')
          .select('approval_email_sent_at,people!profile_claims_person_id_fkey(slug,photo_url,known_for_department)')
          .eq('id', id)
          .single();
        if (!claim?.approval_email_sent_at) {
          const claimPerson = Array.isArray((claim as any)?.people) ? (claim as any).people[0] : (claim as any)?.people;
          const result = await sendActorClaimApprovedEmail({
            email: data.email,
            userName: data.user_name,
            personName: data.person_name,
            personSlug: data.person_slug || claimPerson?.slug || null,
            personHandle: data.person_handle || null,
            personPhotoUrl: data.person_photo_url || claimPerson?.photo_url || null,
            personRole: claimPerson?.known_for_department || null,
            dashboardUrl: dashboardUrl(),
          });
          if (result.ok) {
            await supabase.from('profile_claims').update({ approval_email_sent_at: new Date().toISOString() }).eq('id', id);
            email = { sent: true, error: null };
          } else {
            console.error('[actor-claims] approval email failed:', result.error);
            email = { sent: false, error: result.error };
          }
        }
      }
      return res.status(200).json({ success: true, data, email });
    }

    if (action === 'retry-approval-email') {
      const { data: claim, error: claimError } = await supabase.from('profile_claims')
        .select('id,status,verification_status,approval_email_sent_at,claimant:users!profile_claims_user_id_fkey(name,email),people!profile_claims_person_id_fkey(name,slug,photo_url,known_for_department)')
        .eq('id', id).single();
      if (claimError) throw claimError;
      if (claim.status !== 'approved' || claim.verification_status !== 'verified') {
        return res.status(400).json({ error: 'Only verified claims can receive an approval email' });
      }
      if (claim.approval_email_sent_at) return res.status(200).json({ success: true, email: { sent: true, skipped: true } });
      const user = Array.isArray(claim.claimant) ? claim.claimant[0] : claim.claimant;
      const person = Array.isArray(claim.people) ? claim.people[0] : claim.people;
      if (!user?.email || !person?.name) return res.status(400).json({ error: 'Claim email details are incomplete' });
      const result = await sendActorClaimApprovedEmail({
        email: user.email,
        userName: user.name,
        personName: person.name,
        personSlug: (person as any).slug || null,
        personPhotoUrl: (person as any).photo_url || null,
        personRole: (person as any).known_for_department || null,
        dashboardUrl: dashboardUrl(),
      });
      if (!result.ok) return res.status(502).json({ error: result.error });
      await supabase.from('profile_claims').update({ approval_email_sent_at: new Date().toISOString() }).eq('id', id);
      return res.status(200).json({ success: true, email: { sent: true } });
    }

    if (action === 'approve-credit' || action === 'reject-credit') {
      if (action === 'reject-credit' && !note) {
        return res.status(400).json({ error: 'A rejection reason is required' });
      }
      const { data, error } = await supabase.rpc('review_actor_credit_request', {
        p_request_id: id,
        p_admin_id: admin.id,
        p_decision: action === 'approve-credit' ? 'approve' : 'reject',
        p_note: note,
      });
      if (error) throw error;
      return res.status(200).json({ success: true, data });
    }

    if (action === 'admin-link-profile') {
      const targetUserId = id.trim();
      const personId = String(req.body?.personId || '').trim();
      if (!targetUserId || !personId) {
        return res.status(400).json({ error: 'User id and person id are required' });
      }

      const [{ data: targetUser, error: userFetchErr }, { data: targetPerson, error: personFetchErr }] = await Promise.all([
        supabase.from('users').select('id, role, professional_roles').eq('id', targetUserId).maybeSingle(),
        supabase.from('people').select('id, name, slug, claimed_by').eq('id', personId).maybeSingle(),
      ]);
      if (userFetchErr) throw userFetchErr;
      if (personFetchErr) throw personFetchErr;
      if (!targetUser || !targetPerson) {
        return res.status(404).json({ error: 'User or person profile not found' });
      }
      if (targetPerson.claimed_by && targetPerson.claimed_by !== targetUserId) {
        return res.status(409).json({ error: 'This profile is already claimed by another account.' });
      }

      const { data: activeOwner } = await supabase
        .from('actor_profile_access')
        .select('user_id')
        .eq('person_id', personId)
        .eq('status', 'active')
        .neq('user_id', targetUserId)
        .limit(1)
        .maybeSingle();
      if (activeOwner?.user_id) {
        return res.status(409).json({ error: 'This profile already has another active owner.' });
      }

      const nowIso = new Date().toISOString();
      const { error: accessErr } = await supabase
        .from('actor_profile_access')
        .upsert(
          {
            user_id: targetUserId,
            person_id: personId,
            claim_id: null,
            access_role: 'owner',
            status: 'active',
            granted_by: admin.id,
            granted_at: nowIso,
            revoked_by: null,
            revoked_at: null,
            updated_at: nowIso,
          },
          { onConflict: 'user_id,person_id' },
        );
      if (accessErr) throw accessErr;

      const { error: personUpErr } = await supabase
        .from('people')
        .update({
          claimed_by: targetUserId,
          is_verified: true,
          show_in_talents: true,
          updated_at: nowIso,
        })
        .eq('id', personId);
      if (personUpErr) throw personUpErr;

      const nextRoles = Array.isArray(targetUser.professional_roles) && targetUser.professional_roles.length > 0
        ? targetUser.professional_roles
        : ['actor'];
      const nextRole = targetUser.role === 'admin' ? 'admin' : 'professional';

      const { error: userUpErr } = await supabase
        .from('users')
        .update({
          role: nextRole,
          account_intent: 'professional',
          linked_profile_id: personId,
          professional_roles: nextRoles,
          professional_onboarding_status: 'verified',
          updated_at: nowIso,
        })
        .eq('id', targetUserId);
      if (userUpErr) throw userUpErr;

      const { data: authRes } = await supabase.auth.admin.getUserById(targetUserId).catch(() => ({ data: null }));
      if (authRes?.user) {
        await supabase.auth.admin
          .updateUserById(targetUserId, {
            user_metadata: {
              ...(authRes.user.user_metadata || {}),
              role: nextRole,
              account_intent: 'professional',
              onboarded: true,
            },
          })
          .catch(() => {});
      }

      return res.status(200).json({ success: true, person: targetPerson });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (error: any) {
    const reference = crypto.randomUUID().slice(0, 8).toUpperCase();
    console.error('[actor-claims]', { action, reference, error });
    return res.status(400).json({
      error: 'We could not complete this request. Please try again.',
      reference,
    });
  }
}
