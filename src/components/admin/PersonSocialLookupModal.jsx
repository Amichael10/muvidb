import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { supabase } from '../../lib/supabase';
import { uploadAdminImage } from '../../lib/imageUpload';
import { formatPersonName, toSentenceCase } from '../../utils/format';

function isOwnStorageUrl(url) {
  if (!url) return false;
  return url.includes('supabase.co/storage/') || url.includes('r2.dev/') || url.includes('image.tmdb.org');
}

function getPreviewUrl(url) {
  if (!url) return '';
  if (isOwnStorageUrl(url)) return url;
  return `/api/media?url=${encodeURIComponent(url)}`;
}

export default function PersonSocialLookupModal({
  isOpen,
  person,
  draftValues = null,
  saveDirectlyToDb = true,
  onApplied,
  onClose,
}) {
  const [loading, setLoading] = useState(false);
  const [regeneratingBio, setRegeneratingBio] = useState(false);
  const [mirroringUrl, setMirroringUrl] = useState('');
  const [downloadingUrl, setDownloadingUrl] = useState('');
  const [savingFields, setSavingFields] = useState(false);
  const [data, setData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [bioDraft, setBioDraft] = useState('');
  const [manualImageUrl, setManualImageUrl] = useState('');
  const [brokenImages, setBrokenImages] = useState(() => new Set());
  const [appliedBadges, setAppliedBadges] = useState({});
  const [loadingIgPhotos, setLoadingIgPhotos] = useState(false);
  const [igPagePhotos, setIgPagePhotos] = useState(null);
  const [photoTab, setPhotoTab] = useState('all');
  const [customIgInput, setCustomIgInput] = useState('');

  const actorName = draftValues?.name || person?.name || '';
  const actorId = person?.id || null;

  useEffect(() => {
    if (!isOpen || !actorName) return;
    setData(null);
    setErrorMsg('');
    setBioDraft(draftValues?.biography || person?.bio || '');
    setManualImageUrl('');
    setBrokenImages(new Set());
    setAppliedBadges({});
    setIgPagePhotos(null);
    setPhotoTab('all');
    setCustomIgInput('');
    runLookup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, actorId, actorName]);

  async function runLookup() {
    if (!actorName.trim()) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          task: 'lookup_person_social_and_bio',
          data: {
            personId: actorId || undefined,
            name: actorName.trim(),
            instagramUrl: draftValues?.instagram_url || person?.instagram_url || undefined,
            facebookUrl: draftValues?.facebook_url || person?.facebook_url || undefined,
            knownFor: draftValues?.known_for_department || person?.known_for_department || undefined,
            nationality: draftValues?.nationality || person?.nationality || undefined,
            currentBio: draftValues?.biography || person?.bio || undefined,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Social & bio lookup failed');
      setData(json);
      if (json.imdbBio) {
        setBioDraft(json.imdbBio);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Lookup failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegenerateBio() {
    if (!actorName.trim()) return;
    setRegeneratingBio(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          task: 'generate_person_imdb_bio',
          data: {
            personId: actorId || undefined,
            name: actorName.trim(),
            knownFor: draftValues?.known_for_department || person?.known_for_department || undefined,
            nationality: draftValues?.nationality || person?.nationality || undefined,
            birthDate: draftValues?.date_of_birth || person?.date_of_birth || undefined,
            currentBio: bioDraft || draftValues?.biography || person?.bio || undefined,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.bio) throw new Error(json.error || 'Could not generate bio');
      setBioDraft(json.bio);
      toast.success('IMDb-style bio generated!');
    } catch (err) {
      toast.error(err.message || 'Failed to generate bio');
    } finally {
      setRegeneratingBio(false);
    }
  }

  async function persistPatch(patch, successLabel, badgeKey) {
    setSavingFields(true);
    try {
      if (saveDirectlyToDb && actorId) {
        const dbPayload = {};
        if ('photo_url' in patch) dbPayload.photo_url = patch.photo_url;
        if ('instagram_url' in patch) dbPayload.instagram_url = patch.instagram_url;
        if ('facebook_url' in patch) dbPayload.facebook_url = patch.facebook_url;
        if ('twitter_url' in patch) dbPayload.twitter_url = patch.twitter_url;
        if (typeof patch.bio === 'string') {
          dbPayload.bio = toSentenceCase(patch.bio);
        }
        if (Object.keys(dbPayload).length) {
          const { error } = await supabase.from('people').update(dbPayload).eq('id', actorId);
          if (error) throw error;
        }
      }
      onApplied?.(patch);
      if (badgeKey) {
        setAppliedBadges((prev) => ({ ...prev, [badgeKey]: true }));
      }
      toast.success(successLabel);
    } catch (err) {
      toast.error(err.message || 'Could not update profile');
    } finally {
      setSavingFields(false);
    }
  }

  async function handleUsePhoto(rawUrl) {
    if (!rawUrl) return;
    setMirroringUrl(rawUrl);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          task: 'mirror_person_photo',
          data: {
            imageUrl: rawUrl,
            personId: actorId || undefined,
            name: actorName.trim(),
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.photoUrl) {
        throw new Error(json.error || 'Could not save photo to storage');
      }
      await persistPatch(
        { photo_url: json.photoUrl },
        saveDirectlyToDb && actorId ? 'Profile photo updated!' : 'Photo applied to form!',
        `photo:${rawUrl}`,
      );
    } catch (err) {
      toast.error(err.message || 'Could not use that image');
    } finally {
      setMirroringUrl('');
    }
  }

  async function handleDownloadPhoto(rawUrl, idx = 0) {
    if (!rawUrl) return;
    setDownloadingUrl(rawUrl);
    try {
      const fetchTarget = getPreviewUrl(rawUrl);
      const res = await fetch(fetchTarget);
      if (!res.ok) throw new Error('Image host blocked direct download');
      const blob = await res.blob();
      const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
      const slug = (data?.person?.slug || actorName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'actor');
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${slug}-${idx + 1}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      toast.success('Photo downloaded!');
    } catch (err) {
      toast.error(err.message || 'Could not download photo');
    } finally {
      setDownloadingUrl('');
    }
  }

  async function fetchInstagramPhotosForHandle(handleOrUrl) {
    const raw = String(handleOrUrl || '').trim();
    if (!raw) return;
    setLoadingIgPhotos(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          task: 'fetch_instagram_person_photos',
          data: { handleOrUrl: raw, name: actorName.trim(), limit: 12 },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load Instagram page photos');
      const nextPhotos = Array.isArray(json.photos) ? json.photos : [];
      setIgPagePhotos({
        handle: json.handle,
        photos: nextPhotos,
        note: json.note || null,
      });
      setPhotoTab('ig');
      if (json.profile) {
        const fetchedHandle = json.profile.username;
        const igCard = {
          handle: fetchedHandle,
          url: `https://www.instagram.com/${fetchedHandle}/`,
          name: json.profile.name || null,
          biography: json.profile.biography || null,
          looksLikeActorBio: Boolean(
            json.profile.biography &&
              /\b(actor|actress|nollywood|filmmaker|film\s*maker|director|producer|thespian|screenwriter|cinematographer|cinema|movies?|tv\s*personality)\b/i.test(
                json.profile.biography,
              ),
          ),
          followers: json.profile.followers ?? null,
          profilePictureUrl: json.profile.profilePictureUrl || null,
          verifiedByBusinessDiscovery: true,
          reason: 'Fetched via Instagram Graph API',
        };
        setData((prev) => {
          if (!prev) return prev;
          const existing = prev.instagramMatches || [];
          const hasMatch = existing.some((m) => m.handle.toLowerCase() === fetchedHandle.toLowerCase());
          const updatedMatches = hasMatch
            ? existing.map((m) => (m.handle.toLowerCase() === fetchedHandle.toLowerCase() ? { ...m, ...igCard } : m))
            : [igCard, ...existing];
          return { ...prev, instagramMatches: updatedMatches };
        });
      }
      if (nextPhotos.length > 0) {
        toast.success(`Loaded ${nextPhotos.length} photo(s) from @${json.handle}`);
      } else {
        toast(json.note || `No public feed photos returned for @${json.handle}`);
      }
    } catch (err) {
      toast.error(err.message || 'Could not load Instagram photos');
    } finally {
      setLoadingIgPhotos(false);
    }
  }

  async function handleUploadLocalFile(file) {
    if (!file) return;
    setMirroringUrl('local-upload');
    try {
      const { url, error } = await uploadAdminImage(file, 'people');
      if (error || !url) throw new Error(error || 'Upload failed');
      await persistPatch(
        { photo_url: url },
        saveDirectlyToDb && actorId ? 'Uploaded & set as profile photo!' : 'Uploaded photo applied to form!',
        'photo:local',
      );
    } catch (err) {
      toast.error(err.message || 'Could not upload file');
    } finally {
      setMirroringUrl('');
    }
  }

  if (!isOpen) return null;

  const fallbackNameQuery = encodeURIComponent(`"${actorName}" Nollywood`);
  const quickLinks = data?.quickSearchLinks || {
    instagramGoogle: `https://www.google.com/search?q=${encodeURIComponent(`site:instagram.com "${actorName}" Nollywood`)}`,
    instagramDirect: `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(actorName)}`,
    facebookPeople: `https://www.facebook.com/search/people/?q=${encodeURIComponent(actorName)}`,
    facebookGoogle: `https://www.google.com/search?q=${encodeURIComponent(`site:facebook.com "${actorName}" Nollywood`)}`,
    googleImages: `https://www.google.com/search?tbm=isch&q=${fallbackNameQuery}`,
  };

  const rawActivePhotos =
    photoTab === 'ig' && igPagePhotos
      ? igPagePhotos.photos
      : (data?.photoCandidates || []);
  const visiblePhotos = rawActivePhotos.filter((c) => !brokenImages.has(c.url));
  const allWebPhotosCount = (data?.photoCandidates || []).filter((c) => !brokenImages.has(c.url)).length;
  const igOnlyCount = (igPagePhotos?.photos || []).filter((c) => !brokenImages.has(c.url)).length;
  const topIgUrl = data?.instagramMatches?.[0]?.url || null;
  const topFbUrl = data?.facebookMatches?.[0]?.url || null;
  const topTwitterUrl = data?.otherSocials?.twitter_url || null;
  const hasSocialLinks = Boolean(topIgUrl || topFbUrl || topTwitterUrl);
  const hasBioText = Boolean(bioDraft.trim());

  function buildSocialPatch() {
    const patch = {};
    if (topIgUrl) patch.instagram_url = topIgUrl;
    if (topFbUrl) patch.facebook_url = topFbUrl;
    if (topTwitterUrl) patch.twitter_url = topTwitterUrl;
    return patch;
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-2/80 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-border bg-surface">
              {(draftValues?.photo_url || person?.photo_url) ? (
                <img
                  src={draftValues?.photo_url || person?.photo_url}
                  alt={actorName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs font-bold text-text-muted">
                  ?
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-base font-black text-text-primary">
                  {formatPersonName(actorName)}
                </h3>
                <span className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand">
                  IG / FB & IMDb Bio
                </span>
              </div>
              <p className="truncate text-[11px] text-text-muted">
                {data?.creditsSummary?.length
                  ? `Credits: ${data.creditsSummary.slice(0, 3).map((c) => c.title).join(', ')}`
                  : 'Searching Instagram, Facebook, web portraits & crafting IMDb bio'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runLookup}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand disabled:opacity-50"
            >
              <Icon icon="solar:refresh-linear" className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Searching...' : 'Re-search'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-surface p-2 text-text-muted hover:text-text-primary"
              aria-label="Close modal"
            >
              <Icon icon="solar:close-circle-linear" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5 custom-scrollbar">
          {/* Quick-open manual search bar (always available even for private FB/IG profiles) */}
          <div className="rounded-xl border border-border bg-surface-2/50 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                Quick Open Search Tabs (if profile is private / personal)
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={quickLinks.instagramGoogle}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-pink-500/30 bg-pink-500/10 px-3 py-1.5 text-xs font-bold text-pink-300 hover:bg-pink-500/20"
              >
                <Icon icon="mdi:instagram" className="w-4 h-4" />
                Google IG Search
              </a>
              <a
                href={quickLinks.instagramDirect}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand"
              >
                <Icon icon="solar:magnifer-linear" className="w-3.5 h-3.5" />
                Search inside Instagram
              </a>
              <a
                href={quickLinks.facebookPeople}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-300 hover:bg-blue-500/20"
              >
                <Icon icon="mdi:facebook" className="w-4 h-4" />
                Facebook People Search
              </a>
              <a
                href={quickLinks.facebookGoogle}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand"
              >
                Google FB Search
              </a>
              <a
                href={quickLinks.googleImages}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand"
              >
                <Icon icon="solar:gallery-wide-linear" className="w-3.5 h-3.5" />
                Google Images
              </a>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-300">
              {errorMsg}
            </div>
          )}

          {data?.searchEnginesUsed?.length > 0 && !loading && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="font-bold text-text-muted uppercase tracking-wider mr-1">Powered by:</span>
              {data.searchEnginesUsed.map((engine) => (
                <span
                  key={engine}
                  className="rounded-full border border-brand/25 bg-brand/10 px-2.5 py-0.5 font-bold text-brand"
                >
                  {engine}
                </span>
              ))}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface-2/40 py-12 text-center">
              <Icon icon="solar:refresh-linear" className="w-7 h-7 animate-spin text-brand" />
              <div>
                <p className="text-sm font-bold text-text-primary">
                  Searching Instagram, Facebook & writing IMDb bio...
                </p>
                <p className="text-xs text-text-muted mt-1">
                  Checking Google grounding + @muvidb_ Instagram Business Discovery
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* 1. Instagram & Facebook Discovered Matches */}
              <div className="grid gap-4 md:grid-cols-2">
                {/* Instagram */}
                <div className="rounded-xl border border-border bg-surface-2/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-text-primary">
                      <Icon icon="mdi:instagram" className="w-4 h-4 text-pink-400" />
                      Instagram Matches
                    </h4>
                    <span className="text-[10px] text-text-muted">
                      {data?.instagramMatches?.length || 0} found
                    </span>
                  </div>

                  {!data?.instagramMatches?.length ? (
                    <p className="text-xs text-text-muted">
                      No public Instagram handle matched automatically. Use the quick search buttons above, copy their photo URL or save the photo below.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.instagramMatches.map((ig) => (
                        <div
                          key={ig.handle}
                          className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3"
                        >
                          {ig.profilePictureUrl ? (
                            <img
                              src={getPreviewUrl(ig.profilePictureUrl)}
                              alt={ig.handle}
                              className="h-11 w-11 shrink-0 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 text-pink-400">
                              <Icon icon="mdi:instagram" className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={ig.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate text-xs font-bold text-text-primary hover:text-brand hover:underline"
                              >
                                @{ig.handle}
                              </a>
                              {ig.verifiedByBusinessDiscovery && (
                                <span className="rounded bg-green-500/15 px-1.5 py-0.5 text-[9px] font-bold text-green-400">
                                  Live IG API
                                </span>
                              )}
                              {ig.looksLikeActorBio && (
                                <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[9px] font-bold text-brand">
                                  Actor / Film Bio
                                </span>
                              )}
                            </div>
                            {ig.name && (
                              <p className="truncate text-[11px] font-medium text-text-secondary">
                                {ig.name}
                                {ig.followers != null ? ` · ${Number(ig.followers).toLocaleString()} followers` : ''}
                              </p>
                            )}
                            {ig.biography && (
                              <p className="mt-1.5 whitespace-pre-line rounded-lg border border-border/70 bg-surface-2/80 px-2.5 py-1.5 text-[11px] leading-snug text-text-primary">
                                {ig.biography}
                              </p>
                            )}
                            <p className="mt-1 line-clamp-2 text-[10px] text-text-muted">{ig.reason}</p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={savingFields}
                                onClick={() =>
                                  persistPatch({ instagram_url: ig.url }, 'Instagram URL applied!', `ig:${ig.handle}`)
                                }
                                className="rounded-lg bg-brand/15 px-2.5 py-1 text-[10px] font-bold text-brand hover:bg-brand hover:text-black transition-colors"
                              >
                                {appliedBadges[`ig:${ig.handle}`] ? '✓ IG Link Applied' : 'Apply IG Link'}
                              </button>
                              <button
                                type="button"
                                disabled={loadingIgPhotos}
                                onClick={() => fetchInstagramPhotosForHandle(ig.url)}
                                className="rounded-lg border border-pink-500/30 bg-pink-500/10 px-2.5 py-1 text-[10px] font-bold text-pink-300 hover:bg-pink-500/20 disabled:opacity-50"
                              >
                                {loadingIgPhotos && igPagePhotos?.handle === ig.handle ? 'Loading...' : 'Fetch IG Photos'}
                              </button>
                              <a
                                href={ig.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg border border-border px-2.5 py-1 text-[10px] font-bold text-text-muted hover:text-text-primary"
                              >
                                Open Profile ↗
                              </a>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Manual IG handle / URL photo fetcher */}
                  <div className="flex items-center gap-1.5 border-t border-border/60 pt-2.5">
                    <input
                      type="text"
                      value={customIgInput}
                      onChange={(e) => setCustomIgInput(e.target.value)}
                      placeholder="Know their @handle or IG link? Fetch bio & photos..."
                      className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] text-text-primary outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      disabled={!customIgInput.trim() || loadingIgPhotos}
                      onClick={() => fetchInstagramPhotosForHandle(customIgInput)}
                      className="shrink-0 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[10px] font-bold text-text-primary hover:border-brand disabled:opacity-50"
                    >
                      {loadingIgPhotos ? 'Loading...' : 'Fetch IG'}
                    </button>
                  </div>
                </div>

                {/* Facebook */}
                <div className="rounded-xl border border-border bg-surface-2/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-text-primary">
                      <Icon icon="mdi:facebook" className="w-4 h-4 text-blue-400" />
                      Facebook Matches
                    </h4>
                    <span className="text-[10px] text-text-muted">
                      {data?.facebookMatches?.length || 0} found
                    </span>
                  </div>

                  {!data?.facebookMatches?.length ? (
                    <p className="text-xs text-text-muted">
                      No public Facebook page returned from Google index. Use &ldquo;Facebook People Search&rdquo; above to check personal profiles directly.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.facebookMatches.map((fb) => (
                        <div
                          key={fb.url}
                          className="rounded-xl border border-border bg-surface p-3 space-y-1.5"
                        >
                          <a
                            href={fb.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block truncate text-xs font-bold text-text-primary hover:text-brand hover:underline"
                          >
                            {fb.label}
                          </a>
                          <p className="truncate text-[10px] text-text-muted">{fb.url}</p>
                          <p className="line-clamp-2 text-[10px] text-text-muted">{fb.reason}</p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <button
                              type="button"
                              disabled={savingFields}
                              onClick={() =>
                                persistPatch({ facebook_url: fb.url }, 'Facebook URL applied!', `fb:${fb.url}`)
                              }
                              className="rounded-lg bg-brand/15 px-2.5 py-1 text-[10px] font-bold text-brand hover:bg-brand hover:text-black transition-colors"
                            >
                              {appliedBadges[`fb:${fb.url}`] ? '✓ Applied Link' : 'Use FB Link'}
                            </button>
                            <a
                              href={fb.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg border border-border px-2.5 py-1 text-[10px] font-bold text-text-muted hover:text-text-primary"
                            >
                              Open Profile ↗
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Manual IG handle / URL photo fetcher */}
                  <div className="flex items-center gap-1.5 border-t border-border/60 pt-2.5">
                    <input
                      type="text"
                      value={customIgInput}
                      onChange={(e) => setCustomIgInput(e.target.value)}
                      placeholder="Know their @handle or IG link? Fetch bio & photos..."
                      className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] text-text-primary outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      disabled={!customIgInput.trim() || loadingIgPhotos}
                      onClick={() => fetchInstagramPhotosForHandle(customIgInput)}
                      className="shrink-0 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[10px] font-bold text-text-primary hover:border-brand disabled:opacity-50"
                    >
                      {loadingIgPhotos ? 'Loading...' : 'Fetch IG'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Photo Candidates Grid + Download / Use as Profile Pic */}
              <div className="rounded-xl border border-border bg-surface-2/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-text-primary">
                      <Icon icon="solar:camera-linear" className="w-4 h-4 text-brand" />
                      {photoTab === 'ig' && igPagePhotos
                        ? `@${igPagePhotos.handle} Instagram Photos (${visiblePhotos.length})`
                        : `Photos Found (${visiblePhotos.length})`}
                    </h4>
                    <p className="text-[11px] text-text-muted">
                      Download any image to your device, or click &ldquo;Use as Profile Pic&rdquo; to mirror permanently into MuviDB storage.
                    </p>
                  </div>
                  {igPagePhotos && (
                    <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
                      <button
                        type="button"
                        onClick={() => setPhotoTab('ig')}
                        className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors ${
                          photoTab === 'ig' ? 'bg-brand text-black' : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        IG Page ({igOnlyCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotoTab('all')}
                        className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors ${
                          photoTab === 'all' ? 'bg-brand text-black' : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        Web Search ({allWebPhotosCount})
                      </button>
                    </div>
                  )}
                </div>

                {loadingIgPhotos ? (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface py-8 text-xs font-bold text-text-primary">
                    <Icon icon="solar:refresh-linear" className="w-4 h-4 animate-spin text-brand" />
                    Fetching photos from Instagram page...
                  </div>
                ) : visiblePhotos.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {visiblePhotos.map((photo, idx) => {
                      const isMirroring = mirroringUrl === photo.url;
                      const isDownloading = downloadingUrl === photo.url;
                      const isApplied = appliedBadges[`photo:${photo.url}`];
                      const sourceHref = photo.sourcePage || photo.url;
                      return (
                        <div
                          key={photo.url}
                          className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface"
                        >
                          <div className="relative aspect-square w-full bg-bg">
                            <img
                              src={getPreviewUrl(photo.url)}
                              alt={photo.label || actorName}
                              onError={() =>
                                setBrokenImages((prev) => {
                                  const next = new Set(prev);
                                  next.add(photo.url);
                                  return next;
                                })
                              }
                              className="h-full w-full object-cover"
                            />
                            <a
                              href={sourceHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={sourceHref}
                              className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-white hover:bg-brand hover:text-black transition-colors"
                            >
                              {photo.sourceLabel} ↗
                            </a>
                          </div>
                          <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                            <p className="truncate text-[10px] font-medium text-text-muted" title={photo.label}>
                              {photo.label}
                            </p>
                            <div className="flex flex-col gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(mirroringUrl) || savingFields}
                                onClick={() => handleUsePhoto(photo.url)}
                                className="w-full rounded-lg bg-brand px-2 py-1.5 text-[10px] font-black text-black hover:opacity-90 disabled:opacity-50"
                              >
                                {isMirroring
                                  ? 'Saving Photo...'
                                  : isApplied
                                  ? '✓ Set as Profile Pic'
                                  : 'Use as Profile Pic'}
                              </button>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  disabled={isDownloading}
                                  onClick={() => handleDownloadPhoto(photo.url, idx)}
                                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-surface-2 px-2 py-1 text-[10px] font-bold text-text-primary hover:border-brand disabled:opacity-50"
                                >
                                  <Icon icon="solar:download-minimalistic-linear" className="w-3 h-3" />
                                  {isDownloading ? 'Saving...' : 'Download'}
                                </button>
                                <a
                                  href={sourceHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={photo.sourcePage ? `Open source page: ${photo.sourcePage}` : `Open image URL: ${photo.url}`}
                                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-surface-2 px-2 py-1 text-[10px] font-bold text-text-primary hover:border-brand hover:text-brand"
                                >
                                  <Icon icon="solar:square-top-down-linear" className="w-3 h-3" />
                                  Source ↗
                                </a>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed border-border bg-surface px-3 py-4 text-center text-xs text-text-muted">
                    {photoTab === 'ig' && igPagePhotos?.note
                      ? igPagePhotos.note
                      : 'No direct image thumbnails came back from search yet. Open Instagram, Facebook, or Google Images above, right-click any photo → "Copy image address", and paste it below (or drop a downloaded file).'}
                  </p>
                )}

                {/* Paste external image URL OR Upload local image */}
                <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                  <input
                    type="url"
                    value={manualImageUrl}
                    onChange={(e) => setManualImageUrl(e.target.value)}
                    placeholder="Paste copied IG / FB / press image URL to save & mirror permanently..."
                    className="min-w-[220px] flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-primary outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    disabled={!manualImageUrl.trim() || Boolean(mirroringUrl)}
                    onClick={() => handleUsePhoto(manualImageUrl.trim())}
                    className="rounded-lg bg-brand px-3 py-2 text-xs font-black text-black disabled:opacity-50"
                  >
                    {mirroringUrl === manualImageUrl.trim() ? 'Mirroring...' : 'Save URL as Pic'}
                  </button>
                  <label className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-xs font-bold text-text-primary hover:border-brand">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={Boolean(mirroringUrl)}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadLocalFile(file);
                        e.target.value = '';
                      }}
                    />
                    {mirroringUrl === 'local-upload' ? 'Uploading...' : 'Upload Saved File'}
                  </label>
                </div>
              </div>

              {/* 3. Gemini IMDb-Style Bio */}
              <div className="rounded-xl border border-border bg-surface-2/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-text-primary">
                      <Icon icon="solar:document-text-linear" className="w-4 h-4 text-brand" />
                      Gemini IMDb-Style Biography
                    </h4>
                    <p className="text-[11px] text-text-muted">
                      Grounded in their MuviDB filmography and verified web results. Edit before applying if needed.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRegenerateBio}
                      disabled={regeneratingBio}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[11px] font-bold text-text-primary hover:border-brand disabled:opacity-50"
                    >
                      <Icon icon="solar:magic-stick-3-linear" className={`w-3.5 h-3.5 text-brand ${regeneratingBio ? 'animate-spin' : ''}`} />
                      {regeneratingBio ? 'Writing...' : 'Regenerate IMDb Bio'}
                    </button>
                    <button
                      type="button"
                      disabled={!bioDraft.trim() || savingFields}
                      onClick={() =>
                        persistPatch(
                          { bio: bioDraft.trim(), biography: bioDraft.trim() },
                          saveDirectlyToDb && actorId ? 'IMDb bio saved to profile!' : 'IMDb bio applied to form!',
                          'bio',
                        )
                      }
                      className="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-black text-black disabled:opacity-50"
                    >
                      {appliedBadges.bio ? '✓ Bio Applied' : 'Use This Bio'}
                    </button>
                  </div>
                </div>

                <textarea
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  rows={5}
                  placeholder="Gemini will draft an IMDb-style biography here..."
                  className="w-full rounded-xl border border-border bg-surface p-3 text-sm leading-relaxed text-text-primary outline-none focus:border-brand custom-scrollbar"
                />

                {data?.sources?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-text-muted">
                    <span className="font-bold">Sources:</span>
                    {data.sources.slice(0, 6).map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate max-w-[180px] rounded border border-border bg-surface px-2 py-0.5 hover:border-brand hover:text-text-primary"
                      >
                        {s.title}
                      </a>
                    ))}
                  </div>
                )}

                {data?.exaSources?.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-2.5 space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                      Exa Evidence Excerpts (Verify Before Saving)
                    </span>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                      {data.exaSources.map((src) => (
                        <div key={src.url} className="rounded-lg border border-border/60 bg-surface p-2 text-[11px]">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-emerald-400 hover:underline block truncate"
                          >
                            {src.title}
                          </a>
                          {src.excerpt && <p className="text-text-muted mt-0.5 leading-snug">{src.excerpt}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-2/80 px-5 py-3">
          <span className="text-[11px] text-text-muted">
            {saveDirectlyToDb && actorId
              ? 'Changes applied here save directly to this actor in MuviDB.'
              : 'Changes applied here update the Edit Form draft — remember to click Save when done.'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {hasSocialLinks && !loading && (
              <button
                type="button"
                disabled={savingFields}
                onClick={() => {
                  const patch = buildSocialPatch();
                  if (Object.keys(patch).length) {
                    persistPatch(patch, 'Social link(s) applied (bio unchanged)!', 'links');
                  }
                }}
                className="rounded-xl border border-brand/40 bg-brand/15 px-3.5 py-2 text-xs font-black text-brand hover:bg-brand hover:text-black transition-colors disabled:opacity-50"
              >
                {appliedBadges.links ? '✓ Links Applied' : 'Apply Links Only'}
              </button>
            )}
            {hasBioText && !loading && (
              <button
                type="button"
                disabled={savingFields}
                onClick={() =>
                  persistPatch(
                    { bio: bioDraft.trim(), biography: bioDraft.trim() },
                    saveDirectlyToDb && actorId ? 'IMDb bio saved to profile!' : 'IMDb bio applied to form!',
                    'bio',
                  )
                }
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-bold text-text-primary hover:border-brand disabled:opacity-50"
              >
                {appliedBadges.bio ? '✓ Bio Applied' : 'Apply Bio Only'}
              </button>
            )}
            {hasSocialLinks && hasBioText && !loading && (
              <button
                type="button"
                disabled={savingFields}
                onClick={() => {
                  const patch = {
                    ...buildSocialPatch(),
                    bio: bioDraft.trim(),
                    biography: bioDraft.trim(),
                  };
                  persistPatch(patch, 'Social links & bio applied!', 'all');
                }}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-black text-black disabled:opacity-50"
              >
                {appliedBadges.all ? '✓ Applied Socials & Bio' : 'Apply Socials & Bio'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-bold text-text-primary hover:border-brand"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
