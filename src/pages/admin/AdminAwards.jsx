import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { AWARD_ORGS, loadAwardsCatalog } from '../../lib/awards';

export default function AdminAwards() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [orgFilter, setOrgFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Quick Add Award Modal
  const [showAdd, setShowAdd] = useState(false);
  const [targetType, setTargetType] = useState('people'); // 'people' | 'films'
  const [targetQuery, setTargetQuery] = useState('');
  const [targetResults, setTargetResults] = useState([]);
  const [selectedTarget, setSelectedTarget] = useState(null);
  const [form, setForm] = useState({
    organization: 'AMVCA',
    year: String(new Date().getFullYear()),
    category: '',
    status: 'Winner',
    work_title: '',
  });
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const cat = await loadAwardsCatalog();
      setRows(cat.rows || []);
    } catch {
      toast.error('Failed to load awards catalog');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const q = targetQuery.trim();
    if (q.length < 2) {
      setTargetResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const col = targetType === 'people' ? 'name' : 'title';
      const { data } = await supabase
        .from(targetType)
        .select(`id, ${col}, awards`)
        .ilike(col, `%${q}%`)
        .limit(8);
      setTargetResults(data || []);
    }, 250);
    return () => clearTimeout(t);
  }, [targetQuery, targetType]);

  async function handleAddAward(e) {
    e.preventDefault();
    if (!selectedTarget || !form.category.trim()) {
      toast.error('Select a person/film and enter an award category.');
      return;
    }
    setSaving(true);
    try {
      const existing = Array.isArray(selectedTarget.awards) ? selectedTarget.awards : [];
      const next = [
        {
          organization: form.organization.trim(),
          year: Number(form.year) || new Date().getFullYear(),
          category: form.category.trim(),
          status: form.status,
          work_title: form.work_title.trim() || undefined,
        },
        ...existing,
      ];
      const { error } = await supabase
        .from(targetType)
        .update({ awards: next })
        .eq('id', selectedTarget.id);
      if (error) throw error;
      toast.success('Award added!');
      setShowAdd(false);
      setSelectedTarget(null);
      setTargetQuery('');
      setForm({ ...form, category: '', work_title: '' });
      loadAll();
    } catch (err) {
      toast.error(err.message || 'Failed to add award');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveAward(row) {
    if (!window.confirm(`Remove "${row.category}" (${row.year}) from ${row.entityName}?`)) return;
    try {
      const table = row.entityType === 'film' ? 'films' : row.entityType === 'company' ? 'companies' : row.entityType === 'cinema' ? 'cinemas' : 'people';
      const { data: rec } = await supabase.from(table).select('awards').eq('id', row.entityId).single();
      const arr = Array.isArray(rec?.awards) ? rec.awards : [];
      const next = arr.filter(
        (a) => !(String(a.category || '') === String(row.category || '') && String(a.year || '') === String(row.year || '') && String(a.organization || '') === String(row.orgShort || row.organization || ''))
      );
      const { error } = await supabase.from(table).update({ awards: next }).eq('id', row.entityId);
      if (error) throw error;
      toast.success('Award removed');
      loadAll();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (orgFilter !== 'all' && String(r.orgId || r.orgShort || '').toLowerCase() !== orgFilter.toLowerCase()) return false;
      if (statusFilter !== 'all' && String(r.status || '').toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (!q) return true;
      return `${r.entityName || ''} ${r.category || ''} ${r.orgShort || ''} ${r.workTitle || ''}`.toLowerCase().includes(q);
    });
  }, [rows, search, orgFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-black text-text-primary">Awards &amp; Honors</h1>
          <p className="text-xs text-text-muted">Manage ceremony honors, festival wins, and nominations across people and films.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-black hover:brightness-110"
        >
          <Icon icon="solar:add-circle-bold" width="16" />
          <span>Add Award</span>
        </button>
      </div>

      <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search recipient, category, or film..."
          className="sm:col-span-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary placeholder:text-text-muted"
        />
        <select
          value={orgFilter}
          onChange={(e) => setOrgFilter(e.target.value)}
          className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
        >
          <option value="all">All Organizations ({rows.length})</option>
          {(AWARD_ORGS || []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.shortName || o.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
        >
          <option value="all">All Statuses</option>
          <option value="winner">Winner</option>
          <option value="nominee">Nominee</option>
        </select>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-surface animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center text-sm text-text-muted">
          No matching awards found.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-hairline">
          {filtered.slice(0, 120).map((row, idx) => (
            <div key={`${row.entityId}-${idx}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-surface-2/40">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-[10px] font-bold text-brand">
                    {row.orgShort || row.organization} · {row.year}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${row.isWinner ? 'bg-emerald-500/15 text-emerald-500' : 'bg-surface-2 text-text-muted'}`}>
                    {row.status || 'Nominee'}
                  </span>
                  <span className="text-[11px] uppercase text-text-muted">{row.entityType}</span>
                </div>
                <p className="mt-1 text-sm font-bold text-text-primary">
                  {row.entityName} — <span className="font-medium text-text-secondary">{row.category}</span>
                </p>
                {row.workTitle && <p className="text-xs text-text-muted">Work: {row.workTitle}</p>}
              </div>
              <button
                type="button"
                onClick={() => handleRemoveAward(row)}
                className="shrink-0 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleAddAward} className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-text-primary">Add Award Entry</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-text-muted hover:text-text-primary">
                <Icon icon="solar:close-circle-linear" width="20" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {['people', 'films'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTargetType(t);
                    setSelectedTarget(null);
                    setTargetQuery('');
                  }}
                  className={`rounded-xl py-2 text-xs font-bold capitalize ${targetType === t ? 'bg-brand text-black' : 'bg-surface-2 text-text-secondary'}`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div>
              <input
                value={targetQuery}
                onChange={(e) => setTargetQuery(e.target.value)}
                placeholder={`Search ${targetType === 'people' ? 'person name' : 'film title'}...`}
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
              />
              {targetResults.length > 0 && (
                <div className="mt-1 max-h-36 overflow-y-auto rounded-xl border border-border bg-surface-2 divide-y divide-hairline">
                  {targetResults.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedTarget(r);
                        setTargetQuery(r.name || r.title);
                        setTargetResults([]);
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-text-primary hover:bg-surface"
                    >
                      {r.name || r.title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                placeholder="Organization (e.g. AMVCA)"
                className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
              />
              <input
                type="number"
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
                placeholder="Year"
                className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
              />
            </div>

            <input
              required
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Category (e.g. Best Actor in a Drama)"
              className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
            />

            <div className="grid grid-cols-2 gap-3">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
              >
                <option value="Winner">Winner</option>
                <option value="Nominee">Nominee</option>
              </select>
              <input
                value={form.work_title}
                onChange={(e) => setForm({ ...form, work_title: e.target.value })}
                placeholder="Work title (optional)"
                className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-primary"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-brand py-2.5 text-xs font-bold text-black hover:brightness-110 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Award'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
