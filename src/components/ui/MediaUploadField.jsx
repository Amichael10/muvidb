import { useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'react-hot-toast';
import { uploadMediaFileToCloudflare } from '../../lib/cloudflareMediaUpload';

const DIRECT_VIDEO_RE = /\.(mp4|webm|mov|m4v)(\?.*)?$/i;

function isVideoValue(url = '') {
  const lower = String(url).trim().toLowerCase();
  return DIRECT_VIDEO_RE.test(lower) || lower.includes('/videos/');
}

function isEmbedVideoValue(url = '') {
  const lower = String(url).trim().toLowerCase();
  return lower.includes('youtube.com') || lower.includes('youtu.be') || lower.includes('vimeo.com');
}

/**
 * Reusable Media Input with built-in Upload (Cloudflare R2) OR Paste Link switch.
 */
export default function MediaUploadField({
  label,
  value = '',
  onChange,
  accept = 'image', // 'image' | 'video' | 'both'
  scope = 'general',
  placeholder,
  hint,
  previewVariant = 'square', // 'square' | 'portrait' | 'wide' | 'video'
  disabled = false,
  onUploadingChange,
}) {
  const [mode, setMode] = useState('upload');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const trimmedValue = String(value || '').trim();
  const isHostedCloudflare = trimmedValue.includes('.r2.dev') || trimmedValue.includes('cdn.muvidb.com') || trimmedValue.includes('/media/uploads/');

  const acceptAttr =
    accept === 'video'
      ? 'video/mp4,video/webm,video/quicktime'
      : accept === 'both'
        ? 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime'
        : 'image/jpeg,image/png,image/webp,image/gif';

  const defaultPlaceholder =
    placeholder ||
    (accept === 'video'
      ? 'https://youtube.com/watch?v=... or direct MP4 URL'
      : 'https://...');

  const handleFile = async (file) => {
    if (!file || disabled || uploading) return;
    setUploading(true);
    setProgress(8);
    onUploadingChange?.(true);
    try {
      const result = await uploadMediaFileToCloudflare(file, {
        scope,
        accept,
        onProgress: setProgress,
      });
      onChange?.(result.url);
      toast.success(result.mediaType === 'video' ? 'Video uploaded to Cloudflare!' : 'Image uploaded to Cloudflare!');
    } catch (err) {
      console.error('[MediaUploadField]', err);
      toast.error(err?.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      setProgress(0);
      onUploadingChange?.(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const renderPreview = () => {
    if (!trimmedValue) return null;

    if (previewVariant === 'video' || isVideoValue(trimmedValue)) {
      return (
        <div className="relative rounded-xl overflow-hidden border border-border bg-black">
          {isEmbedVideoValue(trimmedValue) ? (
            <div className="flex items-center gap-3 p-3 bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand/15 text-brand">
                <Icon icon="solar:videocamera-record-bold" width="20" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-text-primary">Linked Video / Showreel</p>
                <p className="truncate text-[11px] text-text-muted">{trimmedValue}</p>
              </div>
              <button
                type="button"
                onClick={() => onChange?.('')}
                className="text-xs font-bold text-rose-400 hover:underline px-2"
              >
                Remove
              </button>
            </div>
          ) : (
            <div className="space-y-2 p-2.5">
              <video
                src={trimmedValue}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-44 rounded-lg bg-black object-contain"
              />
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 truncate">
                  <Icon icon="solar:cloud-check-bold" width="14" />
                  <span>{isHostedCloudflare ? 'Saved on Cloudflare' : 'Video linked'}</span>
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[11px] font-bold text-brand hover:underline"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange?.('')}
                    className="text-[11px] font-bold text-rose-400 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    const thumbSizeClass =
      previewVariant === 'portrait'
        ? 'h-16 w-12 rounded-lg'
        : previewVariant === 'wide'
          ? 'h-14 w-24 rounded-lg'
          : 'h-14 w-14 rounded-xl';

    return (
      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/80 p-2.5">
        <img
          src={trimmedValue}
          alt={label || 'Uploaded media'}
          className={`${thumbSizeClass} shrink-0 border border-border bg-black/30 object-cover`}
        />
        <div className="min-w-0 flex-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-text-primary">
            <Icon
              icon={isHostedCloudflare ? 'solar:cloud-check-bold' : 'solar:link-circle-bold'}
              width="14"
              className={isHostedCloudflare ? 'text-emerald-400' : 'text-brand'}
            />
            <span>{isHostedCloudflare ? 'Saved on Cloudflare' : 'Image attached'}</span>
          </p>
          <p className="truncate text-[11px] text-text-muted">{trimmedValue}</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0 pr-1">
          {mode === 'upload' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || disabled}
              className="text-[11px] font-bold text-brand hover:underline"
            >
              Replace
            </button>
          )}
          <button
            type="button"
            onClick={() => onChange?.('')}
            disabled={uploading || disabled}
            className="text-[11px] font-bold text-rose-400 hover:underline"
          >
            Remove
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        {label && (
          <label className="text-xs font-bold text-text-primary">{label}</label>
        )}
        <div className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition cursor-pointer ${
              mode === 'upload'
                ? 'bg-brand text-black shadow-xs'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <Icon icon="solar:cloud-upload-bold" width="13" />
            <span>Upload</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('link')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition cursor-pointer ${
              mode === 'link'
                ? 'bg-brand text-black shadow-xs'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <Icon icon="solar:link-minimalistic-2-linear" width="13" />
            <span>Paste Link</span>
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={acceptAttr}
        disabled={uploading || disabled}
        onChange={(e) => handleFile(e.target.files?.[0])}
        className="hidden"
      />

      {mode === 'upload' ? (
        <div className="space-y-2">
          {trimmedValue ? (
            renderPreview()
          ) : (
            <button
              type="button"
              disabled={uploading || disabled}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const dropped = e.dataTransfer?.files?.[0];
                if (dropped) handleFile(dropped);
              }}
              className={`w-full rounded-xl border border-dashed px-4 py-4 text-center transition cursor-pointer flex flex-col items-center justify-center gap-1.5 ${
                dragOver
                  ? 'border-brand bg-brand/10'
                  : 'border-border bg-surface-2/60 hover:border-brand/50 hover:bg-surface-2'
              }`}
            >
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand/10 text-brand">
                <Icon
                  icon={uploading ? 'svg-spinners:ring-resize' : accept === 'video' ? 'solar:videocamera-add-bold' : 'solar:cloud-upload-bold'}
                  width="18"
                />
              </span>
              <span className="text-xs font-bold text-text-primary">
                {uploading
                  ? `Uploading to Cloudflare... ${progress}%`
                  : accept === 'video'
                    ? 'Click or drop MP4, MOV, or WebM video'
                    : accept === 'both'
                      ? 'Click or drop image or video file'
                      : 'Click or drag & drop image'}
              </span>
              <span className="text-[11px] text-text-muted">
                {accept === 'video'
                  ? 'Saved directly on Cloudflare R2 · Up to 150 MB'
                  : 'JPEG, PNG, WebP, GIF · Saved directly on Cloudflare'}
              </span>
              {uploading && (
                <div className="mt-1 h-1.5 w-44 overflow-hidden rounded-full bg-black/40">
                  <div
                    className="h-full bg-brand transition-all duration-150"
                    style={{ width: `${Math.max(8, progress)}%` }}
                  />
                </div>
              )}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <input
            type="url"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={defaultPlaceholder}
            className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
          />
          {trimmedValue && renderPreview()}
        </div>
      )}

      {hint && <p className="text-[11px] text-text-muted">{hint}</p>}
    </div>
  );
}
