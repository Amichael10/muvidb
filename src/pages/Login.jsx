import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import AuthLayout from '../components/layout/AuthLayout';
import GoogleSignInButton from '../components/auth/GoogleSignInButton';
import { getFriendlyErrorMessage } from '../utils/errors';
import { getProDashboardPath } from '../lib/professionalRoles';
import { extractExplicitNextPath, resolvePostAuthRedirect } from '../lib/authRedirect';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const isSubmittingRef = useRef(false);

  const { login, loginWithGoogle, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Supports `?next=`, `?redirect=`, and `location.state.from` safely without open redirects or auth loops.
  const nextPath = extractExplicitNextPath({
    searchParams,
    locationState: location.state,
  });

  const navigateAway = (target) => {
    const safeTarget = target || '/dashboard';
    navigate(safeTarget, { replace: true });
    // Safety net: if React Router client navigation is stalled during hydration/guards, force leaving /login.
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (window.location.pathname === '/login') {
          window.location.replace(safeTarget);
        }
      }, 450);
    }
  };

  useEffect(() => {
    document.title = 'MuviDB | Sign In';
  }, []);

  // Redirect automatically whenever a signed-in user lands on /login (or completes OAuth / session sync).
  useEffect(() => {
    if (!user || isSubmittingRef.current) return;
    if (authLoading) return;
    const target = resolvePostAuthRedirect({
      searchParams,
      locationState: location.state,
      user,
    });
    navigateAway(target);
  }, [user, authLoading, searchParams, location.state]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email || !password) {
      setError('Please enter your email and password.');
      return;
    }

    isSubmittingRef.current = true;
    setIsLoading(true);
    try {
      const data = await login(email, password, { remember: rememberMe });
      const authUser = data?.user;
      const resolvedProfile = data?.resolvedProfile;
      const metaRole = authUser?.user_metadata?.role;

      let target = nextPath;
      if (!target && resolvedProfile) {
        const mergedUser = {
          ...authUser,
          role: resolvedProfile.role || metaRole,
          hasCompany: resolvedProfile.hasCompany,
          professional_roles: resolvedProfile.profile?.professional_roles?.length
            ? resolvedProfile.profile.professional_roles
            : authUser?.user_metadata?.professional_roles || [],
        };
        target = getProDashboardPath(mergedUser, resolvedProfile.role || metaRole);
      }

      if (!target && authUser?.id) {
        const metaRoles = Array.isArray(authUser?.user_metadata?.professional_roles)
          ? authUser.user_metadata.professional_roles
          : [];
        const fallbackRoleTarget =
          metaRole === 'admin' || metaRole === 'admin_limited'
            ? '/admin'
            : metaRole === 'professional'
              ? (metaRoles.includes('critic') && metaRoles.length === 1 ? '/critic-dashboard' : '/pro-dashboard')
              : '/dashboard';

        try {
          const resolved = await Promise.race([
            Promise.all([
              supabase
                .from('users')
                .select('role,professional_roles')
                .eq('id', authUser.id)
                .maybeSingle(),
              supabase
                .from('company_members')
                .select('id')
                .eq('user_id', authUser.id)
                .eq('status', 'active')
                .limit(1)
                .maybeSingle(),
            ]),
            new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
          ]);

          if (resolved) {
            const [{ data: dbUser }, { data: companyMember }] = resolved;
            const effectiveRole = dbUser?.role || metaRole;
            const roles = Array.isArray(dbUser?.professional_roles) && dbUser.professional_roles.length > 0
              ? dbUser.professional_roles
              : metaRoles;

            if (effectiveRole === 'admin' || effectiveRole === 'admin_limited') {
              target = '/admin';
            } else if (effectiveRole === 'professional') {
              target = roles.includes('critic') && roles.length === 1 ? '/critic-dashboard' : '/pro-dashboard';
            } else if (companyMember?.id) {
              target = '/company/dashboard';
            } else {
              target = authUser?.user_metadata?.default_dashboard || '/dashboard';
            }
          } else {
            target = fallbackRoleTarget;
          }
        } catch {
          target = fallbackRoleTarget;
        }
      }

      isSubmittingRef.current = false;
      navigateAway(target || '/dashboard');
    } catch (err) {
      isSubmittingRef.current = false;
      setError(getFriendlyErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      await loginWithGoogle(nextPath || '/dashboard');
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  };

  if (user && !isLoading) {
    const readyTarget = resolvePostAuthRedirect({
      searchParams,
      locationState: location.state,
      user,
    });
    return (
      <AuthLayout>
        <div className="space-y-6 py-8">
          <div className="space-y-2">
            <h2 className="font-heading font-bold text-3xl md:text-4xl text-text-primary tracking-tighter uppercase italic leading-none">
              Already <span className="text-brand">Signed In</span>
            </h2>
            <p className="text-xs text-text-muted leading-relaxed">
              You are already signed in as <span className="font-bold text-text-primary">{user.email}</span>. Redirecting you to your dashboard...
            </p>
          </div>
          <Link
            to={readyTarget}
            className="inline-flex items-center justify-center w-full bg-brand text-white text-[10px] font-black uppercase tracking-widest py-4 rounded-xl hover:brightness-110 transition-all shadow-lg shadow-brand/20"
          >
            Continue to Dashboard
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="mb-12 space-y-2">
        <h2 className="font-heading font-bold text-4xl md:text-5xl text-text-primary tracking-tighter uppercase italic leading-none">
          Welcome <span className="text-brand">Back</span>
        </h2>
        <p className="text-[10px] font-black text-text-muted uppercase tracking-[0.3em] opacity-60">
          Sign in to your account
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Email Field */}
        <div className="space-y-2">
          <label className="block text-[10px] font-black text-text-muted uppercase tracking-widest opacity-60">
            Email Address
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@email.com"
            className={`w-full bg-surface-2/50 border ${error ? 'border-red-500' : 'border-border'} text-text-primary placeholder-text-muted/30 rounded-xl px-6 py-4 text-[11px] font-bold tracking-widest focus:outline-none focus:border-brand transition-all`}
          />
        </div>

        {/* Password Field */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-[10px] font-black text-text-muted uppercase tracking-widest opacity-60">
              Password
            </label>
            <Link to="/forgot-password" className="text-[9px] font-black text-brand uppercase tracking-widest hover:underline">
              FORGOT PASSWORD?
            </Link>
          </div>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`w-full bg-surface-2/50 border ${error ? 'border-red-500' : 'border-border'} text-text-primary placeholder-text-muted/30 rounded-xl px-6 py-4 pr-12 text-[11px] font-bold tracking-widest focus:outline-none focus:border-brand transition-all`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-4 flex items-center text-text-muted hover:text-brand transition-colors"
            >
              {showPassword ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                  <line x1="1" y1="1" x2="23" y2="23"></line>
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
              )}
            </button>
          </div>
          {error && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest mt-2">{error}</p>}
        </div>

        <label className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface-2/30 px-4 py-3 cursor-pointer hover:border-brand/40 transition-colors">
          <span>
            <span className="block text-[10px] font-black text-text-primary uppercase tracking-widest">
              Remember me
            </span>
            <span className="block mt-1 text-[9px] font-bold text-text-muted uppercase tracking-widest opacity-60">
              Stay signed in on this device
            </span>
          </span>
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
            className="h-5 w-5 rounded border-border bg-surface accent-brand"
          />
        </label>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isLoading}
          className="w-full bg-brand text-white text-[10px] font-black uppercase tracking-widest py-4 rounded-xl hover:scale-[1.02] active:scale-95 transition-all shadow-lg shadow-brand/20 disabled:opacity-50"
        >
          {isLoading ? 'SIGNING IN...' : 'SIGN IN'}
        </button>
      </form>

      {/* Divider */}
      <div className="flex items-center my-10">
        <div className="flex-grow border-t border-border opacity-50"></div>
        <span className="flex-shrink-0 mx-4 text-[9px] font-black text-text-muted uppercase tracking-[0.3em] opacity-40">OR ACCESS VIA</span>
        <div className="flex-grow border-t border-border opacity-50"></div>
      </div>

      <GoogleSignInButton mode="signin" onClick={handleGoogleLogin} />

      {/* Sign Up Link */}
      <p className="text-center mt-10">
        <span className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-60">NEW TO MUVIDB? </span>
        <Link to="/signup" className="text-[10px] font-black text-brand uppercase tracking-widest hover:underline">
          Join MuviDB
        </Link>
      </p>
    </AuthLayout>
  );
}
