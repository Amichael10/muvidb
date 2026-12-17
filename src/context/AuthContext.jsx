import { createContext, useContext, useRef, useState, useEffect } from 'react';
import { SESSION_ONLY_AUTH_KEY, SUPABASE_AUTH_STORAGE_KEY, supabase } from '../lib/supabase';
import { hasPendingOAuthCallback } from '../lib/authRedirect';
import { requestWelcomeEmail } from '../lib/welcomeEmail';

const AuthContext = createContext();

function getAuthErrorStatus(error) {
  return Number(error?.status || error?.statusCode || error?.code || 0);
}

function getAuthErrorMessage(error) {
  return String(error?.message || error?.error_description || error || '').toLowerCase();
}

function isTransientAuthError(error) {
  const status = getAuthErrorStatus(error);
  const message = getAuthErrorMessage(error);
  return (
    [408, 409, 425, 429, 500, 502, 503, 504].includes(status) ||
    /failed to fetch|fetch failed|network|timeout|timed out|aborted|offline|rate limit|too many requests|temporar|gateway|service unavailable/.test(message)
  );
}

function isInvalidAuthError(error) {
  if (!error || isTransientAuthError(error)) return false;

  const status = getAuthErrorStatus(error);
  const message = getAuthErrorMessage(error);
  const refreshTokenGone =
    /refresh.*token.*(not found|invalid|expired|revoked|reuse|already used)|invalid.*refresh.*token|session.*(missing|not found)|user.*not found|user from sub claim/.test(message);

  if (refreshTokenGone) return true;

  // Plain 401/403 responses can happen during temporary auth/service edges.
  // Keep the cached session unless Supabase says the refresh token/session is
  // actually gone.
  if ([401, 403].includes(status)) return false;

  return (
    [400, 404].includes(status) ||
    /invalid.*jwt|invalid.*access.*token/.test(message)
  );
}

const ROLE_CACHE_KEY = 'muvidb_user_role';

function getCachedRole(authUser) {
  if (!authUser?.id) return null;
  try {
    const cached = localStorage.getItem(`${ROLE_CACHE_KEY}_${authUser.id}`) || localStorage.getItem(ROLE_CACHE_KEY);
    if (cached) return cached;
  } catch (_) {}
  return authUser?.user_metadata?.role || null;
}

function setCachedRole(authUser, role) {
  if (!authUser?.id || !role) return;
  try {
    localStorage.setItem(`${ROLE_CACHE_KEY}_${authUser.id}`, role);
    localStorage.setItem(ROLE_CACHE_KEY, role);
  } catch (_) {}
}

function clearCachedRole(userId) {
  try {
    if (userId) localStorage.removeItem(`${ROLE_CACHE_KEY}_${userId}`);
    localStorage.removeItem(ROLE_CACHE_KEY);
  } catch (_) {}
}

function roleFromUser(authUser) {
  return getCachedRole(authUser);
}

export function AuthProvider({ children }) {
  const manualSignOutRef = useRef(false);
  const authEpochRef = useRef(0);
  const syncedMetadataRoleRef = useRef(null);
  const [authState, setAuthState] = useState({
    user: null,
    role: null,
    hasCompany: false,
    profile: null,
    loading: true,
  });

  const clearLocalAuth = async () => {
    const epoch = ++authEpochRef.current;
    try {
      const currentId = authState.user?.id;
      clearCachedRole(currentId);
      // Local scope clears the browser session even if the auth user was already deleted.
      await supabase.auth.signOut({ scope: 'local' });
    } catch (_) {
      /* ignore */
    }
    if (authEpochRef.current !== epoch) return;
    setAuthState({ user: null, role: null, hasCompany: false, profile: null, loading: false });
  };

  const setRememberedSession = (remember) => {
    if (typeof window === 'undefined') return;
    try {
      if (remember) {
        const sessionToken = window.sessionStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
        if (sessionToken && !window.localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY)) {
          window.localStorage.setItem(SUPABASE_AUTH_STORAGE_KEY, sessionToken);
        }
        window.sessionStorage.removeItem(SESSION_ONLY_AUTH_KEY);
        window.sessionStorage.removeItem(SUPABASE_AUTH_STORAGE_KEY);
        return;
      }

      const localToken = window.localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
      if (localToken) {
        window.sessionStorage.setItem(SUPABASE_AUTH_STORAGE_KEY, localToken);
      }
      window.sessionStorage.setItem(SESSION_ONLY_AUTH_KEY, 'true');
      window.localStorage.removeItem(SUPABASE_AUTH_STORAGE_KEY);
    } catch (_) {}
  };

  /**
   * getSession() only reads the cached JWT from storage — a deleted Supabase
   * Auth user can still look "logged in" until the token expires. getUser()
   * hits the Auth API and fails when the account no longer exists.
   */
  const validateAuthUser = async () => {
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (user) return { user, invalid: false, transient: false, error: null };
      if (error) {
        return {
          user: null,
          invalid: isInvalidAuthError(error),
          transient: isTransientAuthError(error),
          error,
        };
      }
      // Null user with no error should never wipe a freshly acquired session.
      return { user: null, invalid: false, transient: true, error: null };
    } catch (error) {
      return {
        user: null,
        invalid: isInvalidAuthError(error),
        transient: !isInvalidAuthError(error),
        error,
      };
    }
  };

  const applyCachedAuthUser = (authUser) => {
    if (!authUser) return;
    const cachedRole = getCachedRole(authUser);
    setAuthState(prev => ({
      ...prev,
      user: authUser,
      role: prev.role || cachedRole,
      loading: false,
    }));
  };

  const fetchUserProfile = async (authUser, epochAtStart = authEpochRef.current) => {
    if (!authUser) {
      if (authEpochRef.current === epochAtStart) {
        setAuthState({ user: null, role: null, hasCompany: false, profile: null, loading: false });
      }
      return null;
    }

    try {
      // Check public.users table and company membership in parallel
      const [{ data: profile, error }, { data: companyMember }] = await Promise.all([
        supabase
          .from('users')
          .select('name,role,account_intent,professional_roles,professional_onboarding_status,whatsapp_phone,whatsapp_enabled')
          .eq('id', authUser.id)
          .maybeSingle(),
        supabase
          .from('company_members')
          .select('id')
          .eq('user_id', authUser.id)
          .eq('status', 'active')
          .limit(1)
          .maybeSingle(),
      ]);

      if (authEpochRef.current !== epochAtStart) return null;

      if (!profile) {
        // Automatically sync auth user into public.users in the background so relations/FKs work smoothly
        setTimeout(() => {
          supabase.auth.getSession().then(({ data: sessionData }) => {
            const token = sessionData?.session?.access_token;
            if (token) {
              fetch('/api/whatsapp?action=sync-user', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
              }).catch(() => {});
            }
          });
        }, 0);
      }

      if (error && error.code !== 'PGRST116') {
        console.error('Error fetching user profile:', error);
        setAuthState(prev => ({
          ...prev,
          user: authUser,
          role: prev.role || getCachedRole(authUser),
          hasCompany: prev.hasCompany || Boolean(companyMember?.id),
          loading: false,
        }));
        return null;
      }

      // Prioritize DB role, fallback to cached role, then metadata
      let finalRole = (profile?.role) || getCachedRole(authUser) || authUser.user_metadata?.role || null;
      const hasCompany = Boolean(companyMember?.id);

      if (finalRole) {
        setCachedRole(authUser, finalRole);
        const syncKey = `${authUser.id}:${finalRole}`;
        if (authUser.user_metadata?.role !== finalRole && syncedMetadataRoleRef.current !== syncKey) {
          syncedMetadataRoleRef.current = syncKey;
          setTimeout(() => {
            supabase.auth.updateUser({ data: { role: finalRole } }).catch(() => {});
          }, 500);
        }
      }

      setAuthState(prev => ({
        ...prev,
        user: authUser,
        role: finalRole,
        hasCompany,
        profile: profile || prev.profile || null,
        loading: false,
      }));

      // New accounts only — server is idempotent; never blocks auth UX.
      const name = profile?.name || authUser.user_metadata?.name || authUser.user_metadata?.full_name;
      setTimeout(() => {
        void requestWelcomeEmail(name);
      }, 600);

      return { profile: profile || null, role: finalRole, hasCompany };
    } catch (err) {
      console.error('Error in fetchUserProfile:', err);
      if (authEpochRef.current === epochAtStart) {
        setAuthState(prev => ({
          ...prev,
          user: authUser,
          role: prev.role || getCachedRole(authUser),
          loading: false,
        }));
      }
      return null;
    }
  };

  useEffect(() => {
    let settled = false;
    const stopLoading = () => {
      if (settled) return;
      settled = true;
      setAuthState(prev => ({ ...prev, loading: false }));
    };

    const isOAuthCallbackPending = () =>
      typeof window !== 'undefined' && hasPendingOAuthCallback(window.location.search, window.location.hash);

    // Initial session check. Must ALWAYS resolve the loading gate — otherwise a
    // slow/failed getSession() or profile query leaves the whole app on a blank
    // screen until the user reloads.
    const checkSession = async () => {
      const epoch = ++authEpochRef.current;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          // If an OAuth PKCE (?code=) or implicit (#access_token=) callback is
          // currently exchanging, let onAuthStateChange or the 5s safety net settle loading.
          if (isOAuthCallbackPending()) return;
          return;
        }

        // Trust the cached session immediately, then verify it in the background.
        settled = true;
        applyCachedAuthUser(session.user);

        const validation = await validateAuthUser();
        if (authEpochRef.current !== epoch) return;
        if (validation.invalid) {
          await clearLocalAuth();
          return;
        }
        if (validation.transient) {
          console.warn('Auth validation temporarily failed; preserving cached session:', validation.error);
        }
        await fetchUserProfile(validation.user || session.user, epoch);
      } catch (err) {
        console.error('Session check failed:', err);
        if (isInvalidAuthError(err)) {
          await clearLocalAuth();
        } else {
          setAuthState(prev => ({ ...prev, loading: false }));
        }
      } finally {
        if (!isOAuthCallbackPending()) {
          stopLoading();
        }
      }
    };

    checkSession();

    // Safety net: never hang the app on a blank screen.
    const safety = setTimeout(stopLoading, 5000);

    // Keep auth state synchronized across tabs / browser back-forward restores.
    const onStorageSync = (event) => {
      if (event.key === SUPABASE_AUTH_STORAGE_KEY) {
        void checkSession();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorageSync);
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const epoch = ++authEpochRef.current;

      if (event === 'SIGNED_OUT') {
        settled = true;
        if (manualSignOutRef.current) {
          manualSignOutRef.current = false;
          setAuthState({ user: null, role: null, hasCompany: false, profile: null, loading: false });
          return;
        }
        setTimeout(() => {
          void (async () => {
            const { data: { session: cachedSession } } = await supabase.auth.getSession();
            if (authEpochRef.current !== epoch) return;
            if (cachedSession?.user) {
              applyCachedAuthUser(cachedSession.user);
              await fetchUserProfile(cachedSession.user, epoch);
              return;
            }
            setAuthState({ user: null, role: null, hasCompany: false, profile: null, loading: false });
          })();
        }, 0);
        return;
      }

      if (!session) {
        if (event === 'INITIAL_SESSION' && isOAuthCallbackPending()) {
          return;
        }
        settled = true;
        setAuthState(prev => ({ ...prev, loading: false }));
        return;
      }

      settled = true;
      applyCachedAuthUser(session.user);

      // Defer follow-up Supabase Auth/REST calls outside onAuthStateChange so
      // supabase-js v2 Web Locks never deadlock or contend with signInWithPassword.
      setTimeout(() => {
        if (authEpochRef.current !== epoch) return;
        void (async () => {
          if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'INITIAL_SESSION') {
            const validation = await validateAuthUser();
            if (authEpochRef.current !== epoch) return;
            if (validation.invalid) {
              await clearLocalAuth();
              return;
            }
            if (validation.transient) {
              console.warn(`Auth ${event} validation temporarily failed; preserving cached session:`, validation.error);
            }
            await fetchUserProfile(validation.user || session.user, epoch);
            return;
          }

          await fetchUserProfile(session.user, epoch);
        })();

        if (event === 'SIGNED_IN') {
          const name = session.user.user_metadata?.name || session.user.user_metadata?.full_name;
          setTimeout(() => {
            void requestWelcomeEmail(name, { force: true });
          }, 800);
        }
      }, 0);
    });

    return () => {
      clearTimeout(safety);
      subscription.unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorageSync);
      }
    };
  }, []);

  useEffect(() => {
    const isAdminRoute = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

    const keepAdminSessionFresh = async () => {
      if (!isAdminRoute() || document.hidden) return;
      try {
        const { data: { session }, error } = await supabase.auth.refreshSession();
        if (error && !isTransientAuthError(error) && isInvalidAuthError(error)) {
          await clearLocalAuth();
          return;
        }
        const activeSession = session || (await supabase.auth.getSession()).data?.session;
        if (activeSession?.user) {
          applyCachedAuthUser(activeSession.user);
          await fetchUserProfile(activeSession.user);
        }
      } catch (error) {
        if (!isTransientAuthError(error) && isInvalidAuthError(error)) {
          await clearLocalAuth();
        }
      }
    };

    const interval = window.setInterval(keepAdminSessionFresh, 10 * 60 * 1000);
    const onVisibilityChange = () => {
      if (!document.hidden) void keepAdminSessionFresh();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const login = async (email, password, options = {}) => {
    const remember = options.remember !== false;
    setRememberedSession(remember);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    const epoch = ++authEpochRef.current;
    if (data?.user) {
      applyCachedAuthUser(data.user);
      // Race profile enrichment with a short timeout so slow DB/profile calls never freeze login
      const resolved = await Promise.race([
        fetchUserProfile(data.user, epoch),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      setAuthState((prev) => ({ ...prev, user: data.user, loading: false }));
      return { ...data, resolvedProfile: resolved };
    }
    return data;
  };

  const loginWithGoogle = async (redirectToPath = '/dashboard') => {
    const redirectUrl = redirectToPath
      ? (redirectToPath.startsWith('http') ? redirectToPath : `${window.location.origin}${redirectToPath}`)
      : `${window.location.origin}/dashboard`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl
      }
    });
    if (error) console.error('Google login error:', error);
  };

  /** Send Supabase recovery email. Always resolve on success; do not leak whether the email exists. */
  const requestPasswordReset = async (email) => {
    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });
    if (error) throw error;
  };

  /** Set a new password while in a PASSWORD_RECOVERY session. */
  const updatePassword = async (newPassword) => {
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return data;
  };

  const signup = async (name, email, password, userRole, onboarded = false, extraMetadata = {}) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
          role: userRole,
          onboarded: onboarded,
          ...extraMetadata,
        }
      }
    });
    if (error) throw error;
    return data;
  };

  const updateUserProfile = async (updates) => {
    const { data, error } = await supabase.auth.updateUser({
      data: updates
    });
    if (error) throw error;
    
    // Refresh the local state
    if (data.user) {
      await fetchUserProfile(data.user);
    }
    return data;
  };

  const logout = async () => {
    manualSignOutRef.current = true;
    try {
      const currentId = authState.user?.id;
      clearCachedRole(currentId);
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setAuthState({ user: null, role: null, profile: null, loading: false });
    } finally {
      manualSignOutRef.current = false;
    }
  };

  const user = authState.user;
  const role = authState.role;

  const refreshUserProfile = async () => {
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    if (currentUser) {
      await fetchUserProfile(currentUser);
    }
  };

  const formattedUser = user ? {
    id: user.id,
    name: authState.profile?.name || user.user_metadata?.name || user.user_metadata?.full_name || user.email?.split('@')[0],
    email: user.email,
    avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
    role: role,
    hasCompany: Boolean(authState.hasCompany),
    account_intent: role === 'professional' ? 'professional' : (authState.profile?.account_intent || user.user_metadata?.account_intent || 'fan'),
    professional_roles: authState.profile?.professional_roles?.length ? authState.profile.professional_roles : (user.user_metadata?.professional_roles || []),
    professional_onboarding_status: authState.profile?.professional_onboarding_status || 'not_started',
    career_passport_welcome_seen_at: user.user_metadata?.career_passport_welcome_seen_at || null,
    whatsapp_phone: authState.profile?.whatsapp_phone || user.user_metadata?.whatsapp_phone || null,
    whatsapp_enabled: authState.profile?.whatsapp_enabled !== false && user.user_metadata?.whatsapp_enabled !== false,
    created_at: user.created_at || null,
    user_metadata: user.user_metadata || {},
    onboarded: user.user_metadata?.onboarded || (role && role !== 'new_user' && role !== 'admin' && role !== 'professional') || role === 'admin'
  } : null;

  const value = {
    user: formattedUser,
    login,
    loginWithGoogle,
    signup,
    logout,
    updateUserProfile,
    refreshUserProfile,
    requestPasswordReset,
    updatePassword,
    isAuthenticated: !!user,
    role: formattedUser?.role || null,
    loading: authState.loading
  };

  // NB: this used to render a full-screen spinner *instead of* children while
  // loading. Under SSR that made every route server-render nothing but a
  // spinner — `loading` starts true on the server and the effect that clears it
  // never runs there — which defeats the entire point of server rendering.
  //
  // Children now always render and `loading` is exposed on the context for
  // consumers to gate on: ProtectedRoute returns null while loading, so guarded
  // routes are still never shown to an unauthenticated user. The tradeoff is
  // that auth-dependent chrome (e.g. the navbar's logged-in menu) briefly
  // renders its logged-out state before the session resolves.
  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
