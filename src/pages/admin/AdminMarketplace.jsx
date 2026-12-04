import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';

export default function AdminMarketplace() {
  const [tab, setTab] = useState('opportunities'); // 'opportunities' | 'equipment' | 'reviews'
  const [opportunities, setOpportunities] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState(null); // { type: 'opportunities' | 'equipment', item }
  const [savingEdit, setSavingEdit] = useState(false);
  const [exaQuery, setExaQuery] = useState('');
  const [scoutingExa, setScoutingExa] = useState(false);
  const [exaReport, setExaReport] = useState(null);

  async function loadAll() {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const [oppRes, eqRes, revRes] = await Promise.all([
        fetch('/api/marketplace?resource=opportunities&admin_all=1&limit=60', { headers }).then((r) => r.json()),
        fetch('/api/marketplace?resource=equipment&admin_all=1&limit=60', { headers }).then((r) => r.json()),
        fetch('/api/marketplace?resource=equipment_reviews', { headers }).then((r) => r.json()),
      ]);
      setOpportunities(oppRes.opportunities || []);
      setEquipment(eqRes.equipment || []);
      setReviews(revRes.reviews || []);
    } catch {
      toast.error('Failed to load marketplace moderation queue');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function runExaCastingScout(e) {
    if (e) e.preventDefault();
    setScoutingExa(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=exa_scout', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          query: exaQuery.trim() || undefined,
          limit: 8,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Exa scout failed');
      setExaReport(data);
      setStatusFilter('pending_review');
      toast.success(
        `Staged ${data.insertedCount || 0} Exa draft(s) into Pending Review (${data.skippedDuplicates || 0} duplicates skipped).`,
      );
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Exa scout failed');
    } finally {
      setScoutingExa(false);
    }
  }

  async function moderateOpportunity(id, patch) {
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=opportunities', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update opportunity');
      toast.success('Opportunity updated');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function moderateEquipment(id, patch) {
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=equipment', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update equipment');
      toast.success('Equipment listing updated');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function deleteResource(resource, id, label) {
    if (!window.confirm(`Permanently delete "${label}"?`)) return;
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/marketplace?resource=${resource}&id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      toast.success('Deleted permanently');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editingItem) return;
    setSavingEdit(true);
    try {
      const { type, item } = editingItem;
      if (type === 'opportunities') {
        await moderateOpportunity(item.id, {
          title: item.title,
          city: item.city,
          description: item.description,
        });
      } else {
        await moderateEquipment(item.id, {
          title: item.title,
          city: item.city,
          daily_rate_minor: Math.round((Number(item.daily_rate_naira) || 0) * 100),
          description: item.description,
        });
      }
      setEditingItem(null);
    } finally {
      setSavingEdit(false);
    }
  }

  const filteredOpps = opportunities.filter((o) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending_review') return o.moderation_status === 'pending_review';
    return o.status === statusFilter;
  });

  const pendingOppCount = opportunities.filter((o) => o.moderation_status === 'pending_review').length;
  const pendingEqCount = equipment.filter((e) => !e.is_verified && e.moderation_status !== 'rejected').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-black text-text-primary">Marketplace Moderation</h1>
          <p className="text-xs text-text-muted">
            Verify, edit, pause, or delete casting calls, crew jobs, equipment listings, and equipment reviews.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/casting-calls"
            target="_blank"
            className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-bold text-text-primary hover:border-brand/40"
          >
            View Casting Calls →
          </Link>
          <Link
            to="/marketplace/opportunities/new"
            className="rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-black hover:opacity-90"
          >
            + Post Opportunity
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="text-[11px] font-bold uppercase text-text-muted">Total Opportunities</div>
          <div className="mt-1 text-2xl font-black text-text-primary">{opportunities.length}</div>
        </div>
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="text-[11px] font-bold uppercase text-amber-500">Pending Opp Review</div>
          <div className="mt-1 text-2xl font-black text-text-primary">{pendingOppCount}</div>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="text-[11px] font-bold uppercase text-text-muted">Equipment Listings</div>
          <div className="mt-1 text-2xl font-black text-text-primary">{equipment.length}</div>
        </div>
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4">
          <div className="text-[11px] font-bold uppercase text-sky-500">Equipment Reviews</div>
          <div className="mt-1 text-2xl font-black text-text-primary">{reviews.length}</div>
        </div>
      </div>

      {/* Tabs + Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('opportunities')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${
              tab === 'opportunities' ? 'bg-brand text-black' : 'bg-surface border border-border text-text-muted hover:text-text-primary'
            }`}
          >
            Opportunities ({opportunities.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('equipment')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${
              tab === 'equipment' ? 'bg-brand text-black' : 'bg-surface border border-border text-text-muted hover:text-text-primary'
            }`}
          >
            Equipment ({equipment.length}) {pendingEqCount > 0 ? `· ${pendingEqCount} unverified` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('reviews')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${
              tab === 'reviews' ? 'bg-brand text-black' : 'bg-surface border border-border text-text-muted hover:text-text-primary'
            }`}
          >
            Reviews ({reviews.length})
          </button>
        </div>

        {tab === 'opportunities' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-text-primary"
          >
            <option value="all">All Statuses</option>
            <option value="pending_review">Pending Review</option>
            <option value="published">Published</option>
            <option value="paused">Paused</option>
            <option value="archived">Archived / Rejected</option>
          </select>
        )}
      </div>

      {tab === 'opportunities' && (
        <form
          onSubmit={runExaCastingScout}
          className="flex flex-col md:flex-row md:items-center gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3.5"
        >
          <div className="flex items-center gap-2 shrink-0">
            <Icon icon="solar:radar-2-bold" className="text-emerald-400" width="18" />
            <div>
              <p className="text-xs font-black text-text-primary">Scout Opportunities with Exa</p>
              <p className="text-[11px] text-text-muted">Stages results strictly as unpublished drafts (pending review).</p>
            </div>
          </div>
          <input
            type="text"
            value={exaQuery}
            onChange={(e) => setExaQuery(e.target.value)}
            placeholder="Optional custom query (e.g. Nollywood Lagos casting call OR film grant 2026)"
            className="flex-1 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-text-primary outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={scoutingExa}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-black hover:bg-emerald-400 disabled:opacity-50 shrink-0"
          >
            <Icon
              icon={scoutingExa ? 'solar:refresh-linear' : 'solar:magnifer-zoom-in-bold'}
              className={scoutingExa ? 'animate-spin' : ''}
              width="15"
            />
            <span>{scoutingExa ? 'Scouting Exa...' : 'Scout Pending Drafts'}</span>
          </button>
          {exaReport && (
            <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
              +{exaReport.insertedCount} staged ({exaReport.skippedDuplicates} skipped)
            </span>
          )}
        </form>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl bg-surface animate-pulse" />
      ) : tab === 'opportunities' ? (
        filteredOpps.length === 0 ? (
          <p className="text-sm text-text-muted">No opportunities in this filter.</p>
        ) : (
          <div className="space-y-3">
            {filteredOpps.map((opp) => (
              <div
                key={opp.id}
                className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-2xl border border-border bg-surface p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase">
                    <span className="text-brand">{opp.discipline} · {opp.category?.replace('_', ' ')}</span>
                    <span className="rounded bg-surface-2 px-2 py-0.5 text-text-secondary">{opp.status}</span>
                    <span
                      className={`rounded px-2 py-0.5 ${
                        opp.moderation_status === 'approved'
                          ? 'bg-emerald-500/20 text-emerald-500'
                          : opp.moderation_status === 'rejected'
                          ? 'bg-red-500/20 text-red-500'
                          : 'bg-amber-500/20 text-amber-500'
                      }`}
                    >
                      {opp.moderation_status}
                    </span>
                    {opp.source_platform === 'exa' && (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-400">
                        Exa Draft · Review Before Publish
                      </span>
                    )}
                    {opp.is_verified && (
                      <span className="inline-flex items-center gap-1 text-emerald-500">
                        <Icon icon="solar:verified-check-bold" width="13" /> Verified
                      </span>
                    )}
                  </div>
                  <Link
                    to={`/marketplace/opportunities/${opp.slug}`}
                    target="_blank"
                    className="block font-heading text-base font-bold text-text-primary hover:text-brand"
                  >
                    {opp.title}
                  </Link>
                  <p className="text-xs text-text-muted">
                    {opp.company_name || opp.recruiter_name || 'Independent'} · {opp.city}, {opp.country} ·{' '}
                    {opp.application_method === 'walk_in' ? 'Walk-in Audition' : opp.application_method}
                    {opp.source_url && (
                      <>
                        {' · '}
                        <a
                          href={opp.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-emerald-400 hover:underline"
                        >
                          Inspect Source ↗
                        </a>
                      </>
                    )}
                  </p>
                  {opp.original_text && (
                    <div className="mt-2 rounded-xl border border-border/70 bg-surface-2/60 p-2.5 text-[11px] text-text-secondary whitespace-pre-line max-w-2xl">
                      {opp.original_text}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingItem({ type: 'opportunities', item: { ...opp } })}
                    className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand/40"
                  >
                    Edit
                  </button>
                  {opp.moderation_status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() =>
                        moderateOpportunity(opp.id, {
                          moderation_status: 'approved',
                          status: 'published',
                          is_verified: true,
                        })
                      }
                      className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-500 hover:bg-emerald-500/30"
                    >
                      Approve &amp; Publish
                    </button>
                  )}
                  {opp.status !== 'paused' && (
                    <button
                      type="button"
                      onClick={() => moderateOpportunity(opp.id, { status: 'paused' })}
                      className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-500 hover:bg-amber-500/30"
                    >
                      Pause
                    </button>
                  )}
                  {opp.moderation_status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() =>
                        moderateOpportunity(opp.id, { moderation_status: 'rejected', status: 'archived' })
                      }
                      className="rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-500 hover:bg-red-500/30"
                    >
                      Reject
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteResource('opportunities', opp.id, opp.title)}
                    className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : tab === 'equipment' ? (
        equipment.length === 0 ? (
          <p className="text-sm text-text-muted">No equipment listings yet.</p>
        ) : (
          <div className="space-y-3">
            {equipment.map((item) => (
              <div
                key={item.id}
                className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-2xl border border-border bg-surface p-4"
              >
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase">
                    <span className="text-sky-500">{item.category.replace('_', ' ')}</span>
                    <span className="rounded bg-surface-2 px-2 py-0.5 text-text-secondary">{item.status}</span>
                    <span
                      className={`rounded px-2 py-0.5 ${
                        item.is_verified ? 'bg-emerald-500/20 text-emerald-500' : 'bg-amber-500/20 text-amber-500'
                      }`}
                    >
                      {item.is_verified ? 'Verified' : 'Unverified'}
                    </span>
                  </div>
                  <div className="mt-1 text-base font-bold text-text-primary">{item.title}</div>
                  <div className="text-xs text-text-muted">
                    {item.vendor_name} · {item.city} · {item.currency}{' '}
                    {(Number(item.daily_rate_minor || 0) / 100).toLocaleString()}/day
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingItem({
                        type: 'equipment',
                        item: { ...item, daily_rate_naira: Math.round(Number(item.daily_rate_minor || 0) / 100) },
                      })
                    }
                    className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand/40"
                  >
                    Edit
                  </button>
                  {!item.is_verified && (
                    <button
                      type="button"
                      onClick={() =>
                        moderateEquipment(item.id, {
                          is_verified: true,
                          moderation_status: 'approved',
                          status: 'published',
                        })
                      }
                      className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-500"
                    >
                      Approve &amp; Verify
                    </button>
                  )}
                  {item.status !== 'paused' && (
                    <button
                      type="button"
                      onClick={() => moderateEquipment(item.id, { status: 'paused' })}
                      className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-500"
                    >
                      Pause
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteResource('equipment', item.id, item.title)}
                    className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : reviews.length === 0 ? (
        <p className="text-sm text-text-muted">No equipment reviews posted yet.</p>
      ) : (
        <div className="space-y-3">
          {reviews.map((rev) => (
            <div key={rev.id} className="rounded-2xl border border-border bg-surface p-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-text-primary">
                  {rev.equipment?.title || 'Equipment'} · <span className="text-amber-500">★ {rev.rating}</span>
                </p>
                <p className="text-xs text-text-muted">
                  By {rev.reviewer_name || 'Member'} · {rev.created_at ? new Date(rev.created_at).toLocaleDateString() : ''}
                </p>
                {rev.comment && <p className="mt-1 text-xs text-text-secondary">{rev.comment}</p>}
              </div>
              <button
                type="button"
                onClick={() => deleteResource('equipment_review', rev.id, 'this review')}
                className="shrink-0 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleSaveEdit} className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-text-primary">
                Edit {editingItem.type === 'opportunities' ? 'Opportunity' : 'Equipment'}
              </h2>
              <button type="button" onClick={() => setEditingItem(null)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-linear" width="20" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-text-muted">Title</label>
                <input
                  required
                  value={editingItem.item.title || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, item: { ...editingItem.item, title: e.target.value } })}
                  className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-text-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-text-muted">City</label>
                  <input
                    value={editingItem.item.city || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, item: { ...editingItem.item, city: e.target.value } })}
                    className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-text-primary"
                  />
                </div>
                {editingItem.type === 'equipment' && (
                  <div>
                    <label className="font-semibold text-text-muted">Daily Rate ({editingItem.item.currency || 'NGN'})</label>
                    <input
                      type="number"
                      value={editingItem.item.daily_rate_naira ?? 0}
                      onChange={(e) => setEditingItem({ ...editingItem, item: { ...editingItem.item, daily_rate_naira: e.target.value } })}
                      className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-text-primary"
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="font-semibold text-text-muted">Description</label>
                <textarea
                  rows={4}
                  value={editingItem.item.description || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, item: { ...editingItem.item, description: e.target.value } })}
                  className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-text-primary"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingEdit}
              className="w-full rounded-xl bg-brand py-2.5 text-xs font-bold text-black hover:brightness-110 disabled:opacity-50"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
