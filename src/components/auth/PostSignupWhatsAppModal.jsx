import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/friendlyError';
import { validateWhatsAppPhone } from '../../lib/formValidation';

const NEW_USER_WINDOW_MS = 24 * 60 * 60 * 1000;

function seenStorageKey(userId) {
  return `muvidb_wa_onboarding_seen_${userId}`;
}

export default function PostSignupWhatsAppModal() {
  const { user, isAuthenticated, updateUserProfile, refreshUserProfile } = useAuth();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [actors, setActors] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [phone, setPhone] = useState('');
  const [loadingActors, setLoadingActors] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isBlockedRoute = useMemo(() => {
    const p = location.pathname || '';
    return (
      p.startsWith('/admin') ||
      p.startsWith('/onboarding') ||
      p.startsWith('/oauth') ||
      p.startsWith('/login') ||
      p.startsWith('/signup') ||
      p.startsWith('/forgot-password') ||
      p.startsWith('/reset-password')
    );
  }, [location.pathname]);

  useEffect(() => {
    if (!isAuthenticated || !user?.id || isBlockedRoute) return;
    if (user.role === 'admin') return;
    if (user.whatsapp_phone) return;
    if (user.user_metadata?.whatsapp_onboarding_seen_at) return;
    if (typeof window !== 'undefined' && localStorage.getItem(seenStorageKey(user.id))) return;

    // Only show to newly created accounts (within 24h) so existing users aren't interrupted
    const createdAtMs = user.created_at ? new Date(user.created_at).getTime() : 0;
    if (!createdAtMs || Date.now() - createdAtMs > NEW_USER_WINDOW_MS) return;

    setIsOpen(true);
  }, [isAuthenticated, user, isBlockedRoute]);

  useEffect(() => {
    if (!isOpen || actors.length > 0) return;
    let active = true;
    setLoadingActors(true);

    supabase
      .from('people')
      .select('id, name, slug, photo_url, known_for_department')
      .not('photo_url', 'is', null)
      .order('popularity_score', { ascending: false, nullsFirst: false })
      .limit(12)
      .then(({ data, error }) => {
        if (!active) return;
        if (!error && Array.isArray(data)) {
          setActors(data);
        }
      })
      .finally(() => {
        if (active) setLoadingActors(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, actors.length]);

  if (!isOpen || !user) return null;

  const allSelected = actors.length > 0 && selectedIds.length === actors.length;

  const toggleActor = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(actors.map((a) => a.id));
    }
  };

  const markSeenLocally = () => {
    if (typeof window !== 'undefined' && user?.id) {
      localStorage.setItem(seenStorageKey(user.id), '1');
    }
  };

  const handleSkip = async () => {
    markSeenLocally();
    setIsOpen(false);
    try {
      await updateUserProfile({ whatsapp_onboarding_seen_at: new Date().toISOString() });
    } catch {
      // localStorage already prevents re-prompting on this device
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const phoneCheck = validateWhatsAppPhone(phone, { required: false });
    if (!phoneCheck.valid) {
      toast.error(phoneCheck.error);
      return;
    }
    const cleanPhone = phoneCheck.formatted;

    // If user didn't enter a phone or pick any actor, treat as skip
    if (!cleanPhone && selectedIds.length === 0) {
      await handleSkip();
      return;
    }

    setSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/whatsapp?action=opt-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          phone: cleanPhone || undefined,
          enabled: Boolean(cleanPhone),
          personIds: selectedIds,
          markOnboardingSeen: true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Could not save your preferences');
      }

      if (data.whatsapp_phone) {
        localStorage.setItem('muvidb_user_whatsapp_phone', data.whatsapp_phone);
      }
      markSeenLocally();
      await refreshUserProfile?.();

      if (cleanPhone && selectedIds.length > 0) {
        toast.success(`Following ${selectedIds.length} talent — WhatsApp alerts enabled!`);
      } else if (cleanPhone) {
        toast.success('WhatsApp number saved! Follow any actor to receive release alerts.');
      } else {
        toast.success(`Following ${selectedIds.length} talent!`);
      }

      setIsOpen(false);
    } catch (err) {
      console.error('Post-signup onboarding save error:', err);
      toast.error(friendlyError(err, 'Could not save your preferences. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start sm:items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-signup-wa-title"
    >
      <div className="my-auto bg-surface border border-border rounded-3xl w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-border/60 flex items-start justify-between gap-4 bg-gradient-to-br from-emerald-500/10 via-surface to-surface">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
              <Icon icon="logos:whatsapp-icon" width="20" />
            </div>
            <div>
              <h3 id="post-signup-wa-title" className="text-base font-bold text-text-primary leading-tight">
                Never miss a premiere
              </h3>
              <p className="text-xs text-text-muted mt-1">
                Follow your favourite actors &amp; filmmakers and get instant release alerts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            className="text-text-muted hover:text-text-primary p-1 transition-colors"
            aria-label="Skip for now"
          >
            <Icon icon="solar:close-circle-linear" width="20" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Actor Pills */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-text-secondary">
                Follow actors &amp; directors
                {selectedIds.length > 0 && (
                  <span className="ml-1.5 text-brand font-bold">({selectedIds.length} selected)</span>
                )}
              </span>
              {actors.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-xs font-semibold text-brand hover:underline cursor-pointer"
                >
                  {allSelected ? 'Clear all' : 'Select all'}
                </button>
              )}
            </div>

            {loadingActors ? (
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-9 w-28 rounded-full bg-surface-2 animate-pulse" />
                ))}
              </div>
            ) : actors.length > 0 ? (
              <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
                {actors.map((actor) => {
                  const selected = selectedIds.includes(actor.id);
                  return (
                    <button
                      key={actor.id}
                      type="button"
                      onClick={() => toggleActor(actor.id)}
                      className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full border text-xs font-medium transition-all cursor-pointer ${
                        selected
                          ? 'bg-brand/15 border-brand text-brand shadow-sm'
                          : 'bg-surface-2 border-border text-text-primary hover:border-text-muted/50'
                      }`}
                    >
                      <img
                        src={actor.photo_url}
                        alt={actor.name}
                        className="w-6 h-6 rounded-full object-cover shrink-0 bg-surface"
                        loading="lazy"
                      />
                      <span className="truncate max-w-[130px]">{actor.name}</span>
                      {selected && (
                        <Icon icon="solar:check-circle-bold" width="14" className="text-brand shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Optional WhatsApp Phone */}
          <div>
            <label htmlFor="post-signup-wa-phone" className="block text-xs font-semibold text-text-secondary mb-1.5">
              WhatsApp number <span className="text-text-muted font-normal">(optional)</span>
            </label>
            <div className="relative">
              <Icon
                icon="solar:phone-bold"
                width="16"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
              />
              <input
                id="post-signup-wa-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +234 803 123 4567"
                className="w-full bg-bg border border-border rounded-xl pl-10 pr-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted/50 focus:outline-none focus:border-brand transition-colors"
              />
            </div>
            <p className="text-[11px] text-text-muted mt-1.5 leading-relaxed">
              We only use your number to send instant WhatsApp alerts when talent you follow drop new movies, trailers, or showtimes. No spam, ever.
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={handleSkip}
              disabled={submitting}
              className="px-4 py-2.5 text-xs font-semibold text-text-muted hover:text-text-primary transition-colors cursor-pointer"
            >
              Skip for now
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Icon icon="solar:spinner-bold" width="15" className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>
                  {phone.trim() || selectedIds.length > 0 ? 'Save & Continue' : 'Continue'}
                </span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
