import { getProDashboardPath } from './professionalRoles';

const AUTH_LOOP_PATHS = new Set(['/login', '/signup', '/forgot-password', '/reset-password']);

/**
 * Validate a requested post-login redirect path is a safe same-origin path
 * and does not loop back onto an auth page.
 */
export function sanitizeAuthNextPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;

  const pathname = trimmed.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (AUTH_LOOP_PATHS.has(pathname)) return null;
  return trimmed;
}

/**
 * Return only an explicitly requested safe post-login path (`?next=`, `?redirect=`,
 * or `location.state?.from`), or `null` when none was requested.
 */
export function extractExplicitNextPath({ searchParams, locationState } = {}) {
  const fromQueryNext = typeof searchParams?.get === 'function' ? searchParams.get('next') : null;
  const fromQueryRedirect = typeof searchParams?.get === 'function' ? searchParams.get('redirect') : null;
  const stateFrom =
    typeof locationState?.from === 'string'
      ? locationState.from
      : locationState?.from?.pathname
        ? `${locationState.from.pathname}${locationState.from.search || ''}`
        : null;

  return (
    sanitizeAuthNextPath(fromQueryNext) ||
    sanitizeAuthNextPath(fromQueryRedirect) ||
    sanitizeAuthNextPath(stateFrom)
  );
}

/**
 * Extract the intended post-login target from `?next=`, `?redirect=`,
 * or `location.state?.from`, falling back to the user's role dashboard.
 */
export function resolvePostAuthRedirect({ searchParams, locationState, user, fallback } = {}) {
  const explicitTarget = extractExplicitNextPath({ searchParams, locationState });
  if (explicitTarget) return explicitTarget;
  if (fallback) return sanitizeAuthNextPath(fallback) || '/dashboard';
  return user ? getProDashboardPath(user) : '/dashboard';
}

/**
 * Detect an active OAuth PKCE or implicit callback in the current URL so
 * ProtectedRoute keeps `loading: true` until token exchange finishes.
 */
export function hasPendingOAuthCallback(search = '', hash = '') {
  try {
    const query = new URLSearchParams(search || '');
    if (query.has('code')) return true;
  } catch (_) {}

  const h = String(hash || '');
  return h.includes('access_token=') || h.includes('refresh_token=');
}
