import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import EntitySearchSelect from '../../components/marketplace/EntitySearchSelect';
import ConfirmModal from '../../components/admin/ConfirmModal';
import { validateEmail, validateNumericRange, validateUrl } from '../../lib/formValidation';
import { reencodeToWebp, validateImage } from '../../lib/imageUpload';
import {
  estimateMonologueStats,
  formatClosingDateMeta,
  parseRoleMeta,
  serializeRoleMeta,
} from '../../utils/castingRoleMeta';

function makeEmptyRole(department = 'cast') {
  return {
    title: '',
    department,
    gender: '',
    roleType: '',
    playing_age_min: '',
    playing_age_max: '',
    languagesText: '',
    skillsText: '',
    description: '',
    monologueNote: '',
    monologue: '',
    showMonologue: false,
    openings_count: 1,
  };
}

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
  const [posterMode, setPosterMode] = useState('upload');
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [posterDragOver, setPosterDragOver] = useState(false);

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
    roles: [],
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
                ? opp.roles.map((r) => {
                    const parsed = parseRoleMeta(r.description);
                    return {
                      id: r.id,
                      title: r.title || '',
                      department: r.department || 'cast',
                      gender: parsed.gender,
                      roleType: parsed.roleType,
                      playing_age_min: r.playing_age_min ?? '',
                      playing_age_max: r.playing_age_max ?? '',
                      languagesText: Array.isArray(r.languages) ? r.languages.join(', ') : '',
                      skillsText: Array.isArray(r.skills) ? r.skills.join(', ') : '',
                      description: parsed.breakdown,
                      monologueNote: parsed.monologueNote,
                      monologue: parsed.monologue,
                      showMonologue: Boolean(parsed.monologue || parsed.monologueNote),
                      openings_count: r.openings_count || 1,
                    };
                  })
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
          : prev.roles.map((r) => ({
              ...r,
              department: meta.mode === 'casting' ? 'cast' : r.department === 'cast' ? defaultDept : r.department,
            })),
    }));
  }

  function addRoleRow({ withMonologue = false } = {}) {
    const defaultDept = catMeta.mode === 'crew' ? 'sound' : 'cast';
    setForm((prev) => ({
      ...prev,
      roles: [
        ...prev.roles,
        {
          ...makeEmptyRole(defaultDept),
          showMonologue: withMonologue,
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

  async function handlePosterUpload(file) {
    if (!file) return;
    if (!user) {
      toast.error('Please sign in to upload a casting poster.');
      return;
    }
    const validationError = await validateImage(file);
    if (validationError) {
      toast.error(validationError);
      return;
    }
    setUploadingPoster(true);
    try {
      const webpBlob = await reencodeToWebp(file);
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'casting-poster';
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      let publicUrl = '';

      try {
        const signRes = await fetch('/api/marketplace?resource=casting_upload_url', {
          method: 'POST',
          headers,
          body: JSON.stringify({ fileName: `${baseName}.webp`, mimeType: 'image/webp' }),
        });
        const signData = await signRes.json().catch(() => ({}));
        if (signRes.ok && signData.uploadUrl) {
          const putRes = await fetch(signData.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'image/webp' },
            body: webpBlob,
          });
          if (putRes.ok && signData.publicUrl) {
            publicUrl = signData.publicUrl;
          }
        }
      } catch {
        // Direct-to-R2 PUT can fail due to CORS on localhost/preview origins; fall through to server upload.
      }

      if (!publicUrl) {
        const dataBase64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.onerror = () => reject(new Error('Could not encode image for upload'));
          reader.readAsDataURL(webpBlob);
        });
        const proxyRes = await fetch('/api/marketplace?resource=casting_upload', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            fileName: `${baseName}.webp`,
            mimeType: 'image/webp',
            dataBase64,
          }),
        });
        const proxyData = await proxyRes.json().catch(() => ({}));
        if (!proxyRes.ok || !proxyData.publicUrl) {
          throw new Error(proxyData.error || 'Poster upload failed. Please try again.');
        }
        publicUrl = proxyData.publicUrl;
      }

      setForm((prev) => ({ ...prev, poster_url: publicUrl }));
      toast.success('Casting poster uploaded!');
    } catch (err) {
      toast.error(err.message || 'Could not upload casting poster');
    } finally {
      setUploadingPoster(false);
    }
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
    if (uploadingPoster) {
      toast.error('Wait for the poster upload to finish.');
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
    if (form.poster_url?.trim()) {
      const posterErr = validateUrl(form.poster_url, { label: 'Casting poster URL' });
      if (posterErr) {
        toast.error(posterErr);
        return;
      }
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
        ...(editingOpp ? { id: editingOpp.id } : {}),
        ...form,
        roles: (form.roles || [])
          .filter((r) => r.title?.trim())
          .map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            title: r.title.trim(),
            department: r.department,
            description: serializeRoleMeta({
              breakdown: r.description,
              gender: r.gender,
              roleType: r.roleType,
              monologueNote: r.monologueNote,
              monologue: r.monologue,
            }),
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
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-text-secondary">
                    Casting Poster / Flyer (Optional)
                  </label>
                  <div className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5">
                    <button
                      type="button"
                      onClick={() => setPosterMode('upload')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        posterMode === 'upload'
                          ? 'bg-brand text-black'
                          : 'text-text-muted hover:text-text-primary'
                      }`}
                    >
                      <Icon icon="solar:upload-minimalistic-linear" className="w-3.5 h-3.5" />
                      Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => setPosterMode('link')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        posterMode === 'link'
                          ? 'bg-brand text-black'
                          : 'text-text-muted hover:text-text-primary'
                      }`}
                    >
                      <Icon icon="solar:link-minimalistic-2-linear" className="w-3.5 h-3.5" />
                      Link
                    </button>
                  </div>
                </div>

                {posterMode === 'upload' ? (
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setPosterDragOver(true);
                    }}
                    onDragLeave={() => setPosterDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setPosterDragOver(false);
                      const file = e.dataTransfer?.files?.[0];
                      if (file) handlePosterUpload(file);
                    }}
                    className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-4 text-center transition-colors ${
                      posterDragOver
                        ? 'border-brand bg-brand/10'
                        : 'border-border bg-surface-2 hover:border-brand/50'
                    }`}
                  >
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingPoster}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePosterUpload(file);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                    <Icon
                      icon={uploadingPoster ? 'solar:refresh-linear' : 'solar:gallery-add-linear'}
                      className={`w-5 h-5 text-brand ${uploadingPoster ? 'animate-spin' : ''}`}
                    />
                    <span className="text-xs font-bold text-text-primary">
                      {uploadingPoster ? 'Uploading poster...' : 'Click to upload or drag & drop flyer'}
                    </span>
                    <span className="text-[11px] text-text-muted">PNG, JPG, or WebP (max 40MB)</span>
                  </label>
                ) : (
                  <input
                    type="url"
                    value={form.poster_url}
                    onChange={(e) => setForm((prev) => ({ ...prev, poster_url: e.target.value }))}
                    placeholder="https://.../casting-poster.jpg"
                    className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary"
                  />
                )}

                {form.poster_url?.trim() && (
                  <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-border bg-surface-2/70 p-2.5">
                    <img
                      src={form.poster_url}
                      alt="Casting poster preview"
                      className="h-16 w-12 shrink-0 rounded-lg border border-border object-cover bg-bg"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-text-primary">Poster attached</p>
                      <p className="truncate text-[11px] text-text-muted">{form.poster_url}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, poster_url: '' }))}
                      className="shrink-0 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-bold text-text-secondary hover:border-red-500/40 hover:text-red-400"
                    >
                      Remove
                    </button>
                  </div>
                )}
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
                  <label className="block text-xs font-bold text-text-secondary mb-1.5">
                    Closing Date <span className="font-normal text-text-muted">(Deadline)</span>
                  </label>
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider text-brand">
                      4. {catMeta.mode === 'casting' ? `Characters & Monologues` : `Crew Positions`}{' '}
                      <span className="text-text-muted font-bold normal-case">
                        (Optional{form.roles.length > 0 ? ` · ${form.roles.length}` : ''})
                      </span>
                    </span>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      {catMeta.mode === 'casting'
                        ? 'Optionally add character breakdowns, playing ages, and audition monologues for actors.'
                        : 'Optionally specify open crew positions and gear requirements.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addRoleRow({ withMonologue: false })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/20 transition-colors"
                  >
                    <Icon icon="solar:add-circle-bold" width="14" />
                    <span>Add {catMeta.mode === 'casting' ? 'Character / Role' : 'Position'}</span>
                  </button>
                </div>

                {form.roles.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-surface-2/40 p-5 text-center">
                    <p className="text-xs text-text-secondary">
                      {catMeta.mode === 'casting'
                        ? 'No character breakdowns added yet. Leave blank for an open call, or add characters & monologues for actors to audition with.'
                        : 'No crew positions listed yet. Leave blank or add specific crew roles.'}
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => addRoleRow({ withMonologue: catMeta.mode === 'casting' })}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-black text-black hover:opacity-90"
                      >
                        <Icon icon="solar:add-circle-bold" width="14" />
                        <span>
                          {catMeta.mode === 'casting' ? '+ Add Character & Monologue' : '+ Add Crew Position'}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {form.roles.map((role, idx) => {
                      const monoStats = estimateMonologueStats(role.monologue);
                      const hasMonoOpen = Boolean(role.showMonologue || role.monologue || role.monologueNote);
                      return (
                        <div key={idx} className="rounded-xl border border-border bg-surface-2 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-text-muted">
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-brand/15 text-brand text-[10px]">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span>{catMeta.mode === 'casting' ? 'Character / Role' : 'Crew Position'}</span>
                            </span>
                            <div className="flex items-center gap-2">
                              {catMeta.mode === 'casting' && (
                                <button
                                  type="button"
                                  onClick={() => updateRole(idx, { showMonologue: !hasMonoOpen })}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                    hasMonoOpen
                                      ? 'border-brand/40 bg-brand/15 text-brand'
                                      : 'border-border bg-surface text-text-secondary hover:text-text-primary'
                                  }`}
                                >
                                  <Icon icon="solar:document-text-linear" width="13" />
                                  <span>{hasMonoOpen ? 'Monologue Attached' : '+ Add Monologue'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeRole(idx)}
                                title="Remove role"
                                className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-surface text-xs text-red-400 hover:bg-red-500/10"
                              >
                                ×
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-12 items-center">
                            <input
                              value={role.title}
                              onChange={(e) => updateRole(idx, { title: e.target.value })}
                              placeholder={catMeta.mode === 'casting' ? 'Character Name (e.g. AMAKA)' : 'Position (e.g. Sound Recordist)'}
                              className="sm:col-span-6 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary font-semibold"
                            />
                            {catMeta.mode === 'crew' || form.category === 'commercial' ? (
                              <select
                                value={role.department}
                                onChange={(e) => updateRole(idx, { department: e.target.value })}
                                className="sm:col-span-6 rounded-lg border border-border bg-surface px-2 py-2 text-xs text-text-primary"
                              >
                                {['cast', ...CREW_DEPARTMENTS].map((d) => (
                                  <option key={d} value={d}>
                                    {d.replace('_', ' ')}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <>
                                <select
                                  value={role.gender || ''}
                                  onChange={(e) => updateRole(idx, { gender: e.target.value })}
                                  className="sm:col-span-3 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary"
                                >
                                  <option value="">Gender (Any)</option>
                                  <option value="Female">Female</option>
                                  <option value="Male">Male</option>
                                  <option value="Non-binary">Non-binary</option>
                                  <option value="Any">Any Gender</option>
                                </select>
                                <select
                                  value={role.roleType || ''}
                                  onChange={(e) => updateRole(idx, { roleType: e.target.value })}
                                  className="sm:col-span-3 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary"
                                >
                                  <option value="">Billing (Optional)</option>
                                  <option value="Lead">Lead</option>
                                  <option value="Lead Support">Lead Support</option>
                                  <option value="Supporting">Supporting</option>
                                  <option value="Featured">Featured</option>
                                  <option value="Cameo">Cameo</option>
                                  <option value="Ensemble">Ensemble</option>
                                </select>
                              </>
                            )}
                          </div>

                          <div className="grid gap-2 sm:grid-cols-12">
                            <div className="sm:col-span-4 grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                value={role.playing_age_min}
                                onChange={(e) => updateRole(idx, { playing_age_min: e.target.value })}
                                placeholder="Min age"
                                className="rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary"
                              />
                              <input
                                type="number"
                                value={role.playing_age_max}
                                onChange={(e) => updateRole(idx, { playing_age_max: e.target.value })}
                                placeholder="Max age"
                                className="rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary"
                              />
                            </div>
                            <input
                              value={catMeta.mode === 'casting' ? role.languagesText : role.skillsText}
                              onChange={(e) =>
                                updateRole(
                                  idx,
                                  catMeta.mode === 'casting' ? { languagesText: e.target.value } : { skillsText: e.target.value }
                                )
                              }
                              placeholder={catMeta.mode === 'casting' ? 'Languages / Accent (English, Yoruba...)' : 'Gear / Software'}
                              className="sm:col-span-4 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary"
                            />
                            <input
                              value={role.description}
                              onChange={(e) => updateRole(idx, { description: e.target.value })}
                              placeholder={catMeta.mode === 'casting' ? 'Character breakdown & traits...' : 'Position notes & deliverables...'}
                              className="sm:col-span-4 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary"
                            />
                          </div>

                          {catMeta.mode === 'casting' && hasMonoOpen && (
                            <div className="rounded-xl border border-brand/25 bg-surface p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
                                  Audition Monologue / Sides (Optional)
                                </span>
                                {monoStats.words > 0 && (
                                  <span className="text-[10px] font-semibold text-text-muted">
                                    {monoStats.words} words · {monoStats.readLabel}
                                  </span>
                                )}
                              </div>
                              <input
                                value={role.monologueNote || ''}
                                onChange={(e) => updateRole(idx, { monologueNote: e.target.value })}
                                placeholder="Direction note (e.g. 1-Minute Monologue · Direct to Camera · Vulnerable & Steady)"
                                className="w-full rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-text-primary"
                              />
                              <textarea
                                rows={4}
                                value={role.monologue || ''}
                                onChange={(e) => updateRole(idx, { monologue: e.target.value })}
                                placeholder="Paste the audition monologue or sides for actors preparing this character..."
                                className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs font-mono leading-relaxed text-text-primary"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => addRoleRow({ withMonologue: catMeta.mode === 'casting' && form.roles.some((r) => r.monologue || r.showMonologue) })}
                      className="w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-brand/40 bg-brand/5 py-2.5 text-xs font-bold text-brand hover:bg-brand/10 transition-colors"
                    >
                      <Icon icon="solar:add-circle-bold" width="15" />
                      <span>
                        {catMeta.mode === 'casting' ? '+ Add More Character & Monologue' : '+ Add More Position'}
                      </span>
                    </button>
                  </div>
                )}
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
                  disabled={submitting || uploadingPoster}
                  className="rounded-xl bg-brand px-6 py-2.5 text-xs font-black text-black disabled:opacity-50"
                >
                  {uploadingPoster
                    ? 'Uploading Poster...'
                    : submitting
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

              <div className="mt-3 flex flex-wrap gap-2.5 text-xs text-text-muted">
                <span>
                  🏢 {form.company_name || 'Production Studio'}{' '}
                  {form.company_id && <span className="text-emerald-400 font-bold">(Linked)</span>}
                </span>
                <span>📍 {[form.city, form.country].filter(Boolean).join(', ')}</span>
                <span className="capitalize">💼 {form.compensation_type}</span>
                {(() => {
                  const closing = formatClosingDateMeta(form.application_deadline);
                  if (!closing) return null;
                  return (
                    <span className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand">
                      ⏰ Closes {closing.formattedDate} · {closing.statusLabel}
                    </span>
                  );
                })()}
              </div>

              <p className="mt-4 text-xs leading-relaxed text-text-secondary whitespace-pre-wrap">
                {form.description.trim() || 'As you type your brief, actors and crew will see the exact formatting here.'}
              </p>

              {form.roles.filter((r) => r.title.trim()).length > 0 && (
                <div className="mt-5 space-y-2 border-t border-border pt-4">
                  <div className="text-[11px] font-bold uppercase text-text-muted">
                    {form.roles.some((r) => r.monologue?.trim()) ? 'Characters & Monologues' : 'Open Roles'}
                  </div>
                  {form.roles
                    .filter((r) => r.title.trim())
                    .map((r, i) => (
                      <div key={i} className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-text-primary">{r.title}</span>
                            {r.roleType && (
                              <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand">
                                {r.roleType}
                              </span>
                            )}
                            {r.gender && (
                              <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] text-text-secondary">
                                {r.gender}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-text-muted shrink-0">
                            {r.playing_age_min || r.playing_age_max ? `Ages ${r.playing_age_min || '?'}-${r.playing_age_max || '?'}` : 'Open'}
                          </span>
                        </div>
                        {r.description?.trim() && (
                          <p className="text-[11px] text-text-secondary line-clamp-2">{r.description}</p>
                        )}
                        {r.monologue?.trim() && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-brand">
                            <Icon icon="solar:document-text-bold" width="12" />
                            <span>Monologue included · {estimateMonologueStats(r.monologue).readLabel}</span>
                          </div>
                        )}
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
