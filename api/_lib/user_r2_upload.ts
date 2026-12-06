import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { handleCors } from './cors.js';
import { createR2UploadUrl, uploadToR2 } from './r2.js';
import { requireRequestQuota } from './request_quota.js';
import { supabase } from './supabase.js';

const IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

const VIDEO_MIMES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_BASE64_BYTES = 4.5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 150 * 1024 * 1024;

function sanitizeSlug(raw: unknown, fallback: string, maxLen = 48): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

function parseBody(req: VercelRequest): Record<string, any> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

async function resolveAuthenticatedUser(req: VercelRequest, res: VercelResponse) {
  const token = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) {
    res.status(401).json({ error: 'Please sign in to upload files.' });
    return null;
  }
  const { data: auth, error } = await supabase.auth.getUser(token);
  if (error || !auth?.user) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return null;
  }
  return auth.user;
}

/**
 * Handles authenticated user uploads directly to Cloudflare R2 (`?op=r2-presign` for
 * images & videos up to 150 MB, and `?op=r2-upload` as a same-origin image fallback).
 */
export async function handleUserR2Upload(
  req: VercelRequest,
  res: VercelResponse,
  op: 'r2-presign' | 'r2-upload',
) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await resolveAuthenticatedUser(req, res);
  if (!user) return;

  if (!(await requireRequestQuota(req, res, 'user-media-upload', user.id))) return;

  const body = parseBody(req);
  const scope = sanitizeSlug(body.scope, 'general', 32);
  const fileName = String(body.fileName || 'upload').trim();
  const baseName = sanitizeSlug(fileName.replace(/\.[^.]+$/, ''), 'media', 48);
  const mimeType = String(body.mimeType || 'image/jpeg').trim().toLowerCase();

  try {
    if (op === 'r2-presign') {
      const imageExt = IMAGE_MIMES[mimeType];
      const videoExt = VIDEO_MIMES[mimeType];
      const ext = imageExt || videoExt;
      if (!ext) {
        return res.status(400).json({
          error: 'Unsupported file format. Use JPEG, PNG, WebP, GIF, AVIF, MP4, WebM, or MOV.',
        });
      }

      const fileSize = Number(body.fileSize);
      const maxAllowed = videoExt ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (Number.isFinite(fileSize) && (fileSize <= 0 || fileSize > maxAllowed)) {
        const mb = Math.round(maxAllowed / (1024 * 1024));
        return res.status(400).json({ error: `File must be under ${mb} MB.` });
      }

      const kindFolder = videoExt ? 'videos' : 'images';
      const key = `media/uploads/${scope}/${kindFolder}/${user.id}/${Date.now()}-${randomUUID().slice(0, 8)}-${baseName}.${ext}`;
      const signed = await createR2UploadUrl(key, mimeType);
      return res.status(200).json({ ok: true, ...signed });
    }

    // Same-origin fallback for images when browser direct PUT hits CORS
    const imageExt = IMAGE_MIMES[mimeType];
    if (!imageExt) {
      return res.status(400).json({ error: 'Server upload fallback supports images only (up to 4.5 MB).' });
    }

    const rawBase64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/i, '').trim();
    if (!rawBase64) {
      return res.status(400).json({ error: 'Missing image payload (dataBase64).' });
    }

    let buffer: any = Buffer.from(rawBase64, 'base64');
    if (!buffer.length || buffer.length > MAX_BASE64_BYTES) {
      return res.status(400).json({ error: 'Image payload must be non-empty and under 4.5 MB.' });
    }

    let finalMime = mimeType;
    let finalExt = imageExt;
    if (['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mimeType)) {
      try {
        buffer = await sharp(buffer, { limitInputPixels: 40000000 })
          .rotate()
          .webp({ quality: 88 })
          .toBuffer();
        finalMime = 'image/webp';
        finalExt = 'webp';
      } catch {
        return res.status(400).json({ error: 'Uploaded file is not a valid image.' });
      }
    }

    const key = `media/uploads/${scope}/images/${user.id}/${Date.now()}-${randomUUID().slice(0, 8)}-${baseName}.${finalExt}`;
    const uploaded = await uploadToR2(key, buffer, finalMime);
    return res.status(200).json({ ok: true, publicUrl: uploaded.url, key: uploaded.key });
  } catch (err: any) {
    console.error(`[user-r2-upload:${op}]`, err);
    return res.status(500).json({ error: err?.message || 'Unable to upload file to Cloudflare R2.' });
  }
}
