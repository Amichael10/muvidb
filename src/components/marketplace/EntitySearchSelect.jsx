import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';

/**
 * Searchable MuviDB entity picker for linking Production Companies/Studios, Films, or People,
 * with inline "Create & Link New Company" when a studio isn't in MuviDB yet.
 */
export default function EntitySearchSelect({
  type = 'company',
  label,
  textValue = '',
  selectedId = null,
  onChange,
  placeholder = 'Search MuviDB or type a name...',
}) {
  const [query, setQuery] = useState(textValue || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    setQuery(textValue || '');
  }, [textValue]);

  useEffect(() => {
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/marketplace?resource=entities&type=${encodeURIComponent(type)}&q=${encodeURIComponent(trimmed)}`
        );
        const data = await res.json();
        setResults(data.items || []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, type, open]);

  function handleInput(val) {
    setQuery(val);
    setOpen(true);
    onChange({ id: null, name: val });
  }

  function pickItem(item) {
    const name = item.name || item.title || '';
    setQuery(name);
    setOpen(false);
    onChange({ id: item.id, name, item });
  }

  async function handleCreateCompany() {
    const name = query.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/marketplace?resource=create_company', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create company');
      toast.success(`Created & linked "${data.company.name}"`);
      pickItem(data.company);
    } catch (err) {
      toast.error(err.message || 'Sign in to create a new studio/company');
    } finally {
      setCreating(false);
    }
  }

  const trimmed = query.trim();
  const hasExactMatch = results.some(
    (r) => (r.name || r.title || '').toLowerCase() === trimmed.toLowerCase()
  );

  return (
    <div ref={wrapRef} className="relative">
      {label && (
        <div className="flex items-center justify-between mb-1.5">
          <label className="block text-xs font-bold text-text-secondary">{label}</label>
          {selectedId && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
              <Icon icon="solar:link-circle-bold" width="12" />
              Linked to MuviDB
            </span>
          )}
        </div>
      )}
      <input
        type="text"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => handleInput(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
      />
      {open && trimmed.length >= 2 && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-border bg-[#141820] shadow-2xl">
          {searching ? (
            <div className="px-3.5 py-2.5 text-xs text-text-muted">Searching MuviDB...</div>
          ) : (
            <>
              {results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickItem(item)}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs hover:bg-surface-2 transition border-b border-white/5 last:border-none"
                >
                  <span className="font-semibold text-text-primary">
                    {item.name || item.title}
                    {item.year ? ` (${item.year})` : ''}
                  </span>
                  <span className="text-[10px] text-text-muted capitalize">
                    {item.profession || type}
                  </span>
                </button>
              ))}
              {type === 'company' && !hasExactMatch && (
                <button
                  type="button"
                  disabled={creating}
                  onClick={handleCreateCompany}
                  className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs font-bold text-brand hover:bg-brand/10 transition"
                >
                  <Icon icon="solar:add-circle-bold" width="15" />
                  <span>{creating ? 'Creating...' : `Create & link "${trimmed}" as new studio`}</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
