import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';

export default function AdminWaitlist() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('waitlist')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      setRows(data || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load waitlist');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleDelete(id) {
    if (!window.confirm('Remove this email from waitlist?')) return;
    const { error } = await supabase.from('waitlist').delete().eq('id', id);
    if (error) return toast.error(error.message);
    toast.success('Removed from waitlist');
    loadAll();
  }

  function exportCsv() {
    const csv = ['email,created_at', ...rows.map((r) => `"${r.email}","${r.created_at || ''}"`)].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `muvidb-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => !q || String(r.email || '').toLowerCase().includes(q));
  }, [rows, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-black text-text-primary">Waitlist Signups</h1>
          <p className="text-xs text-text-muted">{rows.length} total early-access signups.</p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110"
        >
          <Icon icon="solar:download-minimalistic-bold" width="15" />
          <span>Export CSV</span>
        </button>
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by email..."
        className="w-full sm:w-72 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-text-primary placeholder:text-text-muted"
      />

      {loading ? (
        <div className="h-40 rounded-2xl bg-surface animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center text-sm text-text-muted">
          No waitlist entries found.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-hairline">
          {filtered.map((r) => (
            <div key={r.id || r.email} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-text-primary">{r.email}</p>
                <p className="text-[11px] text-text-muted">
                  Joined {r.created_at ? new Date(r.created_at).toLocaleString() : '—'}
                </p>
              </div>
              {r.id && (
                <button
                  type="button"
                  onClick={() => handleDelete(r.id)}
                  className="rounded-lg border border-red-500/30 px-2.5 py-1 text-[11px] font-semibold text-red-500 hover:bg-red-500/10"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
