import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminLogger';
import { canonicalizeRole, normalizeRole } from '../../lib/creditRoles';
import {
  matchPeopleByNameKey,
  rankPeopleResults,
  searchPeopleByName,
  suggestSimilarPeople,
} from '../../lib/peopleSearch';
import {
  foldPersonText,
  personAliasKey,
  sortedNameKey,
} from '../../lib/personNameMatch';
import {
  evaluatePersonMatchCandidates,
  matchParsedPersonToRecord,
  parseCreditsMarkdown,
  planFilmCreditReconciliation,
} from '../../lib/markdownCreditsImport';
import { getFriendlyErrorMessage } from '../../utils/errors';

const PEOPLE_SELECT = 'id, name, slug, photo_url, film_count';
const FILM_SELECT = 'id, title, poster_url, release_type, year';

function buildPersonCacheKey(person) {
  const base = sortedNameKey(person.baseName) || foldPersonText(person.baseName);
  const aliasPart = (person.aliases || []).map(personAliasKey).filter(Boolean).sort().join(',');
  return `${base}|${aliasPart}`;
}

async function resolveMarkdownPerson(parsedPerson) {
  const queries = parsedPerson.searchQueries?.length
    ? parsedPerson.searchQueries
    : [parsedPerson.baseName || parsedPerson.displayName];

  const candidateMap = new Map();
  const mergeList = (rows = []) => {
    for (const r of rows) {
      if (!r?.id) continue;
      const prev = candidateMap.get(r.id);
      candidateMap.set(r.id, {
        ...prev,
        ...r,
        aliases: [...new Set([...(prev?.aliases || []), ...(r.aliases || [])])],
      });
    }
  };

  // Run indexed key/alias lookup and fast full-text lookup across name + (aka) monikers
  for (const q of queries.slice(0, 3)) {
    const [keyHits, fastHits] = await Promise.all([
      matchPeopleByNameKey(q, { limit: 8 }).catch(() => []),
      searchPeopleByName(q, { limit: 16, select: PEOPLE_SELECT, useCohere: false }).catch(() => []),
    ]);
    mergeList(keyHits);
    mergeList(fastHits);

    // Stop querying extra variants early if an unambiguous auto-match already clicked
    const interim = evaluatePersonMatchCandidates(parsedPerson, [...candidateMap.values()]);
    if (interim.status === 'matched') {
      return interim;
    }
  }

  // Last safety net: trigram similarity RPC so minor OCR/spelling differences surface for review
  if (candidateMap.size < 4 && parsedPerson.baseName?.length >= 4) {
    const similar = await suggestSimilarPeople(parsedPerson.baseName, { limit: 6 }).catch(() => []);
    mergeList(similar);
  }

  const ranked = rankPeopleResults(parsedPerson.baseName, [...candidateMap.values()]);
  return evaluatePersonMatchCandidates(parsedPerson, ranked);
}

async function resolveUniquePeopleWithConcurrency(entries, { concurrency = 6, onProgress } = {}) {
  const uniqueByKey = new Map();
  for (const entry of entries) {
    const cacheKey = buildPersonCacheKey(entry.person);
    if (!uniqueByKey.has(cacheKey)) uniqueByKey.set(cacheKey, entry.person);
  }

  const queue = [...uniqueByKey.entries()];
  const resolved = new Map();
  let done = 0;
  const total = queue.length;

  const worker = async () => {
    while (queue.length) {
      const [cacheKey, person] = queue.shift();
      try {
        const result = await resolveMarkdownPerson(person);
        resolved.set(cacheKey, result);
      } catch (err) {
        console.warn('[MarkdownCreditsImport] Lookup failed:', person.displayName, err);
        resolved.set(cacheKey, { status: 'new', match: null, reason: null, candidates: [] });
      } finally {
        done += 1;
        onProgress?.(done, total);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, total)) }, () => worker())
  );
  return resolved;
}

function InlinePersonPicker({ row, disabled, onPickPerson }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const wrapRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const triggerSearch = (val) => {
    clearTimeout(timerRef.current);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    timerRef.current = setTimeout(async () => {
      try {
        const hits = await searchPeopleByName(trimmed, {
          limit: 10,
          select: PEOPLE_SELECT,
          useCohere: false,
        });
        setResults(hits || []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 220);
  };

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            const initial = row.person.baseName || row.displayName;
            setQuery(initial);
            triggerSearch(initial);
          }
        }}
        className="text-[10px] font-bold text-text-muted hover:text-brand underline underline-offset-2 disabled:opacity-40"
      >
        Search DB…
      </button>

      {open && (
        <div className="absolute left-0 top-6 z-50 w-72 rounded-xl border border-border bg-surface shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-border bg-surface-2/40">
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                triggerSearch(e.target.value);
              }}
              placeholder="Search people in database…"
              className="w-full rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-semibold text-text-primary focus:border-brand focus:outline-none"
              autoFocus
            />
          </div>
          <div className="max-h-56 overflow-y-auto p-1 custom-scrollbar">
            {searching ? (
              <div className="py-5 text-center text-xs text-text-muted">Searching…</div>
            ) : results.length === 0 ? (
              <div className="py-5 text-center text-xs text-text-muted">No matching talent found</div>
            ) : (
              results.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onPickPerson(p);
                    setOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-surface-2 flex items-center gap-2.5 transition-colors"
                >
                  {p.photo_url ? (
                    <img src={p.photo_url} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-surface-2 flex items-center justify-center text-[10px] font-black shrink-0">
                      {(p.name || '?').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-text-primary truncate">{p.name}</p>
                    <p className="text-[10px] text-text-muted truncate">
                      {Number(p.film_count || 0)} credit{Number(p.film_count || 0) === 1 ? '' : 's'}
                      {p.aliases?.length ? ` · aka ${p.aliases.slice(0, 2).join(', ')}` : ''}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminCreditsMarkdownImport() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Imported documents (supports dropping multiple .md files cleanly)
  const [docs, setDocs] = useState([]);
  const [activeDocId, setActiveDocId] = useState(null);
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);

  // Shared film dropdown state for active doc
  const [films, setFilms] = useState([]);
  const [filmSearch, setFilmSearch] = useState('');
  const [isFilmDropdownOpen, setIsFilmDropdownOpen] = useState(false);
  const [isSearchingFilms, setIsSearchingFilms] = useState(false);
  const filmDropdownRef = useRef(null);

  // Per-film credits cache (`filmId -> existingCreditRows`)
  const [filmCreditsCache, setFilmCreditsCache] = useState({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [matchProgress, setMatchProgress] = useState({ done: 0, total: 0 });
  const [isCommitting, setIsCommitting] = useState(false);

  // View filters & guardrails
  const [viewFilter, setViewFilter] = useState('all'); // 'all' | 'cast' | 'crew' | 'update' | 'review' | 'new' | 'exists'
  const [safeModeNoCreate, setSafeModeNoCreate] = useState(false);

  useEffect(() => {
    const onOutside = (e) => {
      if (filmDropdownRef.current && !filmDropdownRef.current.contains(e.target)) {
        setIsFilmDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  // Search films dynamically for the dropdown
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setIsSearchingFilms(true);
      try {
        let q = supabase.from('films').select(FILM_SELECT).order('title', { ascending: true }).limit(40);
        if (filmSearch.trim()) {
          q = supabase
            .from('films')
            .select(FILM_SELECT)
            .ilike('title', `%${filmSearch.trim()}%`)
            .order('year', { ascending: false, nullsFirst: false })
            .limit(40);
        }
        const { data, error } = await q;
        if (!error && active) setFilms(data || []);
      } finally {
        if (active) setIsSearchingFilms(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filmSearch]);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeDocId) || docs[0] || null,
    [docs, activeDocId]
  );

  const fetchExistingFilmCredits = useCallback(async (filmId) => {
    if (!filmId) return [];
    const { data: creditRows, error } = await supabase
      .from('credits')
      .select('id, role, character_name, billing_order, person_id, people:person_id(id, name, slug, photo_url, film_count)')
      .eq('film_id', filmId);
    if (error) throw error;

    const personIds = [...new Set((creditRows || []).map((c) => c.person_id).filter(Boolean))];
    const aliasesByPerson = new Map();
    if (personIds.length) {
      const { data: aliasRows } = await supabase
        .from('person_aliases')
        .select('person_id, alias')
        .in('person_id', personIds);
      for (const a of aliasRows || []) {
        if (!aliasesByPerson.has(a.person_id)) aliasesByPerson.set(a.person_id, []);
        aliasesByPerson.get(a.person_id).push(a.alias);
      }
    }

    const enriched = (creditRows || []).map((c) => ({
      ...c,
      people: c.people
        ? { ...c.people, aliases: aliasesByPerson.get(c.person_id) || [] }
        : null,
    }));
    setFilmCreditsCache((prev) => ({ ...prev, [filmId]: enriched }));
    return enriched;
  }, []);

  const findBestFilmForTitle = useCallback(async (parsed) => {
    if (!parsed?.title) return null;
    const cleanedTitle = parsed.title.replace(/[%_]/g, ' ').trim();
    if (!cleanedTitle) return null;

    const { data } = await supabase
      .from('films')
      .select(FILM_SELECT)
      .ilike('title', `%${cleanedTitle}%`)
      .limit(12);
    const hits = data || [];
    if (!hits.length) return null;

    const targetFold = foldPersonText(cleanedTitle);
    const scored = hits
      .map((f) => {
        let score = 0;
        if (foldPersonText(f.title) === targetFold) score += 100;
        else if (foldPersonText(f.title).startsWith(targetFold)) score += 60;
        if (parsed.year && Number(f.year) === parsed.year) score += 30;
        if (parsed.typeHint === 'series' && f.release_type === 'series') score += 20;
        return { film: f, score };
      })
      .sort((a, b) => b.score - a.score);
    return scored[0]?.film || null;
  }, []);

  const buildAnalyzedRows = (entries, resolvedGlobalMap, existingFilmCredits) => {
    return entries.map((entry, idx) => {
      const cacheKey = buildPersonCacheKey(entry.person);
      const globalResult = resolvedGlobalMap.get(cacheKey) || {
        status: 'new',
        match: null,
        reason: null,
        candidates: [],
      };

      // Check existing film credits first so we match film cast/crew even via alias
      let matchId = globalResult.match?.id || null;
      let matchName = globalResult.match?.name || null;
      let photoUrl = globalResult.match?.photo_url || null;
      let matchReason = globalResult.reason;
      let status = globalResult.status;

      const filmCreditMatch = (existingFilmCredits || []).find(
        (c) =>
          (matchId && c.person_id === matchId) ||
          (c.people && matchParsedPersonToRecord(entry.person, c.people))
      );

      if (filmCreditMatch?.people) {
        matchId = filmCreditMatch.people.id;
        matchName = filmCreditMatch.people.name;
        photoUrl = filmCreditMatch.people.photo_url || null;
        status = 'matched';
        matchReason = 'film_credit';
      }

      const reconciliation = planFilmCreditReconciliation(entry, matchId, existingFilmCredits);
      const forceCreate = false;
      const shouldSelect =
        !entry.person.isOrganization &&
        reconciliation.syncAction !== 'already_exists' &&
        status !== 'review';

      return {
        key: `md-${idx}-${entry.lineNumber}-${Date.now()}`,
        creditType: entry.creditType,
        role: entry.role,
        characterName: entry.characterName || '',
        rawRoleLabel: entry.rawRoleLabel,
        displayName: entry.person.displayName,
        person: entry.person,
        billingOrder: entry.billingOrder,
        status, // 'matched' | 'review' | 'new'
        matchId,
        matchName,
        photoUrl,
        matchReason,
        candidates: globalResult.candidates || [],
        forceCreate,
        syncAction: reconciliation.syncAction, // 'update_credit' | 'add_credit' | 'already_exists'
        existingCreditId: reconciliation.existingCreditId,
        reconciliationNote: reconciliation.note,
        selected: shouldSelect,
        saved: false,
      };
    });
  };

  const ingestMarkdownDocuments = useCallback(async (inputs) => {
    if (!inputs.length) return;
    setIsAnalyzing(true);
    try {
      const nextDocs = [];
      for (const item of inputs) {
        const parsed = parseCreditsMarkdown(item.text, { filename: item.filename });
        if (!parsed.entries.length) {
          toast.error(`No cast or crew lines recognized in ${item.filename || 'pasted text'}.`);
          continue;
        }

        const matchedFilm = item.filmOverride || (await findBestFilmForTitle(parsed));
        const existingCredits = matchedFilm
          ? await fetchExistingFilmCredits(matchedFilm.id).catch(() => [])
          : [];

        setMatchProgress({ done: 0, total: 0 });
        const globalMap = await resolveUniquePeopleWithConcurrency(parsed.entries, {
          concurrency: 6,
          onProgress: (done, total) => setMatchProgress({ done, total }),
        });

        const rows = buildAnalyzedRows(parsed.entries, globalMap, existingCredits);
        nextDocs.push({
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          filename: item.filename || `${parsed.title || 'Credits'}.md`,
          parsed,
          filmId: matchedFilm?.id || '',
          selectedFilm: matchedFilm || null,
          globalMap,
          rows,
        });
      }

      if (nextDocs.length) {
        setDocs((prev) => [...prev, ...nextDocs]);
        setActiveDocId(nextDocs[0].id);
        setViewFilter('all');
        const totalRows = nextDocs.reduce((sum, d) => sum + d.rows.length, 0);
        toast.success(`Parsed ${totalRows} credits across ${nextDocs.length} markdown file${nextDocs.length > 1 ? 's' : ''}`);
      }
    } catch (err) {
      console.error('Markdown ingest error:', err);
      toast.error(`Failed to analyze markdown: ${getFriendlyErrorMessage(err)}`);
    } finally {
      setIsAnalyzing(false);
    }
  }, [fetchExistingFilmCredits, findBestFilmForTitle]);

  const handleFilesUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    const loaded = [];
    for (const file of files) {
      const text = await file.text();
      loaded.push({ filename: file.name, text });
    }
    await ingestMarkdownDocuments(loaded);
  };

  const handleDropFiles = async (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files || []).filter(
      (f) => /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith('text/')
    );
    if (!files.length) {
      toast.error('Please drop .md or .txt files.');
      return;
    }
    const loaded = [];
    for (const file of files) {
      loaded.push({ filename: file.name, text: await file.text() });
    }
    await ingestMarkdownDocuments(loaded);
  };

  const handleParsePaste = async () => {
    if (!pasteText.trim()) return;
    await ingestMarkdownDocuments([{ filename: 'pasted-credits.md', text: pasteText }]);
    setPasteText('');
    setShowPasteBox(false);
  };

  // Re-reconcile an existing document when the admin changes its Target Film
  const handleSelectFilmForActiveDoc = async (film) => {
    if (!activeDoc || !film) return;
    setIsFilmDropdownOpen(false);
    setFilmSearch('');
    try {
      const existingCredits = await fetchExistingFilmCredits(film.id);
      setDocs((prev) =>
        prev.map((doc) => {
          if (doc.id !== activeDoc.id) return doc;
          const updatedRows = doc.rows.map((row) => {
            if (row.saved) return row;
            const effectivePersonId = row.forceCreate ? null : row.matchId;
            const rec = planFilmCreditReconciliation(row, effectivePersonId, existingCredits);
            return {
              ...row,
              syncAction: rec.syncAction,
              existingCreditId: rec.existingCreditId,
              reconciliationNote: rec.note,
              selected:
                !row.person.isOrganization &&
                rec.syncAction !== 'already_exists' &&
                row.status !== 'review',
            };
          });
          return {
            ...doc,
            filmId: film.id,
            selectedFilm: film,
            rows: updatedRows,
          };
        })
      );
    } catch (err) {
      toast.error(`Could not load existing credits for ${film.title}: ${getFriendlyErrorMessage(err)}`);
    }
  };

  const updateRowInActiveDoc = (rowKey, updater) => {
    if (!activeDoc) return;
    const existingCredits = filmCreditsCache[activeDoc.filmId] || [];
    setDocs((prev) =>
      prev.map((doc) => {
        if (doc.id !== activeDoc.id) return doc;
        return {
          ...doc,
          rows: doc.rows.map((r) => {
            if (r.key !== rowKey) return r;
            const next = updater(r);
            const effId = next.forceCreate ? null : next.matchId;
            const rec = planFilmCreditReconciliation(next, effId, existingCredits);
            return {
              ...next,
              syncAction: rec.syncAction,
              existingCreditId: rec.existingCreditId,
              reconciliationNote: rec.note,
            };
          }),
        };
      })
    );
  };

  const handlePickCandidateForRow = (rowKey, person) => {
    updateRowInActiveDoc(rowKey, (r) => ({
      ...r,
      matchId: person.id,
      matchName: person.name,
      photoUrl: person.photo_url || null,
      forceCreate: false,
      status: 'matched',
      matchReason: 'manual_pick',
      selected: true,
    }));
  };

  const handleMarkCreateNew = (rowKey) => {
    updateRowInActiveDoc(rowKey, (r) => ({
      ...r,
      forceCreate: Boolean(r.matchId),
      status: 'new',
      selected: !r.person.isOrganization,
    }));
  };

  const handleToggleCastCrew = (rowKey) => {
    updateRowInActiveDoc(rowKey, (r) => {
      if (r.creditType === 'cast') {
        const nextRole = canonicalizeRole(r.characterName || r.rawRoleLabel) || normalizeRole(r.characterName || r.rawRoleLabel) || 'crew';
        return {
          ...r,
          creditType: 'crew',
          role: nextRole,
          characterName: '',
        };
      }
      return {
        ...r,
        creditType: 'cast',
        role: 'actor',
        characterName: r.rawRoleLabel || r.role,
      };
    });
  };

  const handleCommitImport = async () => {
    if (!activeDoc) return;
    if (!activeDoc.filmId) {
      toast.error('Please select the Target Film first.');
      return;
    }

    const candidatesToSave = activeDoc.rows.filter((r) => {
      if (!r.selected || r.saved) return false;
      if (r.syncAction === 'already_exists') return false;
      const needsNewPerson = r.forceCreate || !r.matchId;
      if (safeModeNoCreate && needsNewPerson) return false;
      return true;
    });

    if (!candidatesToSave.length) {
      toast.error(
        safeModeNoCreate
          ? 'No selected matched/existing-credit rows to save while Safe Mode is ON.'
          : 'No selected actionable rows to save.'
      );
      return;
    }

    setIsCommitting(true);
    toast.loading(`Syncing ${candidatesToSave.length} credits to ${activeDoc.selectedFilm?.title || 'film'}…`, {
      id: 'mdCommitToast',
    });

    let updatedCount = 0;
    let addedCount = 0;
    let createdPeopleCount = 0;
    let failedCount = 0;

    // Intra-batch deduplication: if one genuinely new person has multiple crew roles, create them ONCE.
    const createdPeopleByKey = new Map();
    const savedKeys = new Set();

    try {
      const freshCredits = await fetchExistingFilmCredits(activeDoc.filmId);
      const localFilmCredits = [...freshCredits];

      for (const row of candidatesToSave) {
        try {
          let personId = row.forceCreate ? null : row.matchId;

          if (!personId) {
            const pKey = sortedNameKey(row.displayName) || foldPersonText(row.displayName);
            if (createdPeopleByKey.has(pKey)) {
              personId = createdPeopleByKey.get(pKey);
            } else {
              const { data: newPerson, error: pErr } = await supabase
                .from('people')
                .insert({
                  name: row.displayName.trim(),
                  nationality: 'Nigerian',
                  known_for_department: row.creditType === 'cast' ? 'Acting' : 'Production',
                  created_at: new Date().toISOString(),
                })
                .select('id, name')
                .single();
              if (pErr) throw pErr;

              personId = newPerson.id;
              createdPeopleByKey.set(pKey, personId);
              createdPeopleCount += 1;

              // Persist extracted (aka ...) monikers into person_aliases so future runs match instantly
              if (row.person.aliases?.length) {
                const aliasPayloads = row.person.aliases.map((alias) => ({
                  person_id: personId,
                  alias,
                  source: 'admin',
                }));
                await supabase.from('person_aliases').insert(aliasPayloads).then(() => {});
              }
            }
          }

          const creditRole =
            row.creditType === 'cast'
              ? 'actor'
              : canonicalizeRole(row.role) || normalizeRole(row.role) || 'crew';
          const charName = row.creditType === 'cast' ? (row.characterName || '').trim() || null : null;

          // Re-check live film credits right before writing to guarantee zero duplicates
          const rec = planFilmCreditReconciliation(
            {
              creditType: row.creditType,
              role: creditRole,
              characterName: charName || '',
              rawRoleLabel: row.rawRoleLabel,
            },
            personId,
            localFilmCredits
          );

          if (rec.syncAction === 'already_exists') {
            savedKeys.add(row.key);
            continue;
          }

          if (rec.syncAction === 'update_credit' && rec.existingCreditId) {
            const targetCredit = localFilmCredits.find((c) => c.id === rec.existingCreditId);
            const patch = {};
            if (creditRole === 'actor') {
              patch.role = 'actor';
              if (charName) patch.character_name = charName;
            } else {
              patch.role = creditRole;
            }
            if (row.billingOrder && (!targetCredit?.billing_order || targetCredit.billing_order >= 99)) {
              patch.billing_order = row.billingOrder;
            }

            const { error: upErr } = await supabase
              .from('credits')
              .update(patch)
              .eq('id', rec.existingCreditId);
            if (upErr) throw upErr;

            if (targetCredit) Object.assign(targetCredit, patch);
            updatedCount += 1;
            savedKeys.add(row.key);
          } else {
            const { data: inserted, error: insErr } = await supabase
              .from('credits')
              .insert({
                film_id: activeDoc.filmId,
                person_id: personId,
                role: creditRole,
                character_name: charName,
                billing_order: row.billingOrder || 99,
              })
              .select('id, role, character_name, person_id')
              .single();

            if (insErr) {
              // Unique index (film_id, person_id, role) collision fallback: update blank character_name if needed
              if (insErr.code === '23505' && creditRole === 'actor' && charName) {
                const { data: existingActorRow } = await supabase
                  .from('credits')
                  .select('id, character_name')
                  .eq('film_id', activeDoc.filmId)
                  .eq('person_id', personId)
                  .eq('role', 'actor')
                  .maybeSingle();
                if (existingActorRow && !existingActorRow.character_name) {
                  await supabase
                    .from('credits')
                    .update({ character_name: charName })
                    .eq('id', existingActorRow.id);
                  updatedCount += 1;
                }
                savedKeys.add(row.key);
              } else {
                throw insErr;
              }
            } else if (inserted) {
              localFilmCredits.push(inserted);
              addedCount += 1;
              savedKeys.add(row.key);
            }
          }
        } catch (rowErr) {
          console.error(`Failed saving row ${row.displayName}:`, rowErr);
          failedCount += 1;
        }
      }

      if (updatedCount + addedCount > 0) {
        await logAdminAction(
          user,
          'import',
          'credit',
          activeDoc.filmId,
          `Markdown import (${activeDoc.filename}): ${addedCount} added, ${updatedCount} updated, ${createdPeopleCount} new profiles`
        );
      }

      const freshAfter = await fetchExistingFilmCredits(activeDoc.filmId).catch(() => localFilmCredits);
      setDocs((prev) =>
        prev.map((doc) => {
          if (doc.id !== activeDoc.id) return doc;
          return {
            ...doc,
            rows: doc.rows.map((r) => {
              if (savedKeys.has(r.key)) return { ...r, saved: true, selected: false };
              const effId = r.forceCreate ? null : r.matchId;
              const rec = planFilmCreditReconciliation(r, effId, freshAfter);
              return {
                ...r,
                syncAction: rec.syncAction,
                existingCreditId: rec.existingCreditId,
                reconciliationNote: rec.note,
              };
            }),
          };
        })
      );

      toast.dismiss('mdCommitToast');
      toast.success(
        `Done! ${updatedCount} updated in-place · ${addedCount} added · ${createdPeopleCount} new profiles` +
          (failedCount ? ` · ${failedCount} failed` : '')
      );
    } catch (err) {
      toast.dismiss('mdCommitToast');
      toast.error(`Import failed: ${getFriendlyErrorMessage(err)}`);
    } finally {
      setIsCommitting(false);
    }
  };

  const summary = useMemo(() => {
    const rows = activeDoc?.rows || [];
    const castCount = rows.filter((r) => r.creditType === 'cast').length;
    const crewCount = rows.filter((r) => r.creditType === 'crew').length;
    const updateCount = rows.filter((r) => !r.saved && r.syncAction === 'update_credit').length;
    const reviewCount = rows.filter((r) => !r.saved && r.status === 'review').length;
    const newProfileCount = rows.filter(
      (r) => !r.saved && (r.forceCreate || !r.matchId) && r.status !== 'review' && !r.person.isOrganization
    ).length;
    const existsCount = rows.filter((r) => r.saved || r.syncAction === 'already_exists').length;
    const actionableSelected = rows.filter((r) => {
      if (!r.selected || r.saved || r.syncAction === 'already_exists') return false;
      if (safeModeNoCreate && (r.forceCreate || !r.matchId)) return false;
      return true;
    }).length;
    return {
      total: rows.length,
      castCount,
      crewCount,
      updateCount,
      reviewCount,
      newProfileCount,
      existsCount,
      actionableSelected,
    };
  }, [activeDoc, safeModeNoCreate]);

  const filteredRows = useMemo(() => {
    const rows = activeDoc?.rows || [];
    switch (viewFilter) {
      case 'cast': return rows.filter((r) => r.creditType === 'cast');
      case 'crew': return rows.filter((r) => r.creditType === 'crew');
      case 'update': return rows.filter((r) => r.syncAction === 'update_credit');
      case 'review': return rows.filter((r) => r.status === 'review');
      case 'new': return rows.filter((r) => (r.forceCreate || !r.matchId) && r.status !== 'review');
      case 'exists': return rows.filter((r) => r.syncAction === 'already_exists' || r.saved);
      default: return rows;
    }
  }, [activeDoc, viewFilter]);

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-4 mb-3">
            <button
              onClick={() => navigate('/admin/credits')}
              className="text-text-muted hover:text-brand font-black text-[10px] uppercase tracking-widest flex items-center gap-1.5 group transition-colors"
            >
              <span className="group-hover:-translate-x-0.5 transition-transform">←</span> Credits Index
            </button>
            <span className="text-border">•</span>
            <button
              onClick={() => navigate('/admin/credits/extractor')}
              className="text-text-muted hover:text-brand font-black text-[10px] uppercase tracking-widest transition-colors"
            >
              📷 Switch to OCR Extractor
            </button>
          </div>
          <p className="text-brand text-[10px] font-black uppercase tracking-[0.3em] mb-1 italic">
            Markdown Roster Reconciler
          </p>
          <h1 className="text-3xl font-black text-text-primary tracking-tight">
            Bulk Cast & Crew (.md) Importer
          </h1>
          <p className="text-text-muted text-sm mt-1 max-w-2xl font-medium leading-relaxed opacity-85">
            Drop Markdown cast/crew lists. Automatically separates Cast vs Crew, distinguishes roles from names, matches aliases & Yoruba name variations against your database, updates blank roles in-place, and flags ambiguous matches before creating any new profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="bg-surface-2 border border-border hover:border-brand/40 text-text-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest transition-all"
          >
            {showPasteBox ? 'Close Paste Box' : '📋 Paste Markdown'}
          </button>
          <label className="bg-brand text-white font-black px-6 py-3 rounded-lg text-xs uppercase tracking-widest cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-all shadow-lg shadow-brand/20 inline-flex items-center gap-2">
            <Icon icon="solar:upload-minimalistic-linear" className="text-base" />
            Upload .md File(s)
            <input
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              multiple
              onChange={handleFilesUpload}
              className="hidden"
            />
          </label>
        </div>
      </header>

      {/* Optional Paste Box */}
      {showPasteBox && (
        <div className="card-cal p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-widest text-brand">
              Paste Markdown Cast & Crew List
            </h3>
            <span className="text-[11px] text-text-muted">
              Supports bulleted lists (* **ROLE:** NAME) or tables (| Actor | Role |)
            </span>
          </div>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={8}
            placeholder={`# Film Title — Cast and Crew\n\n## Cast\n* **Sade:** TONI TONES\n\n## Crew\n* **DIRECTOR:** KAYODE KASUM`}
            className="w-full rounded-xl border border-border bg-surface-2 p-4 font-mono text-xs text-text-primary focus:border-brand focus:outline-none"
          />
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={handleParsePaste}
              disabled={!pasteText.trim() || isAnalyzing}
              className="bg-brand text-white font-black px-6 py-2.5 rounded-lg text-xs uppercase tracking-widest disabled:opacity-40"
            >
              Parse & Match Against Database
            </button>
          </div>
        </div>
      )}

      {/* Multi-file Drop Zone when empty */}
      {!docs.length && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDropFiles}
          className="card-cal border-2 border-dashed border-border hover:border-brand/50 p-14 text-center transition-all relative bg-surface-2/20 group"
        >
          <input
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            multiple
            onChange={handleFilesUpload}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
          <div className="max-w-lg mx-auto space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-brand/10 border border-brand/20 text-brand flex items-center justify-center mx-auto text-3xl group-hover:scale-105 transition-transform">
              📄
            </div>
            <div>
              <p className="text-lg font-black text-text-primary">
                {isAnalyzing ? 'Matching names against MuviDB database…' : 'Drop one or more .md files here'}
              </p>
              <p className="text-xs text-text-muted mt-2 leading-relaxed">
                Supports your standard Cast & Crew markdowns (`# Title`, `## Cast`, `## Crew`, `* **ROLE:** NAME`, and `| Actor | Role |` tables). Multiple files queue cleanly in separate tabs.
              </p>
              {isAnalyzing && matchProgress.total > 0 && (
                <p className="text-xs font-black text-brand mt-3">
                  Resolving unique names: {matchProgress.done} / {matchProgress.total}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Loaded Documents Workspace */}
      {docs.length > 0 && activeDoc && (
        <div className="space-y-6">
          {/* File Queue Tabs (when multiple .md files uploaded) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {docs.map((doc) => {
                const pendingCount = doc.rows.filter((r) => !r.saved && r.syncAction !== 'already_exists').length;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setActiveDocId(doc.id)}
                    className={`px-4 py-2.5 rounded-lg text-xs font-black border transition-all flex items-center gap-2 ${
                      doc.id === activeDoc.id
                        ? 'bg-brand/10 text-brand border-brand/30 shadow-sm'
                        : 'bg-surface-2/60 text-text-muted border-border hover:text-text-primary'
                    }`}
                  >
                    <span className="truncate max-w-[200px]">{doc.selectedFilm?.title || doc.parsed.title || doc.filename}</span>
                    <span className="px-1.5 py-0.5 rounded bg-surface text-[10px] font-bold">
                      {pendingCount}/{doc.rows.length}
                    </span>
                  </button>
                );
              })}
            </div>

            {isAnalyzing && (
              <div className="flex items-center gap-2 text-xs font-black text-brand">
                <div className="w-4 h-4 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                Matching DB profiles {matchProgress.total ? `(${matchProgress.done}/${matchProgress.total})` : '…'}
              </div>
            )}
          </div>

          {/* Target Film Bar + Safe Mode + Commit */}
          <div className="card-cal !overflow-visible p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center relative z-20">
            <div className="lg:col-span-5 relative" ref={filmDropdownRef}>
              <label className="block text-[10px] font-black uppercase tracking-widest text-brand mb-1.5">
                Target Film Asset {activeDoc.parsed.title ? `(Detected: "${activeDoc.parsed.title}")` : ''}
              </label>
              <div
                onClick={() => setIsFilmDropdownOpen((v) => !v)}
                className="w-full bg-surface-2 border border-border rounded-lg px-3.5 py-2.5 text-sm cursor-pointer flex items-center justify-between hover:border-brand/40 transition-all"
              >
                {activeDoc.selectedFilm ? (
                  <div className="flex items-center gap-2.5 min-w-0">
                    {activeDoc.selectedFilm.poster_url ? (
                      <img src={activeDoc.selectedFilm.poster_url} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
                    ) : (
                      <div className="w-7 h-7 rounded bg-surface flex items-center justify-center text-[10px] font-black shrink-0">
                        {activeDoc.selectedFilm.title.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="font-bold text-text-primary truncate">{activeDoc.selectedFilm.title}</span>
                    {activeDoc.selectedFilm.year && (
                      <span className="text-[11px] text-text-muted font-mono shrink-0">({activeDoc.selectedFilm.year})</span>
                    )}
                  </div>
                ) : (
                  <span className="text-amber-400 font-bold">Select target film…</span>
                )}
                <Icon icon="solar:alt-arrow-down-linear" className="text-text-muted shrink-0" />
              </div>

              {isFilmDropdownOpen && (
                <div className="absolute left-0 right-0 mt-2 bg-surface border border-border rounded-xl shadow-2xl max-h-72 flex flex-col overflow-hidden z-50">
                  <div className="p-2.5 border-b border-border bg-surface-2/30">
                    <input
                      type="text"
                      value={filmSearch}
                      onChange={(e) => setFilmSearch(e.target.value)}
                      placeholder="Search films in database…"
                      className="w-full rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary focus:border-brand focus:outline-none"
                      autoFocus
                    />
                  </div>
                  <div className="overflow-y-auto p-1 custom-scrollbar">
                    {isSearchingFilms ? (
                      <div className="p-6 text-center text-xs text-text-muted">Searching…</div>
                    ) : films.length === 0 ? (
                      <div className="p-6 text-center text-xs text-text-muted">No matching films</div>
                    ) : (
                      films.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleSelectFilmForActiveDoc(f)}
                          className={`w-full text-left p-2 rounded-lg hover:bg-surface-2 flex items-center gap-2.5 ${
                            activeDoc.filmId === f.id ? 'bg-brand/10' : ''
                          }`}
                        >
                          {f.poster_url ? (
                            <img src={f.poster_url} alt="" className="w-7 h-7 rounded object-cover" />
                          ) : (
                            <div className="w-7 h-7 rounded bg-surface-2 flex items-center justify-center text-[10px] font-black">
                              {f.title.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span className="text-xs font-bold text-text-primary truncate flex-1">{f.title}</span>
                          {f.year && <span className="text-[10px] text-text-muted font-mono">{f.year}</span>}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-4">
              <label className="flex items-start gap-2.5 cursor-pointer select-none p-2.5 rounded-lg bg-surface-2/50 border border-border hover:border-brand/30 transition-all">
                <input
                  type="checkbox"
                  checked={safeModeNoCreate}
                  onChange={(e) => setSafeModeNoCreate(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-brand rounded"
                />
                <div>
                  <span className="block text-xs font-black text-text-primary">
                    Safe Mode: Link & Update Only
                  </span>
                  <span className="block text-[10px] text-text-muted">
                    Blocks creating any new person profiles; only updates existing credits or links matched profiles.
                  </span>
                </div>
              </label>
            </div>

            <div className="lg:col-span-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDocs((prev) => prev.filter((d) => d.id !== activeDoc.id));
                  setActiveDocId(null);
                }}
                className="px-3.5 py-3 rounded-lg border border-border text-[10px] font-black uppercase tracking-widest text-text-muted hover:text-red-400 hover:border-red-500/30 transition-all"
              >
                Remove
              </button>
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={isCommitting || !summary.actionableSelected || !activeDoc.filmId}
                className="bg-brand text-white font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 transition-all shadow-lg shadow-brand/20"
              >
                {isCommitting ? 'Syncing…' : `💾 Apply (${summary.actionableSelected})`}
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All (${summary.total})` },
              { id: 'cast', label: `🎭 Cast (${summary.castCount})` },
              { id: 'crew', label: `🎬 Crew (${summary.crewCount})` },
              { id: 'update', label: `🔄 Updates Existing (${summary.updateCount})` },
              { id: 'review', label: `⚠️ Review Matches (${summary.reviewCount})` },
              { id: 'new', label: `✨ New Profiles (${summary.newProfileCount})` },
              { id: 'exists', label: `✓ Already In Film (${summary.existsCount})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setViewFilter(pill.id)}
                className={`px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-all ${
                  viewFilter === pill.id
                    ? 'bg-brand/10 text-brand border-brand/30'
                    : 'bg-surface-2/40 text-text-muted border-border hover:text-text-primary'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Review Table */}
          <div className="card-cal overflow-hidden">
            <div className="overflow-x-auto pb-28 -mb-24 custom-scrollbar">
              <table className="w-full min-w-[880px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-2/20 text-[10px] font-black uppercase tracking-widest text-text-muted">
                    <th className="px-4 py-3.5 w-10">
                      <input
                        type="checkbox"
                        checked={
                          filteredRows.length > 0 &&
                          filteredRows.every((r) => r.saved || r.syncAction === 'already_exists' || r.selected)
                        }
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const visibleKeys = new Set(filteredRows.map((r) => r.key));
                          setDocs((prev) =>
                            prev.map((doc) =>
                              doc.id !== activeDoc.id
                                ? doc
                                : {
                                    ...doc,
                                    rows: doc.rows.map((r) =>
                                      visibleKeys.has(r.key) && !r.saved && r.syncAction !== 'already_exists'
                                        ? { ...r, selected: checked }
                                        : r
                                    ),
                                  }
                            )
                          );
                        }}
                        className="w-4 h-4 accent-brand rounded cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3.5">Type / Order</th>
                    <th className="px-4 py-3.5">Parsed Person (from .md)</th>
                    <th className="px-4 py-3.5">Role / Character</th>
                    <th className="px-4 py-3.5">DB Profile & Film Sync Plan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredRows.map((row) => {
                    const isExisting = row.syncAction === 'already_exists';
                    const isUpdate = row.syncAction === 'update_credit';
                    return (
                      <tr
                        key={row.key}
                        className={`transition-colors ${
                          row.saved
                            ? 'bg-green-500/5'
                            : row.status === 'review'
                            ? 'bg-amber-500/5'
                            : isExisting
                            ? 'opacity-60'
                            : 'hover:bg-surface-2/30'
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            disabled={row.saved || isExisting}
                            onChange={(e) =>
                              updateRowInActiveDoc(row.key, (r) => ({ ...r, selected: e.target.checked }))
                            }
                            className="mt-1 w-4 h-4 accent-brand rounded cursor-pointer disabled:opacity-40"
                          />
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <button
                              type="button"
                              disabled={row.saved}
                              onClick={() => handleToggleCastCrew(row.key)}
                              title="Click to switch between Cast and Crew"
                              className={`px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-widest border ${
                                row.creditType === 'cast'
                                  ? 'bg-blue-500/10 text-blue-400 border-blue-500/25'
                                  : 'bg-purple-500/10 text-purple-400 border-purple-500/25'
                              }`}
                            >
                              {row.creditType === 'cast' ? 'Cast' : 'Crew'}
                            </button>
                            {row.billingOrder != null && (
                              <span className="text-[10px] font-mono text-text-muted pl-0.5">
                                #{row.billingOrder}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <input
                            type="text"
                            value={row.displayName}
                            disabled={row.saved}
                            onChange={(e) =>
                              updateRowInActiveDoc(row.key, (r) => ({ ...r, displayName: e.target.value }))
                            }
                            className="w-full bg-transparent border-b border-transparent focus:border-brand/40 text-sm font-bold text-text-primary focus:outline-none py-0.5"
                          />
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            {row.person.aliases?.map((al) => (
                              <span
                                key={al}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-surface-2 text-text-muted border border-border"
                              >
                                aka {al}
                              </span>
                            ))}
                            {row.person.companyNote && (
                              <span className="text-[10px] text-text-muted">for {row.person.companyNote}</span>
                            )}
                            {row.person.isOrganization && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/25 font-bold">
                                Studio / Vendor (skipped by default)
                              </span>
                            )}
                            {!row.saved && (
                              <InlinePersonPicker
                                row={row}
                                disabled={row.saved}
                                onPickPerson={(person) => handlePickCandidateForRow(row.key, person)}
                              />
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <input
                            type="text"
                            value={row.creditType === 'cast' ? row.characterName : row.role}
                            disabled={row.saved}
                            onChange={(e) =>
                              updateRowInActiveDoc(row.key, (r) =>
                                r.creditType === 'cast'
                                  ? { ...r, characterName: e.target.value }
                                  : { ...r, role: e.target.value.toLowerCase() }
                              )
                            }
                            className="w-full bg-transparent border-b border-transparent focus:border-brand/40 text-sm font-semibold text-text-primary focus:outline-none py-0.5"
                            placeholder={row.creditType === 'cast' ? 'Character name' : 'crew role'}
                          />
                          {row.creditType === 'crew' &&
                            row.rawRoleLabel &&
                            row.rawRoleLabel.toLowerCase() !== row.role.toLowerCase() && (
                              <p className="text-[10px] text-text-muted mt-0.5">from: {row.rawRoleLabel}</p>
                            )}
                        </td>

                        <td className="px-4 py-3.5 align-top space-y-1.5">
                          {row.saved ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-widest bg-green-500/15 text-green-400 border border-green-500/30">
                              ✓ Synced
                            </span>
                          ) : row.status === 'review' ? (
                            <div className="space-y-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest bg-amber-500/15 text-amber-400 border border-amber-500/30">
                                ⚠️ Possible Match — Choose
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {row.candidates.slice(0, 3).map((cand) => (
                                  <button
                                    key={cand.id}
                                    type="button"
                                    onClick={() => handlePickCandidateForRow(row.key, cand)}
                                    className="px-2 py-1 rounded-md text-[11px] font-bold bg-blue-500/10 text-blue-300 border border-blue-500/25 hover:bg-blue-500/20 transition-colors"
                                  >
                                    Link: {cand.name} ({Number(cand.film_count || 0)})
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => handleMarkCreateNew(row.key)}
                                  className="px-2 py-1 rounded-md text-[11px] font-bold bg-purple-500/10 text-purple-300 border border-purple-500/25 hover:bg-purple-500/20"
                                >
                                  ✨ None match — Create New
                                </button>
                              </div>
                            </div>
                          ) : row.matchId && !row.forceCreate ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-widest border ${
                                    isUpdate
                                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                      : isExisting
                                      ? 'bg-surface-2 text-text-muted border-border'
                                      : 'bg-blue-500/10 text-blue-400 border-blue-500/25'
                                  }`}
                                >
                                  {row.photoUrl && (
                                    <img src={row.photoUrl} alt="" className="w-3.5 h-3.5 rounded-full object-cover" />
                                  )}
                                  {isUpdate ? '🔄 Update In-Place' : isExisting ? '✓ Already Credited' : '🔗 Existing Profile'}
                                </span>
                                <span className="text-xs font-bold text-text-primary">→ {row.matchName}</span>
                              </div>
                              <p className="text-[11px] text-text-muted">{row.reconciliationNote}</p>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-widest border ${
                                  safeModeNoCreate
                                    ? 'bg-surface-2 text-text-muted border-border'
                                    : 'bg-purple-500/10 text-purple-400 border-purple-500/25'
                                }`}
                              >
                                {safeModeNoCreate ? '⏸ Blocked by Safe Mode' : '✨ New Profile'}
                              </span>
                              <p className="text-[11px] text-text-muted">
                                {safeModeNoCreate
                                  ? 'Use "Search DB…" to link an existing person'
                                  : `Will create "${row.displayName}" + add credit`}
                              </p>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-sm text-text-muted font-semibold">
                        No rows match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
