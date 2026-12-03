import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { authHeaders } from '../../lib/apiAuth';
import { friendlyError } from '../../lib/friendlyError';
import { EDUCATION_TRAINING_TYPES } from '../../lib/castingProfile';
import { NIGERIAN_UNIVERSITIES_AND_POLYTECHNICS } from '../../lib/nigerianInstitutions';

const TYPE_META = Object.fromEntries(EDUCATION_TRAINING_TYPES.map((t) => [t.value, t]));

export default function EducationTrainingEditor({ items = [], onChange, inputClassName = '' }) {
  const [academies, setAcademies] = useState([]);
  const [academiesLoaded, setAcademiesLoaded] = useState(false);

  const [entryType, setEntryType] = useState('academy');
  const [institution, setInstitution] = useState('');
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [program, setProgram] = useState('');
  const [year, setYear] = useState('');

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [manualUniversity, setManualUniversity] = useState(false);
  const [showAddAcademy, setShowAddAcademy] = useState(false);
  const [newAcademyName, setNewAcademyName] = useState('');
  const [newAcademyCity, setNewAcademyCity] = useState('');
  const [addingAcademy, setAddingAcademy] = useState(false);

  const pickerRef = useRef(null);

  useEffect(() => {
    let active = true;
    supabase
      .from('companies')
      .select('id,name,slug,company_type,headquarters')
      .or('company_type.ilike.%academy%,company_type.ilike.%institute%,name.ilike.%academy%,name.ilike.%film school%')
      .order('name')
      .limit(200)
      .then(({ data }) => {
        if (!active) return;
        setAcademies(Array.isArray(data) ? data : []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAcademiesLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onOutside = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [dropdownOpen]);

  const academySuggestions = useMemo(() => {
    const q = institution.trim().toLowerCase();
    return academies
      .filter((a) => !q || a.name.toLowerCase().includes(q) || (a.headquarters || '').toLowerCase().includes(q))
      .slice(0, 12);
  }, [academies, institution]);

  const universitySuggestions = useMemo(() => {
    const q = institution.trim().toLowerCase();
    return NIGERIAN_UNIVERSITIES_AND_POLYTECHNICS.filter(
      (name) => !q || name.toLowerCase().includes(q),
    ).slice(0, 12);
  }, [institution]);

  const resetBuilder = (nextType = entryType) => {
    setEntryType(nextType);
    setInstitution('');
    setSelectedCompany(null);
    setProgram('');
    setYear('');
    setDropdownOpen(false);
    setManualUniversity(false);
    setShowAddAcademy(false);
    setNewAcademyName('');
    setNewAcademyCity('');
  };

  const handleAddAcademy = async () => {
    const cleanName = newAcademyName.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 3) {
      toast.error('Please enter the Film Academy name (at least 3 characters).');
      return;
    }
    setAddingAcademy(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/actor-claims', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'add-film-academy',
          name: cleanName,
          headquarters: newAcademyCity.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.academy) {
        throw new Error(data.error || 'Could not add film academy');
      }

      const added = data.academy;
      setAcademies((prev) => {
        if (prev.some((a) => a.id === added.id)) return prev;
        return [...prev, added].sort((a, b) => a.name.localeCompare(b.name));
      });
      setSelectedCompany(added);
      setInstitution(added.name);
      setShowAddAcademy(false);
      setNewAcademyName('');
      setNewAcademyCity('');
      toast.success(
        data.created
          ? `"${added.name}" added to MuviDB Film Academies & selected!`
          : `Matched existing academy "${added.name}".`,
      );
    } catch (err) {
      toast.error(friendlyError(err, 'Could not add film academy. Please try again.'));
    } finally {
      setAddingAcademy(false);
    }
  };

  const handleAddEntry = () => {
    const cleanName = institution.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) {
      toast.error(
        entryType === 'apprenticeship'
          ? 'Please enter the mentor, actor, or theatre troupe name.'
          : 'Please select or enter an institution name.',
      );
      return;
    }
    if (entryType === 'academy' && !selectedCompany) {
      const exact = academies.find((a) => a.name.toLowerCase() === cleanName.toLowerCase());
      if (!exact) {
        toast.error('Select a film academy from the list or click "+ Not listed? Add Film Academy".');
        return;
      }
      setSelectedCompany(exact);
    }

    const matchedCompany =
      entryType === 'academy'
        ? selectedCompany || academies.find((a) => a.name.toLowerCase() === cleanName.toLowerCase()) || null
        : null;

    const cleanYear = year.replace(/\s+/g, ' ').trim();
    if (cleanYear && !/^[\d\s–-]+$/.test(cleanYear)) {
      toast.error('Year should contain numbers only (e.g. 2022 or 2019–2023).');
      return;
    }

    const nextItem = {
      id: `${entryType}-${Date.now().toString(36)}`,
      type: entryType,
      institution_or_mentor: matchedCompany ? matchedCompany.name : cleanName,
      company_id: matchedCompany?.id || null,
      company_slug: matchedCompany?.slug || null,
      program_or_focus: program.replace(/\s+/g, ' ').trim() || null,
      year: cleanYear || null,
    };

    onChange([...(Array.isArray(items) ? items : []), nextItem]);
    resetBuilder(entryType);
    toast.success('Training entry added — remember to save your specs.');
  };

  const handleRemove = (id) => {
    onChange((items || []).filter((item) => item.id !== id));
  };

  const fieldCls =
    inputClassName ||
    'mt-1.5 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text-primary outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/10';

  return (
    <div className="space-y-4 border-t border-border pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-black uppercase tracking-wider text-text-muted flex items-center gap-2">
            <Icon icon="solar:diploma-bold" className="text-brand" width="16" />
            Education, Training &amp; Mentorship
          </h3>
          <p className="text-[11px] text-text-muted mt-1">
            Add Film Academies, Universities / Polytechnics, Veteran Apprenticeships, or Intensive Workshops.
          </p>
        </div>
        {Array.isArray(items) && items.length > 0 && (
          <span className="text-[11px] font-bold text-brand bg-brand/10 px-2.5 py-1 rounded-full">
            {items.length} added
          </span>
        )}
      </div>

      {/* Existing entries */}
      {Array.isArray(items) && items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => {
            const meta = TYPE_META[item.type] || TYPE_META.academy;
            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface-2/60 px-3.5 py-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                    <Icon icon={meta.icon} width="15" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-text-primary">{item.institution_or_mentor}</span>
                      <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-text-muted">
                        {meta.badge}
                      </span>
                      {item.year && (
                        <span className="text-[11px] font-mono text-text-muted">· {item.year}</span>
                      )}
                    </div>
                    {item.program_or_focus && (
                      <p className="text-[11px] text-text-secondary mt-0.5">{item.program_or_focus}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(item.id)}
                  aria-label={`Remove ${item.institution_or_mentor}`}
                  className="p-1 text-text-muted hover:text-red-400 rounded-lg transition-colors shrink-0"
                >
                  <Icon icon="lucide:x" width="15" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Builder Card */}
      <div className="rounded-2xl border border-border bg-surface-2/40 p-4 space-y-3.5">
        <div className="flex flex-wrap gap-1.5">
          {EDUCATION_TRAINING_TYPES.map((t) => {
            const active = entryType === t.value;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => resetBuilder(t.value)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  active
                    ? 'border-brand bg-brand/15 text-brand'
                    : 'border-border bg-surface text-text-muted hover:text-text-primary'
                }`}
              >
                <Icon icon={t.icon} width="14" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {/* Institution / Academy / Mentor Picker */}
          <div ref={pickerRef} className="relative sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-text-primary">
                {entryType === 'academy'
                  ? 'Film Academy'
                  : entryType === 'university'
                    ? 'University / Polytechnic'
                    : entryType === 'apprenticeship'
                      ? 'Actor, Director, or Theatre Troupe Mentored Under'
                      : 'Workshop / Masterclass Provider'}
              </span>

              {entryType === 'academy' && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAddAcademy((prev) => !prev);
                    setNewAcademyName(institution.trim());
                    setDropdownOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline"
                >
                  <Icon icon="solar:add-circle-bold" width="14" />
                  <span>{showAddAcademy ? 'Cancel add academy' : 'Not listed? Add Film Academy'}</span>
                </button>
              )}

              {entryType === 'university' && (
                <button
                  type="button"
                  onClick={() => {
                    setManualUniversity((prev) => !prev);
                    setDropdownOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline"
                >
                  <Icon icon={manualUniversity ? 'solar:list-linear' : 'solar:add-circle-bold'} width="14" />
                  <span>{manualUniversity ? 'Choose from Nigerian catalogue' : 'Not listed? Enter manually'}</span>
                </button>
              )}
            </div>

            {entryType === 'academy' && showAddAcademy ? (
              <div className="mt-2 rounded-xl border border-brand/30 bg-brand/[0.04] p-3.5 space-y-2.5">
                <p className="text-[11px] text-text-secondary">
                  Add your Film Academy to MuviDB&apos;s catalogue so future alumni can select it too.
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={newAcademyName}
                    onChange={(e) => setNewAcademyName(e.target.value)}
                    placeholder="Film Academy Name *"
                    className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text-primary outline-none focus:border-brand"
                  />
                  <input
                    type="text"
                    value={newAcademyCity}
                    onChange={(e) => setNewAcademyCity(e.target.value)}
                    placeholder="City / State (e.g. Lagos, Nigeria)"
                    className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text-primary outline-none focus:border-brand"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={addingAcademy}
                    onClick={handleAddAcademy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    <Icon icon="solar:add-circle-bold" width="14" />
                    <span>{addingAcademy ? 'Adding Academy...' : 'Add to Catalogue & Select'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={institution}
                  onFocus={() => {
                    if (entryType === 'academy' || (entryType === 'university' && !manualUniversity)) {
                      setDropdownOpen(true);
                    }
                  }}
                  onChange={(e) => {
                    setInstitution(e.target.value);
                    setSelectedCompany(null);
                    if (entryType === 'academy' || (entryType === 'university' && !manualUniversity)) {
                      setDropdownOpen(true);
                    }
                  }}
                  placeholder={
                    entryType === 'academy'
                      ? academiesLoaded
                        ? 'Search MuviDB film academies (e.g. Del-York, KAP, PEFTI)...'
                        : 'Loading film academies...'
                      : entryType === 'university'
                        ? manualUniversity
                          ? 'Enter university, polytechnic, or international college...'
                          : 'Search Nigerian universities & polytechnics (e.g. UNILAG, UI, LASU)...'
                        : entryType === 'apprenticeship'
                          ? 'e.g. Trained under Veteran Actor / Theatre Troupe / Studio'
                          : 'e.g. Lagos Actors Intensive / British RP Dialect Workshop'
                  }
                  className={fieldCls}
                />

                {dropdownOpen && entryType === 'academy' && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-xl border border-border bg-surface-elevated shadow-2xl py-1">
                    {academySuggestions.map((acad) => (
                      <button
                        key={acad.id}
                        type="button"
                        onClick={() => {
                          setSelectedCompany(acad);
                          setInstitution(acad.name);
                          setDropdownOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs text-text-primary hover:bg-brand/10"
                      >
                        <span className="font-semibold truncate">{acad.name}</span>
                        {acad.headquarters && (
                          <span className="text-[10px] text-text-muted shrink-0">{acad.headquarters}</span>
                        )}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownOpen(false);
                        setShowAddAcademy(true);
                        setNewAcademyName(institution.trim());
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-xs font-bold text-brand hover:bg-brand/10 border-t border-border/60"
                    >
                      <Icon icon="solar:add-circle-bold" width="15" />
                      <span>
                        + Not listed? Add {institution.trim() ? `"${institution.trim()}"` : 'Film Academy'}
                      </span>
                    </button>
                  </div>
                )}

                {dropdownOpen && entryType === 'university' && !manualUniversity && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-xl border border-border bg-surface-elevated shadow-2xl py-1">
                    {universitySuggestions.map((uni) => (
                      <button
                        key={uni}
                        type="button"
                        onClick={() => {
                          setInstitution(uni);
                          setDropdownOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-text-primary hover:bg-brand/10"
                      >
                        {uni}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownOpen(false);
                        setManualUniversity(true);
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-xs font-bold text-brand hover:bg-brand/10 border-t border-border/60"
                    >
                      <Icon icon="solar:add-circle-bold" width="15" />
                      <span>+ Not listed? Enter school manually</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <label>
            <span className="text-xs font-bold text-text-primary">
              {entryType === 'apprenticeship' ? 'Craft / Apprenticeship Focus' : 'Degree, Course or Cohort'}
            </span>
            <input
              type="text"
              value={program}
              onChange={(e) => setProgram(e.target.value)}
              placeholder={
                entryType === 'university'
                  ? 'e.g. B.A. Theatre Arts'
                  : entryType === 'apprenticeship'
                    ? 'e.g. Yoruba Theatre & Screen Acting'
                    : 'e.g. Screen Acting / Directing Track'
              }
              className={fieldCls}
            />
          </label>

          <label>
            <span className="text-xs font-bold text-text-primary">Year / Period (optional)</span>
            <input
              type="text"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="e.g. 2022 or 2019–2023"
              className={fieldCls}
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-text-muted">Click Add to attach each entry to your profile.</span>
          <button
            type="button"
            onClick={handleAddEntry}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand/10 px-3.5 py-2 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
          >
            <Icon icon="solar:add-circle-bold" width="15" />
            <span>Add to Profile</span>
          </button>
        </div>
      </div>
    </div>
  );
}
