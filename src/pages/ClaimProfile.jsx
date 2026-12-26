import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { searchPeopleByName } from '../lib/peopleSearch';
import { authHeaders } from '../lib/apiAuth';

const SOCIALS = [
  ['instagram', 'Instagram', 'instagram_url'],
  ['x', 'X / Twitter', 'twitter_url'],
  ['tiktok', 'TikTok', 'tiktok_url'],
  ['facebook', 'Facebook', 'facebook_url'],
  ['youtube', 'YouTube', 'youtube_handle'],
];

const CRAFTS = [
  'Acting',
  'Directing',
  'Producing',
  'Writing',
  'Cinematography',
  'Editing',
  'Production Design',
  'Costume & Makeup',
  'Sound & Music',
  'Theatre & Stage',
];

function handleFromUrl(value = '') {
  const clean = String(value).replace(/\/$/, '');
  return clean.startsWith('@') ? clean : `@${clean.split('/').filter(Boolean).pop() || ''}`;
}

export default function ClaimProfile() {
  const { user, updateUserProfile, refreshUserProfile } = useAuth();
  const navigate = useNavigate();
  const [params, setSearchParams] = useSearchParams();
  const [flowMode, setFlowMode] = useState(() => (params.get('mode') === 'create' ? 'create' : 'find'));
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchMode, setSearchMode] = useState('name');
  const [filmResults, setFilmResults] = useState([]);
  const [selectedFilm, setSelectedFilm] = useState(null);
  const [searching, setSearching] = useState(false);
  const [filmCreditsLoading, setFilmCreditsLoading] = useState(false);
  const [person, setPerson] = useState(null);
  const [platform, setPlatform] = useState('');
  const [socialUrl, setSocialUrl] = useState('');
  const [socialHandle, setSocialHandle] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);

  // Fresh profile creation state
  const [freshName, setFreshName] = useState('');
  const [freshDepartment, setFreshDepartment] = useState('Acting');
  const [freshNationality, setFreshNationality] = useState('Nigerian');
  const [freshBio, setFreshBio] = useState('');
  const [freshSocialPlatform, setFreshSocialPlatform] = useState('instagram');
  const [freshSocialUrl, setFreshSocialUrl] = useState('');
  const [freshCreating, setFreshCreating] = useState(false);

  useEffect(() => {
    setFlowMode(params.get('mode') === 'create' ? 'create' : 'find');
  }, [params]);

  useEffect(() => {
    if (!freshName && user?.name) setFreshName(user.name);
  }, [user?.name, freshName]);

  const switchToCreate = (prefillName = '') => {
    if (prefillName && typeof prefillName === 'string') {
      setFreshName(prefillName.trim());
    }
    setPerson(null);
    setFlowMode('create');
    const next = new URLSearchParams(params);
    next.set('mode', 'create');
    setSearchParams(next, { replace: true });
  };

  const switchToFind = () => {
    setFlowMode('find');
    const next = new URLSearchParams(params);
    next.delete('mode');
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    document.title = 'Claim actor profile | MuviDB';
    const target = params.get('person');
    if (!target) return;
    const clean = target.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(clean);
    const request = isUuid
      ? supabase.from('people').select('*').eq('id', clean).limit(1).maybeSingle()
      : supabase.from('people').select('*').ilike('slug', clean.replace(/[\\%_]/g, '\\$&')).limit(1).maybeSingle();
    request.then(({ data }) => data && setPerson(data));
  }, [params]);

  useEffect(() => {
    if (!user?.id) return;
    supabase.from('profile_claims')
      .select('id,status,verification_status,verification_code,people(name,slug)')
      .eq('user_id', user.id).in('status', ['pending', 'approved'])
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => data && setSubmitted(data));
  }, [user?.id]);

  useEffect(() => {
    if (query.trim().length < 2 || person || selectedFilm) {
      setSearching(false);
      if (!selectedFilm) { setResults([]); setFilmResults([]); }
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        if (searchMode === 'name') {
          const rows = await searchPeopleByName(query.trim(), { limit: 8, select: '*' });
          if (!cancelled) {
            setResults(rows || []);
            setFilmResults([]);
          }
        } else {
          const { data, error } = await supabase.from('films').select('id,title,year,poster_url').ilike('title', `%${query.trim()}%`).order('year', { ascending: false }).limit(8);
          if (error) throw error;
          if (!cancelled) {
            setFilmResults(data || []);
            setResults([]);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setResults([]);
          setFilmResults([]);
          toast.error('Search could not be completed. Please try again.');
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, person, searchMode, selectedFilm]);

  const chooseFilm = async (film) => {
    setSelectedFilm(film);
    setFilmResults([]);
    setResults([]);
    setFilmCreditsLoading(true);
    try {
      const response = await fetch(`/api/content?resource=film-credits&filmId=${encodeURIComponent(film.id)}`);
      if (!response.ok) throw new Error('Unable to load film credits');
      const body = await response.json();
      const seen = new Set();
      setResults((body.credits || []).map((credit) => credit.people).filter((row) => {
        if (!row?.id || seen.has(row.id)) return false;
        seen.add(row.id);
        return true;
      }));
    } catch (error) {
      setResults([]);
      toast.error('The cast and crew could not be loaded. Please try again.');
    } finally {
      setFilmCreditsLoading(false);
    }
  };

  const knownSocials = useMemo(() => {
    if (!person) return [];
    return SOCIALS.map(([value, label, key]) => ({ value, label, url: person[key] }))
      .filter((item) => item.url);
  }, [person]);

  const chooseSocial = (item) => {
    setPlatform(item.value);
    setSocialUrl(item.url.startsWith('@') ? `https://youtube.com/${item.url}` : item.url);
    setSocialHandle(handleFromUrl(item.url));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!user?.id || !person?.id || !platform || !socialHandle.trim() || !socialUrl.trim() || !confirmed) return;
    setSubmitting(true);
    let data = null;
    let error = null;
    try {
      const response = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          action: 'submit-claim',
          personId: person.id,
          socialPlatform: platform,
          socialHandle: socialHandle.trim(),
          socialUrl: socialUrl.trim(),
          note: note.trim() || null,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) error = new Error(body.error || 'Unable to submit profile claim');
      else data = body.claim;
    } catch (requestError) {
      error = requestError;
    }
    setSubmitting(false);
    if (error) return toast.error(error.message.includes('policy') ? 'This profile cannot be claimed with the supplied details.' : error.message);
    setSubmitted(data);
    if (user.role !== 'professional') {
      await updateUserProfile({
        role: 'professional',
        account_intent: 'professional',
        professional_roles: [...new Set([...(user.professional_roles || []), 'actor'])],
        onboarded: true,
      }).catch((profileError) => console.warn('Claim submitted; professional session refresh is pending:', profileError));
    }
  };

  const createFreshProfile = async (event) => {
    event.preventDefault();
    const cleanName = freshName.trim();
    if (cleanName.length < 2) {
      toast.error('Please enter your professional name.');
      return;
    }
    setFreshCreating(true);
    try {
      const response = await fetch('/api/actor-claims', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          action: 'create-fresh-profile',
          name: cleanName,
          department: freshDepartment,
          nationality: freshNationality.trim(),
          bio: freshBio.trim(),
          socialPlatform: freshSocialUrl.trim() ? freshSocialPlatform : '',
          socialUrl: freshSocialUrl.trim(),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error || 'Could not create your profile.');
      }
      await refreshUserProfile?.();
      toast.success(`Welcome superstar! Your profile for ${body.person?.name || cleanName} is ready.`);
      navigate('/pro-dashboard?welcome=1', { replace: true });
    } catch (err) {
      toast.error(err.message || 'Could not create your profile.');
    } finally {
      setFreshCreating(false);
    }
  };

  if (submitted) {
    const claimRef = String(submitted.id).slice(0, 8).toUpperCase();
    const targetName = submitted.people?.name || person?.name || 'my profile';
    const targetSlug = submitted.people?.slug || person?.slug || '';
    const profileUrl = targetSlug ? `https://muvidb.com/people/${targetSlug}` : 'https://muvidb.com';
    const isApproved = submitted.status === 'approved';

    if (isApproved) {
      return (
        <main className="min-h-screen bg-bg px-4 pt-32 pb-20">
          <section className="mx-auto max-w-xl rounded-2xl border border-emerald-500/30 bg-surface p-8 text-center md:p-12">
            <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <Icon icon="solar:verified-check-bold" width="34" />
            </div>
            <p className="mb-3 text-[10px] font-black uppercase tracking-[.25em] text-emerald-400">Claim approved</p>
            <h1 className="text-3xl font-black tracking-tight text-text-primary">Welcome to MuviDB Pro</h1>
            <p className="mt-5 text-sm leading-7 text-text-muted">
              Your claim for <span className="font-bold text-text-primary">{targetName}</span> is approved and verified. You can now manage your bio, photos, filmography, awards, and representation directly from your Pro Dashboard.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to="/pro-dashboard"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-xs font-black text-white hover:brightness-110 transition active:scale-95"
              >
                <Icon icon="solar:widget-4-bold" width="17" />
                <span>Open Pro Dashboard</span>
              </Link>
              {targetSlug && (
                <Link
                  to={`/people/${targetSlug}`}
                  className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-border bg-surface-2 px-6 py-3 text-xs font-black text-text-primary hover:border-brand/50 transition"
                >
                  View Public Profile
                </Link>
              )}
            </div>
          </section>
        </main>
      );
    }

    const igMessage = `Hi @muvidb_, I just submitted a claim for ${targetName} (${profileUrl}).\n\nClaim reference: ${claimRef}\nVerification code: ${submitted.verification_code}`;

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
            <Icon icon="solar:chat-round-check-bold" width="32" />
          </div>
          <p className="mb-3 text-[10px] font-black uppercase tracking-[.25em] text-brand">Claim received</p>
          <h1 className="text-3xl font-black tracking-tight text-text-primary">We’ll contact the social account</h1>
          <p className="mt-5 text-sm leading-7 text-text-muted">
            MuviDB will contact the social account in this claim from an official MuviDB account, or you can message <span className="font-bold text-text-primary">@muvidb_</span> on Instagram now with your code.
          </p>
          <div className="mt-7 rounded-xl border border-border bg-surface-2 p-5 text-left">
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Claim reference</p>
            <p className="mt-1 font-mono text-lg font-black text-text-primary">{claimRef}</p>
            <p className="mt-4 text-[10px] font-bold uppercase tracking-widest text-text-muted">Verification code</p>
            <p className="mt-1 font-mono text-2xl font-black text-brand">{submitted.verification_code}</p>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={openInstagramDm}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-xs font-black text-white hover:brightness-110 transition active:scale-95 cursor-pointer"
            >
              <Icon icon="mdi:instagram" width="17" />
              <span>Message @muvidb_ on Instagram</span>
            </button>
            <Link
              to="/pro-dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-border bg-surface-2 px-6 py-3 text-xs font-black text-text-primary hover:border-brand/50 transition"
            >
              Track claim
            </Link>
          </div>
          <p className="mt-3 text-[11px] text-text-muted">
            Clicking &ldquo;Message @muvidb_&rdquo; copies your verification message + profile link automatically — just paste and send in Instagram.
          </p>
          <p className="mt-4 text-xs leading-6 text-text-muted">We will never ask for your password, login code, payment, or government ID.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-bg px-4 pt-28 pb-20">
      <section className="mx-auto max-w-3xl">
        <div className="mb-9 text-center">
          <p className="text-[10px] font-black uppercase tracking-[.25em] text-brand">Talent &amp; Pro Onboarding</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight text-text-primary">
            {flowMode === 'create' ? 'Create your fresh profile' : 'Claim or create your profile'}
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-text-muted">
            {flowMode === 'create'
              ? 'New to MuviDB or building your credits? Set up your profile to access Pro Studio, Casting Specs, and your Creator Link.'
              : 'Search for your existing MuviDB record to claim it, or start a fresh profile if we haven’t documented your work yet.'}
          </p>

          {!person && (
            <div className="mt-6 inline-flex rounded-xl border border-border bg-surface p-1 gap-1">
              <button
                type="button"
                onClick={switchToFind}
                className={`rounded-lg px-4 py-2 text-xs font-black transition ${
                  flowMode === 'find' ? 'bg-brand text-white shadow-sm' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Find my profile
              </button>
              <button
                type="button"
                onClick={() => switchToCreate()}
                className={`rounded-lg px-4 py-2 text-xs font-black transition ${
                  flowMode === 'create' ? 'bg-brand text-white shadow-sm' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Create fresh profile
              </button>
            </div>
          )}
        </div>

        {flowMode === 'create' && !person ? (
          <form onSubmit={createFreshProfile} className="space-y-5 rounded-2xl border border-border bg-surface p-7 md:p-9">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-text-secondary flex items-start gap-3">
              <Icon icon="solar:info-circle-bold" width="18" className="text-amber-500 shrink-0 mt-0.5" />
              <div>
                <strong className="text-text-primary">Quick check before you start:</strong> If you already appear in a film on MuviDB,{' '}
                <button type="button" onClick={switchToFind} className="font-bold text-brand underline cursor-pointer">
                  search for your existing profile first
                </button>
                . If we later discover an existing profile for you, we’ll automatically merge it with this new one so all your credits stay together.
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="fresh-name" className="text-xs font-bold text-text-primary">Professional / Stage Name *</label>
                <input
                  id="fresh-name"
                  required
                  value={freshName}
                  onChange={(e) => setFreshName(e.target.value)}
                  placeholder="e.g. Tunde Adebayo"
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                />
              </div>
              <div>
                <label htmlFor="fresh-dept" className="text-xs font-bold text-text-primary">Primary Craft *</label>
                <select
                  id="fresh-dept"
                  value={freshDepartment}
                  onChange={(e) => setFreshDepartment(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                >
                  {CRAFTS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="fresh-nationality" className="text-xs font-bold text-text-primary">Nationality / Base Location</label>
              <input
                id="fresh-nationality"
                value={freshNationality}
                onChange={(e) => setFreshNationality(e.target.value)}
                placeholder="e.g. Nigerian · Lagos"
                className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="fresh-social-platform" className="text-xs font-bold text-text-primary">Social Platform (optional)</label>
                <select
                  id="fresh-social-platform"
                  value={freshSocialPlatform}
                  onChange={(e) => setFreshSocialPlatform(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                >
                  {SOCIALS.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="fresh-social-url" className="text-xs font-bold text-text-primary">Social Profile Link (optional)</label>
                <input
                  id="fresh-social-url"
                  type="url"
                  value={freshSocialUrl}
                  onChange={(e) => setFreshSocialUrl(e.target.value)}
                  placeholder="https://instagram.com/yourhandle"
                  className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
                />
              </div>
            </div>

            <div>
              <label htmlFor="fresh-bio" className="text-xs font-bold text-text-primary">Short Bio (optional)</label>
              <textarea
                id="fresh-bio"
                rows={3}
                value={freshBio}
                onChange={(e) => setFreshBio(e.target.value)}
                placeholder="Tell casting directors and producers about your training, range, and availability..."
                className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary outline-none focus:border-brand"
              />
            </div>

            <button
              type="submit"
              disabled={freshCreating}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand py-4 text-xs font-black text-white hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
            >
              {freshCreating ? (
                <>
                  <Icon icon="solar:spinner-linear" width="16" className="animate-spin" />
                  <span>Creating your workspace…</span>
                </>
              ) : (
                <>
                  <Icon icon="solar:user-plus-bold" width="16" />
                  <span>Create Profile &amp; Enter Pro Studio</span>
                </>
              )}
            </button>
          </form>
        ) : !person ? (
          <div className="rounded-2xl border border-border bg-surface p-7">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-1.5">
              <button type="button" onClick={() => { setSearchMode('name'); setSelectedFilm(null); setQuery(''); setResults([]); }} className={`rounded-lg py-3 text-xs font-black ${searchMode === 'name' ? 'bg-brand text-white' : 'text-text-muted'}`}>Search my name</button>
              <button type="button" onClick={() => { setSearchMode('film'); setSelectedFilm(null); setQuery(''); setResults([]); }} className={`rounded-lg py-3 text-xs font-black ${searchMode === 'film' ? 'bg-brand text-white' : 'text-text-muted'}`}>Find me through a film</button>
            </div>
            <label htmlFor="claim-person-search" className="mt-6 block text-xs font-bold text-text-primary">{searchMode === 'name' ? 'Search your professional name' : selectedFilm ? `Choose yourself from ${selectedFilm.title}` : 'Search for a film you worked on'}</label>
            {!selectedFilm && <div className="relative mt-3"><input id="claim-person-search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus placeholder={searchMode === 'name' ? 'Start typing your name…' : 'Start typing a film title…'} aria-describedby="claim-search-status" className="w-full rounded-xl border border-border bg-surface-2 px-5 py-4 pr-14 text-sm text-text-primary outline-none focus:border-brand" />{searching && <Icon icon="solar:spinner-linear" width="22" className="absolute right-5 top-1/2 -translate-y-1/2 animate-spin text-brand" />}</div>}
            <div id="claim-search-status" role="status" aria-live="polite" className="sr-only">{searching ? (searchMode === 'name' ? 'Searching professional profiles' : 'Searching films') : ''}</div>
            {selectedFilm && <div className="mt-3 flex items-center gap-3 rounded-xl border border-brand bg-brand/5 p-4"><img src={selectedFilm.poster_url || '/images/film-placeholder.webp'} alt="" className="h-14 w-10 rounded object-cover" /><div><strong className="text-sm text-text-primary">{selectedFilm.title}</strong><p className="text-xs text-text-muted">{filmCreditsLoading ? 'Loading cast and crew…' : (selectedFilm.year || 'Year unknown')}</p></div><button type="button" disabled={filmCreditsLoading} onClick={() => { setSelectedFilm(null); setResults([]); setQuery(''); }} className="ml-auto text-xs font-bold text-brand disabled:opacity-50">Change film</button></div>}
            {searching && (
              <div className="mt-5 space-y-4">
                <div className="flex items-center justify-center gap-2.5 rounded-xl border border-border bg-surface-2/80 py-3 px-4 text-xs font-bold text-text-secondary">
                  <Icon icon="solar:spinner-linear" width="18" className="animate-spin text-brand shrink-0" />
                  <span>
                    {searchMode === 'name'
                      ? `Searching MuviDB archive for "${query.trim()}"…`
                      : `Searching films matching "${query.trim()}"…`}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
                  {[0, 1, 2, 3].map((item) => (
                    <div key={item} className="flex animate-pulse items-center gap-4 rounded-xl border border-border p-4">
                      <div className="h-14 w-12 rounded-xl bg-surface-2" />
                      <div className="flex-1">
                        <div className="h-3 w-2/3 rounded bg-surface-2" />
                        <div className="mt-2 h-2.5 w-1/3 rounded bg-surface-2" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {!searching && filmResults.length > 0 && <div className="mt-5 grid gap-3 sm:grid-cols-2">{filmResults.map((film) => <button type="button" key={film.id} onClick={() => chooseFilm(film)} className="flex items-center gap-4 rounded-xl border border-border p-4 text-left hover:border-brand"><img src={film.poster_url || '/images/film-placeholder.webp'} alt="" className="h-14 w-10 rounded object-cover" /><span><strong className="block text-sm text-text-primary">{film.title}</strong><small className="text-text-muted">{film.year || 'Year unknown'}</small></span></button>)}</div>}
            {filmCreditsLoading && <div className="mt-5 flex items-center justify-center gap-3 rounded-xl border border-border bg-surface-2 p-8 text-sm font-bold text-text-muted" role="status"><Icon icon="solar:spinner-linear" width="22" className="animate-spin text-brand" />Loading cast and crew…</div>}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {!searching && !filmCreditsLoading && results.map((row) => (
                <button key={row.id} onClick={() => setPerson(row)} className="flex items-center gap-4 rounded-xl border border-border p-4 text-left hover:border-brand">
                  <img src={row.photo_url || '/images/person-placeholder.png'} alt="" className="h-14 w-14 rounded-xl object-cover" />
                  <span><strong className="block text-sm text-text-primary">{row.name}</strong><small className="text-text-muted">{row.known_for_department || 'Film professional'}</small></span>
                </button>
              ))}
            </div>

            {/* Sweet empty state when no matching profile or film is found */}
            {!searching && !filmCreditsLoading && (
              (searchMode === 'name' && query.trim().length >= 2 && results.length === 0) ||
              (searchMode === 'film' && !selectedFilm && query.trim().length >= 2 && filmResults.length === 0) ||
              (selectedFilm && results.length === 0)
            ) && (
              <div className="mt-5 rounded-2xl border border-brand/25 bg-gradient-to-br from-brand/10 via-surface-2 to-surface-2 p-6 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand/15 text-brand">
                  <Icon icon="solar:star-shine-bold" width="24" />
                </div>
                <h3 className="text-base font-black text-text-primary">
                  Oops, don’t worry superstar — we might have missed your profile!
                </h3>
                <p className="text-xs leading-relaxed text-text-muted max-w-md mx-auto">
                  {selectedFilm
                    ? `No cast or crew records matched on "${selectedFilm.title}" yet. You can try searching your name or start a fresh profile right away.`
                    : `We couldn’t find "${query.trim()}" in our archive yet. Create a fresh profile to unlock your Pro workspace, Casting Specs, and Creator Link — and if we ever spot an older record for you, we’ll merge it seamlessly.`}
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => switchToCreate(searchMode === 'name' ? query.trim() : '')}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-black text-white hover:brightness-110 transition cursor-pointer"
                  >
                    <Icon icon="solar:user-plus-bold" width="15" />
                    <span>Create Fresh Profile</span>
                  </button>
                  {selectedFilm && (
                    <button
                      type="button"
                      onClick={() => { setSearchMode('name'); setSelectedFilm(null); setQuery(''); setResults([]); }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-bold text-text-primary hover:border-brand/50 transition cursor-pointer"
                    >
                      Search my name instead
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Subtle create-fresh option even when results exist */}
            {!searching && !filmCreditsLoading && (results.length > 0 || filmResults.length > 0) && (
              <div className="mt-5 pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-text-muted">
                <span>None of these are you? New talents can start fresh (we’ll merge if a duplicate turns up).</span>
                <button
                  type="button"
                  onClick={() => switchToCreate(searchMode === 'name' ? query.trim() : '')}
                  className="font-bold text-brand hover:underline shrink-0 cursor-pointer"
                >
                  Create fresh profile →
                </button>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-6 rounded-2xl border border-border bg-surface p-7 md:p-9">
            <div className="flex items-center gap-4 border-b border-border pb-6">
              <img src={person.photo_url || '/images/person-placeholder.png'} alt="" className="h-20 w-20 rounded-2xl object-cover" />
              <div><p className="text-xs font-bold uppercase tracking-widest text-text-muted">Claiming</p><h2 className="mt-1 text-2xl font-black text-text-primary">{person.name}</h2></div>
              <button type="button" onClick={() => setPerson(null)} className="ml-auto text-xs font-bold text-brand">Change</button>
            </div>

            <div>
              <label className="text-xs font-bold text-text-primary">Where should MuviDB contact you?</label>
              {knownSocials.length > 0 && <div className="mt-3 grid gap-3 sm:grid-cols-2">{knownSocials.map((item) => <button type="button" key={item.value} onClick={() => chooseSocial(item)} className={`rounded-xl border p-4 text-left ${platform === item.value ? 'border-brand bg-brand/5' : 'border-border'}`}><strong className="block text-sm text-text-primary">{item.label}</strong><span className="mt-1 block truncate text-xs text-text-muted">{item.url}</span></button>)}</div>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="claim-social-platform" className="text-xs font-bold text-text-primary">Platform</label><select id="claim-social-platform" value={platform} onChange={(e) => setPlatform(e.target.value)} required className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary"><option value="">Select platform</option>{SOCIALS.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></div>
              <div><label htmlFor="claim-social-handle" className="text-xs font-bold text-text-primary">@Handle</label><input id="claim-social-handle" value={socialHandle} onChange={(e) => setSocialHandle(e.target.value)} required placeholder="@yourhandle" className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary" /></div>
            </div>
            <div><label htmlFor="claim-social-url" className="text-xs font-bold text-text-primary">Full social profile URL</label><input id="claim-social-url" type="url" value={socialUrl} onChange={(e) => setSocialUrl(e.target.value)} required placeholder="https://instagram.com/yourhandle" className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary" /></div>
            <div><label htmlFor="claim-context" className="text-xs font-bold text-text-primary">Additional context <span className="font-normal text-text-muted">(optional)</span></label><textarea id="claim-context" value={note} onChange={(e) => setNote(e.target.value)} rows="3" placeholder="Anything that will help the reviewer confirm this account…" className="mt-2 w-full rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-primary" /></div>
            <label className="flex items-start gap-3 rounded-xl border border-border bg-surface-2 p-4 text-xs leading-6 text-text-muted"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} required className="mt-1 accent-brand" /><span>I confirm that I am the person represented by this profile and that I control the social account above.</span></label>
            <button disabled={submitting || !confirmed} className="w-full rounded-xl bg-brand py-4 text-xs font-black text-white disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit profile claim'}</button>
            <button type="button" onClick={() => navigate(-1)} className="w-full text-xs font-bold text-text-muted">Cancel</button>
          </form>
        )}
      </section>
    </main>
  );
}
