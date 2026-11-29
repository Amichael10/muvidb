import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';

export default function AdminPortfolios() {
  const [tab, setTab] = useState('portfolios'); // 'portfolios' | 'casting_profiles'
  const [portfolios, setPortfolios] = useState([]);
  const [castingProfiles, setCastingProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        supabase
          .from('filmmaker_portfolios')
          .select('*, people(id, name, slug, photo_url)')
          .order('updated_at', { ascending: false })
          .limit(150),
        supabase
          .from('casting_profiles')
          .select('*, people(id, name, slug, photo_url, known_for_department)')
          .order('updated_at', { ascending: false })
          .limit(150),
      ]);
      setPortfolios(pRes.data || []);
      setCastingProfiles(cRes.data || []);
    } catch {
      toast.error('Failed to load Creator Links & Talents');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function togglePortfolioPublished(row) {
    const next = !row.is_published;
    const { error } = await supabase
      .from('filmmaker_portfolios')
      .update({ is_published: next })
      .eq('id', row.id);
    if (error) return toast.error(error.message);
    toast.success(next ? 'Creator Link published' : 'Creator Link unpublished');
    loadAll();
  }

  async function toggleCastingVisibility(row) {
    const next = !row.show_on_person_page;
    const { error } = await supabase
      .from('casting_profiles')
      .update({ show_on_person_page: next })
      .eq('id', row.id);
    if (error) return toast.error(error.message);
    toast.success(next ? 'Casting specs visible' : 'Casting specs hidden');
    loadAll();
  }

  const filteredPortfolios = useMemo(() => {
    const q = search.trim().toLowerCase();
    return portfolios.filter(
      (p) => !q || `${p.handle || ''} ${p.people?.name || ''} ${p.tagline || ''}`.toLowerCase().includes(q)
    );
  }, [portfolios, search]);

  const filteredCasting = useMemo(() => {
    const q = search.trim().toLowerCase();
    return castingProfiles.filter(
      (c) => !q || `${c.people?.name || ''} ${c.department || ''} ${c.location || ''}`.toLowerCase().includes(q)
    );
  }, [castingProfiles, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-black text-text-primary">Creator Links &amp; Talents</h1>
          <p className="text-xs text-text-muted">Manage published Creator Link portfolios and industry casting profiles.</p>
        </div>
        <Link to="/talents" target="_blank" className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-bold text-text-primary hover:border-brand/40">
          Open /talents →
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('portfolios')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${tab === 'portfolios' ? 'bg-brand text-black' : 'bg-surface border border-border text-text-muted'}`}
          >
            Creator Links ({portfolios.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('casting_profiles')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${tab === 'casting_profiles' ? 'bg-brand text-black' : 'bg-surface border border-border text-text-muted'}`}
          >
            Casting Profiles ({castingProfiles.length})
          </button>
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, handle, or location..."
          className="w-full sm:w-64 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text-primary placeholder:text-text-muted"
        />
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-surface animate-pulse" />
      ) : tab === 'portfolios' ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-hairline">
          {filteredPortfolios.map((p) => (
            <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <img src={p.avatar_url || p.people?.photo_url || '/images/person-placeholder.png'} alt="" className="h-11 w-11 rounded-xl object-cover border border-border shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-text-primary">
                    {p.people?.name || p.handle} <span className="text-xs font-mono text-brand">@{p.handle}</span>
                  </p>
                  <p className="truncate text-xs text-text-muted">
                    Theme: {p.theme_preset || 'heritage'} · {p.is_published !== false ? 'Published' : 'Unpublished'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/@${p.handle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand/40"
                >
                  Open /@{p.handle}
                </a>
                <button
                  type="button"
                  onClick={() => togglePortfolioPublished(p)}
                  className="rounded-lg bg-surface-2 border border-border px-3 py-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary"
                >
                  {p.is_published !== false ? 'Unpublish' : 'Publish'}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-hairline">
          {filteredCasting.map((cp) => (
            <div key={cp.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <img src={cp.people?.photo_url || '/images/person-placeholder.png'} alt="" className="h-11 w-11 rounded-xl object-cover border border-border shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-text-primary">{cp.people?.name || 'Talent'}</p>
                  <p className="truncate text-xs text-text-muted">
                    {cp.department || cp.people?.known_for_department} · {cp.location || 'Nigeria'} · {cp.availability_status || 'Available'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {cp.people?.slug && (
                  <Link
                    to={`/people/${cp.people.slug}`}
                    target="_blank"
                    className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary"
                  >
                    View Profile
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => toggleCastingVisibility(cp)}
                  className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-secondary"
                >
                  {cp.show_on_person_page ? 'Hide Specs' : 'Show Specs'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
