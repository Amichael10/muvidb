import { savePersonMedia } from '../../lib/personMedia';
import { uploadMediaFileToCloudflare } from '../../lib/cloudflareMediaUpload';
import { useState, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

const VIDEO_CATEGORIES = [
  { id: 'showreel', label: 'Official Showreel / Acting Reel', desc: 'Curated montage showcasing your best performances' },
  { id: 'monologue', label: 'Dramatic Monologue', desc: 'Solo audition monologue or dramatic character reading' },
  { id: 'scene_clip', label: 'Film / TV Scene Clip', desc: 'Standout scene from a specific movie or series' },
  { id: 'interview', label: 'Interview & Press', desc: 'Media feature, red carpet interview, or podcast appearance' },
  { id: 'audition', label: 'Audition Tape / Self-Tape', desc: 'Unlisted or public casting self-tape' }
];

export default function VideoUploadModal({ person, credits = [], onClose, onSaved }) {
  useBodyScrollLock(true);
  const [sourceType, setSourceType] = useState('url'); // 'url' | 'upload'
  const [videoUrl, setVideoUrl] = useState('');
  const [file, setFile] = useState(null);
  const [category, setCategory] = useState('showreel');
  const [title, setTitle] = useState('');
  const [characterName, setCharacterName] = useState('');
  const [taggedFilmId, setTaggedFilmId] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [isFeatured, setIsFeatured] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Extract YouTube or Vimeo ID
  const parseVideoEmbed = (url) => {
    if (!url) return null;
    const ytMatch = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i);
    if (ytMatch && ytMatch[1]) {
      return {
        provider: 'youtube',
        id: ytMatch[1],
        url: `https://www.youtube.com/watch?v=${ytMatch[1]}`,
        thumbnail: `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`
      };
    }
    const vimeoMatch = url.match(/(?:vimeo\.com\/)(\d+)/i);
    if (vimeoMatch && vimeoMatch[1]) {
      return {
        provider: 'vimeo',
        id: vimeoMatch[1],
        url: `https://vimeo.com/${vimeoMatch[1]}`,
        thumbnail: 'https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?auto=format&fit=crop&w=800&q=80'
      };
    }
    return {
      provider: 'direct',
      id: null,
      url,
      thumbnail: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=800&q=80'
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (sourceType === 'url' && !videoUrl.trim()) {
      toast.error('Please enter a YouTube or Vimeo link');
      return;
    }

    if (sourceType === 'upload' && !file) {
      toast.error('Please select a video file (MP4, MOV)');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      const parsed = sourceType === 'upload' ? null : parseVideoEmbed(videoUrl);
      let finalUrl = parsed?.url;
      if (sourceType === 'upload') {
        const uploaded = await uploadMediaFileToCloudflare(file, {
          scope: 'showreels',
          accept: 'video',
          onProgress: setUploadProgress,
        });
        finalUrl = uploaded.url;
      }
      if (!finalUrl) throw new Error('Please provide a video file or link.');
      const selectedCredit = credits.find(c => c.film_id === taggedFilmId || c.films?.id === taggedFilmId);
      await savePersonMedia({ person_id: person.id, media_type: 'video', category,
        title: title || `${person.name} - ${category}`, url: finalUrl,
        thumbnail_url: parsed?.thumbnail || null, embed_provider: parsed?.provider || 'direct', embed_id: parsed?.id || null,
        film_id: taggedFilmId || null, character_name: characterName || selectedCredit?.character_name || null,
        year: Number(year), is_primary: isFeatured });
      toast.success('Video / showreel published to your profile!');
      onSaved?.();
      onClose();
    } catch (err) {
      console.error('Video upload error:', err);
      toast.error(err.message || 'Failed to save video. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-lenis-prevent="true"
      style={{ overscrollBehavior: 'contain' }}
      className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-black/85 p-3 backdrop-blur-md overscroll-contain sm:items-center sm:p-5"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="relative my-auto flex max-h-[calc(100vh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl sm:max-h-[88vh] sm:rounded-3xl">
        {/* Pinned Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface px-5 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand sm:h-10 sm:w-10">
              <Icon icon="solar:videocamera-record-bold" width="20" />
            </span>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[.25em] text-brand">Reels & Performance Hub</p>
              <h2 className="text-base font-black text-text-primary sm:text-lg">Add Showreel or Performance Video</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-text-muted transition hover:bg-surface-2 hover:text-text-primary"
          >
            <Icon icon="solar:close-circle-linear" width="20" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {/* Source Toggle */}
            <div className="flex rounded-xl border border-border bg-surface-2/60 p-1 sm:rounded-2xl sm:p-1.5">
              <button
                type="button"
                onClick={() => setSourceType('url')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-black transition sm:rounded-xl sm:py-2.5 ${
                  sourceType === 'url' ? 'bg-brand text-white shadow-lg shadow-brand/15' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Icon icon="logos:youtube-icon" width="16" /> Link YouTube / Vimeo
              </button>
              <button
                type="button"
                onClick={() => setSourceType('upload')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-black transition sm:rounded-xl sm:py-2.5 ${
                  sourceType === 'upload' ? 'bg-brand text-white shadow-lg shadow-brand/15' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Icon icon="solar:cloud-upload-bold" width="16" /> Upload MP4 / MOV File
              </button>
            </div>

            {sourceType === 'url' ? (
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                  YouTube or Vimeo URL
                </label>
                <div className="relative mt-1">
                  <input
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    className="w-full rounded-xl border border-border bg-surface-2 py-2 pl-3.5 pr-9 text-xs font-bold text-text-primary outline-none focus:border-brand"
                  />
                  <Icon icon="solar:link-bold" width="15" className="absolute right-3 top-2.5 text-text-muted" />
                </div>
              </div>
            ) : (
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                  Video File (MP4, MOV, WebM up to 150MB · Saved on Cloudflare)
                </label>
                <input
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="mt-1 w-full rounded-xl border border-border bg-surface-2 p-2.5 text-xs font-bold text-text-primary file:mr-3 file:rounded-lg file:border-0 file:bg-brand/15 file:px-2.5 file:py-1 file:text-xs file:font-black file:text-brand"
                />
                {uploading && uploadProgress > 0 && (
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-between text-[10px] font-bold text-brand">
                      <span>Uploading showreel to Cloudflare R2...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full bg-brand transition-all duration-150" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Category */}
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                Performance Category
              </label>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {VIDEO_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                      category === cat.id
                        ? 'border-brand bg-brand/10 text-text-primary'
                        : 'border-border bg-surface-2/60 text-text-muted hover:border-border'
                    }`}
                  >
                    <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${
                      category === cat.id ? 'border-brand bg-brand text-white' : 'border-border'
                    }`}>
                      {category === cat.id && <Icon icon="solar:check-bold" width="10" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-black truncate ${category === cat.id ? 'text-brand' : 'text-text-primary'}`}>
                        {cat.label}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[9px] leading-tight text-text-muted">{cat.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Title */}
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                Video Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. 2026 Dramatic Acting Reel or Monologue from Oloibiri"
                className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
              />
            </div>

            {/* Tag to Movie & Character */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                  Tag to Credited Movie (Optional)
                </label>
                <select
                  value={taggedFilmId}
                  onChange={(e) => setTaggedFilmId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                >
                  <option value="">-- None / Standalone Showreel --</option>
                  {credits.map((c) => (
                    <option key={c.id} value={c.film_id || c.films?.id}>
                      {c.films?.title || 'Untitled Film'} ({c.films?.year || 'N/A'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                  Character Portrayed (Optional)
                </label>
                <input
                  type="text"
                  value={characterName}
                  onChange={(e) => setCharacterName(e.target.value)}
                  placeholder="e.g. Lead as Dr. Kemi"
                  className="mt-1 w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-bold text-text-primary outline-none focus:border-brand"
                />
              </div>
            </div>

            {/* Pin as Main Featured Reel */}
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-surface-2/60 p-3 transition hover:border-brand/40">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-red-500/10 text-red-400">
                  <Icon icon="solar:play-circle-bold" width="16" />
                </span>
                <div>
                  <p className="text-xs font-black text-text-primary">Pin as Headline Showreel</p>
                  <p className="text-[10px] text-text-muted">Autoplays or features first on your profile for casting directors</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="h-4 w-4 accent-brand"
              />
            </label>
          </div>

          {/* Pinned Footer Actions */}
          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-surface px-5 py-3 sm:px-6 sm:py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-xs font-black text-text-muted transition hover:bg-surface-2 hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-xs font-black text-white shadow-lg shadow-brand/20 transition hover:bg-brand/90 disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Icon icon="solar:spinner-linear" className="animate-spin" width="16" />
                  Saving Video...
                </>
              ) : (
                <>
                  <Icon icon="solar:check-circle-bold" width="16" />
                  Save Performance Reel
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
