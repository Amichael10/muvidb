// Helpers for the admin Instagram outreach desk.

const SITE_URL = (import.meta.env.VITE_PUBLIC_SITE_URL || 'https://muvidb.com').replace(/\/$/, '');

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
