import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { authHeaders } from '../../lib/apiAuth';
import { formatRole } from '../../lib/creditRoles';

const OPEN = ['submitted', 'in_review', 'needs_information', 'auto_published'];

export default function AdminActorCredits({ embedded = false } = {}) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('actor_credit_requests').select(`
      *, users:submitted_by(name,email), people(name,slug,photo_url),
      films:film_id(id,title,slug,year,poster_url),
      credits:credit_id(id,role,character_name,films(id,title,slug,year,poster_url))
    `).in('status', OPEN).order('created_at', { ascending: true });
    if (error) toast.error(error.message);
    setRequests(data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const act = async (request, approve) => {
    const isLive = request.status === 'auto_published';
    const note = approve
      ? window.prompt(isLive ? 'Optional confirmation note (internal):' : 'Internal approval note (optional):')
      : window.prompt(isLive ? 'Rejection & revert reason (emailed to the professional):' : 'Rejection reason shown to the actor:');
    if (!approve && !note?.trim()) return;
    setBusy(request.id);
    const response = await fetch('/api/actor-claims', { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ action: approve ? 'approve-credit' : 'reject-credit', id: request.id, note: note?.trim() || null }) });
    const body = await response.json().catch(() => ({}));
    setBusy(null);
    if (!response.ok) return toast.error(body.error || 'Review failed');
    toast.success(
      approve
        ? (isLive ? 'Live edit confirmed.' : 'Catalogue change approved.')
        : (isLive ? 'Change reverted & talent notified.' : 'Request rejected.'),
    );
    load();
  };

  if (loading) return <div className="h-52 animate-pulse rounded-2xl bg-surface" />;
  const cards = requests.map((request) => {
    const film = request.films || request.credits?.films || request.proposed_film;
    const isLive = request.status === 'auto_published';
    const deadlineLabel = request.review_deadline_at
      ? new Date(request.review_deadline_at).toLocaleString()
      : null;
    return <article key={request.id} className="rounded-2xl border border-border bg-surface p-6">
      <div className="grid gap-6 lg:grid-cols-[220px_1fr_220px]">
        <div className="flex items-center gap-4 lg:block lg:text-center"><img src={request.people?.photo_url || '/images/person-placeholder.png'} alt="" className="h-20 w-20 rounded-2xl object-cover lg:mx-auto" /><div><h2 className="mt-2 font-black text-text-primary">{request.people?.name}</h2><p className="text-xs text-text-muted">{request.users?.email}</p></div></div>
        <div className="border-y border-border py-5 lg:border-x lg:border-y-0 lg:px-6 lg:py-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-brand">{request.request_type.replaceAll('_', ' ')}</p>
            {isLive && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-400">
                Live · 24h Review Window
              </span>
            )}
          </div>
          {isLive && deadlineLabel && (
            <p className="mt-1 text-[11px] text-text-muted">Auto-published · revert window until {deadlineLabel}</p>
          )}
          <h3 className="mt-2 text-xl font-black text-text-primary">{film?.title || request.previous_snapshot?.filmTitle || 'Unknown film'}</h3>
          <p className="mt-1 text-sm text-text-muted">{film?.year || request.previous_snapshot?.filmYear || 'Year unknown'}{request.role ? ` · ${formatRole(request.role)}` : ''}{request.character_name ? ` as ${request.character_name}` : ''}</p>
          {request.previous_snapshot?.credit && request.request_type === 'edit' && (
            <p className="mt-2 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs text-text-muted">
              Previous: {formatRole(request.previous_snapshot.credit.role)}{request.previous_snapshot.credit.character_name ? ` as ${request.previous_snapshot.credit.character_name}` : ''}
            </p>
          )}
          {(request.note || request.reason) && <p className="mt-4 rounded-xl bg-surface-2 p-4 text-xs leading-6 text-text-muted">{request.note || request.reason}</p>}
          {request.evidence_url && <a href={request.evidence_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs font-black text-brand">Open supporting source ↗</a>}
          {request.request_type === 'add_new_film' && <dl className="mt-4 grid grid-cols-2 gap-2">{Object.entries(request.proposed_film || {}).filter(([,value]) => value !== '' && value != null && (!Array.isArray(value) || value.length)).map(([key,value]) => <div key={key} className="rounded-lg border border-border p-2"><dt className="text-[9px] font-bold uppercase text-text-muted">{key.replaceAll('_',' ')}</dt><dd className="mt-1 break-words text-xs text-text-primary">{Array.isArray(value) ? value.join(', ') : String(value)}</dd></div>)}</dl>}
        </div>
        <div className="flex flex-col justify-center gap-3">
          <button disabled={busy === request.id} onClick={() => act(request, true)} className="rounded-xl bg-brand py-3 text-xs font-black text-white disabled:opacity-50">
            {isLive ? 'Confirm & lock' : 'Approve request'}
          </button>
          <button disabled={busy === request.id} onClick={() => act(request, false)} className="rounded-xl border border-border py-3 text-xs font-black text-red-500 disabled:opacity-50">
            {isLive ? 'Reject & revert' : 'Reject request'}
          </button>
        </div>
      </div>
    </article>;
  });

  if (embedded) {
    return (
      <details className="rounded-xl border border-border bg-surface p-4" open={requests.length > 0}>
        <summary className="cursor-pointer text-sm font-bold text-text-primary">
          Pro actor credit requests ({requests.length})
        </summary>
        {requests.length === 0 ? (
          <p className="mt-3 text-xs text-text-muted">No pending actor credit requests.</p>
        ) : (
          <div className="mt-3 space-y-4">{cards}</div>
        )}
      </details>
    );
  }

  return <div className="space-y-7">
    <header><p className="text-[10px] font-black uppercase tracking-[.2em] text-brand">Catalogue moderation</p><div className="mt-2 flex items-center gap-3"><h1 className="text-3xl font-black text-text-primary">Actor credit requests &amp; live edits</h1><span className="rounded-lg bg-brand/10 px-3 py-1 text-xs font-black text-brand">{requests.length}</span></div><p className="mt-3 text-sm text-text-muted">Review pending credit requests and verify or revert live self-service edits within the 24-hour window.</p></header>
    {requests.length === 0 ? <div className="rounded-2xl border border-border bg-surface py-20 text-center"><Icon icon="solar:clipboard-check-bold" width="38" className="mx-auto text-green-500" /><h2 className="mt-4 text-lg font-black text-text-primary">Credit queue is clear</h2></div> : <div className="space-y-4">{cards}</div>}
  </div>;
}
