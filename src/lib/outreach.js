// Helpers for the admin Instagram outreach desk.
import { fetchPersonStageCredits } from './plays';

const SITE_URL = (import.meta.env.VITE_PUBLIC_SITE_URL || 'https://muvidb.com').replace(/\/$/, '');

export const SPOTLIGHT_OPT_OUT_TAG = '[no_spotlight]';

export const DEFAULT_OUTREACH_TEMPLATE = `Good day, {name},

Warm greetings from MuviDB.

We are reaching out to you from MuviDB, an African film database and industry platform dedicated to documenting, preserving and celebrating the people and productions shaping African cinema.

As part of our ongoing effort to properly document the contributions of African filmmakers and performers, we have created a professional profile for you on MuviDB, bringing together your filmography and acting credits.

We would love to invite you to claim and review your profile.

With your claimed profile, you can:

• Manage and showcase your filmography and acting credits.
• Review your movie, television and stage appearances.
• Showcase your box office achievements and award recognitions.
• Build a professional casting portfolio highlighting your skills, playing age, height and availability.
• Share your dedicated profile link with producers, casting directors, talent managers and audiences.
• Discover casting opportunities listed on MuviDB.

You can access and claim your profile here:

{claim_url}

We would also appreciate your help reviewing the credits currently listed. If there are productions missing from your filmography, incorrect role descriptions or other details that need updating, please let us know. We want to ensure your profile accurately reflects your career and contributions to African cinema.

Our goal is to build a reliable and comprehensive record of African cinema, ensuring that the people behind the stories receive the recognition and documentation they deserve.

Thank you for your time. We look forward to welcoming you to MuviDB.

Warm regards,
Team MuviDB
https://muvidb.com`;

export const OUTREACH_STATUSES = [
  { id: 'pending', label: 'Not contacted', tone: 'muted' },
  { id: 'queued', label: 'Queued', tone: 'amber' },
  { id: 'sent', label: 'Sent', tone: 'blue' },
  { id: 'replied', label: 'Replied', tone: 'green' },
  { id: 'skipped', label: 'Skipped', tone: 'muted' },
];

/** Extract Instagram username from a URL or @handle. */
export function parseInstagramHandle(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const cleaned = raw
    .replace(/^@/, '')
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^instagram\.com\//i, '')
    .split(/[/?#]/)[0]
    .trim();
  if (!cleaned || /^(p|reel|reels|stories|explore|accounts)$/i.test(cleaned)) return null;
  return cleaned;
}

export function instagramProfileUrl(handleOrUrl) {
  const handle = parseInstagramHandle(handleOrUrl);
  return handle ? `https://instagram.com/${handle}` : null;
}

/** Opens Instagram DM compose when possible (mobile / IG app). */
export function instagramDmUrl(handleOrUrl) {
  const handle = parseInstagramHandle(handleOrUrl);
  return handle ? `https://ig.me/m/${handle}` : null;
}

export function personProfileUrl(person) {
  const slug = person?.slug || person?.id;
  if (!slug) return SITE_URL;
  return `${SITE_URL}/people/${slug}`;
}

export function personClaimUrl(person) {
  const slug = person?.slug || person?.id;
  if (!slug) return `${SITE_URL}/claim`;
  return `${SITE_URL}/claim?person=${encodeURIComponent(slug)}`;
}

export function firstNameFromPerson(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return parts[0] || 'there';
}

export function fillOutreachTemplate(template, person) {
  const first = firstNameFromPerson(person?.name);
  const fullName = String(person?.name || '').trim() || first;
  const profile = personProfileUrl(person);
  const claim = personClaimUrl(person);
  const handle = parseInstagramHandle(person?.instagram_url) || '';
  return String(template || '')
    .replaceAll('{first_name}', first)
    .replaceAll('{name}', fullName)
    .replaceAll('[Actor Full Name]', fullName)
    .replaceAll('{profile_url}', profile)
    .replaceAll('{claim_url}', claim)
    .replaceAll('[Profile Claim Link]', claim)
    .replaceAll('{instagram}', handle ? `@${handle}` : '');
}

export function isSpotlightAttached(notes) {
  return !String(notes || '').includes(SPOTLIGHT_OPT_OUT_TAG);
}

export function applySpotlightNoteFlag(notes, attachSpotlight) {
  const clean = String(notes || '').replaceAll(SPOTLIGHT_OPT_OUT_TAG, '').replace(/\s{2,}/g, ' ').trim();
  if (attachSpotlight) return clean;
  return clean ? `${clean} ${SPOTLIGHT_OPT_OUT_TAG}` : SPOTLIGHT_OPT_OUT_TAG;
}

export function buildInstantOutreachCommand({ person, handle, attachSpotlight = true }) {
  const cleanHandle = parseInstagramHandle(handle || person?.instagram_url);
  const identifier = person?.slug || person?.id || cleanHandle || '';
  const safeTarget = String(identifier).replace(/["`$\\]/g, '').trim();
  const flag = attachSpotlight ? '' : ' --no-spotlight';
  return `npx tsx scripts/instagram_outreach_worker.ts --person "${safeTarget}"${flag}`;
}

/**
 * Fetch credits, stage plays, and portfolio handle so the Outreach Studio can
 * render a person's full 4:5 Spotlight Share Card and highlight titles.
 */
export async function fetchPersonSpotlightInputs(supabase, person) {
  if (!person?.id) {
    return { person: person || {}, credits: [], stageCredits: [], highlightTitles: [] };
  }

  const [creditsRes, portfolioRes, stageCredits] = await Promise.all([
    supabase
      .from('credits')
      .select(
        'film_id, role, films(id, title, slug, year, poster_url, view_count, release_type, source, box_office_domestic, box_office_worldwide, streaming_links)',
      )
      .eq('person_id', person.id)
      .limit(50),
    supabase
      .from('filmmaker_portfolios')
      .select('handle')
      .eq('person_id', person.id)
      .limit(1)
      .maybeSingle(),
    fetchPersonStageCredits(person.id).catch(() => []),
  ]);

  const credits = creditsRes?.data || [];
  const highlightTitles = [];
  for (const c of credits) {
    const title = c?.films?.title;
    if (title && !highlightTitles.includes(title)) {
      highlightTitles.push(title);
      if (highlightTitles.length >= 3) break;
    }
  }

  const mergedPerson = {
    ...person,
    handle: portfolioRes?.data?.handle || person.handle || null,
  };

  return {
    person: mergedPerson,
    credits,
    stageCredits: stageCredits || [],
    highlightTitles,
  };
}

/**
 * Copy a JPEG/PNG image Blob as PNG to the browser clipboard so it can be pasted
 * directly (Ctrl+V) into Instagram Web DM alongside the text pitch.
 */
export async function copySpotlightBlobToClipboard(blob) {
  if (!blob) throw new Error('Spotlight image not ready yet');
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Image clipboard copy is not supported in this browser — use Download JPG instead');
  }

  let pngBlob = blob;
  if (blob.type !== 'image/png') {
    const imgUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode Spotlight image'));
        el.src = imgUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 1080;
      canvas.height = img.naturalHeight || 1350;
      canvas.getContext('2d').drawImage(img, 0, 0);
      pngBlob = await new Promise((resolve, reject) =>
        canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('PNG conversion failed'))), 'image/png'),
      );
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}
