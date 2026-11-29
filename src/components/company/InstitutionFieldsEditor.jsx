import React, { useState } from 'react';
import { Icon } from '@iconify/react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';

const FACULTY_ICONS = [
  { value: 'solar:clapperboard-play-bold', label: 'Directing / Film' },
  { value: 'solar:masks-bold', label: 'Acting / Performance' },
  { value: 'solar:videocamera-record-bold', label: 'Cinematography / Camera' },
  { value: 'solar:document-text-bold', label: 'Screenwriting' },
  { value: 'solar:soundwave-bold', label: 'Sound / Audio' },
  { value: 'solar:magic-stick-3-bold', label: 'VFX / Animation' },
  { value: 'solar:clipboard-list-bold', label: 'Production Management' },
  { value: 'solar:user-speak-bold', label: 'Casting / Audition' },
  { value: 'solar:diploma-bold', label: 'General Faculty' },
];

/**
 * Shared Institution / Academy Details, Prospectus PDF, Dynamic Faculties & Accreditations Editor.
 * Used in both AdminCompanies.jsx and CompanyDashboard.jsx so admins and institution reps edit the exact same fields.
 */
export default function InstitutionFieldsEditor({ value, onChange }) {
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const faculties = Array.isArray(value.faculties) ? value.faculties : [];
  const accreditations = Array.isArray(value.accreditations) ? value.accreditations : [];

  const updateField = (key, val) => {
    onChange({ ...value, [key]: val });
  };

  const handleProspectusUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      toast.error('Prospectus PDF must be under 20MB');
      return;
    }
    setUploadingPdf(true);
    const toastId = toast.loading('Uploading prospectus PDF...');
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
      const path = `prospectus/${Date.now()}-${safeName}`;
      const { error } = await supabase.storage.from('film-images').upload(path, file, {
        contentType: file.type || 'application/pdf',
        upsert: true,
      });
      if (error) throw error;
      const { data } = supabase.storage.from('film-images').getPublicUrl(path);
      updateField('prospectus_url', data.publicUrl);
      toast.success('Prospectus PDF uploaded!', { id: toastId });
    } catch (err) {
      console.error('Prospectus upload error:', err);
      toast.error(err.message || 'Could not upload PDF', { id: toastId });
    } finally {
      setUploadingPdf(false);
      e.target.value = '';
    }
  };

  const addFaculty = () => {
    updateField('faculties', [
      ...faculties,
      { title: '', badge: '', desc: '', icon: 'solar:clapperboard-play-bold' },
    ]);
  };

  const updateFaculty = (idx, key, val) => {
    const next = faculties.map((item, i) => (i === idx ? { ...item, [key]: val } : item));
    updateField('faculties', next);
  };

  const removeFaculty = (idx) => {
    updateField('faculties', faculties.filter((_, i) => i !== idx));
  };

  const addAccreditation = () => {
    updateField('accreditations', [
      ...accreditations,
      { partner: '', scope: '', status: '', year: '' },
    ]);
  };

  const updateAccreditation = (idx, key, val) => {
    const next = accreditations.map((item, i) => (i === idx ? { ...item, [key]: val } : item));
    updateField('accreditations', next);
  };

  const removeAccreditation = (idx) => {
    updateField('accreditations', accreditations.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-5 pt-4 border-t border-border">
      <div>
        <h4 className="text-xs font-black uppercase tracking-wider text-brand">
          Institution / Academy Details
        </h4>
        <p className="text-[11px] text-text-muted mt-0.5">
          Leave any field blank if unknown — MuviDB never displays assumed or synthetic figures.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1">Leadership / Founder Name</label>
          <input
            type="text"
            value={value.founder_name || ''}
            onChange={(e) => updateField('founder_name', e.target.value)}
            placeholder="e.g. Kunle Afolayan"
            className="w-full bg-bg border border-border text-text-primary rounded-lg px-3 py-2 text-xs focus:border-brand focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1">Primary Affiliation / Sister Studio</label>
          <input
            type="text"
            value={value.affiliated_studio || ''}
            onChange={(e) => updateField('affiliated_studio', e.target.value)}
            placeholder="e.g. KAP Motion Pictures"
            className="w-full bg-bg border border-border text-text-primary rounded-lg px-3 py-2 text-xs focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1">Verified Alumni Network</label>
          <input
            type="text"
            value={value.alumni_count || ''}
            onChange={(e) => updateField('alumni_count', e.target.value)}
            placeholder="e.g. 420+ Graduates (leave blank if unknown)"
            className="w-full bg-bg border border-border text-text-primary rounded-lg px-3 py-2 text-xs focus:border-brand focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1">Verified Commercial Slate</label>
          <input
            type="text"
            value={value.alumni_box_office || ''}
            onChange={(e) => updateField('alumni_box_office', e.target.value)}
            placeholder="e.g. ₦850M Tracked Gross (leave blank if unknown)"
            className="w-full bg-bg border border-border text-text-primary rounded-lg px-3 py-2 text-xs focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-text-muted mb-1">Campus &amp; Delivery Format Note</label>
        <input
          type="text"
          value={value.campus_note || ''}
          onChange={(e) => updateField('campus_note', e.target.value)}
          placeholder="e.g. Victoria Island Studio Campus • Hybrid & On-Site"
          className="w-full bg-bg border border-border text-text-primary rounded-lg px-3 py-2 text-xs focus:border-brand focus:outline-none"
        />
      </div>

      {/* Prospectus PDF URL + Upload */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-xs font-medium text-text-muted">Prospectus PDF (URL or Upload)</label>
          <label className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline cursor-pointer">
            <Icon icon="solar:upload-minimalistic-bold" className="w-3.5 h-3.5" />
            <span>{uploadingPdf ? 'Uploading...' : 'Upload PDF'}</span>
            <input
              type="file"
              accept="application/pdf"
              disabled={uploadingPdf}
              onChange={handleProspectusUpload}
              className="hidden"
            />
          </label>
        </div>
        <input
          type="url"
          value={value.prospectus_url || ''}
          onChange={(e) => updateField('prospectus_url', e.target.value)}
          placeholder="https://.../prospectus.pdf"
          className="w-full bg-bg border border-border text-text-primary rounded-lg px-3 py-2 text-xs focus:border-brand focus:outline-none"
        />
      </div>

      {/* Academic Faculties & Studios (Dynamic List) */}
      <div className="space-y-2.5 pt-2 border-t border-border/60">
        <div className="flex items-center justify-between">
          <div>
            <label className="block text-xs font-bold text-text-primary">
              Academic Faculties &amp; Studios ({faculties.length})
            </label>
            <p className="text-[11px] text-text-muted">Add as many departments or studio labs as this institution offers.</p>
          </div>
          <button
            type="button"
            onClick={addFaculty}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand/15 text-brand hover:bg-brand/25 text-[11px] font-bold transition-colors cursor-pointer"
          >
            <Icon icon="solar:add-circle-bold" className="w-3.5 h-3.5" />
            <span>Add Faculty</span>
          </button>
        </div>

        {faculties.map((fac, idx) => (
          <div key={idx} className="p-3 rounded-xl border border-border bg-surface-2/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                Faculty #{idx + 1}
              </span>
              <button
                type="button"
                onClick={() => removeFaculty(idx)}
                className="text-red-400 hover:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon icon="solar:trash-bin-trash-linear" className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={fac.title || ''}
                onChange={(e) => updateFaculty(idx, 'title', e.target.value)}
                placeholder="Department Title *"
                className="sm:col-span-2 bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
              <input
                type="text"
                value={fac.badge || ''}
                onChange={(e) => updateFaculty(idx, 'badge', e.target.value)}
                placeholder="Lab / Tag (e.g. Studio Lab)"
                className="bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={fac.icon || 'solar:clapperboard-play-bold'}
                onChange={(e) => updateFaculty(idx, 'icon', e.target.value)}
                className="bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              >
                {FACULTY_ICONS.map((ic) => (
                  <option key={ic.value} value={ic.value}>{ic.label}</option>
                ))}
              </select>
              <input
                type="text"
                value={fac.desc || ''}
                onChange={(e) => updateFaculty(idx, 'desc', e.target.value)}
                placeholder="Short curriculum description..."
                className="sm:col-span-2 bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
            </div>
          </div>
        ))}
      </div>

      {/* Accreditations & Studio Alliances (Dynamic List) */}
      <div className="space-y-2.5 pt-2 border-t border-border/60">
        <div className="flex items-center justify-between">
          <div>
            <label className="block text-xs font-bold text-text-primary">
              Accreditations &amp; Studio Alliances ({accreditations.length})
            </label>
            <p className="text-[11px] text-text-muted">Official guild endorsements, university partners, or studio alliances.</p>
          </div>
          <button
            type="button"
            onClick={addAccreditation}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand/15 text-brand hover:bg-brand/25 text-[11px] font-bold transition-colors cursor-pointer"
          >
            <Icon icon="solar:add-circle-bold" className="w-3.5 h-3.5" />
            <span>Add Partner</span>
          </button>
        </div>

        {accreditations.map((acc, idx) => (
          <div key={idx} className="p-3 rounded-xl border border-border bg-surface-2/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                Alliance #{idx + 1}
              </span>
              <button
                type="button"
                onClick={() => removeAccreditation(idx)}
                className="text-red-400 hover:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon icon="solar:trash-bin-trash-linear" className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={acc.partner || ''}
                onChange={(e) => updateAccreditation(idx, 'partner', e.target.value)}
                placeholder="Partner / Guild Name *"
                className="bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
              <input
                type="text"
                value={acc.status || ''}
                onChange={(e) => updateAccreditation(idx, 'status', e.target.value)}
                placeholder="Status (e.g. Active Affiliation)"
                className="bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={acc.scope || ''}
                onChange={(e) => updateAccreditation(idx, 'scope', e.target.value)}
                placeholder="Scope / Program details"
                className="sm:col-span-2 bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
              <input
                type="text"
                value={acc.year || ''}
                onChange={(e) => updateAccreditation(idx, 'year', e.target.value)}
                placeholder="Years (e.g. 2022 – Present)"
                className="bg-bg border border-border text-text-primary rounded-lg px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
