import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';

function isOwnStorageUrl(url) {
  if (!url) return false;
  return (
    url.includes('supabase.co/storage/') ||
    url.includes('r2.dev/') ||
    url.includes('image.tmdb.org')
  );
}

function getPreviewUrl(url) {
  if (!url) return '';
  if (isOwnStorageUrl(url)) return url;
  return `/api/media?url=${encodeURIComponent(url)}`;
}

export default function FilmPosterLookupModal({
  isOpen,
  filmId = null,
  title = '',
  year = '',
  tmdbId = '',
  imdbId = '',
  distributor = '',
  companies = [],
  existingPosterUrl = '',
  existingBackdropUrl = '',
  onApplyPoster,
  onApplyBackdrop,
  onClose,
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [igHandleInput, setIgHandleInput] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'social' | 'poster' | 'backdrop'
  const [brokenUrls, setBrokenUrls] = useState(() => new Set());
  const [mirroringKey, setMirroringKey] = useState('');
  const [downloadingUrl, setDownloadingUrl] = useState('');
  const [appliedSlots, setAppliedSlots] = useState({});
  const [manualUrl, setManualUrl] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const baseQ = `${title || ''}${year ? ` ${year}` : ''}`.trim();
    setQueryInput(baseQ);
    setIgHandleInput('');
    setActiveTab('all');
    setBrokenUrls(new Set());
    setAppliedSlots({});
    setManualUrl('');
    setErrorMsg('');
    if (title?.trim()) {
      runSearch({ customQuery: baseQ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, filmId, title]);

  async function runSearch(overrides = {}) {
    const q = (overrides.customQuery ?? queryInput).trim();
    const ig = (overrides.instagramHandle ?? igHandleInput).trim();
    if (!q && !title?.trim() && !ig) {
      toast.error('Enter a movie title or Instagram handle to search');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setBrokenUrls(new Set());
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          task: 'find_film_posters_with_exa',
          data: {
            filmId: filmId || undefined,
            title: title?.trim() || q,
            year: year || undefined,
            tmdbId: tmdbId || undefined,
            imdbId: imdbId || undefined,
            distributor: distributor || undefined,
            companies: Array.isArray(companies) ? companies.filter(Boolean) : [],
            instagramHandle: ig || undefined,
            customQuery: q || undefined,
            existingPosterUrl: existingPosterUrl || undefined,
            existingBackdropUrl: existingBackdropUrl || undefined,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Poster lookup failed');
      setData(json);
    } catch (err) {
      setErrorMsg(err.message || 'Could not search posters');
    } finally {
      setLoading(false);
    }
  }

  async function handleMirrorAndApply(rawUrl, slot) {
    if (!rawUrl) return;
    const key = `${slot}:${rawUrl}`;
    setMirroringKey(key);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          task: 'mirror_film_image',
          data: {
            imageUrl: rawUrl,
            filmId: filmId || undefined,
            title: title?.trim() || queryInput.trim() || 'film',
            slot,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.imageUrl) {
        throw new Error(json.error || 'Could not mirror image to storage');
      }
      if (slot === 'backdrop') {
        onApplyBackdrop?.(json.imageUrl);
        toast.success('Backdrop mirrored & applied to form!');
      } else {
        onApplyPoster?.(json.imageUrl);
        toast.success('Poster mirrored & applied to form!');
      }
      setAppliedSlots((prev) => ({ ...prev, [key]: true }));
    } catch (err) {
      toast.error(err.message || 'Failed to apply image');
    } finally {
      setMirroringKey('');
    }
  }

  async function handleDownload(rawUrl, idx = 0) {
    if (!rawUrl) return;
    setDownloadingUrl(rawUrl);
    try {
      const target = getPreviewUrl(rawUrl);
      const res = await fetch(target);
      if (!res.ok) throw new Error('Source host blocked download');
      const blob = await res.blob();
      const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
      const slug = (title || 'poster')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'poster';
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${slug}-${idx + 1}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      toast.success('Poster downloaded!');
    } catch (err) {
      toast.error(err.message || 'Download blocked by source');
    } finally {
      setDownloadingUrl('');
    }
  }

  const allCandidates = useMemo(
    () => (data?.candidates || []).filter((c) => !brokenUrls.has(c.url)),
    [data, brokenUrls],
  );

  const visibleCandidates = useMemo(() => {
    if (activeTab === 'social') {
      return allCandidates.filter((c) => c.sourcePlatform === 'instagram' || c.sourcePlatform === 'facebook');
    }
    if (activeTab === 'poster') {
      return allCandidates.filter((c) => c.suggestedSlot === 'poster');
    }
    if (activeTab === 'backdrop') {
      return allCandidates.filter((c) => c.suggestedSlot === 'backdrop');
    }
    return allCandidates;
  }, [allCandidates, activeTab]);

  if (!isOpen) return null;

  const socialCount = allCandidates.filter(
    (c) => c.sourcePlatform === 'instagram' || c.sourcePlatform === 'facebook',
  ).length;
  const posterCount = allCandidates.filter((c) => c.suggestedSlot === 'poster').length;
  const backdropCount = allCandidates.filter((c) => c.suggestedSlot === 'backdrop').length;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Icon icon="solar:gallery-wide-bold-duotone" className="h-5 w-5 text-brand" />
              <h3 className="truncate text-base font-black text-text-primary">
                Exa Poster Finder{title ? `: ${title}` : ''}
              </h3>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                Instagram · Facebook · Web · TMDB
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-text-muted">
              Click <strong>Apply Poster</strong> or <strong>Apply Backdrop</strong> to mirror permanently into MuviDB storage, or download any candidate.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border bg-surface-2 p-2 text-text-muted hover:text-text-primary"
          >
            <Icon icon="solar:close-circle-linear" className="h-5 w-5" />
          </button>
        </div>

        {/* Search & IG Handle Controls */}
        <div className="border-b border-border bg-surface-2/40 px-6 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Icon
                icon="solar:magnifer-linear"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runSearch({ customQuery: queryInput });
                  }
                }}
                placeholder="Movie title + year (e.g. Ajosepo The Gathering 2026)..."
                className="w-full rounded-xl border border-border bg-surface pl-9 pr-3 py-2 text-xs text-text-primary outline-none focus:border-brand"
              />
            </div>
            <div className="relative w-full sm:w-60">
              <Icon
                icon="mdi:instagram"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pink-400"
              />
              <input
                type="text"
                value={igHandleInput}
                onChange={(e) => setIgHandleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runSearch({ instagramHandle: igHandleInput });
                  }
                }}
                placeholder="Studio / producer @handle..."
                className="w-full rounded-xl border border-border bg-surface pl-9 pr-3 py-2 text-xs text-text-primary outline-none focus:border-brand"
              />
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => runSearch()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-black text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <Icon icon={loading ? 'solar:refresh-linear' : 'solar:radar-2-bold'} className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Searching...' : 'Search Posters'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
              {[
                { id: 'all', label: `All (${allCandidates.length})` },
                { id: 'poster', label: `Posters (${posterCount})` },
                { id: 'backdrop', label: `Backdrops (${backdropCount})` },
                { id: 'social', label: `IG / FB (${socialCount})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors ${
                    activeTab === t.id
                      ? 'bg-brand text-white'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {data?.searchEnginesUsed?.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-text-muted">
                <span>Engines:</span>
                {data.searchEnginesUsed.map((eng) => (
                  <span
                    key={eng}
                    className="rounded-md border border-border bg-surface px-2 py-0.5 font-semibold text-text-secondary"
                  >
                    {eng}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-400">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-text-muted">
              <Icon icon="solar:refresh-linear" className="h-7 w-7 animate-spin text-brand" />
              <p className="text-xs font-bold">
                Searching Exa, Instagram, Facebook &amp; TMDB for poster artwork...
              </p>
            </div>
          ) : visibleCandidates.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {visibleCandidates.map((item, idx) => {
                const isPosterBusy = mirroringKey === `poster:${item.url}`;
                const isBackdropBusy = mirroringKey === `backdrop:${item.url}`;
                const isDownloading = downloadingUrl === item.url;
                const appliedPoster = appliedSlots[`poster:${item.url}`];
                const appliedBackdrop = appliedSlots[`backdrop:${item.url}`];
                return (
                  <div
                    key={item.url}
                    className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface-2/40"
                  >
                    <div className="relative aspect-[3/4] w-full bg-black/40 overflow-hidden">
                      <img
                        src={getPreviewUrl(item.url)}
                        alt={item.label || title}
                        onError={() =>
                          setBrokenUrls((prev) => {
                            const next = new Set(prev);
                            next.add(item.url);
                            return next;
                          })
                        }
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-2 top-2 rounded-md bg-black/80 px-2 py-0.5 text-[9px] font-bold text-white">
                        {item.sourceLabel}
                      </span>
                      {item.width && item.height && (
                        <span className="absolute right-2 top-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[9px] font-mono text-white/90">
                          {item.width}×{item.height}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                      <div className="space-y-1">
                        <p className="line-clamp-2 text-[11px] font-semibold text-text-primary" title={item.label}>
                          {item.label}
                        </p>
                        {item.sourcePage && (
                          <a
                            href={item.sourcePage}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand hover:underline"
                          >
                            Source ↗
                          </a>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={Boolean(mirroringKey)}
                          onClick={() => handleMirrorAndApply(item.url, 'poster')}
                          className="w-full rounded-lg bg-brand px-2.5 py-1.5 text-[10px] font-black text-white hover:bg-brand-hover disabled:opacity-50"
                        >
                          {isPosterBusy
                            ? 'Mirroring...'
                            : appliedPoster
                            ? '✓ Applied as Poster'
                            : 'Apply as Poster'}
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(mirroringKey)}
                            onClick={() => handleMirrorAndApply(item.url, 'backdrop')}
                            className="rounded-lg border border-border bg-surface px-2 py-1 text-[10px] font-bold text-text-primary hover:border-brand disabled:opacity-50"
                          >
                            {isBackdropBusy
                              ? 'Saving...'
                              : appliedBackdrop
                              ? '✓ Backdrop'
                              : 'As Backdrop'}
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => handleDownload(item.url, idx)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[10px] font-bold text-text-primary hover:border-brand disabled:opacity-50"
                          >
                            <Icon icon="solar:download-minimalistic-linear" className="h-3 w-3" />
                            {isDownloading ? '...' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-surface-2/30 px-4 py-8 text-center text-xs text-text-muted">
              No direct poster images matched this filter yet. Try typing the distributor Instagram handle above (e.g. <code className="font-mono">@filmoneng</code>), check the Instagram/Facebook links below, or paste an image URL below to mirror permanently.
            </div>
          )}

          {/* Instagram & Facebook post links discovered */}
          {data?.socialPosts?.length > 0 && (
            <div className="rounded-xl border border-border bg-surface-2/30 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-text-primary">
                  Instagram &amp; Facebook Posts Found ({data.socialPosts.length})
                </h4>
                <span className="text-[10px] text-text-muted">
                  Open post → right-click image → Copy image address → paste below
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {data.socialPosts.map((post) => (
                  <a
                    key={post.url}
                    href={post.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start gap-2.5 rounded-lg border border-border bg-surface p-2.5 hover:border-brand/50 transition-colors"
                  >
                    <Icon
                      icon={post.platform === 'instagram' ? 'mdi:instagram' : 'mdi:facebook'}
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        post.platform === 'instagram' ? 'text-pink-400' : 'text-blue-400'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-bold text-text-primary">{post.title}</p>
                      <p className="truncate text-[10px] text-text-muted">{post.url}</p>
                    </div>
                    <Icon icon="solar:square-top-down-linear" className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Quick Jump Links & Paste Direct URL */}
          <div className="rounded-xl border border-border bg-surface-2/30 p-4 space-y-3">
            {data?.quickSearchLinks && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Direct Search:
                </span>
                {[
                  { label: 'IG Google Images', url: data.quickSearchLinks.instagramGoogle, icon: 'mdi:instagram' },
                  { label: 'FB Google Images', url: data.quickSearchLinks.facebookGoogle, icon: 'mdi:facebook' },
                  { label: 'Facebook Posts', url: data.quickSearchLinks.facebookSearch, icon: 'mdi:facebook' },
                  { label: 'Google Images', url: data.quickSearchLinks.googleImages, icon: 'solar:gallery-linear' },
                ].map((l) => (
                  <a
                    key={l.label}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[10px] font-bold text-text-secondary hover:border-brand hover:text-brand"
                  >
                    <Icon icon={l.icon} className="h-3.5 w-3.5" />
                    {l.label} ↗
                  </a>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="url"
                value={manualUrl}
                onChange={(e) => setManualUrl(e.target.value)}
                placeholder="Paste copied Instagram / Facebook / web poster URL to mirror permanently..."
                className="min-w-[240px] flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text-primary outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={!manualUrl.trim() || Boolean(mirroringKey)}
                onClick={() => handleMirrorAndApply(manualUrl.trim(), 'poster')}
                className="rounded-xl bg-brand px-3.5 py-2 text-xs font-black text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {mirroringKey === `poster:${manualUrl.trim()}` ? 'Mirroring...' : 'Mirror & Apply Poster'}
              </button>
              <button
                type="button"
                disabled={!manualUrl.trim() || Boolean(mirroringKey)}
                onClick={() => handleMirrorAndApply(manualUrl.trim(), 'backdrop')}
                className="rounded-xl border border-border bg-surface px-3 py-2 text-xs font-bold text-text-primary hover:border-brand disabled:opacity-50"
              >
                As Backdrop
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
