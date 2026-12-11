import { useEffect, useRef, useState } from 'react';
import { Link, useLoaderData, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import EntitySearchSelect from '../../components/marketplace/EntitySearchSelect';
import { getOpportunityPoster } from '../../lib/opportunityImage';
import { supabase } from '../../lib/supabase';
import CastingAlertsFollowModal from '../../components/marketplace/CastingAlertsFollowModal';
import { validateEmail, validateNumericRange, validateUrl } from '../../lib/formValidation';

const CATEGORIES = [
  { value: 'casting_call', label: 'Casting Call (Actors / Talent)', mode: 'casting', discipline: 'acting' },
  { value: 'crew_job', label: 'Crew Job (Writer, Sound, Camera, Edit...)', mode: 'crew', discipline: 'crew' },
  { value: 'commercial', label: 'Commercial / Brand Shoot', mode: 'casting', discipline: 'mixed' },
  { value: 'voice_over', label: 'Voice-Over / Dubbing', mode: 'casting', discipline: 'acting' },
  { value: 'theatre', label: 'Stage & Theatre Audition', mode: 'casting', discipline: 'acting' },
  { value: 'collaboration', label: 'Creative Collaboration', mode: 'crew', discipline: 'mixed' },
  { value: 'workshop', label: 'Training / Workshop / Bootcamp', mode: 'program', discipline: 'training' },
  { value: 'fellowship', label: 'Fellowship / Residency', mode: 'program', discipline: 'grant' },
  { value: 'grant', label: 'Film Grant / Funding', mode: 'program', discipline: 'grant' },
  { value: 'festival', label: 'Film Festival Submission', mode: 'program', discipline: 'festival' },
];

const CREW_DEPARTMENTS = [
  'writing',
  'directing',
  'producing',
  'camera',
  'sound',
  'lighting',
  'editing',
  'art',
  'hair_makeup',
  'wardrobe',
  'vfx',
  'production',
  'other',
];

function getCategoryMeta(cat) {
  return CATEGORIES.find((c) => c.value === cat) || CATEGORIES[0];
}

export default function OpportunitiesDirectory() {
  const { user } = useAuth();
  const loaderData = useLoaderData();
  const seeded = !!loaderData?.seeded;
  const [searchParams, setSearchParams] = useSearchParams();
  const [opportunities, setOpportunities] = useState(loaderData?.opportunities ?? []);
  const [loading, setLoading] = useState(!seeded);
  const skipInitialFetch = useRef(seeded);

  const [q, setQ] = useState('');
  const [discipline, setDiscipline] = useState('all');
  const [city, setCity] = useState('');
  const [paidOnly, setPaidOnly] = useState(false);

  const [showPostModal, setShowPostModal] = useState(searchParams.get('post') === '1');
  const [submitting, setSubmitting] = useState(false);
  const [showCastingAlertsModal, setShowCastingAlertsModal] = useState(false);
  const [castingSub, setCastingSub] = useState(null);

  const [form, setForm] = useState({
    category: 'casting_call',
    discipline: 'acting',
    title: '',
    company_id: null,
    company_name: '',
    film_id: null,
    production_title: '',
    production_type: 'feature_film',
    recruiter_name: '',
    country: 'Nigeria',
    city: 'Lagos',
    work_arrangement: 'on_location',
    compensation_type: 'paid',
    compensation_min: '',
    compensation_max: '',
    currency: 'NGN',
    compensation_unit: 'project',
    application_deadline: '',
    audition_dates: '',
    production_dates: '',
    application_method: 'muvidb',
    external_apply_url: '',
    apply_email: '',
    involves_minors: false,
    description: '',
    roles: [
      {
        title: '',
        department: 'cast',
        playing_age_min: '',
        playing_age_max: '',
        languagesText: '',
        skillsText: '',
        description: '',
        openings_count: 1,
      },
    ],
  });

  const catMeta = getCategoryMeta(form.category);

  async function loadOpportunities() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (discipline !== 'all') params.set('discipline', discipline);
      if (city.trim()) params.set('city', city.trim());
      if (paidOnly) params.set('paid_only', '1');
      const res = await fetch(`/api/marketplace?resource=opportunities&${params.toString()}`);
      const data = await res.json();
      setOpportunities(data.opportunities || []);
    } catch {
      toast.error('Failed to load opportunities');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    loadOpportunities();
  }, [discipline, paidOnly]);

  useEffect(() => {
    if (!user?.id) {
      setCastingSub(null);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      const token = data?.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/whatsapp?action=casting-subscription', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (active && res.ok) setCastingSub(body.subscription || null);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id]);

  function handleCategoryChange(nextCat) {
    const meta = getCategoryMeta(nextCat);
    const defaultDept = meta.mode === 'crew' ? 'sound' : 'cast';
    setForm((prev) => ({
      ...prev,
      category: nextCat,
      discipline: meta.discipline,
      roles:
        meta.mode === 'program'
          ? []
          : prev.roles.length > 0
            ? prev.roles.map((r) => ({ ...r, department: meta.mode === 'casting' ? 'cast' : r.department === 'cast' ? defaultDept : r.department }))
            : [{ title: '', department: defaultDept, playing_age_min: '', playing_age_max: '', languagesText: '', skillsText: '', description: '', openings_count: 1 }],
    }));
  }

  function addRoleRow() {
    const defaultDept = catMeta.mode === 'crew' ? 'sound' : 'cast';
    setForm((prev) => ({
      ...prev,
      roles: [
        ...prev.roles,
        {
          title: '',
          department: defaultDept,
          playing_age_min: '',
          playing_age_max: '',
          languagesText: '',
          skillsText: '',
          description: '',
          openings_count: 1,
        },
      ],
    }));
  }

  function updateRole(idx, patch) {
    setForm((prev) => ({
      ...prev,
      roles: prev.roles.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    }));
  }

  function removeRole(idx) {
    setForm((prev) => ({
      ...prev,
      roles: prev.roles.filter((_, i) => i !== idx),
    }));
  }

  async function handleCreateOpportunity(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to post an opportunity.');
      return;
    }
    if (String(form.title || '').trim().length < 3) {
      toast.error('Opportunity title must be at least 3 characters.');
      return;
    }
    if (String(form.description || '').trim().length < 10) {
      toast.error('Please add a description (at least 10 characters).');
      return;
    }
    const compErr = validateNumericRange(form.compensation_min, form.compensation_max, {
      label: 'Compensation',
      minAllowed: 0,
    });
    if (compErr) {
      toast.error(compErr);
      return;
    }
    if (form.application_method === 'external_url') {
      const urlErr = validateUrl(form.external_apply_url, { label: 'External application URL', required: true });
      if (urlErr) {
        toast.error(urlErr);
        return;
      }
    }
    if (form.application_method === 'email') {
      const emailErr = validateEmail(form.apply_email, { label: 'Application email', required: true });
      if (emailErr) {
        toast.error(emailErr);
        return;
      }
    }
    for (const r of (form.roles || []).filter((role) => role.title?.trim())) {
      const roleAgeErr = validateNumericRange(r.playing_age_min, r.playing_age_max, {
        label: `Playing age for "${r.title.trim()}"`,
        minAllowed: 1,
        maxAllowed: 100,
      });
      if (roleAgeErr) {
        toast.error(roleAgeErr);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        roles: (form.roles || [])
          .filter((r) => r.title?.trim())
          .map((r) => ({
            title: r.title.trim(),
            department: r.department,
            description: r.description || null,
            playing_age_min: r.playing_age_min ? Number(r.playing_age_min) : null,
            playing_age_max: r.playing_age_max ? Number(r.playing_age_max) : null,
            languages: r.languagesText
              ? r.languagesText.split(',').map((s) => s.trim()).filter(Boolean)
              : [],
            skills: r.skillsText
              ? r.skillsText.split(',').map((s) => s.trim()).filter(Boolean)
              : [],
            openings_count: Math.max(1, Number(r.openings_count) || 1),
          })),
      };
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=opportunities', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not publish opportunity');
      toast.success('Opportunity published!');
      setShowPostModal(false);
      setSearchParams({});
      loadOpportunities();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary overflow-x-clip">
      <PageHeader
        icon="solar:case-minimalistic-bold"
        eyebrow="Marketplace"
        title="Casting & Crew Calls"
        description="Acting roles, screenwriters, sound recordists, cinematographers, editors, grants & fellowships."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowCastingAlertsModal(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
                castingSub?.enabled
                  ? 'border-[#25D366]/50 bg-[#25D366]/10 text-[#25D366] hover:bg-[#25D366]/20'
                  : 'border-border bg-surface text-text-primary hover:border-[#25D366]/50 hover:text-[#25D366]'
              }`}
            >
              <Icon icon="logos:whatsapp-icon" width="15" />
              <span>
                {castingSub?.enabled
                  ? `Following Alerts (${castingSub.categories?.length || 0})`
                  : 'Follow Casting Alerts'}
              </span>
            </button>
            <Link
              to="/workspace/marketplace"
              className="rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-bold text-text-primary hover:bg-surface-2"
            >
              My Workspace
            </Link>
            <Link
              to="/marketplace/opportunities/new"
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:opacity-90"
            >
              <Icon icon="solar:add-circle-bold" width="16" />
              <span>Post Opportunity</span>
            </Link>
          </div>
        }
      />

      <div className="mx-auto max-w-7xl border-x border-border px-4 py-8 sm:px-6 lg:px-8">

        {/* Filters */}
        <div className="mb-6 grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-5">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadOpportunities()}
            placeholder="Search actor, writer, sound..."
            className="sm:col-span-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
          />
          <select
            value={discipline}
            onChange={(e) => setDiscipline(e.target.value)}
            className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
          >
            <option value="all">All Disciplines</option>
            <option value="acting">Acting / Cast</option>
            <option value="crew">Crew (Writer, Sound, DOP...)</option>
            <option value="mixed">Cast &amp; Crew</option>
            <option value="training">Training / Workshop</option>
            <option value="grant">Grant / Fellowship</option>
            <option value="festival">Festival</option>
          </select>
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City (e.g. Lagos)"
            className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary placeholder:text-text-muted"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={paidOnly}
                onChange={(e) => setPaidOnly(e.target.checked)}
                className="accent-brand"
              />
              Paid only
            </label>
            <button
              type="button"
              onClick={loadOpportunities}
              className="rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary hover:bg-white/20"
            >
              Search
            </button>
          </div>
        </div>

        {/* Results */}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-48 rounded-2xl border border-border bg-surface animate-pulse" />
            ))}
          </div>
        ) : opportunities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface/60 p-10 text-center">
            <p className="text-sm text-text-muted">No matching opportunities found.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {opportunities.map((opp) => {
              const compLabel =
                opp.compensation_max || opp.compensation_min
                  ? `Paying up to ${opp.currency || 'NGN'} ${Number(opp.compensation_max || opp.compensation_min).toLocaleString()}`
                  : opp.compensation_type
                  ? String(opp.compensation_type).replace(/_/g, ' ')
                  : 'Compensation TBD';
              const postedDate = opp.published_at || opp.created_at;
              const poster = getOpportunityPoster(opp);

              return (
                <article
                  key={opp.id}
                  className="rounded-2xl border border-border bg-surface p-5 sm:p-6 hover:border-brand/50 transition-all"
                >
                  <div className="grid gap-5 lg:grid-cols-12 items-start">
                    {/* Left Main Column: Mandy / Casting Networks Standard */}
                    <div className="lg:col-span-8 flex flex-col sm:flex-row gap-4 items-start">
                      {poster.src && (
                        <Link
                          to={`/marketplace/opportunities/${opp.slug}`}
                          className={`w-full h-44 sm:w-28 sm:h-36 rounded-xl overflow-hidden border border-border shrink-0 ${
                            poster.isLogo ? 'bg-surface-2 flex items-center justify-center p-3' : 'bg-surface-2'
                          }`}
                        >
                          <img
                            src={poster.src}
                            alt={opp.title}
                            loading="lazy"
                            className={poster.isLogo ? 'max-h-full max-w-full object-contain' : 'h-full w-full object-cover object-top'}
                          />
                        </Link>
                      )}
                      <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {opp.is_verified && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500">
                            <Icon icon="solar:verified-check-bold" width="12" />
                            Verified
                          </span>
                        )}
                        {opp.application_method === 'walk_in' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-500">
                            Walk-in Audition
                          </span>
                        )}
                        <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-text-muted capitalize">
                          {opp.discipline} · {opp.category.replace(/_/g, ' ')}
                        </span>
                      </div>

                      <div>
                        <Link
                          to={`/marketplace/opportunities/${opp.slug}`}
                          className="font-heading text-lg sm:text-xl font-extrabold text-text-primary hover:text-brand transition-colors"
                        >
                          {opp.title}
                        </Link>
                        <p className="mt-1 text-xs font-medium text-text-muted">
                          <span className="capitalize font-semibold text-text-secondary">{compLabel}</span>
                          {' · '}
                          <span>{[opp.city, opp.country].filter(Boolean).join(', ') || 'Remote / Africa'}</span>
                          {postedDate && (
                            <>
                              {' · '}
                              <span>Posted {new Date(postedDate).toLocaleDateString()}</span>
                            </>
                          )}
                        </p>
                      </div>

                      <p className="text-xs sm:text-sm leading-relaxed text-text-secondary line-clamp-3">
                        {opp.description}
                      </p>

                      {(opp.audition_dates || opp.production_dates || opp.company_name) && (
                        <p className="text-xs text-text-muted">
                          {opp.company_name && <span className="font-semibold text-text-primary">{opp.company_name} · </span>}
                          {opp.audition_dates && <span>Auditions: {opp.audition_dates} </span>}
                          {opp.production_dates && <span>· Shoots: {opp.production_dates}</span>}
                        </p>
                      )}

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-1.5">
                          {opp.production_type && (
                            <span className="rounded-md bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-text-secondary">
                              {opp.production_type}
                            </span>
                          )}
                          {opp.work_arrangement && (
                            <span className="rounded-md bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-text-secondary capitalize">
                              {opp.work_arrangement.replace(/_/g, ' ')}
                            </span>
                          )}
                        </div>

                        <Link
                          to={`/marketplace/opportunities/${opp.slug}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110 transition"
                        >
                          <span>{opp.application_method === 'walk_in' ? 'View Audition Details' : 'View Details & Apply'}</span>
                          <Icon icon="solar:arrow-right-linear" width="14" />
                        </Link>
                      </div>
                      </div>
                    </div>

                    {/* Right Role Breakdown Panel */}
                    <div className="lg:col-span-4 rounded-xl border border-border bg-surface-2 p-3.5 space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                        {opp.roles?.length ? `Open Roles (${opp.roles.length})` : 'Audition / Call'}
                      </p>
                      {opp.roles?.length > 0 ? (
                        <div className="space-y-2">
                          {opp.roles.slice(0, 3).map((r) => (
                            <div key={r.id} className="rounded-lg border border-hairline bg-surface p-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-text-primary">{r.title}</p>
                                <p className="truncate text-[11px] text-text-muted">
                                  {[r.department, r.playing_age_min ? `${r.playing_age_min}–${r.playing_age_max}` : null].filter(Boolean).join(', ') || r.profession || 'Open'}
                                </p>
                              </div>
                              <Link
                                to={`/marketplace/opportunities/${opp.slug}`}
                                className="shrink-0 rounded-lg bg-brand/15 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-black transition"
                              >
                                {opp.application_method === 'walk_in' ? 'Details' : 'Apply'}
                              </Link>
                            </div>
                          ))}
                          {opp.roles.length > 3 && (
                            <Link to={`/marketplace/opportunities/${opp.slug}`} className="block text-[11px] font-semibold text-brand hover:underline">
                              +{opp.roles.length - 3} more roles →
                            </Link>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-hairline bg-surface p-3 space-y-2">
                          <p className="text-xs font-semibold text-text-primary capitalize">
                            {opp.application_method === 'walk_in' ? 'Walk-in Audition' : opp.discipline}
                          </p>
                          <p className="text-[11px] text-text-muted">
                            {opp.audition_dates || opp.city || 'See full brief for schedule & details.'}
                          </p>
                          <Link
                            to={`/marketplace/opportunities/${opp.slug}`}
                            className="inline-block rounded-lg bg-brand/15 px-3 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-black transition"
                          >
                            {opp.application_method === 'walk_in' ? 'View Poster & Venue' : 'Apply Now'}
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Dynamic Interconnected Post Opportunity Modal */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-border bg-surface p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-heading text-xl font-black text-text-primary">Post Opportunity</h2>
                <p className="text-xs text-text-muted">Fields adapt automatically to the opportunity type.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="rounded-lg p-1 text-text-muted hover:text-text-primary"
              >
                <Icon icon="solar:close-circle-bold" width="22" />
              </button>
            </div>

            <form onSubmit={handleCreateOpportunity} className="space-y-4">
              {/* Step 1: Opportunity Type */}
              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Opportunity Type *</label>
                <select
                  value={form.category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full rounded-xl border border-brand/40 bg-black/50 px-3 py-2.5 text-sm font-semibold text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Headline / Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={
                    catMeta.mode === 'casting'
                      ? 'e.g. Lead & Supporting Actors for Lagos Thriller Feature'
                      : catMeta.mode === 'crew'
                        ? 'e.g. Sound Recordist & Screenwriter Needed for Limited Series'
                        : 'e.g. 2027 African Filmmakers Development Grant'
                  }
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>

              {/* Interconnected MuviDB Entities */}
              <div className="grid gap-3 sm:grid-cols-2">
                <EntitySearchSelect
                  type="company"
                  label={catMeta.mode === 'program' ? 'Host Organization / Academy' : 'Production Company / Studio'}
                  textValue={form.company_name}
                  selectedId={form.company_id}
                  onChange={({ id, name }) => setForm({ ...form, company_id: id, company_name: name })}
                  placeholder="Search MuviDB studios/agencies or type..."
                />

                {catMeta.mode !== 'program' ? (
                  <EntitySearchSelect
                    type="film"
                    label="Linked Movie / Series (Optional)"
                    textValue={form.production_title}
                    selectedId={form.film_id}
                    onChange={({ id, name }) => setForm({ ...form, film_id: id, production_title: name })}
                    placeholder="Link an existing MuviDB title or working title..."
                  />
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">Format / Attendance</label>
                    <select
                      value={form.work_arrangement}
                      onChange={(e) => setForm({ ...form, work_arrangement: e.target.value })}
                      className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                    >
                      <option value="on_location">In-Person</option>
                      <option value="remote">Online / Virtual</option>
                      <option value="hybrid">Hybrid</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Location, Arrangement & Deadline */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Country</label>
                  <input
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">City</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Lagos / Abuja / Remote"
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Application Deadline</label>
                  <input
                    type="date"
                    value={form.application_deadline}
                    onChange={(e) => setForm({ ...form, application_deadline: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
              </div>

              {/* Category-Specific Schedule & Compensation */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">
                    {catMeta.mode === 'program' ? 'Funding / Fee Type' : 'Compensation'}
                  </label>
                  <select
                    value={form.compensation_type}
                    onChange={(e) => setForm({ ...form, compensation_type: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  >
                    <option value="paid">{catMeta.mode === 'program' ? 'Funded / Grant' : 'Paid'}</option>
                    <option value="stipend">Stipend / Travel Only</option>
                    <option value="unpaid">{catMeta.mode === 'program' ? 'Free / Tuition-Free' : 'Unpaid / Credit'}</option>
                    <option value="undisclosed">Undisclosed / Negotiable</option>
                  </select>
                </div>

                {catMeta.mode === 'casting' ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1">Audition Dates</label>
                      <input
                        value={form.audition_dates}
                        onChange={(e) => setForm({ ...form, audition_dates: e.target.value })}
                        placeholder="e.g. Dec 4–6 (Self-tape)"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1">Shoot Window</label>
                      <input
                        value={form.production_dates}
                        onChange={(e) => setForm({ ...form, production_dates: e.target.value })}
                        placeholder="e.g. Jan 2027 (3 weeks)"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      />
                    </div>
                  </>
                ) : catMeta.mode === 'crew' ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1">Work Arrangement</label>
                      <select
                        value={form.work_arrangement}
                        onChange={(e) => setForm({ ...form, work_arrangement: e.target.value })}
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      >
                        <option value="on_location">On Location</option>
                        <option value="remote">Remote (Writers/Editors)</option>
                        <option value="hybrid">Hybrid</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1">Production Dates</label>
                      <input
                        value={form.production_dates}
                        onChange={(e) => setForm({ ...form, production_dates: e.target.value })}
                        placeholder="e.g. Q1 2027"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      />
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-text-secondary mb-1">External Application Link (if applicable)</label>
                    <input
                      type="url"
                      value={form.external_apply_url}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          external_apply_url: e.target.value,
                          application_method: e.target.value ? 'external_url' : 'muvidb',
                        })
                      }
                      placeholder="https://..."
                      className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                    />
                  </div>
                )}
              </div>

              {catMeta.mode === 'casting' && (
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.involves_minors}
                    onChange={(e) => setForm({ ...form, involves_minors: e.target.checked })}
                    className="accent-brand"
                  />
                  This casting call includes roles for minors (guardian-managed applications only)
                </label>
              )}

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">
                  {catMeta.mode === 'program' ? 'Eligibility, Benefits & Submission Guide *' : 'Project Brief & Requirements *'}
                </label>
                <textarea
                  required
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Describe the project, expectations, and how applicants should prepare..."
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>

              {/* Dynamic Roles / Crew Positions Builder (hidden for Grants/Workshops/Festivals) */}
              {catMeta.mode !== 'program' && (
                <div className="rounded-xl border border-border bg-black/25 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-brand">
                      {catMeta.mode === 'casting'
                        ? `Acting Roles (${form.roles.length})`
                        : `Crew Positions (${form.roles.length})`}
                    </span>
                    <button
                      type="button"
                      onClick={addRoleRow}
                      className="text-xs font-bold text-text-primary hover:text-brand"
                    >
                      + Add {catMeta.mode === 'casting' ? 'Role' : 'Crew Position'}
                    </button>
                  </div>

                  {form.roles.map((role, idx) => (
                    <div key={idx} className="rounded-xl border border-border bg-black/30 p-3 space-y-2">
                      <div className="grid gap-2 sm:grid-cols-12 items-center">
                        <input
                          value={role.title}
                          onChange={(e) => updateRole(idx, { title: e.target.value })}
                          placeholder={
                            catMeta.mode === 'casting' ? 'Character / Role (e.g. Amaka — Lead)' : 'Position (e.g. Sound Recordist)'
                          }
                          className="sm:col-span-6 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-text-primary"
                        />
                        {catMeta.mode === 'crew' || form.category === 'commercial' ? (
                          <select
                            value={role.department}
                            onChange={(e) => updateRole(idx, { department: e.target.value })}
                            className="sm:col-span-5 rounded-lg border border-border bg-surface-2 px-2 py-1.5 text-xs text-text-primary"
                          >
                            {['cast', ...CREW_DEPARTMENTS].map((d) => (
                              <option key={d} value={d}>
                                {d.replace('_', ' ')}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="sm:col-span-5 grid grid-cols-2 gap-1.5">
                            <input
                              type="number"
                              min="1"
                              max="100"
                              value={role.playing_age_min}
                              onChange={(e) => updateRole(idx, { playing_age_min: e.target.value })}
                              placeholder="Min age"
                              className="rounded-lg border border-border bg-surface-2 px-2 py-1.5 text-xs text-text-primary"
                            />
                            <input
                              type="number"
                              min="1"
                              max="100"
                              value={role.playing_age_max}
                              onChange={(e) => updateRole(idx, { playing_age_max: e.target.value })}
                              placeholder="Max age"
                              className="rounded-lg border border-border bg-surface-2 px-2 py-1.5 text-xs text-text-primary"
                            />
                          </div>
                        )}
                        {form.roles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRole(idx)}
                            className="sm:col-span-1 text-xs text-red-400 hover:underline text-right"
                          >
                            ×
                          </button>
                        )}
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          value={catMeta.mode === 'casting' ? role.languagesText : role.skillsText}
                          onChange={(e) =>
                            updateRole(
                              idx,
                              catMeta.mode === 'casting'
                                ? { languagesText: e.target.value }
                                : { skillsText: e.target.value }
                            )
                          }
                          placeholder={
                            catMeta.mode === 'casting'
                              ? 'Languages (e.g. English, Yoruba, Pidgin)'
                              : 'Required Gear / Software (e.g. DaVinci, Zoom F8n)'
                          }
                          className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-text-primary"
                        />
                        <input
                          value={role.description}
                          onChange={(e) => updateRole(idx, { description: e.target.value })}
                          placeholder="Brief / self-tape or deliverable notes"
                          className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-text-primary"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-brand px-5 py-2 text-xs font-bold text-black disabled:opacity-50"
                >
                  {submitting ? 'Publishing...' : 'Publish Opportunity'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CastingAlertsFollowModal
        isOpen={showCastingAlertsModal}
        onClose={() => setShowCastingAlertsModal(false)}
        user={user}
        initialSubscription={castingSub}
        onSubscriptionChange={(sub) => setCastingSub(sub)}
      />
    </div>
  );
}
