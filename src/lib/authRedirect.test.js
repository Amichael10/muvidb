import { describe, it, expect } from 'vitest';
import {
  sanitizeAuthNextPath,
  resolvePostAuthRedirect,
  hasPendingOAuthCallback,
} from './authRedirect';

describe('authRedirect helpers', () => {
  it('blocks open redirects and auth-page loops', () => {
    expect(sanitizeAuthNextPath('https://evil.com')).toBeNull();
    expect(sanitizeAuthNextPath('//evil.com/phish')).toBeNull();
    expect(sanitizeAuthNextPath('/login')).toBeNull();
    expect(sanitizeAuthNextPath('/login?next=/dashboard')).toBeNull();
    expect(sanitizeAuthNextPath('/signup')).toBeNull();
    expect(sanitizeAuthNextPath('/claim/company?company=inkblot')).toBe('/claim/company?company=inkblot');
  });

  it('resolves ?next, ?redirect, location.state.from, and role fallback', () => {
    expect(
      resolvePostAuthRedirect({
        searchParams: new URLSearchParams('redirect=/people/lateef-adedimeji'),
      })
    ).toBe('/people/lateef-adedimeji');

    expect(
      resolvePostAuthRedirect({
        searchParams: new URLSearchParams('next=/submit/film'),
      })
    ).toBe('/submit/film');

    expect(
      resolvePostAuthRedirect({
        searchParams: new URLSearchParams(''),
        locationState: { from: '/films/anikulapo' },
      })
    ).toBe('/films/anikulapo');

    expect(
      resolvePostAuthRedirect({
        searchParams: new URLSearchParams(''),
        user: { role: 'admin', user_metadata: {} },
      })
    ).toBe('/admin');
  });

  it('detects pending OAuth callbacks from query or hash', () => {
    expect(hasPendingOAuthCallback('?code=abc-123', '')).toBe(true);
    expect(hasPendingOAuthCallback('', '#access_token=xyz&token_type=bearer')).toBe(true);
    expect(hasPendingOAuthCallback('?next=/dashboard', '')).toBe(false);
  });
});
