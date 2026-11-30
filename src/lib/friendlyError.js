const ERROR_MAP = [
  [/api_not_mounted/i, 'This service is not available on this server yet. Please try again shortly.'],
  [/failed to fetch|networkerror|load failed|network request failed/i, 'Connection issue — please check your internet and try again.'],
  [/jwt expired|invalid token|authentication required|unauthorized/i, 'Your session has expired. Please sign in again.'],
  [/too many requests|rate limit/i, 'You are doing that a bit too fast. Please wait a moment and try again.'],
  [/valid phone number/i, 'Please enter a valid WhatsApp number with your country code (e.g. +234...).'],
  [/violates|constraint|duplicate key|postgres|pgrst/i, 'Something went wrong while saving your changes. Please try again.'],
];

/**
 * Turn raw API or network errors into clear, user-friendly messages.
 */
export function friendlyError(err, fallback = 'Something went wrong. Please try again.') {
  const raw =
    typeof err === 'string'
      ? err
      : err?.message || err?.error || '';
  const clean = String(raw).trim();
  if (!clean) return fallback;

  for (const [pattern, message] of ERROR_MAP) {
    if (pattern.test(clean)) return message;
  }

  // Hide raw snake_case machine codes like "some_internal_error"
  if (/^[a-z0-9_]+$/i.test(clean) && clean.includes('_')) {
    return fallback;
  }

  return clean;
}
