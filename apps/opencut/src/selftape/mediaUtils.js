export const RESOLUTION_PRESETS = [
  { id: '4k', label: '4K', sub: '3840×2160', width: 3840, height: 2160, bitrate: 20_000_000 },
  { id: '1440p', label: '2K', sub: '2560×1440', width: 2560, height: 1440, bitrate: 12_000_000 },
  { id: '1080p', label: '1080p', sub: '1920×1080', width: 1920, height: 1080, bitrate: 8_000_000 },
  { id: '720p', label: '720p', sub: '1280×720', width: 1280, height: 720, bitrate: 4_500_000 },
];

export const ASPECT_PRESETS = [
  { id: '9:16', label: '9:16', name: 'Vertical / Reels', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', name: 'Landscape / Film', ratio: 16 / 9 },
  { id: '4:5', label: '4:5', name: 'Portrait Feed', ratio: 4 / 5 },
];

export const RING_LIGHT_PRESETS = [
  { id: 'off', label: 'Off' },
  { id: 'ring', label: 'Ring Light' },
  { id: 'softbox', label: 'Softbox Glow' },
  { id: 'rim', label: 'Studio Rim' },
];

export const LIGHT_TEMP_PRESETS = [
  { id: 'warm', label: 'Warm', kelvin: 3200, swatch: '#ffdfb8' },
  { id: 'natural', label: 'Natural', kelvin: 4300, swatch: '#fff5e6' },
  { id: 'daylight', label: 'Daylight', kelvin: 5600, swatch: '#f5f9ff' },
];

/** Compute a flattering skin-tone RGB color from Kelvin temperature (2700K warm → 6800K clean daylight, never blue-tinted) */
export function kelvinToRgb(k) {
  const t = Math.max(0, Math.min(1, (k - 2700) / (6800 - 2700)));
  // Interpolate Warm (#ffd2a1) → Natural (#fff7ea) → Clean Daylight (#f5f9ff)
  if (t < 0.5) {
    const p = t * 2;
    const r = 255;
    const g = Math.round(210 + (247 - 210) * p);
    const b = Math.round(161 + (234 - 161) * p);
    return { r, g, b, css: `rgb(${r}, ${g}, ${b})` };
  }
  const p = (t - 0.5) * 2;
  const r = Math.round(255 + (245 - 255) * p);
  const g = Math.round(247 + (249 - 247) * p);
  const b = Math.round(234 + (255 - 234) * p);
  return { r, g, b, css: `rgb(${r}, ${g}, ${b})` };
}

/** Pick best MediaRecorder MIME type supported by this browser (mp4 on Safari iOS, vp9/webm on Chrome/Edge) */
export function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return { mimeType: '', ext: 'webm' };
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // ignore
    }
  }
  return { mimeType: '', ext: 'webm' };
}

/** Get target recording pixel dimensions matching selected resolution + aspect */
export function getTargetDimensions(resId, aspectId) {
  const res = RESOLUTION_PRESETS.find((r) => r.id === resId) || RESOLUTION_PRESETS[2];
  const longSide = res.width; // 3840 / 2560 / 1920 / 1280
  if (aspectId === '16:9') return { width: longSide, height: Math.round((longSide * 9) / 16) };
  if (aspectId === '9:16') return { width: Math.round((longSide * 9) / 16), height: longSide };
  // 4:5
  const h = Math.min(longSide, Math.round((longSide * 5) / 6));
  return { width: Math.round((h * 4) / 5), height: h };
}

/** Format seconds into MM:SS */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** Format bytes into KB / MB */
export function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Auto-slate filename: FirstnameLastname_Role_Take2.mp4 */
export function buildSlateFilename({ actorName, role, takeNumber, aspectId, ext }) {
  const clean = (s, fallback) =>
    String(s || fallback)
      .replace(/[^a-zA-Z0-9]+/g, '')
      .slice(0, 28) || fallback;
  const aspectTag = aspectId ? `_${aspectId.replace(':', 'x')}` : '';
  return `${clean(actorName, 'Actor')}_${clean(role, 'Scene')}_Take${takeNumber}${aspectTag}.${ext || 'webm'}`;
}

/** Draw video cover-cropped onto a 2D canvas with optional horizontal mirror + subtle filter */
export function drawCoverFrame(ctx, video, destW, destH, { mirror = false, filter = 'none', focusX = 0.5, focusY = 0.42 } = {}) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const srcRatio = vw / vh;
  const dstRatio = destW / destH;
  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (srcRatio > dstRatio) {
    sw = vh * dstRatio;
    sx = Math.max(0, Math.min(vw - sw, (vw - sw) * focusX));
  } else {
    sh = vw / dstRatio;
    sy = Math.max(0, Math.min(vh - sh, (vh - sh) * focusY));
  }
  ctx.save();
  if (filter && filter !== 'none') ctx.filter = filter;
  if (mirror) {
    ctx.translate(destW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, destW, destH);
  ctx.restore();
}
