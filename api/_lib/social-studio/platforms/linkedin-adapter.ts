import type { SocialPlatformAdapter, SocialPublishRequest, SocialPublishResult } from './social-platform-adapter.js';
import { SocialPlatformError } from './platform-errors.js';

export type LinkedInAdapterOptions = {
  accessToken: string;
  authorUrn: string; // e.g. "urn:li:organization:12345" or "urn:li:person:67890"
  apiVersion?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

type LinkedInApiError = {
  message?: string;
  status?: number;
  serviceErrorCode?: number;
};

function errorFromResponse(status: number, payload: LinkedInApiError, fallback: string): SocialPlatformError {
  const message = payload.message || fallback;
  const reconnectRequired = status === 401 || status === 403;
  return new SocialPlatformError({
    platform: 'linkedin',
    code: reconnectRequired ? 'linkedin_reconnect_required' : `linkedin_http_${status}`,
    message,
    retryable: status === 429 || status >= 500,
    reconnectRequired,
    details: {
      status,
      serviceErrorCode: payload.serviceErrorCode,
      message: payload.message,
    },
  });
}

/**
 * LinkedIn Platform Adapter.
 *
 * Utilizes the official LinkedIn Posts API (`POST /rest/posts`) to publish updates.
 * Supports:
 * - 100% Free publishing for both Personal Profiles and Company Pages.
 * - Text commentary with automated link previews (using MuviDB's Open Graph backdrops).
 * - Article cards with custom titles and thumbnail previews.
 */
/**
 * Builds a compact, edge-to-edge PDF 1.4 document from slide images using
 * native DCTDecode (JPEG) XObjects so multi-slide carousels publish as
 * swipeable LinkedIn Document posts with zero extra dependencies.
 */
export async function buildSlidesPdf(slideBuffers: Buffer[]): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  const pages: Array<{ jpeg: Buffer; width: number; height: number }> = [];
  for (const buf of slideBuffers) {
    const { data, info } = await sharp(buf)
      .flatten({ background: '#080a0d' })
      .jpeg({ quality: 90, progressive: false, chromaSubsampling: '4:4:4' })
      .toBuffer({ resolveWithObject: true });
    pages.push({ jpeg: data, width: info.width, height: info.height });
  }

  // Object numbering:
  // 1: Catalog, 2: Pages
  // For each page i (0-based):
  //   pageObj = 3 + i * 3
  //   contentObj = 4 + i * 3
  //   imageObj = 5 + i * 3
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n', 'binary')];
  let byteOffset = chunks[0].length;
  const offsets: number[] = [0]; // 0th entry unused (free head)

  const pushObj = (objNum: number, body: Buffer | string) => {
    offsets[objNum] = byteOffset;
    const header = Buffer.from(`${objNum} 0 obj\n`, 'ascii');
    const content = typeof body === 'string' ? Buffer.from(body, 'ascii') : body;
    const footer = Buffer.from('\nendobj\n', 'ascii');
    chunks.push(header, content, footer);
    byteOffset += header.length + content.length + footer.length;
  };

  const pageRefs = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  pushObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pushObj(2, `<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`);

  for (let i = 0; i < pages.length; i += 1) {
    const { jpeg, width, height } = pages[i];
    const pageObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const imageObj = 5 + i * 3;
    const imgName = `Im${i}`;

    pushObj(
      pageObj,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /${imgName} ${imageObj} 0 R >> >> /Contents ${contentObj} 0 R >>`,
    );

    const drawCmd = `q\n${width} 0 0 ${height} 0 0 cm\n/${imgName} Do\nQ\n`;
    pushObj(contentObj, `<< /Length ${Buffer.byteLength(drawCmd, 'ascii')} >>\nstream\n${drawCmd}endstream`);

    const imgHeader = Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      'ascii',
    );
    const imgFooter = Buffer.from('\nendstream', 'ascii');
    pushObj(imageObj, Buffer.concat([imgHeader, jpeg, imgFooter]));
  }

  const xrefOffset = byteOffset;
  const totalObjs = 3 + pages.length * 3;
  let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
  for (let n = 1; n < totalObjs; n += 1) {
    xref += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref + trailer, 'ascii'));

  return Buffer.concat(chunks);
}

/**
 * LinkedIn `/rest/posts` uses "little text" syntax where unescaped characters
 * like `(` and `)` truncate the commentary. Escape reserved tokens while
 * preserving `#hashtags` and URLs.
 */
function escapeLinkedInCommentary(text: string): string {
  return text.replace(/([()[\]{}<>|*_~])/g, '\\$1');
}

export class LinkedInPlatformAdapter implements SocialPlatformAdapter {
  private readonly accessToken: string;
  private readonly authorUrn: string;
  private readonly apiVersion: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LinkedInAdapterOptions) {
    this.accessToken = options.accessToken;
    this.authorUrn = options.authorUrn.startsWith('urn:li:')
      ? options.authorUrn
      : `urn:li:organization:${options.authorUrn}`;
    this.apiVersion = options.apiVersion || '202601';
    this.baseUrl = options.baseUrl || 'https://api.linkedin.com/rest';
    this.fetchImpl = options.fetchImpl || fetch;
  }

  private async downloadBinary(url: string): Promise<{ buffer: Buffer; contentType: string }> {
    let downloadRes: Response;
    try {
      downloadRes = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err: any) {
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_image_download_failed',
        message: `Could not download graphic for LinkedIn upload: ${err?.message || 'network_error'}`,
        retryable: true,
      });
    }
    if (!downloadRes.ok) {
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_image_download_failed',
        message: `Graphic download returned HTTP ${downloadRes.status}.`,
        retryable: downloadRes.status >= 500,
      });
    }
    const contentType = downloadRes.headers.get('content-type') || (url.endsWith('.jpg') || url.endsWith('.jpeg') ? 'image/jpeg' : 'image/png');
    return {
      buffer: Buffer.from(await downloadRes.arrayBuffer()),
      contentType,
    };
  }

  private async uploadImage(imageUrl: string): Promise<string> {
    if (imageUrl.startsWith('urn:li:image:')) return imageUrl;

    const { buffer: uploadBuf, contentType } = await this.downloadBinary(imageUrl);

    let initRes: Response;
    try {
      initRes = await this.fetchImpl(`${this.baseUrl}/images?action=initializeUpload`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'LinkedIn-Version': this.apiVersion,
          'X-Restli-Protocol-Version': '2.0.0',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          initializeUploadRequest: {
            owner: this.authorUrn,
          },
        }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err: any) {
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_network_error',
        message: 'LinkedIn image upload initialization failed.',
        retryable: true,
        details: { cause: err?.message || 'network_error' },
      });
    }

    const initData = (await initRes.json().catch(() => ({}))) as LinkedInApiError & {
      value?: { uploadUrl?: string; image?: string };
    };
    if (!initRes.ok || !initData.value?.uploadUrl || !initData.value?.image) {
      throw errorFromResponse(initRes.status, initData, 'LinkedIn rejected image upload initialization.');
    }

    const { uploadUrl, image: imageUrn } = initData.value;
    let putRes: Response;
    try {
      putRes = await this.fetchImpl(uploadUrl, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': contentType,
          'Content-Length': String(uploadBuf.byteLength),
        },
        body: uploadBuf,
        signal: AbortSignal.timeout(45_000),
      });
    } catch (err: any) {
      const causeMsg = err?.cause?.message || err?.cause?.code || err?.message || 'network_error';
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_image_upload_failed',
        message: `LinkedIn image binary upload failed: ${causeMsg}`,
        retryable: true,
        details: { cause: causeMsg },
      });
    }

    if (!putRes.ok && putRes.status !== 201) {
      const errText = await putRes.text().catch(() => '');
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: `linkedin_image_upload_http_${putRes.status}`,
        message: errText || `LinkedIn image binary upload returned HTTP ${putRes.status}.`,
        retryable: putRes.status >= 500 || putRes.status === 429,
      });
    }

    return imageUrn;
  }

  private async uploadCarouselPdf(slideUrls: string[]): Promise<string> {
    if (slideUrls.length === 1 && slideUrls[0].startsWith('urn:li:document:')) {
      return slideUrls[0];
    }

    const slideBuffers: Buffer[] = [];
    for (const url of slideUrls) {
      const { buffer } = await this.downloadBinary(url);
      slideBuffers.push(buffer);
    }

    const pdfBuffer = await buildSlidesPdf(slideBuffers);

    let initRes: Response;
    try {
      initRes = await this.fetchImpl(`${this.baseUrl}/documents?action=initializeUpload`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'LinkedIn-Version': this.apiVersion,
          'X-Restli-Protocol-Version': '2.0.0',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          initializeUploadRequest: {
            owner: this.authorUrn,
          },
        }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err: any) {
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_network_error',
        message: 'LinkedIn document upload initialization failed.',
        retryable: true,
        details: { cause: err?.message || 'network_error' },
      });
    }

    const initData = (await initRes.json().catch(() => ({}))) as LinkedInApiError & {
      value?: { uploadUrl?: string; document?: string };
    };
    if (!initRes.ok || !initData.value?.uploadUrl || !initData.value?.document) {
      throw errorFromResponse(initRes.status, initData, 'LinkedIn rejected document upload initialization.');
    }

    const { uploadUrl, document: documentUrn } = initData.value;
    let putRes: Response;
    try {
      putRes = await this.fetchImpl(uploadUrl, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/pdf',
          'Content-Length': String(pdfBuffer.byteLength),
        },
        body: pdfBuffer,
        signal: AbortSignal.timeout(45_000),
      });
    } catch (err: any) {
      const causeMsg = err?.cause?.message || err?.cause?.code || err?.message || 'network_error';
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_document_upload_failed',
        message: `LinkedIn PDF carousel upload failed: ${causeMsg}`,
        retryable: true,
        details: { cause: causeMsg },
      });
    }

    if (!putRes.ok && putRes.status !== 201) {
      const errText = await putRes.text().catch(() => '');
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: `linkedin_document_upload_http_${putRes.status}`,
        message: errText || `LinkedIn PDF upload returned HTTP ${putRes.status}.`,
        retryable: putRes.status >= 500 || putRes.status === 429,
      });
    }

    return documentUrn;
  }

  async publish(request: SocialPublishRequest): Promise<SocialPublishResult> {
    const commentary = String(request.caption || '').trim();
    if (!commentary) {
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_empty_text',
        message: 'Cannot publish a LinkedIn post without text commentary.',
        retryable: false,
      });
    }

    const isVideo = (url: string) => /\.(mp4|mov|webm)(?:$|\?)/i.test(url);
    const rawImages = (request.assetUrls?.length ? request.assetUrls : request.assetUrl ? [request.assetUrl] : [])
      .map((u) => String(u || '').trim())
      .filter((u) => u && !isVideo(u))
      .slice(0, 9);

    // Extract optional link URL from options or caption (used when no graphic is attached)
    const articleUrl = (request.options?.articleUrl as string) ||
      commentary.match(/https?:\/\/[^\s]+/)?.[0] || null;

    const payload: Record<string, any> = {
      author: this.authorUrn,
      commentary: escapeLinkedInCommentary(commentary),
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: 'PUBLISHED',
    };

    if (rawImages.length > 1) {
      // Multi-slide carousels (e.g. Actor Spotlight, Behind The Camera, Weekend Watchlist)
      // publish as native swipeable LinkedIn PDF Document posts.
      const documentUrn = await this.uploadCarouselPdf(rawImages);
      payload.content = {
        media: {
          title: request.title || 'MuviDB Spotlight',
          id: documentUrn,
        },
      };
    } else if (rawImages.length === 1) {
      const imageUrn = await this.uploadImage(rawImages[0]);
      payload.content = {
        media: {
          title: request.title || 'MuviDB Media',
          id: imageUrn,
        },
      };
    } else if (articleUrl) {
      payload.content = {
        article: {
          source: articleUrl,
          title: request.title || undefined,
          description: request.caption?.slice(0, 200) || undefined,
        },
      };
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/posts`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'LinkedIn-Version': this.apiVersion,
          'X-Restli-Protocol-Version': '2.0.0',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25_000),
      });
    } catch (err: any) {
      throw new SocialPlatformError({
        platform: 'linkedin',
        code: 'linkedin_network_error',
        message: 'LinkedIn API could not be reached. The post will be retried.',
        retryable: true,
        details: { cause: err?.message || 'network_error' },
      });
    }

    const restliId = response.headers.get('x-restli-id');
    const data = (await response.json().catch(() => ({}))) as LinkedInApiError & Record<string, any>;

    if (!response.ok && response.status !== 201) {
      throw errorFromResponse(response.status, data, 'LinkedIn rejected the post request.');
    }

    const postId = restliId || data.id || `urn:li:post:${Date.now()}`;
    const permalink = `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}/`;

    return {
      platform: 'linkedin',
      providerPublishId: postId,
      externalPostId: postId,
      externalPermalink: permalink,
      providerResponse: { ...data, restliId: postId },
      variantStatus: 'published',
    };
  }
}
