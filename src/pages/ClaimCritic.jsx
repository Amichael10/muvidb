import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { authHeaders } from '../lib/apiAuth';

const SOCIALS = [
  ['instagram', 'Instagram', 'instagram_url'],
  ['x', 'X / Twitter', 'twitter_url'],
  ['tiktok', 'TikTok', 'tiktok_url'],
  ['youtube', 'YouTube', 'youtube_url'],
  ['facebook', 'Facebook', 'profile_url'],
];

const BEAT_OPTIONS = [
  'Nollywood Cinema',
  'Yoruba Cinema',
  'Streaming Originals',
  'Stage & Theatre',
  'Festivals & Indie',
  'Box Office & Industry',
  'Pan-African Cinema',
];

export default function ClaimCritic() {
  const { user, refreshUserProfile } = useAuth();
  const navigate = useNavigate();
  const [params, setSearchParams] = useSearchParams();

  const [flowMode, setFlowMode] = useState(() => (params.get('mode') === 'create' ? 'create' : 'find'));
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedCritic, setSelectedCritic] = useState(null);

  // Claim verification form
  const [platform, setPlatform] = useState('instagram');
  const [socialHandle, setSocialHandle] = useState('');
  const [socialUrl, setSocialUrl] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedClaim, setSubmittedClaim] = useState(null);

  // Fresh critic creation form
  const [freshName, setFreshName] = useState('');
  const [freshPublication, setFreshPublication] = useState('');
  const [freshTitle, setFreshTitle] = useState('Film Critic & Cultural Writer');
  const [freshBeats, setFreshBeats] = useState(['Nollywood Cinema']);
  const [freshBio, setFreshBio] = useState('');
  const [freshInstagram, setFreshInstagram] = useState('');
  const [creatingFresh, setCreatingFresh] = useState(false);
  const [existingCritic, setExistingCritic] = useState(null);
  const [checkingExisting, setCheckingExisting] = useState(true);

  useEffect(() => {
    document.title = 'Critic Studio Onboarding | MuviDB';
    const target = params.get('critic');
    if (target) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(target);
      supabase
        .from('critics')
        .select('*')
        .eq(isUuid ? 'id' : 'slug', target)
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (data) setSelectedCritic(data);
        });
    }
  }, [params]);

  useEffect(() => {
    setFlowMode(params.get('mode') === 'create' ? 'create' : 'find');
  }, [params]);

  useEffect(() => {
    if (!freshName && user?.name) setFreshName(user.name);
  }, [user?.name, freshName]);

  useEffect(() => {
    if (!user?.id) {
      setCheckingExisting(false);
      return;
    }
    let active = true;
    setCheckingExisting(true);
    (async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/critic-studio?action=get-my-critic', { headers });
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (data?.critic) setExistingCritic(data.critic);
        if (data?.claim && data.claim.status === 'pending') {
          setSubmittedClaim(data.claim);
        }
      } catch {}
      finally {
        if (active) setCheckingExisting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (flowMode !== 'find' || selectedCritic) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabase
          .from('critics')
          .select('*')
          .or(`name.ilike.%${q}%,publication.ilike.%${q}%,handle.ilike.%${q}%`)
          .order('name', { ascending: true })
          .limit(10);
        if (error) throw error;
        if (!cancelled) setResults(data || []);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, flowMode, selectedCritic]);

  const switchMode = (nextMode, prefill = '') => {
    if (prefill) setFreshName(prefill.trim());
    setSelectedCritic(null);
    setFlowMode(nextMode);
    const next = new URLSearchParams(params);
    if (nextMode === 'create') next.set('mode', 'create');
    else next.delete('mode');
    setSearchParams(next, { replace: true });
  };

  const toggleBeat = (beat) => {
    setFreshBeats((prev) =>
      prev.includes(beat) ? prev.filter((b) => b !== beat) : [...prev, beat]
    );
  };

  const handleCreateFresh = async (e) => {
    e.preventDefault();
    if (freshName.trim().length < 2) {
      toast.error('Please enter your critic or publication name.');
      return;
    }
    setCreatingFresh(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/critic-studio', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create-fresh-critic',
          name: freshName.trim(),
          publication: freshPublication.trim(),
          title: freshTitle.trim(),
          beats: freshBeats,
          bio: freshBio.trim(),
          instagram_url: freshInstagram.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create critic studio.');
      await refreshUserProfile?.();
      toast.success('Welcome to Critic Studio! You can start publishing reviews right away.');
      navigate('/critic-dashboard', { replace: true });
    } catch (err) {
      toast.error(err.message || 'Could not create critic studio.');
    } finally {
      setCreatingFresh(false);
    }
  };

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (!selectedCritic?.id || !socialHandle.trim() || !socialUrl.trim() || !confirmed) return;
    setSubmitting(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/critic-studio', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'submit-critic-claim',
          criticId: selectedCritic.id,
          socialPlatform: platform,
          socialHandle: socialHandle.trim(),
          socialUrl: socialUrl.trim(),
          note: note.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to submit critic claim.');
      setSubmittedClaim(data.claim);
      toast.success('Critic claim submitted! Reach out to @muvidb_ with your verification code.');
    } catch (err) {
      toast.error(err.message || 'Unable to submit critic claim.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingExisting) {
    return (
      <main className="min-h-screen bg-bg px-4 pt-32 pb-20">
        <div className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-10 text-center space-y-3">
          <Icon icon="svg-spinners:ring-resize" width="28" className="mx-auto text-brand" />
          <p className="text-xs text-text-muted">Checking your Critic Studio status...</p>
        </div>
      </main>
    );
  }

  if (existingCritic && !selectedCritic && !submittedClaim) {
    const deskPath = existingCritic.slug ? `/critic/@${existingCritic.slug}` : '/critics';
    return (
      <main className="min-h-screen bg-bg px-4 pt-32 pb-20">
        <section className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-8 text-center md:p-12 space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300 border border-amber-400/30">
            <Icon icon="solar:pen-new-square-bold" width="32" />
          </div>
          <div className="space-y-2">
            <p className="text-[10px] font-black uppercase tracking-[.25em] text-brand">Critic Studio Ready</p>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-text-primary">
              {existingCritic.name}
            </h1>
            <p className="text-sm text-text-muted">
              Your Critic Studio is already active ({existingCritic.tier === 'flagship' ? 'Flagship Critic' : 'Emerging Critic'}). Publish reviews directly or update your Press Shop anytime.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              to="/critic-dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-xs font-black text-white hover:brightness-110 transition"
            >
              <Icon icon="solar:pen-new-square-bold" width="16" />
              <span>Open Critic Studio</span>
            </Link>
            <Link
              to={deskPath}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-6 py-3 text-xs font-bold text-text-primary hover:border-brand/50 transition"
            >
              <span>View Critic Desk</span>
            </Link>
          </div>
          {!existingCritic.is_verified && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setSelectedCritic(existingCritic)}
                className="text-xs font-bold text-brand hover:underline"
              >
                Verify badge with @muvidb_ →
              </button>
            </div>
          )}
        </section>
      </main>
    );
  }

  if (submittedClaim) {
    const claimRef = String(submittedClaim.id).slice(0, 8).toUpperCase();
    const targetName = submittedClaim.critics?.name || selectedCritic?.name || 'my critic profile';
    const targetSlug = submittedClaim.critics?.slug || selectedCritic?.slug || '';
    const profileUrl = targetSlug ? `https://muvidb.com/critics/${targetSlug}` : 'https://muvidb.com/critics';
    const igMessage = `Hi @muvidb_, I just submitted a critic claim for ${targetName} (${profileUrl}).\n\nClaim reference: ${claimRef}\nVerification code: ${submittedClaim.verification_code}`;

    const openInstagramDm = async () => {
      try {
        await navigator.clipboard.writeText(igMessage);
        toast.success('Verification message copied! Paste and send it to @muvidb_.');
      } catch {
        toast('Send your claim reference and verification code to @muvidb_ on Instagram.');
      }
      window.open('https://ig.me/m/muvidb_', '_blank', 'noopener,noreferrer');
    };

    return (
      <main className="min-h-screen bg-bg px-4 pt-32 pb-20">
        <section className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-8 text-center md:p-12">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand/10 text-brand">
            <Icon icon="solar:pen-new-square-bold" width="32" />
          </div>
          <p className="mb-3 text-[10px] font-black uppercase tracking-[.25em] text-brand">Critic Verification</p>
          <h1 className="text-3xl font-black tracking-tight text-text-primary">Verify with @muvidb_</h1>
          <p className="mt-4 text-sm leading-7 text-text-muted">
            Reach out to <span className="font-bold text-text-primary">@muvidb_</span> on Instagram from your listed account with your verification code. Once confirmed, admin will approve your claim and assign your <strong>Flagship</strong> or <strong>Emerging Critic</strong> badge.
          </p>
          <div className="mt-7 rounded-xl border border-border bg-surface-2 p-5 text-left">
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Claim reference</p>
            <p className="mt-1 font-mono text-lg font-black text-text-primary">{claimRef}</p>
            <p className="mt-4 text-[10px] font-bold uppercase tracking-widest text-text-muted">Verification code</p>
            <p className="mt-1 font-mono text-2xl font-black text-brand">{submittedClaim.verification_code}</p>
          </div>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={openInstagramDm}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-xs font-black text-white hover:brightness-110 transition cursor-pointer"
            >
              <Icon icon="mdi:instagram" width="17" />
              <span>Message @muvidb_ on Instagram</span>
            </button>
            <Link
              to="/critic-dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-border bg-surface-2 px-6 py-3 text-xs font-black text-text-primary hover:border-brand/50 transition"
            >
              Go to Critic Studio
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-bg px-4 pt-28 pb-20">
      <section className="mx-auto max-w-3xl">
        <div className="mb-9 text-center">
          <p className="text-[10px] font-black uppercase tracking-[.25em] text-brand">Critic Studio</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight text-text-primary">
            {flowMode === 'create' ? 'Launch your Critic Studio' : 'Claim or launch your Critic page'}
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-text-muted">
            {flowMode === 'create'
              ? 'Publish unfiltered film & theatre reviews directly, showcase your rate card & press shop, and share your editorial Creator Link.'
              : 'Already synced on MuviDB? Claim your critic page to edit & publish reviews directly — or create a fresh Critic Studio if you’re just starting out.'}
          </p>

          {!selectedCritic && (
            <div className="mt-6 inline-flex rounded-xl border border-border bg-surface p-1 gap-1">
              <button
                type="button"
                onClick={() => switchMode('find')}
                className={`rounded-lg px-4 py-2 text-xs font-black transition cursor-pointer ${
                  flowMode === 'find' ? 'bg-brand text-white shadow-sm' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Find synced critic page
              </button>
              <button
                type="button"
                onClick={() => switchMode('create')}
                className={`rounded-lg px-4 py-2 text-xs font-black transition cursor-pointer ${
                  flowMode === 'create' ? 'bg-brand text-white shadow-sm' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Create fresh Critic Studio
              </button>
            </div>
          )}
        </div>

        {flowMode === 'create' && !selectedCritic ? (
          <form onSubmit={handleCreateFresh} className="space-y-5 rounded-2xl border border-border bg-surface p-7 md:p-9">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-xs leading-relaxed text-text-secondary flex items-start gap-3">
              <Icon icon="solar:pen-bold" width="18" className="text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-text-primary">No gatekeeping on your reviews:</strong> You start with an <strong>Emerging Critic</strong> studio immediately — search any movie or play and publish your voice live right away. You can request a verified Flagship or Emerging badge anytime via Instagram.
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-text-primary">Your Name / Critic Handle *</label>
                <input
                  required
                  value={freshName}
                  onChange={(e) => setFreshName(e.target.value)}
                  placeholder="e.g. Chidi Okonkwo"
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-text-primary">Publication / Column / Channel</label>
                <input
                  value={freshPublication}
                  onChange={(e) => setFreshPublication(e.target.value)}
                  placeholder="e.g. Lagos Reel Dispatch / Substack"
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-text-primary">Editorial Title</label>
                <input
                  value={freshTitle}
                  onChange={(e) => setFreshTitle(e.target.value)}
                  placeholder="e.g. Film Critic & Essayist"
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-text-primary">Instagram / Social Link (optional)</label>
                <input
                  type="url"
                  value={freshInstagram}
                  onChange={(e) => setFreshInstagram(e.target.value)}
                  placeholder="https://instagram.com/yourhandle"
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-text-primary block mb-2">Coverage Beats</label>
              <div className="flex flex-wrap gap-2">
                {BEAT_OPTIONS.map((beat) => {
                  const active = freshBeats.includes(beat);
                  return (
                    <button
                      key={beat}
                      type="button"
                      onClick={() => toggleBeat(beat)}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
                        active ? 'bg-brand/15 border-brand text-brand' : 'bg-surface-2 border-border text-text-muted'
                      }`}
                    >
                      {active ? '✓ ' : ''}{beat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-text-primary">Short Editorial Bio (optional)</label>
              <textarea
                rows={3}
                value={freshBio}
                onChange={(e) => setFreshBio(e.target.value)}
                placeholder="Share your perspective on Nollywood, cinema, or theatre..."
                className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
              />
            </div>

            <button
              type="submit"
              disabled={creatingFresh}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand py-4 text-xs font-black text-white hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
            >
              <Icon icon={creatingFresh ? 'solar:spinner-linear' : 'solar:pen-new-square-bold'} width="16" className={creatingFresh ? 'animate-spin' : ''} />
              <span>{creatingFresh ? 'Creating Critic Studio…' : 'Launch Critic Studio'}</span>
            </button>
          </form>
        ) : !selectedCritic ? (
          <div className="rounded-2xl border border-border bg-surface p-7 space-y-5">
            <div>
              <label htmlFor="critic-search" className="block text-xs font-bold text-text-primary">
                Search your critic name or publication
              </label>
              <div className="relative mt-2.5">
                <input
                  id="critic-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoFocus
                  placeholder="e.g. Afrocritik, In Nollywood, Oris Aigbokhaevbolo…"
                  className="w-full rounded-xl border border-border bg-surface-2 px-5 py-4 pr-14 text-sm text-text-primary outline-none focus:border-brand"
                />
                {searching && (
                  <Icon icon="solar:spinner-linear" width="22" className="absolute right-5 top-1/2 -translate-y-1/2 animate-spin text-brand" />
                )}
              </div>
            </div>

            {searching && (
              <div className="space-y-3">
                <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 py-2.5 text-xs font-bold text-text-secondary">
                  <Icon icon="solar:spinner-linear" width="16" className="animate-spin text-brand" />
                  <span>Searching MuviDB critics…</span>
                </div>
              </div>
            )}

            {!searching && results.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {results.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCritic(c)}
                    disabled={Boolean(c.claimed_by)}
                    className="flex items-center gap-3.5 rounded-xl border border-border p-4 text-left hover:border-brand transition disabled:opacity-50 cursor-pointer"
                  >
                    <img
                      src={c.avatar_url || '/images/person-placeholder.png'}
                      alt={c.name}
                      className="h-12 w-12 rounded-xl object-cover shrink-0 bg-surface-2"
                    />
                    <div className="min-w-0">
                      <strong className="block text-sm text-text-primary truncate">{c.name}</strong>
                      <small className="block text-xs text-text-muted truncate">{c.publication || c.title || 'Film Critic'}</small>
                      {c.claimed_by && <span className="text-[10px] font-bold text-amber-500">Already claimed</span>}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {!searching && query.trim().length >= 2 && results.length === 0 && (
              <div className="rounded-2xl border border-brand/25 bg-brand/5 p-6 text-center space-y-3">
                <h3 className="text-base font-black text-text-primary">
                  Oops, don’t worry — we haven’t listed your publication yet!
                </h3>
                <p className="text-xs text-text-muted max-w-md mx-auto">
                  Start your own Emerging Critic studio right now — publish reviews immediately and set up your press &amp; services shop.
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('create', query.trim())}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-black text-white hover:brightness-110 transition cursor-pointer"
                >
                  <Icon icon="solar:user-plus-bold" width="15" />
                  <span>Create Fresh Critic Studio</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitClaim} className="space-y-6 rounded-2xl border border-border bg-surface p-7 md:p-9">
            <div className="flex items-center gap-4 border-b border-border pb-6">
              <img
                src={selectedCritic.avatar_url || '/images/person-placeholder.png'}
                alt=""
                className="h-16 w-16 rounded-2xl object-cover bg-surface-2"
              />
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-text-muted">Claiming Critic Page</p>
                <h2 className="mt-1 text-2xl font-black text-text-primary">{selectedCritic.name}</h2>
                {selectedCritic.publication && <p className="text-xs text-text-muted">{selectedCritic.publication}</p>}
              </div>
              <button type="button" onClick={() => setSelectedCritic(null)} className="ml-auto text-xs font-bold text-brand">
                Change
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-text-primary">Platform</label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary"
                >
                  {SOCIALS.map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-text-primary">@Handle *</label>
                <input
                  required
                  value={socialHandle}
                  onChange={(e) => setSocialHandle(e.target.value)}
                  placeholder="@yourpublication"
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-text-primary">Official Social / Publication Profile URL *</label>
              <input
                type="url"
                required
                value={socialUrl}
                onChange={(e) => setSocialUrl(e.target.value)}
                placeholder="https://instagram.com/yourhandle"
                className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-text-primary">Links / Credentials for Flagship vs Emerging review (optional)</label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Share your publication URL, YouTube channel, or press accreditation so admin can assign your Flagship or Emerging badge..."
                className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary"
              />
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-border bg-surface-2 p-4 text-xs leading-6 text-text-muted">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                required
                className="mt-1 accent-brand"
              />
              <span>I confirm that I run or officially represent this critic / publication profile and control the social account above.</span>
            </label>

            <button
              type="submit"
              disabled={submitting || !confirmed}
              className="w-full rounded-xl bg-brand py-4 text-xs font-black text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Submitting…' : 'Submit Critic Claim & Get Verification Code'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
