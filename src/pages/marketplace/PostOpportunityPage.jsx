import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import EntitySearchSelect from '../../components/marketplace/EntitySearchSelect';
import ConfirmModal from '../../components/admin/ConfirmModal';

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

export default function PostOpportunityPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { slug: routeSlug } = useParams();
  const editSlug = (searchParams.get('edit') || routeSlug || '').trim();
  const [editingOpp, setEditingOpp] = useState(null);
  const [loadingEdit, setLoadingEdit] = useState(Boolean(editSlug));
  const [deleting, setDeleting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    category: 'casting_call',
    discipline: 'acting',
    status: 'published',
    title: '',
    company_id: null,
    company_name: '',
    film_id: null,
    production_title: '',
    poster_url: '',
    country: 'Nigeria',
    city: 'Lagos',
    work_arrangement: 'on_location',
    compensation_type: 'paid',
    compensation_min: '',
    compensation_max: '',
    currency: 'NGN',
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

  useEffect(() => {
    if (!editSlug) {
      setEditingOpp(null);
      setLoadingEdit(false);
      return;
    }
    let active = true;
    setLoadingEdit(true);
    (async () => {
      try {
        const headers = user ? await authHeaders() : {};
        const res = await fetch(`/api/marketplace?resource=opportunity&slug=${encodeURIComponent(editSlug)}`, { headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.opportunity) {
          throw new Error(data.error || 'Could not load opportunity for editing');
        }
        const opp = data.opportunity;
        if (active) {
          setEditingOpp(opp);
          setForm({
            category: opp.category || 'casting_call',
            discipline: opp.discipline || 'acting',
            status: opp.status || 'published',
            title: opp.title || '',
            company_id: opp.company_id || null,
            company_name: opp.company?.name || opp.company_name || '',
            film_id: opp.film_id || null,
            production_title: opp.film?.title || opp.production_title || '',
            poster_url: opp.poster_url || '',
            country: opp.country || 'Nigeria',
            city: opp.city || '',
            work_arrangement: opp.work_arrangement || 'on_location',
            compensation_type: opp.compensation_type || 'paid',
            compensation_min: opp.compensation_min ?? '',
            compensation_max: opp.compensation_max ?? '',
            currency: opp.currency || 'NGN',
            application_deadline: opp.application_deadline ? String(opp.application_deadline).slice(0, 10) : '',
            audition_dates: opp.audition_dates || '',
            production_dates: opp.production_dates || '',
            application_method: opp.application_method || 'muvidb',
            external_apply_url: opp.external_apply_url || '',
            apply_email: opp.apply_email || '',
            involves_minors: Boolean(opp.involves_minors),
            description: opp.description || '',
            roles:
              Array.isArray(opp.roles) && opp.roles.length > 0
                ? opp.roles.map((r) => ({
                    id: r.id,
                    title: r.title || '',
                    department: r.department || 'cast',
                    playing_age_min: r.playing_age_min ?? '',
                    playing_age_max: r.playing_age_max ?? '',
                    languagesText: Array.isArray(r.languages) ? r.languages.join(', ') : '',
                    skillsText: Array.isArray(r.skills) ? r.skills.join(', ') : '',
                    description: r.description || '',
                    openings_count: r.openings_count || 1,
                  }))
                : [],
          });
        }
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load opportunity');
      } finally {
        if (active) setLoadingEdit(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [editSlug, user]);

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
            ? prev.roles.map((r) => ({
                ...r,
                department: meta.mode === 'casting' ? 'cast' : r.department === 'cast' ? defaultDept : r.department,
              }))
            : [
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

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to publish an opportunity.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...(editingOpp ? { id: editingOpp.id } : {}),
        ...form,
        roles: (form.roles || [])
          .filter((r) => r.title?.trim())
          .map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            title: r.title.trim(),
            department: r.department,
            description: r.description || null,
            playing_age_min: r.playing_age_min ? Number(r.playing_age_min) : null,
            playing_age_max: r.playing_age_max ? Number(r.playing_age_max) : null,
            languages: r.languagesText ? r.languagesText.split(',').map((s) => s.trim()).filter(Boolean) : [],
            skills: r.skillsText ? r.skillsText.split(',').map((s) => s.trim()).filter(Boolean) : [],
            openings_count: Math.max(1, Number(r.openings_count) || 1),
          })),
      };
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=opportunities', {
        method: editingOpp ? 'PATCH' : 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (editingOpp ? 'Could not update opportunity' : 'Could not publish opportunity'));
      toast.success(editingOpp ? 'Casting call updated!' : 'Opportunity published!');
      navigate(`/marketplace/opportunities/${data.opportunity.slug}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!editingOpp) return;
    setDeleting(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/marketplace?resource=opportunities&id=${encodeURIComponent(editingOpp.id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete opportunity');
      setDeleteModalOpen(false);
      toast.success('Casting call deleted.');
      navigate('/pro-dashboard?tab=casting');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div>
            <Link to="/pro-dashboard?tab=casting" className="text-xs font-bold text-brand hover:underline">
              ← Back to Dashboard
            </Link>
            <h1 className="mt-1 font-heading text-2xl sm:text-3xl font-black text-text-primary">
              {editingOpp ? 'Edit Casting or Crew Opportunity' : 'Post a Casting or Crew Opportunity'}
            </h1>
            <p className="text-xs text-text-muted">
              {editingOpp
                ? 'Update roles, status, deadlines, poster image, or remove this call.'
                : 'Link your Production Company to showcase past Box Office & film credits alongside your brief.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editingOpp && (
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(true)}
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Call'}
              </button>
            )}
            <Link
              to="/workspace/marketplace"
              className="rounded-xl border border-border bg-[#12161D] px-4 py-2 text-xs font-bold text-text-primary hover:bg-surface-2"
            >
              Recruiter Workspace
            </Link>
          </div>
        </div>

        {loadingEdit ? (
          <div className="h-72 rounded-2xl border border-border bg-surface animate-pulse" />
        ) : (
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          {/* LEFT: Full-Page Dynamic Form */}
          <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6 rounded-2xl border border-border bg-surface p-6 sm:p-8">
            <div className="space-y-4">
              <h2 className="text-xs font-black uppercase tracking-wider text-brand">1. Opportunity Type &amp; Brief</h2>
              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1.5">Opportunity Type *</label>
                <select
                  value={form.category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full rounded-xl border border-brand/40 bg-surface-2 px-3.5 py-2.5 text-sm font-semibold text-text-primary"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1.5">Headline / Title *</label>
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
                  className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1.5">Casting Poster / Flyer Image URL (Optional)</label>
                <input
                  type="url"
                  value={form.poster_url}
                  onChange={(e) => setForm({ ...form, poster_url: e.target.value })}
                  placeholder="https://.../casting-poster.jpg"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <EntitySearchSelect
                  type="company"
                  label={catMeta.mode === 'program' ? 'Host Organization / Academy' : 'Production Studio / Company'}
                  textValue={form.company_name}
                  selectedId={form.company_id}
                  onChange={({ id, name }) => setForm({ ...form, company_id: id, company_name: name })}
                  placeholder="Search studio or create new..."
                />
                {catMeta.mode !== 'program' ? (
                  <EntitySearchSelect
                    type="film"
                    label="Linked Movie / Series (Optional)"
                    textValue={form.production_title}
                    selectedId={form.film_id}
                    onChange={({ id, name }) => setForm({ ...form, film_id: id, production_title: name })}
                    placeholder="Link MuviDB title or working title..."
                  />
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1.5">Format</label>
                    <select
                      value={form.work_arrangement}
                      onChange={(e) => setForm({ ...form, work_arrangement: e.target.value })}
                      className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                    >
                      <option value="on_location">In-Person</option>
                      <option value="remote">Online / Virtual</option>
                      <option value="hybrid">Hybrid</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4 border-t border-border pt-5">
              <h2 className="text-xs font-black uppercase tracking-wider text-brand">2. Logistics &amp; Compensation</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1.5">Country</label>
                  <input
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1.5">City</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1.5">Deadline</label>
                  <input
                    type="date"
                    value={form.application_deadline}
                    onChange={(e) => setForm({ ...form, application_deadline: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1.5">
                    {catMeta.mode === 'program' ? 'Funding / Fee' : 'Compensation'}
                  </label>
                  <select
                    value={form.compensation_type}
                    onChange={(e) => setForm({ ...form, compensation_type: e.target.value })}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                  >
                    <option value="paid">{catMeta.mode === 'program' ? 'Funded / Grant' : 'Paid'}</option>
                    <option value="stipend">Stipend / Travel Only</option>
                    <option value="unpaid">{catMeta.mode === 'program' ? 'Free' : 'Unpaid / Credit'}</option>
                    <option value="undisclosed">Negotiable / Undisclosed</option>
                  </select>
                </div>

                {catMeta.mode === 'casting' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1.5">Audition Dates</label>
                      <input
                        value={form.audition_dates}
                        onChange={(e) => setForm({ ...form, audition_dates: e.target.value })}
                        placeholder="e.g. Dec 4–6 (Self-tape)"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1.5">Shoot Window</label>
                      <input
                        value={form.production_dates}
                        onChange={(e) => setForm({ ...form, production_dates: e.target.value })}
                        placeholder="e.g. Jan 2027"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      />
                    </div>
                  </>
                )}

                {catMeta.mode === 'crew' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1.5">Arrangement</label>
                      <select
                        value={form.work_arrangement}
                        onChange={(e) => setForm({ ...form, work_arrangement: e.target.value })}
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      >
                        <option value="on_location">On Location</option>
                        <option value="remote">Remote</option>
                        <option value="hybrid">Hybrid</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-text-secondary mb-1.5">Production Dates</label>
                      <input
                        value={form.production_dates}
                        onChange={(e) => setForm({ ...form, production_dates: e.target.value })}
                        placeholder="e.g. Q1 2027"
                        className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                      />
                    </div>
                  </>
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
                  Includes roles for minors (guardian-managed applications only)
                </label>
              )}
            </div>

            {/* Application Method (Upwork Native vs Email w/ MuviDB Embed vs External Link) */}
            <div className="space-y-3 border-t border-border pt-5">
              <h2 className="text-xs font-black uppercase tracking-wider text-brand">3. How Applicants Apply</h2>
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  ['muvidb', 'Manage on MuviDB', 'Upwork-style shortlist, audition & hire pipeline'],
                  ['email', 'Email + MuviDB Embed', 'Applicants attach MuviDB credits & send email'],
                  ['external_url', 'External Link', 'Redirect to external casting/grant portal'],
                ].map(([val, title, sub]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setForm({ ...form, application_method: val })}
                    className={`rounded-xl border p-3 text-left transition ${
                      form.application_method === val
                        ? 'border-brand bg-brand/15'
                        : 'border-border bg-surface-2 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-bold text-text-primary">{title}</div>
                    <div className="mt-0.5 text-[10px] text-text-muted">{sub}</div>
                  </button>
                ))}
              </div>

              {form.application_method === 'email' && (
                <input
                  required
                  type="email"
                  value={form.apply_email}
                  onChange={(e) => setForm({ ...form, apply_email: e.target.value })}
                  placeholder="casting@yourstudio.com"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                />
              )}
              {form.application_method === 'external_url' && (
                <input
                  required
                  type="url"
                  value={form.external_apply_url}
                  onChange={(e) => setForm({ ...form, external_apply_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                />
              )}
            </div>

            <div className="space-y-3 border-t border-border pt-5">
              <label className="block text-xs font-bold text-text-secondary">Project Brief &amp; Requirements *</label>
              <textarea
                required
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe the project, deliverables, and how applicants should prepare..."
                className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
              />
            </div>

            {catMeta.mode !== 'program' && (
              <div className="space-y-3 border-t border-border pt-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-brand">
                    4. {catMeta.mode === 'casting' ? `Acting Roles (${form.roles.length})` : `Crew Positions (${form.roles.length})`}
                  </span>
                  <button type="button" onClick={addRoleRow} className="text-xs font-bold text-text-primary hover:text-brand">
                    + Add {catMeta.mode === 'casting' ? 'Role' : 'Crew Position'}
                  </button>
                </div>

                {form.roles.map((role, idx) => (
                  <div key={idx} className="rounded-xl border border-border bg-surface-2 p-3.5 space-y-2.5">
                    <div className="grid gap-2 sm:grid-cols-12 items-center">
                      <input
                        value={role.title}
                        onChange={(e) => updateRole(idx, { title: e.target.value })}
                        placeholder={catMeta.mode === 'casting' ? 'Character / Role' : 'Position (e.g. Sound Recordist)'}
                        className="sm:col-span-6 rounded-lg border border-border bg-surface-2 px-2.5 py-2 text-xs text-text-primary"
                      />
                      {catMeta.mode === 'crew' || form.category === 'commercial' ? (
                        <select
                          value={role.department}
                          onChange={(e) => updateRole(idx, { department: e.target.value })}
                          className="sm:col-span-5 rounded-lg border border-border bg-surface-2 px-2 py-2 text-xs text-text-primary"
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
                            value={role.playing_age_min}
                            onChange={(e) => updateRole(idx, { playing_age_min: e.target.value })}
                            placeholder="Min age"
                            className="rounded-lg border border-border bg-surface-2 px-2 py-2 text-xs text-text-primary"
                          />
                          <input
                            type="number"
                            value={role.playing_age_max}
                            onChange={(e) => updateRole(idx, { playing_age_max: e.target.value })}
                            placeholder="Max age"
                            className="rounded-lg border border-border bg-surface-2 px-2 py-2 text-xs text-text-primary"
                          />
                        </div>
                      )}
                      {form.roles.length > 1 && (
                        <button type="button" onClick={() => removeRole(idx)} className="sm:col-span-1 text-xs text-red-400">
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
                            catMeta.mode === 'casting' ? { languagesText: e.target.value } : { skillsText: e.target.value }
                          )
                        }
                        placeholder={catMeta.mode === 'casting' ? 'Languages (English, Yoruba...)' : 'Gear / Software'}
                        className="rounded-lg border border-border bg-surface-2 px-2.5 py-2 text-xs text-text-primary"
                      />
                      <input
                        value={role.description}
                        onChange={(e) => updateRole(idx, { description: e.target.value })}
                        placeholder="Notes / self-tape instructions"
                        className="rounded-lg border border-border bg-surface-2 px-2.5 py-2 text-xs text-text-primary"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              {editingOpp ? (
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-text-secondary">Status:</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary"
                  >
                    <option value="published">Published (Live)</option>
                    <option value="closed">Closed (No longer accepting)</option>
                    <option value="draft">Draft (Hidden)</option>
                  </select>
                </div>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-3">
                <Link
                  to={editingOpp ? `/marketplace/opportunities/${editingOpp.slug}` : '/marketplace/opportunities'}
                  className="rounded-xl border border-border px-5 py-2.5 text-xs font-bold text-text-muted"
                >
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-brand px-6 py-2.5 text-xs font-black text-black disabled:opacity-50"
                >
                  {submitting
                    ? editingOpp
                      ? 'Saving...'
                      : 'Publishing...'
                    : editingOpp
                    ? 'Save Changes'
                    : 'Publish Opportunity'}
                </button>
              </div>
            </div>
          </form>

          {/* RIGHT: Sticky Live Preview */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-text-muted mb-4">
                <span>Live Preview</span>
                <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-brand">
                  {form.application_method === 'muvidb'
                    ? 'Managed on MuviDB'
                    : form.application_method === 'email'
                      ? 'Email + MuviDB Embed'
                      : 'External Link'}
                </span>
              </div>

              <div className="text-[11px] font-bold uppercase text-brand">
                {catMeta.discipline} · {form.category.replace('_', ' ')}
              </div>
              <h3 className="mt-1 font-heading text-2xl font-black text-text-primary">
                {form.title.trim() || 'Your Opportunity Headline Appears Here'}
              </h3>

              <div className="mt-3 flex flex-wrap gap-3 text-xs text-text-muted">
                <span>
                  🏢 {form.company_name || 'Production Studio'}{' '}
                  {form.company_id && <span className="text-emerald-400 font-bold">(Linked)</span>}
                </span>
                <span>📍 {[form.city, form.country].filter(Boolean).join(', ')}</span>
                <span className="capitalize">💼 {form.compensation_type}</span>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-text-secondary whitespace-pre-wrap">
                {form.description.trim() || 'As you type your brief, actors and crew will see the exact formatting here.'}
              </p>

              {form.roles.filter((r) => r.title.trim()).length > 0 && (
                <div className="mt-5 space-y-2 border-t border-border pt-4">
                  <div className="text-[11px] font-bold uppercase text-text-muted">Open Roles</div>
                  {form.roles
                    .filter((r) => r.title.trim())
                    .map((r, i) => (
                      <div key={i} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs">
                        <div>
                          <span className="font-bold text-text-primary">{r.title}</span>
                          <span className="ml-2 text-[10px] uppercase text-brand">{r.department}</span>
                        </div>
                        <span className="text-[10px] text-text-muted">
                          {r.playing_age_min || r.playing_age_max ? `Ages ${r.playing_age_min || '?'}-${r.playing_age_max || '?'}` : 'Open'}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
        )}
      </div>

      {deleteModalOpen && editingOpp && (
        <ConfirmModal
          title="Delete casting call?"
          message={`Delete "${editingOpp.title}" permanently? All roles and applications will be removed.`}
          confirmLabel="Delete Call"
          isProcessing={deleting}
          onConfirm={handleDelete}
          onCancel={() => setDeleteModalOpen(false)}
        />
      )}
    </div>
  );
}
