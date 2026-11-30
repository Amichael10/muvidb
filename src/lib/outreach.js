// Helpers for the admin Instagram outreach desk.

const SITE_URL = (import.meta.env.VITE_PUBLIC_SITE_URL || 'https://muvidb.com').replace(/\/$/, '');

export const DEFAULT_OUTREACH_TEMPLATE = `Hi {first_name} 👋
We came across your work while documenting cast and credits on MuviDB, and we love the body of work you’ve built so far.
We’re building MuviDB to properly archive African films and the talent behind them — including YouTube, streaming, cinema, and stage credits that often go undocumented.
We’ve started putting your filmography together here: {profile_url}
You can claim your verified profile anytime here: {claim_url}
Once verified, you get your own Creator Link-in-Bio, downloadable PDF CV / EPK, casting specs & Talent Directory listing, and direct media/credit management — plus fans can follow you for instant WhatsApp premiere alerts.
If anything is missing or needs updating, we’d love to hear from you. Looking forward to documenting more of your work 🎬`;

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

export function firstNameFromPerson(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return parts[0] || 'there';
}

export function fillOutreachTemplate(template, person) {
  const first = firstNameFromPerson(person?.name);
  const profile = personProfileUrl(person);
  const handle = parseInstagramHandle(person?.instagram_url) || '';
  return String(template || '')
    .replaceAll('{first_name}', first)
    .replaceAll('{name}', person?.name || first)
    .replaceAll('{profile_url}', profile)
    .replaceAll('{claim_url}', `${SITE_URL}/claim`)
    .replaceAll('{instagram}', handle ? `@${handle}` : '');
}
