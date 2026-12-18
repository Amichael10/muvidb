/**
 * Slug utilities for MuviDB URL routing.
 * Allows detail pages to accept both slugs (case-insensitive) and UUIDs (legacy backwards compat).
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Returns true if the string looks like a Supabase UUID.
 */
export const isUuid = (s) => UUID_REGEX.test(String(s || '').trim());

/**
 * Escapes LIKE/ILIKE wildcards for safe exact case-insensitive matching.
 */
export const escapeIlike = (s) => String(s || '').replace(/[\\%_]/g, '\\$&');

/**
 * Returns the column name and normalized value to use for a Supabase .eq() query.
 * If the param looks like a UUID, queries by 'id'.
 * Otherwise, lowercases the slug so URL casing (e.g. Odunlade-Adekola) resolves cleanly.
 */
export const slugOrId = (param) => {
  if (!param) return { col: 'id', val: null, raw: null };
  const raw = String(param).trim();
  return isUuid(raw)
    ? { col: 'id', val: raw, raw }
    : { col: 'slug', val: raw.toLowerCase(), raw };
};

/**
 * Runs a single-row lookup via normalized .eq() first (B-tree indexed),
 * falling back to .ilike() if the stored DB slug contains uppercase letters.
 */
export async function fetchBySlugOrId(makeQuery, param) {
  const { col, val, raw } = slugOrId(param);
  if (!val) return { data: null, error: null };
  const primary = await makeQuery(col, val, false);
  if (primary?.data || col !== 'slug' || !raw || raw === val) {
    return primary;
  }
  return makeQuery('slug', escapeIlike(raw), true);
}
