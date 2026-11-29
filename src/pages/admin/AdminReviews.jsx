import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';

export default function AdminReviews() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select('*, films(title, slug)')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      setReviews(data || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load audience reviews');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleDelete(id) {
    if (!window.confirm('Delete this audience review permanently?')) return;
    const { error } = await supabase.from('reviews').delete().eq('id', id);
    if (error) return toast.error(error.message);
    toast.success('Review deleted');
    loadAll();
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter(
      (r) => !q || `${r.films?.title || ''} ${r.comment || r.body || r.author_name || ''}`.toLowerCase().includes(q)
    );
  }, [reviews, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-black text-text-primary">Audience Film Reviews</h1>
        <p className="text-xs text-text-muted">Moderate user ratings and reviews posted on film pages.</p>
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by film title or review text..."
        className="w-full sm:w-80 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-text-primary placeholder:text-text-muted"
      />

      {loading ? (
        <div className="h-40 rounded-2xl bg-surface animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center text-sm text-text-muted">
          No audience reviews found.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rev) => (
            <div key={rev.id} className="rounded-2xl border border-border bg-surface p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {rev.films?.slug ? (
                    <Link to={`/films/${rev.films.slug}`} target="_blank" className="font-bold text-brand hover:underline">
                      {rev.films.title}
                    </Link>
                  ) : (
                    <span className="font-bold text-text-primary">Film</span>
                  )}
                  {rev.rating != null && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-500">
                      ★ {rev.rating}
                    </span>
                  )}
                  <span className="text-[11px] text-text-muted">
                    {rev.created_at ? new Date(rev.created_at).toLocaleDateString() : ''}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {rev.comment || rev.body || rev.review_text || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(rev.id)}
                className="shrink-0 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
