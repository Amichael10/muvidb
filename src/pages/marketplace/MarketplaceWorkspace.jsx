import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';

const STATUS_PILL = {
  submitted: 'bg-zinc-500/15 text-text-secondary',
  under_review: 'bg-sky-500/15 text-sky-400',
  shortlisted: 'bg-amber-500/15 text-amber-400',
  audition_requested: 'bg-purple-500/15 text-purple-400',
  hired: 'bg-emerald-500/15 text-emerald-400',
  rejected: 'bg-red-500/15 text-red-400',
  withdrawn: 'bg-zinc-500/15 text-text-muted',
  requested: 'bg-sky-500/15 text-sky-400',
  quoted: 'bg-amber-500/15 text-amber-400',
  confirmed: 'bg-emerald-500/15 text-emerald-400',
  completed: 'bg-emerald-500/15 text-emerald-300',
  declined: 'bg-red-500/15 text-red-400',
};

export default function MarketplaceWorkspace() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState('applications'); // 'applications' | 'recruiter' | 'vendor'
  const isProOrCompany = user?.role === 'professional' || user?.hasCompany || user?.role === 'admin' || user?.role === 'admin_limited';
  const backPath = user?.hasCompany ? '/company/dashboard' : user?.role === 'professional' ? '/pro-dashboard' : '/dashboard';
  const backLabel = user?.hasCompany ? '← Company Studio' : user?.role === 'professional' ? '← Pro Studio' : '← Dashboard';
  const [myApps, setMyApps] = useState([]);
  const [recruiterApps, setRecruiterApps] = useState([]);
  const [vendorEnquiries, setVendorEnquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [drawerItem, setDrawerItem] = useState(null); // { type, row }

  async function loadAll() {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const [a1, a2, v1] = await Promise.all([
        fetch('/api/marketplace?resource=applications&mode=mine', { headers }).then((r) => r.json()),
        fetch('/api/marketplace?resource=applications&mode=recruiter', { headers }).then((r) => r.json()),
        fetch('/api/marketplace?resource=equipment_enquiries&mode=vendor', { headers }).then((r) => r.json()),
      ]);
      setMyApps(a1.applications || []);
      setRecruiterApps(a2.applications || []);
      setVendorEnquiries(v1.enquiries || []);
    } catch {
      toast.error('Failed to load marketplace workspace');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    setSelectedIds(new Set());
    setDrawerItem(null);
  }, [tab]);

  async function updateAppStatus(id, status) {
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=applications', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('Update failed');
      toast.success(`Application updated: ${status.replace(/_/g, ' ')}`);
      if (drawerItem?.row?.id === id) {
        setDrawerItem((prev) => (prev ? { ...prev, row: { ...prev.row, status } } : null));
      }
      loadAll();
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
      toast.success(`Enquiry updated: ${status}`);
      if (drawerItem?.row?.id === id) {
        setDrawerItem((prev) => (prev ? { ...prev, row: { ...prev.row, status } } : null));
      }
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function bulkUpdateRecruiter(status) {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    await Promise.all(ids.map((id) => updateAppStatus(id, status)));
    setSelectedIds(new Set());
  }

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (tab === 'applications') {
      return myApps.filter(
        (a) =>
          !q ||
          (a.opportunity?.title || '').toLowerCase().includes(q) ||
          (a.role?.title || '').toLowerCase().includes(q)
      );
    }
    if (tab === 'recruiter') {
      return recruiterApps.filter(
        (a) =>
          !q ||
          (a.applicant_name || '').toLowerCase().includes(q) ||
          (a.opportunity?.title || '').toLowerCase().includes(q) ||
          (a.role?.title || '').toLowerCase().includes(q)
      );
    }
    return vendorEnquiries.filter(
      (e) =>
        !q ||
        (e.equipment?.title || '').toLowerCase().includes(q) ||
        (e.requester_name || '').toLowerCase().includes(q)
    );
  }, [tab, search, myApps, recruiterApps, vendorEnquiries]);

  if (!authLoading && user && !isProOrCompany) {
    return <Navigate to="/marketplace" replace />;
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary px-4 pt-[88px] pb-24 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header + Inline KPIs (2nd Reference Notion Table Style) */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end justify-between border-b border-border pb-5">
          <div>
            <Link to={backPath} className="text-xs font-semibold text-brand hover:underline">
              {backLabel}
            </Link>
            <h1 className="mt-1 font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
              Pipeline &amp; Workspace
            </h1>
            <p className="mt-1 text-xs text-text-muted">
              Review applications, manage casting pipelines, and respond to gear enquiries.
            </p>
          </div>

          <div className="flex items-center gap-6">
            <div>
              <p className="text-[11px] font-medium text-text-muted">My Applications</p>
              <p className="text-xl font-bold text-text-primary">{myApps.length}</p>
            </div>
            <div className="h-8 w-px bg-surface-2" />
            <div>
              <p className="text-[11px] font-medium text-text-muted">Applicants</p>
              <p className="text-xl font-bold text-text-primary">{recruiterApps.length}</p>
            </div>
            <div className="h-8 w-px bg-surface-2" />
            <div>
              <p className="text-[11px] font-medium text-text-muted">Enquiries</p>
              <p className="text-xl font-bold text-text-primary">{vendorEnquiries.length}</p>
            </div>
          </div>
        </div>

        {/* Tabs + Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              ['applications', `My Applications (${myApps.length})`],
              ['recruiter', `Recruiter Pipeline (${recruiterApps.length})`],
              ['vendor', `Equipment Enquiries (${vendorEnquiries.length})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  tab === key
                    ? 'bg-brand text-black font-bold'
                    : 'bg-surface border border-border text-text-muted hover:text-text-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Icon icon="solar:magnifer-linear" width="15" className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter rows..."
              className="w-full rounded-xl border border-border bg-surface pl-9 pr-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-brand/40 focus:outline-none"
            />
          </div>
        </div>

        {/* Notion-Clean Data Table */}
        {loading ? (
          <div className="h-56 rounded-2xl bg-surface animate-pulse" />
        ) : filteredRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center">
            <p className="text-sm text-text-muted">No matching records in this view yet.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface-2/60 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  <tr>
                    {tab === 'recruiter' && <th className="w-10 py-3 pl-4 pr-2" />}
                    <th className="px-4 py-3">
                      {tab === 'applications' ? 'Opportunity' : tab === 'recruiter' ? 'Applicant' : 'Equipment'}
                    </th>
                    <th className="px-4 py-3">
                      {tab === 'applications' ? 'Role' : tab === 'recruiter' ? 'Project / Role' : 'Requester'}
                    </th>
                    <th className="px-4 py-3">
                      {tab === 'vendor' ? 'Dates & Quote' : 'Note'}
                    </th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {filteredRows.map((row) => {
                    const isChecked = selectedIds.has(row.id);
                    const statusClass = STATUS_PILL[row.status] || 'bg-surface-2 text-text-secondary';

                    return (
                      <tr
                        key={row.id}
                        onClick={() => setDrawerItem({ type: tab, row })}
                        className="cursor-pointer transition hover:bg-white/[0.03]"
                      >
                        {tab === 'recruiter' && (
                          <td className="py-3.5 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelect(row.id)}
                              className="h-3.5 w-3.5 rounded border-border bg-surface-2 accent-[#FF5A1F]"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3.5 font-semibold text-text-primary">
                          {tab === 'applications'
                            ? row.opportunity?.title || 'Opportunity'
                            : tab === 'recruiter'
                            ? row.applicant_name || 'Applicant'
                            : row.equipment?.title || 'Equipment'}
                        </td>
                        <td className="px-4 py-3.5 text-text-secondary">
                          {tab === 'applications'
                            ? row.role?.title || 'General'
                            : tab === 'recruiter'
                            ? `${row.opportunity?.title || 'Call'}${row.role?.title ? ` · ${row.role.title}` : ''}`
                            : row.requester_name || 'Filmmaker'}
                        </td>
                        <td className="px-4 py-3.5 text-text-muted max-w-xs truncate">
                          {tab === 'vendor'
                            ? `${row.start_date} → ${row.end_date} · ${row.currency} ${(Number(row.quoted_total_minor || 0) / 100).toLocaleString()}`
                            : row.cover_note || row.applicant_profession || '—'}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusClass}`}>
                            {String(row.status || '').replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDrawerItem({ type: tab, row });
                            }}
                            className="rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-text-secondary hover:border-brand/40 hover:text-text-primary"
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Floating Multi-Select Action Bar (2nd Reference) */}
      {tab === 'recruiter' && selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 flex items-center gap-2 rounded-2xl border border-border bg-surface-2/95 px-4 py-2.5 text-xs shadow-2xl backdrop-blur-xl">
          <span className="font-bold text-text-primary pr-2 border-r border-border">
            Selected: {selectedIds.size}
          </span>
          <button
            type="button"
            onClick={() => bulkUpdateRecruiter('shortlisted')}
            className="rounded-lg px-2.5 py-1 font-semibold text-amber-400 hover:bg-surface-2"
          >
            Shortlist
          </button>
          <button
            type="button"
            onClick={() => bulkUpdateRecruiter('audition_requested')}
            className="rounded-lg px-2.5 py-1 font-semibold text-purple-400 hover:bg-surface-2"
          >
            Request Audition
          </button>
          <button
            type="button"
            onClick={() => bulkUpdateRecruiter('hired')}
            className="rounded-lg px-2.5 py-1 font-semibold text-emerald-400 hover:bg-surface-2"
          >
            Mark Hired
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="ml-1 rounded-lg bg-white text-black px-3 py-1 font-bold hover:opacity-90"
          >
            Discard
          </button>
        </div>
      )}

      {/* Slide-Over Detail & Edit Drawer (2nd Reference) */}
      {drawerItem && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs" onClick={() => setDrawerItem(null)}>
          <div
            className="h-full w-full max-w-md border-l border-border bg-surface p-6 shadow-2xl overflow-y-auto space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-brand uppercase tracking-wider">
                  {drawerItem.type === 'applications'
                    ? 'Application Details'
                    : drawerItem.type === 'recruiter'
                    ? 'Applicant Profile'
                    : 'Rental Enquiry'}
                </p>
                <h2 className="mt-1 truncate font-heading text-xl font-bold text-text-primary">
                  {drawerItem.type === 'applications'
                    ? drawerItem.row.opportunity?.title
                    : drawerItem.type === 'recruiter'
                    ? drawerItem.row.applicant_name
                    : drawerItem.row.equipment?.title}
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  {drawerItem.type === 'vendor'
                    ? `Requested by ${drawerItem.row.requester_name}`
                    : drawerItem.row.role?.title || drawerItem.row.applicant_profession || 'General'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerItem(null)}
                className="rounded-lg p-1.5 text-text-muted hover:bg-surface-2 hover:text-text-primary"
              >
                <Icon icon="solar:close-circle-linear" width="20" />
              </button>
            </div>

            {/* Editable Status */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-text-muted">Status</label>
              {drawerItem.type === 'recruiter' ? (
                <select
                  value={drawerItem.row.status}
                  onChange={(e) => updateAppStatus(drawerItem.row.id, e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs font-semibold text-text-primary"
                >
                  <option value="submitted">Submitted</option>
                  <option value="under_review">Under Review</option>
                  <option value="shortlisted">Shortlisted</option>
                  <option value="audition_requested">Audition Requested</option>
                  <option value="hired">Hired</option>
                  <option value="rejected">Rejected</option>
                </select>
              ) : drawerItem.type === 'vendor' ? (
                <select
                  value={drawerItem.row.status}
                  onChange={(e) => updateEnquiryStatus(drawerItem.row.id, e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs font-semibold text-text-primary"
                >
                  <option value="requested">Requested</option>
                  <option value="quoted">Quoted</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="declined">Declined</option>
                </select>
              ) : (
                <div className="flex items-center justify-between rounded-xl border border-border bg-surface-2 px-3.5 py-2.5">
                  <span className="text-xs font-semibold capitalize text-text-primary">
                    {String(drawerItem.row.status || '').replace(/_/g, ' ')}
                  </span>
                  {drawerItem.row.status === 'submitted' && (
                    <button
                      type="button"
                      onClick={() => updateAppStatus(drawerItem.row.id, 'withdrawn')}
                      className="text-xs font-semibold text-red-400 hover:underline"
                    >
                      Withdraw
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Details / Notes */}
            <div className="space-y-3 rounded-2xl border border-border bg-surface-2 p-4 text-xs">
              <p className="font-semibold text-text-secondary">Notes &amp; Submission</p>
              <p className="leading-relaxed text-text-muted">
                {drawerItem.row.cover_note || drawerItem.row.project_note || 'No additional notes provided.'}
              </p>
              {drawerItem.type === 'vendor' && (
                <div className="border-t border-border pt-3 space-y-1 text-text-secondary">
                  <p>Dates: {drawerItem.row.start_date} to {drawerItem.row.end_date}</p>
                  <p>
                    Estimated Total: {drawerItem.row.currency}{' '}
                    {(Number(drawerItem.row.quoted_total_minor || 0) / 100).toLocaleString()}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
