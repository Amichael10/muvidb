import { useState, useMemo } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { detectPlatform } from '../../lib/socialPlatforms';

function normalizeCompareUrl(url) {
  return String(url || '').trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
}

export default function BioLinkImportModal({
  isOpen,
  onClose,
  onApply,
  mode = 'pro', // 'pro' | 'critic'
  existing = {},
}) {
  const [tab, setTab] = useState('url'); // 'url' | 'paste'
  const [urlInput, setUrlInput] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  // Selected state once preview loads
  const [selBio, setSelBio] = useState(false);
  const [selAvatar, setSelAvatar] = useState(false);
  const [selReel, setSelReel] = useState(false);
  const [selEmail, setSelEmail] = useState(false);
  const [selPhone, setSelPhone] = useState(false);
  const [selWhatsapp, setSelWhatsapp] = useState(false);
  const [selSocials, setSelSocials] = useState({});
  const [selLinks, setSelLinks] = useState({});

  const existingUrlSet = useMemo(() => {
    const list = [
      ...(existing.urls || []),
      existing.instagram_url,
      existing.twitter_url,
      existing.youtube_url,
      existing.tiktok_url,
      existing.profile_url,
      existing.featured_reel_url,
    ];
    return new Set(list.filter(Boolean).map(normalizeCompareUrl));
  }, [existing]);

  if (!isOpen) return null;

  const initSelections = (data) => {
    setSelBio(Boolean(data.profile?.bio && !existing.bio));
    setSelAvatar(Boolean(data.profile?.avatarUrl && !existing.avatar));
    setSelReel(Boolean(mode === 'pro' && data.reel?.url && !existing.featured_reel_url));
    setSelEmail(Boolean(data.contact?.email && !existing.email));
    setSelPhone(Boolean(mode === 'pro' && data.contact?.phone && !existing.phone));
    setSelWhatsapp(Boolean(mode === 'critic' && data.contact?.whatsapp && !existing.whatsapp));

    const socialMap = {};
    (data.socials || []).forEach((s, i) => {
      const dup = existingUrlSet.has(normalizeCompareUrl(s.url));
      const criticSlotFilled =
        mode === 'critic' && (
          (s.platform === 'instagram' && existing.instagram_url) ||
          (s.platform === 'x' && existing.twitter_url) ||
          (s.platform === 'youtube' && existing.youtube_url) ||
          (s.platform === 'tiktok' && existing.tiktok_url)
        );
      socialMap[i] = !dup && !criticSlotFilled;
    });
    setSelSocials(socialMap);

    const linkMap = {};
    (data.links || []).forEach((l, i) => {
      linkMap[i] = !existingUrlSet.has(normalizeCompareUrl(l.url));
    });
    setSelLinks(linkMap);
  };

  const runImport = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setError('');

    const payload =
      tab === 'url'
        ? { url: urlInput.trim() }
        : { pastedText: pastedText.trim() };

    if (tab === 'url' && !payload.url) {
      setError('Paste your Linktree or bio link URL first.');
      return;
    }
    if (tab === 'paste' && !payload.pastedText) {
      setError('Paste at least one link first.');
      return;
    }

    setLoading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/import-bio-link', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not import links from that page.');
        return;
      }
      setResult(data);
      initSelections(data);
    } catch {
      setError('Network error while reading that page. Try the "Paste Links" tab instead.');
    } finally {
      setLoading(false);
    }
  };

  const selectedCount = result
    ? (selBio ? 1 : 0) +
      (selAvatar ? 1 : 0) +
      (selReel ? 1 : 0) +
      (selEmail ? 1 : 0) +
      (selPhone ? 1 : 0) +
      (selWhatsapp ? 1 : 0) +
      Object.values(selSocials).filter(Boolean).length +
      Object.values(selLinks).filter(Boolean).length
    : 0;

  const handleApply = () => {
    if (!result || selectedCount === 0) return;
    onApply({
      profile: {
        bio: selBio ? result.profile?.bio : null,
        avatarUrl: selAvatar ? result.profile?.avatarUrl : null,
      },
      reel: selReel ? result.reel : null,
      contact: {
        email: selEmail ? result.contact?.email : null,
        phone: selPhone ? result.contact?.phone : null,
        whatsapp: selWhatsapp ? result.contact?.whatsapp : null,
      },
      socials: (result.socials || []).filter((_, i) => selSocials[i]),
      links: (result.links || []).filter((_, i) => selLinks[i]),
    });
    toast.success(`Imported ${selectedCount} item${selectedCount === 1 ? '' : 's'} — review and hit Save.`);
    setResult(null);
    setUrlInput('');
    setPastedText('');
    onClose();
  };

  const resetAndClose = () => {
    setError('');
    setResult(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) resetAndClose(); }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-border bg-surface shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-border">
          <div>
            <h3 className="text-base font-black text-text-primary flex items-center gap-2">
              <Icon icon="solar:import-bold" className="text-brand" width="18" />
              Import from Linktree / Bio Link
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              We only read public links on that page — nothing saves until you confirm.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="text-text-muted hover:text-text-primary p-1 rounded-lg cursor-pointer"
            aria-label="Close importer"
          >
            <Icon icon="solar:close-circle-linear" width="22" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 custom-scrollbar">
          {!result ? (
            <form onSubmit={runImport} className="space-y-4">
              {/* Tabs */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-surface-2 border border-border">
                <button
                  type="button"
                  onClick={() => { setTab('url'); setError(''); }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    tab === 'url' ? 'bg-brand text-black' : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  Import from URL
                </button>
                <button
                  type="button"
                  onClick={() => { setTab('paste'); setError(''); }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    tab === 'paste' ? 'bg-brand text-black' : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  Paste Links
                </button>
              </div>

              {tab === 'url' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-text-secondary">
                    Your Linktree, Beacons, Bio.site, or Website URL
                  </label>
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="linktr.ee/yourname"
                    className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
                    autoFocus
                  />
                  <p className="text-[11px] text-text-muted">
                    Works with Linktree, Beacons, Bio.site, Campsite, Carrd, and personal sites.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-text-secondary">
                    Paste your links (one per line)
                  </label>
                  <textarea
                    rows={6}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={`Instagram - https://instagram.com/yourhandle\nShowreel - https://youtu.be/...\nLatest Review - https://substack.com/...\nbooking@example.com`}
                    className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs font-mono text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none resize-none"
                  />
                  <p className="text-[11px] text-text-muted">
                    Supports plain URLs, <code className="text-text-secondary">Title - URL</code>, or Markdown links.
                  </p>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
                  <Icon icon="solar:danger-triangle-bold" width="16" className="shrink-0 mt-0.5 text-amber-400" />
                  <div className="space-y-1">
                    <p>{error}</p>
                    {tab === 'url' && (
                      <button
                        type="button"
                        onClick={() => { setTab('paste'); setError(''); }}
                        className="font-bold text-brand hover:underline cursor-pointer"
                      >
                        Switch to Paste Links →
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2.5 rounded-xl border border-border text-xs font-bold text-text-secondary hover:bg-surface-2 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand hover:brightness-110 disabled:opacity-50 text-black text-xs font-black cursor-pointer"
                >
                  <Icon icon={loading ? 'solar:spinner-line-duotone' : 'solar:magnifer-bold'} className={loading ? 'animate-spin' : ''} width="15" />
                  <span>{loading ? 'Reading page...' : tab === 'url' ? 'Fetch Links' : 'Sort Links'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <Icon icon="solar:check-circle-bold" width="15" />
                  Found {result.socials.length} social{result.socials.length === 1 ? '' : 's'}, {result.links.length} link{result.links.length === 1 ? '' : 's'}
                  {result.reel ? ', 1 reel' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="text-text-muted hover:text-text-primary underline cursor-pointer"
                >
                  Try another URL
                </button>
              </div>

              {result.warnings?.length > 0 && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  {result.warnings[0]}
                </div>
              )}

              {/* Profile basics */}
              {(result.profile?.bio || result.profile?.avatarUrl) && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Profile Details</p>
                  {result.profile?.bio && (
                    <label className="flex items-start gap-3 p-3 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40">
                      <input type="checkbox" checked={selBio} onChange={(e) => setSelBio(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-text-primary">Bio / Tagline</span>
                          {existing.bio && <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-text-muted">Already set</span>}
                        </div>
                        <p className="text-xs text-text-muted line-clamp-2 mt-0.5">{result.profile.bio}</p>
                      </div>
                    </label>
                  )}
                  {result.profile?.avatarUrl && (
                    <label className="flex items-center gap-3 p-3 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40">
                      <input type="checkbox" checked={selAvatar} onChange={(e) => setSelAvatar(e.target.checked)} className="h-4 w-4 accent-brand" />
                      <img src={result.profile.avatarUrl} alt="" className="w-9 h-9 rounded-lg object-cover border border-border" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-text-primary">Profile Photo</span>
                          {existing.avatar && <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-text-muted">Already set</span>}
                        </div>
                        <p className="text-[11px] text-text-muted truncate">{result.profile.avatarUrl}</p>
                      </div>
                    </label>
                  )}
                </div>
              )}

              {/* Showreel */}
              {mode === 'pro' && result.reel && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Featured Reel</p>
                  <label className="flex items-center gap-3 p-3 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40">
                    <input type="checkbox" checked={selReel} onChange={(e) => setSelReel(e.target.checked)} className="h-4 w-4 accent-brand" />
                    <Icon icon="solar:clapperboard-play-bold" width="18" className="text-brand shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-bold text-text-primary block truncate">{result.reel.title}</span>
                      <span className="text-[11px] text-text-muted block truncate">{result.reel.url}</span>
                    </div>
                  </label>
                </div>
              )}

              {/* Contact */}
              {(result.contact?.email || (mode === 'pro' && result.contact?.phone) || (mode === 'critic' && result.contact?.whatsapp)) && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Booking &amp; Contact</p>
                  {result.contact.email && (
                    <label className="flex items-center gap-3 p-3 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40">
                      <input type="checkbox" checked={selEmail} onChange={(e) => setSelEmail(e.target.checked)} className="h-4 w-4 accent-brand" />
                      <Icon icon="solar:letter-bold" width="16" className="text-brand shrink-0" />
                      <span className="text-xs font-bold text-text-primary truncate">{result.contact.email}</span>
                    </label>
                  )}
                  {mode === 'pro' && result.contact.phone && (
                    <label className="flex items-center gap-3 p-3 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40">
                      <input type="checkbox" checked={selPhone} onChange={(e) => setSelPhone(e.target.checked)} className="h-4 w-4 accent-brand" />
                      <Icon icon="solar:phone-bold" width="16" className="text-brand shrink-0" />
                      <span className="text-xs font-bold text-text-primary truncate">{result.contact.phone}</span>
                    </label>
                  )}
                  {mode === 'critic' && result.contact.whatsapp && (
                    <label className="flex items-center gap-3 p-3 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40">
                      <input type="checkbox" checked={selWhatsapp} onChange={(e) => setSelWhatsapp(e.target.checked)} className="h-4 w-4 accent-brand" />
                      <Icon icon="simple-icons:whatsapp" width="15" className="text-emerald-400 shrink-0" />
                      <span className="text-xs font-bold text-text-primary truncate">{result.contact.whatsapp}</span>
                    </label>
                  )}
                </div>
              )}

              {/* Socials */}
              {result.socials?.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Social Profiles</p>
                  <div className="space-y-1.5">
                    {result.socials.map((s, idx) => {
                      const plat = detectPlatform(s.url);
                      const dup = existingUrlSet.has(normalizeCompareUrl(s.url));
                      return (
                        <label
                          key={`${s.platform}-${idx}`}
                          className="flex items-center gap-3 p-2.5 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(selSocials[idx])}
                            onChange={(e) => setSelSocials((p) => ({ ...p, [idx]: e.target.checked }))}
                            className="h-4 w-4 accent-brand"
                          />
                          <Icon icon={plat?.icon || 'solar:link-bold'} width="16" className={plat?.fg || 'text-text-secondary'} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-text-primary">{s.label}</span>
                              {dup && <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-text-muted">Already added</span>}
                            </div>
                            <span className="text-[11px] text-text-muted block truncate">{s.url}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Featured / Custom Links */}
              {result.links?.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Featured Links</p>
                  <div className="space-y-1.5">
                    {result.links.map((l, idx) => {
                      const plat = detectPlatform(l.url);
                      const dup = existingUrlSet.has(normalizeCompareUrl(l.url));
                      return (
                        <label
                          key={`${l.url}-${idx}`}
                          className="flex items-center gap-3 p-2.5 rounded-xl border border-border bg-surface-2 cursor-pointer hover:border-brand/40"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(selLinks[idx])}
                            onChange={(e) => setSelLinks((p) => ({ ...p, [idx]: e.target.checked }))}
                            className="h-4 w-4 accent-brand"
                          />
                          <Icon icon={plat?.icon || 'solar:link-round-bold'} width="15" className={plat?.fg || 'text-text-secondary'} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-text-primary truncate">{l.title}</span>
                              {dup && <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-text-muted shrink-0">Already added</span>}
                            </div>
                            <span className="text-[11px] text-text-muted block truncate">{l.url}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2.5 rounded-xl border border-border text-xs font-bold text-text-secondary hover:bg-surface-2 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={handleApply}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand hover:brightness-110 disabled:opacity-40 text-black text-xs font-black cursor-pointer"
                >
                  <Icon icon="solar:check-circle-bold" width="15" />
                  <span>Apply Selected ({selectedCount})</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
