import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import ConfirmModal from '../admin/ConfirmModal';
import CastingAlertsFollowModal from '../marketplace/CastingAlertsFollowModal';

const STATE_BADGE = {
  published: 'bg-emerald-500/15 text-emerald-500',
  approved: 'bg-emerald-500/15 text-emerald-500',
  pending: 'bg-amber-500/15 text-amber-500',
  pending_review: 'bg-amber-500/15 text-amber-500',
  draft: 'bg-surface-2 text-text-muted border border-border',
  closed: 'bg-red-500/15 text-red-500',
  rejected: 'bg-red-500/15 text-red-500',
  submitted: 'bg-sky-500/15 text-sky-500',
  under_review: 'bg-sky-500/15 text-sky-500',
  shortlisted: 'bg-amber-500/15 text-amber-500',
  audition_requested: 'bg-purple-500/15 text-purple-500',
  hired: 'bg-emerald-500/15 text-emerald-500',
  withdrawn: 'bg-surface-2 text-text-muted',
  requested: 'bg-sky-500/15 text-sky-500',
  quoted: 'bg-amber-500/15 text-amber-500',
  confirmed: 'bg-emerald-500/15 text-emerald-500',
  completed: 'bg-emerald-500/15 text-emerald-500',
  declined: 'bg-red-500/15 text-red-500',
};

export default function ProMarketplaceTab({ mode = 'casting' }) {
  const { user } = useAuth();
  const isCasting = mode === 'casting';
  const [subTab, setSubTab] = useState(isCasting ? 'postings' : 'gear');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [showCastingAlertsModal, setShowCastingAlertsModal] = useState(false);

  const [myOpps, setMyOpps] = useState([]);
  const [myApps, setMyApps] = useState([]);
  const [recruiterApps, setRecruiterApps] = useState([]);
  const [myGear, setMyGear] = useState([]);
  const [vendorEnquiries, setVendorEnquiries] = useState([]);
  const [busyOppId, setBusyOppId] = useState(null);
  const [pendingDeleteOpp, setPendingDeleteOpp] = useState(null);

  useEffect(() => {
    setSubTab(isCasting ? 'postings' : 'gear');
    setSearch('');
    setStatusFilter('all');
  }, [isCasting]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders();
      if (isCasting) {
        const [oppsRes, mineRes, recRes] = await Promise.all([
          fetch('/api/marketplace?resource=opportunities&mine=1', { headers }).then((r) => r.json()),
          fetch('/api/marketplace?resource=applications&mode=mine', { headers }).then((r) => r.json()),
          fetch('/api/marketplace?resource=applications&mode=recruiter', { headers }).then((r) => r.json()),
        ]);
        setMyOpps(oppsRes.opportunities || []);
        setMyApps(mineRes.applications || []);
        setRecruiterApps(recRes.applications || []);
      } else {
        const [gearRes, enqRes] = await Promise.all([
          fetch('/api/marketplace?resource=equipment&mine=1', { headers }).then((r) => r.json()),
          fetch('/api/marketplace?resource=equipment_enquiries&mode=vendor', { headers }).then((r) => r.json()),
        ]);
        setMyGear(gearRes.equipment || []);
        setVendorEnquiries(enqRes.enquiries || []);
      }
    } catch {
      toast.error('Failed to load your marketplace items');
    } finally {
      setLoading(false);
    }
  }, [isCasting]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function updateAppStatus(id, status) {
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=applications', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('Update failed');
      toast.success(`Updated to ${status.replace(/_/g, ' ')}`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function updateEnquiryStatus(id, status) {
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=equipment_enquiry', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('Update failed');
      toast.success(`Enquiry updated to ${status}`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function toggleOpportunityStatus(item, nextStatus) {
    setBusyOppId(item.id);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=opportunities', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id: item.id, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update casting call status');
      setMyOpps((prev) => prev.map((o) => (o.id === item.id ? { ...o, status: nextStatus } : o)));
      toast.success(nextStatus === 'closed' ? 'Casting call closed.' : 'Casting call published live.');
    } catch (err) {
      toast.error(err.message || 'Update failed');
    } finally {
      setBusyOppId(null);
    }
  }

  async function confirmDeleteOpportunity() {
    const item = pendingDeleteOpp;
    if (!item) return;
    setBusyOppId(item.id);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/marketplace?resource=opportunities&id=${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete casting call');
      setMyOpps((prev) => prev.filter((o) => o.id !== item.id));
      setPendingDeleteOpp(null);
      toast.success('Casting call deleted.');
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    } finally {
      setBusyOppId(null);
    }
  }

  const currentItems = useMemo(() => {
    if (isCasting) {
      if (subTab === 'postings') return myOpps;
      if (subTab === 'applications') return myApps;
      return recruiterApps;
    }
    return subTab === 'gear' ? myGear : vendorEnquiries;
  }, [isCasting, subTab, myOpps, myApps, recruiterApps, myGear, vendorEnquiries]);

  const statusOptions = useMemo(() => {
    const set = new Set();
    currentItems.forEach((item) => {
      if (item.status) set.add(item.status);
    });
    return ['all', ...Array.from(set)];
  }, [currentItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return currentItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        item.title,
        item.city,
        item.category,
        item.opportunity?.title,
        item.role?.title,
        item.applicant_name,
        item.equipment?.title,
        item.requester_name,
        item.brand,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [currentItems, search, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Header + Main Marketplace CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
        <div>
          <h2 className="font-heading text-lg font-bold text-text-primary">
            {isCasting ? 'My Casting & Crew Workspace' : 'My Equipment Rentals & Enquiries'}
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">
            {isCasting
              ? 'Manage your posted opportunities, track applications you sent, and review incoming applicants.'
              : 'Track your listed production gear (including pending approvals) and respond to rental requests.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isCasting && (
            <button
              type="button"
              onClick={() => setShowCastingAlertsModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-3.5 py-2 text-xs font-bold text-[#25D366] hover:bg-[#25D366]/20 transition"
            >
              <Icon icon="logos:whatsapp-icon" width="14" />
              <span>Follow Alerts</span>
            </button>
          )}
          <Link
            to={isCasting ? '/marketplace/opportunities' : '/marketplace/equipment'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-semibold text-text-primary hover:border-brand/40 transition"
          >
            <span>Main Marketplace</span>
            <Icon icon="solar:arrow-right-up-linear" width="14" />
          </Link>
          <Link
            to={isCasting ? '/marketplace/opportunities/new' : '/marketplace/equipment/new'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110 transition"
          >
            <Icon icon="solar:add-circle-bold" width="15" />
            <span>{isCasting ? 'Post Opportunity' : 'List Equipment'}</span>
          </Link>
        </div>
      </div>

      {/* Sub-tabs + Search + Status Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(isCasting
            ? [
                ['postings', `My Postings (${myOpps.length})`],
                ['applications', `My Applications (${myApps.length})`],
                ['applicants', `Applicants (${recruiterApps.length})`],
              ]
            : [
                ['gear', `My Gear Postings (${myGear.length})`],
                ['enquiries', `Incoming Enquiries (${vendorEnquiries.length})`],
              ]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setSubTab(key);
                setStatusFilter('all');
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                subTab === key
                  ? 'bg-brand text-black font-bold'
                  : 'border border-border bg-surface text-text-secondary hover:text-text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Icon icon="solar:magnifer-linear" width="14" className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="w-full rounded-xl border border-border bg-surface pl-8 pr-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text-primary focus:border-brand focus:outline-none"
          >
            {statusOptions.map((st) => (
              <option key={st} value={st}>
                {st === 'all' ? 'All states' : st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="h-44 rounded-2xl bg-surface animate-pulse" />
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-brand">
            <Icon
              icon={
                isCasting && subTab === 'applications'
                  ? 'solar:document-text-linear'
                  : isCasting
                  ? 'solar:case-minimalistic-linear'
                  : 'solar:camera-linear'
              }
              width="24"
            />
          </div>
          <h3 className="text-sm font-bold text-text-primary">
            {search || statusFilter !== 'all'
              ? 'No matching items'
              : isCasting && subTab === 'postings'
              ? 'No posted opportunities yet'
              : isCasting && subTab === 'applications'
              ? 'No applications yet'
              : isCasting
              ? 'No applicants yet'
              : subTab === 'gear'
              ? 'No equipment listed yet'
              : 'No rental enquiries yet'}
          </h3>
          <p className="mx-auto max-w-sm text-xs text-text-muted">
            {search || statusFilter !== 'all'
              ? 'Try clearing your search or switching the state filter.'
              : isCasting && subTab === 'postings'
              ? 'Post a casting call or crew brief to start receiving applications.'
              : isCasting && subTab === 'applications'
              ? 'Explore open casting calls and apply directly with your MuviDB profile.'
              : isCasting
              ? 'Applicants for your posted casting and crew calls will appear here.'
              : subTab === 'gear'
              ? 'List your cameras, lenses, lighting, or studio space to receive rental enquiries.'
              : 'Incoming rental enquiries from filmmakers will appear here.'}
          </p>
          <Link
            to={
              isCasting && subTab === 'applications'
                ? '/marketplace/opportunities'
                : isCasting
                ? '/marketplace/opportunities/new'
                : '/marketplace/equipment/new'
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110 transition"
          >
            <Icon icon="solar:add-circle-bold" width="15" />
            <span>
              {isCasting && subTab === 'applications'
                ? 'Browse Open Calls'
                : isCasting
                ? 'Post Your First Opportunity'
                : 'List Your First Equipment'}
            </span>
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-hairline">
          {filteredItems.map((item) => {
            const badgeTone = STATE_BADGE[item.status] || 'bg-surface-2 text-text-muted';
            const statusLabel = String(item.status || 'pending').replace(/_/g, ' ');

            if (isCasting && subTab === 'postings') {
              const isBusy = busyOppId === item.id;
              const isClosed = item.status === 'closed' || item.status === 'draft';
              const thumb = item.poster_url || item.film?.poster_url || item.company?.logo_url;
              return (
                <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-surface-2/50 transition">
                  <div className="flex items-center gap-3 min-w-0">
                    {thumb && (
                      <img src={thumb} alt="" className="h-12 w-10 rounded-lg object-cover border border-border shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link to={`/marketplace/opportunities/${item.slug}`} className="truncate text-sm font-bold text-text-primary hover:text-brand">
                          {item.title}
                        </Link>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${badgeTone}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {(item.category || item.opportunity_type || 'casting call').replace(/_/g, ' ')} · {item.city || 'Remote'} · {item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to={`/marketplace/opportunities/new?edit=${encodeURIComponent(item.slug)}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand/50 transition"
                    >
                      <Icon icon="solar:pen-linear" width="13" />
                      <span>Edit</span>
                    </Link>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => toggleOpportunityStatus(item, isClosed ? 'published' : 'closed')}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-50 transition"
                    >
                      <Icon icon={isClosed ? 'solar:play-circle-linear' : 'solar:pause-circle-linear'} width="13" />
                      <span>{isClosed ? 'Publish' : 'Close'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setPendingDeleteOpp(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/20 disabled:opacity-50 transition"
                    >
                      <Icon icon="solar:trash-bin-trash-linear" width="13" />
                      <span>{isBusy ? '...' : 'Delete'}</span>
                    </button>
                    <Link
                      to={`/marketplace/opportunities/${item.slug}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand/40"
                    >
                      <span>View</span>
                    </Link>
                  </div>
                </div>
              );
            }

            if (isCasting && subTab === 'applications') {
              return (
                <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-surface-2/50 transition">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-text-primary">{item.opportunity?.title || 'Opportunity'}</p>
                    <p className="mt-0.5 text-xs text-text-muted">Role: {item.role?.title || 'General'}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${badgeTone}`}>
                      {statusLabel}
                    </span>
                    {item.status === 'submitted' && (
                      <button
                        type="button"
                        onClick={() => updateAppStatus(item.id, 'withdrawn')}
                        className="text-xs font-semibold text-red-500 hover:underline"
                      >
                        Withdraw
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            if (isCasting && subTab === 'applicants') {
              return (
                <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-surface-2/50 transition">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-text-primary">
                      {item.applicant_name} {item.applicant_profession ? `· ${item.applicant_profession}` : ''}
                    </p>
                    <p className="text-xs text-brand">
                      {item.opportunity?.title} {item.role?.title ? `→ ${item.role.title}` : ''}
                    </p>
                    {item.cover_note && <p className="mt-1 text-xs text-text-muted line-clamp-2">{item.cover_note}</p>}
                  </div>
                  <select
                    value={item.status}
                    onChange={(e) => updateAppStatus(item.id, e.target.value)}
                    className="shrink-0 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary"
                  >
                    <option value="submitted">Submitted</option>
                    <option value="under_review">Under Review</option>
                    <option value="shortlisted">Shortlisted</option>
                    <option value="audition_requested">Audition Requested</option>
                    <option value="hired">Hired</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              );
            }

            if (!isCasting && subTab === 'gear') {
              const dailyRate = Number(item.daily_rate_minor || 0) / 100;
              return (
                <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-surface-2/50 transition">
                  <div className="flex items-center gap-3 min-w-0">
                    {item.photos?.[0] && (
                      <img src={item.photos[0]} alt={item.title} className="h-12 w-12 rounded-xl object-cover border border-border shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link to={`/marketplace/equipment/${item.slug}`} className="truncate text-sm font-bold text-text-primary hover:text-brand">
                          {item.title}
                        </Link>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${badgeTone}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {item.category?.replace(/_/g, ' ')} · {item.city || 'Lagos'} · {dailyRate > 0 ? `${item.currency} ${dailyRate.toLocaleString()}/day` : 'Quote'}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/marketplace/equipment/${item.slug}`}
                    className="shrink-0 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand/40"
                  >
                    View Listing
                  </Link>
                </div>
              );
            }

            return (
              <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-surface-2/50 transition">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-text-primary">{item.equipment?.title || 'Equipment'}</p>
                  <p className="text-xs text-text-muted">
                    From {item.requester_name} · {item.start_date} to {item.end_date} · {item.currency}{' '}
                    {(Number(item.quoted_total_minor || 0) / 100).toLocaleString()}
                  </p>
                  {item.project_note && <p className="mt-1 text-xs text-text-secondary">{item.project_note}</p>}
                </div>
                <select
                  value={item.status}
                  onChange={(e) => updateEnquiryStatus(item.id, e.target.value)}
                  className="shrink-0 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary"
                >
                  <option value="requested">Requested</option>
                  <option value="quoted">Quoted</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="declined">Declined</option>
                </select>
              </div>
            );
          })}
        </div>
      )}

      {pendingDeleteOpp && (
        <ConfirmModal
          title="Delete casting call?"
          message={`Delete "${pendingDeleteOpp.title}"? This will permanently remove the call, its roles, and all submitted applications.`}
          confirmLabel="Delete Call"
          isProcessing={busyOppId === pendingDeleteOpp.id}
          onConfirm={confirmDeleteOpportunity}
          onCancel={() => setPendingDeleteOpp(null)}
        />
      )}

      {isCasting && (
        <CastingAlertsFollowModal
          isOpen={showCastingAlertsModal}
          onClose={() => setShowCastingAlertsModal(false)}
          user={user}
        />
      )}
    </div>
  );
}
