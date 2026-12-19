import React, { useState, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import {
  COMMERCIAL_MEDIA_TYPES,
  createPersonCommercial,
  updatePersonCommercial,
  deriveCommercialThumbnail,
} from '../../lib/commercials';
import { uploadMediaFileToCloudflare } from '../../lib/cloudflareMediaUpload';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

export default function CommercialWorkModal({
  isOpen,
  onClose,
  personId,
  userId,
  initialEntry = null,
  onSaved,
}) {
  useBodyScrollLock(isOpen);
  const [form, setForm] = useState({
    brand: '',
    title: '',
    role: '',
    year: String(new Date().getFullYear()),
    agency_or_production: '',
    media_type: 'video',
    media_url: '',
    thumbnail_url: '',
    description: '',
    is_featured: false,
  });
  const [saving, setSaving] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialEntry) {
      setForm({
        brand: initialEntry.brand || '',
        title: initialEntry.title || '',
        role: initialEntry.role || '',
        year: initialEntry.year ? String(initialEntry.year) : '',
        agency_or_production: initialEntry.agency_or_production || '',
        media_type: initialEntry.media_type || 'video',
        media_url: initialEntry.media_url || '',
        thumbnail_url: initialEntry.thumbnail_url || '',
        description: initialEntry.description || '',
        is_featured: Boolean(initialEntry.is_featured),
      });
    } else {
      setForm({
        brand: '',
        title: '',
        role: '',
        year: String(new Date().getFullYear()),
        agency_or_production: '',
        media_type: 'video',
        media_url: '',
        thumbnail_url: '',
        description: '',
        is_featured: false,
      });
    }
  }, [isOpen, initialEntry]);

  if (!isOpen) return null;

  const previewThumb = deriveCommercialThumbnail(form.media_url, form.thumbnail_url);

  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    try {
      const uploaded = await uploadMediaFileToCloudflare(file, { folder: 'commercials' });
      const url = typeof uploaded === 'string' ? uploaded : uploaded?.url;
      if (!url) throw new Error('Upload succeeded without returning a URL');
      setForm((prev) => ({ ...prev, media_url: url }));
      toast.success('Commercial clip uploaded');
    } catch (err) {
      toast.error(err?.message || 'Could not upload video clip');
    } finally {
      setUploadingVideo(false);
      e.target.value = '';
    }
  };

  const handleThumbUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingThumb(true);
    try {
      const uploaded = await uploadMediaFileToCloudflare(file, { folder: 'commercials/thumbs' });
      const url = typeof uploaded === 'string' ? uploaded : uploaded?.url;
      if (!url) throw new Error('Upload succeeded without returning a URL');
      setForm((prev) => ({ ...prev, thumbnail_url: url }));
      toast.success('Thumbnail uploaded');
    } catch (err) {
      toast.error(err?.message || 'Could not upload thumbnail');
    } finally {
      setUploadingThumb(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.brand.trim() || !form.title.trim() || !form.role.trim()) {
      toast.error('Please enter brand name, campaign title, and your role.');
      return;
    }

    setSaving(true);
    try {
      if (initialEntry?.id) {
        const updated = await updatePersonCommercial(initialEntry.id, form);
        toast.success('Commercial credit updated');
        onSaved?.(updated, 'update');
      } else {
        const created = await createPersonCommercial({
          ...form,
          person_id: personId,
          user_id: userId,
        });
        toast.success('Commercial added to your profile!');
        onSaved?.(created, 'create');
      }
      onClose?.();
    } catch (err) {
      toast.error(err?.message || 'Could not save commercial credit');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-brand">
              Commercials & Brand Work
            </p>
            <h2 className="text-lg font-black text-text-primary">
              {initialEntry ? 'Edit Commercial Credit' : 'Add Commercial / Brand Campaign'}
            </h2>
            <p className="mt-1 text-xs text-text-muted">
              Showcase TVCs, digital campaigns, voiceovers, print, or billboard work — kept cleanly separate from your filmography.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-2 hover:text-text-primary"
            aria-label="Close"
          >
            <Icon icon="solar:close-circle-linear" width="22" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-text-muted">Brand *</label>
              <input
                type="text"
                required
                placeholder="e.g. Moniepoint"
                value={form.brand}
                onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-text-muted">Campaign Title *</label>
              <input
                type="text"
                required
                placeholder="e.g. Business Banking TVC"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-text-muted">Your Role *</label>
              <input
                type="text"
                required
                placeholder="e.g. Lead Actor"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-text-muted">Format</label>
              <select
                value={form.media_type}
                onChange={(e) => setForm((p) => ({ ...p, media_type: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
              >
                {COMMERCIAL_MEDIA_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-text-muted">Year</label>
              <input
                type="number"
                min="1990"
                max="2030"
                placeholder="2026"
                value={form.year}
                onChange={(e) => setForm((p) => ({ ...p, year: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-text-muted">
              Agency / Production Company (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. X3M Ideas, Noah's Ark, Dentsu"
              value={form.agency_or_production}
              onChange={(e) => setForm((p) => ({ ...p, agency_or_production: e.target.value }))}
              className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-[11px] font-bold text-text-muted">
                Video / Campaign Link (YouTube, Vimeo, Reels, or MP4)
              </label>
              <label className="cursor-pointer text-[11px] font-bold text-brand hover:underline">
                {uploadingVideo ? 'Uploading…' : 'Upload Clip'}
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={handleVideoUpload}
                  disabled={uploadingVideo}
                />
              </label>
            </div>
            <input
              type="url"
              placeholder="https://youtube.com/watch?v=..."
              value={form.media_url}
              onChange={(e) => setForm((p) => ({ ...p, media_url: e.target.value }))}
              className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-[11px] font-bold text-text-muted">
                Thumbnail Image (auto-filled for YouTube)
              </label>
              <label className="cursor-pointer text-[11px] font-bold text-brand hover:underline">
                {uploadingThumb ? 'Uploading…' : 'Upload Image'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleThumbUpload}
                  disabled={uploadingThumb}
                />
              </label>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="url"
                placeholder="Optional custom image URL"
                value={form.thumbnail_url}
                onChange={(e) => setForm((p) => ({ ...p, thumbnail_url: e.target.value }))}
                className="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
              />
              {previewThumb && (
                <img
                  src={previewThumb}
                  alt="Preview"
                  className="h-10 w-16 shrink-0 rounded-lg border border-border object-cover"
                />
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-text-muted">Notes (optional)</label>
            <textarea
              rows={2}
              placeholder="Brief note about the spot, campaign reach, or character..."
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-text-primary">
            <input
              type="checkbox"
              checked={form.is_featured}
              onChange={(e) => setForm((p) => ({ ...p, is_featured: e.target.checked }))}
              className="h-4 w-4 rounded border-border accent-brand"
            />
            Pin as Featured Brand Work on my profile
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-text-muted hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingVideo || uploadingThumb}
              className="rounded-xl bg-brand px-5 py-2 text-xs font-black uppercase tracking-wider text-black hover:brightness-110 disabled:opacity-50"
            >
              {saving ? 'Saving…' : initialEntry ? 'Save Changes' : 'Add to Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
