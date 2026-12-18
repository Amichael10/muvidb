import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { authHeaders } from '../../lib/apiAuth';
import { useAuth } from '../../context/AuthContext';
import InstantOutreachPanel from '../../components/admin/InstantOutreachPanel';
import {
  DEFAULT_OUTREACH_TEMPLATE,
  OUTREACH_STATUSES,
  applySpotlightNoteFlag,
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

const TEMPLATE_KEY = 'muvidb_outreach_template_v6';
const PAGE_SIZE = 40;

function statusMeta(id) {
  return OUTREACH_STATUSES.find((s) => s.id === id) || OUTREACH_STATUSES[0];
}

function statusToneClass(tone) {
  if (tone === 'amber') return 'bg-amber-500/10 text-amber-500 border-amber-500/20';
  if (tone === 'blue') return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
  if (tone === 'green') return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
  return 'bg-surface-2 text-text-muted border-border';
}

export default function AdminOutreach() {
  const { user } = useAuth();
  const [people, setPeople] = useState([]);
  const [outreachByPerson, setOutreachByPerson] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [craftFilter, setCraftFilter] = useState('all');
  const [minFilms, setMinFilms] = useState(2);
  const [maxFilms, setMaxFilms] = useState(10);
  const [page, setPage] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [accountStatus, setAccountStatus] = useState(null);
  
  // Pitch Editor / Modal State
  const [activeEditPerson, setActiveEditPerson] = useState(null);
  const [editingMessage, setEditingMessage] = useState('');
  const [editingNotes, setEditingNotes] = useState('');
  const [editingAttachSpotlight, setEditingAttachSpotlight] = useState(true);
  const [modalCardBlob, setModalCardBlob] = useState(null);
  const [modalCardUrl, setModalCardUrl] = useState('');
  const [modalCardLoading, setModalCardLoading] = useState(false);

  // Instant Send target passed from queue row
  const [instantSendPerson, setInstantSendPerson] = useState(null);

  // Manual Search & Add Actor Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [actorSearch, setActorSearch] = useState('');
  const [actorSearchResults, setActorSearchResults] = useState([]);
  const [searchingActors, setSearchingActors] = useState(false);
  const [customIgByPerson, setCustomIgByPerson] = useState({});
  const [addingPersonId, setAddingPersonId] = useState(null);

  const [template, setTemplate] = useState(() => {
    try {
      return localStorage.getItem(TEMPLATE_KEY) || DEFAULT_OUTREACH_TEMPLATE;
    } catch {
      return DEFAULT_OUTREACH_TEMPLATE;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(TEMPLATE_KEY, template);
    } catch {
      /* ignore */
    }
  }, [template]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Paginate people with Instagram
      const batch = 1000;
      let from = 0;
      const all = [];
      while (true) {
        const { data, error } = await supabase
          .from('people')
          .select('id, name, slug, photo_url, instagram_url, film_count, popularity_score, known_for_department, claimed_by, is_verified, gender, nationality, outreach_excluded')
          .not('instagram_url', 'is', null)
          .neq('instagram_url', '')
          .order('film_count', { ascending: true, nullsFirst: false })
          .range(from, from + batch - 1);
        if (error) throw error;
        all.push(...(data || []));
        if (!data?.length || data.length < batch) break;
        from += batch;
      }

      const ids = all.map((p) => p.id);
      const map = {};
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const { data: rows, error } = await supabase
          .from('artist_outreach')
          .select('id, person_id, status, notes, last_message, contacted_at, updated_at')
          .in('person_id', chunk);
        if (error) throw error;
        for (const row of rows || []) map[row.person_id] = row;
      }

      // The outreach desk is a curated queue. Do not present every Instagram
      // profile as an uncontacted candidate when it has not been queued.
      setPeople(all.filter((person) => map[person.id] && !person.outreach_excluded));
      setOutreachByPerson(map);
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Failed to load outreach list');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    (async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/data?_r=outreach&action=session_status', { headers });
        const data = await res.json().catch(() => null);
        if (data?.ok) setAccountStatus(data);
      } catch {
        /* ignore non-fatal status check */
      }
    })();
  }, [load]);

  // Debounced search for manual actor outreach adder
  useEffect(() => {
    if (!showAddModal || !actorSearch.trim() || actorSearch.trim().length < 2) {
      setActorSearchResults([]);
      return;
    }
    const timeoutId = setTimeout(async () => {
      setSearchingActors(true);
      try {
        const { data, error } = await supabase
          .from('people')
          .select('id, name, slug, photo_url, instagram_url, film_count, popularity_score, known_for_department, claimed_by, is_verified, gender, nationality, outreach_excluded')
          .ilike('name', `%${actorSearch.trim()}%`)
          .order('film_count', { ascending: false, nullsFirst: false })
          .limit(20);
        if (error) throw error;
        setActorSearchResults(data || []);
      } catch (err) {
        console.error('Failed to search actors:', err);
      } finally {
        setSearchingActors(false);
      }
    }, 250);
    return () => clearTimeout(timeoutId);
  }, [actorSearch, showAddModal]);

  const handleAddActorToOutreach = async (person, customHandle = '') => {
    setAddingPersonId(person.id);
    try {
      let igUrl = person.instagram_url;
      const handleToUse = (customHandle || customIgByPerson[person.id] || '').trim();
      if (handleToUse) {
        const parsed = parseInstagramHandle(handleToUse);
        if (parsed) {
          igUrl = `https://instagram.com/${parsed}`;
          await supabase
            .from('people')
            .update({ instagram_url: igUrl })
            .eq('id', person.id);
        }
      }

      if (!igUrl) {
        toast.error(`Please provide an Instagram handle or profile URL for ${person.name}`);
        return;
      }

      const payload = {
        person_id: person.id,
        status: 'pending',
        updated_at: new Date().toISOString(),
        updated_by: user?.id || null,
      };

      const { data, error } = await supabase
        .from('artist_outreach')
        .upsert(payload, { onConflict: 'person_id' })
        .select('id, person_id, status, notes, last_message, contacted_at, updated_at')
        .single();
      if (error) throw error;

      const updatedPerson = { ...person, instagram_url: igUrl };

      setPeople((prev) => {
        const exists = prev.some((p) => p.id === person.id);
        return exists ? prev.map((p) => (p.id === person.id ? updatedPerson : p)) : [updatedPerson, ...prev];
      });

      setOutreachByPerson((prev) => ({
        ...prev,
        [person.id]: data,
      }));

      toast.success(`Added ${person.name} to outreach studio!`);
    } catch (err) {
      console.error('Failed to add actor to outreach:', err);
      toast.error(err.message || 'Failed to add actor');
    } finally {
      setAddingPersonId(null);
    }
  };

  // AI Batch Generator trigger
  const handleGenerateAiBatch = async () => {
    setGenerating(true);
    const toastId = toast.loading('Generating AI personalized pitches for emerging artists...');
    try {
      const queryParams = new URLSearchParams({
        _r: 'outreach',
        action: 'generate_batch',
        limit: '25',
        min_films: String(minFilms),
        max_films: String(maxFilms),
      });
      if (craftFilter !== 'all') {
        queryParams.set('craft', craftFilter);
      }

      const headers = await authHeaders();
      const res = await fetch(`/api/data?${queryParams.toString()}`, { headers });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to generate batch');
      }

      toast.success(
        `🎉 Successfully queued ${data.queued_count} candidates with AI personalized copy!`,
        { id: toastId }
      );
      await load();
      setStatusFilter('queued');
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Error generating outreach batch', { id: toastId });
    } finally {
      setGenerating(false);
    }
  };

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people
      .map((p) => {
        const outreach = outreachByPerson[p.id];
        if (!outreach) return null;
        const status = outreach.status;
        const handle = parseInstagramHandle(p.instagram_url);
        return { ...p, outreach, status, handle };
      })
      .filter(Boolean)
      .filter((p) => {
        if (!p.handle) return false;
        const films = Number(p.film_count || 0);
        if (films < Number(minFilms || 0)) return false;
        if (maxFilms && films > Number(maxFilms)) return false;

        // When viewing a specific status (e.g. 'skipped', 'sent', 'queued', 'pending')
        if (statusFilter !== 'all') {
          if (p.status !== statusFilter) return false;
        } else {
          // When viewing 'All Candidates', exclude skipped so skipped candidates immediately disappear
          if (p.status === 'skipped') return false;
        }

        if (craftFilter !== 'all') {
          const dept = (p.known_for_department || '').toLowerCase();
          if (!dept.includes(craftFilter.toLowerCase())) return false;
        }
        if (!q) return true;
        return (
          p.name?.toLowerCase().includes(q) ||
          p.handle?.toLowerCase().includes(q) ||
          p.slug?.toLowerCase().includes(q)
        );
      });
  }, [people, outreachByPerson, search, statusFilter, craftFilter, minFilms, maxFilms]);

  const counts = useMemo(() => {
    const base = { all: 0, pending: 0, queued: 0, sent: 0, replied: 0, skipped: 0 };
    for (const p of people) {
      if (!parseInstagramHandle(p.instagram_url)) continue;
      const films = Number(p.film_count || 0);
      if (films < Number(minFilms || 0)) continue;
      if (maxFilms && films > Number(maxFilms)) continue;
      const status = outreachByPerson[p.id]?.status;
      if (!status) continue;
      base[status] = (base[status] || 0) + 1;
      if (status !== 'skipped') {
        base.all += 1;
      }
    }
    return base;
  }, [people, outreachByPerson, minFilms, maxFilms]);

  const pageCount = Math.max(1, Math.ceil(enriched.length / PAGE_SIZE));
  const pageRows = enriched.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  useEffect(() => {
    setPage(0);
    setSelected(new Set());
  }, [search, statusFilter, craftFilter, minFilms, maxFilms]);

  useEffect(() => {
    if (page >= pageCount) {
      setPage(Math.max(0, pageCount - 1));
    }
  }, [page, pageCount]);

  const upsertStatus = async (person, status, extra = {}) => {
    setSavingId(person.id);
    const previousOutreach = outreachByPerson[person.id];

    // Optimistic update: immediately update outreach state so candidate is removed from list with 0ms lag
    setOutreachByPerson((prev) => ({
      ...prev,
      [person.id]: {
        ...(prev[person.id] || {}),
        person_id: person.id,
        status,
        ...extra,
      },
    }));

    // If candidate was checked in selected, remove it immediately
    setSelected((prev) => {
      if (prev.has(person.id)) {
        const next = new Set(prev);
        next.delete(person.id);
        return next;
      }
      return prev;
    });

    try {
      const payload = {
        person_id: person.id,
        status,
        updated_at: new Date().toISOString(),
        updated_by: user?.id || null,
        ...extra,
      };
      if (status === 'sent' && !extra.contacted_at) {
        payload.contacted_at = new Date().toISOString();
        if (!payload.last_message) {
          payload.last_message = person.outreach?.last_message || fillOutreachTemplate(template, person);
        }
      }

      const { data, error } = await supabase
        .from('artist_outreach')
        .upsert(payload, { onConflict: 'person_id' })
        .select('id, person_id, status, notes, last_message, contacted_at, updated_at')
        .single();
      if (error) throw error;

      setOutreachByPerson((prev) => ({ ...prev, [person.id]: data }));
      toast.success(`Updated status to ${status}`);
      return data;
    } catch (err) {
      console.error(err);
      // Revert optimistic update on failure
      setOutreachByPerson((prev) => {
        const next = { ...prev };
        if (previousOutreach) next[person.id] = previousOutreach;
        else delete next[person.id];
        return next;
      });
      toast.error(err.message || 'Failed to update status');
      return null;
    } finally {
      setSavingId(null);
    }
  };

  const openEditor = async (person) => {
    setActiveEditPerson(person);
    const existingMsg = person.outreach?.last_message || fillOutreachTemplate(template, person);
    setEditingMessage(existingMsg);
    setEditingNotes(person.outreach?.notes || '');
    setEditingAttachSpotlight(isSpotlightAttached(person.outreach?.notes));
    setModalCardBlob(null);
    setModalCardUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setModalCardLoading(true);
    try {
      const inputs = await fetchPersonSpotlightInputs(supabase, person);
      const model = buildCareerPassportModel({
        person: inputs.person,
        credits: inputs.credits,
        stageCredits: inputs.stageCredits,
        shareMessage: 'View my professional profile on MuviDB — credits, showreels & direct booking.',
        baseUrl: 'https://muvidb.com',
      });
      const blob = await generateSpotlightShareCardJpeg(model, { includeMetrics: true });
      const nextUrl = URL.createObjectURL(blob);
      setModalCardBlob(blob);
      setModalCardUrl(nextUrl);
    } catch (err) {
      console.error('Failed to render modal Spotlight card:', err);
    } finally {
      setModalCardLoading(false);
    }
  };

  const closeEditor = () => {
    setActiveEditPerson(null);
    setModalCardBlob(null);
    setModalCardUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
  };

  const saveEditedPitch = async () => {
    if (!activeEditPerson) return;
    await upsertStatus(activeEditPerson, activeEditPerson.status === 'pending' ? 'queued' : activeEditPerson.status, {
      last_message: editingMessage,
      notes: applySpotlightNoteFlag(editingNotes, editingAttachSpotlight),
    });
    closeEditor();
  };

  const copyMessage = async (person, { markQueued = true } = {}) => {
    const text = person.outreach?.last_message || fillOutreachTemplate(template, person);
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Copied message for ${person.name}`);
      if (markQueued && person.status === 'pending') {
        await upsertStatus(person, 'queued', { last_message: text });
      }
    } catch {
      toast.error('Could not copy — check clipboard permission');
    }
  };

  const openDm = (person) => {
    const url = instagramDmUrl(person.instagram_url) || instagramProfileUrl(person.instagram_url);
    if (!url) {
      toast.error('No Instagram handle');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const copyAndOpen = async (person) => {
    await copyMessage(person);
    openDm(person);
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectPage = () => {
    setSelected(new Set(pageRows.map((p) => p.id)));
  };

  const clearSelect = () => setSelected(new Set());

  const selectedPeople = useMemo(
    () => enriched.filter((p) => selected.has(p.id)),
    [enriched, selected]
  );

  const bulkStatus = async (status) => {
    if (!selectedPeople.length) return;
    const targetPeople = [...selectedPeople];

    // Optimistic batch update so items are removed immediately from view
    setOutreachByPerson((prev) => {
      const next = { ...prev };
      for (const p of targetPeople) {
        next[p.id] = {
          ...(next[p.id] || {}),
          person_id: p.id,
          status,
          updated_at: new Date().toISOString(),
        };
      }
      return next;
    });
    clearSelect();

    try {
      const payloads = targetPeople.map((person) => ({
        person_id: person.id,
        status,
        updated_at: new Date().toISOString(),
        updated_by: user?.id || null,
      }));

      const { data, error } = await supabase
        .from('artist_outreach')
        .upsert(payloads, { onConflict: 'person_id' })
        .select('id, person_id, status, notes, last_message, contacted_at, updated_at');
      if (error) throw error;

      if (data) {
        setOutreachByPerson((prev) => {
          const next = { ...prev };
          for (const row of data) next[row.person_id] = row;
          return next;
        });
      }
      toast.success(`Marked ${targetPeople.length} as ${status}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to update some candidates');
      load();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-brand/10 text-brand border border-brand/20">
              <Icon icon="solar:letter-bold" className="text-sm" />
              Creator Growth & Onboarding
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Icon icon="solar:shield-check-bold" className="text-xs" />
              Human Emulation Safeguards Active
            </span>
          </div>
          <h1 className="text-3xl font-bold text-text-primary tracking-tight">Instagram Outreach Studio</h1>
          <p className="text-text-muted text-sm mt-1.5 max-w-3xl">
            Review the curated Instagram outreach queue and send tailored invites that reference each creator’s credited work.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand text-xs font-bold text-white shadow-lg shadow-brand/20 hover:bg-brand/90 transition-all cursor-pointer"
          >
            <Icon icon="solar:user-plus-bold" className="text-sm" />
            Add Actor to Queue
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border text-xs font-bold text-text-muted hover:text-text-primary hover:border-brand transition-all"
          >
            <Icon icon="solar:refresh-linear" className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </header>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Available Artists', val: counts.all, icon: 'solar:users-group-rounded-linear', color: 'text-text-primary' },
          { label: 'Uncontacted', val: counts.pending, icon: 'solar:clock-circle-linear', color: 'text-amber-500' },
          { label: 'Queued for Bot', val: counts.queued, icon: 'solar:forward-linear', color: 'text-blue-500' },
          { label: 'Invites Sent', val: counts.sent, icon: 'solar:check-circle-bold', color: 'text-emerald-500' },
          { label: 'Profile Claimed/Replied', val: counts.replied, icon: 'solar:heart-bold', color: 'text-brand' },
          { label: 'Skipped', val: counts.skipped, icon: 'solar:close-circle-linear', color: 'text-text-muted' },
        ].map((m, idx) => (
          <div key={idx} className="card-cal p-3.5 rounded-2xl border border-border flex flex-col justify-between">
            <div className="flex items-center justify-between text-text-muted mb-2">
              <span className="text-[11px] font-bold tracking-wide uppercase">{m.label}</span>
              <Icon icon={m.icon} className={`text-base ${m.color}`} />
            </div>
            <p className={`text-2xl font-bold tracking-tight ${m.color}`}>{m.val}</p>
          </div>
        ))}
      </div>

      {/* Automated Bot Scout Runner Guidance */}
      <div className="card-cal p-4 rounded-2xl border border-brand/20 bg-gradient-to-br from-brand/5 via-surface to-surface-2 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Icon icon="solar:devices-bold" className="text-brand text-lg" />
            <span className="text-sm font-bold text-text-primary">Playwright Stealth Worker</span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-brand/15 text-brand border border-brand/30">
              Account: {accountStatus?.outreachHandle || '@muvidb_'}
            </span>
            {accountStatus?.oauthConnected && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                IG OAuth Signed In
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                accountStatus?.connected
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
              }`}
            >
              {accountStatus?.connected ? 'DM Browser Cookie Ready' : 'Run ig:login for DM Bot'}
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/10 text-blue-500 border border-blue-500/20">
              {counts.queued} Ready in Queue
            </span>
          </div>
          <p className="text-xs text-text-muted max-w-2xl">
            Dispatches queued pitches via <strong>{accountStatus?.outreachHandle || '@muvidb_'}</strong> with each artist&apos;s <strong>4:5 QR Spotlight Card</strong> attached at human typing speed (35–95ms/char) and 45–105s random cooldowns. Safe batch size: <strong>25 per run</strong> (cap 50; recommended <strong>20–40 DMs/day</strong>).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="px-3 py-1.5 rounded-xl bg-bg border border-border text-xs font-mono text-brand select-all">
            npm run outreach:worker
          </code>
          <code className="px-3 py-1.5 rounded-xl bg-bg border border-border text-xs font-mono text-text-muted select-all">
            npm run ig:login
          </code>
        </div>
      </div>

      {/* Instant Send Studio */}
      <InstantOutreachPanel
        user={user}
        template={template}
        outreachByPerson={outreachByPerson}
        selectedPersonExternal={instantSendPerson}
        onClearExternal={() => setInstantSendPerson(null)}
        onOutreachSaved={(updatedPerson, savedRow) => {
          setPeople((prev) => {
            const exists = prev.some((p) => p.id === updatedPerson.id);
            return exists ? prev.map((p) => (p.id === updatedPerson.id ? updatedPerson : p)) : [updatedPerson, ...prev];
          });
          setOutreachByPerson((prev) => ({
            ...prev,
            [updatedPerson.id]: savedRow,
          }));
        }}
      />

      {/* Main Grid: Filters & Data Table */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        {/* Left Filter & Target Selector */}
        <div className="xl:col-span-1 space-y-4">
          <div className="card-cal p-4 rounded-2xl border border-border space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">Targeting Parameters</h3>
              <Icon icon="solar:tuning-square-2-linear" className="text-text-muted" />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-text-muted">Target Craft / Department</label>
              <select
                value={craftFilter}
                onChange={(e) => setCraftFilter(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand"
              >
                <option value="all">All Departments</option>
                <option value="Directing">Directors</option>
                <option value="Camera">Cinematography / Camera</option>
                <option value="Sound">Sound Design / Mixers</option>
                <option value="Editing">Editors</option>
                <option value="Costume">Costume / Makeup</option>
                <option value="Acting">Actors (Emerging)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold text-text-muted">Min Films</label>
                <input
                  type="number"
                  min={1}
                  value={minFilms}
                  onChange={(e) => setMinFilms(Number(e.target.value) || 1)}
                  className="w-full mt-1 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-text-primary"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-text-muted">Max Films</label>
                <input
                  type="number"
                  min={1}
                  value={maxFilms}
                  onChange={(e) => setMaxFilms(Number(e.target.value) || 10)}
                  className="w-full mt-1 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-text-primary"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-text-primary">Default Copy Template</span>
                <button
                  type="button"
                  onClick={() => setTemplate(DEFAULT_OUTREACH_TEMPLATE)}
                  className="text-[10px] font-bold text-brand hover:underline"
                >
                  Reset
                </button>
              </div>
              <textarea
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                rows={6}
                className="w-full rounded-xl border border-border bg-surface-2 px-2.5 py-2 text-[11px] font-mono leading-relaxed text-text-primary focus:outline-none focus:border-brand"
              />
            </div>
          </div>
        </div>

        {/* Right Outreach Queue & Table */}
        <div className="xl:col-span-3 space-y-4">
          {/* Status Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Candidates' },
              ...OUTREACH_STATUSES.map((s) => ({ id: s.id, label: s.label })),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  statusFilter === tab.id
                    ? 'bg-brand text-white border-brand shadow-sm'
                    : 'bg-surface border-border text-text-muted hover:text-text-primary'
                }`}
              >
                {tab.label}
                <span className={`ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] ${
                  statusFilter === tab.id ? 'bg-white/20 text-white' : 'bg-surface-2 text-text-muted'
                }`}>
                  {counts[tab.id] ?? 0}
                </span>
              </button>
            ))}
          </div>

          {/* Search bar & Bulk actions */}
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-base"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by artist name, handle, or slug..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-border bg-surface text-xs focus:outline-none focus:border-brand"
              />
            </div>

            {selected.size > 0 && (
              <div className="flex items-center gap-2 p-1.5 rounded-xl border border-brand/30 bg-brand/5 shrink-0">
                <span className="text-xs font-bold text-brand px-2">{selected.size} selected</span>
                <button
                  type="button"
                  onClick={() => bulkStatus('queued')}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg bg-surface border border-border hover:text-brand"
                >
                  Queue Batch
                </button>
                <button
                  type="button"
                  onClick={() => bulkStatus('sent')}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg bg-surface border border-border hover:text-emerald-500"
                >
                  Mark Sent
                </button>
                <button
                  type="button"
                  onClick={() => bulkStatus('skipped')}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg bg-surface border border-border hover:text-text-muted"
                >
                  Skip
                </button>
                <button
                  type="button"
                  onClick={clearSelect}
                  className="text-xs font-bold text-text-muted px-1 hover:text-text-primary"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {/* Table Container */}
          <div className="card-cal rounded-2xl border border-border overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-border text-[11px] font-bold text-text-muted bg-surface/50">
              <button type="button" onClick={selectPage} className="hover:text-brand flex items-center gap-1.5">
                <Icon icon="solar:check-square-linear" />
                Select visible page
              </button>
              <span>
                {enriched.length} candidates · Page {page + 1} of {pageCount}
              </span>
            </div>

            {loading ? (
              <div className="p-8 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-16 rounded-xl bg-surface-2 animate-pulse" />
                ))}
              </div>
            ) : pageRows.length === 0 ? (
              <div className="p-12 text-center text-text-muted text-sm space-y-2">
                <Icon icon="solar:ghost-linear" className="text-3xl mx-auto opacity-40" />
                <p>No artists match the selected filters or search query.</p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {pageRows.map((person) => {
                  const meta = statusMeta(person.status);
                  const busy = savingId === person.id;
                  const hasCustomPitch = Boolean(person.outreach?.last_message);

                  return (
                    <li key={person.id} className="p-3.5 sm:p-4 hover:bg-surface-2/40 transition-colors">
                      <div className="flex gap-3 items-start">
                        <input
                          type="checkbox"
                          checked={selected.has(person.id)}
                          onChange={() => toggleSelect(person.id)}
                          className="mt-2.5 accent-[var(--brand)] rounded"
                        />
                        {person.photo_url ? (
                          <img
                            src={person.photo_url}
                            alt=""
                            className="w-11 h-11 rounded-full object-cover bg-surface-2 shrink-0 border border-border"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-surface-2 border border-border flex items-center justify-center text-xs font-bold text-text-muted shrink-0">
                            {(person.name || '?').charAt(0).toUpperCase()}
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <Link
                                  to={`/people/${person.slug || person.id}`}
                                  target="_blank"
                                  className="font-bold text-text-primary text-sm hover:text-brand transition-colors"
                                >
                                  {person.name}
                                </Link>
                                {person.is_verified && (
                                  <Icon icon="solar:verified-check-bold" className="text-brand shrink-0 text-sm" />
                                )}
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusToneClass(meta.tone)}`}>
                                  {meta.label}
                                </span>
                                {hasCustomPitch && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand/10 text-brand">
                                    <Icon icon="solar:magic-stick-3-bold" />
                                    AI Tailored Pitch
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                    isSpotlightAttached(person.outreach?.notes)
                                      ? 'bg-emerald-500/10 text-emerald-500'
                                      : 'bg-surface-2 text-text-muted'
                                  }`}
                                >
                                  <Icon icon="solar:gallery-bold" />
                                  {isSpotlightAttached(person.outreach?.notes) ? 'Spotlight 4:5 Attached' : 'Text Only'}
                                </span>
                              </div>
                              <p className="text-xs text-text-muted mt-0.5">
                                <a
                                  href={`https://instagram.com/${person.handle}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-brand hover:underline"
                                >
                                  @{person.handle}
                                </a>
                                {person.film_count != null && <> · {person.film_count} films</>}
                                {person.known_for_department && <> · {person.known_for_department}</>}
                                {person.outreach?.contacted_at && (
                                  <> · Sent {new Date(person.outreach.contacted_at).toLocaleDateString()}</>
                                )}
                              </p>
                            </div>
                          </div>

                          {/* Message snippet preview if queued */}
                          {person.outreach?.last_message && (
                            <div className="p-2.5 rounded-xl bg-bg/80 border border-border text-xs text-text-muted font-sans line-clamp-2">
                              "{person.outreach.last_message}"
                            </div>
                          )}

                          {/* Action Buttons */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setInstantSendPerson({ ...person })}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand/10 border border-brand/25 text-xs font-bold text-brand hover:bg-brand/20 transition-colors"
                            >
                              <Icon icon="solar:bolt-bold" />
                              Instant Send
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditor(person)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-border text-xs font-bold text-text-primary hover:border-brand transition-colors"
                            >
                              <Icon icon="solar:pen-new-square-linear" />
                              Edit / Preview Pitch
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => copyAndOpen(person)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-50"
                            >
                              <Icon icon="solar:copy-linear" />
                              Copy & Open IG
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => upsertStatus(person, 'queued')}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-text-muted hover:text-blue-500 hover:border-blue-500/30"
                            >
                              Queue for Bot
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => upsertStatus(person, 'sent')}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-text-muted hover:text-emerald-500 hover:border-emerald-500/30"
                            >
                              Mark Sent
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => upsertStatus(person, 'replied')}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-text-muted hover:text-brand hover:border-brand/30"
                            >
                              Replied
                            </button>
                            {person.status === 'skipped' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => upsertStatus(person, 'pending')}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/40 text-xs font-bold text-amber-400 hover:bg-amber-500/10"
                                title="Restore candidate to pending queue"
                              >
                                <Icon icon="solar:restart-linear" />
                                Unskip
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => upsertStatus(person, 'skipped')}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-text-muted hover:text-text-primary hover:border-border/80"
                                  title="Skip and remove candidate from list"
                                >
                                  <Icon icon="solar:close-circle-linear" />
                                  Skip
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setSavingId(person.id);
                                    try {
                                      const headers = await authHeaders({ 'Content-Type': 'application/json' });
                                      const res = await fetch('/api/data?_r=outreach&action=exclude_candidate', {
                                        method: 'POST',
                                        headers,
                                        body: JSON.stringify({
                                          person_id: person.id,
                                          reason: 'One-timer / non-film public figure',
                                          permanent: true,
                                        }),
                                      });
                                      if (!res.ok) throw new Error('Failed to exclude candidate');
                                      toast.success(`${person.name} permanently excluded from outreach.`);
                                      setPeople((prev) => prev.filter((item) => item.id !== person.id));
                                    } catch (e) {
                                      toast.error(e.message || 'Exclude failed');
                                    } finally {
                                      setSavingId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-500/30 text-xs font-bold text-red-400 hover:bg-red-500/10"
                                  title="Never suggest this person again (one-timer / non-film profession)"
                                >
                                  <Icon icon="solar:forbidden-circle-linear" />
                                  Exclude
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {pageCount > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-surface/30">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="text-xs font-bold text-text-muted disabled:opacity-40 hover:text-brand"
                >
                  Previous
                </button>
                <span className="text-xs text-text-muted">
                  Page {page + 1} of {pageCount}
                </span>
                <button
                  type="button"
                  disabled={page >= pageCount - 1}
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  className="text-xs font-bold text-text-muted disabled:opacity-40 hover:text-brand"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pitch Editor Modal */}
      {activeEditPerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="card-cal w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 rounded-3xl border border-border shadow-2xl space-y-4 bg-surface">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand">Edit Direct Pitch &amp; Spotlight Graphic</span>
                <h3 className="text-lg font-bold text-text-primary">
                  {activeEditPerson.name} (@{activeEditPerson.handle})
                </h3>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-2"
              >
                <Icon icon="solar:close-circle-bold" className="text-xl" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-7 space-y-3">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-text-muted">Message Copy (Sent via Instagram DM)</label>
                  <textarea
                    value={editingMessage}
                    onChange={(e) => setEditingMessage(e.target.value)}
                    rows={9}
                    className="w-full rounded-2xl border border-border bg-surface-2 px-3.5 py-3 text-xs font-sans leading-relaxed text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={editingAttachSpotlight}
                    onChange={(e) => setEditingAttachSpotlight(e.target.checked)}
                    className="accent-[var(--brand)] rounded"
                  />
                  Attach 4:5 Spotlight Share Card when sending DM
                </label>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-text-muted">Internal Notes</label>
                  <input
                    value={editingNotes}
                    onChange={(e) => setEditingNotes(e.target.value)}
                    placeholder="e.g. Replied on IG asking about cast photo update"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="md:col-span-5 flex flex-col items-center p-3 rounded-2xl border border-border bg-bg/60 space-y-2.5">
                <div className="w-full flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Spotlight Card</span>
                  {modalCardBlob && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await copySpotlightBlobToClipboard(modalCardBlob);
                            toast.success('Copied Spotlight image to clipboard');
                          } catch (err) {
                            toast.error(err.message || 'Copy failed');
                          }
                        }}
                        className="text-[11px] font-bold text-text-primary hover:text-brand"
                      >
                        Copy Image
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const url = URL.createObjectURL(modalCardBlob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = spotlightShareFilename(activeEditPerson);
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="text-[11px] font-bold text-brand hover:underline"
                      >
                        Download JPG
                      </button>
                    </div>
                  )}
                </div>

                <div className="w-full max-w-[230px] aspect-[4/5] rounded-xl overflow-hidden border border-border bg-[#080a0d] flex items-center justify-center relative">
                  {!editingAttachSpotlight && (
                    <div className="absolute inset-0 z-10 bg-black/75 flex items-center justify-center p-3 text-center text-xs font-bold text-zinc-300">
                      Spotlight Attachment Off
                    </div>
                  )}
                  {modalCardLoading ? (
                    <Icon icon="solar:restart-circle-linear" className="animate-spin text-2xl text-brand" />
                  ) : modalCardUrl ? (
                    <img src={modalCardUrl} alt={activeEditPerson.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs text-zinc-500">Preview unavailable</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={closeEditor}
                className="px-4 py-2 rounded-xl text-xs font-bold text-text-muted hover:text-text-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEditedPitch}
                className="px-5 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:opacity-90 shadow-md shadow-brand/20"
              >
                Save & Queue Pitch
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Search & Add Actor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="card-cal w-full max-w-2xl max-h-[85vh] flex flex-col p-6 rounded-3xl border border-border shadow-2xl bg-surface">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-brand/10 text-brand flex items-center justify-center border border-brand/20">
                  <Icon icon="solar:user-plus-bold" className="text-xl" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-text-primary">Add Actor to Outreach Queue</h3>
                  <p className="text-xs text-text-muted">Search actors by name to check or assign Instagram IDs and queue them for outreach.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setActorSearch('');
                  setActorSearchResults([]);
                }}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <Icon icon="solar:close-circle-bold" className="text-xl" />
              </button>
            </div>

            {/* Search Input */}
            <div className="py-4">
              <div className="relative">
                <Icon
                  icon="solar:magnifer-linear"
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-base"
                />
                <input
                  type="text"
                  autoFocus
                  value={actorSearch}
                  onChange={(e) => setActorSearch(e.target.value)}
                  placeholder="Type actor name (e.g. Richard Mofe-Damijo, Lateef Adedimeji, Toyin Abraham)..."
                  className="w-full pl-10 pr-10 py-3 rounded-2xl border border-border bg-surface-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand"
                />
                {searchingActors && (
                  <Icon icon="solar:restart-circle-linear" className="animate-spin absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted text-base" />
                )}
                {actorSearch && !searchingActors && (
                  <button
                    type="button"
                    onClick={() => setActorSearch('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                  >
                    <Icon icon="solar:close-circle-linear" className="text-sm" />
                  </button>
                )}
              </div>
            </div>

            {/* Results Container */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[220px]">
              {actorSearch.trim().length < 2 ? (
                <div className="h-44 flex flex-col items-center justify-center text-center p-6 text-text-muted">
                  <Icon icon="solar:users-group-rounded-linear" className="text-3xl mb-2 opacity-50" />
                  <p className="text-xs font-semibold">Enter at least 2 characters to search artists</p>
                  <p className="text-[11px] text-text-muted/70 mt-1">Search through all 35,000+ Nollywood actors and filmmakers</p>
                </div>
              ) : searchingActors ? (
                <div className="h-44 flex flex-col items-center justify-center text-center text-text-muted">
                  <Icon icon="solar:restart-circle-linear" className="animate-spin text-2xl text-brand mb-2" />
                  <span className="text-xs">Searching actors...</span>
                </div>
              ) : actorSearchResults.length === 0 ? (
                <div className="h-44 flex flex-col items-center justify-center text-center p-6 text-text-muted">
                  <Icon icon="solar:sad-circle-linear" className="text-3xl mb-2 opacity-50" />
                  <p className="text-xs font-semibold">No actors found matching "{actorSearch}"</p>
                  <p className="text-[11px] text-text-muted/70 mt-1">Try checking for alternative spellings or nicknames</p>
                </div>
              ) : (
                actorSearchResults.map((person) => {
                  const existingOutreach = outreachByPerson[person.id];
                  const hasIg = !!parseInstagramHandle(person.instagram_url);
                  const isAdding = addingPersonId === person.id;
                  const currentCustom = customIgByPerson[person.id] || '';

                  return (
                    <div
                      key={person.id}
                      className="p-3 rounded-2xl border border-border bg-surface-2/60 hover:bg-surface-2 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                    >
                      {/* Person Details */}
                      <div className="flex items-center gap-3 min-w-0">
                        {person.photo_url ? (
                          <img
                            src={person.photo_url}
                            alt={person.name}
                            className="w-11 h-11 rounded-xl object-cover shrink-0 border border-border"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-surface-3 flex items-center justify-center text-xs font-bold text-text-muted shrink-0 border border-border">
                            {person.name?.slice(0, 2).toUpperCase() || '??'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-text-primary truncate">{person.name}</span>
                            {person.is_verified && (
                              <Icon icon="solar:verified-check-bold" className="text-xs text-brand shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-text-muted mt-0.5">
                            <span>{person.film_count || 0} films</span>
                            <span>•</span>
                            <span>{person.known_for_department || 'Actor'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Instagram & Action */}
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 w-full sm:w-auto shrink-0">
                        {hasIg ? (
                          <div className="flex items-center gap-2">
                            <a
                              href={instagramProfileUrl(person.instagram_url)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-pink-500/10 text-pink-500 border border-pink-500/20 hover:bg-pink-500/20 transition-all"
                            >
                              <Icon icon="fa6-brands:instagram" className="text-xs" />
                              @{parseInstagramHandle(person.instagram_url)}
                              <Icon icon="solar:arrow-right-up-linear" className="text-[10px]" />
                            </a>
                            {existingOutreach ? (
                              <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-surface border border-border text-text-muted">
                                {statusMeta(existingOutreach.status).label}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={isAdding}
                                onClick={() => handleAddActorToOutreach(person)}
                                className="px-3 py-1 rounded-lg bg-brand text-white text-xs font-bold hover:bg-brand/90 transition-all cursor-pointer disabled:opacity-50"
                              >
                                {isAdding ? 'Adding...' : '+ Add to Queue'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 w-full sm:w-auto">
                            <div className="relative flex-1 sm:w-44">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-text-muted">@</span>
                              <input
                                type="text"
                                placeholder="instagram_id"
                                value={currentCustom}
                                onChange={(e) =>
                                  setCustomIgByPerson((prev) => ({ ...prev, [person.id]: e.target.value }))
                                }
                                className="w-full pl-6 pr-2 py-1 rounded-lg border border-border bg-surface text-xs text-text-primary focus:outline-none focus:border-brand"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={isAdding || !currentCustom.trim()}
                              onClick={() => handleAddActorToOutreach(person, currentCustom)}
                              className="px-3 py-1 rounded-lg bg-brand text-white text-xs font-bold hover:bg-brand/90 transition-all cursor-pointer disabled:opacity-40 shrink-0"
                            >
                              {isAdding ? 'Saving...' : '+ Add'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="pt-4 border-t border-border flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setActorSearch('');
                  setActorSearchResults([]);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-text-muted hover:text-text-primary hover:bg-surface-2 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
