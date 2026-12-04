import React, { useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';

const FOCUS_OPTIONS = [
  {
    id: 'plays',
    label: 'Stage Plays',
    icon: 'solar:masks-bold',
    placeholder: 'e.g. Lagos stage play Terra Kulture Muson premiere 2026...',
  },
  {
    id: 'box_office',
    label: 'Box Office',
    icon: 'solar:ticket-sale-bold',
    placeholder: 'e.g. Nollywood box office weekend FilmOne CEAN report 2026...',
  },
  {
    id: 'editorial',
    label: 'Editorial & Critics',
    icon: 'solar:document-text-bold',
    placeholder: 'e.g. Nollywood film review AFRIFF AMVCA premiere 2026...',
  },
];

export default function ExaDiscoveryPanel({
  defaultFocus = 'plays',
  allowedFocuses = ['plays', 'box_office', 'editorial'],
  title = 'Exa Neural Scout (Review Before Saving)',
  onSelectCandidate,
  selectButtonLabel = 'Load into Editor',
}) {
  const options = FOCUS_OPTIONS.filter((f) => allowedFocuses.includes(f.id));
  const [isOpen, setIsOpen] = useState(false);
  const [focus, setFocus] = useState(
    options.some((o) => o.id === defaultFocus) ? defaultFocus : options[0]?.id || 'plays',
  );
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [lastQuery, setLastQuery] = useState('');

  const activeOption = options.find((o) => o.id === focus) || FOCUS_OPTIONS[0];

  async function handleScout(e) {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          task: 'exa_scout_discover',
          data: {
            focus,
            query: query.trim() || undefined,
            limit: 8,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Exa scout failed');

      const items = Array.isArray(data.candidates) ? data.candidates : [];
      setCandidates(items);
      setLastQuery(data.searchQuery || query.trim());
      if (items.length === 0) {
        toast('No matching items extracted from Exa — try a more specific query.');
      } else {
        toast.success(`Found ${items.length} Exa item(s) staged for review (not saved to DB).`);
      }
    } catch (err) {
      toast.error(err.message || 'Could not run Exa scout');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mb-6 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Icon icon="solar:radar-2-bold" className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-text-primary">{title}</span>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                Review-Only · Zero Auto-Saves
              </span>
              {candidates.length > 0 && (
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-text-secondary">
                  {candidates.length} staged
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted">
              Search live web sources via Exa, verify quoted evidence &amp; source links, then load manually into the form.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-primary hover:border-emerald-500/40"
        >
          <span>{isOpen ? 'Hide Exa Scout' : 'Open Exa Scout'}</span>
          <Icon icon={isOpen ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'} className="w-3.5 h-3.5" />
        </button>
      </div>

      {isOpen && (
        <div className="border-t border-emerald-500/20 p-4 space-y-4 bg-surface/60">
          <form onSubmit={handleScout} className="space-y-3">
            {options.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFocus(opt.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                      focus === opt.id
                        ? 'bg-emerald-500 text-black'
                        : 'border border-border bg-surface text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <Icon icon={opt.icon} className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={activeOption.placeholder}
                className="flex-1 rounded-xl border border-border bg-bg px-3.5 py-2 text-xs text-text-primary outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-black hover:bg-emerald-400 disabled:opacity-50"
              >
                <Icon
                  icon={loading ? 'solar:refresh-linear' : 'solar:magnifer-zoom-in-bold'}
                  className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                />
                <span>{loading ? 'Scouting Exa...' : `Scout ${activeOption.label}`}</span>
              </button>
            </div>
          </form>

          {lastQuery && !loading && (
            <p className="text-[11px] text-text-muted">
              Query used: <span className="font-mono text-text-secondary">{lastQuery}</span>
            </p>
          )}

          {candidates.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {candidates.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-border bg-surface p-3.5 space-y-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase">
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-400">
                        Exa · {item.focus}
                      </span>
                      {item.year && (
                        <span className="rounded bg-surface-2 px-2 py-0.5 text-text-secondary">{item.year}</span>
                      )}
                      {item.publishedDate && (
                        <span className="text-text-muted">
                          {String(item.publishedDate).slice(0, 10)}
                        </span>
                      )}
                      {item.alreadyInDb && (
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-400">
                          Already in MuviDB{item.existingRecord?.title ? `: ${item.existingRecord.title}` : ''}
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm font-black text-text-primary leading-snug">{item.title}</h4>

                    {(item.venue || item.city || item.dates || item.director) && (
                      <p className="text-[11px] text-text-secondary">
                        {[item.venue, item.city, item.dates, item.director ? `Dir: ${item.director}` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}

                    {item.synopsis && (
                      <p className="text-xs text-text-muted leading-relaxed">{item.synopsis}</p>
                    )}

                    {item.keyFacts?.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-text-secondary">
                        {item.keyFacts.slice(0, 3).map((fact, idx) => (
                          <li key={idx}>{fact}</li>
                        ))}
                      </ul>
                    )}

                    {item.evidenceQuote && (
                      <div className="rounded-lg border border-border/70 bg-bg/70 p-2 text-[11px] text-text-muted">
                        <span className="font-bold text-text-secondary">Quote: </span>
                        “{item.evidenceQuote}”
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:underline truncate max-w-[220px]"
                      title={item.sourceUrl}
                    >
                      <Icon icon="solar:link-minimalistic-2-linear" className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.sourceTitle || item.sourceUrl}</span>
                    </a>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCandidates((prev) => prev.filter((c) => c.id !== item.id))}
                        className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-text-muted hover:text-text-primary"
                      >
                        Dismiss
                      </button>
                      {onSelectCandidate && (
                        <button
                          type="button"
                          onClick={() => onSelectCandidate(item)}
                          className="rounded-lg bg-brand px-3 py-1 text-[11px] font-bold text-on-brand hover:opacity-90"
                        >
                          {selectButtonLabel}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
