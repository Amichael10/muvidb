import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/friendlyError';
import { validateWhatsAppPhone } from '../../lib/formValidation';
import { CASTING_LOCATION_OPTIONS } from '../../lib/castingLocations';

export const CASTING_ALERT_CATEGORY_OPTIONS = [
  { value: 'casting_call', label: 'Casting Calls (Actors)', group: 'acting' },
  { value: 'commercial', label: 'Commercial / Brand Shoots', group: 'acting' },
  { value: 'voice_over', label: 'Voice-Over / Dubbing', group: 'acting' },
  { value: 'theatre', label: 'Stage & Theatre Auditions', group: 'acting' },
  { value: 'crew_job', label: 'Crew Jobs (Writer, DOP, Edit)', group: 'crew' },
  { value: 'collaboration', label: 'Creative Collaborations', group: 'crew' },
  { value: 'workshop', label: 'Workshops & Bootcamps', group: 'program' },
  { value: 'fellowship', label: 'Fellowships & Residencies', group: 'program' },
  { value: 'grant', label: 'Film Grants & Funding', group: 'program' },
  { value: 'festival', label: 'Film Festivals', group: 'program' },
];

const DEFAULT_SELECTED = ['casting_call', 'commercial', 'voice_over', 'theatre'];

function parseInitialLocations(sub) {
  if (Array.isArray(sub?.locations) && sub.locations.length > 0) {
    return sub.locations;
  }
  if (typeof sub?.location_filter === 'string' && sub.location_filter.trim()) {
    return sub.location_filter
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export default function CastingAlertsFollowModal({
  isOpen,
  onClose,
  user,
  initialSubscription = null,
  onSubscriptionChange,
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedPhone, setSavedPhone] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState(null);
  const [editingPhone, setEditingPhone] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [categories, setCategories] = useState(DEFAULT_SELECTED);
  const [selectedLocations, setSelectedLocations] = useState([]);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [paidOnly, setPaidOnly] = useState(false);
  const [hasSavedSub, setHasSavedSub] = useState(false);
  const locationBoxRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    const initialPhone = user?.whatsapp_phone || '';
    setSavedPhone(initialPhone);
    setPhone(initialPhone);
    setPhoneError(null);
    setEditingPhone(!initialPhone);
    setLocationQuery('');
    setLocationDropdownOpen(false);

    if (initialSubscription) {
      setEnabled(Boolean(initialSubscription.enabled));
      setCategories(
        Array.isArray(initialSubscription.categories) && initialSubscription.categories.length
          ? initialSubscription.categories
          : DEFAULT_SELECTED,
      );
      setSelectedLocations(parseInitialLocations(initialSubscription));
      setPaidOnly(Boolean(initialSubscription.paid_only));
      setHasSavedSub(true);
    }

    if (!user?.id) return;

    let active = true;
    setLoading(true);
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        const token = data?.session?.access_token;
        if (!token) return;
        const res = await fetch('/api/whatsapp?action=casting-subscription', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = await res.json().catch(() => ({}));
        if (!active || !res.ok) return;
        const serverPhone = String(body.whatsapp_phone || '').trim();
        if (serverPhone) {
          setSavedPhone(serverPhone);
          setPhone(serverPhone);
          setEditingPhone(false);
        }
        if (body.subscription) {
          setHasSavedSub(true);
          setEnabled(Boolean(body.subscription.enabled));
          if (Array.isArray(body.subscription.categories) && body.subscription.categories.length) {
            setCategories(body.subscription.categories);
          }
          setSelectedLocations(parseInitialLocations(body.subscription));
          setPaidOnly(Boolean(body.subscription.paid_only));
        } else {
          setHasSavedSub(false);
          setEnabled(true);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, user?.id, user?.whatsapp_phone, initialSubscription]);

  useEffect(() => {
    if (!locationDropdownOpen) return;
    const onOutside = (e) => {
      if (locationBoxRef.current && !locationBoxRef.current.contains(e.target)) {
        setLocationDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [locationDropdownOpen]);

  const filteredLocationOptions = useMemo(() => {
    const q = locationQuery.trim().toLowerCase();
    const chosen = new Set(selectedLocations.map((l) => l.toLowerCase()));
    return CASTING_LOCATION_OPTIONS.filter(
      (loc) => !chosen.has(loc.toLowerCase()) && (!q || loc.toLowerCase().includes(q)),
    ).slice(0, 12);
  }, [locationQuery, selectedLocations]);

  if (!isOpen) return null;

  const toggleCategory = (value) => {
    setCategories((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
  };

  const addLocation = (loc) => {
    const clean = String(loc || '').trim();
    if (!clean) return;
    setSelectedLocations((prev) => {
      if (prev.some((item) => item.toLowerCase() === clean.toLowerCase())) return prev;
      return [...prev, clean];
    });
    setLocationQuery('');
    setLocationDropdownOpen(false);
  };

  const removeLocation = (loc) => {
    setSelectedLocations((prev) => prev.filter((item) => item !== loc));
  };

  const handleSave = async (nextEnabled = enabled) => {
    if (nextEnabled && categories.length === 0) {
      toast.error('Choose at least one casting or opportunity type');
      return;
    }

    const activePhone = (editingPhone || !savedPhone ? phone : savedPhone).trim();
    const phoneCheck = validateWhatsAppPhone(activePhone, { required: nextEnabled });
    if (nextEnabled && !phoneCheck.valid) {
      setPhoneError(phoneCheck.error);
      toast.error(phoneCheck.error);
      return;
    }
    setPhoneError(null);

    setSaving(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        toast.error('Please sign in first');
        return;
      }

      const res = await fetch('/api/whatsapp?action=casting-subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          enabled: nextEnabled,
          categories,
          locations: selectedLocations,
          location_filter: selectedLocations.join(', ') || null,
          paid_only: paidOnly,
          ...(editingPhone || !savedPhone ? { phone: phoneCheck.formatted || activePhone } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.error) {
        throw new Error(body.error || 'Could not update casting alerts');
      }

      if (body.whatsapp_phone && typeof window !== 'undefined') {
        localStorage.setItem('muvidb_user_whatsapp_phone', body.whatsapp_phone);
        setSavedPhone(body.whatsapp_phone);
        setEditingPhone(false);
      }

      setHasSavedSub(true);
      setEnabled(Boolean(body.subscription?.enabled));
      if (onSubscriptionChange) onSubscriptionChange(body.subscription);
      toast.success(
        nextEnabled
          ? 'WhatsApp casting alerts enabled for your selected categories!'
          : 'WhatsApp casting alerts paused.',
      );
      onClose();
    } catch (err) {
      toast.error(friendlyError(err, 'Could not save casting alert preferences'));
    } finally {
      setSaving(false);
    }
  };

  const allSelected = categories.length === CASTING_ALERT_CATEGORY_OPTIONS.length;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-surface border border-border rounded-2xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-text-muted hover:text-text-primary rounded-lg transition-colors"
          aria-label="Close modal"
        >
          <Icon icon="lucide:x" className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3.5 pr-8">
          <div className="w-12 h-12 rounded-xl bg-[#25D366]/10 text-[#25D366] flex items-center justify-center flex-shrink-0">
            <Icon icon="logos:whatsapp-icon" className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-lg font-bold font-heading text-text-primary leading-snug">
              Follow Casting &amp; Crew Alerts
            </h3>
            <p className="text-xs text-text-muted">
              Get a WhatsApp alert when verified calls match your choices
            </p>
          </div>
        </div>

        {!user ? (
          <div className="space-y-4">
            <div className="bg-surface-elevated/60 border border-border/60 rounded-xl p-4 text-xs text-text-secondary leading-relaxed">
              Sign in or create a free MuviDB account to pick the casting call types and states you want on WhatsApp (Acting, Commercials, Voice-Over, Theatre, Crew, or Grants).
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <Link
                to="/login"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-border text-xs font-bold text-text-primary hover:bg-surface-2"
              >
                Sign In
              </Link>
              <Link
                to="/signup"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-[#25D366] text-black text-xs font-bold hover:opacity-90"
              >
                Create Account
              </Link>
            </div>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              handleSave(true);
            }}
            className="space-y-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="text-xs font-bold text-text-primary">
                  Choose opportunity types ({categories.length} selected)
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setCategories(
                        allSelected ? [] : CASTING_ALERT_CATEGORY_OPTIONS.map((c) => c.value),
                      )
                    }
                    className="font-semibold text-text-secondary hover:text-text-primary hover:underline"
                  >
                    {allSelected ? 'Clear all' : 'Select all'}
                  </button>
                  {categories.length > 0 && !allSelected && (
                    <>
                      <span className="text-text-muted">·</span>
                      <button
                        type="button"
                        onClick={() => setCategories([])}
                        className="font-semibold text-text-muted hover:text-text-primary hover:underline"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CASTING_ALERT_CATEGORY_OPTIONS.map((item) => {
                  const selected = categories.includes(item.value);
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => toggleCategory(item.value)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
                        selected
                          ? 'border-[#25D366]/60 bg-[#25D366]/10 text-text-primary'
                          : 'border-border bg-background/60 text-text-muted hover:border-border/90 hover:text-text-secondary'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      <Icon
                        icon={selected ? 'solar:check-circle-bold' : 'solar:add-circle-linear'}
                        className={`w-4 h-4 flex-shrink-0 ${selected ? 'text-[#25D366]' : 'text-text-muted'}`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Multi-select States & Remote Autocomplete */}
            <div ref={locationBoxRef} className="relative space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-text-secondary">
                  States &amp; Remote (optional)
                </label>
                {selectedLocations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedLocations([])}
                    className="text-[11px] font-semibold text-text-muted hover:text-text-primary"
                  >
                    Clear locations
                  </button>
                )}
              </div>

              {selectedLocations.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedLocations.map((loc) => (
                    <span
                      key={loc}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 py-1 text-[11px] font-semibold text-text-primary"
                    >
                      <span>{loc}</span>
                      <button
                        type="button"
                        onClick={() => removeLocation(loc)}
                        className="text-text-muted hover:text-red-400"
                        aria-label={`Remove ${loc}`}
                      >
                        <Icon icon="lucide:x" className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="relative">
                <Icon
                  icon="solar:map-point-linear"
                  className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={locationQuery}
                  onFocus={() => setLocationDropdownOpen(true)}
                  onChange={(e) => {
                    setLocationQuery(e.target.value);
                    setLocationDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (filteredLocationOptions.length > 0) {
                        addLocation(filteredLocationOptions[0]);
                      } else if (locationQuery.trim()) {
                        addLocation(locationQuery.trim());
                      }
                    }
                  }}
                  placeholder={
                    selectedLocations.length
                      ? 'Add another state or Remote...'
                      : 'Search states or Remote (leave empty for all states)'
                  }
                  className="w-full bg-background border border-border rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#25D366]"
                />
              </div>

              {locationDropdownOpen && (filteredLocationOptions.length > 0 || locationQuery.trim()) && (
                <div className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-xl border border-border bg-surface-elevated shadow-xl py-1">
                  {filteredLocationOptions.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => addLocation(loc)}
                      className="w-full flex items-center justify-between px-3.5 py-2 text-left text-xs text-text-primary hover:bg-[#25D366]/10"
                    >
                      <span>{loc}</span>
                      {loc === 'Remote' && (
                        <span className="text-[10px] font-bold uppercase text-[#25D366]">Anywhere</span>
                      )}
                    </button>
                  ))}
                  {locationQuery.trim() &&
                    !filteredLocationOptions.some(
                      (o) => o.toLowerCase() === locationQuery.trim().toLowerCase(),
                    ) && (
                      <button
                        type="button"
                        onClick={() => addLocation(locationQuery.trim())}
                        className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-xs text-brand hover:bg-brand/10 border-t border-border/50"
                      >
                        <Icon icon="lucide:plus" className="w-3.5 h-3.5" />
                        <span>Add "{locationQuery.trim()}"</span>
                      </button>
                    )}
                </div>
              )}

              <p className="text-[11px] text-text-muted">
                Pick multiple states or Remote so you only get alerts relevant to where you can work.
              </p>
            </div>

            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-xs font-semibold text-text-secondary cursor-pointer w-full">
              <input
                type="checkbox"
                checked={paidOnly}
                onChange={(e) => setPaidOnly(e.target.checked)}
                className="rounded border-border text-[#25D366] focus:ring-[#25D366]"
              />
              <span>Paid opportunities only</span>
            </label>

            {/* Only ask for WhatsApp number when missing on record or explicitly changing */}
            {savedPhone && !editingPhone ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#25D366]/30 bg-[#25D366]/[0.06] px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs text-text-primary min-w-0">
                  <Icon icon="solar:check-circle-bold" className="w-4 h-4 text-[#25D366] flex-shrink-0" />
                  <span className="truncate">
                    Alerts go to <strong>{savedPhone}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingPhone(true)}
                  className="text-[11px] font-bold text-[#25D366] hover:underline flex-shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-text-secondary">
                    WhatsApp Phone Number
                  </label>
                  {savedPhone && editingPhone && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhone(savedPhone);
                        setEditingPhone(false);
                      }}
                      className="text-[11px] font-semibold text-text-muted hover:text-text-primary"
                    >
                      Keep saved number
                    </button>
                  )}
                </div>
                <input
                  type="tel"
                  placeholder="+234 801 234 5678 or 08012345678"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (phoneError) setPhoneError(null);
                  }}
                  className={`w-full bg-background border rounded-xl px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none ${
                    phoneError ? 'border-red-500 focus:border-red-500' : 'border-border focus:border-[#25D366]'
                  }`}
                />
                {phoneError && (
                  <p className="text-[11px] font-medium text-red-400 mt-1">{phoneError}</p>
                )}
                <p className="text-[11px] text-text-muted mt-1">
                  Include country code. Capped at 3 alerts/day · Reply STOP anytime.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
              {hasSavedSub && enabled ? (
                <button
                  type="button"
                  disabled={saving || loading}
                  onClick={() => handleSave(false)}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                >
                  Pause alerts
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-text-muted hover:text-text-primary hover:bg-surface-elevated transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || loading}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#25D366] text-black text-xs font-bold hover:opacity-90 transition disabled:opacity-50"
                >
                  <Icon icon="logos:whatsapp-icon" className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : hasSavedSub && enabled ? 'Update Alerts' : 'Follow Alerts'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
