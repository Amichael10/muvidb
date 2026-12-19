import { supabase } from './supabase';

export const COMMERCIAL_MEDIA_TYPES = [
  { id: 'video', label: 'Video / TVC' },
  { id: 'digital', label: 'Digital / Social Ad' },
  { id: 'radio', label: 'Radio / Voiceover' },
  { id: 'print', label: 'Print / Editorial' },
  { id: 'billboard', label: 'Billboard / OOH' },
];

/**
 * Extract a YouTube video ID from standard watch, youtu.be, shorts, or embed URLs.
 */
export function extractYouTubeId(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  const m = s.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

/**
 * Auto-derive a thumbnail URL for YouTube links when no custom thumbnail is supplied.
 */
export function deriveCommercialThumbnail(mediaUrl, explicitThumb) {
  const custom = String(explicitThumb || '').trim();
  if (custom) return custom;
  const ytId = extractYouTubeId(mediaUrl);
  if (ytId) return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  return '';
}

/**
 * Convert a media URL into an embeddable player descriptor for inline preview.
 */
export function getCommercialEmbed(mediaUrl) {
  const raw = String(mediaUrl || '').trim();
  if (!raw) return null;
  const ytId = extractYouTubeId(raw);
  if (ytId) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0`,
    };
  }
  const vimeo = raw.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) {
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1`,
    };
  }
  if (/\.(mp4|webm|mov)(\?.*)?$/i.test(raw)) {
    return { kind: 'video', src: raw };
  }
  return { kind: 'external', src: raw };
}

/**
 * Fetch published commercials for a public profile.
 */
export async function fetchPersonCommercials(personId, { includeAll = false } = {}) {
  if (!personId) return [];
  let query = supabase
    .from('person_commercials')
    .select('*')
    .eq('person_id', personId)
    .order('is_featured', { ascending: false })
    .order('year', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (!includeAll) {
    query = query.eq('status', 'published');
  }

  const { data, error } = await query;
  if (error) {
    console.warn('[commercials] fetch warning:', error.message);
    return [];
  }
  return data || [];
}

/**
 * Create a new commercial credit (Notify & Sync: status='published' immediately).
 */
export async function createPersonCommercial(payload) {
  const thumbnailUrl = deriveCommercialThumbnail(payload.media_url, payload.thumbnail_url);
  const { data, error } = await supabase
    .from('person_commercials')
    .insert({
      person_id: payload.person_id,
      user_id: payload.user_id || null,
      brand: String(payload.brand || '').trim(),
      title: String(payload.title || '').trim(),
      role: String(payload.role || '').trim(),
      year: payload.year ? Number(payload.year) : null,
      agency_or_production: payload.agency_or_production ? String(payload.agency_or_production).trim() : null,
      media_type: payload.media_type || 'video',
      media_url: payload.media_url ? String(payload.media_url).trim() : null,
      thumbnail_url: thumbnailUrl || null,
      description: payload.description ? String(payload.description).trim() : null,
      is_featured: Boolean(payload.is_featured),
      status: 'published',
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/**
 * Update an existing commercial credit.
 */
export async function updatePersonCommercial(id, updates) {
  const next = { ...updates, updated_at: new Date().toISOString() };
  if ('media_url' in updates || 'thumbnail_url' in updates) {
    const thumb = deriveCommercialThumbnail(updates.media_url, updates.thumbnail_url);
    next.thumbnail_url = thumb || null;
  }
  if ('year' in updates) {
    next.year = updates.year ? Number(updates.year) : null;
  }
  const { data, error } = await supabase
    .from('person_commercials')
    .update(next)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/**
 * Delete a commercial credit.
 */
export async function deletePersonCommercial(id) {
  const { error } = await supabase
    .from('person_commercials')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
}
