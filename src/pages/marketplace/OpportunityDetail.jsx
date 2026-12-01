import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import { getOpportunityPoster } from '../../lib/opportunityImage';
import ConfirmModal from '../../components/admin/ConfirmModal';

export default function OpportunityDetail() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [opportunity, setOpportunity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const [applyRole, setApplyRole] = useState(null);
  const [coverNote, setCoverNote] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Email + MuviDB Embed state
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [myProfile, setMyProfile] = useState(null);
  const [embedChecks, setEmbedChecks] = useState({
    profileLink: true,
    bio: true,
    credits: true,
    reel: true,
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const headers = user ? await authHeaders() : {};
        const res = await fetch(`/api/marketplace?resource=opportunity&slug=${encodeURIComponent(slug || '')}`, { headers });
        const data = await res.json();
        if (!cancelled) setOpportunity(data.opportunity || null);
      } catch {
        if (!cancelled) setOpportunity(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [slug, user]);

  async function openEmailEmbedModal(role = null) {
    setApplyRole(role);
    setEmailModalOpen(true);
    if (user && !myProfile) {
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/marketplace?resource=my_profile', { headers });
        if (res.ok) {
          const data = await res.json();
          setMyProfile(data);
          if (!portfolioUrl && data?.showreel_url) {
            setPortfolioUrl(data.showreel_url);
          }
        }
      } catch {
        // optional
      }
    }
  }

  function buildEmailPitch() {
    const parts = [];
    parts.push(`Hello ${opportunity?.company?.name || opportunity?.company_name || 'Casting Team'},`);
    parts.push(
      `\nI am applying for ${applyRole ? `"${applyRole.title}" on ` : ''}"${opportunity?.title}".`
    );
    if (coverNote.trim()) parts.push(`\n${coverNote.trim()}`);
    if (myProfile?.person) {
      if (embedChecks.profileLink) {
        parts.push(`\nMuviDB Profile: https://muvidb.com/people/${myProfile.person.slug}`);
      }
      if (embedChecks.bio && myProfile.person.bio) {
        parts.push(`\nBio: ${myProfile.person.bio.slice(0, 260)}`);
      }
      if (embedChecks.credits && myProfile.credits?.length > 0) {
        const creditLines = myProfile.credits
          .filter((c) => c.films?.title)
          .map((c) => `- ${c.films.title} (${c.films.year || 'N/A'}) — ${c.character_name || c.role || 'Credit'}`);
        if (creditLines.length > 0) parts.push(`\nSelected MuviDB Credits:\n${creditLines.join('\n')}`);
      }
    } else if (myProfile?.critic) {
      if (embedChecks.profileLink) {
        parts.push(`\nMuviDB Critic Desk: https://muvidb.com/critic/@${myProfile.critic.slug}`);
      }
      if (embedChecks.bio && myProfile.critic.bio) {
        parts.push(`\nBio: ${myProfile.critic.bio.slice(0, 260)}`);
      }
      if (embedChecks.credits && myProfile.criticReviews?.length > 0) {
        const revLines = myProfile.criticReviews
          .filter((r) => r.films?.title)
          .map((r) => `- ${r.films.title} (${r.films.year || 'N/A'})${r.rating != null ? ` — ${r.rating}/10` : ''}`);
        if (revLines.length > 0) parts.push(`\nSelected Reviews:\n${revLines.join('\n')}`);
      }
    }
    if (embedChecks.reel && portfolioUrl.trim()) {
      parts.push(`\nShowreel / Portfolio: ${portfolioUrl.trim()}`);
    }
    return parts.join('\n');
  }

  async function handleApply(e) {
    e.preventDefault();
    if (!user) {
      toast.error('Sign in to apply with your MuviDB profile.');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=apply', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          opportunity_id: opportunity.id,
          role_id: applyRole?.id || null,
          cover_note: coverNote,
          portfolio_url: portfolioUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit application');
      toast.success('Application submitted!');
      setApplyRole(null);
      setCoverNote('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg p-8">
        <div className="mx-auto max-w-5xl h-64 rounded-2xl bg-surface animate-pulse" />
      </div>
    );
  }

  if (!opportunity) {
    return (
      <div className="min-h-screen bg-bg p-12 text-center text-text-primary">
        <p className="text-lg font-bold">Opportunity not found</p>
        <Link to="/marketplace/opportunities" className="mt-3 inline-block text-sm text-brand hover:underline">
          ← Back to Opportunities
        </Link>
      </div>
    );
  }

  const studioProds = opportunity.studio_productions || [];
  const isEmailMethod = opportunity.application_method === 'email' && opportunity.apply_email;
  const isExternalMethod = opportunity.application_method === 'external_url' && opportunity.external_apply_url;
  const isWalkInAudition =
    opportunity.source_type === 'external' &&
    Boolean(opportunity.audition_dates) &&
    !isExternalMethod &&
    !isEmailMethod;
  const resolvedPoster = getOpportunityPoster(opportunity);
  const posterImageUrl = resolvedPoster.isLogo ? null : resolvedPoster.src;
  const isOwner = Boolean(
    user &&
      (opportunity.created_by === user.id || user.role === 'admin' || user.role === 'admin_limited')
  );

  async function handleOwnerStatusToggle() {
    const nextStatus = opportunity.status === 'published' ? 'closed' : 'published';
    setOwnerBusy(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=opportunities', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id: opportunity.id, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update status');
      setOpportunity((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      toast.success(nextStatus === 'closed' ? 'Casting call closed.' : 'Casting call published live.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOwnerBusy(false);
    }
  }

  async function handleOwnerDelete() {
    setOwnerBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/marketplace?resource=opportunities&id=${encodeURIComponent(opportunity.id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete casting call');
      setDeleteModalOpen(false);
      toast.success('Casting call deleted.');
      navigate('/pro-dashboard?tab=casting');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOwnerBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/marketplace/opportunities" className="text-xs font-bold text-brand hover:underline">
            ← All Casting &amp; Crew Opportunities
          </Link>

          {isOwner && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted mr-1">
                Manage Call ({opportunity.status})
              </span>
              <Link
                to={`/marketplace/opportunities/new?edit=${encodeURIComponent(opportunity.slug)}`}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand/50"
              >
                <Icon icon="solar:pen-linear" width="13" />
                <span>Edit</span>
              </Link>
              <button
                type="button"
                disabled={ownerBusy}
                onClick={handleOwnerStatusToggle}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-bold text-text-secondary hover:text-text-primary disabled:opacity-50"
              >
                <Icon
                  icon={opportunity.status === 'published' ? 'solar:pause-circle-linear' : 'solar:play-circle-linear'}
                  width="13"
                />
                <span>{opportunity.status === 'published' ? 'Close Call' : 'Reopen Call'}</span>
              </button>
              <button
                type="button"
                disabled={ownerBusy}
                onClick={() => setDeleteModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
              >
                <Icon icon="solar:trash-bin-trash-linear" width="13" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <div className={posterImageUrl ? 'grid gap-6 md:grid-cols-12 items-start' : ''}>
            {posterImageUrl && (
              <div className="md:col-span-4">
                <img
                  src={posterImageUrl}
                  alt={opportunity.title}
                  className="w-full rounded-xl border border-border object-cover shadow-lg"
                />
              </div>
            )}
            <div className={posterImageUrl ? 'md:col-span-8' : ''}>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider">
                <span className="rounded-full bg-brand/15 px-3 py-1 text-brand">
                  {opportunity.discipline} · {opportunity.category.replace('_', ' ')}
                </span>
                <span className="rounded-full bg-surface-2 px-3 py-1 text-text-muted">
                  {isExternalMethod
                    ? 'External Application'
                    : isEmailMethod
                      ? 'Email + MuviDB Embed'
                      : opportunity.audition_dates && opportunity.source_type === 'external'
                        ? 'Walk-In / Open Audition'
                        : 'Managed on MuviDB'}
                </span>
              </div>

              <h1 className="mt-4 font-heading text-2xl sm:text-4xl font-black text-text-primary">{opportunity.title}</h1>
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-text-muted">
                {opportunity.company ? (
                  <Link to={`/companies/${opportunity.company.id}`} className="text-brand hover:underline font-bold">
                    🏢 {opportunity.company.name} ↗
                  </Link>
                ) : opportunity.company_name ? (
                  <span>🏢 {opportunity.company_name}</span>
                ) : null}
                {opportunity.film ? (
                  <Link to={`/films/${opportunity.film.slug}`} className="text-sky-400 hover:underline font-bold">
                    🎬 {opportunity.film.title} {opportunity.film.year ? `(${opportunity.film.year})` : ''} ↗
                  </Link>
                ) : opportunity.production_title ? (
                  <span>🎬 {opportunity.production_title}</span>
                ) : null}
                <span>📍 {[opportunity.city, opportunity.country].filter(Boolean).join(', ')}</span>
                <span className="capitalize">💼 {opportunity.compensation_type}</span>
                {opportunity.application_deadline && (
                  <span>⏰ Deadline: {new Date(opportunity.application_deadline).toLocaleDateString()}</span>
                )}
              </div>

              {opportunity.audition_dates && (
                <div className="mt-5 rounded-xl border border-brand/30 bg-brand/10 p-4">
                  <div className="text-[11px] font-black uppercase tracking-wider text-brand">
                    Audition Date, Time &amp; Venue
                  </div>
                  <p className="mt-1 text-sm font-bold text-text-primary">{opportunity.audition_dates}</p>
                  {opportunity.apply_whatsapp && (
                    <p className="mt-1.5 text-xs text-text-secondary">
                      Contact / WhatsApp: <span className="font-bold text-text-primary">{opportunity.apply_whatsapp}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="mt-6 whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">
                {opportunity.description}
              </div>
            </div>
          </div>

          {isExternalMethod && (
            <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-amber-200">Apply directly via the publisher’s external portal.</p>
              <a
                href={opportunity.external_apply_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black"
              >
                Open Application Link ↗
              </a>
            </div>
          )}

          {isEmailMethod && (
            <div className="mt-6 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-text-primary">Apply via Email ({opportunity.apply_email})</p>
                <p className="text-[11px] text-sky-200">Select which MuviDB credits, bio &amp; profile link to embed in your email.</p>
              </div>
              <button
                type="button"
                onClick={() => openEmailEmbedModal(null)}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black"
              >
                Compose with MuviDB Profile
              </button>
            </div>
          )}

          {!isExternalMethod && !isEmailMethod && !isWalkInAudition && (!opportunity.roles || opportunity.roles.length === 0) && (
            <div className="mt-6">
              <button
                type="button"
                onClick={() => setApplyRole({ id: null, title: opportunity.title })}
                className="rounded-xl bg-brand px-5 py-3 text-sm font-bold text-black"
              >
                Apply with MuviDB
              </button>
            </div>
          )}
        </div>

        {/* Studio Track Record: Last Productions with Box Office / Views */}
        {opportunity.company && (
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-heading text-lg font-black text-text-primary">
                  About {opportunity.company.name} — Recent Productions
                </h2>
                <p className="text-xs text-text-muted">Verified MuviDB track record, views &amp; box office history</p>
              </div>
              <Link to={`/companies/${opportunity.company.id}`} className="text-xs font-bold text-brand hover:underline">
                View Studio Page →
              </Link>
            </div>

            {studioProds.length === 0 ? (
              <p className="text-xs text-text-muted">No linked releases indexed yet for this studio.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {studioProds.map((film) => {
                  const gross = film.box_office_worldwide || film.box_office_domestic;
                  return (
                    <Link
                      key={film.id}
                      to={`/films/${film.slug}`}
                      className="rounded-xl border border-border bg-surface-2 p-3 hover:border-brand/50 transition"
                    >
                      <div className="text-xs font-bold text-text-primary line-clamp-1">{film.title}</div>
                      <div className="text-[11px] text-text-muted">{film.year || 'TBA'}</div>
                      <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-bold">
                        {gross ? (
                          <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                            {film.box_office_currency || 'NGN'} {Number(gross).toLocaleString()}
                          </span>
                        ) : null}
                        {film.view_count ? (
                          <span className="rounded bg-surface-2 px-2 py-0.5 text-text-secondary">
                            {Number(film.view_count).toLocaleString()} views
                          </span>
                        ) : null}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Open Roles / Crew Positions */}
        {opportunity.roles?.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-heading text-xl font-black text-text-primary">
              Open Roles &amp; Crew Positions ({opportunity.roles.length})
            </h2>
            {opportunity.roles.map((role) => (
              <div
                key={role.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-border bg-surface p-5"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
                    {role.department.replace('_', ' ')}
                  </span>
                  <h3 className="mt-1 font-heading text-lg font-bold text-text-primary">{role.title}</h3>
                  {role.description && <p className="mt-1 text-xs text-text-muted">{role.description}</p>}
                  {(role.playing_age_min || role.playing_age_max || role.languages?.length > 0 || role.skills?.length > 0) && (
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-text-secondary">
                      {(role.playing_age_min || role.playing_age_max) && (
                        <span className="rounded bg-surface-2 px-2 py-0.5">
                          Ages {role.playing_age_min || '?'}–{role.playing_age_max || '?'}
                        </span>
                      )}
                      {role.languages?.map((l) => (
                        <span key={l} className="rounded bg-surface-2 px-2 py-0.5">{l}</span>
                      ))}
                      {role.skills?.map((s) => (
                        <span key={s} className="rounded bg-surface-2 px-2 py-0.5">{s}</span>
                      ))}
                    </div>
                  )}
                </div>
                {!isExternalMethod && !isWalkInAudition ? (
                  <button
                    type="button"
                    onClick={() => (isEmailMethod ? openEmailEmbedModal(role) : setApplyRole(role))}
                    className="shrink-0 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:opacity-90"
                  >
                    {isEmailMethod ? 'Email with MuviDB' : 'Apply for this role'}
                  </button>
                ) : isWalkInAudition ? (
                  <span className="shrink-0 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-text-secondary">
                    Walk-In Audition (In-Person)
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        )}
        <div className="rounded-xl border border-border bg-surface p-4 text-[11px] text-text-muted leading-relaxed">
          <strong className="text-text-primary">Disclaimer:</strong> MuviDB lists casting calls and crew opportunities for discovery only.
          MuviDB does not endorse third-party productions or act as an employer, agent, or contracting party. Always verify audition details and never pay upfront fees to audition.
        </div>
      </div>

      {/* Native Upwork-style Apply Modal */}
      {applyRole && !emailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-heading text-lg font-black text-text-primary">Apply: {applyRole.title}</h3>
              <button type="button" onClick={() => setApplyRole(null)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-bold" width="22" />
              </button>
            </div>
            <form onSubmit={handleApply} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Pitch / Cover Note *</label>
                <textarea
                  required
                  rows={4}
                  value={coverNote}
                  onChange={(e) => setCoverNote(e.target.value)}
                  placeholder="Highlight relevant credits, gear/software, or self-tape link..."
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Showreel / Portfolio URL</label>
                <input
                  type="url"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApplyRole(null)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-brand px-5 py-2 text-xs font-bold text-black disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Email + MuviDB Profile Embed Modal */}
      {emailModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 p-4 overflow-y-auto">
          <div className="my-auto w-full max-w-xl max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-heading text-lg font-black text-text-primary">Apply via Email — Embed MuviDB Profile</h3>
                <p className="text-[11px] text-text-muted mt-0.5">
                  Checked details are formatted directly into the email body when your mail app opens.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEmailModalOpen(false);
                  setApplyRole(null);
                }}
                className="text-text-muted hover:text-text-primary shrink-0"
              >
                <Icon icon="solar:close-circle-bold" width="22" />
              </button>
            </div>

            {myProfile && !myProfile.person && !myProfile.critic && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[11px] text-amber-200">
                No claimed MuviDB Talent or Critic profile is linked to your account yet, so only your intro and showreel URL will appear below.{' '}
                <Link to="/claim" className="font-bold underline text-amber-300">
                  Link or create a profile
                </Link>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-border bg-surface-2 p-3 text-xs">
              {[
                ['profileLink', 'Include MuviDB Public Profile Link'],
                ['bio', 'Include MuviDB Bio'],
                ['credits', myProfile?.critic ? 'Include Published Reviews' : 'Include Verified Film Credits'],
                ['reel', 'Include Showreel / Portfolio URL'],
              ].map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={embedChecks[key]}
                    onChange={(e) => setEmbedChecks({ ...embedChecks, [key]: e.target.checked })}
                    className="accent-brand"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            {embedChecks.reel && (
              <div>
                <label className="block text-[11px] font-bold text-text-secondary mb-1">
                  Showreel / Portfolio URL
                </label>
                <input
                  type="url"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="https://muvidb.com/@yourhandle or YouTube/Vimeo reel URL"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
                />
              </div>
            )}

            <textarea
              rows={3}
              value={coverNote}
              onChange={(e) => setCoverNote(e.target.value)}
              placeholder="Add a short personal intro..."
              className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
            />

            <div>
              <div className="flex items-center justify-between text-[11px] text-text-muted mb-1">
                <span className="font-semibold">Email Body Preview (included automatically)</span>
              </div>
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-black/50 p-3 text-[11px] text-text-secondary">
                {buildEmailPitch()}
              </pre>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(buildEmailPitch());
                  toast.success('Copied email pitch!');
                }}
                className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-primary"
              >
                Copy Pitch
              </button>
              <a
                href={`mailto:${encodeURIComponent(opportunity.apply_email)}?subject=${encodeURIComponent(
                  `Application: ${applyRole ? `${applyRole.title} — ` : ''}${opportunity.title}`
                )}&body=${encodeURIComponent(buildEmailPitch())}`}
                className="rounded-xl bg-brand px-5 py-2 text-xs font-bold text-black"
              >
                Open Email App ↗
              </a>
            </div>
          </div>
        </div>
      )}

      {deleteModalOpen && (
        <ConfirmModal
          title="Delete casting call?"
          message={`Delete "${opportunity.title}"? This will permanently remove the call and all applications.`}
          confirmLabel="Delete Call"
          isProcessing={ownerBusy}
          onConfirm={handleOwnerDelete}
          onCancel={() => setDeleteModalOpen(false)}
        />
      )}
    </div>
  );
}
