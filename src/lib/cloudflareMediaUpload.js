import { authHeaders } from './apiAuth';
import { reencodeToWebp, validateImage } from './imageUpload';

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)$/i;
const IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_VIDEO_BYTES = 150 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function inferMimeType(file) {
  const rawType = String(file?.type || '').toLowerCase();
  if (rawType) return rawType;
  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mp4') || name.endsWith('.m4v')) return 'video/mp4';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function putFileWithProgress(uploadUrl, bodyBlob, mimeType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.min(99, Math.max(1, Math.round((event.loaded / event.total) * 100)));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network/CORS error while uploading directly to Cloudflare R2'));
    xhr.send(bodyBlob);
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file for upload.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Upload an image (compressed WebP/JPEG/PNG/GIF) or video (MP4/WebM/MOV showreel)
 * to Cloudflare R2 and return `{ url, key, mediaType }`.
 */
export async function uploadMediaFileToCloudflare(
  file,
  { scope = 'general', accept = 'image', onProgress } = {},
) {
  if (!file) throw new Error('Please select a file to upload.');

  const detectedMime = inferMimeType(file);
  const isVideo = VIDEO_MIMES.has(detectedMime) || (!IMAGE_MIMES.has(detectedMime) && VIDEO_EXT_RE.test(file.name || ''));
  const isImage = !isVideo && IMAGE_MIMES.has(detectedMime);

  if (accept === 'image' && !isImage) {
    throw new Error('Please choose a JPEG, PNG, WebP, or GIF image.');
  }
  if (accept === 'video' && !isVideo) {
    throw new Error('Please choose an MP4, MOV, or WebM video file.');
  }
  if (!isImage && !isVideo) {
    throw new Error('Unsupported file format.');
  }

  let uploadBlob = file;
  let finalMime = detectedMime;
  let finalName = file.name || (isVideo ? 'video.mp4' : 'image.webp');

  if (isImage) {
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error('Image size must be under 20 MB.');
    }
    if (['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(detectedMime)) {
      const validationErr = await validateImage(file);
      if (validationErr) throw new Error(validationErr);
      uploadBlob = await reencodeToWebp(file, 3.8 * 1024 * 1024);
      finalMime = 'image/webp';
      finalName = `${(file.name || 'image').replace(/\.[^.]+$/, '')}.webp`;
    }
  } else if (file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video size must be under 150 MB.');
  }

  const headers = await authHeaders({ 'Content-Type': 'application/json' });
  if (!headers.Authorization) {
    throw new Error('Please sign in first to upload files.');
  }

  if (typeof onProgress === 'function') onProgress(5);

  const presignRes = await fetch('/api/media?op=r2-presign', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      scope,
      fileName: finalName,
      mimeType: finalMime,
      fileSize: uploadBlob.size,
    }),
  });
  const presignJson = await presignRes.json().catch(() => ({}));

  if (presignRes.ok && presignJson.uploadUrl && presignJson.publicUrl) {
    try {
      await putFileWithProgress(presignJson.uploadUrl, uploadBlob, finalMime, onProgress);
      return {
        url: presignJson.publicUrl,
        key: presignJson.key,
        mediaType: isVideo ? 'video' : 'image',
      };
    } catch (directErr) {
      if (isVideo) {
        throw new Error(
          directErr?.message || 'Could not upload video directly to Cloudflare R2. Please try again.',
        );
      }
      // For images, fall through to same-origin server upload into R2.
    }
  } else if (isVideo) {
    throw new Error(presignJson.error || 'Could not prepare Cloudflare video upload.');
  }

  if (typeof onProgress === 'function') onProgress(45);
  const dataBase64 = await blobToBase64(uploadBlob);
  const fallbackRes = await fetch('/api/media?op=r2-upload', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      scope,
      fileName: finalName,
      mimeType: finalMime,
      dataBase64,
    }),
  });
  const fallbackJson = await fallbackRes.json().catch(() => ({}));
  if (!fallbackRes.ok || !fallbackJson.publicUrl) {
    throw new Error(fallbackJson.error || 'Upload to Cloudflare R2 failed. Please try again.');
  }
  if (typeof onProgress === 'function') onProgress(100);

  return {
    url: fallbackJson.publicUrl,
    key: fallbackJson.key,
    mediaType: 'image',
  };
}
