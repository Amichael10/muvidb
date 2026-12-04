import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { supabase as serviceSupabase } from './db.js';

const W = 1080;
const H = 1350;
const BRAND = '#ff5a1f';
const DARK = '#080a0d';

const ROLE_LABELS: Record<string, string> = {
  actor: 'Actor',
  actress: 'Actress',
  director: 'Director',
  producer: 'Producer',
  writer: 'Writer',
  cinematographer: 'Cinematographer',
  editor: 'Editor',
  composer: 'Composer',
  acting: 'Actor',
  directing: 'Director',
  production: 'Producer',
  writing: 'Writer',
  camera: 'Cinematographer',
  editing: 'Editor',
  sound: 'Sound',
};

function formatRoleLabel(role?: string | null): string {
  const clean = String(role || '').trim();
  if (!clean) return '';
  const mapped = ROLE_LABELS[clean.toLowerCase()];
  if (mapped) return mapped;
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

function fileToDataUrl(absPath: string, mime: string): string {
  try {
    if (!fs.existsSync(absPath)) return '';
    const buf = fs.readFileSync(absPath);
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

async function fetchRemoteImageAsDataUrl(url?: string | null): Promise<string> {
  let clean = String(url || '').replace(/[\r\n\t]/g, '').trim();
  if (!clean) return '';
  if (clean.startsWith('/')) {
    const localPath = path.resolve(process.cwd(), 'public', clean.replace(/^\//, ''));
    const ext = path.extname(localPath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return fileToDataUrl(localPath, mime);
  }
  if (clean.includes('/storage/v1/render/image/public/')) {
    clean = clean.replace('/storage/v1/render/image/public/', '/storage/v1/object/public/').replace(/\?.*$/, '');
  }
  if (!/^https?:\/\//i.test(clean)) return '';

  try {
    const res = await fetch(clean, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return '';
    const ct = res.headers.get('content-type') || 'image/jpeg';
    if (!ct.startsWith('image/')) return '';
    const arr = await res.arrayBuffer();
    if (!arr.byteLength) return '';
    return `data:${ct.split(';')[0]};base64,${Buffer.from(arr).toString('base64')}`;
  } catch {
    return '';
  }
}

function formatCompactViews(num: number): string {
  const n = Number(num) || 0;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function formatCompactMoney(num: number): string {
  const n = Number(num) || 0;
  if (n >= 1_000_000_000) return `₦${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `₦${(n / 1_000).toFixed(0)}K`;
  return `₦${Math.round(n).toLocaleString()}`;
}

export interface SpotlightCardData {
  name: string;
  rolesList: string[];
  nationality: string;
  claimed: boolean;
  creditsCount: number;
  creditsBanner: string;
  shareMessage: string;
  profileUrl: string;
  displayUrl: string;
  audienceViews: number;
  boxOfficeTotal: number;
  portraitDataUrl: string;
  qrDataUrl: string;
  logoWhiteDataUrl: string;
  logoDarkDataUrl: string;
  barlow800DataUrl: string;
  slugForFile: string;
}

export async function buildSpotlightCardData(personId: string): Promise<SpotlightCardData> {
  const [{ data: person, error: personErr }, { data: credits }, { data: stageRows }, { data: portfolio }] =
    await Promise.all([
      serviceSupabase
        .from('people')
        .select('id, name, slug, photo_url, nationality, known_for_department, claimed_by, is_verified, youtube_stats')
        .eq('id', personId)
        .single(),
      serviceSupabase
        .from('credits')
        .select('film_id, role, films(id, title, year, view_count, box_office_domestic, box_office_worldwide, streaming_links)')
        .eq('person_id', personId)
        .limit(50),
      serviceSupabase
        .from('stage_credits')
        .select('play_id, plays(id, title, box_office_domestic)')
        .eq('person_id', personId)
        .limit(30),
      serviceSupabase
        .from('filmmaker_portfolios')
        .select('handle')
        .eq('person_id', personId)
        .limit(1)
        .maybeSingle(),
    ]);

  if (personErr || !person) {
    throw new Error(`Unable to load person ${personId}: ${personErr?.message || 'not found'}`);
  }

  const seenFilms = new Set<string>();
  const uniqueCredits = (credits || []).filter((c: any) => {
    const f = c?.films;
    const key = f?.id || c?.film_id || f?.title;
    if (!key || seenFilms.has(key)) return false;
    seenFilms.add(key);
    return true;
  });

  const sortedFilms = [...uniqueCredits].sort(
    (a: any, b: any) => (Number(b?.films?.year) || 0) - (Number(a?.films?.year) || 0),
  );
  const topTitles = sortedFilms.slice(0, 3).map((c: any) => c?.films?.title).filter(Boolean);

  const roles = [...new Set(uniqueCredits.map((c: any) => formatRoleLabel(c.role)).filter(Boolean))];
  if (!roles.length && person.known_for_department) {
    roles.push(formatRoleLabel(person.known_for_department));
  }

  const cleanHandle = portfolio?.handle ? String(portfolio.handle).replace(/^@+/, '').trim() : '';
  const slug = person.slug || person.id;
  const pathPart = cleanHandle ? `/@${cleanHandle}` : `/people/${slug}`;
  const profileUrl = `https://muvidb.com${pathPart}`;
  const displayUrl = `muvidb.com${pathPart}`;

  const creditViews = uniqueCredits.reduce((sum: number, c: any) => sum + (Number(c?.films?.view_count) || 0), 0);
  const ytViews = Number((person as any)?.youtube_stats?.views) || 0;
  const audienceViews = Math.max(creditViews, ytViews);

  const creditBoxOffice = uniqueCredits.reduce((sum: number, c: any) => {
    const f = c?.films || {};
    const bo = Number(f.streaming_links?.box_office?.domestic || f.box_office_domestic || f.box_office_worldwide) || 0;
    return sum + (Number.isFinite(bo) ? bo : 0);
  }, 0);
  const seenStage = new Set<string>();
  const stageBoxOffice = (stageRows || []).reduce((sum: number, s: any) => {
    const pid = s?.plays?.id || s?.play_id;
    if (pid && seenStage.has(pid)) return sum;
    if (pid) seenStage.add(pid);
    const bo = Number(s?.plays?.box_office_domestic || 0);
    return sum + (Number.isFinite(bo) ? bo : 0);
  }, 0);
  const boxOfficeTotal = creditBoxOffice + stageBoxOffice;

  const [portraitRemote, qrDataUrl] = await Promise.all([
    fetchRemoteImageAsDataUrl(person.photo_url),
    QRCode.toDataURL(profileUrl, {
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'H',
      color: { dark: DARK, light: '#ffffff' },
    }),
  ]);

  const placeholderPortrait = fileToDataUrl(path.resolve(process.cwd(), 'public/images/person-placeholder.png'), 'image/png');
  const logoWhiteDataUrl = fileToDataUrl(path.resolve(process.cwd(), 'public/images/MuviDB Brand/MuviDB Icon.png'), 'image/png');
  const logoDarkDataUrl =
    fileToDataUrl(path.resolve(process.cwd(), 'public/images/MuviDB Brand/Black MuviDB Icon.png'), 'image/png') ||
    logoWhiteDataUrl;
  const barlow800DataUrl = fileToDataUrl(
    path.resolve(process.cwd(), 'node_modules/@fontsource/barlow/files/barlow-latin-800-normal.woff2'),
    'font/woff2',
  );

  const safeSlug = String(person.slug || person.name || person.id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return {
    name: person.name || 'MuviDB Professional',
    rolesList: roles.slice(0, 3),
    nationality: person.nationality || 'Nigerian',
    claimed: Boolean(person.claimed_by),
    creditsCount: uniqueCredits.length,
    creditsBanner: (
      topTitles.length
        ? topTitles.join('  •  ')
        : `${uniqueCredits.length || 0} VERIFIED CREDITS  •  SHOWREEL`
    ).toUpperCase(),
    shareMessage: 'View my professional profile on MuviDB — credits, showreels & direct booking.',
    profileUrl,
    displayUrl,
    audienceViews,
    boxOfficeTotal,
    portraitDataUrl: portraitRemote || placeholderPortrait,
    qrDataUrl,
    logoWhiteDataUrl,
    logoDarkDataUrl,
    barlow800DataUrl,
    slugForFile: safeSlug || person.id,
  };
}

/**
 * Renders a 1080x1350 Spotlight Share Card JPEG using Playwright's headless Chromium
 * so DM attachments match the frontend Spotlight Share Card 1:1.
 */
export async function renderSpotlightCardToFile(
  browserOrPageFactory: { newPage: () => Promise<any> },
  personId: string,
  outDir = path.resolve(process.cwd(), 'scratch/outreach_cards'),
): Promise<string> {
  const model = await buildSpotlightCardData(personId);
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${model.slugForFile}-spotlight.jpg`);

  const metricPills: Array<{ label: string; value: string }> = [];
  if (model.audienceViews > 0) {
    metricPills.push({ label: 'AUDIENCE VIEWS', value: formatCompactViews(model.audienceViews) });
  }
  if (model.boxOfficeTotal > 0) {
    metricPills.push({ label: 'BOX OFFICE', value: formatCompactMoney(model.boxOfficeTotal) });
  }

  const page = await browserOrPageFactory.newPage();
  try {
    const fontCss = model.barlow800DataUrl
      ? `@font-face { font-family: 'Barlow'; font-weight: 800; src: url('${model.barlow800DataUrl}') format('woff2'); }`
      : '';

    const payload = {
      ...model,
      metricPills,
      W,
      H,
      BRAND,
      DARK,
    };

    const safePayloadJson = JSON.stringify(payload).replace(/<\/script/gi, '<\\/script');

    await page.setContent(
      `<!doctype html>
<html>
<head><meta charset="utf-8"><style>${fontCss}</style></head>
<body style="margin:0;background:#080a0d;">
<canvas id="c" width="${W}" height="${H}"></canvas>
<script>
window.__renderSpotlightCard = async function() {
  var p = ${safePayloadJson};
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  function loadImg(src) {
    return new Promise(function(resolve) {
      if (!src) return resolve(null);
      var img = new Image();
      img.onload = function() { resolve(img); };
      img.onerror = function() { resolve(null); };
      img.src = src;
    });
  }

  var imgs = await Promise.all([
    loadImg(p.logoWhiteDataUrl),
    loadImg(p.logoDarkDataUrl),
    loadImg(p.portraitDataUrl),
    loadImg(p.qrDataUrl)
  ]);
  var logoWhite = imgs[0];
  var logoDark = imgs[1];
  var portrait = imgs[2];
  var qr = imgs[3];

  var canvas = document.getElementById('c');
  var ctx = canvas.getContext('2d', { alpha: false });

  function roundRect(x, y, w, h, r, fill, stroke, lw) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }

  function wrapText(text, x, y, maxWidth, lineHeight, maxLines) {
    var words = String(text || '').split(/\\s+/).filter(Boolean);
    var line = '';
    var count = 0;
    for (var i = 0; i < words.length; i++) {
      var test = line ? (line + ' ' + words[i]) : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        count++;
        if (count >= (maxLines || 4)) {
          ctx.fillText(line.replace(/\\s+\\S*$/, '') + '…', x, y);
          return count;
        }
        ctx.fillText(line, x, y);
        line = words[i];
        y += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) { ctx.fillText(line, x, y); count++; }
    return count;
  }

  function fitText(text, maxW, startSize, family, weight, minSize) {
    var size = startSize;
    while (size > (minSize || 50)) {
      ctx.font = (weight || 800) + ' ' + size + 'px ' + family;
      if (ctx.measureText(text).width <= maxW) return size;
      size -= 2;
    }
    return minSize || 50;
  }

  ctx.fillStyle = p.DARK;
  ctx.fillRect(0, 0, p.W, p.H);

  if (portrait) {
    var scale = Math.max(p.W / portrait.width, p.H / portrait.height);
    var sw = p.W / scale;
    var sh = p.H / scale;
    var sx = (portrait.width - sw) / 2;
    var sy = Math.min(portrait.height - sh, Math.max(0, (portrait.height - sh) * 0.08));
    ctx.drawImage(portrait, sx, sy, sw, sh, 0, 0, p.W, p.H);
  }

  var sideGrad = ctx.createLinearGradient(0, 0, p.W * 0.62, 0);
  sideGrad.addColorStop(0, 'rgba(8,10,13,0.88)');
  sideGrad.addColorStop(0.45, 'rgba(8,10,13,0.52)');
  sideGrad.addColorStop(1, 'rgba(8,10,13,0.03)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, p.W, p.H);

  var bottomGrad = ctx.createLinearGradient(0, p.H * 0.42, 0, p.H);
  bottomGrad.addColorStop(0, 'transparent');
  bottomGrad.addColorStop(0.45, 'rgba(8,10,13,0.68)');
  bottomGrad.addColorStop(1, 'rgba(8,10,13,0.98)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, 0, p.W, p.H);

  if (logoWhite) ctx.drawImage(logoWhite, 66, 62, 52, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px Barlow, Inter, sans-serif';
  ctx.fillText('MuviDB', 130, 96);
  ctx.fillStyle = '#d4d4d8';
  ctx.font = '700 11px sans-serif';
  ctx.letterSpacing = '2.5px';
  ctx.fillText('EVERY FILM. EVERY CREDIT.', 131, 117);
  ctx.letterSpacing = '0px';

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px Barlow, sans-serif';
  ctx.fillText('MuviDB Pro', 735, 86);
  var badgeText = p.claimed ? 'VERIFIED PROFILE' : 'TALENT SPOTLIGHT';
  ctx.font = '800 14px sans-serif';
  var badgeW = ctx.measureText(badgeText).width + 26;
  roundRect(735, 102, badgeW, 30, 4, p.BRAND);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(badgeText, 748, 122);

  var roleLines = (p.rolesList && p.rolesList.length ? p.rolesList : ['PRO TALENT']).map(function(r) { return String(r).toUpperCase(); }).slice(0, 3);
  if (roleLines.length < 2) roleLines.push('PRO TALENT');

  ctx.fillStyle = '#ffffff';
  ctx.font = '500 25px Georgia, "Times New Roman", serif';
  ctx.letterSpacing = '3px';
  var copyY = 262;
  roleLines.forEach(function(rLine) {
    ctx.fillText(rLine, 70, copyY);
    copyY += 36;
  });
  ctx.letterSpacing = '0px';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(70, copyY - 8, 58, 2.5);
  copyY += 32;

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '500 24px sans-serif';
  var msgLines = wrapText(p.shareMessage, 70, copyY, 315, 34, 4);
  copyY += msgLines * 34 + 26;

  if (p.metricPills && p.metricPills.length) {
    p.metricPills.forEach(function(pill) {
      roundRect(70, copyY, 260, 66, 12, 'rgba(8,10,13,0.72)', 'rgba(255,255,255,0.22)', 1.2);
      ctx.fillStyle = p.BRAND;
      ctx.font = '800 24px Barlow, sans-serif';
      ctx.fillText(pill.value, 88, copyY + 31);
      ctx.fillStyle = '#d4d4d8';
      ctx.font = '700 11px sans-serif';
      ctx.letterSpacing = '1.8px';
      ctx.fillText(pill.label, 88, copyY + 51);
      ctx.letterSpacing = '0px';
      copyY += 78;
    });
  }

  var nameWords = String(p.name || 'MuviDB Talent').split(/\\s+/).filter(Boolean);
  var line1 = p.name;
  var line2 = '';
  if (nameWords.length >= 2 && p.name.length > 13) {
    var splitIdx = Math.ceil(nameWords.length / 2);
    line1 = nameWords.slice(0, splitIdx).join(' ');
    line2 = nameWords.slice(splitIdx).join(' ');
  }
  var longestLine = line2.length > line1.length ? line2 : line1;
  var nameSize = fitText(longestLine, 860, 92, 'Barlow, sans-serif', 800, 50);
  ctx.font = '800 ' + nameSize + 'px Barlow, sans-serif';
  ctx.fillStyle = '#ffffff';
  var nameBottomY = 1002;
  if (line2) {
    ctx.fillText(line1, 66, nameBottomY - nameSize * 0.9);
    ctx.fillText(line2, 66, nameBottomY);
  } else {
    ctx.fillText(line1, 66, nameBottomY);
  }

  ctx.fillStyle = p.BRAND;
  ctx.font = '800 22px Barlow, sans-serif';
  ctx.letterSpacing = '3.5px';
  wrapText(p.creditsBanner, 66, nameBottomY + 40, 930, 30, 2);
  ctx.letterSpacing = '0px';

  var barX = 56;
  var barY = 1114;
  var barW = p.W - 112;
  var barH = 186;
  roundRect(barX, barY, barW, barH, 16, 'rgba(5,7,10,0.84)', 'rgba(255,255,255,0.18)', 1.5);

  var qrSize = 132;
  var qrX = barX + 26;
  var qrY = barY + (barH - qrSize) / 2;
  roundRect(qrX, qrY, qrSize, qrSize, 10, '#ffffff');
  if (qr) {
    ctx.drawImage(qr, qrX + 7, qrY + 7, qrSize - 14, qrSize - 14);
    if (logoDark) {
      roundRect(qrX + qrSize / 2 - 14, qrY + qrSize / 2 - 14, 28, 28, 6, '#ffffff');
      ctx.drawImage(logoDark, qrX + qrSize / 2 - 10, qrY + qrSize / 2 - 10, 20, 20);
    }
  }

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(qrX + qrSize + 26, barY + 26, 1.5, barH - 52);

  var ctaX = qrX + qrSize + 52;
  ctx.fillStyle = '#ffffff';
  ctx.font = '500 27px Barlow, sans-serif';
  ctx.fillText('View full profile', ctaX, barY + 58);
  ctx.font = '800 29px Barlow, sans-serif';
  ctx.fillText('on MuviDB', ctaX, barY + 92);

  ctx.font = '800 17px sans-serif';
  var clippedUrl = p.displayUrl.length > 40 ? (p.displayUrl.slice(0, 39) + '…') : p.displayUrl;
  var pillW = Math.min(430, ctx.measureText(clippedUrl).width + 36);
  roundRect(ctaX, barY + 112, pillW, 38, 19, p.BRAND);
  ctx.fillStyle = '#101216';
  ctx.fillText(clippedUrl, ctaX + 18, barY + 137);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(barX + barW - 76, barY + 62, 50, 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e4e4e7';
  ctx.font = '700 12px sans-serif';
  ctx.letterSpacing = '2px';
  var metaCountry = String(p.nationality || 'NIGERIAN').toUpperCase() + ' CINEMA';
  ctx.fillText(metaCountry, barX + barW - 26, barY + 94);
  ctx.fillText('ACTORS · CREDITS · FILMS', barX + barW - 26, barY + 115);
  ctx.fillText('CREW · MORE', barX + barW - 26, barY + 136);
  ctx.textAlign = 'left';
  ctx.letterSpacing = '0px';

  return canvas.toDataURL('image/jpeg', 0.94);
};
</script>
</body>
</html>`,
      { waitUntil: 'load' },
    );

    const dataUrl = await page.evaluate(() => (window as any).__renderSpotlightCard());

    const base64 = dataUrl.split(',')[1] || '';
    fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
    return outPath;
  } finally {
    await page.close().catch(() => {});
  }
}
