import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { authHeaders } from '../../lib/apiAuth';
import {
  applySpotlightNoteFlag,
  buildInstantOutreachCommand,
  copySpotlightBlobToClipboard,
  fetchPersonSpotlightInputs,
  fillOutreachTemplate,
  instagramDmUrl,
  instagramProfileUrl,
  isSpotlightAttached,
  parseInstagramHandle,
} from '../../lib/outreach';
import {
  buildCareerPassportModel,
  generateSpotlightShareCardJpeg,
  spotlightShareFilename,
} from '../../lib/careerPassport';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function InstantOutreachPanel({
  user,
  template,
  outreachByPerson,
  selectedPersonExternal,
  onOutreachSaved,
  onClearExternal,
}) {
  const panelRef = useRef(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);

  const [person, setPerson] = useState(null);
  const [handleInput, setHandleInput] = useState('');
  const [message, setMessage] = useState('');
  const [attachSpotlight, setAttachSpotlight] = useState(true);
  const [includeMetrics, setIncludeMetrics] = useState(true);

  const [spotlightInputs, setSpotlightInputs] = useState(null);
  const [loadingCardData, setLoadingCardData] = useState(false);
  const [renderingCard, setRenderingCard] = useState(false);
  const [cardBlob, setCardBlob] = useState(null);
  const [cardPreviewUrl, setCardPreviewUrl] = useState('');
  const [cardModel, setCardModel] = useState(null);

  const [tailoringAi, setTailoringAi] = useState(false);
  const [saving, setSaving] = useState(false);
  const [queuedCommand, setQueuedCommand] = useState('');

  // Load person passed from a table row ("Instant Send")
  useEffect(() => {
    if (!selectedPersonExternal) return;
    selectArtist(selectedPersonExternal);
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPersonExternal]);

  // Debounced global artist search across all people in DB
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const cleanHandleSearch = trimmed.replace(/^@/, '');
        const { data, error } = await supabase
          .from('people')
          .select('id, name, slug, photo_url, instagram_url, film_count, popularity_score, known_for_department, bio, nationality, claimed_by, is_verified, gender')
          .or(`name.ilike.%${trimmed}%,instagram_url.ilike.%${cleanHandleSearch}%`)
          .order('film_count', { ascending: false, nullsFirst: false })
          .limit(12);
        if (error) throw error;
        setResults(data || []);
        setShowDropdown(true);
      } catch (err) {
        console.error('Instant Send artist search failed:', err);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  // Revoke previous preview object URL cleanly
  useEffect(() => {
    return () => {
      if (cardPreviewUrl) URL.revokeObjectURL(cardPreviewUrl);
    };
  }, [cardPreviewUrl]);

  // Re-render 4:5 Spotlight Share Card whenever spotlightInputs or includeMetrics changes
  useEffect(() => {
    if (!spotlightInputs?.person?.id) return;
    let cancelled = false;
    (async () => {
      setRenderingCard(true);
      try {
        const model = buildCareerPassportModel({
          person: spotlightInputs.person,
          credits: spotlightInputs.credits,
          stageCredits: spotlightInputs.stageCredits,
          shareMessage: 'View my professional profile on MuviDB — credits, showreels & direct booking.',
          baseUrl: 'https://muvidb.com',
        });
        const blob = await generateSpotlightShareCardJpeg(model, { includeMetrics });
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(blob);
        setCardModel(model);
        setCardBlob(blob);
        setCardPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
      } catch (err) {
        console.error('Failed to render Spotlight card:', err);
      } finally {
        if (!cancelled) setRenderingCard(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [spotlightInputs, includeMetrics]);

  const selectArtist = async (picked) => {
    setPerson(picked);
    setShowDropdown(false);
    setQuery('');
    setQueuedCommand('');

    const parsedHandle = parseInstagramHandle(picked.instagram_url);
    setHandleInput(parsedHandle ? `@${parsedHandle}` : '');

    const existing = outreachByPerson[picked.id];
    const initialMsg = existing?.last_message || fillOutreachTemplate(template, picked);
    setMessage(initialMsg);
    setAttachSpotlight(isSpotlightAttached(existing?.notes));

    setLoadingCardData(true);
    try {
      const inputs = await fetchPersonSpotlightInputs(supabase, picked);
      setSpotlightInputs(inputs);
    } catch (err) {
      console.error('Failed loading spotlight inputs:', err);
      setSpotlightInputs({ person: picked, credits: [], stageCredits: [], highlightTitles: [] });
    } finally {
      setLoadingCardData(false);
    }
  };

  const clearArtist = () => {
    setPerson(null);
    setSpotlightInputs(null);
    setCardBlob(null);
    setCardModel(null);
    setQueuedCommand('');
    if (cardPreviewUrl) URL.revokeObjectURL(cardPreviewUrl);
    setCardPreviewUrl('');
    onClearExternal?.();
  };

  const parsedCurrentHandle = useMemo(() => parseInstagramHandle(handleInput), [handleInput]);

  const persistOutreachRecord = async (statusOverride) => {
    if (!person) return null;
    if (!parsedCurrentHandle) {
      toast.error(`Enter a valid Instagram @handle for ${person.name}`);
      return null;
    }
    if (!message.trim()) {
      toast.error('Message copy cannot be empty');
      return null;
    }

    setSaving(true);
    try {
      const normalizedIgUrl = `https://instagram.com/${parsedCurrentHandle}`;
      if (normalizedIgUrl !== person.instagram_url) {
        const { error: igErr } = await supabase
          .from('people')
          .update({ instagram_url: normalizedIgUrl })
          .eq('id', person.id);
        if (igErr) throw igErr;
      }

      const existing = outreachByPerson[person.id];
      const nextNotes = applySpotlightNoteFlag(existing?.notes || 'Instant Send', attachSpotlight);
      const nextStatus = statusOverride || existing?.status || 'queued';
      const payload = {
        person_id: person.id,
        status: nextStatus,
        last_message: message.trim(),
        notes: nextNotes,
        updated_at: new Date().toISOString(),
        updated_by: user?.id || null,
      };
      if (nextStatus === 'sent') {
        payload.contacted_at = new Date().toISOString();
      }

      const { data: savedRow, error: saveErr } = await supabase
        .from('artist_outreach')
        .upsert(payload, { onConflict: 'person_id' })
        .select('id, person_id, status, notes, last_message, contacted_at, updated_at')
        .single();
      if (saveErr) throw saveErr;

      const updatedPerson = { ...person, instagram_url: normalizedIgUrl };
      setPerson(updatedPerson);
      onOutreachSaved?.(updatedPerson, savedRow);
      return { updatedPerson, savedRow };
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Failed to save Instant Send outreach');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleAiTailor = async () => {
    if (!person) return;
    setTailoringAi(true);
    const tId = toast.loading(`Tailoring AI pitch for ${person.name}...`);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/data?_r=outreach&action=generate_single&person_id=${encodeURIComponent(person.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ person_id: person.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'AI pitch generation failed');
      setMessage(data.message);
      toast.success('Tailored pitch ready', { id: tId });
    } catch (err) {
      toast.error(err.message || 'Could not generate AI pitch', { id: tId });
    } finally {
      setTailoringAi(false);
    }
  };

  const handleQueueAndGetNpx = async () => {
    const res = await persistOutreachRecord('queued');
    if (!res) return;
    const cmd = buildInstantOutreachCommand({
      person: res.updatedPerson,
      handle: parsedCurrentHandle,
      attachSpotlight,
    });
    setQueuedCommand(cmd);
    try {
      await navigator.clipboard.writeText(cmd);
      toast.success('Queued! npx command copied to clipboard.');
    } catch {
      toast.success('Queued! Copy the npx command below to run.');
    }
  };

  const handleCopyImage = async () => {
    try {
      await copySpotlightBlobToClipboard(cardBlob);
      toast.success('Spotlight image copied! Paste (Ctrl+V) directly inside Instagram DM.');
    } catch (err) {
      toast.error(err.message || 'Could not copy image to clipboard');
    }
  };

  const handleCopyMsgAndOpenIg = async () => {
    if (!parsedCurrentHandle) {
      toast.error('Enter an Instagram @handle first');
      return;
    }
    try {
      await navigator.clipboard.writeText(message.trim());
      toast.success(`Message copied! Paste & send to @${parsedCurrentHandle} on Instagram.`);
    } catch {
      toast.error('Clipboard copy blocked — copy the text manually.');
    }
    const url = instagramDmUrl(parsedCurrentHandle) || instagramProfileUrl(parsedCurrentHandle);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleMarkSent = async () => {
    const res = await persistOutreachRecord('sent');
    if (res) {
      toast.success(`Marked ${person.name} as Sent!`);
    }
  };

  return (
    <section
      ref={panelRef}
      className="card-cal rounded-2xl border border-brand/25 bg-gradient-to-br from-surface via-surface to-brand/[0.03] p-4 sm:p-5 space-y-4"
    >
      {/* Header & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-brand/15 text-brand border border-brand/25">
              <Icon icon="solar:bolt-bold" className="text-xs" />
              Instant Send Studio
            </span>
            <span className="text-[11px] font-medium text-text-muted">
              Search any artist → Auto-fill @handle &amp; pitch → Attach 4:5 Spotlight Card → Send via <code className="text-brand">npx</code> or Manual IG
            </span>
          </div>
          <h2 className="text-lg font-bold text-text-primary mt-1">Direct Artist Outreach</h2>
        </div>

        {/* Search box */}
        <div className="relative w-full lg:w-[420px]">
          <Icon
            icon="solar:magnifer-linear"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-base"
          />
          <input
            type="text"
            value={query}
            onFocus={() => results.length && setShowDropdown(true)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search artist name or @handle (e.g. Bimbo Ademoye)..."
            className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-border bg-bg text-xs font-medium text-text-primary focus:outline-none focus:border-brand"
          />
          {searching && (
            <Icon
              icon="solar:restart-circle-linear"
              className="animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-brand text-base"
            />
          )}

          {showDropdown && results.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl border border-border bg-surface shadow-2xl max-h-80 overflow-y-auto divide-y divide-border">
              {results.map((item) => {
                const igHandle = parseInstagramHandle(item.instagram_url);
                const existing = outreachByPerson[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectArtist(item)}
                    className="w-full p-2.5 flex items-center justify-between gap-3 text-left hover:bg-surface-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.photo_url ? (
                        <img
                          src={item.photo_url}
                          alt={item.name}
                          className="w-9 h-9 rounded-lg object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-surface-2 border border-border flex items-center justify-center text-xs font-bold text-text-muted shrink-0">
                          {item.name?.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-text-primary truncate">{item.name}</span>
                          {item.is_verified && <Icon icon="solar:verified-check-bold" className="text-xs text-brand shrink-0" />}
                        </div>
                        <p className="text-[11px] text-text-muted truncate">
                          {item.known_for_department || 'Talent'} · {item.film_count || 0} films
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {igHandle ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-pink-500/10 text-pink-500 border border-pink-500/20">
                          @{igHandle}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-surface-2 text-text-muted border border-border">
                          No IG yet
                        </span>
                      )}
                      {existing?.status && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-brand/10 text-brand capitalize">
                          {existing.status}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Selected Artist Workspace */}
      {!person ? (
        <div className="rounded-xl border border-dashed border-border bg-bg/50 px-4 py-5 text-center text-xs text-text-muted">
          Search any artist above (or click <strong>Instant Send</strong> on any queue row below) to auto-fill their Instagram <strong>@handle</strong>, draft an editable pitch, and attach their custom <strong>4:5 QR Spotlight Share Card</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
          {/* Left: Handle + Pitch Editor + Execution */}
          <div className="lg:col-span-7 space-y-3.5">
            {/* Artist identity header */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-bg/70 border border-border">
              <div className="flex items-center gap-3 min-w-0">
                {person.photo_url ? (
                  <img
                    src={person.photo_url}
                    alt={person.name}
                    className="w-11 h-11 rounded-xl object-cover border border-border shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-surface-2 border border-border flex items-center justify-center text-xs font-bold">
                    {person.name?.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      to={`/people/${person.slug || person.id}`}
                      target="_blank"
                      className="text-sm font-bold text-text-primary hover:text-brand transition-colors"
                    >
                      {person.name}
                    </Link>
                    {outreachByPerson[person.id]?.status && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand/10 text-brand capitalize">
                        {outreachByPerson[person.id].status}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-muted truncate">
                    {person.known_for_department || 'Film Professional'} · {person.film_count || 0} films
                    {spotlightInputs?.highlightTitles?.length > 0 && (
                      <> · Credits: {spotlightInputs.highlightTitles.join(', ')}</>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearArtist}
                className="text-xs font-bold text-text-muted hover:text-text-primary px-2 py-1 rounded-lg hover:bg-surface-2"
              >
                Clear
              </button>
            </div>

            {/* Instagram @handle field */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-text-primary">
                  Instagram Handle
                </label>
                {parsedCurrentHandle && (
                  <a
                    href={instagramProfileUrl(parsedCurrentHandle)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-bold text-brand hover:underline inline-flex items-center gap-1"
                  >
                    instagram.com/{parsedCurrentHandle}
                    <Icon icon="solar:arrow-right-up-linear" />
                  </a>
                )}
              </div>
              <input
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="@instagram_handle or https://instagram.com/..."
                className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand"
              />
            </div>

            {/* Editable Message */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-text-primary">
                  Outreach Message (Editable)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={tailoringAi}
                    onClick={handleAiTailor}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand/10 text-brand border border-brand/25 text-[11px] font-bold hover:bg-brand/20 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Icon icon="solar:magic-stick-3-bold" className={tailoringAi ? 'animate-spin' : ''} />
                    {tailoringAi ? 'Tailoring...' : 'AI Tailor with Credits'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessage(fillOutreachTemplate(template, { ...person, instagram_url: parsedCurrentHandle || person.instagram_url }))}
                    className="text-[11px] font-bold text-text-muted hover:text-text-primary"
                  >
                    Reset Template
                  </button>
                </div>
              </div>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={8}
                className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-xs font-sans leading-relaxed text-text-primary focus:outline-none focus:border-brand"
              />
            </div>

            {/* Attachment & Metric Toggles */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-text-muted">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={attachSpotlight}
                  onChange={(e) => setAttachSpotlight(e.target.checked)}
                  className="accent-[var(--brand)] rounded"
                />
                <span className="font-semibold text-text-primary">Attach 4:5 QR Spotlight Graphic</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeMetrics}
                  onChange={(e) => setIncludeMetrics(e.target.checked)}
                  className="accent-[var(--brand)] rounded"
                />
                <span>Include Views / Box Office if available</span>
              </label>
            </div>

            {/* Action Buttons: Automated npx OR Manual IG */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={handleQueueAndGetNpx}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-bold shadow-md shadow-brand/20 hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
              >
                <Icon icon="solar:terminal-bold" />
                {saving ? 'Saving...' : 'Queue & Get npx Send'}
              </button>
              <button
                type="button"
                disabled={!cardBlob}
                onClick={handleCopyImage}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-surface text-xs font-bold text-text-primary hover:border-brand disabled:opacity-50 cursor-pointer"
              >
                <Icon icon="solar:gallery-send-bold" className="text-brand" />
                Copy Card Image
              </button>
              <button
                type="button"
                onClick={handleCopyMsgAndOpenIg}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-surface text-xs font-bold text-text-primary hover:border-brand cursor-pointer"
              >
                <Icon icon="solar:copy-linear" />
                Copy Msg &amp; Open IG
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleMarkSent}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-bold hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
              >
                <Icon icon="solar:check-circle-bold" />
                Mark Sent
              </button>
            </div>

            {/* Copyable CLI command output after clicking Queue & Get npx Send */}
            {queuedCommand && (
              <div className="p-3 rounded-xl border border-brand/30 bg-bg space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-brand">
                  <span>Ready to run via Playwright DM Worker (sends Spotlight image + pitch)</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(queuedCommand);
                      toast.success('Copied CLI command');
                    }}
                    className="hover:underline"
                  >
                    Copy
                  </button>
                </div>
                <code className="block text-[11px] font-mono text-text-primary break-all select-all">
                  {queuedCommand}
                </code>
                <div className="text-[10px] text-text-muted">
                  Dry-run preview first: <code className="select-all text-text-secondary">{queuedCommand} --dry-run</code>
                </div>
              </div>
            )}
          </div>

          {/* Right: Live 4:5 Spotlight Card Preview */}
          <div className="lg:col-span-5 flex flex-col items-center justify-between p-3.5 rounded-2xl border border-border bg-bg/70 space-y-3">
            <div className="w-full flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                Attached Spotlight Card (4:5)
              </span>
              {cardBlob && (
                <button
                  type="button"
                  onClick={() => downloadBlob(cardBlob, spotlightShareFilename(person))}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline cursor-pointer"
                >
                  <Icon icon="solar:download-minimalistic-bold" />
                  Download JPG
                </button>
              )}
            </div>

            <div className="w-full max-w-[290px] aspect-[4/5] rounded-xl overflow-hidden border border-border bg-[#080a0d] flex items-center justify-center relative">
              {!attachSpotlight && (
                <div className="absolute inset-0 z-10 bg-black/75 flex flex-col items-center justify-center p-4 text-center text-white text-xs space-y-1">
                  <Icon icon="solar:eye-closed-linear" className="text-2xl text-text-muted" />
                  <span className="font-bold">Spotlight Attachment Disabled</span>
                  <span className="text-[11px] text-zinc-400">Text-only DM will be sent</span>
                </div>
              )}
              {loadingCardData || renderingCard ? (
                <div className="flex flex-col items-center gap-2 text-xs text-zinc-400">
                  <Icon icon="solar:restart-circle-linear" className="animate-spin text-2xl text-brand" />
                  <span>Rendering 4:5 Spotlight Card...</span>
                </div>
              ) : cardPreviewUrl ? (
                <img
                  src={cardPreviewUrl}
                  alt={`${person.name} Spotlight Share Card`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs text-zinc-500">Preview unavailable</span>
              )}
            </div>

            {cardModel && (
              <div className="w-full text-[11px] text-text-muted flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
                <span className="truncate">{cardModel.displayUrl}</span>
                <span className="font-semibold text-text-secondary">
                  {cardModel.credits || 0} credits
                  {includeMetrics && cardModel.audienceViews > 0 ? ` · ${cardModel.audienceViews.toLocaleString()} views` : ''}
                  {includeMetrics && cardModel.boxOfficeTotal > 0 ? ` · Box Office` : ''}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
